"use strict";

/* Vanilla JS port of Kokonut UI CurrencyTransfer for StockPulse payment progress & completion */
(function (global) {
  const STEP_MS = 950;
  const FIRST_DONE = 1;
  const WAIT_AT = 3;
  const COPIED_MS = 1500;
  const DIGIT_STAGGER_MS = 30;
  const NOT_LETTER = /[^\p{L}]+/u;

  function formatNumber(value, locale, digits) {
    try {
      return new Intl.NumberFormat(locale || "en-IN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(Number(value || 0));
    } catch {
      return Number(value || 0).toFixed(digits);
    }
  }

  function getCurrencySymbol(currency, locale) {
    if (currency === "INR") return "\u20B9";
    if (currency === "USD") return "$";
    if (currency === "EUR") return "\u20AC";
    if (currency === "GBP") return "\u00A3";
    try {
      const parts = new Intl.NumberFormat(locale || "en-US", {
        style: "currency",
        currency,
        currencyDisplay: "narrowSymbol",
      }).formatToParts(0);
      return (parts.find((p) => p.type === "currency") || {}).value || currency.charAt(0);
    } catch {
      return currency.charAt(0);
    }
  }

  function symbolOf(account, locale) {
    return account.symbol || getCurrencySymbol(account.currency, locale);
  }

  function initialsOf(name) {
    const letters = String(name || "SP")
      .split(NOT_LETTER)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
    return letters || "SP";
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function buildOdometerHtml(formattedStr) {
    const chars = Array.from(formattedStr);
    return chars
      .map((char, index) => {
        const fromRight = chars.length - index;
        const digit = Number.parseInt(char, 10);
        if (Number.isNaN(digit)) {
          return `<span class="ct-od-sep" data-ct-key="s-${fromRight}">${escapeHtml(char)}</span>`;
        }
        const digitsStrip = "0123456789"
          .split("")
          .map((n) => `<span class="ct-od-n">${n}</span>`)
          .join("");
        return `
          <span class="ct-od-win" data-ct-key="d-${fromRight}">
            <span class="ct-od-ghost" aria-hidden="true">0</span>
            <span class="ct-digit-strip" style="transform: translateY(${-digit * 10}%); transition-delay: ${(fromRight - 1) * DIGIT_STAGGER_MS}ms;">
              ${digitsStrip}
            </span>
          </span>
        `;
      })
      .join("");
  }

  function renderStepNodeSvg(stepState) {
    if (stepState === "done") {
      return `
        <svg class="ct-node-tick" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path class="ct-tick-path" d="M2.5 6.25 5 8.5l4.5-5" pathLength="1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"/>
        </svg>
      `;
    }
    if (stepState === "active") {
      return `
        <span class="ct-node-spin-wrap" aria-hidden="true">
          <svg class="ct-node-spin" viewBox="0 0 20 20" fill="none">
            <path d="M10 1.25A8.75 8.75 0 0 1 18.75 10" stroke="currentColor" stroke-linecap="round" stroke-width="1.6"/>
          </svg>
        </span>
      `;
    }
    if (stepState === "failed") {
      return `
        <svg class="ct-node-x" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-linecap="round" stroke-width="2"/>
        </svg>
      `;
    }
    return "";
  }

  function create(container, initialOptions) {
    if (!container) return null;

    const defaults = {
      from: {
        amount: 2999,
        currency: "INR",
        symbol: "\u20B9",
        bank: "Customer Card",
        last4: "4242",
      },
      to: {
        amount: 2999,
        currency: "INR",
        symbol: "\u20B9",
        bank: "StockPulse Merchant",
        last4: "8841",
        name: "StockPulse Treasury",
      },
      rate: 1,
      txnId: "TXN-" + Date.now().toString().slice(-6),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      status: undefined,
      autoComplete: true,
      locale: "en-IN",
      onRetry: null,
      onComplete: null,
    };

    let opts = Object.assign({}, defaults, initialOptions || {});
    let stepTimer = null;
    let completeTimer = null;
    let copiedTimer = null;

    const state = {
      status: opts.status || "processing",
      done: FIRST_DONE,
      copied: false,
      completedNotified: false,
    };

    function clearTimers() {
      if (stepTimer) {
        clearTimeout(stepTimer);
        stepTimer = null;
      }
      if (completeTimer) {
        clearTimeout(completeTimer);
        completeTimer = null;
      }
    }

    function getDisplayInfo() {
      const from = opts.from || defaults.from;
      const to = opts.to || defaults.to;
      const locale = opts.locale || "en-IN";
      const current = state.status;
      const effectiveDone = current === "completed" ? 4 : state.done;
      const converted = effectiveDone >= 2;
      const shown = converted ? to : from;
      const fromSym = symbolOf(from, locale);
      const toSym = symbolOf(to, locale);
      const recipient = to.name || to.bank;
      const toAccount = `${to.bank}${to.last4 ? ` **${to.last4}` : ""}`;
      const fromAccount = `${from.bank}${from.last4 ? ` **${from.last4}` : ""}`;
      const rateText = from.currency === to.currency
        ? `1 ${from.currency} = 1.0000 ${to.currency} (Direct INR)`
        : `1 ${from.currency} = ${formatNumber(opts.rate, locale, 4)} ${to.currency}`;
      const arrived = current === "completed";

      const steps = [
        { id: "paid", title: "Payment received", detail: `From ${fromAccount}` },
        {
          id: "converted",
          title: from.currency === to.currency ? `Authorized in ${to.currency}` : `Converted to ${to.currency}`,
          detail: rateText,
        },
        { id: "sent", title: `Sent to ${to.bank}`, detail: toAccount },
        {
          id: "arrived",
          title: arrived ? "Arrived" : "Arriving",
          detail: arrived ? `${recipient} settled and ready` : "Usually within a few seconds",
        },
      ];

      return {
        from,
        to,
        locale,
        current,
        effectiveDone,
        converted,
        shown,
        fromSym,
        toSym,
        recipient,
        toAccount,
        fromAccount,
        arrived,
        steps,
      };
    }

    function stepStateOf(index, effectiveDone, currentStatus) {
      if (index < effectiveDone) return "done";
      if (index === effectiveDone) return currentStatus === "failed" ? "failed" : "active";
      return "pending";
    }

    function buildStructure() {
      const info = getDisplayInfo();
      const formattedShown = formatNumber(info.shown.amount, info.locale, 2);
      const fromFormatted = formatNumber(info.from.amount, info.locale, 2);
      const toFormatted = formatNumber(info.to.amount, info.locale, 2);

      container.className = "ct-card";
      container.innerHTML = `
        <output aria-live="polite" class="ct-sr-only" data-ct-live></output>
        <div class="ct-head">
          <div class="ct-avatar" aria-hidden="true">${escapeHtml(initialsOf(info.recipient))}</div>
          <div class="ct-head-meta">
            <p class="ct-recipient">${escapeHtml(info.recipient)}</p>
            <p class="ct-subacct">${escapeHtml(info.toAccount)}</p>
          </div>
          <span class="ct-status-badge is-${info.current}" data-ct-badge>
            <span class="ct-status-label" data-ct-badge-text>${
              info.current === "completed" ? "Arrived" : info.current === "failed" ? "Failed" : "In progress"
            }</span>
          </span>
        </div>

        <div class="ct-amount-block">
          <p class="ct-amount-row">
            <span class="ct-sr-only" data-ct-amount-sr>${escapeHtml(formattedShown)} ${escapeHtml(info.shown.currency)}</span>
            <span class="ct-swap-wrap" aria-hidden="true" data-ct-swap>
              <span class="ct-swap-sym ${info.converted ? "is-hidden" : ""}" data-ct-sym-from>${escapeHtml(info.fromSym)}</span>
              <span class="ct-swap-sym ${!info.converted ? "is-hidden" : ""}" data-ct-sym-to>${escapeHtml(info.toSym)}</span>
            </span>
            <span class="ct-odometer" aria-hidden="true" data-ct-odometer>${buildOdometerHtml(formattedShown)}</span>
          </p>
          <p class="ct-conversion-sub">
            ${escapeHtml(fromFormatted)} ${escapeHtml(info.from.currency)} sent &middot; ${escapeHtml(toFormatted)} ${escapeHtml(info.to.currency)} received
          </p>
        </div>

        <ol class="ct-steps" data-ct-steps>
          ${info.steps
            .map((step, index) => {
              const sState = stepStateOf(index, info.effectiveDone, info.current);
              const isLast = index === info.steps.length - 1;
              return `
                <li class="ct-step-item" data-ct-step-index="${index}">
                  <div class="ct-step-rail-col">
                    <span class="ct-step-node is-${sState}" data-ct-node>${renderStepNodeSvg(sState)}</span>
                    ${
                      !isLast
                        ? `<span class="ct-rail-track"><span class="ct-rail-fill ${index < info.effectiveDone ? "is-full" : ""}" data-ct-rail></span></span>`
                        : ""
                    }
                  </div>
                  <div class="ct-step-copy ${!isLast ? "ct-step-pb" : ""}">
                    <p class="ct-step-title is-${sState}" data-ct-step-title>${
                      escapeHtml(sState === "failed" ? "Could not complete" : step.title)
                    }</p>
                    <p class="ct-step-detail is-${sState}" data-ct-step-detail>${
                      escapeHtml(sState === "failed" ? `Refunded to ${info.fromAccount}` : step.detail)
                    }</p>
                    <button type="button" class="ct-retry-btn hidden" data-ct-retry>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                      Retry
                    </button>
                  </div>
                </li>
              `;
            })
            .join("")}
        </ol>

        <div class="ct-footer">
          <button type="button" class="ct-txn-btn" data-ct-copy aria-label="Copy reference ${escapeHtml(opts.txnId)}">
            <span>${escapeHtml(opts.txnId)}</span>
            <span class="ct-copy-icons" aria-hidden="true">
              <svg class="ct-copy-ic ${state.copied ? "is-hidden" : ""}" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              <svg class="ct-check-ic ${!state.copied ? "is-hidden" : ""}" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </span>
          </button>
          <span class="ct-time-note">Rate locked ${escapeHtml(opts.timestamp)}</span>
        </div>
      `;

      const copyBtn = container.querySelector("[data-ct-copy]");
      if (copyBtn) {
        copyBtn.addEventListener("click", () => {
          if (!navigator.clipboard || !navigator.clipboard.writeText) return;
          navigator.clipboard
            .writeText(opts.txnId)
            .then(() => {
              state.copied = true;
              updateCopyUi();
              if (copiedTimer) clearTimeout(copiedTimer);
              copiedTimer = setTimeout(() => {
                state.copied = false;
                updateCopyUi();
              }, COPIED_MS);
            })
            .catch(() => {});
        });
      }

      container.querySelectorAll("[data-ct-retry]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (typeof opts.onRetry === "function") {
            opts.onRetry();
          } else {
            restart();
          }
        });
      });
    }

    function updateCopyUi() {
      const copyIc = container.querySelector(".ct-copy-ic");
      const checkIc = container.querySelector(".ct-check-ic");
      const copyBtn = container.querySelector("[data-ct-copy]");
      if (copyIc) copyIc.classList.toggle("is-hidden", state.copied);
      if (checkIc) checkIc.classList.toggle("is-hidden", !state.copied);
      if (copyBtn) {
        copyBtn.setAttribute(
          "aria-label",
          state.copied ? "Reference copied" : `Copy reference ${opts.txnId}`
        );
      }
    }

    function updateUi() {
      const info = getDisplayInfo();
      const badgeEl = container.querySelector("[data-ct-badge]");
      const badgeTextEl = container.querySelector("[data-ct-badge-text]");
      const symFromEl = container.querySelector("[data-ct-sym-from]");
      const symToEl = container.querySelector("[data-ct-sym-to]");
      const odoEl = container.querySelector("[data-ct-odometer]");
      const srAmountEl = container.querySelector("[data-ct-amount-sr]");
      const liveEl = container.querySelector("[data-ct-live]");

      if (badgeEl) {
        badgeEl.className = `ct-status-badge is-${info.current}`;
      }
      if (badgeTextEl) {
        badgeTextEl.textContent =
          info.current === "completed" ? "Arrived" : info.current === "failed" ? "Failed" : "In progress";
      }

      if (symFromEl) symFromEl.classList.toggle("is-hidden", info.converted);
      if (symToEl) symToEl.classList.toggle("is-hidden", !info.converted);

      const formattedShown = formatNumber(info.shown.amount, info.locale, 2);
      if (srAmountEl) srAmountEl.textContent = `${formattedShown} ${info.shown.currency}`;

      // Update odometer digit strips in place when character structure matches, otherwise rebuild
      if (odoEl) {
        const chars = Array.from(formattedShown);
        const existingWins = odoEl.children;
        const canPatchInPlace = existingWins.length === chars.length && chars.every((ch, idx) => {
          const fromRight = chars.length - idx;
          const isDigit = !Number.isNaN(Number.parseInt(ch, 10));
          const expectedKey = (isDigit ? "d-" : "s-") + fromRight;
          return existingWins[idx].getAttribute("data-ct-key") === expectedKey;
        });

        if (canPatchInPlace) {
          chars.forEach((ch, idx) => {
            const digit = Number.parseInt(ch, 10);
            if (!Number.isNaN(digit)) {
              const strip = existingWins[idx].querySelector(".ct-digit-strip");
              if (strip) {
                strip.style.transform = `translateY(${-digit * 10}%)`;
              }
            }
          });
        } else {
          odoEl.innerHTML = buildOdometerHtml(formattedShown);
        }
      }

      if (liveEl) {
        if (info.arrived) {
          liveEl.textContent = `Transfer arrived. ${formatNumber(info.to.amount, info.locale, 2)} ${info.to.currency} to ${info.recipient}.`;
        } else if (info.current === "failed") {
          liveEl.textContent = `Transfer failed. Refunded to ${info.fromAccount}.`;
        } else {
          liveEl.textContent = info.steps[Math.min(info.effectiveDone, 3)].title;
        }
      }

      info.steps.forEach((step, index) => {
        const row = container.querySelector(`[data-ct-step-index="${index}"]`);
        if (!row) return;
        const sState = stepStateOf(index, info.effectiveDone, info.current);
        const nodeEl = row.querySelector("[data-ct-node]");
        const railEl = row.querySelector("[data-ct-rail]");
        const titleEl = row.querySelector("[data-ct-step-title]");
        const detailEl = row.querySelector("[data-ct-step-detail]");
        const retryBtn = row.querySelector("[data-ct-retry]");

        if (nodeEl) {
          const prevState = nodeEl.getAttribute("data-ct-state");
          if (prevState !== sState) {
            nodeEl.setAttribute("data-ct-state", sState);
            nodeEl.className = `ct-step-node is-${sState}`;
            nodeEl.innerHTML = renderStepNodeSvg(sState);
          }
        }
        if (railEl) {
          railEl.classList.toggle("is-full", index < info.effectiveDone);
        }
        if (titleEl) {
          titleEl.className = `ct-step-title is-${sState}`;
          titleEl.textContent = sState === "failed" ? "Could not complete" : step.title;
        }
        if (detailEl) {
          detailEl.className = `ct-step-detail is-${sState}`;
          detailEl.textContent = sState === "failed" ? `Refunded to ${info.fromAccount}` : step.detail;
        }
        if (retryBtn) {
          retryBtn.classList.toggle("hidden", sState !== "failed");
        }
      });

      if (info.arrived && !state.completedNotified) {
        state.completedNotified = true;
        if (typeof opts.onComplete === "function") {
          opts.onComplete({
            txnId: opts.txnId,
            from: info.from,
            to: info.to,
            rate: opts.rate,
          });
        }
      }
    }

    function scheduleNext() {
      clearTimers();
      if (state.status !== "processing") return;

      if (state.done < WAIT_AT) {
        stepTimer = setTimeout(() => {
          state.done += 1;
          updateUi();
          scheduleNext();
        }, STEP_MS);
      } else if (opts.autoComplete) {
        completeTimer = setTimeout(() => {
          state.status = "completed";
          state.done = 4;
          updateUi();
        }, STEP_MS);
      }
    }

    function restart(nextOpts) {
      clearTimers();
      if (nextOpts) {
        opts = Object.assign({}, opts, nextOpts);
      }
      state.status = opts.status || "processing";
      state.done = FIRST_DONE;
      state.copied = false;
      state.completedNotified = false;
      buildStructure();
      updateUi();
      scheduleNext();
    }

    function setStatus(nextStatus) {
      clearTimers();
      state.status = nextStatus;
      if (nextStatus === "completed") {
        state.done = 4;
      } else if (nextStatus === "processing" && state.done >= 4) {
        state.done = FIRST_DONE;
      }
      updateUi();
      if (nextStatus === "processing") {
        scheduleNext();
      }
    }

    buildStructure();
    updateUi();
    scheduleNext();

    return {
      setStatus,
      restart,
      destroy() {
        clearTimers();
        if (copiedTimer) clearTimeout(copiedTimer);
      },
    };
  }

  global.StockPulseCurrencyTransfer = { create };
})(window);
