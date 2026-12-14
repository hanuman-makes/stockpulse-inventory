"use strict";

/* Vanilla Canvas port of Kokonut UI ActivityTerrain for StockPulse daily sales terrain */
(function (global) {
  const DAYS = 7;
  const GAP = 0.18;
  const MAX_HEIGHT = 4.2;
  const DEG = Math.PI / 180;
  const PITCH_TERRAIN = 56 * DEG;
  const YAW_TERRAIN = 18 * DEG;
  const YAW_LIMIT = 38 * DEG;
  const PITCH_LIMIT = 66 * DEG;
  const DRAG_YAW = 0.32 * DEG;
  const DRAG_PITCH = 0.36 * DEG;
  const SPIN_HALF_LIFE = 0.16;
  const SPIN_IN = (YAW_TERRAIN * Math.LN2) / SPIN_HALF_LIFE;
  const PITCH_STIFFNESS = 140;
  const PITCH_DAMPING = 2 * Math.sqrt(PITCH_STIFFNESS);
  const EDGE_STIFFNESS = 180;
  const BUMP_STIFFNESS = 400;
  const BUMP_DAMPING = 2 * Math.sqrt(BUMP_STIFFNESS) * 0.7;
  const BUMP = 0.45;
  const WAVE = 0.7;
  const PADDING = 24;
  const REST_EPSILON = 0.0005;
  const LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function easeOutBack(t) {
    const c = 1.4;
    const u = t - 1;
    return 1 + (c + 1) * u * u * u + c * u * u;
  }

  function rubber(value, min, max) {
    if (value < min) return min - 0.18 * (1 - Math.exp((value - min) / 0.18));
    if (value > max) return max + 0.18 * (1 - Math.exp((max - value) / 0.18));
    return value;
  }

  function parseDay(iso) {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }

  function formatDay(date) {
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  }

  function formatMonth(date) {
    return date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  }

  function hexToRgb(value) {
    const clean = String(value || "#64748b").trim();
    if (clean.startsWith("rgb")) {
      const m = clean.match(/\d+/g);
      if (m && m.length >= 3) return [Number(m[0]), Number(m[1]), Number(m[2])];
    }
    const hex = clean.replace("#", "");
    const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
    const n = Number.parseInt(full, 16);
    if (Number.isNaN(n)) return [100, 116, 139];
    return [Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256];
  }

  function shade([r, g, b], amount) {
    const k = 1 - amount;
    return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
  }

  function readPalette(node) {
    const style = getComputedStyle(node);
    const read = (name, fb) => (style.getPropertyValue(name) || "").trim() || fb;
    return {
      levels: [
        hexToRgb(read("--terrain-0", "#1e293b")),
        hexToRgb(read("--terrain-1", "#334155")),
        hexToRgb(read("--terrain-2", "#64748b")),
        hexToRgb(read("--terrain-3", "#94a3b8")),
        hexToRgb(read("--terrain-4", "#e2e8f0")),
      ],
      accent: hexToRgb(read("--terrain-accent", "#34d399")),
      text: read("--terrain-text", "#94a3b8"),
      font: style.fontFamily || "Inter, sans-serif",
    };
  }

  function buildCells(daysData, endDateIso) {
    const end = parseDay(endDateIso);
    const start = new Date(end.getTime() - (daysData.length - 1) * 86_400_000);
    const offset = (start.getUTCDay() + 6) % 7;
    const maxVal = Math.max(
      1,
      ...daysData.map((d) => Number(d.value || 0))
    );
    return daysData.map((entry, index) => {
      const val = Number(entry.value || 0);
      const count = Number(entry.count || 0);
      const revenue = Number(entry.revenue || 0);
      const slot = index + offset;
      const norm = val / maxVal;
      return {
        index,
        col: Math.floor(slot / DAYS),
        row: slot % DAYS,
        value: val,
        count,
        revenue,
        level: val === 0 ? 0 : Math.min(4, Math.ceil(norm * 4)),
        height: 0.06 + Math.pow(norm, 0.85) * MAX_HEIGHT,
        date: new Date(start.getTime() + index * 86_400_000),
      };
    });
  }

  function project(pose, x, y, z) {
    const cos = Math.cos(pose.yaw);
    const sin = Math.sin(pose.yaw);
    const xr = x * cos - z * sin;
    const zr = x * sin + z * cos;
    return [
      pose.cx + xr * pose.scale,
      pose.cy +
        (zr * Math.cos(pose.pitch) - y * Math.sin(pose.pitch)) * pose.scale,
    ];
  }

  function visibleFaces(pose, x0, z0, h) {
    const x1 = x0 + 1 - GAP;
    const z1 = z0 + 1 - GAP;
    const p = (x, y, z) => project(pose, x, y, z);
    const faces = [];
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    if (h > 0.02 && pose.pitch > 0.01) {
      if (cos > 0) {
        faces.push({
          points: [p(x0, 0, z1), p(x1, 0, z1), p(x1, h, z1), p(x0, h, z1)],
          tone: 0.22,
        });
      } else {
        faces.push({
          points: [p(x0, 0, z0), p(x1, 0, z0), p(x1, h, z0), p(x0, h, z0)],
          tone: 0.22,
        });
      }
      if (sin > 0.001) {
        faces.push({
          points: [p(x1, 0, z0), p(x1, 0, z1), p(x1, h, z1), p(x1, h, z0)],
          tone: 0.38,
        });
      } else if (sin < -0.001) {
        faces.push({
          points: [p(x0, 0, z0), p(x0, 0, z1), p(x0, h, z1), p(x0, h, z0)],
          tone: 0.38,
        });
      }
    }
    faces.push({
      points: [p(x0, h, z0), p(x1, h, z0), p(x1, h, z1), p(x0, h, z1)],
      tone: 0,
    });
    return faces;
  }

  function inside(points, x, y) {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        hit = !hit;
      }
    }
    return hit;
  }

  function polygon(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
    ctx.closePath();
  }

  function create(container, initialOptions) {
    if (!container) return null;

    let opts = Object.assign(
      {
        data: [],
        endDate: new Date().toISOString().slice(0, 10),
        defaultFlat: false,
        formatMoney: (n) => "\u20B9" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      },
      initialOptions || {}
    );

    let cells = buildCells(opts.data, opts.endDate);
    let weeks = (cells.length ? cells[cells.length - 1].col : 0) + 1;
    let totalCount = cells.reduce((sum, c) => sum + c.count, 0);
    let totalRevenue = cells.reduce((sum, c) => sum + c.revenue, 0);

    container.className = "at-root";
    container.innerHTML = `
      <div class="at-toolbar">
        <p class="at-readout" aria-live="polite" data-at-readout></p>
        <div class="at-mode-switch" role="group" aria-label="Terrain projection mode">
          <button type="button" class="at-mode-btn" data-at-mode="flat" aria-pressed="false">Flat</button>
          <button type="button" class="at-mode-btn is-active" data-at-mode="terrain" aria-pressed="true">Terrain</button>
        </div>
      </div>
      <div class="at-stage">
        <canvas class="at-canvas" tabindex="0" role="img" data-at-canvas></canvas>
        <div class="at-hover-card hidden" data-at-hover-card aria-hidden="true">
          <div class="at-hc-top">
            <strong class="at-hc-date" data-at-hc-date></strong>
            <span class="at-hc-badge" data-at-hc-badge></span>
          </div>
          <div class="at-hc-amount" data-at-hc-amount></div>
          <div class="at-hc-sub" data-at-hc-sub></div>
        </div>
      </div>
      <div class="at-legend">
        <span>Less</span>
        <span class="at-lg-box at-lg-0"></span>
        <span class="at-lg-box at-lg-1"></span>
        <span class="at-lg-box at-lg-2"></span>
        <span class="at-lg-box at-lg-3"></span>
        <span class="at-lg-box at-lg-4"></span>
        <span>More</span>
      </div>
    `;

    const readoutEl = container.querySelector("[data-at-readout]");
    const canvas = container.querySelector("[data-at-canvas]");
    const hoverCardEl = container.querySelector("[data-at-hover-card]");
    const hcDateEl = container.querySelector("[data-at-hc-date]");
    const hcBadgeEl = container.querySelector("[data-at-hc-badge]");
    const hcAmountEl = container.querySelector("[data-at-hc-amount]");
    const hcSubEl = container.querySelector("[data-at-hc-sub]");
    const modeButtons = container.querySelectorAll("[data-at-mode]");
    const ctx = canvas.getContext("2d");

    const sim = {
      yaw: 0,
      yawSpeed: 0,
      pitch: opts.defaultFlat ? 0 : 0,
      pitchSpeed: 0,
      pitchTarget: opts.defaultFlat ? 0 : PITCH_TERRAIN,
      bumps: new Float64Array(cells.length),
      bumpSpeeds: new Float64Array(cells.length),
      hovered: -1,
      origin: { col: 0, row: 3 },
      width: 0,
      height: 0,
      dpr: 1,
      drag: null,
      raf: 0,
      last: 0,
      visible: false,
      started: false,
      reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      flat: Boolean(opts.defaultFlat),
      palette: null,
    };

    function updateReadout(cell) {
      if (cell) {
        readoutEl.classList.add("is-highlighted");
        readoutEl.textContent = `${formatDay(cell.date)}: ${cell.count} ${cell.count === 1 ? "sale" : "sales"} (${opts.formatMoney(cell.revenue)})`;
        if (hoverCardEl) {
          hcDateEl.textContent = formatDay(cell.date);
          hcBadgeEl.textContent = cell.count === 0 ? "0 Sales" : `${cell.count} ${cell.count === 1 ? "Sale" : "Sales"}`;
          hcBadgeEl.classList.toggle("is-active", cell.count > 0);
          hcAmountEl.textContent = opts.formatMoney(cell.revenue);
          hcSubEl.textContent = cell.count > 0
            ? `Avg ticket ${opts.formatMoney(cell.revenue / cell.count)}`
            : "No invoices on this day";
          hoverCardEl.classList.remove("hidden");
        }
      } else {
        readoutEl.classList.remove("is-highlighted");
        readoutEl.textContent = `${totalCount} sales (${opts.formatMoney(totalRevenue)}) in the last ${weeks} weeks`;
        if (hoverCardEl) {
          hoverCardEl.classList.add("hidden");
        }
      }
      canvas.setAttribute(
        "aria-label",
        `Sales activity terrain: ${totalCount} sales over ${weeks} weeks. Use arrow keys or drag to inspect days.`
      );
    }

    function positionHoverCard(poseObj) {
      if (!hoverCardEl || sim.hovered < 0 || !cells[sim.hovered] || !sim.width) return;
      const cell = cells[sim.hovered];
      const h = columnHeight(cell, poseObj.lift);
      const [px, py] = project(
        poseObj,
        cell.col + 0.41 - weeks / 2,
        h,
        cell.row + 0.41 - DAYS / 2
      );
      const cw = hoverCardEl.offsetWidth || 168;
      const ch = hoverCardEl.offsetHeight || 72;
      const left = clamp(px - cw / 2, 8, Math.max(8, sim.width - cw - 8));
      const top = py - ch - 14 >= 6 ? py - ch - 14 : Math.min(sim.height - ch - 8, py + 16);
      hoverCardEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    }

    function updateModeButtons() {
      modeButtons.forEach((btn) => {
        const isFlatBtn = btn.dataset.atMode === "flat";
        const active = sim.flat === isFlatBtn;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    }

    function columnHeight(cell, lift) {
      const span = Math.hypot(weeks, DAYS) || 1;
      const d = Math.hypot(cell.col - sim.origin.col, cell.row - sim.origin.row) / span;
      const local = clamp(lift * (1 + WAVE) - d * WAVE, 0, 1);
      return cell.height * easeOutBack(local) + (sim.bumps[cell.index] || 0);
    }

    function computePose() {
      const lift = clamp(sim.pitch / PITCH_TERRAIN, 0, 1.2);
      const w = Math.max(1, weeks);
      const corners = [
        [0, 0],
        [w, 0],
        [0, DAYS],
        [w, DAYS],
      ];
      const probe = { yaw: sim.yaw, pitch: sim.pitch, scale: 1, cx: 0, cy: 0 };
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const [x, z] of corners) {
        for (const y of [0, MAX_HEIGHT * Math.min(lift, 1)]) {
          const [px, py] = project(probe, x - w / 2, y, z - DAYS / 2);
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      }
      const scale = Math.min(
        (sim.width - PADDING * 2) / Math.max(1, maxX - minX),
        (sim.height - PADDING * 2) / Math.max(1, maxY - minY)
      );
      return {
        yaw: sim.yaw,
        pitch: sim.pitch,
        scale,
        cx: sim.width / 2 - ((minX + maxX) / 2) * scale,
        cy: sim.height / 2 - ((minY + maxY) / 2) * scale + 4,
        lift,
      };
    }

    function ordered(p) {
      const sin = Math.sin(p.yaw);
      const cos = Math.cos(p.yaw);
      const depth = (c) =>
        (c.col + 0.5 - weeks / 2) * sin + (c.row + 0.5 - DAYS / 2) * cos;
      return [...cells].sort((a, b) => depth(a) - depth(b));
    }

    function drawLabels(p, lift, palette) {
      const alpha = clamp(1 - lift * 1.6, 0, 1);
      if (alpha === 0) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = palette.text;
      ctx.font = `11px ${palette.font}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      let month = -1;
      for (const cell of cells) {
        if (cell.row !== 0 && cell.index !== 0) continue;
        const m = cell.date.getUTCMonth();
        if (m !== month && cell.col < weeks - 1) {
          month = m;
          const [x, y] = project(p, cell.col - weeks / 2, 0, -0.75 - DAYS / 2);
          ctx.fillText(formatMonth(cell.date), x, y);
        }
      }
      ctx.textAlign = "right";
      for (let row = 0; row < DAYS; row += 1) {
        if (LABELS[row]) {
          const [x, y] = project(p, -0.35 - weeks / 2, 0, row + 0.4 - DAYS / 2);
          ctx.fillText(LABELS[row], x, y);
        }
      }
      ctx.globalAlpha = 1;
    }

    function draw() {
      if (!ctx || !sim.width || !sim.height || !cells.length) return;
      sim.palette = sim.palette || readPalette(canvas);
      const palette = sim.palette;
      const p = computePose();
      ctx.setTransform(sim.dpr, 0, 0, sim.dpr, 0, 0);
      ctx.clearRect(0, 0, sim.width, sim.height);
      drawLabels(p, p.lift, palette);
      ctx.lineJoin = "round";
      for (const cell of ordered(p)) {
        const h = columnHeight(cell, p.lift);
        const isHov = cell.index === sim.hovered;
        const color = isHov ? palette.accent : palette.levels[cell.level];
        const faces = visibleFaces(p, cell.col - weeks / 2, cell.row - DAYS / 2, h);
        for (let fi = 0; fi < faces.length; fi += 1) {
          const face = faces[fi];
          polygon(ctx, face.points);
          const fill = shade(color, face.tone);
          ctx.fillStyle = fill;
          ctx.fill();
          if (isHov && fi === faces.length - 1) {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.6;
          } else {
            ctx.strokeStyle = fill;
            ctx.lineWidth = 0.6;
          }
          ctx.stroke();
        }
      }
      positionHoverCard(p);
    }

    function hitTest(x, y) {
      if (!cells.length) return null;
      const p = computePose();
      const list = ordered(p);
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const cell = list[i];
        const h = columnHeight(cell, p.lift);
        for (const face of visibleFaces(p, cell.col - weeks / 2, cell.row - DAYS / 2, h)) {
          if (inside(face.points, x, y)) return cell;
        }
      }
      return null;
    }

    function stepSprings(dt) {
      let energy = 0;
      if (!sim.drag) {
        sim.yawSpeed *= Math.pow(0.5, dt / SPIN_HALF_LIFE);
        let target = sim.yaw;
        if (sim.pitchTarget === 0) target = 0;
        else if (sim.yaw > YAW_LIMIT) target = YAW_LIMIT;
        else if (sim.yaw < -YAW_LIMIT) target = -YAW_LIMIT;
        if (target !== sim.yaw) {
          sim.yawSpeed +=
            ((target - sim.yaw) * EDGE_STIFFNESS -
              sim.yawSpeed * 2 * Math.sqrt(EDGE_STIFFNESS)) *
            dt;
        }
        sim.yaw += sim.yawSpeed * dt;
        energy = Math.max(energy, Math.abs(sim.yawSpeed), Math.abs(target - sim.yaw));

        const force = (sim.pitchTarget - sim.pitch) * PITCH_STIFFNESS - sim.pitchSpeed * PITCH_DAMPING;
        sim.pitchSpeed += force * dt;
        sim.pitch += sim.pitchSpeed * dt;
        energy = Math.max(energy, Math.abs(sim.pitchSpeed), Math.abs(sim.pitchTarget - sim.pitch));
      }

      for (let i = 0; i < sim.bumps.length; i += 1) {
        const target = i === sim.hovered && sim.pitch > 0.1 ? BUMP : 0;
        sim.bumpSpeeds[i] +=
          ((target - sim.bumps[i]) * BUMP_STIFFNESS - sim.bumpSpeeds[i] * BUMP_DAMPING) * dt;
        sim.bumps[i] += sim.bumpSpeeds[i] * dt;
        energy = Math.max(energy, Math.abs(sim.bumpSpeeds[i]) * 0.1, Math.abs(target - sim.bumps[i]));
      }
      return energy;
    }

    function tick(now) {
      sim.raf = 0;
      const dt = sim.last ? Math.min((now - sim.last) / 1000, 1 / 30) : 1 / 60;
      sim.last = now;
      const energy = stepSprings(dt);
      draw();
      if ((sim.drag || energy > REST_EPSILON) && sim.visible) {
        sim.raf = requestAnimationFrame(tick);
      } else {
        sim.last = 0;
      }
    }

    function turnIn() {
      if (Math.abs(sim.yaw) > 2 * DEG) return;
      if (sim.reduceMotion) sim.yaw = YAW_TERRAIN;
      else sim.yawSpeed = SPIN_IN;
    }

    function wake() {
      if (sim.reduceMotion) {
        sim.pitch = sim.pitchTarget;
        sim.yaw = clamp(sim.yaw, -YAW_LIMIT, YAW_LIMIT);
        sim.pitchSpeed = 0;
        sim.yawSpeed = 0;
        sim.bumps.fill(0);
        draw();
        return;
      }
      if (!sim.raf && sim.visible) {
        sim.raf = requestAnimationFrame(tick);
      }
    }

    function setView(nextFlat, origin) {
      sim.flat = nextFlat;
      updateModeButtons();
      sim.origin = origin || { col: nextFlat ? weeks : 0, row: 3 };
      sim.pitchTarget = nextFlat ? 0 : PITCH_TERRAIN;
      sim.yawSpeed = 0;
      if (!nextFlat) turnIn();
      wake();
    }

    function hover(cell) {
      const idx = cell ? cell.index : -1;
      if (idx !== sim.hovered) {
        sim.hovered = idx;
        updateReadout(cell);
        if (sim.reduceMotion) draw();
        else wake();
      }
    }

    function localPoint(ev) {
      const rect = canvas.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    }

    modeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextFlat = btn.dataset.atMode === "flat";
        if (sim.flat !== nextFlat) setView(nextFlat);
      });
    });

    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const { x, y } = localPoint(e);
      canvas.setPointerCapture(e.pointerId);
      const cell = hitTest(x, y);
      if (cell) sim.origin = { col: cell.col, row: cell.row };
      sim.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        yaw: sim.yaw,
        pitch: sim.pitch,
        moved: false,
        samples: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }],
      };
      sim.yawSpeed = 0;
      sim.pitchSpeed = 0;
      canvas.classList.add("is-dragging");
      hover(cell);
      wake();
    });

    canvas.addEventListener("pointermove", (e) => {
      const drag = sim.drag;
      if (!drag || drag.id !== e.pointerId) {
        if (e.pointerType === "mouse") {
          const { x, y } = localPoint(e);
          hover(hitTest(x, y));
        }
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      sim.yaw = rubber(drag.yaw + dx * DRAG_YAW, -YAW_LIMIT, YAW_LIMIT);
      sim.pitch = rubber(drag.pitch + dy * DRAG_PITCH, 0, PITCH_LIMIT);
      drag.samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      if (drag.samples.length > 5) drag.samples.shift();
      if (sim.reduceMotion) draw();
      else wake();
    });

    const endDrag = (e) => {
      const drag = sim.drag;
      if (!drag || drag.id !== e.pointerId) return;
      sim.drag = null;
      canvas.classList.remove("is-dragging");
      if (!drag.moved) {
        wake();
        return;
      }
      const first = drag.samples[0];
      const last = drag.samples[drag.samples.length - 1] || first;
      const dt = Math.max((last.t - first.t) / 1000, 0.016);
      const vx = (last.x - first.x) / dt;
      const vy = (last.y - first.y) / dt;
      const recent = e.timeStamp - last.t < 80;
      sim.yawSpeed = recent ? vx * DRAG_YAW : 0;
      sim.pitchSpeed = recent ? vy * DRAG_PITCH : 0;
      const projected = sim.pitch + sim.pitchSpeed * 0.15;
      const nextFlat = projected < PITCH_TERRAIN / 2;
      sim.flat = nextFlat;
      updateModeButtons();
      sim.pitchTarget = nextFlat ? 0 : PITCH_TERRAIN;
      wake();
    };

    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("lostpointercapture", endDrag);
    canvas.addEventListener("pointerleave", (e) => {
      if (!sim.drag && e.pointerType === "mouse") hover(null);
    });
    canvas.addEventListener("blur", () => {
      if (!sim.drag) hover(null);
    });

    canvas.addEventListener("keydown", (e) => {
      const moves = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const move = moves[e.key];
      if (!move) return;
      e.preventDefault();
      const current = cells[sim.hovered] || cells[cells.length - 1];
      if (!current) return;
      const col = current.col + move[0];
      const row = current.row + move[1];
      const next = cells.find((c) => c.col === col && c.row === row);
      hover(next || current);
    });

    const resizeObserver = new ResizeObserver(([entry]) => {
      sim.width = entry.contentRect.width;
      sim.height = entry.contentRect.height;
      sim.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(sim.width * sim.dpr);
      canvas.height = Math.round(sim.height * sim.dpr);
      sim.palette = null;
      draw();
    });
    resizeObserver.observe(canvas);

    let onScreen = false;
    const updateVisibility = () => {
      sim.visible = onScreen && !document.hidden;
      if (sim.visible) {
        if (!sim.started) {
          sim.started = true;
          if (sim.pitchTarget > 0) turnIn();
        }
        wake();
      } else if (sim.raf) {
        cancelAnimationFrame(sim.raf);
        sim.raf = 0;
        sim.last = 0;
      }
    };

    const intersectionObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      updateVisibility();
    });
    intersectionObserver.observe(canvas);
    document.addEventListener("visibilitychange", updateVisibility);

    updateModeButtons();
    updateReadout(null);

    return {
      update(nextOptions) {
        opts = Object.assign({}, opts, nextOptions || {});
        cells = buildCells(opts.data || [], opts.endDate || new Date().toISOString().slice(0, 10));
        weeks = (cells.length ? cells[cells.length - 1].col : 0) + 1;
        totalCount = cells.reduce((sum, c) => sum + c.count, 0);
        totalRevenue = cells.reduce((sum, c) => sum + c.revenue, 0);
        if (sim.bumps.length !== cells.length) {
          sim.bumps = new Float64Array(cells.length);
          sim.bumpSpeeds = new Float64Array(cells.length);
        }
        sim.hovered = -1;
        sim.palette = null;
        updateReadout(null);
        draw();
      },
      destroy() {
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        document.removeEventListener("visibilitychange", updateVisibility);
        cancelAnimationFrame(sim.raf);
      },
    };
  }

  global.StockPulseActivityTerrain = { create };
})(window);
