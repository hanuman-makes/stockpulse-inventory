(function () {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(amount) {
    const num = Number(amount || 0);
    return "\u20B9" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDateTime(isoString) {
    if (!isoString) return "-";
    const d = new Date(isoString);
    return Number.isNaN(d.getTime())
      ? String(isoString)
      : d.toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        });
  }

  function buildBarcodeSvg(text) {
    const clean = String(text || "INV-0001");
    let x = 2;
    const bars = [];
    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i);
      for (let b = 0; b < 5; b++) {
        const w = ((code >> b) & 1) ? 2.4 : 1.1;
        if (b % 2 === 0) {
          bars.push(`<rect x="${x.toFixed(1)}" y="0" width="${w}" height="28" fill="#0f172a"/>`);
        }
        x += w + 1.2;
      }
      x += 1.4;
    }
    const width = Math.max(120, Math.ceil(x + 2));
    return `<svg viewBox="0 0 ${width} 28" class="rp-barcode-svg" role="img" aria-label="Invoice barcode ${escapeHtml(clean)}">${bars.join("")}</svg>`;
  }

  function createReceiptPrinter(container, options = {}) {
    if (!container) return null;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let feedTimer = null;
    let state = {
      printing: false,
      printed: false,
      torn: false,
      dragging: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      pullX: 0,
      pullY: 0
    };

    function renderShell(sale, shopName) {
      const itemsHtml = (sale.items || []).map((item) => `
        <div class="rp-item-row">
          <div class="rp-item-name">${escapeHtml(item.productName)}</div>
          <div class="rp-item-meta">
            <span>${item.quantity} x ${formatMoney(item.unitPrice)}</span>
            <strong>${formatMoney(item.lineTotal)}</strong>
          </div>
        </div>
      `).join("");

      const phoneLine = sale.customerPhone
        ? `<div class="rp-kv"><span>PHONE</span><span>${escapeHtml(sale.customerPhone)}</span></div>`
        : "";
      const emailLine = sale.partyEmail
        ? `<div class="rp-kv"><span>EMAIL</span><span>${escapeHtml(sale.partyEmail)}</span></div>`
        : "";
      const receiptTitle = sale.receiptTitle || "TAX INVOICE / THERMAL RECEIPT";
      const partyLabel = sale.partyLabel || "CUSTOMER";
      const staffLabel = sale.staffLabel || "CASHIER";
      const footerThanks = sale.footerThanks || "THANK YOU VISIT AGAIN !!";

      container.innerHTML = `
        <div class="rp-stage">
          <div class="rp-printer-unit no-print">
            <div class="rp-printer-top">
              <div class="rp-printer-brand">
                <span class="rp-led" id="rpLed"></span>
                <span>THERMAL POS-80</span>
              </div>
              <span class="rp-status-text" id="rpStatusText">READY</span>
            </div>
            <div class="rp-slot-recess">
              <div class="rp-slot-lip"></div>
            </div>
          </div>

          <div class="rp-paper-viewport">
            <div class="rp-paper-wrap" id="rpPaperWrap">
              <div class="rp-tear-line no-print" id="rpTearLine" title="Drag down or click Tear Off to detach">
                <span class="rp-tear-hint" id="rpTearHint">DRAG TO TEAR OFF</span>
              </div>
              <article class="rp-paper" id="rpPaper">
                <div class="rp-paper-curl" aria-hidden="true"></div>
                <header class="rp-receipt-head">
                  <h3>${escapeHtml(shopName || "StockPulse Retail POS")}</h3>
                  <p>${escapeHtml(receiptTitle)}</p>
                </header>

                <div class="rp-dash"></div>

                <div class="rp-meta">
                  <div class="rp-kv"><span>INVOICE</span><strong>${escapeHtml(sale.invoiceNumber)}</strong></div>
                  <div class="rp-kv"><span>DATE</span><span>${escapeHtml(formatDateTime(sale.createdAt))}</span></div>
                  <div class="rp-kv"><span>${escapeHtml(partyLabel)}</span><span>${escapeHtml(sale.customerName || "Walk-in Customer")}</span></div>
                  ${phoneLine}
                  ${emailLine}
                  <div class="rp-kv"><span>PAYMENT</span><span>${escapeHtml(sale.paymentMethod)}</span></div>
                  <div class="rp-kv"><span>${escapeHtml(staffLabel)}</span><span>${escapeHtml(sale.createdBy || "admin")}</span></div>
                </div>

                <div class="rp-dash"></div>

                <div class="rp-items-head">
                  <span>ITEM / QTY</span>
                  <span>AMOUNT</span>
                </div>
                <div class="rp-items">${itemsHtml}</div>

                <div class="rp-dash"></div>

                <div class="rp-totals">
                  <div class="rp-kv"><span>SUBTOTAL</span><span>${formatMoney(sale.subtotal)}</span></div>
                  <div class="rp-kv"><span>DISCOUNT</span><span>- ${formatMoney(sale.discountAmount)}</span></div>
                  <div class="rp-kv"><span>TAX</span><span>${formatMoney(sale.taxAmount)}</span></div>
                  <div class="rp-grand"><span>TOTAL</span><strong>${formatMoney(sale.totalAmount)}</strong></div>
                </div>

                <div class="rp-dash"></div>

                <div class="rp-barcode-wrap">
                  ${buildBarcodeSvg(sale.invoiceNumber)}
                  <span class="rp-barcode-code">${escapeHtml(sale.invoiceNumber)}</span>
                </div>

                <p class="rp-thanks">${escapeHtml(footerThanks)}</p>
                <div class="rp-serrated-bottom" aria-hidden="true"></div>
              </article>
            </div>
          </div>
        </div>
      `;

      bindEvents();
    }

    function updateUiState() {
      const led = container.querySelector("#rpLed");
      const statusText = container.querySelector("#rpStatusText");
      const paperWrap = container.querySelector("#rpPaperWrap");
      const tearHint = container.querySelector("#rpTearHint");
      if (!led || !statusText || !paperWrap) return;

      led.classList.remove("feeding", "ready", "torn");
      paperWrap.classList.remove("is-feeding", "is-printed", "is-torn");

      if (state.printing) {
        led.classList.add("feeding");
        statusText.textContent = "PRINTING...";
        paperWrap.classList.add("is-feeding");
        if (tearHint) tearHint.textContent = "FEEDING PAPER...";
      } else if (state.torn) {
        led.classList.add("torn");
        statusText.textContent = "TORN OFF";
        paperWrap.classList.add("is-torn");
        if (tearHint) tearHint.textContent = "RECEIPT DETACHED";
      } else if (state.printed) {
        led.classList.add("ready");
        statusText.textContent = "PRINTED - TEAR TO DETACH";
        paperWrap.classList.add("is-printed");
        if (tearHint) tearHint.textContent = "DRAG OR CLICK TEAR OFF";
      }

      if (typeof options.onStateChange === "function") {
        options.onStateChange({ ...state });
      }
    }

    function tear() {
      if (state.printing || state.torn) return;
      state.torn = true;
      state.dragging = false;
      state.pointerId = null;
      const paperWrap = container.querySelector("#rpPaperWrap");
      if (paperWrap) {
        paperWrap.style.transform = "translate3d(0, 22px, 0) rotate(-1.2deg)";
      }
      updateUiState();
      if (typeof options.onTear === "function") options.onTear();
    }

    function startPrint() {
      clearTimeout(feedTimer);
      state.printing = !reduceMotion;
      state.printed = reduceMotion;
      state.torn = false;
      state.pullX = 0;
      state.pullY = 0;

      const paperWrap = container.querySelector("#rpPaperWrap");
      if (paperWrap) {
        paperWrap.style.transform = "";
      }
      updateUiState();

      if (reduceMotion) {
        if (typeof options.onPrinted === "function") options.onPrinted();
        return;
      }

      const paper = container.querySelector("#rpPaper");
      if (paper) {
        paper.classList.remove("feed-anim");
        void paper.offsetWidth;
        paper.classList.add("feed-anim");
      }

      feedTimer = setTimeout(() => {
        state.printing = false;
        state.printed = true;
        updateUiState();
        if (typeof options.onPrinted === "function") options.onPrinted();
      }, 950);
    }

    function bindEvents() {
      const paperWrap = container.querySelector("#rpPaperWrap");
      if (!paperWrap) return;

      paperWrap.addEventListener("pointerdown", (e) => {
        if (state.printing || state.torn || e.button !== 0) return;
        state.pointerId = e.pointerId;
        state.dragging = true;
        state.startX = e.clientX;
        state.startY = e.clientY;
        state.pullX = 0;
        state.pullY = 0;
        paperWrap.classList.add("is-dragging");
        paperWrap.setPointerCapture(e.pointerId);
      });

      paperWrap.addEventListener("pointermove", (e) => {
        if (!state.dragging || state.pointerId !== e.pointerId) return;
        const dx = Math.max(-28, Math.min(28, (e.clientX - state.startX) * 0.35));
        const dy = Math.max(0, Math.min(86, e.clientY - state.startY));
        state.pullX = dx;
        state.pullY = dy;
        const tilt = (dx * 0.14).toFixed(2);
        paperWrap.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${tilt}deg)`;
        if (dy >= 58) {
          tear();
        }
      });

      function releasePull(e) {
        if (!state.dragging || state.pointerId !== e.pointerId) return;
        state.dragging = false;
        state.pointerId = null;
        paperWrap.classList.remove("is-dragging");
        if (state.torn) return;
        if (state.pullY >= 46) {
          tear();
        } else {
          paperWrap.style.transform = "";
        }
      }

      paperWrap.addEventListener("pointerup", releasePull);
      paperWrap.addEventListener("pointercancel", releasePull);
    }

    return {
      print(sale, shopName) {
        renderShell(sale, shopName);
        startPrint();
      },
      tear
    };
  }

  window.StockPulseReceiptPrinter = { create: createReceiptPrinter };
})();
