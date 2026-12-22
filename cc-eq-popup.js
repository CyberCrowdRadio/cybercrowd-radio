/* Open only the bands represented by the selected station shortcut. */
"use strict";
window.CCEQPopup = (function () {
  var labels = ["Bass", "250", "Voice", "4000", "Top"];
  var index = -1;
  var root, dialog, heading, bands, closeButton;

  function frequencyLabel(hz) {
    return hz >= 1000 ? hz / 1000 + " kHz" : hz + " Hz";
  }

  function makeBand(hz, bandIndex, gain) {
    var label = frequencyLabel(hz);
    var row = document.createElement("div");
    row.className = "cc-eq-popup-band";
    row.innerHTML =
      '<label class="cc-eq-popup-gain"><span></span><output></output>' +
      '<input type="range" min="-12" max="12" step="1"></label>' +
      '<select><option value="narrow">Narrow</option>' +
      '<option value="standard">Standard</option><option value="wide">Wide</option></select>';
    row.querySelector("span").textContent = label;
    var output = row.querySelector("output");
    var slider = row.querySelector("input");
    var width = row.querySelector("select");
    slider.setAttribute("aria-label", label + " gain");
    width.setAttribute("aria-label", label + " filter width");

    function showGain(value) {
      var db = (value > 0 ? "+" : "") + value + " dB";
      slider.value = value;
      output.value = db;
      slider.setAttribute("aria-valuetext", db);
    }

    showGain(gain);
    width.value = window.CCEQEngine.getWidth(bandIndex);
    slider.addEventListener("input", function () {
      if (window.CCEQGate.getAccess() !== "locked") {
        window.CCEQFaders.setValue(bandIndex, Number(slider.value));
      }
      showGain(window.CCEQFaders.values()[bandIndex]);
    });
    width.addEventListener("change", function () {
      if (window.CCEQGate.getAccess() !== "locked") {
        window.CCEQEngine.setWidth(bandIndex, width.value);
      }
      width.value = window.CCEQEngine.getWidth(bandIndex);
    });
    return row;
  }

  function openBand(group) {
    if (!dialog || !Number.isInteger(group) || group < 0 || group >= labels.length) return;
    index = group;
    var region = window.CCEQEngine.region(group);
    var gains = window.CCEQFaders.values();
    heading.textContent = labels[group];
    bands.replaceChildren(...region.frequencies.map(function (hz, offset) {
      var bandIndex = region.start + offset;
      return makeBand(hz, bandIndex, gains[bandIndex]);
    }));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    closeButton.focus({ preventScroll: true });
  }

  function closePopup() {
    if (dialog && dialog.open) dialog.close();
  }

  function mount() {
    var seat = document.querySelector(".cc-eq-seat");
    if (!seat) return false;
    if (root && seat.contains(root)) return true;
    if (!document.querySelector("style[data-cc-eq-popup]")) {
      var style = document.createElement("style");
      style.setAttribute("data-cc-eq-popup", "1");
      style.textContent = `
        .cc-eq-popup-row { display:flex; flex-wrap:wrap; gap:8px; }
        .cc-eq-popup-panel { box-sizing:border-box; width:min(440px,calc(100% - 20px)); max-width:none;
          max-height:calc(100dvh - 20px); padding:0 12px 12px; margin:auto;
          background:#101711; color:#f2eee3; border:1px solid #c9a227; overflow:auto; }
        .cc-eq-popup-panel::backdrop { background:#000a; }
        .cc-eq-popup-head { display:flex; justify-content:space-between; align-items:center;
          position:sticky; top:0; padding:6px 0; background:#101711; z-index:1; }
        .cc-eq-popup-head h2 { margin:0; font-size:1.25rem; color:#f0d680; }
        .cc-eq-popup-close, .cc-eq-popup-band select { min-height:44px; font:inherit; font-size:16px;
          background:#151711; color:#f2eee3; border:1px solid #988353; border-radius:4px; }
        .cc-eq-popup-close { padding:0 12px; }
        .cc-eq-popup-band { display:grid; grid-template-columns:minmax(0,1fr) minmax(96px,auto);
          align-items:center; gap:8px; border-top:1px solid #fff2; padding:4px 0; }
        .cc-eq-popup-gain { display:grid; grid-template-columns:1fr auto; gap:0 4px; min-width:0; }
        .cc-eq-popup-gain input { grid-column:1 / -1; width:100%; min-width:0; height:44px;
          margin:0; accent-color:#e0b83f; }
        .cc-eq-popup-band select { padding:0 4px; max-width:100%; min-width:0; }
        @media (max-width:700px), (hover:none) and (pointer:coarse) {
          .cc-eq-popup-panel { position:fixed; inset:auto 0 0; margin:0 auto; width:min(520px,100%);
            max-height:calc(100dvh - 12px); padding-bottom:max(12px,env(safe-area-inset-bottom));
            border-radius:12px 12px 0 0; }
          .cc-eq-popup-close { min-height:48px; }
          .cc-eq-popup-gain input { height:48px; }
        }
      `;
      document.head.appendChild(style);
    }

    root = document.createElement("div");
    root.className = "cc-eq-popup-root";
    var row = document.createElement("div");
    row.className = "cc-eq-popup-row";
    labels.forEach(function (name, group) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "cc-eq-popup-btn";
      button.textContent = name;
      button.addEventListener("click", function () { openBand(group); });
      row.appendChild(button);
    });
    dialog = document.createElement("dialog");
    dialog.className = "cc-eq-popup-panel";
    dialog.setAttribute("aria-labelledby", "ccEqPopupLabel");
    dialog.innerHTML = '<div class="cc-eq-popup-head"><h2 id="ccEqPopupLabel"></h2>' +
      '<button type="button" class="cc-eq-popup-close" id="ccEqPopupClose">Close</button></div>' +
      '<div class="cc-eq-popup-bands"></div>';
    heading = dialog.querySelector("h2");
    closeButton = dialog.querySelector("button");
    bands = dialog.querySelector(".cc-eq-popup-bands");
    closeButton.addEventListener("click", closePopup);
    root.append(row, dialog);
    seat.prepend(root);
    return true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();

  return {
    mount: mount,
    open: openBand,
    close: closePopup,
    left: function () { openBand(index - 1); },
    right: function () { openBand(index + 1); },
    status: function () {
      return { open: Boolean(dialog && dialog.open), index: index, label: labels[index] || null };
    }
  };
})();
