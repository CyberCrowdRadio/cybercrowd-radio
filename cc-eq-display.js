/* CYBERCROWD RADIO — golden equalizer in the tuner.
   OPEN EQ opens all 27 faders in a separate dialog; RESET keeps its own job.
   The full dialog scrolls between faders with its arrows and moves by its title bar.
   One job, one spot: the little area that says CYBERCROWD RADIO.
   That little spot used to be a red needle going left and right.
   Now it is a golden thing doing its thing, with parameters
   slightly underneath that, inside that same little area.
   Not a square panel taking the whole screen. Not a full screen
   meter. Compact, dial window size, wide and short, rounded,
   black and gold only, fitting the tuner area it lives in.
   Golden thing: fifteen gold bars on black, grouped into five
   trifectas, three bars per button, in order left to right:
   Bass, 250, Voice, 4000, Top. Three Bass, three 250s, three
   Voice, three 4000s, three Tops. When you move a button, its
   trifecta moves together, so you can see the trifecta move.
   Parameters slightly underneath: Bass, 250, Voice, 4000, Top
   are buttons, slightly underneath the golden bars, inside the
   same little area, black and gold, tap one and the glass door
   fader pops up. Label is button, same spot, one Bass, one 250,
   one Voice, one 4000, one Top, no second row below, popup
   buttons row below is hidden, not deleted, popup panel still
   pops up when a parameter button is tapped.
   Song label outside: song label is NOT inside this panel.
   Song label comes in outside the buttons of the EQ, and
   everything underneath that is landed. This file creates a
   separate song label zone outside the panel, underneath the
   parameters, landed, gold text on black, clean title only,
   from the page nowPlaying element, no bracket junk. The
   sentence format, This song blah is titled blah, is NOT
   guessed here, real example not given yet, clean title only
   for now, one line change later, not a rebuild.
   Glass door: button opens the door, fader comes up, close
   the door or swipe left or right according to the starting
   button. Bass far left, no left swipe, only right to 250 and
   so on, continuous, straight line, no circle. This file does
   not change swipe, popup, faders, engine, rail, gate, trial.
   Layout, in order: panel first, song label outside second,
   popup panel third, faders row hidden fourth, reset fifth,
   countdown sixth. Faders row hidden, not deleted, popup sets
   same values, reset still works, row returns if this file
   is removed. No square panel, no red needle, no scale.
   Live only: song data is live analyser data, never synthetic,
   never simulated, flat when no live audio. Fader gain is read
   live from the faders, every frame, applied to bars in that
   band, so moving Bass moves Bass trifecta, moving Top moves
   Top trifecta. Analyser: FFT 4096, smoothing 0.52, minus 90
   to 0, peak hold 250 ms, carried, reformatted to trifecta.
   Authority: display only. Owns panel, canvas, song label
   outside zone, analyser, draw loop, seat order. Does not own
   faders, engine, rail, gate, trial, popup, or sound. Does not
   change sound, does not touch faders, engine, or rail files.
   This file alone does nothing visible until station.html
   loads it after mount, same wiring rule as before.
   This version supersedes the label button version pending
   before it, do not place that version, place this version.
*/
"use strict";
window.CCEQDisplay = (function () {
  var panel = null;
  var songZone = null;
  var canvas = null;
  var ctx2d = null;
  var peakEl = null;
  var songEl = null;
  var analyser = null;
  var analyserSource = null;
  var data = null;
  var timeData = null;
  var levels = [];
  var peaks = [];
  var holds = [];
  var running = false;
  var connectTimer = null;
  var lastTime = 0;
  var BANDS = [
    { label: "Bass", freqs: [40, 60, 90], fader: 0 },
    { label: "250", freqs: [180, 250, 350], fader: 1 },
    { label: "Voice", freqs: [700, 1000, 1400], fader: 2 },
    { label: "4000", freqs: [2800, 4000, 5600], fader: 3 },
    { label: "Top", freqs: [7000, 10000, 14000], fader: 4 }
  ].map(function (band) {
    var region = window.CCEQEngine.region(band.fader);
    band.fader = region.center;
    band.bandIndexes = band.freqs.map(function (hz) {
      var best = region.frequencies.reduce(function (closest, next, n) {
        return Math.abs(Math.log(next / hz)) < Math.abs(Math.log(region.frequencies[closest] / hz)) ? n : closest;
      }, 0);
      return region.start + best;
    });
    return band;
  });
  var TOTAL = 15;
  var GOLD = "#c9a227";
  var GOLD_BRIGHT = "#ffd700";
  var GOLD_DARK = "#8a6d1b";

  function findAudio() {
    if (window.CCPlayerAudio) return window.CCPlayerAudio;
    return document.querySelector("audio[data-cc-player]") || document.querySelector("audio");
  }

  function tryConnect() {
    var audio = findAudio();
    var source = audio && audio._ccEqSource;
    if (analyser && source === analyserSource) return true;
    if (analyser && analyserSource) {
      try { analyserSource.disconnect(analyser); } catch (_) {}
    }
    analyser = null;
    analyserSource = null;
    if (!source) return false;
    try {
      analyser = source.context.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.52;
      analyser.minDecibels = -90;
      analyser.maxDecibels = 0;
      source.connect(analyser);
      analyserSource = source;
      data = new Float32Array(analyser.frequencyBinCount);
      timeData = new Float32Array(analyser.fftSize);
      levels = new Array(TOTAL).fill(0);
      peaks = new Array(TOTAL).fill(0);
      holds = new Array(TOTAL).fill(0);
      return true;
    } catch (e) {
      analyser = null;
      return false;
    }
  }

  function faderValues() {
    try {
      if (window.CCEQFaders && window.CCEQFaders.values) return window.CCEQFaders.values();
    } catch (e) {}
    return null;
  }

  function faderGain(bandIndex) {
    var vals = faderValues();
    if (!vals || vals.length <= bandIndex) return 1;
    return Math.pow(10, vals[bandIndex] / 20);
  }

  function faderValue(bandIndex) {
    var vals = faderValues();
    if (!vals || vals.length <= bandIndex) return 0;
    return vals[bandIndex];
  }

  function db(value) {
    return 20 * Math.log10(Math.max(value, 0.000001));
  }

  function cleanTitle(text) {
    if (!text) return "Standby";
    return String(text).replace(/\[[^\]]*\]/g, "").replace(/\([^)]*\)/g, "").trim();
  }

  function updateSongName() {
    var el, text;
    if (!songEl) return;
    el = document.getElementById("nowPlaying");
    text = el ? cleanTitle(el.textContent) : "Standby";
    if (!text) text = "Standby";
    songEl.textContent = text;
  }

  var updateBandMeters = null;
  function draw(now) {
    var dt, i, j, idx, width, height, left, top, bottom, usable, nyquist, hz, bin, levelDb, target, gain, speed, x, barWidth, groupGap, barGap, barHeight, y, faderLineY, faderVal, signalPeak, sum, v;
    requestAnimationFrame(draw);
    if (updateBandMeters) updateBandMeters(now);
    if (!canvas || !ctx2d) return;
    if (!lastTime) lastTime = now;
    dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    width = canvas.width;
    height = canvas.height;
    left = 20; top = 6; bottom = height - 6; usable = bottom - top;
    ctx2d.clearRect(0, 0, width, height);
    ctx2d.strokeStyle = GOLD_DARK;
    ctx2d.lineWidth = 1;
    ctx2d.beginPath(); ctx2d.moveTo(left, bottom); ctx2d.lineTo(width - 6, bottom); ctx2d.stroke();
    if (!tryConnect()) {
      if (peakEl) peakEl.textContent = "--";
      return;
    }
    try {
      analyser.getFloatFrequencyData(data);
      analyser.getFloatTimeDomainData(timeData);
    } catch (e) { return; }
    signalPeak = 0; sum = 0;
    for (i = 0; i < timeData.length; i++) {
      v = Math.abs(timeData[i]);
      if (v > signalPeak) signalPeak = v;
      sum += timeData[i] * timeData[i];
    }
    if (peakEl) peakEl.textContent = signalPeak > 0.00001 ? db(signalPeak).toFixed(1) : "-INF";
    nyquist = analyser.context ? analyser.context.sampleRate / 2 : 22050;
    barGap = 4;
    groupGap = 18;
    barWidth = (width - left - 6 - barGap * 10 - groupGap * 4) / TOTAL;
    idx = 0;
    for (i = 0; i < BANDS.length; i++) {
      faderVal = faderValue(BANDS[i].fader);
      faderLineY = bottom - ((faderVal + 12) / 24) * usable;
      for (j = 0; j < 3; j++) {
        hz = BANDS[i].freqs[j];
        bin = Math.max(1, Math.min(data.length - 1, Math.floor(hz / nyquist * data.length)));
        levelDb = data[bin];
        gain = faderGain(BANDS[i].bandIndexes[j]);
        target = Math.max(0, Math.min(1, (levelDb + 90) / 90)) * gain;
        if (target > 1) target = 1;
        speed = target > levels[idx] ? 30 : 10;
        levels[idx] += (target - levels[idx]) * (1 - Math.exp(-speed * dt));
        if (levels[idx] >= peaks[idx]) { peaks[idx] = levels[idx]; holds[idx] = now + 250; }
        else if (now > holds[idx]) peaks[idx] = Math.max(levels[idx], peaks[idx] - dt * 0.3);
        x = left + idx * (barWidth + barGap) + i * groupGap;
        barHeight = levels[idx] * usable;
        y = bottom - barHeight;
        ctx2d.fillStyle = GOLD;
        ctx2d.fillRect(x, y, barWidth, barHeight);
        ctx2d.fillStyle = GOLD_BRIGHT;
        ctx2d.fillRect(x, y, barWidth, 2);
        ctx2d.fillStyle = GOLD_BRIGHT;
        ctx2d.fillRect(x, bottom - peaks[idx] * usable - 3, barWidth, 2);
        idx = idx + 1;
      }
      ctx2d.strokeStyle = GOLD_BRIGHT;
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(left + i * (3 * (barWidth + barGap) + groupGap), faderLineY);
      ctx2d.lineTo(left + i * (3 * (barWidth + barGap) + groupGap) + 3 * barWidth + 2 * barGap, faderLineY);
      ctx2d.stroke();
    }
  }

  function mount() {
    var seat, styleEl;
    seat = document.querySelector(".cc-eq-seat-faders");
    if (!seat) return false;
    if (panel) return true;
    styleEl = document.createElement("style");
    styleEl.setAttribute("data-cc-eq-display", "1");
    styleEl.textContent =
      ".cc-eq-seat{display:flex;flex-direction:column;gap:8px}" +
      ".cc-eq-display-panel{order:1;position:relative;z-index:2;background:#000000;border:1px solid #c9a227;border-radius:16px;box-shadow:inset 0 1px #c9a22733,0 8px 20px #00000020;overflow:hidden;color:#c9a227;font-family:monospace;font-size:11px;width:100%}" +
      ".cc-eq-display-head{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #c9a22733}" +
      ".cc-eq-display-title{font-size:10px;letter-spacing:1.5px;color:#ffd700}" +
      ".cc-eq-display-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#ffd700;margin-right:8px}" +
      ".cc-eq-display-small{font-size:9px;color:#8a6d1b}" +
      ".cc-eq-display-chart{height:80px;margin:6px 12px 0 8px;position:relative}" +
      ".cc-eq-display-chart canvas{display:block;width:100%;height:100%}" +
      ".cc-eq-display-labels{display:flex;justify-content:space-between;margin:6px 12px 8px;color:#c9a227;font-size:11px}" +
      ".cc-eq-display-btn{flex:1;text-align:center;color:#ffd700;background:#000000;border:1px solid #c9a227;border-radius:8px;padding:6px 4px;cursor:pointer;font:inherit;font-size:12px}" +
      ".cc-eq-display-btn:active{background:#c9a227;color:#000000}" +
      ".cc-eq-song-outside{order:2;margin:0;padding:8px 12px;border:1px solid #c9a227;border-radius:8px;background:#000000;color:#ffd700;font-size:14px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".cc-eq-popup-root{order:3}" +
      ".cc-eq-popup-row{display:none !important}" +
      ".cc-eq-seat-faders{order:4;display:none !important}" +
      ".cc-eq-all-dialog{box-sizing:border-box;width:min(920px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:calc(100dvh - 24px);min-width:0;overflow:auto;margin:auto;padding:16px;background:#181a1c;color:#f2eee3;border:2px solid #c9a227;border-radius:10px;box-shadow:0 16px 60px #000b}" +
      ".cc-eq-all-dialog::backdrop{background:#0008}" +
      ".cc-eq-all-dialog-head{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:12px;font:600 20px monospace;cursor:move;touch-action:none}" +
      ".cc-eq-all-dialog-close{min-width:48px;min-height:48px;border:1px solid #c9a227;border-radius:6px;background:#080a0b;color:#f2eee3;font:inherit;cursor:pointer}" +
      ".cc-eq-all-dialog .cc-eq-seat-faders{display:flex !important;width:100%;min-width:0;max-width:100%;overflow-x:auto;justify-content:flex-start;overscroll-behavior-x:contain}" +
      ".cc-eq-all-dialog .cc-eq-faders{flex-shrink:0;margin:0;gap:2px}" +
      ".cc-eq-all-dialog .cc-eq-fader[hidden]{display:none!important}" +
      ".cc-eq-all-dialog .cc-eq-fader{flex:none;text-align:center;touch-action:pan-x pan-y}" +
      ".cc-eq-all-dialog select{font:16px sans-serif;background:#080a0b;color:#f2eee3;border:1px solid #988353;border-radius:5px;width:108px;min-height:44px}" +
      ".cc-eq-all-dialog-head{position:sticky;top:-1px;background:#181a1c;z-index:2}" +
      "@media(max-width:520px){.cc-eq-all-dialog{padding:8px}.cc-eq-all-dialog-nav{gap:4px;font-size:12px}.cc-eq-all-dialog-head{font-size:17px}}" +
      ".cc-eq-all-dialog-nav{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;font:14px monospace}" +
      ".cc-eq-all-dialog-nav[hidden]{display:none}" +
      ".cc-eq-all-dialog-nav button{min-width:48px;min-height:44px;border:1px solid #c9a227;border-radius:6px;background:#080a0b;color:#f2eee3;font:24px monospace;cursor:pointer}" +
      ".cc-eq-all-dialog-nav button:disabled{opacity:.3;cursor:default}" +
      ".cc-eq-seat-reset{order:5;gap:12px;flex-wrap:wrap;align-items:center}" +
      ".cc-eq-open-button{background:#000;color:#ffd700;border:2px solid #c9a227;border-radius:8px;padding:16px 24px;min-height:56px;font-size:18px;font-weight:700;letter-spacing:1px;cursor:pointer}" +
      "@media (max-width:700px), (hover:none) and (pointer:coarse){.cc-eq-display-labels{flex-wrap:wrap;gap:3px;margin-inline:6px}.cc-eq-display-btn{box-sizing:border-box;min-width:44px;min-height:48px;font-size:14px;touch-action:manipulation}}" +
      ".cc-eq-open-button:focus-visible{outline:3px solid #ffd700;outline-offset:3px}" +
      ".cc-eq-seat-countdown{order:6}";
    document.head.appendChild(styleEl);
    panel = document.createElement("section");
    panel.className = "cc-eq-display-panel";
    panel.innerHTML =
      '<div class="cc-eq-display-head"><div class="cc-eq-display-title"><span class="cc-eq-display-dot"></span>CYBERCROWD RADIO</div><span class="cc-eq-display-small">LIVE / <span id="ccEqPeakValue">--</span> dBFS</span></div>' +
      '<div class="cc-eq-display-chart"><canvas id="ccEqSpectrum" aria-label="Golden equalizer in the tuner, five trifectas"></canvas></div>' +
      '<div class="cc-eq-display-labels"><button type="button" class="cc-eq-display-btn" data-cc-band="0">Bass</button><button type="button" class="cc-eq-display-btn" data-cc-band="1">250</button><button type="button" class="cc-eq-display-btn" data-cc-band="2">Voice</button><button type="button" class="cc-eq-display-btn" data-cc-band="3">4000</button><button type="button" class="cc-eq-display-btn" data-cc-band="4">Top</button></div>';
    canvas = panel.querySelector("#ccEqSpectrum");
    peakEl = panel.querySelector("#ccEqPeakValue");
    ctx2d = canvas.getContext("2d");
    canvas.width = 600;
    canvas.height = 80;
    seat.parentNode.insertBefore(panel, seat);
    songZone = document.createElement("div");
    songZone.className = "cc-eq-song-outside";
    songZone.id = "ccEqSongOutside";
    songZone.textContent = "Standby";
    seat.parentNode.insertBefore(songZone, seat);
    songEl = songZone;
    panel.querySelectorAll(".cc-eq-display-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var i = parseInt(btn.getAttribute("data-cc-band"), 10) || 0;
        try {
          if (window.CCEQPopup && window.CCEQPopup.open) window.CCEQPopup.open(i);
        } catch (e) {}
      });
    });
    var eqSeat = seat.parentNode;
    var actions = eqSeat.querySelector(".cc-eq-seat-reset");
    if (actions) {
      var dialog = document.createElement("dialog");
      dialog.className = "cc-eq-all-dialog";
      dialog.id = "ccEqAllAdjustments";
      dialog.setAttribute("aria-labelledby", "ccEqAllTitle");
      var heading = document.createElement("div");
      heading.className = "cc-eq-all-dialog-head";
      heading.title = "Drag to move equalizer";
      var title = document.createElement("span");
      title.id = "ccEqAllTitle";
      title.textContent = "27-BAND EQ";
      var closeButton = document.createElement("button");
      closeButton.type = "button";
      closeButton.className = "cc-eq-all-dialog-close";
      closeButton.textContent = "X";
      closeButton.setAttribute("aria-label", "Close equalizer");
      heading.appendChild(title);
      heading.appendChild(closeButton);
      dialog.appendChild(heading);
      var navigation = document.createElement("div");
      navigation.className = "cc-eq-all-dialog-nav";
      navigation.hidden = true;
      navigation.innerHTML = '<button type="button" aria-label="Previous faders">&#9664;</button><span>Swipe or use arrows</span><button type="button" aria-label="Next faders">&#9654;</button>';
      var previousFaders = navigation.firstElementChild;
      var nextFaders = navigation.lastElementChild;
      function updateFaderNavigation() {
        var limit = seat.scrollWidth - seat.clientWidth;
        navigation.hidden = limit <= 1;
        previousFaders.disabled = seat.scrollLeft <= 1;
        nextFaders.disabled = seat.scrollLeft >= limit - 1;
      }
      function scrollFaders(direction) {
        seat.scrollBy({ left: direction * Math.max(120, seat.clientWidth * 0.5), behavior: "smooth" });
      }
      previousFaders.addEventListener("click", function () { scrollFaders(-1); });
      nextFaders.addEventListener("click", function () { scrollFaders(1); });
      seat.addEventListener("scroll", updateFaderNavigation, { passive: true });
      var drag = null;
      function placePopup(left, top) {
        var rect = dialog.getBoundingClientRect();
        var view = window.visualViewport;
        var x = view ? view.offsetLeft : 0;
        var y = view ? view.offsetTop : 0;
        var width = view ? view.width : window.innerWidth;
        var height = view ? view.height : window.innerHeight;
        dialog.style.position = "fixed";
        dialog.style.margin = "0";
        dialog.style.inset = "auto";
        dialog.style.left = Math.max(x + 8, Math.min(left, x + width - rect.width - 8)) + "px";
        dialog.style.top = Math.max(y + 8, Math.min(top, y + height - rect.height - 8)) + "px";
      }
      function keepPopupVisible() {
        if (dialog.open && dialog.style.left) {
          var rect = dialog.getBoundingClientRect();
          placePopup(rect.left, rect.top);
        }
        updateFaderNavigation();
      }
      heading.addEventListener("pointerdown", function (ev) {
        if (ev.button !== 0 || ev.target.closest("button")) return;
        var rect = dialog.getBoundingClientRect();
        drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, left: rect.left, top: rect.top };
        heading.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      });
      heading.addEventListener("pointermove", function (ev) {
        if (!drag || drag.id !== ev.pointerId) return;
        placePopup(drag.left + ev.clientX - drag.x, drag.top + ev.clientY - drag.y);
      });
      function finishDrag(ev) { if (drag && drag.id === ev.pointerId) drag = null; }
      heading.addEventListener("pointerup", finishDrag);
      heading.addEventListener("pointercancel", finishDrag);
      heading.addEventListener("lostpointercapture", finishDrag);
      window.addEventListener("resize", keepPopupVisible);
      if (window.visualViewport) window.visualViewport.addEventListener("resize", keepPopupVisible);
      dialog.appendChild(navigation);
      eqSeat.appendChild(dialog);
      dialog.appendChild(seat);
      var openButton = document.createElement("button");
      openButton.type = "button";
      openButton.className = "cc-eq-open-button";
      openButton.textContent = "OPEN EQ";
      openButton.setAttribute("aria-controls", dialog.id);
      openButton.setAttribute("aria-haspopup", "dialog");
      openButton.setAttribute("aria-expanded", "false");
      openButton.title = "Open all 27 equalizer bands";
      // Both views use the original mounted strips, including their gain listeners.
      var strips = Array.from(seat.querySelectorAll(".cc-eq-fader"));
      // One silent post-EQ analysis branch per displayed frequency. No speaker connection.
      var tap, tapSource, lastMeterFrame = 0;
      var samples = new Float32Array(2048);
      var meters = window.CCEQEngine.bands().map(function (hz, i) {
        var face = document.createElement("canvas");
        face.width = 208;
        face.height = 76;
        face.style.cssText = "width:104px;height:38px;background:#080a0b;border-radius:4px";
        face.setAttribute("role", "img");
        face.setAttribute("aria-label", hz + " Hz post-EQ peak meter");
        face.title = "White marker holds the peak. OVER means this band reached 0 dBFS.";
        strips[i].insertBefore(face, strips[i].querySelector("input"));
        return { hz: hz, pen: face.getContext("2d"), peak: 0, until: 0, over: 0 };
      });

      function stopMeters() {
        if (tap) tap.disconnect();
        meters.forEach(function (m) {
          if (m.filter) m.filter.disconnect();
          m.filter = m.reader = null;
          m.peak = m.until = m.over = 0;
          m.pen.clearRect(0, 0, 208, 76);
        });
      }
      function refreshMeters(now) {
        if (!dialog.open || document.hidden || now - lastMeterFrame < 33) return;
        lastMeterFrame = now;
        var audio = findAudio();
        var source = audio && audio._ccEqSource;
        if (tapSource !== source) {
          stopMeters();
          tapSource = source;
          tap = null;
        }
        if (!tap) tap = window.CCEQEngine.outputMeter();
        if (!tap) return;
        var context = tap.context;
        meters.forEach(function (m, i) {
          if (strips[i].hidden) return;
          if (!m.reader) {
            m.filter = context.createBiquadFilter();
            m.filter.type = "bandpass";
            m.filter.frequency.value = m.hz;
            m.filter.Q.value = 4.32;
            m.reader = context.createAnalyser();
            m.reader.fftSize = samples.length;
            tap.connect(m.filter);
            m.filter.connect(m.reader);
          }
          var amplitude = 0;
          if (context.state === "running" && audio && !audio.paused) {
            m.reader.getFloatTimeDomainData(samples);
            for (var j = 0; j < samples.length; j++) amplitude = Math.max(amplitude, Math.abs(samples[j]));
          }
          var level = db(amplitude);
          var lit = Math.max(0, Math.min(24, Math.ceil((level + 60) / 2.5)));
          if (lit >= m.peak || now >= m.until) {
            m.peak = lit;
            m.until = now + 850;
          }
          if (amplitude >= 1) m.over = now + 1400;
          var pen = m.pen;
          pen.clearRect(0, 0, 208, 76);
          for (var k = 0; k < 24; k++) {
            pen.fillStyle = k >= lit ? "#252b2b" : k >= 22 ? "#ff5049" : k >= 19 ? "#ffca43" : "#49e899";
            pen.fillRect(8 + k * 8, 8, 6, 29);
          }
          if (m.peak) {
            pen.fillStyle = "#fff";
            pen.fillRect(m.peak * 8, 5, 4, 35);
          }
          pen.font = "bold 23px monospace";
          pen.fillStyle = "#eee9d8";
          pen.fillText(level < -60 ? "— dB" : Math.round(level) + " dB", 8, 65);
          pen.fillStyle = now < m.over ? "#ff544b" : "#787878";
          pen.fillText("OVER", 141, 65);
        });
      }
      dialog.addEventListener("close", stopMeters);
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) stopMeters();
      });
      updateBandMeters = refreshMeters;

      var widths = strips.map(function (strip, i) {
        var select = document.createElement("select");
        select.setAttribute("aria-label", window.CCEQEngine.bands()[i] + " Hz filter width");
        ["Narrow", "Standard", "Wide"].forEach(function (name) {
          select.add(new Option(name, name.toLowerCase()));
        });
        select.addEventListener("change", function () {
          if (window.CCEQGate.getAccess() !== "locked") {
            window.CCEQEngine.setWidth(i, select.value);
          }
          select.value = window.CCEQEngine.getWidth(i);
        });
        strip.appendChild(select);
        return select;
      });

      function showMixer(group) {
        if (window.CCEQGate.getAccess() === "locked") return;
        var region = group === null ? null : window.CCEQEngine.region(group);
        if (group !== null && !region) return;
        title.textContent = region
          ? panel.querySelector('[data-cc-band="' + group + '"]').textContent + " EQ"
          : "27-BAND EQ";
        strips.forEach(function (strip, i) {
          strip.hidden = !!region && (i < region.start || i >= region.start + region.frequencies.length);
          widths[i].value = window.CCEQEngine.getWidth(i);
        });
        stopMeters();
        dialog.dataset.group = region ? String(group) : "";
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
        seat.scrollLeft = 0;
        keepPopupVisible();
        openButton.setAttribute("aria-expanded", String(!region));
      }
      dialog.addEventListener("cc-eq-region", function (event) { showMixer(event.detail); });
      openButton.addEventListener("click", function () { showMixer(null); });
      closeButton.addEventListener("click", function () { dialog.close(); });
      dialog.addEventListener("close", function () {
        drag = null;
        openButton.setAttribute("aria-expanded", "false");
      });
      actions.insertBefore(openButton, actions.firstChild);
    }
    updateSongName();
    setInterval(updateSongName, 2000);
    connectTimer = setInterval(function () {
      if (tryConnect()) clearInterval(connectTimer);
    }, 1000);
    tryConnect();
    if (!running) {
      running = true;
      requestAnimationFrame(draw);
    }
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
    status: function () {
      return { mounted: !!panel, analyser: !!analyser };
    }
  };
})();
