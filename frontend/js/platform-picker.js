(function () {
  const MARKS = {
    gmail: {
      viewBox: "0 0 24 24",
      d: "M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z"
    },
    whatsapp: {
      viewBox: "0 0 24 24",
      d: "M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375a9.92 9.92 0 0 0 4.75 1.219c5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125a16.84 16.84 0 0 1-1.719-.641c-3.016-1.297-4.984-4.328-5.141-4.531-.141-.203-1.219-1.625-1.219-3.094 0-1.469.766-2.188 1.047-2.484.266-.297.594-.375.797-.375h.578c.188 0 .438-.078.688.531.25.609.859 2.094.938 2.25.078.156.125.328.016.531-.094.203-.141.328-.297.5-.156.172-.313.391-.453.516-.141.156-.297.328-.125.625.172.297.766 1.266 1.656 2.047 1.141 1.016 2.094 1.328 2.391 1.469.297.156.469.125.641-.078.172-.203.75-.875.953-1.172.203-.297.406-.25.672-.141.281.094 1.766.828 2.063.984.297.141.5.219.578.344.078.125.078.734-.172 1.438z"
    },
    x: {
      viewBox: "0 0 24 24",
      d: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
    },
    instagram: {
      viewBox: "0 0 24 24",
      d: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z"
    },
    linkedin: {
      viewBox: "0 0 24 24",
      d: "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.064 2.064 0 1 1 0-4.128 2.064 2.064 0 0 1 0 4.128zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"
    },
    youtube: {
      viewBox: "0 0 24 24",
      d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"
    }
  };

  const DEFAULT_CHANNELS = [
    {
      id: "gmail",
      name: "Gmail",
      subtitle: "support@stockpulse.in",
      url: "https://mail.google.com/mail/?view=cm&to=support@stockpulse.in&su=StockPulse%20Support%20Inquiry",
      external: true
    },
    {
      id: "whatsapp",
      name: "WhatsApp",
      subtitle: "+91 98765 43210",
      url: "https://wa.me/919876543210?text=Hello%20StockPulse%20Support",
      external: true
    },
    {
      id: "x",
      name: "X",
      subtitle: "@stockpulsepos",
      url: "https://x.com/stockpulsepos",
      external: true
    },
    {
      id: "instagram",
      name: "Instagram",
      subtitle: "@stockpulsepos",
      url: "https://www.instagram.com/stockpulsepos/",
      external: true
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      subtitle: "StockPulse POS",
      url: "https://www.linkedin.com/company/stockpulse-pos/",
      external: true
    },
    {
      id: "youtube",
      name: "YouTube",
      subtitle: "Demos & Guides",
      url: "https://www.youtube.com/@stockpulsepos",
      external: true
    }
  ];

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderMark(id) {
    const mark = MARKS[id];
    if (!mark) {
      return `<span class="pp-initial">${escapeHtml(id.slice(0, 1).toUpperCase())}</span>`;
    }
    return `<svg aria-hidden="true" class="pp-mark-svg" viewBox="${mark.viewBox}"><path d="${mark.d}" fill="currentColor"/></svg>`;
  }

  function createPlatformPicker(container, options = {}) {
    if (!container) return null;

    const title = options.title || "Connect with us";
    const description =
      options.description ||
      "Reach our team on Gmail or WhatsApp, or follow StockPulse updates across our social handles.";
    const channels = options.channels || options.platforms || DEFAULT_CHANNELS;
    const footerNote =
      options.footerNote || "Official StockPulse Support & Social Channels";

    function render() {
      const tilesHtml = channels
        .map((ch) => {
          const targetAttrs = ch.external
            ? `target="_blank" rel="noopener noreferrer"`
            : "";
          return `
            <a
              class="pp-tile"
              href="${escapeHtml(ch.url)}"
              ${targetAttrs}
              data-channel="${escapeHtml(ch.id)}"
              aria-label="Open ${escapeHtml(ch.name)} (${escapeHtml(ch.subtitle || ch.url)})"
            >
              <span class="pp-icon-box">${renderMark(ch.id)}</span>
              <span class="pp-tile-copy">
                <span class="pp-name">${escapeHtml(ch.name)}</span>
                ${ch.subtitle ? `<span class="pp-sub">${escapeHtml(ch.subtitle)}</span>` : ""}
              </span>
              <svg aria-hidden="true" class="pp-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7"/><polyline points="7 7 17 7 17 17"/></svg>
            </a>
          `;
        })
        .join("");

      container.innerHTML = `
        <div class="pp-card">
          <div class="pp-stage">
            <div class="pp-step pp-step-pick">
              <div class="pp-head">
                <h3>${escapeHtml(title)}</h3>
                <p>${escapeHtml(description)}</p>
              </div>
              <div class="pp-grid">${tilesHtml}</div>
            </div>
          </div>
          <div class="pp-footer">
            <p class="pp-meter-text">${escapeHtml(footerNote)}</p>
            <span class="pp-meter-track" aria-hidden="true">
              <span class="pp-meter-fill" style="transform: scaleX(1)"></span>
            </span>
          </div>
        </div>
      `;

      container.querySelectorAll(".pp-tile").forEach((link) => {
        link.addEventListener("click", () => {
          const chId = link.dataset.channel;
          const ch = channels.find((item) => item.id === chId);
          if (ch && typeof options.onVisit === "function") {
            options.onVisit(ch);
          }
        });
      });
    }

    render();

    return {
      refresh() {
        render();
      }
    };
  }

  window.StockPulsePlatformPicker = {
    create: createPlatformPicker,
    DEFAULT_CHANNELS
  };
})();
