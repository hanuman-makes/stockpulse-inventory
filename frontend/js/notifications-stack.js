"use strict";

/* Vanilla JS Notifications 2: Toast stack that expands on hover (StockPulse black-glass edition) */
(function (global) {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createManager(container) {
    if (!container) return null;

    container.className = "n2-stack";
    container.setAttribute("aria-live", "polite");

    const items = [];
    let tickTimer = null;
    let isTouchExpanded = false;
    let seq = 0;

    function clearTimers(item) {
      if (item && item._timeout) {
        clearTimeout(item._timeout);
        item._timeout = null;
      }
    }

    function ensureTickLoop() {
      const hasLiveCountdown = items.some((it) => typeof it.getCountdownMeta === "function");
      if (hasLiveCountdown && !tickTimer) {
        tickTimer = setInterval(updateLiveCountdowns, 1000);
      } else if (!hasLiveCountdown && tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    }

    function updateLiveCountdowns() {
      let needsRender = false;
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        if (typeof it.getCountdownMeta !== "function") continue;
        const meta = it.getCountdownMeta();
        if (!meta) continue;

        const card = container.querySelector(`[data-n2-id="${it.id}"]`);
        if (!card) {
          needsRender = true;
          continue;
        }
        const timerEl = card.querySelector("[data-n2-timer]");
        const badgeEl = card.querySelector("[data-n2-badge]");
        const msgEl = card.querySelector("[data-n2-msg]");
        if (timerEl && meta.countdownText) timerEl.textContent = meta.countdownText;
        if (badgeEl && meta.badgeText) badgeEl.textContent = meta.badgeText;
        if (msgEl && meta.messageText) msgEl.textContent = meta.messageText;

        if (meta.tierClass && card.dataset.tierClass !== meta.tierClass) {
          card.classList.remove("tier-healthy", "tier-week", "tier-urgent", "tier-critical", "tier-imminent", "tier-expired");
          card.classList.add(meta.tierClass);
          card.dataset.tierClass = meta.tierClass;
        }

        if (meta.expired && typeof it.onExpire === "function" && !it._expireFired) {
          it._expireFired = true;
          it.onExpire();
        }
      }
      if (needsRender) render();
    }

    function dismiss(id) {
      const idx = items.findIndex((it) => it.id === id);
      if (idx === -1) return;
      clearTimers(items[idx]);
      items.splice(idx, 1);
      if (items.length <= 1) isTouchExpanded = false;
      ensureTickLoop();
      render();
    }

    function upsert(raw) {
      const id = raw.id || `n2-${++seq}`;
      const existingIdx = items.findIndex((it) => it.id === id);
      const entry = Object.assign(
        {
          id,
          title: "Notification",
          message: "",
          tone: "info", // success | error | warn | info
          tierClass: "",
          badgeText: "",
          countdownText: "",
          persistent: false,
          priority: false,
          duration: 3600,
          primaryAction: null,
          secondaryAction: null,
          getCountdownMeta: null,
          onExpire: null
        },
        raw
      );

      if (existingIdx >= 0) {
        clearTimers(items[existingIdx]);
        items.splice(existingIdx, 1);
      }

      // Priority or newest items sit at index 0 (top/front of stack)
      items.unshift(entry);
      if (items.length > 5) {
        const overflow = items.pop();
        clearTimers(overflow);
      }

      if (!entry.persistent && entry.duration > 0) {
        entry._timeout = setTimeout(() => dismiss(entry.id), entry.duration);
      }

      ensureTickLoop();
      render();
      return entry.id;
    }

    function push(raw) {
      return upsert(raw);
    }

    function render() {
      container.classList.toggle("is-empty", items.length === 0);
      container.classList.toggle("is-multi", items.length > 1);
      container.classList.toggle("is-touch-expanded", isTouchExpanded);

      if (!items.length) {
        container.innerHTML = "";
        return;
      }

      const peekBadgeHtml = items.length > 1
        ? `
          <button type="button" class="n2-stack-pill" id="n2ExpandToggleBtn" aria-expanded="${isTouchExpanded}">
            <span class="n2-stack-count">${items.length}</span>
            <span>${isTouchExpanded ? "Collapse alerts" : "Alerts stacked (hover to expand)"}</span>
          </button>
        `
        : "";

      const cardsHtml = items
        .map((it, idx) => {
          const liveMeta = typeof it.getCountdownMeta === "function" ? it.getCountdownMeta() : null;
          const tierClass = (liveMeta && liveMeta.tierClass) || it.tierClass || "";
          const badgeText = (liveMeta && liveMeta.badgeText) || it.badgeText || "";
          const countdownText = (liveMeta && liveMeta.countdownText) || it.countdownText || "";
          const msgText = (liveMeta && liveMeta.messageText) || it.message || "";
          const depth = Math.min(idx, 3);
          const collapsedY = depth * -11;
          const collapsedScale = 1 - depth * 0.045;
          const collapsedOpacity = idx > 2 ? 0 : 1 - depth * 0.16;

          const primaryBtnHtml = it.primaryAction
            ? `<button type="button" class="btn-primary btn-sm n2-btn" data-n2-act="primary" data-n2-id="${escapeHtml(it.id)}">${escapeHtml(it.primaryAction.label)}</button>`
            : "";
          const secondaryBtnHtml = it.secondaryAction
            ? `<button type="button" class="btn-secondary btn-sm n2-btn" data-n2-act="secondary" data-n2-id="${escapeHtml(it.id)}">${escapeHtml(it.secondaryAction.label)}</button>`
            : "";

          return `
            <article
              class="n2-card tone-${escapeHtml(it.tone)} ${escapeHtml(tierClass)}"
              data-n2-id="${escapeHtml(it.id)}"
              data-stack-idx="${idx}"
              data-tier-class="${escapeHtml(tierClass)}"
              style="--n2-idx:${idx}; --n2-z:${20 - idx}; --n2-cy:${collapsedY}px; --n2-cs:${collapsedScale}; --n2-co:${collapsedOpacity};"
            >
              <div class="n2-card-head">
                <div class="n2-title-group">
                  <span class="n2-dot" aria-hidden="true"></span>
                  <strong>${escapeHtml(it.title)}</strong>
                </div>
                <div class="n2-head-right">
                  ${badgeText ? `<span class="n2-badge" data-n2-badge>${escapeHtml(badgeText)}</span>` : ""}
                  <button type="button" class="n2-close" data-n2-dismiss="${escapeHtml(it.id)}" aria-label="Close notification">&times;</button>
                </div>
              </div>
              <p class="n2-msg" data-n2-msg>${escapeHtml(msgText)}</p>
              ${
                countdownText
                  ? `<div class="n2-countdown-box"><span class="n2-cd-label">Time Left</span><strong class="n2-cd-val" data-n2-timer>${escapeHtml(countdownText)}</strong></div>`
                  : ""
              }
              ${
                primaryBtnHtml || secondaryBtnHtml
                  ? `<div class="n2-actions">${primaryBtnHtml}${secondaryBtnHtml}</div>`
                  : ""
              }
            </article>
          `;
        })
        .join("");

      container.innerHTML = `${peekBadgeHtml}<div class="n2-list">${cardsHtml}</div>`;

      const toggleBtn = container.querySelector("#n2ExpandToggleBtn");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", () => {
          isTouchExpanded = !isTouchExpanded;
          render();
        });
      }

      container.querySelectorAll("[data-n2-dismiss]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          dismiss(btn.dataset.n2Dismiss);
        });
      });

      container.querySelectorAll("[data-n2-act]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const id = btn.dataset.n2Id;
          const actType = btn.dataset.n2Act;
          const entry = items.find((it) => it.id === id);
          if (!entry) return;
          const act = actType === "primary" ? entry.primaryAction : entry.secondaryAction;
          if (act && typeof act.onClick === "function") {
            act.onClick(entry, () => dismiss(id));
          }
        });
      });
    }

    return { push, upsert, dismiss, refreshCountdowns: updateLiveCountdowns };
  }

  global.StockPulseNotifications = { create: createManager };
})(window);
