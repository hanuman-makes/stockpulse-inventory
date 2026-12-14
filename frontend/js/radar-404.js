"use strict";

/* Vanilla JS Block 404-7: Radar Sweep 404 & Service Down Recovery with Inline Search */
(function (global) {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const DEFAULT_ROUTES = [
    { label: "Dashboard Overview", keywords: "dashboard home kpi overview metrics", target: "view:dashboard", href: "index.html", desc: "KPIs, Sales Activity Terrain, and Watchlists" },
    { label: "Products & Categories", keywords: "products catalog sku items inventory price", target: "view:products", href: "index.html", desc: "Manage catalog SKUs, pricing, and stock levels" },
    { label: "POS Billing Counter", keywords: "pos billing checkout sale cart invoice payment", target: "view:pos", href: "index.html", desc: "Create customer invoices and process sales" },
    { label: "Sales History & Invoices", keywords: "sales history invoices receipts print", target: "view:sales", href: "index.html", desc: "Review past transactions and print receipts" },
    { label: "Inventory Audit & Resupply", keywords: "inventory audit low stock supplier restock reorder", target: "view:inventory", href: "index.html", desc: "Audit stock movements and send supplier orders" },
    { label: "Supplier Restock Cart", keywords: "restock cart vendor supplier order add to cart low stock", target: "view:restock-cart", href: "index.html", desc: "Auto-queued low-stock items and one-click vendor Place Order" },
    { label: "Reports & Analytics", keywords: "reports analytics donut calendar breakdown revenue", target: "view:reports", href: "index.html", desc: "Revenue reports, donut charts, and sales calendar" },
    { label: "Owner Sign In / Register", keywords: "login sign in register shop trial account", target: "auth", href: "index.html#authCard", desc: "Sign in or start your 3-Day Free Trial" },
    { label: "Pricing & Plans", keywords: "pricing plans monthly yearly upgrade payment", target: "pricing", href: "index.html#pricing-section", desc: "Compare Starter, Monthly, and Yearly plans" },
    { label: "Privacy Policy", keywords: "privacy policy legal data", target: "href", href: "privacy.html", desc: "Data privacy and retention terms" },
    { label: "Terms of Service", keywords: "terms service legal", target: "href", href: "terms.html", desc: "Platform usage and billing terms" }
  ];

  function create(container, initialOptions) {
    if (!container) return null;

    let opts = Object.assign(
      {
        mode: "404", // "404" | "down"
        code: "404",
        eyebrow: "SIGNAL LOST | 404",
        title: "Destination Not Found on Radar",
        description: "The page or workspace route you requested is outside our scan sector. Search below to jump back in.",
        primaryLabel: "Back to Home",
        secondaryLabel: "",
        routes: DEFAULT_ROUTES,
        onNavigate: null,
        onRetry: null,
        onSecondary: null
      },
      initialOptions || {}
    );

    let query = "";

    function getRoutes() {
      return Array.isArray(opts.routes) && opts.routes.length ? opts.routes : DEFAULT_ROUTES;
    }

    function filterRoutes(q) {
      const term = String(q || "").trim().toLowerCase();
      const all = getRoutes();
      if (!term) return all.slice(0, 5);
      return all
        .filter((r) => `${r.label} ${r.keywords || ""} ${r.desc || ""}`.toLowerCase().includes(term))
        .slice(0, 6);
    }

    function handleSelect(route) {
      if (!route) return;
      if (typeof opts.onNavigate === "function") {
        opts.onNavigate(route);
        return;
      }
      if (route.href) {
        window.location.href = route.href;
      }
    }

    function renderSuggestions(listEl) {
      if (!listEl) return;
      const matches = filterRoutes(query);
      if (!matches.length) {
        listEl.innerHTML = `<div class="r404-no-match">No matching view or page for "${escapeHtml(query)}". Try Dashboard, Products, POS, or Reports.</div>`;
        return;
      }
      listEl.innerHTML = matches
        .map(
          (r, idx) => `
            <button type="button" class="r404-result-item" data-r404-idx="${idx}">
              <span class="r404-result-dot" aria-hidden="true"></span>
              <span class="r404-result-copy">
                <strong>${escapeHtml(r.label)}</strong>
                ${r.desc ? `<small>${escapeHtml(r.desc)}</small>` : ""}
              </span>
              <span class="r404-result-go">Jump &rarr;</span>
            </button>
          `
        )
        .join("");

      listEl.querySelectorAll("[data-r404-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = matches[Number(btn.dataset.r404Idx)];
          handleSelect(item);
        });
      });
    }

    function render() {
      const isDown = opts.mode === "down";
      const code = opts.code || (isDown ? "DOWN" : "404");
      const eyebrow = opts.eyebrow || (isDown ? "SERVICE UNREACHABLE | OFFLINE" : "SECTOR NOT FOUND | 404");
      const title = opts.title || (isDown ? "Website Connection Lost" : "Page Not Found");
      const desc =
        opts.description ||
        (isDown
          ? "StockPulse could not reach the application server. Scanning for signal recovery, or search cached views below."
          : "We swept every sector and could not locate that route. Search below to navigate directly.");

      container.innerHTML = `
        <div class="r404-shell ${isDown ? "is-down" : ""}" role="region" aria-label="${escapeHtml(title)}">
          <div class="r404-radar-col" aria-hidden="true">
            <div class="r404-scope">
              <div class="r404-ring r404-ring-1"></div>
              <div class="r404-ring r404-ring-2"></div>
              <div class="r404-ring r404-ring-3"></div>
              <div class="r404-axis r404-axis-x"></div>
              <div class="r404-axis r404-axis-y"></div>
              <div class="r404-sweep"></div>
              <span class="r404-blip r404-blip-1"></span>
              <span class="r404-blip r404-blip-2"></span>
              <span class="r404-blip r404-blip-3"></span>
              <div class="r404-core">
                <span class="r404-core-code">${escapeHtml(code)}</span>
                <span class="r404-core-sub">${isDown ? "NO SIGNAL" : "NOT FOUND"}</span>
              </div>
            </div>
          </div>

          <div class="r404-content-col">
            <span class="r404-eyebrow">
              <span class="r404-pulse-dot" aria-hidden="true"></span>
              ${escapeHtml(eyebrow)}
            </span>
            <h1 class="r404-title">${escapeHtml(title)}</h1>
            <p class="r404-desc">${escapeHtml(desc)}</p>

            <form class="r404-search-form" id="r404SearchForm" novalidate>
              <div class="r404-search-box">
                <svg class="r404-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <input
                  type="search"
                  class="r404-search-input"
                  placeholder="Search Dashboard, Products, POS Billing, Reports, Pricing..."
                  aria-label="Search pages and views"
                  value="${escapeHtml(query)}"
                />
                <button type="submit" class="btn-primary r404-search-btn">Search</button>
              </div>
              <div class="r404-results" id="r404Results"></div>
            </form>

            <div class="r404-actions">
              ${
                isDown
                  ? `<button type="button" class="btn-primary" data-r404-primary>${escapeHtml(opts.primaryLabel || "Retry Connection")}</button>`
                  : `<button type="button" class="btn-primary" data-r404-primary>${escapeHtml(opts.primaryLabel || "Back to Home")}</button>`
              }
              ${
                opts.secondaryLabel
                  ? `<button type="button" class="btn-secondary" data-r404-secondary>${escapeHtml(opts.secondaryLabel)}</button>`
                  : ""
              }
              <span class="r404-status-note" id="r404StatusNote">${isDown ? "Auto-scanning port 8080..." : "Ready to navigate"}</span>
            </div>
          </div>
        </div>
      `;

      const form = container.querySelector("#r404SearchForm");
      const input = container.querySelector(".r404-search-input");
      const resultsEl = container.querySelector("#r404Results");
      const primaryBtn = container.querySelector("[data-r404-primary]");
      const secondaryBtn = container.querySelector("[data-r404-secondary]");

      renderSuggestions(resultsEl);

      if (input) {
        input.addEventListener("input", () => {
          query = input.value;
          renderSuggestions(resultsEl);
        });
      }

      if (form) {
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const matches = filterRoutes(query);
          if (matches.length) {
            handleSelect(matches[0]);
          }
        });
      }

      if (primaryBtn) {
        primaryBtn.addEventListener("click", () => {
          if (isDown && typeof opts.onRetry === "function") {
            opts.onRetry();
          } else if (typeof opts.onNavigate === "function") {
            handleSelect(getRoutes()[0]);
          } else {
            window.location.href = "index.html";
          }
        });
      }

      if (secondaryBtn) {
        secondaryBtn.addEventListener("click", () => {
          if (typeof opts.onSecondary === "function") {
            opts.onSecondary();
          } else {
            window.location.href = "index.html";
          }
        });
      }
    }

    render();

    return {
      update(nextOptions) {
        opts = Object.assign({}, opts, nextOptions || {});
        render();
      },
      setStatus(text) {
        const note = container.querySelector("#r404StatusNote");
        if (note) note.textContent = text;
      }
    };
  }

  global.StockPulseRadar404 = { create, DEFAULT_ROUTES };
})(window);
