"use strict";

/* Vanilla JS Analytics 15: Bullet Charts with Targets (adapted for StockPulse black-glass workspace) */
(function (global) {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function render(container, options) {
    if (!container) return null;
    const opts = Object.assign(
      {
        subtitle: "",
        targetLegend: "Target",
        items: [],
        emptyText: "No metrics available yet.",
        trialLocked: false,
        showLegend: true,
        compact: false
      },
      options || {}
    );

    const items = Array.isArray(opts.items) ? opts.items : [];
    if (!items.length) {
      container.innerHTML = `<p class="empty-state">${escapeHtml(opts.emptyText)}</p>`;
      return container;
    }

    const legendHtml = opts.showLegend
      ? `
        <div class="bc-head">
          <span class="bc-sub">${escapeHtml(opts.subtitle || "")}</span>
          <div class="bc-legend" aria-hidden="true">
            <span class="bc-lg-item"><i class="bc-lg-band bc-lg-band-1"></i>Base</span>
            <span class="bc-lg-item"><i class="bc-lg-band bc-lg-band-2"></i>Mid</span>
            <span class="bc-lg-item"><i class="bc-lg-band bc-lg-band-3"></i>Peak</span>
            <span class="bc-lg-item"><i class="bc-lg-target"></i>${escapeHtml(opts.targetLegend)}</span>
          </div>
        </div>
      `
      : "";

    const rowsHtml = items
      .map((item, idx) => {
        const max = Math.max(Number(item.max || 0), Number(item.value || 0), Number(item.target || 0), 1);
        const val = Math.max(0, Number(item.value || 0));
        const tgt = Math.max(0, Number(item.target || 0));
        const valPct = clamp((val / max) * 100, val > 0 ? 3 : 0, 100);
        const tgtPct = clamp((tgt / max) * 100, 2, 98.5);
        const tone = item.tone || "info";
        const isBlurred = Boolean(item.blurred) || (opts.trialLocked && idx >= 2);
        const hoverAttrs = item.hoverType && item.hoverId !== undefined && item.hoverId !== null
          ? `data-hover-type="${escapeHtml(item.hoverType)}" data-hover-id="${escapeHtml(item.hoverId)}"`
          : "";
        const ariaLabel = `${item.title}: ${item.valueText || val} vs ${item.targetText || tgt}`;

        return `
          <div
            class="bc-row tone-${escapeHtml(tone)}${opts.compact ? " is-compact" : ""}${isBlurred ? " trial-blurred-row" : ""}"
            ${hoverAttrs}
            tabindex="${isBlurred ? "-1" : "0"}"
            role="group"
            aria-label="${escapeHtml(ariaLabel)}"
          >
            <div class="bc-row-top">
              <div class="bc-row-label">
                <strong>${escapeHtml(item.title)}</strong>
                ${item.subtitle ? `<small>${escapeHtml(item.subtitle)}</small>` : ""}
              </div>
              <div class="bc-row-metrics">
                <div class="bc-val-stack">
                  <strong class="bc-val">${escapeHtml(item.valueText ?? String(val))}</strong>
                  <small class="bc-target-meta">${escapeHtml(item.targetText ?? String(tgt))}</small>
                </div>
                ${item.statusLabel ? `<span class="bc-status bc-status-${escapeHtml(tone)}">${escapeHtml(item.statusLabel)}</span>` : ""}
                ${item.actionsHtml ? `<div class="bc-actions">${item.actionsHtml}</div>` : ""}
              </div>
            </div>

            <div class="bc-track-wrap">
              <div class="bc-track" aria-hidden="true">
                <div class="bc-bands">
                  <span class="bc-band bc-band-1" style="width:50%"></span>
                  <span class="bc-band bc-band-2" style="width:30%"></span>
                  <span class="bc-band bc-band-3" style="width:20%"></span>
                </div>
                <div class="bc-fill bc-fill-${escapeHtml(tone)}" style="width:${valPct.toFixed(1)}%"></div>
                <div class="bc-target-tick" style="left:${tgtPct.toFixed(1)}%" title="${escapeHtml(item.targetText || "Target")}"></div>
              </div>
              ${item.deltaText ? `<span class="bc-delta">${escapeHtml(item.deltaText)}</span>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `
      <div class="bc-root${opts.compact ? " is-compact" : ""}">
        ${legendHtml}
        <div class="bc-list">${rowsHtml}</div>
      </div>
    `;
    return container;
  }

  global.StockPulseBulletChart = { render };
})(window);
