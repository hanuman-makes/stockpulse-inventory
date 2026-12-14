function resolveApiBaseUrl() {
  const configured = document.querySelector('meta[name="api-base-url"]')?.getAttribute("content")?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const host = window.location.hostname;
  if (window.location.protocol === "file:" || host === "localhost" || host === "127.0.0.1") {
    return "http://localhost:8080";
  }
  return window.location.origin;
}

const API_BASE_URL = resolveApiBaseUrl();
const TOKEN_KEY = "stockpulse_jwt";
const RENEWAL_TOKEN_KEY = "stockpulse_renewal_token";
const TRIAL_USED_KEY = "stockpulse_has_used_trial";
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const VIEW_META = {
  dashboard: { title: "Dashboard", subtitle: "Overview of stock levels, revenue, and alerts" },
  products: { title: "Products & Categories", subtitle: "Manage SKU catalog, pricing, and product categories" },
  pos: { title: "POS Billing", subtitle: "Create customer invoices and deduct inventory automatically" },
  sales: { title: "Sales History", subtitle: "Browse past invoices, payment methods, and date ranges" },
  inventory: { title: "Inventory Audit", subtitle: "Monitor low-stock alerts and inspect stock movement logs" },
  "restock-cart": { title: "Supplier Restock Cart", subtitle: "Auto-queued low-stock SKUs, manual stock additions, and one-click vendor orders" },
  reports: { title: "Reports & Analytics", subtitle: "Daily/monthly revenue trends and category valuation" }
};

const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  user: null,
  activeView: "dashboard",
  categories: [],
  products: [],
  sales: [],
  allSales: [],
  movements: [],
  lowStock: [],
  report: null,
  cart: [],
  restockCart: [],
  restockDismissedIds: new Set()
};

let salesStayPickerInstance = null;
let reportsDonutInstance = null;
let dashTerrainInstance = null;
let appHalftoneBgInstance = null;
let posTransferWidget = null;
let radarStatusInstance = null;
let notificationsManager = null;
let sidebarPlanTicker = null;
let expiryHandledForToken = "";
let radarRetryTimer = null;
let dismissedDownOverlay = false;
let pendingPosSale = null;
let pendingLowStockPrompt = false;
let pendingAddNewProductToRestockCart = false;

const POS_FX_RATES = {
  INR: { symbol: "\u20B9", inrPerUnit: 1, bank: "INR Counter" },
  USD: { symbol: "$", inrPerUnit: 84.5, bank: "USD Card Rail" },
  EUR: { symbol: "\u20AC", inrPerUnit: 91.2, bank: "SEPA / EUR Rail" }
};

// DOM References
const authScreen = document.getElementById("authScreen");
const appShell = document.getElementById("appShell");
const planetCanvas = document.querySelector(".planet-canvas");
const authHealthBadge = document.getElementById("authHealthBadge");
const apiStatusPill = document.getElementById("apiStatusPill");
const loginForm = document.getElementById("loginForm");
const loginPanel = document.getElementById("loginPanel");
const registerForm = document.getElementById("registerForm");
const loginUsername = document.getElementById("loginUsername");
const loginPassword = document.getElementById("loginPassword");
const loginError = document.getElementById("loginError");
const registerError = document.getElementById("registerError");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const menuToggle = document.getElementById("menuToggle");
const pageTitle = document.getElementById("pageTitle");
const pageSubtitle = document.getElementById("pageSubtitle");
const toastContainer = document.getElementById("toastContainer");

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMoney(amount) {
  const num = Number(amount || 0);
  return "\u20B9" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateTime(isoString) {
  if (!isoString) return "-";
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? isoString : date.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

function showToast(message, type = "info") {
  if (!notificationsManager && toastContainer && window.StockPulseNotifications) {
    notificationsManager = window.StockPulseNotifications.create(toastContainer);
  }
  if (notificationsManager) {
    const titleMap = {
      success: "Success",
      error: "Action Needed",
      warn: "Notice",
      info: "StockPulse"
    };
    notificationsManager.push({
      title: titleMap[type] || "StockPulse",
      message,
      tone: type,
      duration: 3600
    });
    return;
  }
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3400);
}

async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (state.token) {
    headers["Authorization"] = `Bearer ${state.token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (networkErr) {
    if (!dismissedDownOverlay) {
      showRadarStatus("down", "Backend connection failed");
    }
    throw networkErr;
  }

  if (response.status >= 502 && response.status <= 504) {
    if (!dismissedDownOverlay) {
      showRadarStatus("down", `Server error (${response.status})`);
    }
    throw new Error(`Service unavailable (${response.status})`);
  }

  if (response.status === 401 && path !== "/api/auth/login") {
    logout("Session expired. Please sign in again.");
    throw new Error("Unauthorized");
  }

  if (response.status === 204) {
    return null;
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(data?.message || `Request failed (${response.status})`);
  }
  return data;
}

async function checkApiHealth() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/health`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    authHealthBadge.className = "badge badge-success";
    authHealthBadge.textContent = `Online (${data.status})`;
    apiStatusPill.className = "badge badge-success";
    apiStatusPill.textContent = "API: Online";
    return true;
  } catch {
    authHealthBadge.className = "badge badge-error";
    authHealthBadge.textContent = "Offline (Start port 8080)";
    apiStatusPill.className = "badge badge-error";
    apiStatusPill.textContent = "API: Offline";
    return false;
  }
}

function hideRadarStatus() {
  const overlay = document.getElementById("radarStatusOverlay");
  if (overlay) overlay.classList.add("hidden");
  if (radarRetryTimer) {
    clearInterval(radarRetryTimer);
    radarRetryTimer = null;
  }
}

async function retryRadarConnection() {
  if (radarStatusInstance) {
    radarStatusInstance.setStatus("Scanning port 8080...");
  }
  const up = await checkApiHealth();
  if (!up) {
    if (radarStatusInstance) {
      radarStatusInstance.setStatus("Still unreachable. Retrying automatically...");
    }
    return false;
  }

  dismissedDownOverlay = false;
  hideRadarStatus();
  if (state.token && !state.user) {
    try {
      const user = await apiRequest("/api/auth/me");
      setLoggedInUI(user);
      await loadAllData();
    } catch {
      logout();
    }
  } else if (state.token && state.user) {
    await loadAllData();
  }
  showToast("Connection restored. StockPulse API is online.", "success");
  return true;
}

function buildRadarSearchRoutes() {
  const base = window.StockPulseRadar404 ? [...window.StockPulseRadar404.DEFAULT_ROUTES] : [];
  if (state.products && state.products.length) {
    state.products.slice(0, 6).forEach((p) => {
      base.push({
        label: `${p.name} (${p.sku})`,
        keywords: `${p.sku} ${p.name} ${p.categoryName} product stock`,
        target: "view:products",
        desc: `${p.quantity} ${p.unit || "units"} in ${p.categoryName || "Catalog"}`
      });
    });
  }
  return base;
}

