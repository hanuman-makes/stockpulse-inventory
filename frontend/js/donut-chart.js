"use strict";

/* Vanilla SVG Donut Chart with live center total (adapted for StockPulse Analytics) */
(function (global) {
  const SLICE_COLORS = [
    "#34d399", // Emerald
    "#3b82f6", // Cobalt Blue
    "#f59e0b", // Amber
    "#22d3ee", // Cyan
    "#f97316", // Orange
    "#e4e4e7"  // Zinc Silver
  ];

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function defaultFormatMoney(amount) {
    const n = Number(amount || 0);
    return "\u20B9" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function create(container, initialOptions) {
    if (!container) return null;

    let opts = Object.assign(
      {
        datasets: {}, // { key: { label, totalLabel, items: [{ id, name, value, meta }] } }
        activeKey: "",
        formatMoney: defaultFormatMoney,
        trialLocked: false
      },
      initialOptions || {}
    );

    const keys = Object.keys(opts.datasets || {});
    let currentKey = opts.activeKey && opts.datasets[opts.activeKey] ? opts.activeKey : (keys[0] || "");
    let hoveredIndex = -1;

    function getDataset() {
      const fallback = { label: "Breakdown", totalLabel: "Total", items: [] };
      if (!currentKey || !opts.datasets || !opts.datasets[currentKey]) return fallback;
      return opts.datasets[currentKey];
    }

    function render() {
      const ds = getDataset();
      const rawItems = Array.isArray(ds.items) ? ds.items : [];
      const items = rawItems.filter((it) => Number(it.value || 0) > 0);
      const total = items.reduce((sum, it) => sum + Number(it.value || 0), 0);

      const switchKeys = Object.keys(opts.datasets || {});
      const switcherHtml = switchKeys.length > 1
        ? `
          <div class="dn-switch" role="group" aria-label="Donut dataset switcher">
            ${switchKeys
              .map((k) => {
                const active = k === currentKey;
                return `<button type="button" class="dn-switch-btn ${active ? "is-active" : ""}" data-dn-key="${escapeHtml(k)}" aria-pressed="${active}">${escapeHtml(opts.datasets[k].label || k)}</button>`;
              })
              .join("")}
          </div>
        `
        : "";

      const size = 216;
      const cx = size / 2;
      const cy = size / 2;
      const radius = 78;
      const circumference = 2 * Math.PI * radius;

      let arcsHtml = "";
      if (!items.length || total <= 0) {
        arcsHtml = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="22" />`;
      } else {
        let cumulative = 0;
        const gapPx = items.length > 1 ? 3 : 0;
        arcsHtml = items
          .map((item, idx) => {
            const val = Number(item.value || 0);
            const frac = val / total;
            const arcLen = Math.max(2, frac * circumference - gapPx);
            const offset = -(cumulative * circumference);
            cumulative += frac;
            const color = item.color || SLICE_COLORS[idx % SLICE_COLORS.length];
            const pct = Math.round(frac * 100);
            return `
              <circle
                class="dn-arc"
                data-dn-idx="${idx}"
                cx="${cx}"
                cy="${cy}"
                r="${radius}"
                fill="none"
                stroke="${color}"
                stroke-width="22"
                stroke-dasharray="${arcLen.toFixed(2)} ${circumference.toFixed(2)}"
                stroke-dashoffset="${offset.toFixed(2)}"
                transform="rotate(-90 ${cx} ${cy})"
                tabindex="0"
                role="button"
                aria-label="${escapeHtml(item.name)}: ${opts.formatMoney(val)} (${pct}%)"
              />
            `;
          })
          .join("");
      }

      const legendHtml = items.length
        ? items
            .map((item, idx) => {
              const val = Number(item.value || 0);
              const pct = total > 0 ? Math.round((val / total) * 100) : 0;
              const color = item.color || SLICE_COLORS[idx % SLICE_COLORS.length];
              const blurCls = opts.trialLocked && idx >= 2 ? "trial-blurred-row" : "";
              return `
                <button
                  type="button"
                  class="dn-legend-row ${blurCls}"
                  data-dn-idx="${idx}"
                >
                  <span class="dn-swatch" style="background:${color}"></span>
                  <span class="dn-leg-copy">
                    <strong>${escapeHtml(item.name)}</strong>
                    ${item.meta ? `<small>${escapeHtml(item.meta)}</small>` : ""}
                  </span>
                  <span class="dn-leg-val">
                    <strong>${opts.formatMoney(val)}</strong>
                    <small>${pct}%</small>
                  </span>
                </button>
              `;
            })
            .join("")
        : `<p class="empty-state">No recorded data for this breakdown yet.</p>`;

      container.className = "dn-root";
      container.innerHTML = `
        <div class="dn-head">
          <span class="dn-sub">${escapeHtml(ds.subtitle || "Hover any slice or row to inspect")}</span>
          ${switcherHtml}
        </div>
        <div class="dn-body">
          <div class="dn-ring-wrap">
            <svg class="dn-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(ds.label || "Donut chart")}">
              <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="22" />
              ${arcsHtml}
            </svg>
            <div class="dn-center" aria-live="polite" data-dn-center>
              <span class="dn-center-label" data-dn-center-label>${escapeHtml(ds.totalLabel || "Total")}</span>
              <strong class="dn-center-val" data-dn-center-val>${opts.formatMoney(total)}</strong>
              <span class="dn-center-sub" data-dn-center-sub>${items.length} ${items.length === 1 ? "segment" : "segments"}</span>
            </div>
          </div>
          <div class="dn-legend" data-dn-legend>${legendHtml}</div>
        </div>
      `;

      hoveredIndex = -1;
      bindEvents(items, total, ds);
    }

    function updateCenter(idx, items, total, ds) {
      const centerLabel = container.querySelector("[data-dn-center-label]");
      const centerVal = container.querySelector("[data-dn-center-val]");
      const centerSub = container.querySelector("[data-dn-center-sub]");
      const arcs = container.querySelectorAll(".dn-arc");
      const rows = container.querySelectorAll(".dn-legend-row");

      hoveredIndex = idx;

      if (idx >= 0 && items[idx]) {
        const item = items[idx];
        const val = Number(item.value || 0);
        const pct = total > 0 ? Math.round((val / total) * 100) : 0;
        if (centerLabel) centerLabel.textContent = item.name;
        if (centerVal) centerVal.textContent = opts.formatMoney(val);
        if (centerSub) centerSub.textContent = `${pct}% of ${ds.totalLabel || "total"}`;
      } else {
        if (centerLabel) centerLabel.textContent = ds.totalLabel || "Total";
        if (centerVal) centerVal.textContent = opts.formatMoney(total);
        if (centerSub) centerSub.textContent = `${items.length} ${items.length === 1 ? "segment" : "segments"}`;
      }

      arcs.forEach((arc, i) => {
        const isActive = i === idx;
        arc.classList.toggle("is-active", isActive);
        arc.classList.toggle("is-dimmed", idx >= 0 && !isActive);
      });

      rows.forEach((row, i) => {
        row.classList.toggle("is-highlighted", i === idx);
      });
    }

    function bindEvents(items, total, ds) {
      container.querySelectorAll("[data-dn-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          currentKey = btn.dataset.dnKey;
          render();
        });
      });

      container.querySelectorAll("[data-dn-idx]").forEach((el) => {
        const idx = Number(el.dataset.dnIdx);
        const activate = () => {
          if (el.classList.contains("trial-blurred-row") || (opts.trialLocked && idx >= 2)) {
            return;
          }
          if (hoveredIndex !== idx) {
            updateCenter(idx, items, total, ds);
          }
        };
        const reset = () => updateCenter(-1, items, total, ds);

        el.addEventListener("pointerenter", activate);
        el.addEventListener("focus", activate);
        el.addEventListener("pointerleave", reset);
        el.addEventListener("blur", reset);
        el.addEventListener("click", () => {
          if (hoveredIndex === idx) reset();
          else activate();
        });
      });
    }

    render();

    return {
      update(nextOptions) {
        opts = Object.assign({}, opts, nextOptions || {});
        const nextKeys = Object.keys(opts.datasets || {});
        if (!opts.datasets[currentKey]) {
          currentKey = nextKeys[0] || "";
        }
        render();
      }
    };
  }

  global.StockPulseDonutChart = { create };
})(window);
