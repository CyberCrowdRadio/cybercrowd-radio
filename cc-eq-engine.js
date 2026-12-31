/*
CYBERCROWD

REPO:
CyberCrowdRadio/cybercrowd-radio

LANE:
FACE - LISTENER LOCAL

FILE:
cc-eq-engine.js

BUILD LAW:
1 FILE
1 JOB
1 FUNCTION

JOB:
Give one listener their own equalizer for the station player.

FUNCTION:
Take the station audio element in this browser only, run its
sound through a chain of filters, and hand back set and reset.
Flat EQ leaves the frequency balance unchanged. The stereo station
can use extra gain at the top of the listener's volume slider.
Nothing in this file touches the broadcast, the server, or any
other listener. It never sends audio anywhere. It never stores
anything. It has no timers and makes no network calls.

DIALS, NOT LAW (change these numbers and the job stays the same):
- BAND_FREQS: five filter frequencies. The faders step names them.
- GAIN_DB: how far a band moves the sound, plus or minus.
*/

'use strict';

window.CCEQEngine = (function () {
  var BAND_FREQS = [
    31.5, 40, 50, 63, 80, 100, 125,
    160, 200, 250, 315, 400,
    500, 630, 800, 1000, 1250, 1600,
    2000, 2500, 3150, 4000, 5000,
    6300, 8000, 10000, 12500
  ];
  var REGION_STARTS = [0, 6, 12, 17, 22, 27];
  var REGION_CENTERS = [63, 250, 1000, 4000, 10000];
  var WIDTH_Q = { narrow: 7, standard: 4.32, wide: 2.15 };
  var bandGains = BAND_FREQS.map(function () { return 0; });
  var bandWidths = BAND_FREQS.map(function () { return 'standard'; });
  var GAIN_DB = 12;

  var ctx = null;
  var source = null;
  var filters = [];
  var element = null;
  var masterGain = null;
  var stereoGain = null;
  var peakCompressor = null;
  var stereoCeiling = null;
  var lastVolume = 0.8;

  function buildChain() {
    var i;
    var node;
    filters = [];
    for (i = 0; i < BAND_FREQS.length; i++) {
      node = ctx.createBiquadFilter();
      node.type = 'peaking';
      node.frequency.value = BAND_FREQS[i];
      node.Q.value = WIDTH_Q[bandWidths[i]];
      node.gain.value = bandGains[i];
      filters.push(node);
    }
    for (i = 0; i < filters.length - 1; i++) {
      filters[i].connect(filters[i + 1]);
    }
    masterGain = ctx.createGain();
    masterGain.gain.value = lastVolume;
    var output = filters[filters.length - 1];
    if (element.dataset && element.dataset.ccStereoBoost === '1') {
      stereoGain = ctx.createGain();
      stereoGain.gain.value = stereoBoost(lastVolume);
      peakCompressor = ctx.createDynamicsCompressor();
      peakCompressor.threshold.value = -3;
      peakCompressor.knee.value = 3;
      peakCompressor.ratio.value = 20;
      peakCompressor.attack.value = 0.003;
      peakCompressor.release.value = 0.12;
      output.connect(stereoGain);
      stereoGain.connect(peakCompressor);
      stereoCeiling = ctx.createWaveShaper();
      stereoCeiling.curve = ceilingCurve();
      peakCompressor.connect(stereoCeiling);
      output = stereoCeiling;
    }
    output.connect(masterGain);
    masterGain.connect(ctx.destination);
  }

  // Unlock the output on the listener's gesture, before routing any audio into it.
  function prepareOutput() {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state !== 'running') ctx.resume().catch(function () {});
      return ctx;
    } catch (_) { return null; }
  }

  function attach(audioEl) {
    if (!audioEl) return false;
    if (element === audioEl && source) return true;
    detach();
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      // Preserve six channels when the listener's output device supports 5.1.
      // Keep the same context and source used by karaoke's analysis branch.
      if (ctx.destination.maxChannelCount >= 6 && ctx.destination.channelCount !== 6) {
        try { ctx.destination.channelCount = 6; } catch (_) {}
      }
      if (ctx.resume) {
        try { ctx.resume(); } catch (e) {}
      }
      if (audioEl._ccEqSource) {
        source = audioEl._ccEqSource;
      } else {
        source = ctx.createMediaElementSource(audioEl);
        audioEl._ccEqSource = source;
      }
      element = audioEl;
      buildChain();
      source.disconnect();
      source.connect(filters[0]);
      return true;
    } catch (e) {
      return false;
    }
  }

  function setBand(index, db) {
    if (BAND_FREQS[index] === undefined || !Number.isFinite(db)) return false;
    if (db > GAIN_DB) db = GAIN_DB;
    if (db < -GAIN_DB) db = -GAIN_DB;
    bandGains[index] = db;
    if (filters[index]) filters[index].gain.value = db;
    return true;
  }
  function setWidth(index, width) {
    if (BAND_FREQS[index] === undefined || !Object.hasOwn(WIDTH_Q, width)) return false;
    bandWidths[index] = width;
    if (filters[index]) filters[index].Q.value = WIDTH_Q[width];
    return true;
  }

  function region(index) {
    if (REGION_CENTERS[index] === undefined) return null;
    var start = REGION_STARTS[index];
    return {
      start: start,
      center: BAND_FREQS.indexOf(REGION_CENTERS[index]),
      frequencies: BAND_FREQS.slice(start, REGION_STARTS[index + 1])
    };
  }

  function ceilingCurve() {
    var curve = new Float32Array(2049);
    var knee = 0.84;
    var headroom = 0.96 - knee;
    for (var i = 0; i < curve.length; i++) {
      var sample = i / 1024 - 1;
      var level = Math.abs(sample);
      curve[i] = level <= knee ? sample
        : Math.sign(sample) * (knee + headroom * Math.tanh((level - knee) / headroom));
    }
    return curve;
  }

  function stereoBoost(volume) {
    // Ramp from unity at 80% to +8 dB at full volume.
    var db = 40 * Math.max(0, volume - 0.8);
    return Math.pow(10, db / 20);
  }

  function setVolume(v) {
    v = Number(v);
    if (isNaN(v)) return false;
    if (v < 0) v = 0;
    if (v > 1) v = 1;
    lastVolume = v;
    if (stereoGain) stereoGain.gain.setTargetAtTime(stereoBoost(v), ctx.currentTime, 0.01);
    if (masterGain) {
      if (masterGain.gain.setTargetAtTime && ctx) {
        masterGain.gain.setTargetAtTime(v, ctx.currentTime, 0.01);
      } else {
        masterGain.gain.value = v;
      }
    }
    return true;
  }

  function reset() {
    var i;
    for (i = 0; i < BAND_FREQS.length; i++) {
      setBand(i, 0);
      setWidth(i, 'standard');
    }
  }

  function detach() {
    if (source && ctx) {
      try {
        source.disconnect();
        source.connect(ctx.destination);
      } catch (e) {}
    }
    filters = [];
    element = null;
    if (stereoGain) stereoGain.disconnect();
    if (peakCompressor) peakCompressor.disconnect();
    if (stereoCeiling) stereoCeiling.disconnect();
    stereoGain = null;
    peakCompressor = null;
    stereoCeiling = null;
    if (masterGain) {
      try { masterGain.disconnect(); } catch (e) {}
      masterGain = null;
    }
  }

  function bands() {
    return BAND_FREQS.slice();
  }

  // Listener-local weather voice shares the existing station output gain.
  function audioContext() {
    return ctx;
  }

  function playOverlay(buffer, offset, seconds) {
    if (!ctx || !masterGain || !buffer || !Number.isFinite(offset) ||
        !Number.isFinite(seconds) || seconds <= 0) return null;
    try {
      if (ctx.state === 'suspended') ctx.resume();
      var voice = ctx.createBufferSource();
      voice.buffer = buffer;
      voice.connect(masterGain);
      voice.start(0, Math.max(0, offset), Math.min(seconds, buffer.duration - offset));
      return {
        stop: function () {
          try { voice.stop(); } catch (_) {}
          try { voice.disconnect(); } catch (_) {}
        }
      };
    } catch (_) { return null; }
  }

  return {
    // The meter is a silent analysis branch after the filters and listener volume.
    outputMeter: function () {
      if (!masterGain) return null;
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      masterGain.connect(analyser);
      return analyser;
    },
    audioContext: audioContext,
    prepareOutput: prepareOutput,
    playOverlay: playOverlay,
    attach: attach,
    setBand: setBand,
    setWidth: setWidth,
    getWidth: function (index) { return bandWidths[index]; },
    region: region,
    setVolume: setVolume,
    reset: reset,
    detach: detach,
    bands: bands
  };
})();
