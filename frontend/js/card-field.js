(function () {
  const NOT_DIGIT = /\D/g;
  const TEST_CARD = "4242424242424242";

  const BRANDS = [
    { brand: "amex", match: /^3[47]/, groups: [4, 6, 5], cvc: 4 },
    { brand: "visa", match: /^4/, groups: [4, 4, 4, 4], cvc: 3 },
    { brand: "mastercard", match: /^(5[1-5]|2[2-7])/, groups: [4, 4, 4, 4], cvc: 3 },
    { brand: "discover", match: /^(6011|65|64[4-9])/, groups: [4, 4, 4, 4], cvc: 3 }
  ];
  const UNKNOWN = { brand: "unknown", match: /^/, groups: [4, 4, 4, 4], cvc: 3 };
  const BRAND_NAMES = {
    visa: "Visa",
    mastercard: "Mastercard",
    amex: "American Express",
    discover: "Discover",
    unknown: "Card"
  };

  function specFor(digits) {
    return BRANDS.find((s) => s.match.test(digits)) || UNKNOWN;
  }

  function lengthOf(spec) {
    return spec.groups.reduce((sum, size) => sum + size, 0);
  }

  function groupsOf(digits, spec) {
    const out = [];
    let at = 0;
    for (const size of spec.groups) {
      if (at >= digits.length) break;
      out.push(digits.slice(at, at + size));
      at += size;
    }
    return out;
  }

  function luhn(digits) {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits.charAt(digits.length - 1 - i));
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    return sum % 10 === 0;
  }

  function formatExpiry(digits) {
    let d = digits;
    if (d.length === 1 && Number(d) > 1) d = "0" + d;
    if (d.length <= 2) return d.length === 2 ? d + " / " : d;
    return d.slice(0, 2) + " / " + d.slice(2, 4);
  }

  function expiryProblem(digits) {
    if (digits.length < 4) return null;
    const month = Number(digits.slice(0, 2));
    const year = 2000 + Number(digits.slice(2, 4));
    if (month < 1 || month > 12) return "That month doesn't exist";
    const now = new Date();
    const thisMonth = now.getFullYear() * 12 + now.getMonth();
    if (year * 12 + month - 1 < thisMonth) return "This card has expired";
    return null;
  }

  function nextExpiry(previous, raw, inputType) {
    let digits = raw.replace(NOT_DIGIT, "").slice(0, 4);
    if (inputType === "deleteContentBackward" && previous.length === 2 && digits.length === 2) {
      digits = digits.slice(0, 1);
    }
    if (digits.length === 1 && Number(digits) > 1) {
      digits = "0" + digits;
    }
    return digits;
  }

  function ghostsFor(spec, typedLength) {
    let typed = typedLength;
    return spec.groups.map((size) => {
      const used = Math.min(size, typed);
      typed -= used;
      return "0".repeat(size - used);
    });
  }

  function brandSvg(brand, back) {
    if (back) {
      if (brand === "amex") {
        return `<svg aria-hidden="true" class="cf-brand-svg" viewBox="0 0 32 20"><rect fill="#f4f4f5" stroke="#d4d4d8" height="19" rx="3" width="31" x="0.5" y="0.5"/><rect fill="#d4d4d8" height="2" rx="1" width="12" x="4" y="12"/><rect fill="#f97316" height="5" rx="1.5" width="9" x="19" y="4"/></svg>`;
      }
      return `<svg aria-hidden="true" class="cf-brand-svg" viewBox="0 0 32 20"><rect fill="#f4f4f5" stroke="#d4d4d8" height="19" rx="3" width="31" x="0.5" y="0.5"/><rect fill="#3f3f46" height="4" width="31" x="0.5" y="3"/><rect fill="#ffffff" height="4" rx="1" width="16" x="4" y="10"/><rect fill="#f97316" height="5" rx="1.5" width="7" x="21" y="9.5"/></svg>`;
    }
    switch (brand) {
      case "visa":
        return `<svg aria-hidden="true" class="cf-brand-svg" viewBox="0 0 32 20"><rect fill="#ffffff" stroke="#e4e4e7" height="19" rx="3" width="31" x="0.5" y="0.5"/><text fill="#1a1f71" font-family="Arial, sans-serif" font-size="9" font-style="italic" font-weight="800" text-anchor="middle" x="16" y="13.4">VISA</text></svg>`;
      case "mastercard":
        return `<svg aria-hidden="true" class="cf-brand-svg" viewBox="0 0 32 20"><rect fill="#18181b" height="20" rx="3.5" width="32"/><circle cx="13" cy="10" fill="#eb001b" r="5.5"/><circle cx="19" cy="10" fill="#f79e1b" r="5.5"/><path d="M16 5.4a5.5 5.5 0 0 1 0 9.2a5.5 5.5 0 0 1 0-9.2z" fill="#ff5f00"/></svg>`;
      case "amex":
        return `<svg aria-hidden="true" class="cf-brand-svg" viewBox="0 0 32 20"><rect fill="#1f72cd" height="20" rx="3.5" width="32"/><text fill="#ffffff" font-family="Arial, sans-serif" font-size="7.4" font-weight="800" letter-spacing="0.2" text-anchor="middle" x="16" y="12.6">AMEX</text></svg>`;
      case "discover":
        return `<svg aria-hidden="true" class="cf-brand-svg" viewBox="0 0 32 20"><rect fill="#ffffff" stroke="#e4e4e7" height="19" rx="3" width="31" x="0.5" y="0.5"/><circle cx="23.5" cy="10" fill="#f58220" r="3.6"/><text fill="#231f20" font-family="Arial, sans-serif" font-size="5.4" font-weight="800" x="4" y="12">DISC</text></svg>`;
      default:
        return `<svg aria-hidden="true" class="cf-brand-svg cf-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`;
    }
  }

  function createCardField(container, options = {}) {
    if (!container) return null;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let state = {
      number: "",
      expiry: "",
      cvc: "",
      editingNumber: true,
      focus: null,
      numberError: false,
      fillTimer: null
    };

    container.innerHTML = `
      <div class="cf-wrap">
        <div class="cf-head">
          <label class="cf-label" for="cfNumberInput">Card Details</label>
          <button type="button" class="cf-test-btn" id="cfTestBtn">Use test card</button>
        </div>

        <div class="cf-row" id="cfRow">
          <span class="cf-brand-slot" id="cfBrandSlot">${brandSvg("unknown", false)}</span>
          <span class="sr-only" id="cfBrandLive" aria-live="polite"></span>

          <div class="cf-num-box">
            <div class="cf-mirror" id="cfMirror" aria-hidden="true"></div>
            <span class="cf-placeholder" id="cfPlaceholder">Card number</span>
            <input
              type="text"
              id="cfNumberInput"
              class="cf-num-input"
              inputmode="numeric"
              autocomplete="cc-number"
              spellcheck="false"
              aria-describedby="cfHint"
            />
            <button type="button" class="cf-edit-overlay hidden" id="cfEditBtn" aria-label="Edit card number"></button>
          </div>

          <div class="cf-rest hidden" id="cfRest">
            <input
              type="text"
              id="cfExpiryInput"
              class="cf-exp-input"
              inputmode="numeric"
              autocomplete="cc-exp"
              placeholder="MM / YY"
              aria-label="Expiry, month and year"
            />
            <input
              type="password"
              id="cfCvcInput"
              class="cf-cvc-input"
              inputmode="numeric"
              autocomplete="cc-csc"
              placeholder="CVC"
              aria-label="Security code"
            />
          </div>
        </div>

        <div class="cf-hint-wrap" id="cfHint">
          <p class="cf-hint" id="cfHintText">
            <svg class="cf-lock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>Encrypted end to end</span>
          </p>
        </div>
      </div>
    `;

    const rowEl = container.querySelector("#cfRow");
    const brandSlot = container.querySelector("#cfBrandSlot");
    const brandLive = container.querySelector("#cfBrandLive");
    const mirrorEl = container.querySelector("#cfMirror");
    const placeholderEl = container.querySelector("#cfPlaceholder");
    const numInput = container.querySelector("#cfNumberInput");
    const editBtn = container.querySelector("#cfEditBtn");
    const restEl = container.querySelector("#cfRest");
    const expInput = container.querySelector("#cfExpiryInput");
    const cvcInput = container.querySelector("#cfCvcInput");
    const hintText = container.querySelector("#cfHintText");
    const testBtn = container.querySelector("#cfTestBtn");

    function stepsBack(event, value) {
      const atStart = event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0;
      return (event.key === "Backspace" && value.length === 0) || (event.key === "ArrowLeft" && atStart);
    }

    function computeState() {
      const spec = specFor(state.number);
      const full = lengthOf(spec);
      const numberDone = state.number.length === full && luhn(state.number);
      const collapsed = numberDone && !state.editingNumber;
      const groups = groupsOf(state.number, spec);
      const expErr = expiryProblem(state.expiry);
      const expiryDone = state.expiry.length === 4 && !expErr;
      const cvcDone = state.cvc.length === spec.cvc;
      const ready = numberDone && expiryDone && cvcDone;
      const error = state.numberError ? "That card number doesn't look right" : expErr;
      return { spec, full, numberDone, collapsed, groups, expErr, expiryDone, cvcDone, ready, error };
    }

    function render(caretDigits = null) {
      const { spec, numberDone, collapsed, groups, expErr, ready, error } = computeState();
      const hideGhost = collapsed || (state.number.length === 0 && state.focus !== "number");
      const ghost = ghostsFor(spec, state.number.length);

      rowEl.classList.toggle("is-error", Boolean(error));
      rowEl.classList.toggle("is-focused", state.focus !== null);

      const showBack = state.focus === "cvc";
      const brandKey = showBack ? `back-${spec.brand}` : spec.brand;
      if (brandSlot.dataset.brandKey !== brandKey) {
        brandSlot.dataset.brandKey = brandKey;
        brandSlot.innerHTML = brandSvg(spec.brand, showBack);
        brandLive.textContent = spec.brand === "unknown" ? "" : BRAND_NAMES[spec.brand];
      }

      placeholderEl.classList.toggle("hidden", !(state.number.length === 0 && state.focus !== "number"));

      mirrorEl.innerHTML = spec.groups
        .map((size, i) => {
          const typed = groups[i] || "";
          const isLast = i === spec.groups.length - 1;
          const fadeOut = collapsed && !isLast ? "is-faded" : "";
          const ghostHide = hideGhost ? "is-hidden" : "";
          return `<span class="cf-grp ${fadeOut}" data-grp-idx="${i}">${typed}<span class="cf-ghost ${ghostHide}">${ghost[i]}</span>${isLast ? "" : " "}</span>`;
        })
        .join("");

      if (collapsed) {
        const lastIdx = Math.max(0, groups.length - 1);
        const lastEl = mirrorEl.querySelector(`[data-grp-idx="${lastIdx}"]`);
        const shift = lastEl ? lastEl.offsetLeft : 0;
        mirrorEl.style.transform = `translateX(${-shift}px)`;
      } else {
        mirrorEl.style.transform = "translateX(0px)";
      }

      numInput.value = groups.join(" ");
      numInput.classList.toggle("is-collapsed", collapsed);
      numInput.tabIndex = collapsed ? -1 : 0;
      numInput.setAttribute("aria-invalid", String(state.numberError));

      if (caretDigits !== null && document.activeElement === numInput) {
        let seen = 0;
        let at = 0;
        while (at < numInput.value.length && seen < caretDigits) {
          if (numInput.value[at] !== " ") seen += 1;
          at += 1;
        }
        numInput.setSelectionRange(at, at);
      }

      editBtn.classList.toggle("hidden", !collapsed);
      if (collapsed) {
        editBtn.setAttribute("aria-label", `Edit card number ending ${state.number.slice(-4)}`);
      }

      restEl.classList.toggle("hidden", !collapsed);
      expInput.value = formatExpiry(state.expiry);
      expInput.classList.toggle("is-invalid", Boolean(expErr));
      expInput.setAttribute("aria-invalid", String(Boolean(expErr)));
      cvcInput.value = state.cvc;
      cvcInput.placeholder = spec.cvc === 4 ? "CVV" : "CVC";

      hintText.classList.toggle("is-error", Boolean(error));
      if (error) {
        hintText.innerHTML = `<span>${error}</span>`;
      } else if (state.focus === "cvc") {
        const sideText = spec.brand === "amex" ? "on the front" : "on the back";
        hintText.innerHTML = `<span>${spec.cvc} digits, ${sideText} of your card</span>`;
      } else {
        hintText.innerHTML = `<svg class="cf-lock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>Encrypted end to end</span>`;
      }

      if (typeof options.onChange === "function") {
        options.onChange({
          ready,
          error,
          brand: spec.brand,
          last4: state.number.slice(-4),
          expiry: state.expiry.length === 4 ? `${state.expiry.slice(0, 2)}/${state.expiry.slice(2)}` : ""
        });
      }
    }

    function triggerShake() {
      if (reduceMotion) return;
      rowEl.classList.remove("cf-shake");
      void rowEl.offsetWidth;
      rowEl.classList.add("cf-shake");
    }

    function collapseToExpiry() {
      state.editingNumber = false;
      render();
      requestAnimationFrame(() => expInput.focus());
    }

    function editNumber() {
      state.editingNumber = true;
      render();
      requestAnimationFrame(() => {
        numInput.focus();
        numInput.setSelectionRange(numInput.value.length, numInput.value.length);
      });
    }

    function writeNumber(digits, caretDigits) {
      const nextSpec = specFor(digits);
      const clipped = digits.slice(0, lengthOf(nextSpec));
      state.number = clipped;
      state.cvc = state.cvc.slice(0, nextSpec.cvc);
      const complete = clipped.length === lengthOf(nextSpec);
      const bad = complete && !luhn(clipped);
      state.numberError = bad;
      if (bad) {
        triggerShake();
        render(caretDigits);
      } else if (complete && !bad) {
        collapseToExpiry();
      } else {
        render(caretDigits);
      }
    }

    numInput.addEventListener("input", () => {
      const raw = numInput.value;
      const caret = numInput.selectionStart != null ? numInput.selectionStart : raw.length;
      const before = raw.slice(0, caret).replace(NOT_DIGIT, "").length;
      writeNumber(raw.replace(NOT_DIGIT, ""), before);
    });

    numInput.addEventListener("focus", () => {
      state.focus = "number";
      state.editingNumber = true;
      render();
    });

    numInput.addEventListener("blur", () => {
      state.focus = null;
      const { numberDone } = computeState();
      if (numberDone) state.editingNumber = false;
      render();
    });

    numInput.addEventListener("keydown", (e) => {
      const { numberDone } = computeState();
      if (e.key === "Tab" && !e.shiftKey && numberDone) {
        e.preventDefault();
        collapseToExpiry();
      }
    });

    editBtn.addEventListener("click", editNumber);

    expInput.addEventListener("input", (e) => {
      state.expiry = nextExpiry(state.expiry, expInput.value, e.inputType || "");
      render();
      if (state.expiry.length === 4 && !expiryProblem(state.expiry)) {
        cvcInput.focus();
      }
    });

    expInput.addEventListener("focus", () => {
      state.focus = "expiry";
      render();
    });

    expInput.addEventListener("blur", () => {
      state.focus = null;
      render();
    });

    expInput.addEventListener("keydown", (e) => {
      if (stepsBack(e, state.expiry)) {
        e.preventDefault();
        editNumber();
      }
    });

    cvcInput.addEventListener("input", () => {
      const { spec } = computeState();
      state.cvc = cvcInput.value.replace(NOT_DIGIT, "").slice(0, spec.cvc);
      render();
    });

    cvcInput.addEventListener("focus", () => {
      state.focus = "cvc";
      render();
    });

    cvcInput.addEventListener("blur", () => {
      state.focus = null;
      render();
    });

    cvcInput.addEventListener("keydown", (e) => {
      if (stepsBack(e, state.cvc)) {
        e.preventDefault();
        expInput.focus();
        expInput.setSelectionRange(expInput.value.length, expInput.value.length);
      }
    });

    testBtn.addEventListener("click", () => {
      clearTimeout(state.fillTimer);
      state.number = "";
      state.expiry = "";
      state.cvc = "";
      state.numberError = false;
      state.editingNumber = true;
      numInput.focus();

      const year = String((new Date().getFullYear() + 3) % 100).padStart(2, "0");
      const steps = [
        ...Array.from(TEST_CARD).map((_, i) => () => writeNumber(TEST_CARD.slice(0, i + 1), i + 1)),
        () => { state.expiry = "1"; render(); },
        () => { state.expiry = "12"; render(); },
        () => { state.expiry = "12" + year[0]; render(); },
        () => {
          state.expiry = "12" + year;
          render();
          cvcInput.focus();
        },
        () => { state.cvc = "1"; render(); },
        () => { state.cvc = "12"; render(); },
        () => { state.cvc = "123"; render(); }
      ];

      const pauseAfter = TEST_CARD.length - 1;
      const run = (idx) => {
        if (idx >= steps.length) return;
        steps[idx]();
        state.fillTimer = setTimeout(() => run(idx + 1), idx === pauseAfter ? 260 : 45);
      };
      run(0);
    });

    render();

    return {
      isReady() {
        return computeState().ready;
      },
      getError() {
        return computeState().error;
      },
      getDetails() {
        const { spec, ready } = computeState();
        let h1 = 0x811c9dc5;
        for (let i = 0; i < state.number.length; i += 1) {
          h1 ^= state.number.charCodeAt(i);
          h1 = Math.imul(h1, 0x01000193);
        }
        const hashHex = (h1 >>> 0).toString(16).padStart(8, "0");
        return {
          ready,
          brand: spec.brand,
          last4: state.number.slice(-4),
          expiry: state.expiry.length === 4 ? `${state.expiry.slice(0, 2)}/${state.expiry.slice(2)}` : "",
          fingerprint: state.number.length >= 13 ? `fp_${spec.brand}_${state.number.slice(-4)}_${hashHex}` : ""
        };
      }
    };
  }

  window.StockPulseCardField = { create: createCardField };
})();
