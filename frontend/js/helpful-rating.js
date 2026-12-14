(function () {
  const LEVELS = [
    { label: "Awful", color: "#f43f5e", mouth: -13, brow: 6, eye: 6 },
    { label: "Meh", color: "#f97316", mouth: -6, brow: 3, eye: 6 },
    { label: "Okay", color: "#a1a1aa", mouth: 0, brow: 0, eye: 6 },
    { label: "Good", color: "#0ea5e9", mouth: 9, brow: 0, eye: 5.5 },
    { label: "Love it", color: "#10b981", mouth: 17, brow: 0, eye: 3 }
  ];

  const LOW_REASONS = [
    "Hard to follow",
    "Missing a feature",
    "Slow workflow",
    "Something didn't work"
  ];
  const HIGH_REASONS = [
    "Clear layout",
    "Fast POS billing",
    "Helpful stock alerts"
  ];
  const MIDDLE = 2;

  function mouthPath(bend) {
    return `M33 64 Q50 ${64 + bend} 67 64`;
  }

  function browPath(side, tilt) {
    const outer = side === -1 ? 26 : 74;
    const inner = side === -1 ? 42 : 58;
    return `M${outer} ${30 + tilt * 0.4} L${inner} ${30 - tilt}`;
  }

  function miniFaceSvg(bend) {
    return `
      <svg aria-hidden="true" class="hr-mini-face" fill="none" viewBox="0 0 24 24">
        <circle cx="8.5" cy="9" fill="currentColor" r="1.8"/>
        <circle cx="15.5" cy="9" fill="currentColor" r="1.8"/>
        <path d="M7 15 Q12 ${15 + bend * 0.35} 17 15" stroke="currentColor" stroke-linecap="round" stroke-width="2.4"/>
      </svg>
    `;
  }

  function createHelpfulRating(container, options = {}) {
    if (!container) return null;

    const question = options.question || "Was StockPulse helpful today?";
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let state = {
      rating: null,
      preview: null,
      reasons: [],
      note: "",
      sent: false
    };

    container.innerHTML = `
      <div class="hr-card">
        <div class="hr-head">
          <div class="hr-face-wrap" id="hrFaceWrap">
            <svg aria-hidden="true" class="hr-face-svg" id="hrFaceSvg" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="47" id="hrFaceBg"/>
              <g id="hrFaceFeatures">
                <path id="hrBrowLeft" fill="none" stroke="white" stroke-linecap="round" stroke-width="4"/>
                <path id="hrBrowRight" fill="none" stroke="white" stroke-linecap="round" stroke-width="4"/>
                <ellipse id="hrEyeLeft" cx="36" cy="44" fill="white" rx="5" ry="6"/>
                <ellipse id="hrEyeRight" cx="64" cy="44" fill="white" rx="5" ry="6"/>
                <path id="hrMouth" fill="none" stroke="white" stroke-linecap="round" stroke-width="5"/>
              </g>
            </svg>
          </div>
          <p class="hr-question" id="hrQuestion">${question}</p>
          <p class="hr-level-label" id="hrLevelLabel">Okay</p>
        </div>

        <div id="hrBody">
          <div class="hr-radiogroup" id="hrRadioGroup" role="radiogroup" aria-label="${question}">
            ${LEVELS.map((l, i) => `
              <button
                type="button"
                class="hr-rate-btn"
                role="radio"
                aria-checked="false"
                aria-label="${l.label}"
                data-rate-idx="${i}"
                tabindex="${i === MIDDLE ? 0 : -1}"
              >
                <span class="hr-rate-bg" aria-hidden="true"></span>
                ${miniFaceSvg(l.mouth)}
              </button>
            `).join("")}
          </div>

          <div class="hr-details hidden" id="hrDetails">
            <p class="hr-reasons-prompt" id="hrReasonsPrompt">What helped most?</p>
            <div class="hr-chips" id="hrChips"></div>
            <textarea
              id="hrNoteInput"
              class="hr-note"
              aria-label="Anything else?"
              placeholder="Anything else? (optional)"
            ></textarea>
            <button type="button" class="btn-primary btn-full hr-submit-btn" id="hrSubmitBtn">
              Send feedback and Sign Out
            </button>
          </div>
        </div>

        <button type="button" class="hr-reset-btn hidden" id="hrResetBtn">Change my answer</button>
      </div>
    `;

    const faceWrap = container.querySelector("#hrFaceWrap");
    const faceSvg = container.querySelector("#hrFaceSvg");
    const faceBg = container.querySelector("#hrFaceBg");
    const faceFeatures = container.querySelector("#hrFaceFeatures");
    const browLeft = container.querySelector("#hrBrowLeft");
    const browRight = container.querySelector("#hrBrowRight");
    const eyeLeft = container.querySelector("#hrEyeLeft");
    const eyeRight = container.querySelector("#hrEyeRight");
    const mouthEl = container.querySelector("#hrMouth");
    const questionEl = container.querySelector("#hrQuestion");
    const levelLabel = container.querySelector("#hrLevelLabel");
    const bodyEl = container.querySelector("#hrBody");
    const radioGroup = container.querySelector("#hrRadioGroup");
    const rateBtns = Array.from(container.querySelectorAll(".hr-rate-btn"));
    const detailsEl = container.querySelector("#hrDetails");
    const reasonsPrompt = container.querySelector("#hrReasonsPrompt");
    const chipsEl = container.querySelector("#hrChips");
    const noteInput = container.querySelector("#hrNoteInput");
    const submitBtn = container.querySelector("#hrSubmitBtn");
    const resetBtn = container.querySelector("#hrResetBtn");

    function renderChips() {
      const low = state.rating !== null && state.rating < MIDDLE;
      const choices = low ? LOW_REASONS : HIGH_REASONS;
      reasonsPrompt.textContent = low ? "What went wrong?" : "What helped most?";

      chipsEl.innerHTML = choices
        .map((reason) => {
          const active = state.reasons.includes(reason);
          const checkSvg = active
            ? `<svg class="hr-chip-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`
            : "";
          return `<button type="button" class="hr-chip ${active ? "is-on" : ""}" aria-pressed="${active}" data-reason="${reason}">${checkSvg}<span>${reason}</span></button>`;
        })
        .join("");

      chipsEl.querySelectorAll(".hr-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          const r = chip.dataset.reason;
          if (state.reasons.includes(r)) {
            state.reasons = state.reasons.filter((item) => item !== r);
          } else {
            state.reasons = [...state.reasons, r];
          }
          renderChips();
        });
      });
    }

    function renderFaceAndStatus() {
      const shown = state.preview !== null ? state.preview : (state.rating !== null ? state.rating : MIDDLE);
      const level = state.sent
        ? { ...LEVELS[4], color: LEVELS[shown].color }
        : LEVELS[shown];
      const look = shown - MIDDLE;

      faceBg.style.fill = level.color;
      faceSvg.style.transform = reduceMotion ? "" : `rotate(${look * 3}deg)`;
      faceFeatures.style.transform = reduceMotion ? "" : `translateX(${look * 2.5}px)`;

      browLeft.setAttribute("d", browPath(-1, level.brow));
      browRight.setAttribute("d", browPath(1, level.brow));
      browLeft.style.opacity = level.brow ? "1" : "0";
      browRight.style.opacity = level.brow ? "1" : "0";

      eyeLeft.setAttribute("ry", String(level.eye));
      eyeRight.setAttribute("ry", String(level.eye));
      mouthEl.setAttribute("d", mouthPath(level.mouth));

      questionEl.textContent = state.sent ? "Thanks, that helps" : question;
      levelLabel.textContent = state.sent ? "We read every note." : level.label;

      bodyEl.classList.toggle("hidden", state.sent);
      resetBtn.classList.toggle("hidden", !state.sent);

      const focusable = state.rating !== null ? state.rating : MIDDLE;
      rateBtns.forEach((btn, i) => {
        const selected = state.rating === i;
        btn.classList.toggle("is-selected", selected);
        btn.setAttribute("aria-checked", String(selected));
        btn.setAttribute("tabindex", String(i === focusable ? 0 : -1));
        const bg = btn.querySelector(".hr-rate-bg");
        if (bg) bg.style.backgroundColor = selected ? LEVELS[i].color : "transparent";
      });

      const showDetails = !state.sent && state.rating !== null;
      detailsEl.classList.toggle("hidden", !showDetails);
      if (showDetails) {
        renderChips();
      }
    }

    function pick(index) {
      if (state.rating !== null && (index < MIDDLE) !== (state.rating < MIDDLE)) {
        state.reasons = [];
      }
      state.rating = index;
      renderFaceAndStatus();
    }

    rateBtns.forEach((btn, i) => {
      btn.addEventListener("click", () => pick(i));
      btn.addEventListener("focus", () => {
        state.preview = i;
        renderFaceAndStatus();
      });
      btn.addEventListener("blur", () => {
        state.preview = null;
        renderFaceAndStatus();
      });
      btn.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") {
          state.preview = i;
          renderFaceAndStatus();
        }
      });
      btn.addEventListener("keydown", (e) => {
        const stepMap = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
        const step = stepMap[e.key];
        if (step) {
          e.preventDefault();
          const next = (i + step + LEVELS.length) % LEVELS.length;
          rateBtns[next].focus();
          pick(next);
        }
      });
    });

    radioGroup.addEventListener("pointerleave", () => {
      state.preview = null;
      renderFaceAndStatus();
    });

    noteInput.addEventListener("input", () => {
      state.note = noteInput.value;
    });

    submitBtn.addEventListener("click", () => {
      if (state.rating === null) return;
      state.preview = null;
      state.sent = true;
      if (!reduceMotion) {
        faceWrap.classList.remove("is-bouncing");
        void faceWrap.offsetWidth;
        faceWrap.classList.add("is-bouncing");
      }
      renderFaceAndStatus();
      if (typeof options.onSubmit === "function") {
        options.onSubmit({
          rating: state.rating + 1,
          label: LEVELS[state.rating].label,
          reasons: [...state.reasons],
          note: state.note.trim()
        });
      }
    });

    resetBtn.addEventListener("click", () => {
      if (typeof options.onReset === "function") options.onReset();
      state = { rating: null, preview: null, reasons: [], note: "", sent: false };
      noteInput.value = "";
      faceWrap.classList.remove("is-bouncing");
      renderFaceAndStatus();
    });

    renderFaceAndStatus();

    return {
      reset() {
        state = { rating: null, preview: null, reasons: [], note: "", sent: false };
        noteInput.value = "";
        faceWrap.classList.remove("is-bouncing");
        renderFaceAndStatus();
      }
    };
  }

  window.StockPulseHelpfulRating = { create: createHelpfulRating };
})();
