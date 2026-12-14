(function () {
  const DEG_PER_PX = 0.6;
  const STIFFNESS = 170;
  const DAMPING = 20;
  const PROJECTION = 0.22;
  const FLICK_SPEED = 450;
  const MAX_HALF_TURNS = 6;
  const DRAG_SLOP = 4;
  const LIFT = 36;
  const TILT = 6;
  const THICKNESS = 6;
  const SLICES = 7;
  const SUBSTEP = 1 / 240;
  const VELOCITY_WINDOW = 80;
  const INTERACTIVE = "button, a, input, select, textarea, [data-no-flip]";

  const SLICE_DEPTHS = Array.from(
    { length: SLICES },
    (_, i) => -THICKNESS / 2 + (THICKNESS * (i + 0.5)) / SLICES
  );

  const mod2 = (n) => ((n % 2) + 2) % 2;
  const sideOf = (angle) => mod2(Math.round(angle / 180)) === 1;
  const nearestFace = (angle) => Math.round(angle / 180) * 180;

  function buildQrPath(size, seed) {
    let state = seed || 4182;
    const random = () => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
    const far = size - 7;
    const inFinder = (x, y) =>
      (x < 8 && y < 8) || (x >= far - 1 && y < 8) || (x < 8 && y >= far - 1);
    const finderCell = (x, y) => {
      const fx = x >= far ? x - far : x;
      const fy = y >= far ? y - far : y;
      if (fx > 6 || fy > 6 || fx < 0 || fy < 0) return false;
      return Math.max(Math.abs(fx - 3), Math.abs(fy - 3)) !== 2;
    };
    let d = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const on = inFinder(x, y) ? finderCell(x, y) : random() > 0.52;
        if (on) d += `M${x} ${y}h1v1h-1z`;
      }
    }
    return d;
  }

  function releaseVelocity(samples, now) {
    const last = samples[samples.length - 1];
    if (!last || now - last.t > VELOCITY_WINDOW) return 0;
    const first = samples.find((p) => last.t - p.t <= VELOCITY_WINDOW);
    if (!first || last.t <= first.t) return 0;
    return ((last.a - first.a) / (last.t - first.t)) * 1000;
  }

  function createFlickCard(container, options = {}) {
    if (!container) return null;

    const axis = options.axis === "x" ? "x" : "y";
    const rotateFn = axis === "y" ? "rotateY" : "rotateX";
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const sim = {
      angle: options.defaultFlipped ? 180 : 0,
      velocity: 0,
      target: options.defaultFlipped ? 180 : 0,
      raf: 0,
      last: 0,
      reduceMotion: reduceQuery.matches,
      pointerId: null,
      startX: 0,
      startY: 0,
      startAngle: 0,
      dragging: false,
      samples: [],
      backVisible: Boolean(options.defaultFlipped)
    };

    const slicesHtml = SLICE_DEPTHS.map(
      (z) => `<div class="flick-slice" aria-hidden="true" style="transform: translateZ(${z.toFixed(3)}px)"></div>`
    ).join("");

    const qrSize = 21;
    const qrPath = buildQrPath(qrSize, options.qrSeed || 4182);

    container.innerHTML = `
      <div class="flick-root" tabindex="0" role="group" aria-roledescription="flip card" aria-label="Plan payment pass. Drag, click, or press Enter to flip to QR scanner.">
        <div class="flick-shadow" aria-hidden="true"></div>
        <div class="flick-tilt">
          <div class="flick-card">
            ${slicesHtml}
            <div class="flick-face flick-front" style="transform: translateZ(${THICKNESS / 2}px)">
              <div class="flick-face-content" data-slot="front"></div>
              <div class="flick-light-wrap" aria-hidden="true">
                <div class="flick-shade" data-shade="front"></div>
                <div class="flick-band" data-band="front"></div>
              </div>
            </div>
            <div class="flick-face flick-back" style="transform: ${rotateFn}(180deg) translateZ(${THICKNESS / 2}px)">
              <div class="flick-face-content" data-slot="back"></div>
              <div class="flick-light-wrap" aria-hidden="true">
                <div class="flick-shade" data-shade="back"></div>
                <div class="flick-band" data-band="back"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const root = container.querySelector(".flick-root");
    const shadow = container.querySelector(".flick-shadow");
    const tilt = container.querySelector(".flick-tilt");
    const card = container.querySelector(".flick-card");
    const frontFace = container.querySelector(".flick-front");
    const backFace = container.querySelector(".flick-back");
    const frontSlot = container.querySelector('[data-slot="front"]');
    const backSlot = container.querySelector('[data-slot="back"]');
    const bands = [
      container.querySelector('[data-band="front"]'),
      container.querySelector('[data-band="back"]')
    ];
    const shades = [
      container.querySelector('[data-shade="front"]'),
      container.querySelector('[data-shade="back"]')
    ];

    function setContent(frontHtml, backHtml) {
      frontSlot.innerHTML = frontHtml;
      backSlot.innerHTML = backHtml;
    }

    function updateFacesVisibility(showsBack) {
      frontFace.setAttribute("aria-hidden", String(showsBack));
      backFace.setAttribute("aria-hidden", String(!showsBack));
      if ("inert" in frontFace) {
        frontFace.inert = showsBack;
        backFace.inert = !showsBack;
      }
    }

    function render() {
      const rad = (sim.angle * Math.PI) / 180;
      const sin = Math.sin(rad);
      const turn = Math.abs(sin);
      const facing = Math.abs(Math.cos(rad));
      const lift = turn * LIFT;

      card.style.transform = `translateZ(${lift.toFixed(2)}px) ${rotateFn}(${sim.angle.toFixed(2)}deg)`;

      const narrow = (0.16 + 0.84 * facing).toFixed(3);
      const soft = (1 - turn * 0.12).toFixed(3);
      shadow.style.transform = axis === "y" ? `scale(${narrow}, ${soft})` : `scale(${soft}, ${narrow})`;
      shadow.style.opacity = (1 - turn * 0.45).toFixed(3);

      const shift = `${(sin * 140).toFixed(1)}%`;
      const bandTransform = axis === "y"
        ? `translateX(${shift}) rotate(18deg)`
        : `translateY(${shift}) rotate(72deg)`;
      for (const band of bands) {
        if (band) {
          band.style.opacity = (turn * 0.12).toFixed(3);
          band.style.transform = bandTransform;
        }
      }
      for (const shade of shades) {
        if (shade) shade.style.opacity = (turn * 0.14).toFixed(3);
      }

      const showsBack = sideOf(sim.angle);
      if (showsBack !== sim.backVisible) {
        sim.backVisible = showsBack;
        updateFacesVisibility(showsBack);
        if (typeof options.onFlip === "function") options.onFlip(showsBack);
      }
    }

    function step(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - sim.last) / 1000));
      sim.last = now;
      const n = Math.max(1, Math.ceil(dt / SUBSTEP));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        const force = -STIFFNESS * (sim.angle - sim.target) - DAMPING * sim.velocity;
        sim.velocity += force * h;
        sim.angle += sim.velocity * h;
      }
      if (Math.abs(sim.angle - sim.target) < 0.05 && Math.abs(sim.velocity) < 0.5) {
        sim.target = sideOf(sim.target) ? 180 : 0;
        sim.angle = sim.target;
        sim.velocity = 0;
        sim.raf = 0;
        render();
        return;
      }
      render();
      sim.raf = requestAnimationFrame(step);
    }

    function settle() {
      sim.reduceMotion = reduceQuery.matches;
      if (sim.reduceMotion) {
        cancelAnimationFrame(sim.raf);
        sim.raf = 0;
        sim.target = sideOf(sim.target) ? 180 : 0;
        sim.angle = sim.target;
        sim.velocity = 0;
        render();
        return;
      }
      if (!sim.raf) {
        sim.last = performance.now();
        sim.raf = requestAnimationFrame(step);
      }
    }

    function aim(target) {
      sim.target = target;
      settle();
    }

    function flipTo(showBack) {
      const face = nearestFace(sim.angle);
      const wantBack = Boolean(showBack);
      if (sideOf(face) === wantBack) {
        aim(face);
      } else {
        aim(face + (sim.angle <= face ? 180 : -180));
      }
    }

    function flipBy(direction) {
      aim(nearestFace(sim.target) + 180 * direction);
    }

    function setTilt(x, y) {
      tilt.style.transform = `rotateX(${(-y * TILT).toFixed(2)}deg) rotateY(${(x * TILT).toFixed(2)}deg)`;
    }

    root.addEventListener("pointerdown", (e) => {
      if (sim.pointerId !== null || e.button !== 0 || e.target.closest(INTERACTIVE)) return;
      sim.pointerId = e.pointerId;
      sim.startX = e.clientX;
      sim.startY = e.clientY;
      sim.startAngle = sim.angle;
      sim.dragging = false;
      sim.samples = [{ t: e.timeStamp, a: sim.angle }];
      root.setPointerCapture(e.pointerId);
    });

    root.addEventListener("pointermove", (e) => {
      if (sim.pointerId !== e.pointerId) {
        if (e.pointerType === "mouse" && !reduceQuery.matches) {
          const r = root.getBoundingClientRect();
          setTilt(
            ((e.clientX - r.left) / r.width) * 2 - 1,
            ((e.clientY - r.top) / r.height) * 2 - 1
          );
        }
        return;
      }
      const dx = e.clientX - sim.startX;
      const dy = e.clientY - sim.startY;
      if (!sim.dragging) {
        if (Math.hypot(dx, dy) < DRAG_SLOP) return;
        sim.dragging = true;
        cancelAnimationFrame(sim.raf);
        sim.raf = 0;
        sim.velocity = 0;
        setTilt(0, 0);
      }
      sim.angle = sim.startAngle + (axis === "y" ? dx : -dy) * DEG_PER_PX;
      sim.samples.push({ t: e.timeStamp, a: sim.angle });
      if (sim.samples.length > 8) sim.samples.shift();
      render();
    });

    function release(e, cancelled) {
      if (sim.pointerId !== e.pointerId) return;
      sim.pointerId = null;
      if (!sim.dragging) {
        if (!cancelled) {
          const r = root.getBoundingClientRect();
          const pushed = axis === "y"
            ? e.clientX > r.left + r.width / 2
            : e.clientY < r.top + r.height / 2;
          flipBy(pushed ? 1 : -1);
        }
        return;
      }
      sim.dragging = false;
      const velocity = cancelled ? 0 : releaseVelocity(sim.samples, e.timeStamp);
      const from = nearestFace(sim.startAngle);
      let target = nearestFace(sim.angle + velocity * PROJECTION);
      if (Math.abs(velocity) > FLICK_SPEED && target === from) {
        target = from + 180 * Math.sign(velocity);
      }
      const limit = MAX_HALF_TURNS * 180;
      target = Math.max(from - limit, Math.min(from + limit, target));
      sim.velocity = velocity;
      aim(target);
    }

    root.addEventListener("pointerup", (e) => release(e, false));
    root.addEventListener("pointercancel", (e) => release(e, true));
    root.addEventListener("lostpointercapture", (e) => release(e, true));
    root.addEventListener("pointerleave", () => {
      if (sim.pointerId === null) setTilt(0, 0);
    });
    root.addEventListener("keydown", (e) => {
      if (e.target !== root) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        flipBy(1);
      }
    });

    updateFacesVisibility(sim.backVisible);
    render();

    return {
      setContent,
      flipTo,
      flipBy,
      buildQrSvg(labelText) {
        return `<svg viewBox="0 0 ${qrSize} ${qrSize}" shape-rendering="crispEdges" role="img" aria-label="${labelText}" class="flick-qr-svg"><path d="${qrPath}" fill="#0f172a"/></svg>`;
      }
    };
  }

  window.StockPulseFlickCard = { create: createFlickCard };
})();
