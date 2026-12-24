/* Keep the station shortcut API while sharing the full mixer's actual controls. */
"use strict";
window.CCEQPopup = (function () {
  var labels = ["Bass", "250", "Voice", "4000", "Top"];
  function mixer() { return document.getElementById("ccEqAllAdjustments"); }
  function open(group) {
    var dialog = mixer();
    if (!dialog || !Number.isInteger(group) || !labels[group]) return;
    dialog.dispatchEvent(new CustomEvent("cc-eq-region", { detail: group }));
  }
  function status() {
    var dialog = mixer();
    var index = dialog && dialog.dataset.group ? Number(dialog.dataset.group) : -1;
    return { open: !!(dialog && dialog.open), index: index, label: labels[index] || null };
  }
  return {
    mount: function () { return !!mixer(); },
    open: open,
    close: function () { var dialog = mixer(); if (dialog && dialog.open) dialog.close(); },
    left: function () { open(status().index - 1); },
    right: function () { open(status().index + 1); },
    status: status
  };
})();
