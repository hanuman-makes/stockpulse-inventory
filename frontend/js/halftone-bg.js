"use strict";

/* Vanilla Canvas port of Kokonut UI HalftoneBackground for StockPulse signed-in workspace */
(function (global) {
  const PAPER = 0.025;
  const INTRO_MS = 900;

  function sphereField(width, height, light) {
    const wide = width >= 768;
    const r = wide
      ? Math.min(width, height) * 0.36
      : Math.min(width * 0.38, height * 0.24);
    const cx = wide ? width * 0.76 : width * 0.54;
    const cy = height * (wide ? 0.44 : 0.25);
    const sun = { x: -0.55, y: -0.6, z: 0.58 };
    const shadow = {
      x: cx + r * 0.35,
      y: cy + r * 1.02,
      rx: r * 1.15,
      ry: r * 0.24,
    };
    return (x, y) => {
      const nx = (x - cx) / r;
      const ny = (y - cy) / r;
      const d2 = nx * nx + ny * ny;
      if (d2 < 1) {
        const nz = Math.sqrt(1 - d2);
        const lambert = Math.max(nx * sun.x + ny * sun.y + nz * sun.z, 0);
        const brightness = 0.12 + 0.88 * lambert;
        return Math.max(light ? brightness : 1 - brightness, PAPER);
      }
      if (light) {
        return PAPER;
      }
      const sx = (x - shadow.x) / shadow.rx;
      const sy = (y - shadow.y) / shadow.ry;
      const s = 1 - Math.sqrt(sx * sx + sy * sy);
      return s > 0 ? Math.max(PAPER, 0.55 * s * s) : PAPER;
    };
  }

  function renderDots(ctx, field, opts) {
    const { width, height, cell, angle, grow } = opts;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const reach = Math.hypot(width, height) / 2 + cell;
    const n = Math.ceil(reach / cell);
    const ox = width / 2;
    const oy = height / 2;
    const maxR = cell * 0.5 * 1.14;
    for (let j = -n; j <= n; j += 1) {
      for (let i = -n; i <= n; i += 1) {
        const x = ox + (i * c - j * s) * cell;
        const y = oy + (i * s + j * c) * cell;
        if (x < -cell || y < -cell || x > width + cell || y > height + cell) continue;
        const r = maxR * Math.sqrt(field(x, y)) * (grow ? grow(x, y) : 1);
        if (r > 0.25) {
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
      }
    }
  }

  function create(container, initialOptions) {
    if (!container) return null;

    const opts = Object.assign(
      {
        cell: 10,
        angle: 45,
        inkColor: "rgba(148, 163, 184, 0.26)",
        lightInk: true,
      },
      initialOptions || {}
    );

    const pitch = Math.max(opts.cell, 4);
    const theta = (opts.angle * Math.PI) / 180;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    container.innerHTML = `<canvas class="ht-canvas"></canvas>`;
    const canvas = container.querySelector(".ht-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let field = null;
    let raf = 0;
    let visible = true;
    let introStart = reduceMotion ? -1 : 0;

    function introGrow(now) {
      if (introStart === 0) return () => 0;
      if (introStart < 0) return null;
      const t = (now - introStart) / INTRO_MS;
      return (x, y) => {
        const front = t * 1.5 - (x + y) / Math.max(1, width + height);
        const k = Math.min(Math.max(front * 3, 0), 1);
        return 1 - Math.pow(1 - k, 3);
      };
    }

    function drawFrame(now) {
      if (!field || !width || !height) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = opts.inkColor;
      ctx.beginPath();
      renderDots(ctx, field, {
        width,
        height,
        cell: pitch,
        angle: theta,
        grow: introGrow(now),
      });
      ctx.fill();
    }

    function build() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      field = sphereField(width, height, opts.lightInk);
      if (introStart === 0 && visible) {
        introStart = performance.now();
        start();
      } else {
        drawFrame(performance.now());
      }
    }

    function tick(now) {
      raf = 0;
      if (!visible) return;
      drawFrame(now);
      if (introStart > 0) {
        if (now - introStart > INTRO_MS * 1.5) {
          introStart = -1;
          drawFrame(now);
        } else {
          raf = requestAnimationFrame(tick);
        }
      }
    }

    function start() {
      if (!raf && visible && introStart > 0) {
        raf = requestAnimationFrame(tick);
      }
    }

    const resizeObserver = new ResizeObserver(() => build());
    resizeObserver.observe(canvas);

    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && document.visibilityState === "visible";
        if (visible) {
          if (width < 2) build();
          if (introStart === 0) introStart = performance.now();
          start();
        }
      },
      { threshold: [0, 0.1] }
    );
    intersectionObserver.observe(canvas);

    const onVisibility = () => {
      visible = document.visibilityState === "visible";
      start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    build();

    return {
      refresh() {
        build();
      },
      destroy() {
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        cancelAnimationFrame(raf);
      },
    };
  }

  global.StockPulseHalftoneBg = { create };
})(window);
