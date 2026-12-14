"use strict";

/* Vanilla JS port of Kokonut UI StayPicker adapted for StockPulse daily sales counts */
(function (global) {
  const DAY_MS = 86_400_000;
  const ROW_H = 52;
  const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  function dayOf(y, m, d) {
    return Date.UTC(y, m, d) / DAY_MS;
  }

  function isoOf(day) {
    return new Date(day * DAY_MS).toISOString().slice(0, 10);
  }

  function shortDate(day) {
    const dt = new Date(day * DAY_MS);
    return `${MONTHS[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCDate()}`;
  }

  function parseYearMonth(ym) {
    if (typeof ym === "string" && /^\d{4}-\d{2}$/.test(ym)) {
      const [y, m] = ym.split("-").map(Number);
      if (m >= 1 && m <= 12) return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }

  function todayIsoLocal() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function defaultFormatMoney(amount) {
    const n = Number(amount || 0);
    return `\u20B9${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function cellsFor(year, month) {
    const first = dayOf(year, month, 1);
    const offset = (new Date(first * DAY_MS).getUTCDay() + 6) % 7;
    const totalDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cellCount = Math.ceil((offset + totalDays) / 7) * 7;
    const cells = [];

    for (let i = 0; i < cellCount; i += 1) {
      const day = first - offset + i;
      const dt = new Date(day * DAY_MS);
      const inMonth = dt.getUTCFullYear() === year && dt.getUTCMonth() === month;
      cells.push({
        index: i,
        row: Math.floor(i / 7),
        col: i % 7,
        day,
        iso: isoOf(day),
        label: dt.getUTCDate(),
        inMonth,
      });
    }
    return cells;
  }

  function segmentsFor(start, end, cells) {
    if (start == null || end == null) return [];
    const byRow = new Map();
    for (let i = 0; i < cells.length; i += 1) {
      const c = cells[i];
      if (!c.inMonth || c.day < start || c.day > end) continue;
      const existing = byRow.get(c.row);
      if (!existing) {
        byRow.set(c.row, {
          row: c.row,
          from: c.col,
          to: c.col,
          openLeft: c.col === 0 && c.day > start,
          openRight: c.col === 6 && c.day < end,
        });
      } else {
        existing.to = c.col;
        if (c.col === 6 && c.day < end) existing.openRight = true;
      }
    }
    return Array.from(byRow.values());
  }

  function clipFor(seg) {
    const insetTop = seg.row * ROW_H + 3;
    const insetRight = ((6 - seg.to) / 7) * 100;
    const insetBottom = `calc(100% - ${(seg.row + 1) * ROW_H - 3}px)`;
    const insetLeft = (seg.from / 7) * 100;
    const tl = seg.openLeft ? 0 : 8;
    const tr = seg.openRight ? 0 : 8;
    return `inset(${insetTop}px ${insetRight.toFixed(4)}% ${insetBottom} ${insetLeft.toFixed(4)}% round ${tl}px ${tr}px ${tr}px ${tl}px)`;
  }

  function create(container, initialOptions) {
    if (!container) return null;

    let opts = Object.assign(
      {
        month: null,
        minDays: 1,
        actionLabel: "View Matching Sales",
        getDayStats: () => ({ count: 0, revenue: 0 }),
        formatMoney: defaultFormatMoney,
        onAction: null,
      },
      initialOptions || {}
    );

    const parsed = parseYearMonth(opts.month);
    const todayIso = todayIsoLocal();

    const state = {
      year: parsed.year,
      month: parsed.month,
      range: null, // [startDay, endDay]
      draft: null, // [anchorDay, hoverDay] during drag
      dragging: false,
      dragMoved: false,
      anchor: null,
      slideDir: 1,
    };

    container.className = "sp-calendar-root";
    container.innerHTML = `
      <div class="sp-header">
        <div>
          <span class="sp-eyebrow">Daily Sales Calendar</span>
          <h3 class="sp-month-title" data-sp-title></h3>
        </div>
        <div class="sp-nav-group">
          <button type="button" class="sp-nav-btn" data-sp-today title="Jump to current month">Today</button>
          <button type="button" class="sp-icon-btn" data-sp-prev aria-label="Previous month">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button type="button" class="sp-icon-btn" data-sp-next aria-label="Next month">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
      </div>

      <div class="sp-weekdays" aria-hidden="true">
        ${WEEKDAYS.map((d) => `<span class="sp-weekday">${d}</span>`).join("")}
      </div>

      <div class="sp-grid-stage" data-sp-stage>
        <div class="sp-grid-wrap" data-sp-grid-wrap></div>
      </div>

      <div class="sp-legend">
        <span class="sp-legend-item"><span class="sp-swatch sp-swatch-active"></span> Sales recorded</span>
        <span class="sp-legend-item"><span class="sp-swatch sp-swatch-peak"></span> Highest volume day</span>
        <span class="sp-legend-item"><span class="sp-swatch sp-swatch-range"></span> Selected range</span>
      </div>

      <div class="sp-footer">
        <div class="sp-summary">
          <strong class="sp-summary-range" data-sp-range-label>Select dates</strong>
          <span class="sp-summary-sub" data-sp-range-sub>Click a day or drag across dates to inspect totals</span>
        </div>
        <div class="sp-footer-right">
          <div class="sp-total-box">
            <span class="sp-total-revenue" data-sp-total-revenue>${opts.formatMoney(0)}</span>
            <span class="sp-total-count" data-sp-total-count>0 sales</span>
          </div>
          <button type="button" class="sp-action-btn" data-sp-action disabled>
            <span>${opts.actionLabel}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          </button>
        </div>
      </div>
    `;

    const titleEl = container.querySelector("[data-sp-title]");
    const gridWrapEl = container.querySelector("[data-sp-grid-wrap]");
    const rangeLabelEl = container.querySelector("[data-sp-range-label]");
    const rangeSubEl = container.querySelector("[data-sp-range-sub]");
    const totalRevEl = container.querySelector("[data-sp-total-revenue]");
    const totalCountEl = container.querySelector("[data-sp-total-count]");
    const actionBtn = container.querySelector("[data-sp-action]");
    const prevBtn = container.querySelector("[data-sp-prev]");
    const nextBtn = container.querySelector("[data-sp-next]");
    const todayBtn = container.querySelector("[data-sp-today]");

    function activeSpan() {
      if (state.draft) {
        return [
          Math.min(state.draft[0], state.draft[1]),
          Math.max(state.draft[0], state.draft[1]),
        ];
      }
      return state.range;
    }

    function computePeakCount(cells) {
      let peak = 0;
      for (let i = 0; i < cells.length; i += 1) {
        if (!cells[i].inMonth) continue;
        const stats = opts.getDayStats(cells[i].iso) || { count: 0, revenue: 0 };
        if (stats.count > peak) peak = stats.count;
      }
      return peak;
    }

    function summarizeSpan(span) {
      if (!span) {
        return {
          days: 0,
          salesCount: 0,
          revenue: 0,
          fromIso: null,
          toIso: null,
        };
      }
      const [start, end] = span;
      let salesCount = 0;
      let revenue = 0;
      for (let d = start; d <= end; d += 1) {
        const stats = opts.getDayStats(isoOf(d)) || { count: 0, revenue: 0 };
        salesCount += Number(stats.count || 0);
        revenue += Number(stats.revenue || 0);
      }
      return {
        days: end - start + 1,
        salesCount,
        revenue,
        fromIso: isoOf(start),
        toIso: isoOf(end),
      };
    }

    function renderFooter() {
      const span = activeSpan();
      const info = summarizeSpan(span);

      if (!span) {
        rangeLabelEl.textContent = "Select a date or range";
        rangeSubEl.textContent = "Click a date, drag across days, or use arrow keys";
        totalRevEl.textContent = opts.formatMoney(0);
        totalCountEl.textContent = "0 sales";
        actionBtn.disabled = true;
        return;
      }

      const [start, end] = span;
      rangeLabelEl.textContent = start === end
        ? shortDate(start)
        : `${shortDate(start)} - ${shortDate(end)}`;
      rangeSubEl.textContent = `${info.days} ${info.days === 1 ? "day" : "days"} selected (${info.fromIso}${start === end ? "" : ` to ${info.toIso}`})`;
      totalRevEl.textContent = opts.formatMoney(info.revenue);
      totalCountEl.textContent = `${info.salesCount} ${info.salesCount === 1 ? "sale" : "sales"}`;
      actionBtn.disabled = false;
    }

    function renderGrid(animateSlide) {
      titleEl.textContent = `${MONTHS[state.month]} ${state.year}`;
      const cells = cellsFor(state.year, state.month);
      const peakCount = computePeakCount(cells);
      const span = activeSpan();
      const start = span ? span[0] : null;
      const end = span ? span[1] : null;
      const segments = start != null && end != null ? segmentsFor(start, end, cells) : [];

      const bandHtml = segments.length
        ? segments
            .map(
              (seg) =>
                `<div class="sp-range-band" style="clip-path: ${clipFor(seg)};"></div>`
            )
            .join("")
        : "";

      const cellsHtml = cells
        .map((c) => {
          if (!c.inMonth) {
            return `<div class="sp-cell sp-cell-empty" aria-hidden="true"></div>`;
          }
          const stats = opts.getDayStats(c.iso) || { count: 0, revenue: 0 };
          const count = Number(stats.count || 0);
          const isStart = start != null && c.day === start;
          const isEnd = end != null && c.day === end;
          const isEdge = isStart || isEnd;
          const isInside = start != null && end != null && c.day > start && c.day < end;
          const isPeak = peakCount > 0 && count === peakCount;
          const isToday = c.iso === todayIso;

          const classes = ["sp-cell"];
          if (count > 0) classes.push("is-has-sales");
          if (isPeak) classes.push("is-peak");
          if (isToday) classes.push("is-today");
          if (isEdge) classes.push("is-edge");
          else if (isInside) classes.push("is-inside");

          const countText = count === 0 ? "0" : count === 1 ? "1 sale" : `${count} sales`;
          const ariaLabel = `${shortDate(c.day)} ${state.year}: ${count} ${count === 1 ? "sale" : "sales"}, ${opts.formatMoney(stats.revenue)}`;

          return `
            <button
              type="button"
              class="${classes.join(" ")}"
              data-sp-day="${c.day}"
              data-sp-iso="${c.iso}"
              aria-label="${ariaLabel}"
              aria-pressed="${isEdge || isInside ? "true" : "false"}"
            >
              <span class="sp-day-num">${c.label}</span>
              <span class="sp-day-sales">${countText}</span>
            </button>
          `;
        })
        .join("");

      const slideClass = animateSlide
        ? state.slideDir > 0
          ? "is-slide-next"
          : "is-slide-prev"
        : "";

      gridWrapEl.innerHTML = `
        <div class="sp-grid-inner ${slideClass}">
          <div class="sp-band-layer" aria-hidden="true">${bandHtml}</div>
          <div class="sp-days-grid" role="grid" aria-label="${MONTHS[state.month]} ${state.year}">
            ${cellsHtml}
          </div>
        </div>
      `;

      renderFooter();
    }

    function updateBandsOnly() {
      const cells = cellsFor(state.year, state.month);
      const span = activeSpan();
      const start = span ? span[0] : null;
      const end = span ? span[1] : null;
      const segments = start != null && end != null ? segmentsFor(start, end, cells) : [];

      const bandLayer = gridWrapEl.querySelector(".sp-band-layer");
      if (bandLayer) {
        bandLayer.innerHTML = segments
          .map(
            (seg) =>
              `<div class="sp-range-band" style="clip-path: ${clipFor(seg)};"></div>`
          )
          .join("");
      }

      const buttons = gridWrapEl.querySelectorAll("[data-sp-day]");
      buttons.forEach((btn) => {
        const day = Number(btn.dataset.spDay);
        const isEdge = start != null && end != null && (day === start || day === end);
        const isInside = start != null && end != null && day > start && day < end;
        btn.classList.toggle("is-edge", isEdge);
        btn.classList.toggle("is-inside", isInside);
        btn.setAttribute("aria-pressed", isEdge || isInside ? "true" : "false");
      });

      renderFooter();
    }

    function shiftMonth(delta) {
      let m = state.month + delta;
      let y = state.year;
      if (m < 0) {
        m = 11;
        y -= 1;
      } else if (m > 11) {
        m = 0;
        y += 1;
      }
      state.month = m;
      state.year = y;
      state.slideDir = delta >= 0 ? 1 : -1;
      renderGrid(true);
    }

    function pickDayByClick(day) {
      if (!state.range) {
        state.range = [day, day];
      } else if (state.range[0] === state.range[1]) {
        if (state.range[0] === day) {
          state.range = [day, day];
        } else {
          state.range = [
            Math.min(state.range[0], day),
            Math.max(state.range[0], day),
          ];
        }
      } else {
        state.range = [day, day];
      }
      updateBandsOnly();
    }

    gridWrapEl.addEventListener("pointerdown", (e) => {
      const btn = e.target.closest("[data-sp-day]");
      if (!btn || e.button !== 0) return;
      const day = Number(btn.dataset.spDay);
      state.dragging = true;
      state.dragMoved = false;
      state.anchor = day;
      state.draft = [day, day];
    });

    gridWrapEl.addEventListener("pointermove", (e) => {
      if (!state.dragging) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const btn = el && el.closest ? el.closest("[data-sp-day]") : null;
      if (!btn) return;
      const hoverDay = Number(btn.dataset.spDay);
      if (hoverDay !== state.anchor) state.dragMoved = true;
      if (state.dragMoved) {
        state.draft = [state.anchor, hoverDay];
        updateBandsOnly();
      }
    });

    const finishDrag = () => {
      if (!state.dragging) return;
      const wasMoved = state.dragMoved;
      const anchorDay = state.anchor;
      const draftCopy = state.draft;
      state.dragging = false;
      state.dragMoved = false;
      state.draft = null;

      if (wasMoved && draftCopy) {
        state.range = [
          Math.min(draftCopy[0], draftCopy[1]),
          Math.max(draftCopy[0], draftCopy[1]),
        ];
        updateBandsOnly();
      } else if (anchorDay != null) {
        pickDayByClick(anchorDay);
      }
    };

    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);

    gridWrapEl.addEventListener("keydown", (e) => {
      const btn = e.target.closest("[data-sp-day]");
      if (!btn) return;
      const day = Number(btn.dataset.spDay);
      const stepMap = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -7,
        ArrowDown: 7,
      };
      if (e.key in stepMap) {
        e.preventDefault();
        const nextDay = day + stepMap[e.key];
        const dt = new Date(nextDay * DAY_MS);
        const ny = dt.getUTCFullYear();
        const nm = dt.getUTCMonth();
        if (ny !== state.year || nm !== state.month) {
          state.slideDir = stepMap[e.key] > 0 ? 1 : -1;
          state.year = ny;
          state.month = nm;
          renderGrid(true);
        }
        const target = gridWrapEl.querySelector(`[data-sp-day="${nextDay}"]`);
        if (target) target.focus();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pickDayByClick(day);
      }
    });

    prevBtn.addEventListener("click", () => shiftMonth(-1));
    nextBtn.addEventListener("click", () => shiftMonth(1));
    todayBtn.addEventListener("click", () => {
      const now = new Date();
      state.slideDir =
        now.getFullYear() * 12 + now.getMonth() >= state.year * 12 + state.month ? 1 : -1;
      state.year = now.getFullYear();
      state.month = now.getMonth();
      const [y, m, d] = todayIso.split("-").map(Number);
      const todayNum = dayOf(y, m - 1, d);
      state.range = [todayNum, todayNum];
      renderGrid(true);
    });

    actionBtn.addEventListener("click", () => {
      const span = activeSpan();
      if (!span) return;
      const summary = summarizeSpan(span);
      if (typeof opts.onAction === "function") {
        opts.onAction(summary);
      }
    });

    renderGrid(false);

    return {
      update(nextOptions) {
        opts = Object.assign({}, opts, nextOptions || {});
        if (opts.month && nextOptions && nextOptions.month) {
          const p = parseYearMonth(opts.month);
          state.year = p.year;
          state.month = p.month;
        }
        renderGrid(false);
      },
      setRange(fromIso, toIso) {
        if (!fromIso || !toIso) {
          state.range = null;
          updateBandsOnly();
          return;
        }
        const [y1, m1, d1] = fromIso.split("-").map(Number);
        const [y2, m2, d2] = toIso.split("-").map(Number);
        const a = dayOf(y1, m1 - 1, d1);
        const b = dayOf(y2, m2 - 1, d2);
        state.range = [Math.min(a, b), Math.max(a, b)];
        renderGrid(false);
      },
      getSelection() {
        return summarizeSpan(activeSpan());
      },
    };
  }

  global.StockPulseStayPicker = { create };
})(window);
