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
  const scriptButton = document.querySelector("#karaokeEditScript");
  const editorForm = document.querySelector("#karaokeCorrection");
  const editText = document.querySelector("#karaokeCorrectionText");
  const editLabel = editorForm.querySelector('label[for="karaokeCorrectionText"]');
  const previousLine = document.querySelector("#karaokePrevLine");
  const nextLine = document.querySelector("#karaokeNextLine");
  const editStatus = document.querySelector("#karaokeEditStatus");
  const cueTime = document.querySelector("#karaokeCueTime");
  const saveButton = editorForm.querySelector('[type="submit"]');
  const closeEditor = document.querySelector("#karaokeCloseEdit");
  const corrections = new Map();
  const requested = new Map();
  const savedHere = new Map();
  let visibleCue, editing, saving = false;

  function isOwner() {
    return window.CCAccount?.verified === true &&
      window.CCAccount.email === "cybercrowdradio@gmail.com";
  }

  function syncEditorAccess() {
    const owner = isOwner();
    editButton.hidden = !owner;
    scriptButton.hidden = !owner;
    scriptButton.disabled = editButton.disabled = !visibleCue || Boolean(editing) || saving;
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

  function loadCorrections(key) {
    if (requested.has(key)) return requested.get(key);
    const request = fetchCorrections(key).catch(() => false);
    requested.set(key, request);
    return request;
  }

  async function fetchCorrections(key) {
    const result = await window.CCAuthority?.ask("/api/caption-corrections", {action: "list", record: key});
    if (!result?.success || !Array.isArray(result.corrections)) return false;
    const validated = new Map();
    for (const {index, signature, text} of result.corrections) {
      const cue = records[key]?.cues[index];
      if (cue && typeof text === "string" && signature === await signatureFor(cue)) {
        validated.set(index, text);
      }
    }
    for (const [index, text] of savedHere.get(key) || []) validated.set(index, text);
    corrections.set(key, validated);
    return true;
  }

  function lineText(key, index) {
    return corrections.get(key)?.get(index) ?? records[key]?.cues[index]?.[2];
  }

  function scriptLine(key, index) {
    return lineText(key, index).replace(/\r?\n/g, " ").trim();
  }

  function showEditorLine() {
    const {key, index, full} = editing;
    const cues = records[key].cues;
    previousLine.hidden = nextLine.hidden = full;
    previousLine.disabled = saving || index === 0;
    nextLine.disabled = saving || index + 1 === cues.length;
    editText.disabled = saving;
    saveButton.disabled = closeEditor.disabled = saving;
    editText.rows = full ? 14 : 3;
    if (full) {
      editText.removeAttribute("maxlength");
      editLabel.textContent = "Entire script";
      cueTime.textContent = cues.length + " timed lines";
      editText.value = editing.script;
      return;
    }
    editText.maxLength = 800;
    editLabel.textContent = "Corrected lyric line";
    const seconds = Math.floor(cues[index][0]);
    const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    cueTime.textContent = "Line " + (index + 1) + " of " + cues.length + " · " + time;
    editText.value = editing.drafts.get(index) ?? lineText(key, index);
  }

  function moveLine(direction) {
    if (!editing || editing.full || saving) return;
    const target = editing.index + direction;
    if (target < 0 || target >= records[editing.key].cues.length) return;
    editing.drafts.set(editing.index, editText.value);
    editing.index = target;
    message("");
    showEditorLine();
  }

  async function openEditor(full) {
    if (!isOwner() || !visibleCue || editing || saving) return;
    const current = {...visibleCue, full, drafts: new Map()};
    editing = current;
    syncEditorAccess();
    if (full) {
      if (!await loadCorrections(current.key)) {
        if (editing === current) {
          requested.delete(current.key);
          editing = null;
          syncEditorAccess();
          message("Could not load saved lyrics. Try again.");
        }
        return;
      }
      if (editing !== current || !isOwner()) return;
      current.script = records[current.key].cues.map((_, index) => scriptLine(current.key, index)).join("\n");
    }
    editorForm.hidden = false;
    message("");
    showEditorLine();
    editText.focus();
  }

  editButton.addEventListener("click", () => openEditor(false));
  scriptButton.addEventListener("click", () => openEditor(true));
  previousLine.addEventListener("click", () => moveLine(-1));
  nextLine.addEventListener("click", () => moveLine(1));
  closeEditor.addEventListener("click", () => {
    const opener = editing?.full ? scriptButton : editButton;
    editing = null;
    editorForm.hidden = true;
    message("");
    syncEditorAccess();
    opener.focus();
  });
  ["cc-account-verified", "cc-account-cleared"].forEach(event => window.addEventListener(event, syncEditorAccess));
  syncEditorAccess();

  async function saveLine(key, index, text, session) {
    const signature = await signatureFor(records[key].cues[index]);
    const result = await window.CCAuthority.ask("/api/caption-corrections", {
      action: "save", session, record: key, index, signature, text
    });
    if (!result?.success) throw new Error(result?.error === "authority-unreachable"
      ? "Could not reach the station to save. Try again."
      : result?.error || "The station could not confirm the save.");
    if (!savedHere.has(key)) savedHere.set(key, new Map());
    if (!corrections.has(key)) corrections.set(key, new Map());
    savedHere.get(key).set(index, text);
    corrections.get(key).set(index, text);
  }

  editorForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!editing || saving || !isOwner()) return;
    const current = editing;
    const {key, index, full} = current;
    const text = editText.value.trim();
    if (!text) { message("Enter the corrected lyrics."); return; }
    let changes;
    if (full) {
      current.script = editText.value;
      const cues = records[key].cues;
      const lines = text.split(/\r?\n/).map(line => line.trim());
      if (lines.length !== cues.length || lines.some(line => !line)) {
        message("Use " + cues.length + " nonempty lines to keep the timing.");
        return;
      }
      changes = lines.map((line, index) => ({index, text: line}))
        .filter(change => change.text !== scriptLine(key, change.index));
    } else {
      current.drafts.set(index, text);
      changes = [{index, text}];
    }
    if (!changes.length) { message("No changes to save."); return; }
    // The correction service stores each line in KV metadata.
    const longLine = changes.find(change => new TextEncoder().encode(
      JSON.stringify({index: change.index, signature: "0".repeat(64), text: change.text})
    ).length > 950);
    if (longLine) { message("Line " + (longLine.index + 1) + " is too long."); return; }

    saving = true;
    showEditorLine();
    message("Saving…");
    let saved = 0;
    try {
      const session = localStorage.getItem("ccr-session");
      for (const change of changes) {
        if (editing !== current || !isOwner() || localStorage.getItem("ccr-session") !== session) return;
        await saveLine(key, change.index, change.text, session);
        saved++;
      }
      if (editing === current) message(full ? "Script saved." : "Correction saved.");
    } catch (error) {
      if (editing === current) message(saved ? saved + " lines saved. " + error.message : error.message);
    } finally {
      saving = false;
      if (editing === current) showEditorLine();
      syncEditorAccess();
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

  document.addEventListener("cc-station-source-change", () => {
    release();
    visibleCue = null;
    syncEditorAccess();
    if (panel.open) render("Waiting for radio audio.");
  });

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