function showRadarStatus(mode = "404", reason = "") {
  const overlay = document.getElementById("radarStatusOverlay");
  const mount = document.getElementById("radarStatusMount");
  if (!overlay || !mount || !window.StockPulseRadar404) return;

  const isDown = mode === "down";
  const cfg = {
    mode: isDown ? "down" : "404",
    code: isDown ? "DOWN" : "404",
    eyebrow: isDown ? "SERVICE UNREACHABLE | OFFLINE" : "SECTOR NOT FOUND | 404",
    title: isDown ? "Website Connection Lost" : "Destination Not Found on Radar",
    description: isDown
      ? `${reason ? `${reason}. ` : ""}StockPulse cannot reach the backend server on port 8080. Retry the signal or search destinations below.`
      : "The page or workspace route you entered was not found. Use the inline radar search below to jump directly.",
    primaryLabel: isDown ? "Retry Connection" : (state.user ? "Back to Dashboard" : "Back to Home"),
    secondaryLabel: isDown ? "Browse Offline View" : "",
    routes: buildRadarSearchRoutes(),
    onRetry: () => {
      retryRadarConnection();
    },
    onSecondary: () => {
      dismissedDownOverlay = true;
      hideRadarStatus();
    },
    onNavigate: (route) => {
      hideRadarStatus();
      if (window.location.hash === "#404" || window.location.hash === "#/404") {
        window.history.replaceState({}, "", "index.html");
      }
      if (route.target && route.target.startsWith("view:")) {
        const viewName = route.target.split(":")[1];
        if (state.user) {
          switchView(viewName);
        } else {
          switchAuthTab("login");
          document.getElementById("authCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }
      if (route.target === "auth") {
        if (state.user) {
          switchView("dashboard");
        } else {
          switchAuthTab("login");
          document.getElementById("authCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }
      if (route.target === "pricing") {
        if (state.user) {
          openUpgradePlanPrompt();
        } else {
          document.getElementById("pricing-section")?.scrollIntoView({ behavior: "smooth" });
        }
        return;
      }
      if (route.href) {
        window.location.href = route.href;
      }
    }
  };

  if (radarStatusInstance) {
    radarStatusInstance.update(cfg);
  } else {
    radarStatusInstance = window.StockPulseRadar404.create(mount, cfg);
  }
  overlay.classList.remove("hidden");

  if (isDown && !radarRetryTimer) {
    radarRetryTimer = setInterval(() => {
      if (!overlay.classList.contains("hidden")) {
        retryRadarConnection();
      }
    }, 8000);
  }
}

function isPaidSubscriber(user) {
  if (!user) return false;
  const plan = String(user.plan || "").toUpperCase();
  const status = String(user.planStatus || "PAID_ACTIVE").toUpperCase();
  if (status === "CANCELLED" || status === "EXPIRED") return false;
  const rem = getRemainingPlanMs(user);
  if (rem !== null && rem <= 0) return false;
  return plan === "MONTHLY" || plan === "YEARLY";
}

function getPlanEndIso(user) {
  return user?.planEndsAt || user?.trialEndsAt || "";
}

function getPlanEndMs(user) {
  const iso = getPlanEndIso(user);
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function getRemainingPlanMs(user) {
  const endMs = getPlanEndMs(user);
  if (endMs === null) return null;
  return endMs - Date.now();
}

function isPlanExpired(user) {
  if (!user) return false;
  if (String(user.planStatus || "").toUpperCase() === "EXPIRED") return true;
  const rem = getRemainingPlanMs(user);
  return rem !== null && rem <= 0;
}

function isWithinExpiringWindow(user) {
  if (!user) return false;
  const status = String(user.planStatus || "").toUpperCase();
  if (status === "CANCELLED" || status === "EXPIRED") return false;
  const rem = getRemainingPlanMs(user);
  return rem !== null && rem > 0 && rem <= ONE_WEEK_MS;
}

function formatDetailedCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(d).padStart(2, "0")}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function getExpiryTierInfo(ms) {
  if (ms <= 0) {
    return { tierClass: "tier-expired", badgeText: "EXPIRED", tone: "error", label: "Plan Ended" };
  }
  if (ms < 3600_000) {
    return { tierClass: "tier-imminent", badgeText: "< 1 HOUR", tone: "error", label: "Critical" };
  }
  if (ms < 86400_000) {
    return { tierClass: "tier-critical", badgeText: "< 24 HOURS", tone: "error", label: "Urgent" };
  }
  if (ms < 3 * 86400_000) {
    return { tierClass: "tier-urgent", badgeText: "< 3 DAYS", tone: "warn", label: "Expiring Soon" };
  }
  if (ms <= ONE_WEEK_MS) {
    return { tierClass: "tier-week", badgeText: "< 7 DAYS", tone: "info", label: "1-Week Notice" };
  }
  return { tierClass: "tier-healthy", badgeText: "ACTIVE", tone: "success", label: "Active" };
}

function redirectToRenewalCheckout(user, expired = false) {
  if (state.token) {
    localStorage.setItem(RENEWAL_TOKEN_KEY, state.token);
  }
  localStorage.setItem(TRIAL_USED_KEY, "1");
  const preferredCycle = user?.plan === "MONTHLY" ? "MONTHLY" : "YEARLY";
  const amount = getTierAmount("Retail Store", preferredCycle);
  const query = new URLSearchParams({
    mode: "renew",
    tier: "Retail Store",
    cycle: preferredCycle,
    amount: String(amount)
  });
  const endIso = getPlanEndIso(user);
  if (endIso) {
    query.set("currentEndsAt", endIso);
  }
  if (expired) {
    query.set("expired", "1");
  }
  window.location.href = `payment.html?${query.toString()}`;
}

function showRenewalNotification(user, triggerMode = "login") {
  if (!user) return;
  if (!notificationsManager && toastContainer && window.StockPulseNotifications) {
    notificationsManager = window.StockPulseNotifications.create(toastContainer);
  }
  if (!notificationsManager) return;

  const endMs = getPlanEndMs(user);
  if (endMs === null) return;
  const rem = endMs - Date.now();
  if (rem <= 0) {
    handleSubscriptionExpired(user);
    return;
  }

  const endLabel = formatDateTime(getPlanEndIso(user));
  const titleText = triggerMode === "logout"
    ? "Renew Plan Before Signing Out?"
    : user.plan === "TRIAL"
      ? "3-Day Trial Ending Soon"
      : "Subscription Expiring Within 1 Week";

  notificationsManager.upsert({
    id: "plan-renewal-alert",
    title: titleText,
    persistent: true,
    priority: true,
    tone: rem < 86400_000 ? "error" : "warn",
    getCountdownMeta: () => {
      const left = endMs - Date.now();
      const info = getExpiryTierInfo(left);
      const planLabel = user.plan === "TRIAL" ? "3-day trial" : `${user.plan} plan`;
      const renewNote = user.plan === "TRIAL"
        ? "Select Monthly or Yearly to keep full access (3-day trial applies to first-time signups only)."
        : "Renew now to extend from your current plan end date without losing days.";
      return {
        expired: left <= 0,
        tierClass: info.tierClass,
        badgeText: info.badgeText,
        countdownText: formatDetailedCountdown(left),
        messageText: `Your ${planLabel} ends on ${endLabel}. ${renewNote}`
      };
    },
    onExpire: () => {
      handleSubscriptionExpired(user);
    },
    primaryAction: {
      label: "Renew Now",
      onClick: () => {
        redirectToRenewalCheckout(user, false);
      }
    },
    secondaryAction: {
      label: "Remind Me Later",
      onClick: (_, dismissFn) => {
        dismissFn();
        if (triggerMode === "logout") {
          openLogoutFeedbackModal();
        }
      }
    }
  });
}

function handleSubscriptionExpired(user) {
  const tokenSnap = state.token || localStorage.getItem(TOKEN_KEY) || "";
  if (tokenSnap && expiryHandledForToken === tokenSnap) return;
  if (tokenSnap) {
    expiryHandledForToken = tokenSnap;
    localStorage.setItem(RENEWAL_TOKEN_KEY, tokenSnap);
  }
  localStorage.setItem(TRIAL_USED_KEY, "1");

  logout("Your subscription plan has ended. Renew with a Monthly or Yearly plan to regain access (3-day free trial is only for first-time users).");

  if (!notificationsManager && toastContainer && window.StockPulseNotifications) {
    notificationsManager = window.StockPulseNotifications.create(toastContainer);
  }
  if (notificationsManager) {
    notificationsManager.dismiss("plan-renewal-alert");
    notificationsManager.upsert({
      id: "plan-expired-alert",
      title: "Subscription Period Ended",
      message: "Your plan limit has been reached. Renew on the payment page with Monthly or Yearly billing to restore access.",
      tone: "error",
      tierClass: "tier-expired",
      badgeText: "EXPIRED",
      countdownText: "00d 00h 00m 00s",
      persistent: true,
      priority: true,
      primaryAction: {
        label: "Renew on Payment Page",
        onClick: () => {
          redirectToRenewalCheckout(user || { plan: "YEARLY" }, true);
        }
      },
      secondaryAction: {
        label: "View Pricing Plans",
        onClick: (_, dismissFn) => {
          dismissFn();
          document.getElementById("pricing-section")?.scrollIntoView({ behavior: "smooth" });
        }
      }
    });
  }

  setTimeout(() => {
    document.getElementById("pricing-section")?.scrollIntoView({ behavior: "smooth" });
  }, 150);
}

function renderSidebarPlanCard(user) {
  const card = document.getElementById("sidebarPlanCard");
  if (!card || !user) return;

  const labelEl = document.getElementById("sidebarPlanLabel");
  const badgeEl = document.getElementById("sidebarPlanBadge");
  const noteEl = document.getElementById("sidebarPlanNote");
  const cdEl = document.getElementById("sidebarPlanCountdown");
  const cancelBtn = document.getElementById("cancelTrialBtn");
  const upgradeBtn = document.getElementById("upgradePlanBtn");
  const paid = isPaidSubscriber(user);
  const rem = getRemainingPlanMs(user);
  const expiring = isWithinExpiringWindow(user);

  card.classList.remove("hidden");
  if (cdEl) {
    cdEl.classList.remove("tier-healthy", "tier-week", "tier-urgent", "tier-critical", "tier-imminent", "tier-expired");
    if (rem !== null && rem > 0) {
      const info = getExpiryTierInfo(rem);
      cdEl.classList.remove("hidden");
      cdEl.classList.add(info.tierClass);
      cdEl.textContent = `${formatDetailedCountdown(rem)} left`;
    } else {
      cdEl.classList.add("hidden");
    }
  }

  if (paid) {
    labelEl.textContent = `${user.plan} Plan`;
    const tierInfo = rem !== null ? getExpiryTierInfo(rem) : { badgeText: "PAID", tone: "success" };
    badgeEl.className = expiring ? `badge badge-${tierInfo.tone === "error" ? "error" : tierInfo.tone === "warn" ? "warn" : "info"}` : "badge badge-success";
    badgeEl.textContent = expiring ? tierInfo.badgeText : "PAID";
    const endIso = getPlanEndIso(user);
    noteEl.textContent = endIso
      ? `Active through ${formatDateTime(endIso)}. Renew adds days from your current end date.`
      : "Full analytics, charts & calendar unlocked.";
    cancelBtn.classList.add("hidden");
    upgradeBtn.classList.toggle("hidden", !expiring);
    upgradeBtn.textContent = "Renew Now";
    return;
  }

  if (String(user.planStatus || "").toUpperCase() === "CANCELLED") {
    labelEl.textContent = "3-Day Trial Cancelled";
    badgeEl.className = "badge badge-error";
    badgeEl.textContent = "CANCELLED";
    noteEl.textContent = "No payment will be charged after Day 3. Activate Monthly or Yearly anytime.";
    cancelBtn.classList.add("hidden");
    upgradeBtn.classList.remove("hidden");
    upgradeBtn.textContent = "Activate Paid Plan";
    return;
  }

  const nextPlan = user.trialChargePlan === "MONTHLY" ? "Monthly" : "Yearly";
  const cardText = user.cardLast4 ? ` (card **${user.cardLast4})` : "";
  labelEl.textContent = "3-Day Free Trial";
  badgeEl.className = "badge badge-info";
  badgeEl.textContent = "TRIAL";
  noteEl.textContent = `${nextPlan} plan bills after Day 3${cardText}. Cancel anytime before payment.`;
  cancelBtn.classList.remove("hidden");
  upgradeBtn.classList.remove("hidden");
  upgradeBtn.textContent = "Upgrade Plan";
}

function startSidebarPlanTicker() {
  if (sidebarPlanTicker) {
    clearInterval(sidebarPlanTicker);
    sidebarPlanTicker = null;
  }
  sidebarPlanTicker = setInterval(() => {
    if (!state.user) return;
    const rem = getRemainingPlanMs(state.user);
    if (rem !== null && rem <= 0) {
      clearInterval(sidebarPlanTicker);
      sidebarPlanTicker = null;
      handleSubscriptionExpired(state.user);
      return;
    }
    const cdEl = document.getElementById("sidebarPlanCountdown");
    if (cdEl && rem !== null) {
      const info = getExpiryTierInfo(rem);
      cdEl.classList.remove("hidden", "tier-healthy", "tier-week", "tier-urgent", "tier-critical", "tier-imminent", "tier-expired");
      cdEl.classList.add(info.tierClass);
      cdEl.textContent = `${formatDetailedCountdown(rem)} left`;
    }
  }, 1000);
}

function setLoggedInUI(user, uiOpts = {}) {
  if (user && (user.hasUsedTrial || user.plan)) {
    localStorage.setItem(TRIAL_USED_KEY, "1");
  }
  if (isPlanExpired(user)) {
    handleSubscriptionExpired(user);
    return false;
  }

  state.user = user;
  expiryHandledForToken = "";
  localStorage.removeItem(RENEWAL_TOKEN_KEY);
  if (notificationsManager) {
    notificationsManager.dismiss("plan-expired-alert");
  }
  document.getElementById("userFullName").textContent = user.fullName || user.username;
  document.getElementById("userRole").textContent = user.role || "OWNER";
  document.getElementById("userAvatar").textContent = (user.fullName || user.username || "A")[0].toUpperCase();
  document.getElementById("sidebarShopName").textContent = user.shopName || "StockPulse";
  document.getElementById("sidebarPlanTag").textContent = isPaidSubscriber(user)
    ? `${user.plan} PLAN (PAID)`
    : user.planStatus === "CANCELLED"
      ? "TRIAL CANCELLED"
      : "3-DAY FREE TRIAL";
  renderSidebarPlanCard(user);
  startSidebarPlanTicker();
  if (planetCanvas) planetCanvas.classList.add("hidden");
  authScreen.classList.add("hidden");
  appShell.classList.remove("hidden");
  if (!appHalftoneBgInstance && window.StockPulseHalftoneBg) {
    const htMount = document.getElementById("appHalftoneMount");
    if (htMount) {
      appHalftoneBgInstance = window.StockPulseHalftoneBg.create(htMount, {
        cell: 9,
        angle: 45,
        inkColor: "rgba(244, 244, 245, 0.42)",
        lightInk: true
      });
    }
  } else if (appHalftoneBgInstance) {
    requestAnimationFrame(() => appHalftoneBgInstance.refresh());
  }
  if (isWithinExpiringWindow(user) && uiOpts.suppressAlert !== true) {
    showRenewalNotification(user, "login");
  }
  window.scrollTo(0, 0);
  return true;
}

function setPasswordVisibility(inputEl, toggleBtn, visible) {
  if (!inputEl || !toggleBtn) return;
  inputEl.type = visible ? "text" : "password";
  toggleBtn.setAttribute("aria-pressed", String(visible));
  const label = visible ? "Hide password" : "Show password";
  toggleBtn.setAttribute("aria-label", label);
  toggleBtn.setAttribute("title", label);
  const openIcon = toggleBtn.querySelector(".eye-open");
  const closedIcon = toggleBtn.querySelector(".eye-closed");
  if (openIcon) openIcon.classList.toggle("hidden", visible);
  if (closedIcon) closedIcon.classList.toggle("hidden", !visible);
}

function resetPasswordVisibility() {
  document.querySelectorAll("[data-password-target]").forEach(btn => {
    const input = document.getElementById(btn.dataset.passwordTarget);
    setPasswordVisibility(input, btn, false);
  });
}

function initPasswordToggles() {
  document.querySelectorAll("[data-password-target]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const input = document.getElementById(btn.dataset.passwordTarget);
      if (!input) return;
      const show = input.type === "password";
      setPasswordVisibility(input, btn, show);
      if (e.detail > 0) {
        const end = input.value.length;
        input.focus({ preventScroll: true });
        if (typeof input.setSelectionRange === "function") {
          input.setSelectionRange(end, end);
        }
      }
    });
  });
}

function switchAuthTab(tabName) {
  document.querySelectorAll(".auth-tab").forEach(btn => {
    const active = btn.dataset.authTab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  registerForm.classList.toggle("hidden", tabName !== "register");
  loginPanel.classList.toggle("hidden", tabName !== "login");
  resetPasswordVisibility();
}

function logout(notice) {
  hideGlobalHoverCard();
  if (sidebarPlanTicker) {
    clearInterval(sidebarPlanTicker);
    sidebarPlanTicker = null;
  }
  if (notificationsManager) {
    notificationsManager.dismiss("plan-renewal-alert");
  }
  resetPasswordVisibility();
  state.token = "";
  state.user = null;
  localStorage.removeItem(TOKEN_KEY);
  appShell.classList.add("hidden");
  authScreen.classList.remove("hidden");
  if (planetCanvas) planetCanvas.classList.remove("hidden");
  window.scrollTo(0, 0);
  if (notice) {
    switchAuthTab("login");
    loginError.textContent = notice;
    loginError.classList.remove("hidden");
  }
}

function switchView(viewName) {
  if (!document.getElementById(`view-${viewName}`)) {
    showRadarStatus("404");
    return;
  }
  hideGlobalHoverCard();
  state.activeView = viewName;
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  document.querySelectorAll(".view-section").forEach(sec => {
    sec.classList.toggle("active", sec.id === `view-${viewName}`);
  });
  const meta = VIEW_META[viewName] || VIEW_META.dashboard;
  pageTitle.textContent = meta.title;
  pageSubtitle.textContent = meta.subtitle;
  closeMobileSidebar();
}

function closeMobileSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.add("hidden");
}

async function loadAllData() {
  const [categories, products, lowStock, movements, sales, report] = await Promise.all([
    apiRequest("/api/categories"),
    apiRequest("/api/products"),
    apiRequest("/api/inventory/low-stock"),
    apiRequest("/api/inventory/movements"),
    apiRequest("/api/sales"),
    apiRequest("/api/reports/summary")
  ]);

  state.categories = categories;
  state.products = products;
  state.lowStock = lowStock;
  state.movements = movements;
  state.sales = sales;
  state.allSales = sales;
  state.report = report;

  syncLowStockIntoRestockCart(false);
  populateCategorySelects();
  renderDashboard();
  renderProductsTable();
  renderCategoriesTable();
  renderPosCatalog();
  renderPosCart();
  renderSalesHistory();
  renderInventoryView();
  renderRestockCatalog();
  renderRestockCart();
  renderReportsView();
}

function populateCategorySelects() {
  const filterOptions = `<option value="">All Categories</option>` +
    state.categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");

  const prodFilter = document.getElementById("productCategoryFilter");
  const posFilter = document.getElementById("posCategoryFilter");
  const rcFilter = document.getElementById("rcCategoryFilter");
  const prevProd = prodFilter.value;
  const prevPos = posFilter.value;
  const prevRc = rcFilter ? rcFilter.value : "";
  prodFilter.innerHTML = filterOptions;
  posFilter.innerHTML = filterOptions;
  if (rcFilter) rcFilter.innerHTML = filterOptions;
  prodFilter.value = prevProd;
  posFilter.value = prevPos;
  if (rcFilter) rcFilter.value = prevRc;

  document.getElementById("prodCategory").innerHTML = state.categories
    .map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join("");

  document.getElementById("adjProduct").innerHTML = state.products
    .map(p => `<option value="${p.id}">${escapeHtml(p.sku)} - ${escapeHtml(p.name)} (Stock: ${p.quantity})</option>`)
    .join("");
}

function buildCategoryBulletItems(breakdown) {
  const list = Array.isArray(breakdown) ? breakdown : [];
  if (!list.length) return { items: [], targetValue: 0 };
  const totalVal = list.reduce((sum, c) => sum + Number(c.stockValue || 0), 0);
  const avgTarget = totalVal / list.length;
  const maxVal = Math.max(...list.map((c) => Number(c.stockValue || 0)), avgTarget * 1.25, 1);

  const items = list.map((c) => {
    const val = Number(c.stockValue || 0);
    const diffPct = avgTarget > 0 ? Math.round(((val - avgTarget) / avgTarget) * 100) : 0;
    const tone = val >= avgTarget ? "healthy" : val >= avgTarget * 0.6 ? "info" : "warn";
    const statusLabel = val >= avgTarget ? "Above Target" : val >= avgTarget * 0.6 ? "On Track" : "Watch";
    return {
      id: c.categoryName,
      title: c.categoryName,
      subtitle: `${c.productCount} ${c.productCount === 1 ? "SKU" : "SKUs"} | ${c.totalUnits} units`,
      value: val,
      target: avgTarget,
      max: maxVal,
      valueText: formatMoney(val),
      targetText: `Target ${formatMoney(avgTarget)}`,
      deltaText: diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`,
      statusLabel,
      tone,
      hoverType: "category",
      hoverId: c.categoryName
    };
  });

  return { items, targetValue: avgTarget };
}

function buildStockTargetBulletItems(sourceList, withOrderButton) {
  const list = Array.isArray(sourceList) ? sourceList : [];
  return list.map((p) => {
    const qty = Number(p.quantity || 0);
    const threshold = Math.max(1, Number(p.lowStockThreshold || 1));
    const ratio = qty / threshold;
    const isLow = qty <= threshold;
    const max = Math.max(threshold * 2.5, qty * 1.15, 10);
    let tone = "healthy";
    let statusLabel = "Healthy";
    if (qty === 0) {
      tone = "risk";
      statusLabel = "Out of Stock";
    } else if (isLow) {
      tone = "warn";
      statusLabel = "Below Target";
    } else if (ratio < 1.5) {
      tone = "info";
      statusLabel = "Watch Buffer";
    }
    const diff = qty - threshold;
    const orderBtn = withOrderButton || isLow
      ? `<button type="button" class="action-btn" onclick="openSupplierRestockModal(${p.id})">Order</button>`
      : "";
    return {
      id: p.id,
      title: p.name,
      subtitle: `${p.sku} | ${p.categoryName || "Catalog"}`,
      value: qty,
      target: threshold,
      max,
      valueText: `${qty} ${p.unit || "units"}`,
      targetText: `Min ${threshold} ${p.unit || "units"}`,
      deltaText: diff >= 0 ? `+${diff}` : `${diff}`,
      statusLabel,
      tone,
      hoverType: "product",
      hoverId: p.id,
      actionsHtml: `${orderBtn}<button type="button" class="action-btn" onclick="openAdjustModal(${p.id}, 'STOCK_IN')">Restock</button>`
    };
  });
}

function renderDashboard() {
  const r = state.report;
  if (!r) return;

  const paid = isPaidSubscriber(state.user);

  document.getElementById("kpiTotalProducts").textContent = r.totalProducts;
  document.getElementById("kpiTotalUnits").textContent = `${r.totalUnitsInStock} units in stock`;
  document.getElementById("kpiLowStock").textContent = r.lowStockCount;
  document.getElementById("kpiTodayRevenue").textContent = formatMoney(r.todayRevenue);
  document.getElementById("kpiTodayTx").textContent = `${r.todayTransactions} transactions today`;
  document.getElementById("kpiValuation").textContent = formatMoney(r.inventoryValuation);
  document.getElementById("kpiTotalRevenue").textContent = `Total sales: ${formatMoney(r.totalRevenue)}`;

  document.getElementById("dashKpiRevCard").classList.toggle("is-trial-blurred", !paid);
  document.getElementById("dashKpiValCard").classList.toggle("is-trial-blurred", !paid);
  document.getElementById("dashDailyChartPanel").classList.toggle("is-trial-locked", !paid);
  document.getElementById("dashCategoryBarsPanel").classList.toggle("is-trial-locked", !paid);
  document.getElementById("dashDailyLockOverlay").classList.toggle("hidden", paid);
  document.getElementById("dashCatLockOverlay").classList.toggle("hidden", paid);

  const navBadge = document.getElementById("lowStockNavBadge");
  navBadge.textContent = r.lowStockCount;
  navBadge.classList.toggle("hidden", r.lowStockCount === 0);

  // Sales Activity Terrain (20 weeks real daily sales data)
  const terrainMount = document.getElementById("dashDailyTerrainMount");
  if (terrainMount && window.StockPulseActivityTerrain) {
    const weeksCount = 20;
    const totalDays = weeksCount * 7;
    const todayIso = toLocalIsoDate(new Date());
    const [ty, tm, td] = todayIso.split("-").map(Number);
    const endUtcMs = Date.UTC(ty, tm - 1, td);

    const byDate = new Map();
    const sourceSales = state.allSales && state.allSales.length ? state.allSales : state.sales;
    for (let i = 0; i < sourceSales.length; i += 1) {
      const s = sourceSales[i];
      const iso = toLocalIsoDate(s.createdAt);
      if (!iso) continue;
      const prev = byDate.get(iso) || { count: 0, revenue: 0 };
      prev.count += 1;
      prev.revenue += Number(s.totalAmount || 0);
      byDate.set(iso, prev);
    }

    const terrainData = [];
    for (let i = 0; i < totalDays; i += 1) {
      const iso = new Date(endUtcMs - (totalDays - 1 - i) * 86_400_000).toISOString().slice(0, 10);
      const stats = byDate.get(iso) || { count: 0, revenue: 0 };
      terrainData.push({
        value: stats.revenue > 0 ? stats.revenue : stats.count,
        count: stats.count,
        revenue: stats.revenue
      });
    }

    if (dashTerrainInstance) {
      dashTerrainInstance.update({ data: terrainData, endDate: todayIso, formatMoney });
    } else {
      dashTerrainInstance = window.StockPulseActivityTerrain.create(terrainMount, {
        data: terrainData,
        endDate: todayIso,
        formatMoney
      });
    }
  }

  // Category valuation bullet charts (Analytics 15)
  const catEl = document.getElementById("dashCategoryBars");
  const { items: catBullets, targetValue: catTarget } = buildCategoryBulletItems(r.categoryBreakdown);
  if (catEl && window.StockPulseBulletChart) {
    window.StockPulseBulletChart.render(catEl, {
      subtitle: catBullets.length ? `Equal-share benchmark: ${formatMoney(catTarget)}` : "",
      targetLegend: "Avg Target",
      items: catBullets,
      emptyText: "No categories available.",
      trialLocked: false
    });
  }

  // Low stock watchlist bullet charts (2 visible on trial, rows 3+ blurred)
  const lowCount = state.lowStock.length;
  const supLabel = state.user?.supplierName ? state.user.supplierName : "your supplier";
  document.getElementById("dashOrderSupplierBtn").classList.toggle("hidden", lowCount === 0);
  const askBanner = document.getElementById("dashLowStockAskBanner");
  askBanner.classList.toggle("hidden", lowCount === 0);
  if (lowCount > 0) {
    document.getElementById("dashLowStockAskTitle").textContent = `${lowCount} SKU${lowCount === 1 ? "" : "s"} running low on stock`;
    document.getElementById("dashLowStockAskDesc").textContent = `Ask owner: Send the needed restock quantities to ${supLabel}, add incoming stock, and print the purchase bill.`;
  }

  const lowMount = document.getElementById("dashLowStockBulletMount");
  if (lowMount && window.StockPulseBulletChart) {
    const watchSource = lowCount > 0
      ? state.lowStock.slice(0, 6)
      : [...state.products]
          .sort((a, b) => (Number(a.quantity || 0) / Math.max(1, Number(a.lowStockThreshold || 1))) - (Number(b.quantity || 0) / Math.max(1, Number(b.lowStockThreshold || 1))))
          .slice(0, 5);
    window.StockPulseBulletChart.render(lowMount, {
      subtitle: lowCount > 0
        ? "Current quantity vs reorder threshold"
        : "All SKUs stocked above target (tightest buffers shown)",
      targetLegend: "Reorder Min",
      items: buildStockTargetBulletItems(watchSource, lowCount > 0),
      emptyText: "All products are sufficiently stocked.",
      trialLocked: !paid,
      compact: true
    });
  }

  // Recent invoices bullet charts (2 visible on trial, rows 3+ blurred)
  const recentMount = document.getElementById("dashRecentSalesBulletMount");
  if (recentMount && window.StockPulseBulletChart) {
    const allSrc = state.allSales && state.allSales.length ? state.allSales : state.sales;
    const recentList = state.sales.slice(0, 6);
    const avgTicket = allSrc.length
      ? allSrc.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0) / allSrc.length
      : 0;
    const maxTicket = Math.max(...recentList.map((s) => Number(s.totalAmount || 0)), avgTicket * 1.25, 1);

    const invoiceBullets = recentList.map((s) => {
      const val = Number(s.totalAmount || 0);
      const diffPct = avgTicket > 0 ? Math.round(((val - avgTicket) / avgTicket) * 100) : 0;
      const tone = val >= avgTicket ? "healthy" : val >= avgTicket * 0.65 ? "info" : "warn";
      const statusLabel = val >= avgTicket ? "Above Avg" : val >= avgTicket * 0.65 ? "On Track" : "Below Avg";
      return {
        id: s.id,
        title: s.invoiceNumber,
        subtitle: `${s.customerName || "Walk-in"} | ${s.paymentMethod || "SALE"}`,
        value: val,
        target: avgTicket,
        max: maxTicket,
        valueText: formatMoney(val),
        targetText: `Avg ${formatMoney(avgTicket)}`,
        deltaText: avgTicket > 0 ? (diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`) : "0%",
        statusLabel,
        tone,
        hoverType: "invoice",
        hoverId: s.id,
        actionsHtml: `<button type="button" class="action-btn" onclick="viewInvoice(${s.id})">Invoice</button>`
      };
    });

    window.StockPulseBulletChart.render(recentMount, {
      subtitle: recentList.length ? `Shop average invoice target: ${formatMoney(avgTicket)}` : "",
      targetLegend: "Avg Bill",
      items: invoiceBullets,
      emptyText: "No invoices generated yet.",
      trialLocked: !paid,
      compact: true
    });
  }
}

function getFilteredProducts() {
  const search = document.getElementById("productSearchInput").value.trim().toLowerCase();
  const catId = document.getElementById("productCategoryFilter").value;
  const lowOnly = document.getElementById("lowStockFilter").checked;

  return state.products.filter(p => {
    if (catId && String(p.categoryId) !== catId) return false;
    if (lowOnly && !p.lowStock) return false;
    if (search) {
      const hay = `${p.sku} ${p.name} ${p.categoryName}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

function renderProductsTable() {
  const rows = getFilteredProducts();
  const tbody = document.getElementById("productsTableBody");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No matching products found.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(p => {
    let statusBadge = `<span class="badge badge-success">In Stock</span>`;
    if (p.quantity === 0) statusBadge = `<span class="badge badge-error">Out of Stock</span>`;
    else if (p.lowStock) statusBadge = `<span class="badge badge-warn">Low Stock</span>`;

    return `
      <tr data-hover-type="product" data-hover-id="${p.id}">
        <td><code>${escapeHtml(p.sku)}</code></td>
        <td><strong>${escapeHtml(p.name)}</strong></td>
        <td><span class="badge badge-info">${escapeHtml(p.categoryName)}</span></td>
        <td>${formatMoney(p.price)}</td>
        <td>${formatMoney(p.costPrice)}</td>
        <td><strong>${p.quantity}</strong> ${escapeHtml(p.unit)}</td>
        <td>${statusBadge}</td>
        <td>
          <div class="row-actions">
            <button type="button" class="action-btn" onclick="openAdjustModal(${p.id}, 'STOCK_IN')">Stock</button>
            <button type="button" class="action-btn" onclick="openProductModal(${p.id})">Edit</button>
            <button type="button" class="action-btn danger" onclick="deleteProduct(${p.id})">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderCategoriesTable() {
  const tbody = document.getElementById("categoriesTableBody");
  if (!state.categories.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state">No categories created yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.categories.map(c => `
    <tr>
      <td><strong>${escapeHtml(c.name)}</strong></td>
      <td>${escapeHtml(c.description || "-")}</td>
      <td><span class="badge badge-neutral">${c.productCount}</span></td>
      <td>
        <div class="row-actions">
          <button type="button" class="action-btn" onclick="openCategoryModal(${c.id})">Edit</button>
          <button type="button" class="action-btn danger" onclick="deleteCategory(${c.id})">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");
}

// POS Billing
function renderPosCatalog() {
  const search = document.getElementById("posSearchInput").value.trim().toLowerCase();
  const catId = document.getElementById("posCategoryFilter").value;

  const list = state.products.filter(p => {
    if (catId && String(p.categoryId) !== catId) return false;
    if (search && !`${p.sku} ${p.name}`.toLowerCase().includes(search)) return false;
    return true;
  });

  const grid = document.getElementById("posProductGrid");
  if (!list.length) {
    grid.innerHTML = `<p class="empty-state">No products match your search.</p>`;
    return;
  }

  grid.innerHTML = list.map(p => `
    <button type="button" class="pos-product-card" data-hover-type="product" data-hover-id="${p.id}" ${p.quantity <= 0 ? "disabled" : ""} onclick="addToCart(${p.id})">
      <span class="pos-sku">${escapeHtml(p.sku)} &bull; ${escapeHtml(p.categoryName)}</span>
      <span class="pos-name">${escapeHtml(p.name)}</span>
      <div class="pos-card-foot">
        <span class="pos-price">${formatMoney(p.price)}</span>
        <span class="badge ${p.quantity === 0 ? "badge-error" : p.lowStock ? "badge-warn" : "badge-neutral"}">
          ${p.quantity} ${escapeHtml(p.unit)}
        </span>
      </div>
    </button>
  `).join("");
}

window.addToCart = function (productId) {
  const product = state.products.find(p => p.id === productId);
  if (!product || product.quantity <= 0) return;

  const existing = state.cart.find(item => item.productId === productId);
  if (existing) {
    if (existing.quantity >= product.quantity) {
      showToast(`Only ${product.quantity} units available for ${product.name}`, "error");
      return;
    }
    existing.quantity += 1;
  } else {
    state.cart.push({
      productId: product.id,
      name: product.name,
      price: Number(product.price),
      maxQty: product.quantity,
      quantity: 1
    });
  }
  renderPosCart();
};

window.updateCartQty = function (productId, delta) {
  const item = state.cart.find(i => i.productId === productId);
  if (!item) return;
  const next = item.quantity + delta;
  if (next <= 0) {
    state.cart = state.cart.filter(i => i.productId !== productId);
  } else if (next > item.maxQty) {
    showToast(`Max available stock is ${item.maxQty}`, "error");
    return;
  } else {
    item.quantity = next;
  }
  renderPosCart();
};

function renderPosCart() {
  const container = document.getElementById("posCartItems");
  if (!state.cart.length) {
    container.innerHTML = `<p class="empty-state">Select products from the catalog to start billing.</p>`;
  } else {
    container.innerHTML = state.cart.map(item => `
      <div class="cart-row">
        <div class="cart-row-info">
          <strong>${escapeHtml(item.name)}</strong>
          <span>${formatMoney(item.price)} &times; ${item.quantity} = ${formatMoney(item.price * item.quantity)}</span>
        </div>
        <div class="cart-qty-ctrl">
          <button type="button" class="qty-btn" onclick="updateCartQty(${item.productId}, -1)">-</button>
          <span>${item.quantity}</span>
          <button type="button" class="qty-btn" onclick="updateCartQty(${item.productId}, 1)">+</button>
        </div>
      </div>
    `).join("");
  }

  const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = Math.max(0, Number(document.getElementById("posDiscount").value || 0));
  const taxPercent = Math.max(0, Number(document.getElementById("posTaxPercent").value || 0));
  const taxable = Math.max(0, subtotal - discount);
  const tax = (taxable * taxPercent) / 100;
  const grandTotal = taxable + tax;

  document.getElementById("posSubtotal").textContent = formatMoney(subtotal);
  document.getElementById("posDiscountDisplay").textContent = `- ${formatMoney(discount)}`;
  document.getElementById("posTaxDisplay").textContent = formatMoney(tax);
  document.getElementById("posGrandTotal").textContent = formatMoney(grandTotal);
  document.getElementById("completeSaleBtn").disabled = state.cart.length === 0;
}

function renderSalesHistory() {
  const tbody = document.getElementById("salesHistoryBody");
  if (!state.sales.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No sales transactions found.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.sales.map(s => `
    <tr data-hover-type="invoice" data-hover-id="${s.id}">
      <td><strong>${escapeHtml(s.invoiceNumber)}</strong></td>
      <td>${escapeHtml(formatDateTime(s.createdAt))}</td>
      <td>${escapeHtml(s.customerName)}${s.customerPhone ? `<br><small>${escapeHtml(s.customerPhone)}</small>` : ""}</td>
      <td><span class="badge badge-info">${escapeHtml(s.paymentMethod)}</span></td>
      <td>${s.items.length}</td>
      <td><strong>${formatMoney(s.totalAmount)}</strong></td>
      <td>${escapeHtml(s.createdBy || "-")}</td>
      <td><button type="button" class="action-btn" onclick="viewInvoice(${s.id})">View Invoice</button></td>
    </tr>
  `).join("");
}

function renderInventoryView() {
  document.getElementById("lowStockPanelCount").textContent = state.lowStock.length;
  document.getElementById("invOrderSupplierBtn").classList.toggle("hidden", state.lowStock.length === 0);

  const invBulletMount = document.getElementById("invLowStockBulletMount");
  if (invBulletMount && window.StockPulseBulletChart) {
    const invSource = state.lowStock.length
      ? state.lowStock
      : [...state.products]
          .sort((a, b) => (Number(a.quantity || 0) / Math.max(1, Number(a.lowStockThreshold || 1))) - (Number(b.quantity || 0) / Math.max(1, Number(b.lowStockThreshold || 1))))
          .slice(0, 5);
    window.StockPulseBulletChart.render(invBulletMount, {
      subtitle: state.lowStock.length
        ? "SKUs below reorder threshold"
        : "Catalog stock levels vs reorder thresholds",
      targetLegend: "Reorder Min",
      items: buildStockTargetBulletItems(invSource, state.lowStock.length > 0),
      emptyText: "No products available.",
      compact: true
    });
  }

  const lowBody = document.getElementById("inventoryLowStockBody");
  if (!state.lowStock.length) {
    lowBody.innerHTML = `<tr><td colspan="6" class="empty-state">No low stock alerts right now.</td></tr>`;
  } else {
    lowBody.innerHTML = state.lowStock.map(p => `
      <tr>
        <td><code>${escapeHtml(p.sku)}</code></td>
        <td><strong>${escapeHtml(p.name)}</strong></td>
        <td>${escapeHtml(p.categoryName)}</td>
        <td><span class="badge ${p.quantity === 0 ? "badge-error" : "badge-warn"}">${p.quantity} ${escapeHtml(p.unit)}</span></td>
        <td>${p.lowStockThreshold}</td>
        <td>
          <button type="button" class="action-btn" onclick="openSupplierRestockModal(${p.id})">Order</button>
          <button type="button" class="action-btn" onclick="openAdjustModal(${p.id}, 'STOCK_IN')">Restock</button>
        </td>
      </tr>
    `).join("");
  }

  const paid = isPaidSubscriber(state.user);

  const movBody = document.getElementById("movementsTableBody");
  if (!state.movements.length) {
    movBody.innerHTML = `<tr><td colspan="8" class="empty-state">No stock movements logged yet.</td></tr>`;
  } else {
    movBody.innerHTML = state.movements.map((m, idx) => {
      const badgeClass = m.movementType === "STOCK_IN" ? "badge-success" :
        m.movementType === "STOCK_OUT" ? "badge-error" : "badge-info";
      const sign = m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange;
      return `
        <tr class="${!paid && idx >= 2 ? "trial-blurred-row" : ""}">
          <td>${escapeHtml(formatDateTime(m.createdAt))}</td>
          <td><strong>${escapeHtml(m.productName)}</strong><br><small>${escapeHtml(m.productSku)}</small></td>
          <td><span class="badge ${badgeClass}">${escapeHtml(m.movementType)}</span></td>
          <td><strong>${sign}</strong></td>
          <td>${m.previousQuantity} &rarr; ${m.newQuantity}</td>
          <td>${escapeHtml(m.reason || "-")}</td>
          <td><code>${escapeHtml(m.referenceCode || "-")}</code></td>
          <td>${escapeHtml(m.performedBy || "-")}</td>
        </tr>
      `;
    }).join("");
  }
}

function renderReportsView() {
  const r = state.report;
  if (!r) return;

  const paid = isPaidSubscriber(state.user);

  document.getElementById("repTotalRevenue").textContent = formatMoney(r.totalRevenue);
  document.getElementById("repTotalTx").textContent = `${r.totalTransactions} total invoices`;
  document.getElementById("repTodayRevenue").textContent = formatMoney(r.todayRevenue);
  document.getElementById("repTodayTx").textContent = `${r.todayTransactions} invoices today`;
  document.getElementById("repValuation").textContent = formatMoney(r.inventoryValuation);
  document.getElementById("repUnits").textContent = `${r.totalUnitsInStock} units across ${r.totalProducts} SKUs`;
  document.getElementById("repLowStock").textContent = r.lowStockCount;

  const banner = document.getElementById("reportsTrialBanner");
  const bannerCancelBtn = document.getElementById("reportsCancelTrialBtn");
  banner.classList.toggle("hidden", paid);
  if (bannerCancelBtn && state.user) {
    bannerCancelBtn.classList.toggle("hidden", state.user.planStatus === "CANCELLED" || state.user.plan !== "TRIAL");
  }

  document.getElementById("repValuationCard").classList.toggle("is-trial-blurred", !paid);
  document.getElementById("repLowStockCard").classList.toggle("is-trial-blurred", !paid);
  document.getElementById("repDonutPanel").classList.toggle("is-trial-locked", !paid);
  document.getElementById("repDonutLockOverlay").classList.toggle("hidden", paid);
  document.getElementById("repCalendarPanel").classList.toggle("is-trial-locked", !paid);
  document.getElementById("repCalendarLockOverlay").classList.toggle("hidden", paid);

  renderReportsDonutAndTopProducts(r, paid);

  document.getElementById("monthlySalesBody").innerHTML = r.monthlySales.length
    ? r.monthlySales.map((m, idx) => `<tr class="${!paid && idx >= 2 ? "trial-blurred-row" : ""}"><td>${escapeHtml(m.month)}</td><td>${m.transactions}</td><td><strong>${formatMoney(m.revenue)}</strong></td></tr>`).join("")
    : `<tr><td colspan="3" class="empty-state">No monthly data yet.</td></tr>`;

  const repCatBulletMount = document.getElementById("repCategoryBulletMount");
  if (repCatBulletMount && window.StockPulseBulletChart) {
    const { items: repCatItems, targetValue: repCatTarget } = buildCategoryBulletItems(r.categoryBreakdown);
    window.StockPulseBulletChart.render(repCatBulletMount, {
      subtitle: repCatItems.length ? `Category target: ${formatMoney(repCatTarget)}` : "",
      targetLegend: "Avg Target",
      items: repCatItems,
      emptyText: "No category data yet.",
      trialLocked: !paid,
      compact: true
    });
  }

  document.getElementById("categoryReportBody").innerHTML = r.categoryBreakdown.length
    ? r.categoryBreakdown.map((c, idx) => `<tr class="${!paid && idx >= 2 ? "trial-blurred-row" : ""}" data-hover-type="category" data-hover-id="${escapeHtml(c.categoryName)}"><td>${escapeHtml(c.categoryName)}</td><td>${c.productCount}</td><td>${c.totalUnits}</td><td><strong>${formatMoney(c.stockValue)}</strong></td></tr>`).join("")
    : `<tr><td colspan="4" class="empty-state">No category data yet.</td></tr>`;

  document.getElementById("dailySalesBody").innerHTML = r.dailySales.length
    ? r.dailySales.map((d, idx) => `<tr class="${!paid && idx >= 2 ? "trial-blurred-row" : ""}"><td>${escapeHtml(d.date)}</td><td>${d.transactions}</td><td><strong>${formatMoney(d.revenue)}</strong></td></tr>`).join("")
    : `<tr><td colspan="3" class="empty-state">No daily data in the last 14 days.</td></tr>`;

  renderSalesCalendar();
}

function renderReportsDonutAndTopProducts(r, paid) {
  const sourceSales = state.allSales && state.allSales.length ? state.allSales : state.sales;

  // Top Selling Products table from real sales items
  const prodTotals = new Map();
  for (let i = 0; i < sourceSales.length; i += 1) {
    const sale = sourceSales[i];
    const items = sale.items || [];
    for (let j = 0; j < items.length; j += 1) {
      const it = items[j];
      const key = it.productId || it.productName;
      const cur = prodTotals.get(key) || { id: it.productId, name: it.productName, qty: 0, rev: 0 };
      cur.qty += Number(it.quantity || 0);
      cur.rev += Number(it.lineTotal || 0);
      prodTotals.set(key, cur);
    }
  }
  const topList = Array.from(prodTotals.values())
    .sort((a, b) => b.rev - a.rev)
    .slice(0, 6);

  document.getElementById("topProductsBody").innerHTML = topList.length
    ? topList.map((p, idx) => `
        <tr class="${!paid && idx >= 2 ? "trial-blurred-row" : ""}" ${p.id ? `data-hover-type="product" data-hover-id="${p.id}"` : ""}>
          <td><strong>${escapeHtml(p.name)}</strong></td>
          <td>${p.qty}</td>
          <td><strong>${formatMoney(p.rev)}</strong></td>
        </tr>
      `).join("")
    : `<tr><td colspan="3" class="empty-state">No product sales recorded yet.</td></tr>`;

  const mount = document.getElementById("reportsDonutMount");
  if (!mount || !window.StockPulseDonutChart) return;

  const categoryItems = (r.categoryBreakdown || []).map((c) => ({
    name: c.categoryName,
    value: Number(c.stockValue || 0),
    meta: `${c.productCount} SKUs | ${c.totalUnits} units`
  }));

  const payMap = new Map();
  for (let i = 0; i < sourceSales.length; i += 1) {
    const s = sourceSales[i];
    const method = s.paymentMethod || "OTHER";
    const cur = payMap.get(method) || { name: method, value: 0, tx: 0 };
    cur.value += Number(s.totalAmount || 0);
    cur.tx += 1;
    payMap.set(method, cur);
  }
  const paymentItems = Array.from(payMap.values())
    .sort((a, b) => b.value - a.value)
    .map((p) => ({
      name: p.name,
      value: p.value,
      meta: `${p.tx} ${p.tx === 1 ? "invoice" : "invoices"}`
    }));

  const datasets = {
    categories: {
      label: "Stock Value",
      totalLabel: "Total Stock",
      subtitle: "Category inventory valuation breakdown",
      items: categoryItems
    },
    payments: {
      label: "Payment Split",
      totalLabel: "Total Sales",
      subtitle: "Revenue by checkout payment method",
      items: paymentItems
    }
  };

  if (reportsDonutInstance) {
    reportsDonutInstance.update({ datasets, formatMoney, trialLocked: !paid });
  } else {
    reportsDonutInstance = window.StockPulseDonutChart.create(mount, {
      datasets,
      activeKey: "categories",
      formatMoney,
      trialLocked: !paid
    });
  }
}

function toLocalIsoDate(value) {
  if (!value) return "";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) {
    return String(value).slice(0, 10);
  }
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function renderSalesCalendar() {
  const mount = document.getElementById("salesStayPickerMount");
  if (!mount || !window.StockPulseStayPicker) return;

  const byDate = new Map();
  const sourceSales = state.allSales && state.allSales.length ? state.allSales : state.sales;
  for (let i = 0; i < sourceSales.length; i += 1) {
    const s = sourceSales[i];
    const iso = toLocalIsoDate(s.createdAt);
    if (!iso) continue;
    const prev = byDate.get(iso) || { count: 0, revenue: 0 };
    prev.count += 1;
    prev.revenue += Number(s.totalAmount || 0);
    byDate.set(iso, prev);
  }

  const getDayStats = (iso) => byDate.get(iso) || { count: 0, revenue: 0 };
  const handleRangeAction = async ({ fromIso, toIso }) => {
    if (!fromIso || !toIso) return;
    document.getElementById("salesFromDate").value = fromIso;
    document.getElementById("salesToDate").value = toIso;
    try {
      state.sales = await apiRequest(`/api/sales?fromDate=${fromIso}&toDate=${toIso}`);
      renderSalesHistory();
      switchView("sales");
      showToast(
        fromIso === toIso
          ? `Showing sales for ${fromIso}`
          : `Showing sales from ${fromIso} to ${toIso}`,
        "success"
      );
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  if (salesStayPickerInstance) {
    salesStayPickerInstance.update({
      getDayStats,
      formatMoney,
      onAction: handleRangeAction
    });
    return;
  }

  const todayIso = toLocalIsoDate(new Date());
  salesStayPickerInstance = window.StockPulseStayPicker.create(mount, {
    month: todayIso.slice(0, 7),
    actionLabel: "View Matching Sales",
    getDayStats,
    formatMoney,
    onAction: handleRangeAction
  });
  if (salesStayPickerInstance) {
    salesStayPickerInstance.setRange(todayIso, todayIso);
  }
}

// Modals
function openModal(id) {
  hideGlobalHoverCard();
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  if (id === "logoutFeedbackModal") {
    clearTimeout(logoutAfterFeedbackTimer);
  }
  document.getElementById(id).classList.add("hidden");
  if (id === "invoiceModal" && pendingLowStockPrompt && state.lowStock.length > 0) {
    pendingLowStockPrompt = false;
    setTimeout(() => openSupplierRestockModal(), 180);
  }
}

window.openProductModal = function (productId = null) {
  if (!state.categories.length) {
    showToast("Create at least one category before adding products.", "error");
    return;
  }
  const form = document.getElementById("productForm");
  form.reset();
  const qtyInput = document.getElementById("prodQuantity");
  const qtyHint = document.getElementById("prodQtyHint");

  if (productId) {
    const p = state.products.find(item => item.id === productId);
    if (!p) return;
    document.getElementById("productModalTitle").textContent = "Edit Product";
    document.getElementById("prodId").value = p.id;
    document.getElementById("prodSku").value = p.sku;
    document.getElementById("prodCategory").value = p.categoryId;
    document.getElementById("prodName").value = p.name;
    document.getElementById("prodPrice").value = p.price;
    document.getElementById("prodCostPrice").value = p.costPrice;
    qtyInput.value = p.quantity;
    qtyInput.readOnly = true;
    qtyHint.classList.remove("hidden");
    document.getElementById("prodThreshold").value = p.lowStockThreshold;
    document.getElementById("prodUnit").value = p.unit;
  } else {
    document.getElementById("productModalTitle").textContent = "Add Product";
    document.getElementById("prodId").value = "";
    qtyInput.value = 0;
    qtyInput.readOnly = false;
    qtyHint.classList.add("hidden");
    document.getElementById("prodThreshold").value = 10;
    document.getElementById("prodUnit").value = "pcs";
  }
  openModal("productModal");
};

window.deleteProduct = async function (productId) {
  const p = state.products.find(item => item.id === productId);
  if (!p || !confirm(`Archive product "${p.name}" (${p.sku})?`)) return;
  try {
    await apiRequest(`/api/products/${productId}`, { method: "DELETE" });
    showToast("Product archived.", "success");
    await loadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.openCategoryModal = function (categoryId = null) {
  document.getElementById("categoryForm").reset();
  if (categoryId) {
    const c = state.categories.find(item => item.id === categoryId);
    if (!c) return;
    document.getElementById("categoryModalTitle").textContent = "Edit Category";
    document.getElementById("catId").value = c.id;
    document.getElementById("catName").value = c.name;
    document.getElementById("catDescription").value = c.description || "";
  } else {
    document.getElementById("categoryModalTitle").textContent = "Add Category";
    document.getElementById("catId").value = "";
  }
  openModal("categoryModal");
};

window.deleteCategory = async function (categoryId) {
  const c = state.categories.find(item => item.id === categoryId);
  if (!c || !confirm(`Delete category "${c.name}"?`)) return;
  try {
    await apiRequest(`/api/categories/${categoryId}`, { method: "DELETE" });
    showToast("Category deleted.", "success");
    await loadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.openAdjustModal = function (productId = null, movementType = "STOCK_IN") {
  if (!state.products.length) {
    showToast("Add a product first.", "error");
    return;
  }
  document.getElementById("adjustForm").reset();
  if (productId) {
    document.getElementById("adjProduct").value = productId;
  }
  document.getElementById("adjType").value = movementType;
  openModal("adjustModal");
};

let activeSaleReceipt = null;
let receiptPrinterInstance = null;

window.viewInvoice = async function (saleId) {
  try {
    const sale = state.sales.find(s => s.id === saleId) || await apiRequest(`/api/sales/${saleId}`);
    renderInvoiceModal(sale);
    openModal("invoiceModal");
  } catch (err) {
    showToast(err.message, "error");
  }
};

function renderInvoiceModal(sale) {
  activeSaleReceipt = sale;
  const titleEl = document.getElementById("invoiceModalTitle");
  if (titleEl) {
    titleEl.textContent = sale.modalHeading || "Bill Receipt Printer";
  }
  const sheet = document.getElementById("invoiceSheet");
  const tearBtn = document.getElementById("tearReceiptBtn");

  if (!receiptPrinterInstance && window.StockPulseReceiptPrinter) {
    receiptPrinterInstance = window.StockPulseReceiptPrinter.create(sheet, {
      onStateChange: (s) => {
        if (tearBtn) {
          tearBtn.disabled = s.printing || s.torn;
          tearBtn.textContent = s.torn ? "Receipt Torn Off" : "Tear Off Receipt";
        }
      },
      onTear: () => {
        showToast(`Receipt ${sale.invoiceNumber} torn off.`, "success");
      }
    });
  }

  if (receiptPrinterInstance) {
    const shopName = state.user?.shopName || "StockPulse Retail POS";
    receiptPrinterInstance.print(sale, shopName);
  }
}

function downloadCsv(filename, headers, rows) {
  const csvEscape = val => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const lines = [headers.map(csvEscape).join(","), ...rows.map(r => r.map(csvEscape).join(","))];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// Event Listeners
document.querySelectorAll(".auth-tab").forEach(btn => {
  btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab));
});

document.getElementById("navSignInBtn").addEventListener("click", () => {
  switchAuthTab("login");
  document.getElementById("authCard").scrollIntoView({ block: "center" });
  loginUsername.focus();
});

document.getElementById("navRegisterBtn").addEventListener("click", () => {
  switchAuthTab("register");
  document.getElementById("authCard").scrollIntoView({ block: "center" });
  document.getElementById("regShopName").focus();
});

let selectedBillingCycle = "YEARLY";
let activeCheckoutPlan = null;
let planFlickCard = null;
let activeQrSessionId = null;
let activeQrVerifiedResult = null;
let qrTransferWidget = null;

function getTierAmount(tier, cycle) {
  const prices = {
    "Starter Shop": { MONTHLY: 299, YEARLY: 2249 },
    "Retail Store": { MONTHLY: 399, YEARLY: 2999 },
    "Wholesale & Bulk": { MONTHLY: 699, YEARLY: 5299 }
  };
  const row = prices[tier] || prices["Retail Store"];
  return cycle === "MONTHLY" ? row.MONTHLY : row.YEARLY;
}

function applyPaidPlanToRegisterForm(tier, cycle, txnCode, methodLabel) {
  const normalizedCycle = cycle === "MONTHLY" ? "MONTHLY" : "YEARLY";
  const cycleText = normalizedCycle === "YEARLY" ? "Yearly" : "Monthly";
  document.getElementById("regPlan").value = normalizedCycle;
  document.getElementById("regPlanBox").classList.add("paid");
  document.getElementById("regPlanStatus").textContent = `${tier} (${cycleText}) - Paid`;
  document.getElementById("regPlanHint").textContent = `Confirmed via ${methodLabel} (Ref: ${txnCode}). Full analytics unlocked immediately.`;
  const mandateBox = document.getElementById("trialMandateSection");
  if (mandateBox) mandateBox.classList.add("hidden");
}

function updatePricingDisplay(cycle) {
  selectedBillingCycle = cycle === "MONTHLY" ? "MONTHLY" : "YEARLY";
  const isYearly = selectedBillingCycle === "YEARLY";

  const switchBtn = document.getElementById("billingSwitch");
  const monthlyLabel = document.getElementById("billMonthlyLabel");
  const yearlyLabel = document.getElementById("billYearlyLabel");
  if (switchBtn) switchBtn.setAttribute("aria-checked", String(isYearly));
  if (monthlyLabel) monthlyLabel.classList.toggle("active", !isYearly);
  if (yearlyLabel) yearlyLabel.classList.toggle("active", isYearly);

  document.querySelectorAll(".p5-amount").forEach(el => {
    const val = Number(isYearly ? el.dataset.yearly : el.dataset.monthly);
    el.textContent = "\u20B9" + val.toLocaleString("en-IN");
  });

  document.querySelectorAll("[data-period]").forEach(el => {
    el.textContent = isYearly ? "/ year" : "/ month";
  });

  document.querySelectorAll("[data-yearly-only]").forEach(el => {
    el.classList.toggle("hidden", !isYearly);
  });
}

function renderQrVerificationState(status, message, isError) {
  const badgeEl = document.getElementById("qrStatusBadge");
  const msgEl = document.getElementById("qrStatusMessage");
  const applyBtn = document.getElementById("applyVerifiedQrBtn");
  const cardStatusEl = document.getElementById("qrCardStatusText");
  const confirmBtn = document.getElementById("confirmQrPaymentBtn");

  if (status === "PAID") {
    badgeEl.className = "badge badge-success";
    badgeEl.textContent = "PAID";
    msgEl.className = "qr-verify-msg is-paid";
    msgEl.textContent = message;
    applyBtn.classList.remove("hidden");
    if (cardStatusEl) {
      cardStatusEl.className = "flick-qr-status is-paid";
      cardStatusEl.textContent = "Status: PAID (Verified)";
    }
    if (confirmBtn) confirmBtn.textContent = "Payment Confirmed (PAID)";
  } else {
    badgeEl.className = isError ? "badge badge-error" : "badge badge-warn";
    badgeEl.textContent = "NOT PAID";
    msgEl.className = isError ? "qr-verify-msg is-error" : "qr-verify-msg";
    msgEl.textContent = message;
    applyBtn.classList.add("hidden");
    if (cardStatusEl) {
      cardStatusEl.className = isError ? "flick-qr-status is-not-paid" : "flick-qr-status";
      cardStatusEl.textContent = isError ? "Status: NOT PAID (No Transfer Found)" : "Status: Awaiting Payment";
    }
    if (confirmBtn) confirmBtn.textContent = "I Have Paid via QR (Check Status)";
  }
}

async function verifyQrPaymentStatus() {
  if (!activeCheckoutPlan) return;
  const utrInput = document.getElementById("qrUtrInput");
  const utr = utrInput ? utrInput.value.trim() : "";
  const badgeEl = document.getElementById("qrStatusBadge");
  const msgEl = document.getElementById("qrStatusMessage");
  const transferWrap = document.getElementById("qrTransferWrap");
  const transferMount = document.getElementById("qrCurrencyTransferMount");

  badgeEl.className = "badge badge-info";
  badgeEl.textContent = "CHECKING...";
  msgEl.className = "qr-verify-msg";
  msgEl.textContent = "Checking UPI settlement status with payment server...";

  try {
    if (!activeQrSessionId) {
      const created = await apiRequest("/api/payments/qr/session", {
        method: "POST",
        body: JSON.stringify(activeCheckoutPlan)
      });
      activeQrSessionId = created.sessionId;
    }

    const res = await apiRequest(`/api/payments/qr/session/${encodeURIComponent(activeQrSessionId)}/verify`, {
      method: "POST",
      body: JSON.stringify({ utr })
    });

    if (res.paid) {
      activeQrVerifiedResult = res;
      renderQrVerificationState("PAID", res.message, false);
      showToast(`Payment Status: PAID (${res.txnCode})`, "success");

      if (window.StockPulseCurrencyTransfer && transferMount) {
        transferWrap.classList.remove("hidden");
        const txOpts = {
          from: {
            amount: activeCheckoutPlan.amount,
            currency: "INR",
            symbol: "\u20B9",
            bank: "UPI App (UTR " + (res.utr ? res.utr.slice(-4) : "VERIFIED") + ")",
            last4: res.utr ? res.utr.slice(-4) : "0000"
          },
          to: {
            amount: activeCheckoutPlan.amount,
            currency: "INR",
            symbol: "\u20B9",
            bank: "StockPulse Merchant",
            last4: "8841",
            name: `${activeCheckoutPlan.tier} Plan`
          },
          rate: 1,
          txnId: res.txnCode || activeQrSessionId,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          status: "processing",
          autoComplete: true,
          locale: "en-IN"
        };
        if (qrTransferWidget) {
          qrTransferWidget.restart(txOpts);
        } else {
          qrTransferWidget = window.StockPulseCurrencyTransfer.create(transferMount, txOpts);
        }
      }
    } else {
      activeQrVerifiedResult = null;
      transferWrap.classList.add("hidden");
      renderQrVerificationState("NOT_PAID", res.message || "Payment NOT PAID yet.", true);
      showToast("Payment Status: NOT PAID. Confirm UTR or complete transfer first.", "error");
      if (utrInput) utrInput.focus();
    }
  } catch (err) {
    activeQrVerifiedResult = null;
    transferWrap.classList.add("hidden");
    renderQrVerificationState("NOT_PAID", "Payment NOT PAID: Unable to confirm settlement (" + err.message + ").", true);
    showToast("Payment status check returned NOT PAID.", "error");
  }
}

async function openPlanPaymentModal(tier, cycle) {
  const amount = getTierAmount(tier, cycle);
  const cycleLabel = cycle === "YEARLY" ? "Yearly Billing" : "Monthly Billing";
  const formattedAmt = "\u20B9" + amount.toLocaleString("en-IN");
  const passNum = "SP-" + (cycle === "YEARLY" ? "YR" : "MO") + "-" + String(amount);
  activeCheckoutPlan = { tier, cycle, amount };
  activeQrSessionId = null;
  activeQrVerifiedResult = null;

  document.getElementById("modalPlanBadge").textContent = cycleLabel;
  document.getElementById("modalPlanHeading").textContent = `${tier} (${formattedAmt})`;
  document.getElementById("flipToQrBtn").textContent = "Flip Card to Show QR Scanner";
  document.getElementById("qrUtrInput").value = "";
  document.getElementById("qrTransferWrap").classList.add("hidden");
  renderQrVerificationState("NOT_PAID", "Scan the QR code and enter your 12-digit UPI UTR reference to confirm payment status.", false);

  const mount = document.getElementById("planFlickCardMount");
  if (!planFlickCard && window.StockPulseFlickCard) {
    planFlickCard = window.StockPulseFlickCard.create(mount, {
      axis: "y",
      qrSeed: 4182,
      onFlip: (isBack) => {
        document.getElementById("flipToQrBtn").textContent = isBack
          ? "Flip Back to Plan Details"
          : "Flip Card to Show QR Scanner";
      }
    });
  }

  if (planFlickCard) {
    const qrSvg = planFlickCard.buildQrSvg(`UPI QR for ${tier} ${formattedAmt}`);
    const frontHtml = `
      <div class="flick-top-row">
        <span class="flick-kicker">StockPulse Pass</span>
        <span class="flick-tag">${escapeHtml(cycle)}</span>
      </div>
      <div class="flick-plan-block">
        <p class="flick-cycle-label">${escapeHtml(cycleLabel)}</p>
        <h3 class="flick-plan-title">${escapeHtml(tier)}</h3>
        <div class="flick-price-big">${formattedAmt}</div>
      </div>
      <div class="flick-divider"></div>
      <dl class="flick-meta-grid">
        <div><dt>Trial</dt><dd>3 Days</dd></div>
        <div><dt>Pass ID</dt><dd>${escapeHtml(passNum)}</dd></div>
      </dl>
      <button type="button" class="btn-secondary btn-sm btn-full" id="cardInnerFlipBtn" data-no-flip>
        Flip for QR Scanner
      </button>
    `;

    const backHtml = `
      <div class="flick-top-row">
        <span class="flick-kicker">Scan QR to Pay</span>
        <span class="flick-tag">${formattedAmt}</span>
      </div>
      <div class="flick-qr-box">${qrSvg}</div>
      <div class="flick-upi-row">
        <span>UPI ID: stockpulse@upi</span>
        <strong>${escapeHtml(tier)} (${formattedAmt})</strong>
      </div>
      <div class="flick-qr-status" id="qrCardStatusText">Status: Awaiting Payment</div>
      <button type="button" class="btn-primary btn-sm btn-full" id="confirmQrPaymentBtn" data-no-flip>
        I Have Paid via QR (Check Status)
      </button>
    `;

    planFlickCard.setContent(frontHtml, backHtml);
    planFlickCard.flipTo(false);

    document.getElementById("cardInnerFlipBtn")?.addEventListener("click", () => {
      planFlickCard.flipTo(true);
    });
    document.getElementById("confirmQrPaymentBtn")?.addEventListener("click", () => {
      verifyQrPaymentStatus();
    });
  }

  openModal("planPaymentModal");

  try {
    const created = await apiRequest("/api/payments/qr/session", {
      method: "POST",
      body: JSON.stringify(activeCheckoutPlan)
    });
    activeQrSessionId = created.sessionId;
  } catch {
    activeQrSessionId = null;
  }
}

document.getElementById("checkQrStatusBtn").addEventListener("click", () => {
  verifyQrPaymentStatus();
});

document.getElementById("simulateQrPaidBtn").addEventListener("click", async () => {
  if (!activeCheckoutPlan) return;
  try {
    if (!activeQrSessionId) {
      const created = await apiRequest("/api/payments/qr/session", {
        method: "POST",
        body: JSON.stringify(activeCheckoutPlan)
      });
      activeQrSessionId = created.sessionId;
    }
    const sim = await apiRequest(`/api/payments/qr/session/${encodeURIComponent(activeQrSessionId)}/simulate-paid`, {
      method: "POST"
    });
    document.getElementById("qrUtrInput").value = sim.utr || "";
    await verifyQrPaymentStatus();
  } catch (err) {
    showToast(err.message, "error");
  }
});

document.getElementById("applyVerifiedQrBtn").addEventListener("click", async () => {
  if (!activeCheckoutPlan || !activeQrVerifiedResult || !activeQrVerifiedResult.paid) {
    showToast("Payment is not verified as PAID yet.", "error");
    return;
  }
  const txnCode = activeQrVerifiedResult.txnCode || ("QR-" + Date.now().toString().slice(-6));
  if (state.token && state.user) {
    try {
      const upgraded = await apiRequest("/api/auth/upgrade-plan", {
        method: "POST",
        body: JSON.stringify({ plan: activeCheckoutPlan.cycle })
      });
      setLoggedInUI(upgraded);
      renderDashboard();
      renderInventoryView();
      renderReportsView();
      closeModal("planPaymentModal");
      showToast(upgraded.message || "Plan upgraded! All analytics unlocked.", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }
  applyPaidPlanToRegisterForm(activeCheckoutPlan.tier, activeCheckoutPlan.cycle, txnCode, "QR Scanner");
  closeModal("planPaymentModal");
  switchAuthTab("register");
  document.getElementById("authCard").scrollIntoView({ block: "center" });
  document.getElementById("regShopName").focus();
  showToast(`Verified QR payment (${txnCode}) attached to your registration.`, "success");
});

let activeLocationTarget = "SHOP";
let locationPickerInstance = null;

function openLocationPicker(target) {
  activeLocationTarget = target === "POS" ? "POS" : "SHOP";
  const title = activeLocationTarget === "POS"
    ? "Set Pickup / Delivery Point"
    : "Pin Shop Location";
  document.getElementById("locationPickerTitle").textContent = title;

  const mount = document.getElementById("locationPickerMount");
  if (!locationPickerInstance && window.StockPulseLocationPicker) {
    locationPickerInstance = window.StockPulseLocationPicker.create(mount, {
      confirmLabel: "Confirm Location",
      confirmedLabel: "Location Confirmed",
      onConfirm: (pickup) => {
        if (activeLocationTarget === "POS") {
          document.getElementById("posLocationStatus").textContent = `${pickup.address} (${pickup.minutes < 1 ? "nearby" : pickup.minutes + " min walk"})`;
          showToast(`Delivery/pickup set to ${pickup.address}.`, "success");
        } else {
          document.getElementById("regLocation").value = pickup.address;
          document.getElementById("regLocationStatus").textContent = pickup.address;
          document.getElementById("regLocationBox").classList.add("paid");
          localStorage.setItem("stockpulse_shop_location", pickup.address);
          showToast(`Shop location pinned: ${pickup.address}.`, "success");
        }
        setTimeout(() => closeModal("locationPickerModal"), 550);
      }
    });
  }

  openModal("locationPickerModal");
  if (locationPickerInstance) {
    requestAnimationFrame(() => locationPickerInstance.refreshSize());
  }
}

document.getElementById("openRegLocationBtn").addEventListener("click", () => openLocationPicker("SHOP"));
document.getElementById("openPosLocationBtn").addEventListener("click", () => openLocationPicker("POS"));

document.getElementById("seePricingBtn").addEventListener("click", () => {
  document.getElementById("pricing-section").scrollIntoView({ block: "start" });
});

document.getElementById("flipToQrBtn").addEventListener("click", () => {
  if (planFlickCard) planFlickCard.flipBy(1);
});

document.getElementById("goToOtherPaymentBtn").addEventListener("click", () => {
  if (!activeCheckoutPlan) return;
  const query = new URLSearchParams({
    tier: activeCheckoutPlan.tier,
    cycle: activeCheckoutPlan.cycle,
    amount: String(activeCheckoutPlan.amount)
  });
  window.location.href = `payment.html?${query.toString()}`;
});

document.getElementById("billingSwitch").addEventListener("click", () => {
  updatePricingDisplay(selectedBillingCycle === "YEARLY" ? "MONTHLY" : "YEARLY");
});

document.querySelectorAll("[data-billing]").forEach(btn => {
  btn.addEventListener("click", () => updatePricingDisplay(btn.dataset.billing));
});

document.querySelectorAll(".select-plan-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const tier = btn.dataset.tier || "Retail Store";
    openPlanPaymentModal(tier, selectedBillingCycle);
  });
});

updatePricingDisplay("YEARLY");

let trialCardField = null;
const trialCardMount = document.getElementById("trialCardFieldMount");
if (trialCardMount && window.StockPulseCardField) {
  trialCardField = window.StockPulseCardField.create(trialCardMount, {
    testMode: false,
    onChange: () => {
      registerError.classList.add("hidden");
    }
  });
}

async function cancelActiveTrialPlan() {
  if (!state.user || state.user.plan !== "TRIAL" || state.user.planStatus === "CANCELLED") return;
  if (!window.confirm("Cancel your 3-day trial before payment? You will not be billed after Day 3, and analytics will stay restricted.")) {
    return;
  }
  try {
    const res = await apiRequest("/api/auth/cancel-trial", { method: "POST" });
    setLoggedInUI(res);
    renderDashboard();
    renderInventoryView();
    renderReportsView();
    showToast(res.message || "Plan cancelled before Day 3 charge.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

document.getElementById("cancelTrialBtn").addEventListener("click", cancelActiveTrialPlan);
document.getElementById("reportsCancelTrialBtn").addEventListener("click", cancelActiveTrialPlan);
document.getElementById("upgradePlanBtn").addEventListener("click", () => {
  if (state.user && isWithinExpiringWindow(state.user)) {
    redirectToRenewalCheckout(state.user, false);
  } else {
    openPlanPaymentModal("Retail Store", state.user?.plan === "MONTHLY" ? "MONTHLY" : "YEARLY");
  }
});
document.querySelectorAll("[data-upgrade-trigger]").forEach(btn => {
  btn.addEventListener("click", () => openPlanPaymentModal("Retail Store", "YEARLY"));
});

registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  registerError.classList.add("hidden");

  const plan = document.getElementById("regPlan").value;
  const emailVal = document.getElementById("regEmail").value.trim();
  const payload = {
    shopName: document.getElementById("regShopName").value.trim(),
    fullName: document.getElementById("regFullName").value.trim(),
    username: document.getElementById("regUsername").value.trim(),
    email: emailVal || null,
    password: document.getElementById("regPassword").value,
    plan,
    supplierName: document.getElementById("regSupplierName").value.trim() || null,
    supplierPhone: document.getElementById("regSupplierPhone").value.trim() || null,
    supplierEmail: document.getElementById("regSupplierEmail").value.trim() || null
  };

  if (plan === "TRIAL") {
    if (!emailVal) {
      registerError.textContent = "Email is required to verify 3-day free trial eligibility.";
      registerError.classList.remove("hidden");
      return;
    }
    if (!trialCardField || !trialCardField.isReady()) {
      registerError.textContent = (trialCardField && trialCardField.getError()) ||
        "Enter valid card details (number, expiry, and CVC) to start your 3-day free trial. Cancel anytime before Day 3.";
      registerError.classList.remove("hidden");
      return;
    }
    const cardDetails = trialCardField.getDetails();
    payload.cardBrand = cardDetails.brand;
    payload.cardLast4 = cardDetails.last4;
    payload.cardExpiry = cardDetails.expiry;
    payload.cardFingerprint = cardDetails.fingerprint;
    payload.trialChargePlan = document.getElementById("trialChargePlanSelect").value || "YEARLY";
  }

  const btn = document.getElementById("registerSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Creating shop account...";

  try {
    const data = await apiRequest("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    state.token = data.token;
    localStorage.setItem(TOKEN_KEY, data.token);
    setLoggedInUI(data);
    await loadAllData();
    showToast(`Shop registered! Welcome to StockPulse, ${data.fullName}.`, "success");
  } catch (err) {
    registerError.textContent = err.message === "Failed to fetch"
      ? `Cannot reach backend at ${API_BASE_URL}. Start the Spring Boot server first.`
      : err.message;
    registerError.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Register and Open Dashboard";
  }
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.classList.add("hidden");
  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  btn.textContent = "Signing in...";

  try {
    const data = await apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: loginUsername.value.trim(),
        password: loginPassword.value
      })
    });
    state.token = data.token;
    localStorage.setItem(TOKEN_KEY, data.token);
    if (setLoggedInUI(data)) {
      await loadAllData();
      showToast(`Welcome back, ${data.fullName || data.username}!`, "success");
    }
  } catch (err) {
    loginError.textContent = err.message === "Failed to fetch"
      ? `Cannot reach backend at ${API_BASE_URL}. Start the Spring Boot server first.`
      : err.message;
    loginError.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In to Shop";
  }
});

let helpfulRatingInstance = null;
let logoutAfterFeedbackTimer = null;

function openLogoutFeedbackModal() {
  clearTimeout(logoutAfterFeedbackTimer);
  const mount = document.getElementById("helpfulRatingMount");

  if (!helpfulRatingInstance && window.StockPulseHelpfulRating) {
    helpfulRatingInstance = window.StockPulseHelpfulRating.create(mount, {
      question: "Was StockPulse helpful today?",
      onSubmit: (feedback) => {
        try {
          const existing = JSON.parse(localStorage.getItem("stockpulse_feedback") || "[]");
          existing.push({ ...feedback, user: state.user?.username || "admin", at: new Date().toISOString() });
          localStorage.setItem("stockpulse_feedback", JSON.stringify(existing.slice(-20)));
        } catch {
          // ignore storage quota errors
        }
        logoutAfterFeedbackTimer = setTimeout(() => {
          closeModal("logoutFeedbackModal");
          logout();
          showToast("Signed out. Thank you for your feedback.", "success");
        }, 1100);
      },
      onReset: () => {
        clearTimeout(logoutAfterFeedbackTimer);
      }
    });
  } else if (helpfulRatingInstance) {
    helpfulRatingInstance.reset();
  }

  openModal("logoutFeedbackModal");
}

let landingPlatformPicker = null;
let modalPlatformPicker = null;

function initPlatformPickers() {
  if (!window.StockPulsePlatformPicker) return;

  const landingMount = document.getElementById("landingPlatformPickerMount");
  if (landingMount && !landingPlatformPicker) {
    landingPlatformPicker = window.StockPulsePlatformPicker.create(landingMount, {
      title: "Connect with us",
      description: "Choose a channel to message our team on Gmail or WhatsApp, or follow StockPulse on social media.",
      footerNote: "Official StockPulse Support (support@stockpulse.in) & Social Channels",
      onVisit: (ch) => {
        showToast(`Opening StockPulse on ${ch.name}...`, "success");
      }
    });
  }
}

document.getElementById("openConnectModalBtn").addEventListener("click", () => {
  const mount = document.getElementById("modalPlatformPickerMount");
  if (mount && window.StockPulsePlatformPicker) {
    if (!modalPlatformPicker) {
      modalPlatformPicker = window.StockPulsePlatformPicker.create(mount, {
        title: "Connect with us",
        description: "Choose a channel to message our team on Gmail or WhatsApp, or follow StockPulse on social media.",
        footerNote: "Official StockPulse Support (support@stockpulse.in) & Social Channels",
        onVisit: (ch) => {
          showToast(`Opening StockPulse on ${ch.name}...`, "success");
        }
      });
    } else {
      modalPlatformPicker.refresh();
    }
  }
  openModal("connectModal");
});

initPlatformPickers();

document.getElementById("logoutBtn").addEventListener("click", () => {
  if (state.user && isWithinExpiringWindow(state.user)) {
    showRenewalNotification(state.user, "logout");
    return;
  }
  openLogoutFeedbackModal();
});
document.getElementById("confirmDirectLogoutBtn").addEventListener("click", () => {
  clearTimeout(logoutAfterFeedbackTimer);
  closeModal("logoutFeedbackModal");
  logout();
});
document.getElementById("refreshAllBtn").addEventListener("click", async () => {
  await checkApiHealth();
  await loadAllData();
  showToast("Data refreshed.", "success");
});
document.getElementById("quickPosBtn").addEventListener("click", () => switchView("pos"));

menuToggle.addEventListener("click", () => {
  sidebar.classList.toggle("open");
  sidebarBackdrop.classList.toggle("hidden", !sidebar.classList.contains("open"));
});
sidebarBackdrop.addEventListener("click", closeMobileSidebar);

document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});
document.querySelectorAll("[data-jump]").forEach(btn => {
  btn.addEventListener("click", () => switchView(btn.dataset.jump));
});

document.querySelectorAll(".subtab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".subtab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.subtab;
    document.getElementById("subtab-catalog").classList.toggle("hidden", target !== "catalog");
    document.getElementById("subtab-categories").classList.toggle("hidden", target !== "categories");
  });
});

document.getElementById("productSearchInput").addEventListener("input", renderProductsTable);
document.getElementById("productCategoryFilter").addEventListener("change", renderProductsTable);
document.getElementById("lowStockFilter").addEventListener("change", renderProductsTable);

document.getElementById("posSearchInput").addEventListener("input", renderPosCatalog);
document.getElementById("posCategoryFilter").addEventListener("change", renderPosCatalog);
document.getElementById("posDiscount").addEventListener("input", renderPosCart);
document.getElementById("posTaxPercent").addEventListener("input", renderPosCart);
document.getElementById("clearCartBtn").addEventListener("click", () => {
  state.cart = [];
  renderPosCart();
});

document.getElementById("addProductBtn").addEventListener("click", () => openProductModal());
document.getElementById("addCategoryBtn").addEventListener("click", () => openCategoryModal());
document.getElementById("openAdjustModalBtn").addEventListener("click", () => openAdjustModal());
document.getElementById("reprintReceiptBtn").addEventListener("click", () => {
  if (activeSaleReceipt) renderInvoiceModal(activeSaleReceipt);
});
document.getElementById("tearReceiptBtn").addEventListener("click", () => {
  if (receiptPrinterInstance) receiptPrinterInstance.tear();
});
document.getElementById("printInvoiceBtn").addEventListener("click", () => window.print());

document.getElementById("exportProductsCsvBtn").addEventListener("click", () => {
  downloadCsv(
    "stockpulse-products.csv",
    ["SKU", "Name", "Category", "Price", "Cost Price", "Quantity", "Threshold", "Unit"],
    getFilteredProducts().map(p => [p.sku, p.name, p.categoryName, p.price, p.costPrice, p.quantity, p.lowStockThreshold, p.unit])
  );
});

document.getElementById("exportSalesCsvBtn").addEventListener("click", () => {
  downloadCsv(
    "stockpulse-sales.csv",
    ["Invoice", "Date", "Customer", "Phone", "Payment", "Subtotal", "Discount", "Tax", "Total", "Cashier"],
    state.sales.map(s => [s.invoiceNumber, s.createdAt, s.customerName, s.customerPhone, s.paymentMethod, s.subtotal, s.discountAmount, s.taxAmount, s.totalAmount, s.createdBy])
  );
});

document.getElementById("filterSalesBtn").addEventListener("click", async () => {
  const from = document.getElementById("salesFromDate").value;
  const to = document.getElementById("salesToDate").value;
  if ((from && !to) || (!from && to)) {
    showToast("Select both From and To dates to filter.", "error");
    return;
  }
  const query = from && to ? `?fromDate=${from}&toDate=${to}` : "";
  try {
    state.sales = await apiRequest(`/api/sales${query}`);
    renderSalesHistory();
  } catch (err) {
    showToast(err.message, "error");
  }
});

document.getElementById("resetSalesFilterBtn").addEventListener("click", async () => {
  document.getElementById("salesFromDate").value = "";
  document.getElementById("salesToDate").value = "";
  state.sales = await apiRequest("/api/sales");
  state.allSales = state.sales;
  renderSalesHistory();
  renderSalesCalendar();
});

document.getElementById("productForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("prodId").value;
  const payload = {
    sku: document.getElementById("prodSku").value.trim(),
    name: document.getElementById("prodName").value.trim(),
    categoryId: Number(document.getElementById("prodCategory").value),
    price: Number(document.getElementById("prodPrice").value),
    costPrice: Number(document.getElementById("prodCostPrice").value || 0),
    quantity: Number(document.getElementById("prodQuantity").value),
    lowStockThreshold: Number(document.getElementById("prodThreshold").value),
    unit: document.getElementById("prodUnit").value.trim() || "pcs"
  };

  try {
    if (id) {
      await apiRequest(`/api/products/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Product updated.", "success");
    } else {
      const created = await apiRequest("/api/products", { method: "POST", body: JSON.stringify(payload) });
      if (pendingAddNewProductToRestockCart && created && created.id) {
        const reorderQty = Math.max(10, Number(created.lowStockThreshold || 5) * 2);
        state.restockDismissedIds.delete(created.id);
        addToRestockCart(created.id, reorderQty, "MANUAL", true);
        showToast(`${created.name} added to stock and queued in Restock Cart.`, "success");
      } else {
        showToast("Product created.", "success");
      }
    }
    pendingAddNewProductToRestockCart = false;
    closeModal("productModal");
    await loadAllData();
  } catch (err) {
    pendingAddNewProductToRestockCart = false;
    showToast(err.message, "error");
  }
});

document.getElementById("categoryForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("catId").value;
  const payload = {
    name: document.getElementById("catName").value.trim(),
    description: document.getElementById("catDescription").value.trim()
  };

  try {
    if (id) {
      await apiRequest(`/api/categories/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Category updated.", "success");
    } else {
      await apiRequest("/api/categories", { method: "POST", body: JSON.stringify(payload) });
      showToast("Category created.", "success");
    }
    closeModal("categoryModal");
    await loadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
});

document.getElementById("adjustForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    productId: Number(document.getElementById("adjProduct").value),
    movementType: document.getElementById("adjType").value,
    quantity: Number(document.getElementById("adjQuantity").value),
    reason: document.getElementById("adjReason").value.trim()
  };

  try {
    await apiRequest("/api/inventory/adjust", { method: "POST", body: JSON.stringify(payload) });
    showToast("Stock adjusted successfully.", "success");
    closeModal("adjustModal");
    await loadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
});

document.getElementById("posTransferProceedBtn").addEventListener("click", () => {
  closeModal("posTransferModal");
  if (pendingPosSale) {
    renderInvoiceModal(pendingPosSale);
    openModal("invoiceModal");
    pendingPosSale = null;
  }
});

document.getElementById("posCheckoutForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.cart.length) return;

  const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = Number(document.getElementById("posDiscount").value || 0);
  const taxPct = Number(document.getElementById("posTaxPercent").value || 0);
  const taxable = Math.max(0, subtotal - discount);
  const grandTotal = Number((taxable + taxable * (taxPct / 100)).toFixed(2));
  const payCurrency = document.getElementById("posPaymentCurrency").value || "INR";
  const fx = POS_FX_RATES[payCurrency] || POS_FX_RATES.INR;
  const fromAmount = payCurrency === "INR" ? grandTotal : Number((grandTotal / fx.inrPerUnit).toFixed(2));
  const fxRate = payCurrency === "INR" ? 1 : Number((grandTotal / Math.max(fromAmount, 0.01)).toFixed(4));

  const customerName = document.getElementById("posCustomerName").value.trim() || "Walk-in Customer";
  const method = document.getElementById("posPaymentMethod").value;

  const payload = {
    customerName: document.getElementById("posCustomerName").value.trim(),
    customerPhone: document.getElementById("posCustomerPhone").value.trim(),
    paymentMethod: method,
    discountAmount: discount,
    taxPercent: taxPct,
    items: state.cart.map(i => ({ productId: i.productId, quantity: i.quantity }))
  };

  const runCheckoutTransfer = () => {
    const proceedBtn = document.getElementById("posTransferProceedBtn");
    proceedBtn.className = "btn-secondary hidden";
    proceedBtn.textContent = "Open Receipt Early";
    pendingPosSale = null;

    const methodLabels = {
      CASH: "Cash Register",
      UPI: "UPI Collect",
      CARD: "Debit / Credit Card",
      BANK_TRANSFER: "Bank Transfer"
    };
    const transferMount = document.getElementById("posCurrencyTransferMount");
    const provisionalTxn = "POS-" + Date.now().toString().slice(-6);
    const transferOpts = {
      from: {
        amount: fromAmount,
        currency: payCurrency,
        symbol: fx.symbol,
        bank: `${methodLabels[method] || method} (${fx.bank})`,
        name: customerName
      },
      to: {
        amount: grandTotal,
        currency: "INR",
        symbol: "\u20B9",
        bank: state.user?.shopName || "StockPulse Store",
        last4: "0421",
        name: state.user?.shopName || "StockPulse Merchant"
      },
      rate: fxRate,
      txnId: provisionalTxn,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: "processing",
      autoComplete: true,
      locale: "en-IN",
      onComplete: () => {
        proceedBtn.className = "btn-primary";
        proceedBtn.textContent = "Open Thermal Receipt";
      },
      onRetry: runCheckoutTransfer
    };

    if (window.StockPulseCurrencyTransfer && transferMount) {
      if (posTransferWidget) {
        posTransferWidget.restart(transferOpts);
      } else {
        posTransferWidget = window.StockPulseCurrencyTransfer.create(transferMount, transferOpts);
      }
      openModal("posTransferModal");
    }

    (async () => {
      try {
        const prevLowIds = new Set(state.lowStock.map(item => item.id));
        const sale = await apiRequest("/api/sales", { method: "POST", body: JSON.stringify(payload) });
        pendingPosSale = sale;
        state.cart = [];
        document.getElementById("posCustomerName").value = "";
        document.getElementById("posCustomerPhone").value = "";
        document.getElementById("posLocationStatus").textContent = "Counter Pickup (Store)";
        document.getElementById("posDiscount").value = "0";
        document.getElementById("posTaxPercent").value = "0";
        await loadAllData();
        const newlyLow = state.lowStock.filter(item => !prevLowIds.has(item.id));
        if (newlyLow.length > 0) {
          pendingLowStockPrompt = true;
          showToast(`Low stock alert on ${newlyLow[0].name}. Closing the receipt will prompt you to order from supplier.`, "info");
        }
        showToast(`Sale ${sale.invoiceNumber} completed!`, "success");
        proceedBtn.classList.remove("hidden");
        if (!posTransferWidget) {
          renderInvoiceModal(sale);
          openModal("invoiceModal");
        }
      } catch (err) {
        if (posTransferWidget) {
          posTransferWidget.setStatus("failed");
        }
        showToast(err.message, "error");
      }
    })();
  };

  runCheckoutTransfer();
});

document.getElementById("dashOrderSupplierBtn").addEventListener("click", () => openSupplierRestockModal());
document.getElementById("dashBannerOrderBtn").addEventListener("click", () => openSupplierRestockModal());
document.getElementById("invOrderSupplierBtn").addEventListener("click", () => openSupplierRestockModal());

function updateRestockOrderTotal() {
  let grandTotal = 0;
  document.querySelectorAll("#restockItemsBody tr[data-product-id]").forEach(row => {
    const chk = row.querySelector("[data-restock-check]");
    const qtyInput = row.querySelector("[data-restock-qty]");
    const lineCell = row.querySelector("[data-restock-line]");
    const unitCost = Number(row.dataset.unitCost || 0);
    const qty = Math.max(0, Number(qtyInput.value || 0));
    const lineCost = unitCost * qty;
    lineCell.textContent = formatMoney(lineCost);
    if (chk.checked && qty > 0) {
      grandTotal += lineCost;
    }
  });
  document.getElementById("restockOrderTotal").textContent = formatMoney(grandTotal);
}

window.openSupplierRestockModal = function (focusProductId = null) {
  const errEl = document.getElementById("restockFormError");
  errEl.classList.add("hidden");

  document.getElementById("restockSupName").value = state.user?.supplierName || "";
  document.getElementById("restockSupPhone").value = state.user?.supplierPhone || "";
  document.getElementById("restockSupEmail").value = state.user?.supplierEmail || "";

  let candidates = [...state.lowStock];
  if (focusProductId && !candidates.some(p => p.id === focusProductId)) {
    const target = state.products.find(p => p.id === focusProductId);
    if (target) candidates.unshift(target);
  }
  if (!candidates.length) {
    showToast("No low-stock items right now.", "info");
    return;
  }

  const tbody = document.getElementById("restockItemsBody");
  tbody.innerHTML = candidates.map(p => {
    const suggestedQty = Math.max(10, (Number(p.lowStockThreshold || 5) * 3) - Number(p.quantity || 0));
    const unitCost = Number(p.costPrice != null ? p.costPrice : p.price || 0);
    const checked = !focusProductId || p.id === focusProductId;
    return `
      <tr data-product-id="${p.id}" data-unit-cost="${unitCost}">
        <td><input type="checkbox" data-restock-check ${checked ? "checked" : ""}></td>
        <td><strong>${escapeHtml(p.name)}</strong><br><small>${escapeHtml(p.sku)}</small></td>
        <td>${p.quantity} / ${p.lowStockThreshold} ${escapeHtml(p.unit)}</td>
        <td><input type="number" class="restock-qty-input" data-restock-qty min="1" step="1" value="${suggestedQty}"></td>
        <td>${formatMoney(unitCost)}</td>
        <td data-restock-line><strong>${formatMoney(unitCost * suggestedQty)}</strong></td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-restock-check], [data-restock-qty]").forEach(el => {
    el.addEventListener("input", updateRestockOrderTotal);
    el.addEventListener("change", updateRestockOrderTotal);
  });

  if (state.user?.supplierEmail) {
    document.getElementById("restockSendVia").value = "GMAIL";
  } else if (state.user?.supplierPhone) {
    document.getElementById("restockSendVia").value = "WHATSAPP";
  } else {
    document.getElementById("restockSendVia").value = "DIRECT";
  }

  updateRestockOrderTotal();
  openModal("supplierRestockModal");
};

async function executeSupplierRestockOrder({ supplierName, supplierPhone, supplierEmail, sendVia, items }) {
  const updatedUser = await apiRequest("/api/auth/supplier", {
    method: "PUT",
    body: JSON.stringify({ supplierName, supplierPhone, supplierEmail })
  });
  state.user = updatedUser;

  const po = await apiRequest("/api/inventory/restock-order", {
    method: "POST",
    body: JSON.stringify({ supplierName, supplierPhone, supplierEmail, sendVia, items })
  });

  const orderedIds = new Set(items.map((it) => Number(it.productId)));
  state.restockCart = state.restockCart.filter((it) => !orderedIds.has(Number(it.productId)));
  orderedIds.forEach((pid) => state.restockDismissedIds.delete(pid));

  await loadAllData();

  const orderSummaryLines = (po.items || [])
    .map(it => `- ${it.productName} (${it.productSku}): ${it.quantity} units @ ${formatMoney(it.unitPrice)} = ${formatMoney(it.lineTotal)}`)
    .join("\n");
  const shopTitle = state.user?.shopName || "StockPulse Shop";
  const orderText = `Hello ${po.supplierName},\n\nPlease supply the following restock order for ${shopTitle} (PO Ref: ${po.poNumber}):\n${orderSummaryLines}\n\nEstimated Total: ${formatMoney(po.totalAmount)}\nOrdered By: ${po.createdBy}`;

  if (sendVia === "GMAIL" && supplierEmail) {
    const gmailUrl = `https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(supplierEmail)}&su=${encodeURIComponent(`Restock Order ${po.poNumber} from ${shopTitle}`)}&body=${encodeURIComponent(orderText)}`;
    window.open(gmailUrl, "_blank", "noopener,noreferrer");
  } else if (sendVia === "WHATSAPP" && supplierPhone) {
    const digits = supplierPhone.replace(/\D/g, "");
    const waUrl = `https://wa.me/${digits}?text=${encodeURIComponent(orderText)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  showToast(`Order ${po.poNumber} placed! Sent to ${po.supplierName}, stock added & purchase bill ready.`, "success");

  renderInvoiceModal({
    modalHeading: "Supplier Purchase Order / Restock Bill",
    receiptTitle: "SUPPLIER PURCHASE ORDER & RESTOCK BILL",
    partyLabel: "SUPPLIER",
    staffLabel: "ORDERED BY",
    footerThanks: "STOCK RESUPPLIED TO INVENTORY - THANK YOU !!",
    invoiceNumber: po.poNumber,
    createdAt: po.createdAt,
    customerName: po.supplierName,
    customerPhone: po.supplierPhone,
    partyEmail: po.supplierEmail,
    paymentMethod: `ORDER (${po.sendVia})`,
    createdBy: po.createdBy,
    subtotal: po.subtotal,
    discountAmount: 0,
    taxAmount: 0,
    totalAmount: po.totalAmount,
    items: po.items
  });
  openModal("invoiceModal");
  return po;
}

function getSuggestedRestockQty(product) {
  return Math.max(10, (Number(product.lowStockThreshold || 5) * 3) - Number(product.quantity || 0));
}

function syncLowStockIntoRestockCart(forceAll = false) {
  if (forceAll) {
    state.restockDismissedIds.clear();
  }
  const activeIds = new Set(state.products.map((p) => Number(p.id)));
  state.restockCart = state.restockCart.filter((entry) => activeIds.has(Number(entry.productId)));

  let added = 0;
  for (let i = 0; i < state.lowStock.length; i += 1) {
    const p = state.lowStock[i];
    const pid = Number(p.id);
    if (!forceAll && state.restockDismissedIds.has(pid)) continue;
    const existing = state.restockCart.find((it) => Number(it.productId) === pid);
    if (!existing) {
      state.restockCart.push({
        productId: pid,
        quantity: getSuggestedRestockQty(p),
        source: "AUTO_LOW"
      });
      added += 1;
    }
  }
  updateRestockNavBadge();
  return added;
}

function updateRestockNavBadge() {
  const badge = document.getElementById("restockCartNavBadge");
  const headBadge = document.getElementById("rcCartItemCountBadge");
  const count = state.restockCart.length;
  if (badge) {
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);
  }
  if (headBadge) {
    headBadge.textContent = `${count} ${count === 1 ? "item" : "items"}`;
  }
}

window.addToRestockCart = function (productId, deltaQty = 1, source = "MANUAL", setExact = false) {
  const pid = Number(productId);
  const prod = state.products.find((p) => Number(p.id) === pid);
  state.restockDismissedIds.delete(pid);
  const existing = state.restockCart.find((it) => Number(it.productId) === pid);
  const addAmount = Math.max(1, Number(deltaQty || 1));

  if (existing) {
    existing.quantity = setExact ? addAmount : existing.quantity + addAmount;
  } else {
    state.restockCart.push({
      productId: pid,
      quantity: prod && prod.lowStock && !setExact && addAmount === 1 ? getSuggestedRestockQty(prod) : addAmount,
      source: prod && prod.lowStock ? "AUTO_LOW" : source
    });
  }
  updateRestockNavBadge();
  renderRestockCatalog();
  renderRestockCart();
  if (prod && !setExact) {
    showToast(`${prod.name} added to Vendor Restock Cart.`, "info");
  }
};

window.setRestockCartQty = function (productId, nextQty) {
  const pid = Number(productId);
  const qty = Number(nextQty || 0);
  if (qty <= 0) {
    window.removeFromRestockCart(pid);
    return;
  }
  const existing = state.restockCart.find((it) => Number(it.productId) === pid);
  if (existing) {
    existing.quantity = Math.floor(qty);
    renderRestockCatalog();
    renderRestockCart();
  }
};

window.removeFromRestockCart = function (productId) {
  const pid = Number(productId);
  state.restockDismissedIds.add(pid);
  state.restockCart = state.restockCart.filter((it) => Number(it.productId) !== pid);
  updateRestockNavBadge();
  renderRestockCatalog();
  renderRestockCart();
};

function renderRestockCatalog() {
  const grid = document.getElementById("rcProductGrid");
  if (!grid) return;

  const search = (document.getElementById("rcProductSearch")?.value || "").trim().toLowerCase();
  const catId = document.getElementById("rcCategoryFilter")?.value || "";
  const lowOnly = Boolean(document.getElementById("rcLowOnlyFilter")?.checked);

  let rows = state.products.filter((p) => {
    if (catId && String(p.categoryId) !== String(catId)) return false;
    if (lowOnly && !p.lowStock) return false;
    if (search) {
      const hay = `${p.sku} ${p.name} ${p.categoryName}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  rows = [...rows].sort((a, b) => Number(b.lowStock) - Number(a.lowStock) || a.quantity - b.quantity);

  if (!rows.length) {
    grid.innerHTML = `<p class="empty-state">No matching products found. Use + Add Product to Stock to create one.</p>`;
    return;
  }

  grid.innerHTML = rows.map((p) => {
    const inCart = state.restockCart.find((it) => Number(it.productId) === Number(p.id));
    const unitCost = Number(p.costPrice != null ? p.costPrice : p.price || 0);
    const badgeCls = p.quantity === 0 ? "badge-error" : p.lowStock ? "badge-warn" : "badge-success";
    const badgeTxt = p.quantity === 0 ? "Out of Stock" : p.lowStock ? "Low Stock" : "In Stock";
    return `
      <div class="product-tile rc-product-card ${p.lowStock ? "is-low" : ""}">
        <div class="tile-top">
          <span class="tile-sku">${escapeHtml(p.sku)}</span>
          <span class="badge ${badgeCls}">${badgeTxt}</span>
        </div>
        <strong class="tile-name">${escapeHtml(p.name)}</strong>
        <span class="tile-cat">${escapeHtml(p.categoryName || "Catalog")} | ${p.quantity} / ${p.lowStockThreshold} ${escapeHtml(p.unit)}</span>
        <div class="rc-card-bottom">
          <span class="tile-price">Cost ${formatMoney(unitCost)}</span>
          <button type="button" class="btn-primary btn-sm rc-add-btn" onclick="addToRestockCart(${p.id}, 5, 'MANUAL')">
            ${inCart ? `In Cart (${inCart.quantity}) +5` : "+ Add to Cart"}
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function renderRestockCart() {
  const listEl = document.getElementById("rcCartList");
  const autoBanner = document.getElementById("rcAutoBanner");
  if (!listEl) return;

  updateRestockNavBadge();

  const nameInput = document.getElementById("rcSupplierName");
  const phoneInput = document.getElementById("rcSupplierPhone");
  const emailInput = document.getElementById("rcSupplierEmail");
  const sendViaEl = document.getElementById("rcSendVia");
  if (state.user) {
    if (nameInput && !nameInput.value && state.user.supplierName) nameInput.value = state.user.supplierName;
    if (phoneInput && !phoneInput.value && state.user.supplierPhone) phoneInput.value = state.user.supplierPhone;
    if (emailInput && !emailInput.value && state.user.supplierEmail) emailInput.value = state.user.supplierEmail;
    if (sendViaEl && sendViaEl.dataset.userTouched !== "1") {
      if (state.user.supplierEmail) sendViaEl.value = "GMAIL";
      else if (state.user.supplierPhone) sendViaEl.value = "WHATSAPP";
      else sendViaEl.value = "DIRECT";
    }
  }

  if (autoBanner) {
    autoBanner.textContent = state.lowStock.length
      ? `${state.lowStock.length} low-stock SKU${state.lowStock.length === 1 ? "" : "s"} automatically detected and queued. Adjust quantities or add more items, then click Place Order.`
      : "No critical low-stock SKUs right now. Add any product manually from the left catalog to restock.";
  }

  if (!state.restockCart.length) {
    listEl.innerHTML = `<p class="empty-state">No restock items in cart. Add products from the catalog or click Sync Low Stock.</p>`;
    document.getElementById("rcSummarySkus").textContent = "0";
    document.getElementById("rcSummaryUnits").textContent = "0";
    document.getElementById("rcSummaryTotal").textContent = formatMoney(0);
    return;
  }

  let totalUnits = 0;
  let totalCost = 0;

  listEl.innerHTML = state.restockCart.map((entry) => {
    const p = state.products.find((item) => Number(item.id) === Number(entry.productId));
    if (!p) return "";
    const unitCost = Number(p.costPrice != null ? p.costPrice : p.price || 0);
    const qty = Math.max(1, Number(entry.quantity || 1));
    const lineCost = unitCost * qty;
    totalUnits += qty;
    totalCost += lineCost;
    const isAuto = entry.source === "AUTO_LOW" || p.lowStock;
    return `
      <div class="cart-row rc-cart-item">
        <div class="cart-row-info rc-item-info">
          <div class="rc-item-title-row">
            <strong>${escapeHtml(p.name)}</strong>
            <span class="rc-source-tag ${isAuto ? "is-auto" : "is-manual"}">${isAuto ? "Auto: Low Stock" : "Added Manually"}</span>
          </div>
          <span>${escapeHtml(p.sku)} | Stock: ${p.quantity}/${p.lowStockThreshold} ${escapeHtml(p.unit)} | ${formatMoney(unitCost)} each</span>
        </div>
        <div class="rc-item-controls">
          <div class="cart-row-controls">
            <button type="button" class="qty-btn" onclick="setRestockCartQty(${p.id}, ${qty - 1})" aria-label="Decrease quantity">-</button>
            <input type="number" class="rc-inline-qty" min="1" step="1" value="${qty}" onchange="setRestockCartQty(${p.id}, this.value)" aria-label="Restock quantity">
            <button type="button" class="qty-btn" onclick="setRestockCartQty(${p.id}, ${qty + 1})" aria-label="Increase quantity">+</button>
          </div>
          <div class="rc-item-price-col">
            <strong>${formatMoney(lineCost)}</strong>
            <button type="button" class="link-btn danger-text rc-remove-btn" onclick="removeFromRestockCart(${p.id})">Remove</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  document.getElementById("rcSummarySkus").textContent = String(state.restockCart.length);
  document.getElementById("rcSummaryUnits").textContent = String(totalUnits);
  document.getElementById("rcSummaryTotal").textContent = formatMoney(totalCost);
}

document.getElementById("rcProductSearch").addEventListener("input", renderRestockCatalog);
document.getElementById("rcCategoryFilter").addEventListener("change", renderRestockCatalog);
document.getElementById("rcLowOnlyFilter").addEventListener("change", renderRestockCatalog);
document.getElementById("rcSendVia").addEventListener("change", (e) => {
  e.target.dataset.userTouched = "1";
});

document.getElementById("rcCreateProductBtn").addEventListener("click", () => {
  pendingAddNewProductToRestockCart = true;
  openProductModal(null);
});

document.getElementById("rcSyncLowStockBtn").addEventListener("click", () => {
  const added = syncLowStockIntoRestockCart(true);
  renderRestockCatalog();
  renderRestockCart();
  showToast(
    state.lowStock.length
      ? `Synced ${state.lowStock.length} low-stock SKU${state.lowStock.length === 1 ? "" : "s"} (${added} newly queued).`
      : "No low-stock SKUs right now.",
    "info"
  );
});

document.getElementById("rcClearCartBtn").addEventListener("click", () => {
  state.restockCart.forEach((it) => state.restockDismissedIds.add(Number(it.productId)));
  state.restockCart = [];
  updateRestockNavBadge();
  renderRestockCatalog();
  renderRestockCart();
  showToast("Restock cart cleared.", "info");
});

document.getElementById("rcVendorForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = document.getElementById("rcFormError");
  errEl.classList.add("hidden");

  const supplierName = document.getElementById("rcSupplierName").value.trim();
  const supplierPhone = document.getElementById("rcSupplierPhone").value.trim();
  const supplierEmail = document.getElementById("rcSupplierEmail").value.trim();
  const sendVia = document.getElementById("rcSendVia").value;
  const items = state.restockCart
    .filter((it) => Number(it.quantity) >= 1)
    .map((it) => ({ productId: Number(it.productId), quantity: Number(it.quantity) }));

  if (!items.length) {
    errEl.textContent = "Add at least one product to the Restock Cart before placing an order.";
    errEl.classList.remove("hidden");
    return;
  }
  if (!supplierName) {
    errEl.textContent = "Enter the vendor or supplier name.";
    errEl.classList.remove("hidden");
    return;
  }
  if (sendVia === "GMAIL" && !supplierEmail) {
    errEl.textContent = "Enter the vendor Gmail address to send via Gmail.";
    errEl.classList.remove("hidden");
    return;
  }
  if (sendVia === "WHATSAPP" && supplierPhone.replace(/\D/g, "").length < 8) {
    errEl.textContent = "Enter a valid vendor WhatsApp phone number to send via WhatsApp.";
    errEl.classList.remove("hidden");
    return;
  }

  const placeBtn = document.getElementById("rcPlaceOrderBtn");
  placeBtn.disabled = true;
  placeBtn.textContent = "Placing Order & Sending to Vendor...";
  try {
    await executeSupplierRestockOrder({ supplierName, supplierPhone, supplierEmail, sendVia, items });
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    placeBtn.disabled = false;
    placeBtn.textContent = "Place Order & Send to Vendor";
  }
});

document.getElementById("supplierRestockForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = document.getElementById("restockFormError");
  errEl.classList.add("hidden");

  const supplierName = document.getElementById("restockSupName").value.trim();
  const supplierPhone = document.getElementById("restockSupPhone").value.trim();
  const supplierEmail = document.getElementById("restockSupEmail").value.trim();
  const sendVia = document.getElementById("restockSendVia").value;

  const items = [];
  document.querySelectorAll("#restockItemsBody tr[data-product-id]").forEach(row => {
    const chk = row.querySelector("[data-restock-check]");
    const qtyInput = row.querySelector("[data-restock-qty]");
    const qty = Number(qtyInput.value || 0);
    if (chk.checked && qty >= 1) {
      items.push({ productId: Number(row.dataset.productId), quantity: qty });
    }
  });

  if (!items.length) {
    errEl.textContent = "Select at least one item with quantity 1 or more.";
    errEl.classList.remove("hidden");
    return;
  }

  if (sendVia === "GMAIL" && !supplierEmail) {
    errEl.textContent = "Enter the supplier's Gmail address to send via Gmail.";
    errEl.classList.remove("hidden");
    return;
  }
  if (sendVia === "WHATSAPP" && supplierPhone.replace(/\D/g, "").length < 8) {
    errEl.textContent = "Enter a valid supplier phone/WhatsApp number to send via WhatsApp.";
    errEl.classList.remove("hidden");
    return;
  }

  const submitBtn = document.getElementById("submitRestockOrderBtn");
  submitBtn.disabled = true;
  submitBtn.textContent = "Sending order & adding stock...";

  try {
    await executeSupplierRestockOrder({ supplierName, supplierPhone, supplierEmail, sendVia, items });
    closeModal("supplierRestockModal");
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Send to Supplier, Add Stock & Print Bill";
  }
});

document.querySelectorAll("[data-close-modal]").forEach(btn => {
  btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
});
document.querySelectorAll(".modal-overlay").forEach(overlay => {
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal(overlay.id);
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll(".modal-overlay:not(.hidden)").forEach(m => closeModal(m.id));
  }
});

let activeHoverEl = null;

function hideGlobalHoverCard() {
  if (activeHoverEl) {
    activeHoverEl.classList.remove("is-highlighted");
    activeHoverEl = null;
  }
  const card = document.getElementById("globalHoverCard");
  if (card) card.classList.add("hidden");
}

function resolveHoverPayload(type, id) {
  if (type === "product") {
    const p = state.products.find(item => String(item.id) === String(id));
    if (!p) return null;
    const price = Number(p.price || 0);
    const cost = Number(p.costPrice || 0);
    const margin = price - cost;
    const marginPct = price > 0 ? Math.round((margin / price) * 100) : 0;
    const stockVal = cost * Number(p.quantity || 0);
    const badge = p.quantity === 0 ? "Out of Stock" : p.lowStock ? "Low Stock" : "In Stock";
    return {
      title: p.name,
      badge,
      badgeActive: p.quantity > 0 && !p.lowStock,
      primary: formatMoney(price),
      meta: `${p.sku} | ${p.categoryName} | ${p.quantity} ${p.unit} left`,
      extra: `Cost ${formatMoney(cost)} | Margin ${marginPct}% | Val ${formatMoney(stockVal)}`
    };
  }

  if (type === "invoice") {
    const source = state.allSales && state.allSales.length ? state.allSales : state.sales;
    const s = source.find(item => String(item.id) === String(id));
    if (!s) return null;
    const itemsPreview = (s.items || []).slice(0, 2)
      .map(it => `${it.productName} x${it.quantity}`)
      .join(", ");
    const moreCount = (s.items || []).length > 2 ? ` +${s.items.length - 2} more` : "";
    return {
      title: s.invoiceNumber,
      badge: s.paymentMethod || "SALE",
      badgeActive: true,
      primary: formatMoney(s.totalAmount),
      meta: `${s.customerName || "Walk-in"} | ${formatDateTime(s.createdAt)}`,
      extra: `${itemsPreview || `${(s.items || []).length} items`}${moreCount} | By ${s.createdBy || "-"}`
    };
  }

  if (type === "category") {
    const breakdown = state.report?.categoryBreakdown || [];
    const c = breakdown.find(item => String(item.categoryName) === String(id));
    if (!c) return null;
    const totalVal = Number(state.report?.inventoryValuation || 0);
    const sharePct = totalVal > 0 ? Math.round((Number(c.stockValue || 0) / totalVal) * 100) : 0;
    return {
      title: c.categoryName,
      badge: `${sharePct}% Share`,
      badgeActive: true,
      primary: formatMoney(c.stockValue),
      meta: `${c.productCount} active SKUs | ${c.totalUnits} total units`,
      extra: `Category valuation share: ${sharePct}% of total inventory`
    };
  }

  return null;
}

function showGlobalHoverCard(targetEl) {
  const card = document.getElementById("globalHoverCard");
  if (!card || !targetEl) return;
  if (targetEl.classList.contains("trial-blurred-row") || targetEl.closest(".is-trial-locked")) {
    hideGlobalHoverCard();
    return;
  }

  const payload = resolveHoverPayload(targetEl.dataset.hoverType, targetEl.dataset.hoverId);
  if (!payload) {
    hideGlobalHoverCard();
    return;
  }

  if (activeHoverEl && activeHoverEl !== targetEl) {
    activeHoverEl.classList.remove("is-highlighted");
  }
  activeHoverEl = targetEl;
  activeHoverEl.classList.add("is-highlighted");

  document.getElementById("ghcTitle").textContent = payload.title;
  const badgeEl = document.getElementById("ghcBadge");
  badgeEl.textContent = payload.badge;
  badgeEl.classList.toggle("is-active", Boolean(payload.badgeActive));
  document.getElementById("ghcPrimary").textContent = payload.primary;
  document.getElementById("ghcMeta").textContent = payload.meta;
  document.getElementById("ghcExtra").textContent = payload.extra;

  card.classList.remove("hidden");
  const rect = targetEl.getBoundingClientRect();
  const cw = card.offsetWidth || 235;
  const ch = card.offsetHeight || 92;
  const left = Math.max(12, Math.min(rect.left + rect.width / 2 - cw / 2, window.innerWidth - cw - 12));
  const top = rect.top - ch - 10 >= 12 ? rect.top - ch - 10 : Math.min(window.innerHeight - ch - 12, rect.bottom + 10);
  card.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
}

function initGlobalHoverHighlights() {
  if (!appShell) return;

  appShell.addEventListener("pointerover", (e) => {
    const target = e.target.closest ? e.target.closest("[data-hover-type]") : null;
    if (!target) {
      hideGlobalHoverCard();
      return;
    }
    showGlobalHoverCard(target);
  });

  appShell.addEventListener("pointerout", (e) => {
    if (!activeHoverEl) return;
    const related = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest("[data-hover-type]") : null;
    if (!related) {
      hideGlobalHoverCard();
    }
  });

  appShell.addEventListener("focusin", (e) => {
    const target = e.target.closest ? e.target.closest("[data-hover-type]") : null;
    if (target) showGlobalHoverCard(target);
  });

  appShell.addEventListener("focusout", (e) => {
    const related = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest("[data-hover-type]") : null;
    if (!related) hideGlobalHoverCard();
  });

  window.addEventListener("scroll", hideGlobalHoverCard, true);
}

initGlobalHoverHighlights();

window.addEventListener("offline", () => {
  dismissedDownOverlay = false;
  showRadarStatus("down", "Browser went offline");
});
window.addEventListener("online", () => {
  retryRadarConnection();
});
window.addEventListener("hashchange", () => {
  const h = window.location.hash;
  if (h === "#404" || h === "#/404" || (h.startsWith("#/") && !document.getElementById(h.slice(2)))) {
    showRadarStatus("404");
  }
});
if (authHealthBadge) {
  authHealthBadge.style.cursor = "pointer";
  authHealthBadge.title = "Check connection status";
  authHealthBadge.addEventListener("click", () => {
    if (authHealthBadge.classList.contains("badge-error")) {
      dismissedDownOverlay = false;
      showRadarStatus("down", "Backend offline");
    }
  });
}
if (apiStatusPill) {
  apiStatusPill.style.cursor = "pointer";
  apiStatusPill.title = "Check connection status";
  apiStatusPill.addEventListener("click", () => {
    if (apiStatusPill.classList.contains("badge-error")) {
      dismissedDownOverlay = false;
      showRadarStatus("down", "Backend offline");
    }
  });
}

async function bootstrap() {
  initPasswordToggles();
  const params = new URLSearchParams(window.location.search);
  const hashVal = window.location.hash || "";
  if (params.get("notfound") === "1" || hashVal === "#404" || hashVal === "#/404") {
    showRadarStatus("404");
  }

  if (params.get("paid") === "1") {
    const tier = params.get("tier") || "Retail Store";
    const cycle = params.get("cycle") || "YEARLY";
    const txn = params.get("txn") || "TXN-PAID";
    const method = params.get("method") === "BANK" ? "Bank Transfer (IFSC)" : "Card / IFSC";
    const last4 = params.get("last4") || "";
    const activeToken = state.token || localStorage.getItem(RENEWAL_TOKEN_KEY) || "";

    if (activeToken) {
      state.token = activeToken;
      localStorage.setItem(TOKEN_KEY, activeToken);
      try {
        const upgraded = await apiRequest("/api/auth/upgrade-plan", {
          method: "POST",
          body: JSON.stringify({ plan: cycle, cardLast4: last4 })
        });
        localStorage.removeItem(RENEWAL_TOKEN_KEY);
        await checkApiHealth();
        if (setLoggedInUI(upgraded, { suppressAlert: true })) {
          await loadAllData();
        }
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, "", "index.html");
        }
        const newEndTxt = getPlanEndIso(upgraded) ? ` Valid until ${formatDateTime(getPlanEndIso(upgraded))}.` : "";
        showToast(`Transaction ${txn} succeeded! ${upgraded.plan} plan active.${newEndTxt}`, "success");
        return;
      } catch {
        // Fall through to prefill registration if token invalid
      }
    }

    applyPaidPlanToRegisterForm(tier, cycle, txn, method);
    switchAuthTab("register");
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", "index.html#authCard");
    }
    setTimeout(() => {
      document.getElementById("authCard").scrollIntoView({ block: "center" });
      document.getElementById("regShopName").focus();
      showToast(`Transaction ${txn} successful. Complete your shop registration below.`, "success");
    }, 100);
  }

  const apiUp = await checkApiHealth();
  if (!apiUp) {
    if (!dismissedDownOverlay) {
      showRadarStatus("down", "Backend server unavailable");
    }
    return;
  }
  if (!state.token) return;
  try {
    const user = await apiRequest("/api/auth/me");
    if (setLoggedInUI(user)) {
      await loadAllData();
    }
  } catch (err) {
    if (err && err.message === "Unauthorized") {
      logout();
    } else if (!state.user) {
      logout();
    }
  }
}

bootstrap();
