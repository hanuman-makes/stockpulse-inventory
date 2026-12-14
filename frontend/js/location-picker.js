(function () {
  const W = 1200;
  const H = 1080;
  const WALK = 70;
  const CORNER = 30;
  const KEY_STEP = 64;
  const ZOOM = 0.62;

  const AVENUES = ["Mercer Ave", "Hudson Ave", "Grand Ave", "Orchard Ave", "Bowery"];
  const AVENUE_X = [180, 380, 580, 780, 980];
  const CROSS_Y = [120, 280, 440, 600, 760, 920];
  const CROSS_NAMES = ["1st St", "2nd St", "3rd St", "4th St", "5th St", "6th St"];

  const STREETS = [
    ...AVENUES.map((name, i) => ({ name, width: 12, from: [AVENUE_X[i], 0], to: [AVENUE_X[i], H] })),
    ...CROSS_Y.map((y, i) => ({ name: CROSS_NAMES[i], width: 8, from: [0, y], to: [W, y] })),
    { name: "Broadway", width: 12, from: [120, 1020], to: [1140, 60] }
  ];

  const RIVER_X = 112;
  const PARK = { x: 598, y: 456, w: 166, h: 128 };
  const YOU = [470, 660];

  function inPark(x, y) {
    return x > PARK.x - 4 && x < PARK.x + PARK.w + 4 && y > PARK.y - 4 && y < PARK.y + PARK.h + 4;
  }

  const STOPS = [];
  STREETS.forEach((street, s) => {
    const [x0, y0] = street.from;
    const [x1, y1] = street.to;
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (x > RIVER_X + 14 && !inPark(x, y) && y > 20 && y < H - 20) {
        STOPS.push({ x, y, s, t });
      }
    }
  });

  function nearestStop(x, y) {
    let best = STOPS[0];
    let bestD = Infinity;
    for (const stop of STOPS) {
      const d = (stop.x - x) ** 2 + (stop.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = stop;
      }
    }
    return best;
  }

  function distanceTo(street, x, y) {
    const [x0, y0] = street.from;
    const [x1, y1] = street.to;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x0 + dx * t - x, y0 + dy * t - y);
  }

  function addressFor(stop) {
    const street = STREETS[stop.s];
    const corner = STREETS.find((other, i) => i !== stop.s && distanceTo(other, stop.x, stop.y) < CORNER);
    if (corner) return `${street.name} & ${corner.name}`;
    const number = 100 + Math.round(stop.t * 220) * 2;
    return `${number} ${street.name}`;
  }

  function lotsIn(block, rand, out) {
    const cols = block.w > 120 ? 3 : 2;
    const rows = block.h > 100 ? 2 : 1;
    const gap = 8;
    const lw = (block.w - gap * (cols - 1)) / cols;
    const lh = (block.h - gap * (rows - 1)) / rows;
    for (let a = 0; a < cols; a++) {
      for (let b = 0; b < rows; b++) {
        const shrink = rand() * 0.25;
        if (rand() > 0.25) {
          out.push({
            x: block.x + a * (lw + gap),
            y: block.y + b * (lh + gap),
            w: lw * (1 - shrink),
            h: lh * (1 - shrink * 0.6)
          });
        }
      }
    }
  }

  function buildTownBuildings() {
    let seed = 7;
    const rand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const xs = [RIVER_X + 14, ...AVENUE_X, W];
    const ys = [0, ...CROSS_Y, H];
    const out = [];
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < ys.length - 1; j++) {
        const block = {
          x: xs[i] + 14,
          y: ys[j] + 12,
          w: xs[i + 1] - xs[i] - 28,
          h: ys[j + 1] - ys[j] - 24
        };
        const open = inPark(block.x + block.w / 2, block.y + block.h / 2);
        if (block.w >= 20 && block.h >= 20 && !open) {
          lotsIn(block, rand, out);
        }
      }
    }
    return out;
  }

  const BUILDINGS = buildTownBuildings();
  const START = nearestStop(YOU[0] + 110, YOU[1] + 40);

  function buildTownMarkup() {
    const buildingRects = BUILDINGS.map(
      (b) => `<rect class="lp-building" x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="3"/>`
    ).join("");

    const roadCasings = STREETS.map(
      (s) => `<line class="lp-road-casing" stroke-linecap="round" stroke-width="${s.width + 3}" x1="${s.from[0]}" y1="${s.from[1]}" x2="${s.to[0]}" y2="${s.to[1]}"/>`
    ).join("");

    const roads = STREETS.map(
      (s) => `<line class="lp-road" stroke-linecap="round" stroke-width="${s.width}" x1="${s.from[0]}" y1="${s.from[1]}" x2="${s.to[0]}" y2="${s.to[1]}"/>`
    ).join("");

    const avenueLabels = AVENUES.map((name, i) =>
      [200, 680].map(
        (y) => `<text class="lp-street-label" transform="translate(${AVENUE_X[i] + 12} ${y}) rotate(90)">${name}</text>`
      ).join("")
    ).join("");

    const crossLabels = CROSS_Y.map((y, i) =>
      `<text class="lp-street-label" x="${AVENUE_X[i % 2 === 0 ? 0 : 3] + 30}" y="${y - 9}">${CROSS_NAMES[i]}</text>`
    ).join("");

    return `
      <rect class="lp-ground" width="${W}" height="${H}"/>
      ${buildingRects}
      ${roadCasings}
      ${roads}
      <rect class="lp-park" x="${PARK.x}" y="${PARK.y}" width="${PARK.w}" height="${PARK.h}" rx="12"/>
      <ellipse class="lp-pond" cx="${PARK.x + 112}" cy="${PARK.y + 82}" rx="30" ry="18"/>
      <text class="lp-park-label" x="${PARK.x + 14}" y="${PARK.y + 26}">Linden Park</text>
      <path class="lp-river" d="M0 0 H${RIVER_X - 6} C${RIVER_X + 10} 200 ${RIVER_X - 20} 380 ${RIVER_X} 560 S ${RIVER_X - 10} 900 ${RIVER_X + 4} ${H} H0 Z"/>
      <text class="lp-river-label" transform="translate(60 640) rotate(-90)">Mill River</text>
      ${avenueLabels}
      ${crossLabels}
      <line class="lp-walk-line" id="lpWalkLine" stroke-dasharray="0 7" stroke-linecap="round" stroke-width="3" x1="${YOU[0]}" y1="${YOU[1]}" x2="${START.x}" y2="${START.y}"/>
      <circle class="lp-you-halo" cx="${YOU[0]}" cy="${YOU[1]}" r="22"/>
      <circle class="lp-you-dot" cx="${YOU[0]}" cy="${YOU[1]}" r="7" stroke-width="3"/>
    `;
  }

  function createLocationPicker(container, options = {}) {
    if (!container) return null;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const confirmLabel = options.confirmLabel || "Confirm pickup";
    const confirmedLabel = options.confirmedLabel || "Location confirmed";

    let cx = START.x;
    let cy = START.y;
    let vx = 0;
    let vy = 0;
    let targetX = START.x;
    let targetY = START.y;
    let animating = false;
    let glideRaf = 0;
    let lastTick = 0;
    let onGlideDone = null;
    let view = { w: 360, h: 288 };
    let lifted = false;
    let status = "ready";
    let stop = START;
    let confirmed = false;
    let lookupTimer = null;
    const drag = { x: 0, y: 0, cx: 0, cy: 0, moved: false, on: false, pointerId: null };

    container.innerHTML = `
      <div class="lp-card">
        <div class="lp-map-shell">
          <button type="button" class="lp-map-btn" id="lpMapBtn" aria-label="Pickup map. Drag or use arrow keys to set location.">
            <svg class="lp-map-svg" id="lpMapSvg" width="${W * ZOOM}" height="${H * ZOOM}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
              ${buildTownMarkup()}
            </svg>
            <div class="lp-pin-wrap" aria-hidden="true">
              <span class="lp-pin-shadow" id="lpPinShadow"></span>
              <div class="lp-pin-body" id="lpPinBody">
                <svg class="lp-pin-svg" width="28" height="38" viewBox="0 0 28 38">
                  <path class="lp-pin-fill" d="M14 37 L8.5 23.5 A12.5 12.5 0 1 1 19.5 23.5 Z"/>
                  <circle class="lp-pin-hole" cx="14" cy="13" r="4.5"/>
                </svg>
              </div>
            </div>
          </button>
          <button type="button" class="lp-locate-btn" id="lpLocateBtn" aria-label="Back to my location" title="Reset to my location">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>
              <line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>
              <circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>
            </svg>
          </button>
        </div>

        <div class="lp-info-row" aria-live="polite">
          <div class="lp-addr-box">
            <p class="lp-addr-text" id="lpAddrText"></p>
            <p class="lp-walk-text" id="lpWalkText"></p>
          </div>
        </div>

        <div class="lp-actions">
          <button type="button" class="btn-primary btn-full lp-confirm-btn" id="lpConfirmBtn">${confirmLabel}</button>
        </div>
      </div>
    `;

    const mapBtn = container.querySelector("#lpMapBtn");
    const mapSvg = container.querySelector("#lpMapSvg");
    const walkLine = container.querySelector("#lpWalkLine");
    const pinShadow = container.querySelector("#lpPinShadow");
    const pinBody = container.querySelector("#lpPinBody");
    const locateBtn = container.querySelector("#lpLocateBtn");
    const addrText = container.querySelector("#lpAddrText");
    const walkText = container.querySelector("#lpWalkText");
    const confirmBtn = container.querySelector("#lpConfirmBtn");

    function measure() {
      if (mapBtn.clientWidth > 0 && mapBtn.clientHeight > 0) {
        view = { w: mapBtn.clientWidth, h: mapBtn.clientHeight };
        applyTransform();
      }
    }

    const ro = "ResizeObserver" in window ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(mapBtn);
    measure();

    function clampX(v) {
      const half = view.w / 2 / ZOOM;
      return Math.min(W - half, Math.max(half, v));
    }

    function clampY(v) {
      const half = view.h / 2 / ZOOM;
      return Math.min(H - half, Math.max(half, v));
    }

    function applyTransform() {
      const tx = -cx * ZOOM;
      const ty = -cy * ZOOM;
      mapSvg.style.left = `${view.w / 2}px`;
      mapSvg.style.top = `${view.h / 2}px`;
      mapSvg.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
    }

    function updateUi() {
      pinShadow.classList.toggle("is-lifted", lifted);
      pinBody.classList.toggle("is-lifted", lifted);
      walkLine.style.opacity = status === "ready" ? "1" : "0";
      walkLine.setAttribute("x2", String(stop.x));
      walkLine.setAttribute("y2", String(stop.y));

      const address = addressFor(stop);
      const minutes = Math.round(Math.hypot(stop.x - YOU[0], stop.y - YOU[1]) / WALK);

      addrText.classList.toggle("is-ready", status === "ready");
      if (status === "moving") {
        addrText.textContent = "Move the map to set your location";
        walkText.innerHTML = "";
      } else if (status === "locating") {
        addrText.textContent = "Finding the curb...";
        walkText.innerHTML = "";
      } else {
        addrText.textContent = address;
        const walkStr = minutes < 1 ? "Right where you are" : `${minutes} min walk`;
        walkText.innerHTML = `
          <svg class="lp-foot-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/>
            <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/>
          </svg>
          <span>${walkStr}</span>
        `;
      }

      mapBtn.setAttribute(
        "aria-label",
        `Pickup map. ${status === "ready" ? `Location at ${address}.` : ""} Drag or use arrow keys to move it.`
      );

      confirmBtn.disabled = status !== "ready";
      confirmBtn.classList.toggle("is-confirmed", confirmed);
      confirmBtn.innerHTML = confirmed
        ? `<svg class="lp-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>${confirmedLabel}</span>`
        : `<span>${confirmLabel}</span>`;
    }

    function stopGlide() {
      animating = false;
      cancelAnimationFrame(glideRaf);
      glideRaf = 0;
    }

    function glideStep(now) {
      if (!animating) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
      lastTick = now;

      const stiffness = 260;
      const damping = 32;
      const fx = -stiffness * (cx - targetX) - damping * vx;
      const fy = -stiffness * (cy - targetY) - damping * vy;
      vx += fx * dt;
      vy += fy * dt;
      cx += vx * dt;
      cy += vy * dt;
      applyTransform();

      const done =
        Math.hypot(cx - targetX, cy - targetY) < 0.4 &&
        Math.hypot(vx, vy) < 1.5;

      if (done) {
        cx = targetX;
        cy = targetY;
        vx = 0;
        vy = 0;
        animating = false;
        applyTransform();
        if (typeof onGlideDone === "function") onGlideDone();
        return;
      }
      glideRaf = requestAnimationFrame(glideStep);
    }

    function settle(x, y) {
      const next = nearestStop(x, y);
      lifted = true;
      status = "locating";
      confirmed = false;
      clearTimeout(lookupTimer);
      updateUi();

      const land = () => {
        lifted = false;
        updateUi();
        lookupTimer = setTimeout(() => {
          stop = next;
          status = "ready";
          updateUi();
        }, reduceMotion ? 0 : 260);
      };

      if (reduceMotion) {
        stopGlide();
        cx = next.x;
        cy = next.y;
        applyTransform();
        land();
        return;
      }

      targetX = next.x;
      targetY = next.y;
      onGlideDone = land;
      if (!animating) {
        animating = true;
        lastTick = performance.now();
        glideRaf = requestAnimationFrame(glideStep);
      }
    }

    mapBtn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      stopGlide();
      drag.pointerId = e.pointerId;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.cx = cx;
      drag.cy = cy;
      drag.moved = false;
      drag.on = true;
      mapBtn.setPointerCapture(e.pointerId);
    });

    mapBtn.addEventListener("pointermove", (e) => {
      if (!drag.on || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        clearTimeout(lookupTimer);
        lifted = true;
        status = "moving";
        confirmed = false;
        updateUi();
      }
      if (drag.moved) {
        cx = clampX(drag.cx - dx / ZOOM);
        cy = clampY(drag.cy - dy / ZOOM);
        applyTransform();
      }
    });

    function releaseMap(e) {
      if (!drag.on || drag.pointerId !== e.pointerId) return;
      drag.on = false;
      drag.pointerId = null;
      if (drag.moved) {
        settle(cx, cy);
        return;
      }
      const rect = mapBtn.getBoundingClientRect();
      settle(
        clampX(cx + (e.clientX - rect.left - view.w / 2) / ZOOM),
        clampY(cy + (e.clientY - rect.top - view.h / 2) / ZOOM)
      );
    }

    mapBtn.addEventListener("pointerup", releaseMap);
    mapBtn.addEventListener("pointercancel", releaseMap);

    mapBtn.addEventListener("keydown", (e) => {
      const moves = {
        ArrowUp: [0, -KEY_STEP],
        ArrowDown: [0, KEY_STEP],
        ArrowLeft: [-KEY_STEP, 0],
        ArrowRight: [KEY_STEP, 0]
      };
      const m = moves[e.key];
      if (m) {
        e.preventDefault();
        settle(clampX(cx + m[0]), clampY(cy + m[1]));
      }
    });

    locateBtn.addEventListener("click", () => settle(YOU[0], YOU[1]));

    confirmBtn.addEventListener("click", () => {
      if (status !== "ready") return;
      confirmed = true;
      updateUi();
      const address = addressFor(stop);
      const minutes = Math.round(Math.hypot(stop.x - YOU[0], stop.y - YOU[1]) / WALK);
      if (typeof options.onConfirm === "function") {
        options.onConfirm({ address, x: stop.x, y: stop.y, minutes });
      }
    });

    applyTransform();
    updateUi();

    return {
      refreshSize: measure,
      resetTo(x = START.x, y = START.y) {
        confirmed = false;
        settle(x, y);
      },
      getCurrent() {
        return {
          address: addressFor(stop),
          x: stop.x,
          y: stop.y,
          minutes: Math.round(Math.hypot(stop.x - YOU[0], stop.y - YOU[1]) / WALK)
        };
      }
    };
  }

  window.StockPulseLocationPicker = { create: createLocationPicker };
})();
