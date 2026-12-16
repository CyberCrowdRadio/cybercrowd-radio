(() => {
  "use strict";
  const panel = document.querySelector("#stationCaptions");
  const output = document.querySelector("#stationCaptionLine");
  const next = document.querySelector("#stationCaptionNext");
  function render(current, upcoming = "") {
    if (output.textContent !== current) output.textContent = current;
    if (next && next.textContent !== upcoming) next.textContent = upcoming;
  }
  const edges = [100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300];
  const bands = edges.length - 1;
  let records, timer, analyser, source, bins, spectrum, controller;
  let history = [], locked, generation = 0, worker, busy = false, lastSearch = -Infinity, epoch = 0;

  const editButton = document.querySelector("#karaokeEditLine");
  const editorForm = document.querySelector("#karaokeCorrection");
  const editText = document.querySelector("#karaokeCorrectionText");
  const previousLine = document.querySelector("#karaokePrevLine");
  const nextLine = document.querySelector("#karaokeNextLine");
  const editStatus = document.querySelector("#karaokeEditStatus");
  const cueTime = document.querySelector("#karaokeCueTime");
  const saveButton = editorForm.querySelector('[type="submit"]');
  const corrections = new Map();
  const requested = new Set();
  const savedHere = new Map();
  let visibleCue, editing, saving = false;

  function isOwner() {
    return window.CCAccount?.verified === true &&
      window.CCAccount.email === "cybercrowdradio@gmail.com";
  }

  function syncEditorAccess() {
    const owner = isOwner();
    editButton.hidden = !owner;
    editButton.disabled = !visibleCue || Boolean(editing);
    if (!owner) {
      editing = null;
      editorForm.hidden = true;
      editStatus.hidden = true;
    }
  }

  function message(text) {
    editStatus.hidden = !text;
    editStatus.textContent = text;
  }

  async function signatureFor(cue) {
    const bytes = new TextEncoder().encode(JSON.stringify(cue));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function loadCorrections(key) {
    if (requested.has(key) || !window.CCAuthority) return;
    requested.add(key);
    try {
      const result = await window.CCAuthority.ask("/api/caption-corrections", {action: "list", record: key});
      if (!result?.success || !Array.isArray(result.corrections)) return;
      const validated = new Map();
      for (const {index, signature, text} of result.corrections) {
        const cue = records[key]?.cues[index];
        if (cue && typeof text === "string" && signature === await signatureFor(cue)) {
          validated.set(index, text);
        }
      }
      for (const [index, text] of savedHere.get(key) || []) validated.set(index, text);
      corrections.set(key, validated);
    } catch (_) {
      // Generated captions remain usable when the correction service is unavailable.
    }
  }

  function lineText(key, index) {
    return corrections.get(key)?.get(index) ?? records[key]?.cues[index]?.[2];
  }

  function showEditorLine() {
    const {key, index} = editing;
    const cues = records[key].cues;
    const seconds = Math.floor(cues[index][0]);
    const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    cueTime.textContent = "Line " + (index + 1) + " of " + cues.length + " · " + time;
    editText.value = editing.drafts.get(index) ?? lineText(key, index);
    previousLine.disabled = saving || index === 0;
    nextLine.disabled = saving || index + 1 === cues.length;
    editText.disabled = saving;
    saveButton.disabled = saving;
  }

  function moveLine(direction) {
    if (!editing || saving) return;
    const target = editing.index + direction;
    if (target < 0 || target >= records[editing.key].cues.length) return;
    editing.drafts.set(editing.index, editText.value);
    editing.index = target;
    message("");
    showEditorLine();
  }

  editButton.addEventListener("click", () => {
    if (!isOwner() || !visibleCue || saving) return;
    editing = {...visibleCue, drafts: new Map()};
    editorForm.hidden = false;
    message("");
    syncEditorAccess();
    showEditorLine();
    editText.focus();
  });
  previousLine.addEventListener("click", () => moveLine(-1));
  nextLine.addEventListener("click", () => moveLine(1));
  document.querySelector("#karaokeCloseEdit").addEventListener("click", () => {
    editing = null;
    editorForm.hidden = true;
    message("");
    syncEditorAccess();
    editButton.focus();
  });
  ["cc-account-verified", "cc-account-cleared"].forEach(event => window.addEventListener(event, syncEditorAccess));
  syncEditorAccess();

  editorForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!editing || saving || !isOwner()) return;
    const current = editing;
    const {key, index} = current;
    const text = editText.value.trim();
    if (!text) { message("Enter the corrected line."); return; }
    editing.drafts.set(index, text);
    saving = true;
    showEditorLine();
    message("Saving…");
    try {
      const signature = await signatureFor(records[key].cues[index]);
      const result = await window.CCAuthority.ask("/api/caption-corrections", {
        action: "save", session: localStorage.getItem("ccr-session"),
        record: key, index, signature, text
      });
      if (!result?.success) throw new Error(result?.error === "authority-unreachable"
        ? "Could not reach the station to save. Try again."
        : result?.error || "The station could not confirm the save.");
      if (!savedHere.has(key)) savedHere.set(key, new Map());
      if (!corrections.has(key)) corrections.set(key, new Map());
      savedHere.get(key).set(index, text);
      corrections.get(key).set(index, text);
      if (editing === current) message("Correction saved.");
    } catch (error) {
      if (editing === current) message(error.message);
    } finally {
      saving = false;
      if (editing === current) showEditorLine();
    }
  });

  function release() {
    if (source && analyser) {
      try { source.disconnect(analyser); } catch (_) {}
    }
    analyser = source = locked = null;
    history = [];
    epoch++;
    lastSearch = -Infinity;
  }

  function sample(player) {
    const input = player._ccEqSource;
    if (!input || input.context.state !== "running") return null;
    if (source !== input) {
      release();
      source = input;
      analyser = input.context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;
      bins = edges.map(hz => Math.ceil(hz * analyser.fftSize / input.context.sampleRate));
      spectrum = new Float32Array(analyser.frequencyBinCount);
      input.connect(analyser);
    }
    analyser.getFloatFrequencyData(spectrum);
    const levels = bins.slice(1).map((end, i) => {
      let peak = -Infinity;
      for (let j = bins[i]; j < end; j++) peak = Math.max(peak, spectrum[j]);
      return peak;
    });
    const peak = Math.max(...levels);
    return peak > -85 ? levels.map(v => Math.max(-63, v - peak)) : null;
  }

  function tick() {
    const player = window.CCPlayerAudio;
    if (!player || player.paused || player.readyState < 2) {
      release();
      render("Waiting for radio audio.");
      return;
    }
    const time = player.currentTime;
    const levels = sample(player);
    if (!levels) {
      history = [];
      epoch++;
      lastSearch = -Infinity;
      if (!locked) { render("Listening for the song…"); return; }
    }
    const prior = history.at(-1);
    if (prior && (time < prior.time || time - prior.time > 0.7)) {
      history = [];
      epoch++;
      lastSearch = -Infinity;
      if (time < prior.time) locked = null;
    }
    if (levels) history.push({time, levels});
    if (history.length > 16) history.shift();
    if (history.length >= 12 && !busy && time - lastSearch >= 0.8) {
      busy = true;
      lastSearch = time;
      worker.postMessage({samples: history, epoch});
    }
    if (locked && locked.frame * 2756 / 44100 + time - locked.time >= locked.duration) locked = null;
    if (!locked) {
      render(history.length < 12 ? "Listening for the song…" : "Listening for a captioned recording…");
      return;
    }
    const position = locked.frame * 2756 / 44100 + time - locked.time;
    const cues = records[locked.key].cues;
    const upcoming = cues.findIndex(([start]) => start > position);
    const index = upcoming < 0 ? cues.length - 1 : upcoming - 1;
    const cue = cues[index];
    if (cue && (visibleCue?.key !== locked.key || visibleCue.index !== index)) {
      visibleCue = {key: locked.key, index};
      syncEditorAccess();
    }
    render(cue && position < cue[1] ? lineText(locked.key, index) : "", lineText(locked.key, upcoming));

  }

  panel.addEventListener("toggle", async () => {
    const current = ++generation;
    clearInterval(timer);
    controller?.abort();
    worker?.terminate();
    busy = false;
    release();
    render("");
    if (!panel.open) return;
    requested.clear();
    try {
      if (!records) {
        controller = new AbortController();
        render("Loading captions…");
        const response = await fetch("/station-captions.json", {signal: controller.signal, cache: "no-cache"});
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (current !== generation) return;
        records = data;
      }
      worker = new Worker("/cc-caption-match.js");
      worker.onmessage = ({data}) => {
        busy = false;
        if (current === generation && data.epoch === epoch && data.match) {
          const record = records[data.match.key];
          loadCorrections(data.match.key);
          locked = {...data.match, duration: atob(record.fingerprint).length / bands * 2756 / 44100};
        }
      };
      worker.onerror = () => {
        clearInterval(timer);
        release();
        worker.terminate();
        render("Caption matching is unavailable.");
      };
      worker.postMessage({records});
      tick();
      timer = setInterval(tick, 250);
    } catch (_) {
      if (current === generation) render("Captions are unavailable.");
    }
  });
})();
