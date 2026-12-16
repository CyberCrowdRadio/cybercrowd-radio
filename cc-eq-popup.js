/* The five station shortcuts open their frequency regions. Each region
   exposes its individual bands, with gain and filter width for each band. */
"use strict";
window.CCEQPopup = (function () {
  var LABELS = ["Bass", "250", "Voice", "4000", "Top"];
  var index = -1;
  var open = false;
  var root = null;
  var buttons = [];
  var popup = null;
  var labelEl = null;
  var valueEl = null;
  var sliderEl = null;
  var frequencyEl = null;
  var widthEl = null;
  var leftBtn = null;
  var rightBtn = null;
  var touchX = null;

  function getValue(i) {
    try {
      if (window.CCEQFaders && window.CCEQFaders.values) {
        var v = window.CCEQFaders.values();
        if (v && v.length > i) return v[i];
      }
    } catch (e) {}
    return 0;
  }

  function setValue(i, val) {
    try {
      if (window.CCEQFaders && window.CCEQFaders.setValue) {
        window.CCEQFaders.setValue(i, val);
        return;
      }
    } catch (e) {}
    try {
      if (window.CCEQEngine && window.CCEQEngine.setBand) window.CCEQEngine.setBand(i, val);
    } catch (e) {}
  }

  function fmt(val) {
    if (val > 0) return "+" + val;
    return "" + val;
  }

  function render() {
    var i, val;
    if (!popup) return;
    for (i = 0; i < buttons.length; i++) {
      buttons[i].className = "cc-eq-popup-btn" + (i === index && open ? " cc-eq-popup-btn-on" : "");
    }
    if (!open || index < 0) {
      if (popup.open) popup.close();
      popup.style.display = "none";
      return;
    }
    popup.style.display = "block";
    if (!popup.open) popup.showModal();
    var region = window.CCEQEngine.region(index);
    if (frequencyEl.dataset.region !== String(index)) {
      frequencyEl.replaceChildren();
      region.frequencies.forEach(function (hz, offset) {
        var option = document.createElement('option');
        option.value = region.start + offset;
        option.textContent = hz >= 1000 ? hz / 1000 + ' kHz' : hz + ' Hz';
        frequencyEl.appendChild(option);
      });
      frequencyEl.value = region.center;
      frequencyEl.dataset.region = index;
    }
    var band = Number(frequencyEl.value);
    val = getValue(band);
    widthEl.value = window.CCEQEngine.getWidth(band);
    labelEl.textContent = LABELS[index];
    valueEl.textContent = fmt(val);
    sliderEl.value = val;
    sliderEl.setAttribute("aria-label", frequencyEl.selectedOptions[0].textContent + " gain");
    sliderEl.setAttribute("aria-valuetext", fmt(val) + " dB");
    leftBtn.disabled = index <= 0;
    rightBtn.disabled = index >= LABELS.length - 1;
  }

  function openBand(i) {
    if (i < 0 || i >= LABELS.length) return;
    index = i;
    open = true;
    render();
  }

  function closePopup() {
    open = false;
    render();
  }

  function moveLeft() {
    if (index <= 0) return;
    index = index - 1;
    render();
  }

  function moveRight() {
    if (index >= LABELS.length - 1) return;
    index = index + 1;
    render();
  }

  function onTouchStart(e) {
    if (!e.touches || !e.touches.length) return;
    touchX = null;
    if (e.target.closest('input,button,select,label')) return;
    touchX = e.touches[0].clientX;
  }

  function onTouchEnd(e) {
    var dx, endX;
    if (touchX === null) return;
    if (!e.changedTouches || !e.changedTouches.length) { touchX = null; return; }
    endX = e.changedTouches[0].clientX;
    dx = endX - touchX;
    touchX = null;
    if (dx > 50) moveRight();
    else if (dx < -50) moveLeft();
  }

  function mount() {
    var seat, styleEl, row, i, btn;
    seat = document.querySelector(".cc-eq-seat");
    if (!seat) return false;
    if (root) return true;
    styleEl = document.createElement("style");
    styleEl.setAttribute("data-cc-eq-popup", "1");
    styleEl.textContent =
      ".cc-eq-popup-root{display:flex;flex-direction:column;gap:10px;align-items:center;width:100%}" +
      ".cc-eq-popup-row{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}" +
      ".cc-eq-popup-btn{font:inherit;color:#aebbb2;background:#ffffff04;border:1px solid #ffffff16;padding:11px 15px;cursor:pointer}" +
      ".cc-eq-popup-btn-on{color:#a6ff35;border-color:#a6ff3540;background:#a6ff3509}" +
      ".cc-eq-popup-panel{display:none;background:linear-gradient(135deg,#151d17b0,#0a100dc9 55%,#0c120fe6);border:1px solid #ffffff12;padding:19px 21px;color:#e4ece6;font-family:'IBM Plex Mono',monospace;width:100%;max-width:min(420px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;margin:auto;touch-action:pan-y;box-shadow:0 16px 60px #000b}" +
      ".cc-eq-popup-panel::backdrop{background:#0008}" +
      ".cc-eq-popup-head{display:flex;justify-content:space-between;align-items:center}" +
      ".cc-eq-popup-label{font:600 28px 'Barlow Condensed',sans-serif;letter-spacing:2px;color:#a6ff35}" +
      ".cc-eq-popup-value{font:600 28px 'Barlow Condensed',sans-serif}" +
      ".cc-eq-popup-close{font:inherit;color:#aebbb2;background:#ffffff04;border:1px solid #ffffff16;padding:11px 15px;cursor:pointer}" +
      ".cc-eq-popup-body{display:flex;gap:16px;align-items:center;justify-content:center;margin-top:12px}" +
      ".cc-eq-popup-arrow{font:inherit;font-size:28px;color:#e4ece6;background:#ffffff04;border:1px solid #ffffff16;padding:11px 18px;cursor:pointer}" +
      ".cc-eq-popup-arrow:disabled{opacity:.3;cursor:default}" +
      ".cc-eq-popup-options{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}" +
      ".cc-eq-popup-options label{display:grid;gap:6px;color:#f2eee3}" +
      ".cc-eq-popup-options select{width:100%;min-height:44px;background:#111;color:#f2eee3;border:1px solid #c9a227;border-radius:4px;padding:5px;font:inherit}" +
      ".cc-eq-popup-slider{writing-mode:vertical-lr;direction:rtl;height:180px;width:44px;accent-color:#a6ff35}";
    document.head.appendChild(styleEl);
    root = document.createElement("div");
    root.className = "cc-eq-popup-root";
    row = document.createElement("div");
    row.className = "cc-eq-popup-row";
    for (i = 0; i < LABELS.length; i++) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cc-eq-popup-btn";
      btn.textContent = LABELS[i];
      (function (n, b) {
        b.addEventListener("click", function () {
          if (open && index === n) closePopup();
          else openBand(n);
        });
      })(i, btn);
      buttons.push(btn);
      row.appendChild(btn);
    }
    popup = document.createElement("dialog");
    popup.className = "cc-eq-popup-panel";
    popup.setAttribute("aria-labelledby", "ccEqPopupLabel");
    popup.addEventListener("cancel", function (ev) { ev.preventDefault(); closePopup(); });
    popup.innerHTML =
      '<div class="cc-eq-popup-head"><span class="cc-eq-popup-label" id="ccEqPopupLabel">Voice</span><span class="cc-eq-popup-value" id="ccEqPopupValue">0</span><button type="button" class="cc-eq-popup-close" id="ccEqPopupClose">X</button></div>' +
      '<div class="cc-eq-popup-options"><label>Frequency<select id="ccEqPopupFrequency"></select></label><label>Width<select id="ccEqPopupWidth"><option value="narrow">Narrow</option><option value="standard">Standard</option><option value="wide">Wide</option></select></label></div>' +
      '<div class="cc-eq-popup-body"><button type="button" class="cc-eq-popup-arrow" id="ccEqPopupLeft">&lt;</button><input type="range" min="-12" max="12" step="1" value="0" class="cc-eq-popup-slider" id="ccEqPopupSlider" orient="vertical"><button type="button" class="cc-eq-popup-arrow" id="ccEqPopupRight">&gt;</button></div>';
    labelEl = popup.querySelector("#ccEqPopupLabel");
    valueEl = popup.querySelector("#ccEqPopupValue");
    sliderEl = popup.querySelector("#ccEqPopupSlider");
    frequencyEl = popup.querySelector("#ccEqPopupFrequency");
    widthEl = popup.querySelector("#ccEqPopupWidth");
    frequencyEl.addEventListener("change", render);
    widthEl.addEventListener("change", function () {
      if (window.CCEQGate.getAccess() !== "locked") {
        window.CCEQEngine.setWidth(Number(frequencyEl.value), widthEl.value);
      }
      render();
    });
    leftBtn = popup.querySelector("#ccEqPopupLeft");
    rightBtn = popup.querySelector("#ccEqPopupRight");
    popup.querySelector("#ccEqPopupClose").addEventListener("click", closePopup);
    leftBtn.addEventListener("click", moveLeft);
    rightBtn.addEventListener("click", moveRight);
    sliderEl.addEventListener("input", function () {
      var v = parseInt(sliderEl.value, 10) || 0;
      if (index >= 0) {
        setValue(Number(frequencyEl.value), v);
        valueEl.textContent = fmt(v);
        sliderEl.setAttribute("aria-valuetext", fmt(v) + " dB");
      }
    });
    popup.addEventListener("touchstart", onTouchStart, { passive: true });
    popup.addEventListener("touchend", onTouchEnd);
    root.appendChild(row);
    root.appendChild(popup);
    seat.insertBefore(root, seat.firstChild);
    render();
    return true;
  }

  function autoMount() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mount);
    } else {
      mount();
    }
  }

  autoMount();

  return {
    mount: mount,
    open: openBand,
    close: closePopup,
    left: moveLeft,
    right: moveRight,
    status: function () {
      return { open: open, index: index, label: index >= 0 ? LABELS[index] : null };
    }
  };
})();

