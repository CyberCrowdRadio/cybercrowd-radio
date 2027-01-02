/* ============================================================
   CYBERCROWD RADIO — behavior.
   Vanilla JS. No dependencies. Touch-first: drag and drop
   everything practical. No flashing, ever.
   ============================================================ */
(() => {
  "use strict";
  const cfg = window.STATION_CONFIG || {};
  const stationStreamUrl = (cfg.streamUrl || "").trim();
  const $ = (id) => document.getElementById(id);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- handles: no profiles, just handles ---------- */
  const HANDLE_KEY = "ccr-handle";
  const FOUNDER_HANDLE = "fatmon'lefthanded";
  const RESERVED = ["cybercrowd"]; // James owns it — blocked for everyone, no exceptions
  function randomHandle() {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let h = "";
    for (let i = 0; i < 2; i++) h += chars[Math.floor(Math.random() * 26)];
    for (let i = 0; i < 3; i++) h += chars[Math.floor(Math.random() * 36)];
    return h;
  }
  function getHandle() {
    var account = window.CCAccount;
    return account && account.verified === true ? account.stageName || "guest" : "guest";
  }
  function isFounder(h) {
    return !!(window.CCAccount && window.CCAccount.verified === true &&
      window.CCAccount.email === "cybercrowdradio@gmail.com");
  }
  function setHandle(h) {
    h = (h || "").trim().toLowerCase().replace(/[^a-z0-9'_-]/g, "");
    if (!h) return false;
    // Block cybercrowd for everyone EXCEPT the founder — James owns it.
    // If your current handle is the founder handle, you can claim it.
    var current = "";
    try { current = localStorage.getItem(HANDLE_KEY) || ""; } catch (_) {}
    var isFounder = (current.toLowerCase() === FOUNDER_HANDLE);
    if (!isFounder && RESERVED.some(r => h.includes(r))) {
      say("That handle is reserved by the founder.");
      return false;
    }
    try { localStorage.setItem(HANDLE_KEY, h); } catch (_) {}
    renderHandle();
    return true;
  }
  function renderHandle() {
    const ht = $("handleText");
    const pill = $("handlePill");
    if (!ht) return;
    const h = getHandle();
    ht.textContent = h;
    if (pill) {
      // Visual original from founder — gold mark
      if (isFounder(h)) {
        pill.classList.add("founder");
        ht.innerHTML = "★ " + h.replace(/</g, "&lt;");
      } else {
        pill.classList.remove("founder");
      }
    }
  }
  window.updateHandlePill = function () {
    renderHandle();
    var owner = isFounder();
    ['modeAIDJ', 'modeStraight', 'modeLive', 'thunderBtn', 'fadeBtn', 'skipBtn', 'rateLike', 'rateHate', 'rateBg'].forEach(function (id) {
      var button = $(id);
      if (!button) return;
      if (owner) button.style.removeProperty('display');
      else button.style.setProperty('display', 'none');
    });
  };
  window.addEventListener('cc-account-verified', window.updateHandlePill);
  window.addEventListener('cc-account-cleared', window.updateHandlePill);
  // The handle pill shows the stage name.
  const handlePill = $("handlePill");
  window.updateHandlePill();
  
  /* ---------- footer year ---------- */
  $("year").textContent = new Date().getFullYear();

  /* ---------- mobile nav ---------- */
  const menuBtn = $("menuBtn"), mobileNav = $("mobileNav");
  menuBtn.addEventListener("click", () => {
    const open = mobileNav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });
  mobileNav.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => mobileNav.classList.remove("open"))
  );

  /* ---------- toast ---------- */
  const toast = $("toast");
  let toastT = null;
  function say(msg, ms = 3600) {
    toast.textContent = msg;
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add("show"));
    clearTimeout(toastT);
    toastT = setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => (toast.hidden = true), 350);
    }, ms);
  }

  /* ---------- ticker ---------- */
  const track = $("tickerTrack");
  if (track) {
    const items = (cfg.ticker || []).map((t) => `<span>${t}</span><i>✦</i>`).join("");
    track.innerHTML = items + items;
  }

  /* ---------- shows ---------- */
  const grid = $("showsGrid");
  const now = new Date();
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;
  const DAY_NAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  let liveShow = null;
  let todayShow = null;
  if (grid) {
  (cfg.shows || []).forEach((s) => {
    const el = document.createElement("article");
    el.className = "show";
    if ((s.day || []).includes(day)) {
      el.classList.add("today");
      todayShow = s;
    }
    if ((s.day || []).includes(day) && hour >= s.start && hour < s.end) {
      el.classList.add("on-now");
      liveShow = s;
    }
    el.innerHTML = `
      <p class="show-time">${s.time}</p>
      <h3>${s.name}</h3>
      <p>${s.blurb}</p>
      <span class="show-days">${s.days}</span>`;
    grid.appendChild(el);
  });
  if (liveShow) {
    const liveNowEl = $("liveNow"), liveNowNameEl = $("liveNowName");
    if (liveNowEl) liveNowEl.hidden = false;
    if (liveNowNameEl) liveNowNameEl.textContent = liveShow.name;
  }
  } // end if (grid) — shows live on shows.html now

  /* ---------- day-aware hero: the station knows what day it is ---------- */
  function standbyText() {
    if (todayShow) return `Today is ${DAY_NAMES[day]} — ${todayShow.name} · ${todayShow.time}`;
    return "Standby — the needle drops when we go live";
  }
  const heroNowPlaying = $("nowPlaying");
  if (heroNowPlaying) heroNowPlaying.textContent = standbyText();

  /* ---------- retired segments (preserved, never deleted) ---------- */
  const retiredList = $("retiredList");
  if (retiredList) {
  (cfg.retiredSegments || []).forEach((r) => {
    const li = document.createElement("li");
    li.innerHTML = `<strong>${r.name}</strong> — ${r.note}`;
    retiredList.appendChild(li);
  });
  } // end if (retiredList) — retired segments live on shows.html now

  /* ---------- channels ---------- */
  const channelsGrid = $("channelsGrid");
  if (channelsGrid) {
  const channels = (cfg.channels || []).filter((c) => (c.src || "").trim() !== "");
  if (!channels.length) {
    channelsGrid.innerHTML = `
      <div class="channel-empty">
        <p class="channel-empty-title">The channels go live when the studio does.</p>
        <p>Studio Live. Vinyl Vault. The booth decides the lineup — this wall fills in when the feeds connect.</p>
      </div>`;
  } else {
    channels.forEach((c) => {
      const el = document.createElement("button");
      el.className = "channel-card";
      el.type = "button";
      el.innerHTML = `<span class="channel-name">${c.name}</span><span class="channel-kind">${c.kind || "live"}</span>`;
      el.addEventListener("click", () => say(`${c.name} opens here when the feed connects.`));
      channelsGrid.appendChild(el);
    });
  }
  } // end if (channelsGrid) — channels live on channels.html now

  /* ---------- donor wall (local until the archive backend lands) ---------- */
  const donorWall = $("donorWall");
  const DONOR_KEY = "cybercrowd-donors";
  function loadDonors() {
    try { return JSON.parse(localStorage.getItem(DONOR_KEY) || "[]"); }
    catch (_) { return []; }
  }
  function renderDonors() {
    if (!donorWall) return;
    const donors = loadDonors();
    donorWall.innerHTML = "";
    if (!donors.length) {
      const li = document.createElement("li");
      li.className = "plaque plaque-empty";
      li.textContent = "The first plaque is waiting for a name.";
      donorWall.appendChild(li);
      return;
    }
    donors.forEach((d) => {
      const li = document.createElement("li");
      li.className = "plaque";
      li.innerHTML = `<strong>${d.name}</strong><span>${d.record}</span>`;
      donorWall.appendChild(li);
    });
  }
  renderDonors();

  /* ---------- archive mail line ---------- */
  const mailTo = (cfg.archive && cfg.archive.mailTo || "").trim();
  const mailLineEl = $("mailLine");
  if (mailTo && mailLineEl) mailLineEl.textContent = "Mail your LPs to: " + mailTo;

  /* ---------- membership tiers ---------- */
  const tiersGrid = $("tiersGrid");
  if (tiersGrid) {
  const stripeLive = (cfg.stripePublishableKey || "").trim() !== "";
  (cfg.memberships || []).forEach((m, i) => {
    const el = document.createElement("div");
    el.className = "tier" + (i === 1 ? " featured" : "");
    el.innerHTML = `
      <p class="tier-name">${m.name}</p>
      <p class="tier-price">${m.price}</p>
      <p class="tier-blurb">${m.blurb}</p>
      <ul>${(m.perks || []).map((p) => `<li>${p}</li>`).join("")}</ul>`;
    const btn = document.createElement("button");
    btn.className = "btn-brass";
    btn.type = "button";
    btn.textContent = m.price === "Free" ? "Start listening" : "Become " + m.name;
    btn.addEventListener("click", () => {
      if (m.price === "Free") {
        document.querySelector("#listen").scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
        return;
      }
      if (!stripeLive) {
        say("Keeper payments aren't wired yet — drop your email below and we'll hold your seat.");
        document.querySelector("#emailAddr").focus();
        return;
      }
      say("Checkout opens here when Stripe is connected.");
    });
    el.appendChild(btn);
    tiersGrid.appendChild(el);
  });
  } // end if (tiersGrid) — tiers live on join.html now

  /* ============================================================
     THE RECEIVER — honest live player
     ============================================================ */
  const playBtn = $("playBtn");
  const iconPlay = $("iconPlay"), iconPause = $("iconPause");
  const nowPlaying = $("nowPlaying");
  const streamState = $("streamState");
  const onairPill = $("onairPill"), onairText = $("onairText");
  const receiver = playBtn.closest(".receiver");
  const vol = $("volSlider");
  let audio = null, playing = false;
  let receiverControl = null;

  function setLive(on) {
    playing = on;
    receiver.classList.toggle("playing", on);
    iconPlay.style.display = on ? "none" : "";
    iconPause.style.display = on ? "" : "none";
    playBtn.setAttribute("aria-label", on ? "Pause live stream" : "Play live stream");
    onairPill.classList.toggle("live", on);
    onairText.textContent = on ? "ON AIR" : "STANDBY";
    streamState.innerHTML = on ? "SIGNAL&nbsp;LIVE" : "SIGNAL&nbsp;OFFLINE";
    streamState.classList.toggle("live", on);
    nowPlaying.textContent = on
      ? (liveShow ? `${liveShow.name} — live now` : "You're listening live")
      : (typeof standbyText === "function" ? standbyText() : "Standby — the needle drops when we go live");
  }

  // Keep one audio element and EQ graph across retries. Visibility is never
  // permission to start playback. Only a listener action sets wanted.
  function liveReceiver(player, url, output = null, onSilentOutput = null) {
    const context = player._ccEqSource?.context || output;
    const session = navigator.mediaSession;
    const events = new AbortController();
    const listen = (target, event, fn) =>
      target?.addEventListener(event, fn, { signal: events.signal });
    let wanted = false, generation = 0, retry = null, watch = null;
    let delay = 1000, position = 0, changed = 0, pendingResume = false;
    let tuning = false, muted = !!player.muted, started = false;
    let hasProgressed = false;
    let zeroSince = null, meter = null, samples = null, outputBroken = false;

    function showMute() {
      // After ENTER, the button controls listener volume, never the transport.
      if (!wanted) return;
      if (typeof iconPlay !== 'undefined') iconPlay.style.display = 'none';
      if (typeof iconPause !== 'undefined') iconPause.style.display = '';
      if (typeof playBtn !== 'undefined') playBtn.setAttribute('aria-label', muted ? 'Unmute live stream' : 'Mute live stream');
      const label = document.getElementById?.('iconMute');
      if (label) {
        label.style.display = '';
        label.textContent = muted ? 'UNMUTE' : 'MUTE';
      }
    }

    function setMuted(value) {
      muted = !!value;
      zeroSince = null;
      player.muted = muted;
      showMute();
    }

    function display(on) {
      started = on;
      setLive(on);
      const entryResume = document.getElementById?.("entryResume");
      if (entryResume) entryResume.hidden = on;
      if (session) session.playbackState = on ? "playing" : "paused";
      showMute();
    }

    function stop() {
      wanted = false;
      tuning = false;
      generation++;
      clearTimeout(retry);
      retry = null;
      clearInterval(watch);
      watch = null;
      delay = 1000;
      player.pause();
      setMuted(false);
      display(false);
    }

    function wakeEQ(userGesture = false) {
      if (!wanted || !context || (pendingResume && userGesture !== true) ||
          !["suspended", "interrupted"].includes(context.state)) return;
      pendingResume = true;
      context.resume().catch(() => {}).finally(() => { pendingResume = false; });
    }

    function reconnect() {
      if (!wanted || retry !== null) return;
      generation++;
      tuning = false;
      display(false);
      // The station label script also handles errors. Update after its event handlers.
      queueMicrotask(() => {
        if (!wanted || retry === null) return;
        streamState.textContent = "RECONNECTING";
        showMute();
      });
      retry = setTimeout(() => {
        if (!wanted || navigator.onLine === false) return;
        if (!player.error && !player.ended && !player.paused && player.readyState >= 2 && player.currentTime !== position) {
          retry = null;
          display(true);
          check();
          return;
        }
        tune(true);
      }, delay);
      delay = Math.min(delay * 2, 30000);
    }

    // A progressing transport is not proof that Web Audio is producing sound.
    // Never switch for normal mute, zero volume, a stopped clock, or brief silence.
    function checkOutput() {
      if (!onSilentOutput || !player._ccEqSource || !started || muted ||
          player.muted || Number(vol.value) <= 0) {
        zeroSince = null;
        return false;
      }
      let silent = outputBroken || ["suspended", "interrupted", "closed"].includes(context?.state);
      if (!silent) {
        try {
          if (!meter) {
            meter = window.CCEQEngine?.outputMeter?.();
            if (meter) samples = new Float32Array(meter.fftSize);
          }
          if (!meter) silent = true;
          else {
            meter.getFloatTimeDomainData(samples);
            silent = !samples.some(v => Math.abs(v) > 0.000001);
          }
        } catch (_) { silent = true; }
      }
      if (!silent) { zeroSince = null; return false; }
      const now = performance.now();
      if (zeroSince === null) zeroSince = now;
      if (!outputBroken && now - zeroSince < 10000) return false;
      const recover = onSilentOutput;
      onSilentOutput = null; // once, on this receiver only
      recover(player);
      return true;
    }

    function check() {
      if (!wanted || retry !== null || navigator.onLine === false) return;
      if (player.error || player.ended) return reconnect();
      if (player.paused && !tuning) return reconnect();
      wakeEQ();
      if (!player.paused && player.readyState >= 2 && player.currentTime !== position) {
        position = player.currentTime;
        hasProgressed = true;
        changed = performance.now();
        delay = 1000;
        if (checkOutput()) return;
      } else if (performance.now() - changed >= 20000) {
        reconnect();
      }
    }

    // Startup media failures must not retry the same cross-origin EQ route
    // forever. Keep the native fallback one-shot; established streams still
    // use the normal reconnect path for temporary network interruptions.
    function recoverMediaFailure() {
      if (!wanted || !onSilentOutput || cfg.surroundUrl) return false;
      const code = player.error?.code;
      const startupNetworkError = code === 2 && !hasProgressed && navigator.onLine !== false;
      if (code !== 4 && !startupNetworkError) return false;
      const recover = onSilentOutput;
      onSilentOutput = null;
      recover(player);
      return true;
    }

    async function tune(reload) {
      const attempt = ++generation;
      clearTimeout(retry);
      retry = null;
      wanted = true;
      tuning = true;
      started = false;
      zeroSince = null;
      showMute();
      wakeEQ();
      changed = performance.now();
      position = player.currentTime;
      if (watch === null) watch = setInterval(check, 5000);
      try {
        if (reload) {
          // Rejoin the current broadcast, never replay a buffered song.
          document.dispatchEvent(new Event("cc-station-source-change"));
          if (player.__ccSurroundReceiver && !player.__ccSurroundReceiver.failed) {
            window.CCSurroundReceiver.attach(player, url, cfg);
            coordinateFallback();
          } else player.load();
        }
        await player.play();
      } catch (err) {
        if (attempt !== generation || !wanted) return;
        if (err.name === "NotAllowedError") {
          stop();
          say("Tap Play to resume the station.");
        } else if (!recoverMediaFailure()) reconnect();
      } finally {
        if (attempt === generation) tuning = false;
      }
    }

    // A surround fallback already loaded stereo. Retire the pending HLS
    // promise and restart the stall clock without creating a second player.
    function coordinateFallback() {
      const receiver = player.__ccSurroundReceiver;
      if (!receiver) return;
      receiver.onFallback = () => {
        if (wanted && !events.signal.aborted) tune(false);
      };
    }
    coordinateFallback();

    function start() {
      if (wanted && tuning) return;
      if (wanted && !player.paused && retry === null) return wakeEQ(true);
      return tune(!!player.error || player.ended || retry !== null);
    }

    listen(player, "playing", () => {
      if (!wanted || player.paused) return;
      clearTimeout(retry);
      retry = null;
      changed = performance.now();
      display(true);
      wakeEQ();
    });
    listen(player, "pause", () => {
      // End of stream queues a pause event before ended.
      if (wanted && !tuning && player.paused && !player.ended && !player.error) reconnect();
    });
    listen(player, "ended", reconnect);
    listen(player, "error", () => {
      if (recoverMediaFailure()) return;
      // The native HLS handler may already have cleared the error via load().
      if (player.error || !player.__ccSurroundReceiver?.failed) reconnect();
    });
    // Restore the pre-rollback silent-start guard: play natively until Web Audio is running.
    // MediaElementSource redirects the element's output; attaching while suspended is silent.
    if (output) {
      const syncVolume = () => {
        if (!player._ccEqSource) player.volume = vol.value / 100;
      };
      const connectEQ = () => {
        if (output.state !== "running" || player._ccEqSource) return;
        if (window.CCEQRail?.attachTo(player)) {
          window.CCEQEngine.setVolume(vol.value / 100);
          player.volume = 1;
        } else if (player._ccEqSource) {
          outputBroken = true; // Web Audio took over but failed to build a route.
        }
      };
      syncVolume();
      listen(vol, "input", syncVolume);
      listen(output, "statechange", connectEQ);
      connectEQ();
    }
    listen(context, "statechange", () => wakeEQ());
    listen(document, "visibilitychange", check);
    listen(document, "resume", check);
    listen(window, "pageshow", check);
    listen(window, "online", () => {
      if (!wanted) return;
      if (retry !== null || player.error || player.ended) tune(true);
      else check();
    });

    function toggleMute() {
      const blocked = player._ccEqSource && context &&
        ["suspended", "interrupted"].includes(context.state);
      if (blocked) {
        wakeEQ(true);
        setMuted(false);
      } else if (!started) {
        setMuted(false);
      } else {
        setMuted(!muted);
      }
    }
    const controls = { play: () => { if (wanted) { wakeEQ(true); setMuted(false); } else start(); }, pause: () => setMuted(true), stop: () => setMuted(true) };
    function bind(activate) {
      if (!session) return;
      for (const [action, handler] of Object.entries(controls)) {
        try { session.setActionHandler(action, activate ? handler : null); } catch (_) {}
      }
    }
    bind(true);
    return {
      start,
      pause: () => setMuted(true),
      toggleMute,
      active: () => wanted,
      dispose() {
        events.abort();
        if (meter) { try { meter.disconnect(); } catch (_) {} }
        bind(false);
        stop();
        player.__ccSurroundReceiver?.dispose();
        if (window.CCPlayerAudio === player) window.CCPlayerAudio = null;
      }
    };
  }

  // A MediaElementSource cannot return its element to native output.
  // If that graph is silent, retire it BEFORE joining the same live mount
  // on a single native element. No second playlist, no server change.
  function recoverNativeOutput(previous) {
    if (audio !== previous || !receiverControl?.active()) return;
    const wasMuted = previous.muted;
    receiverControl.dispose();
    try { previous.removeAttribute("src"); previous.load(); } catch (_) {}
    try { window.CCEQRail?.disconnect(); } catch (_) {}
    const player = new Audio();
    player.src = stationStreamUrl;
    player.muted = wasMuted;
    player.setAttribute("data-cc-player", "1");
    player.preload = "none";
    player.volume = vol.value / 100;
    audio = player;
    window.CCPlayerAudio = player;
    vol.addEventListener("input", () => {
      if (audio === player) player.volume = vol.value / 100;
    });
    document.dispatchEvent(new Event("cc-station-source-change"));
    say("Reconnecting directly to live audio; EQ is temporarily bypassed.");
    receiverControl = liveReceiver(player, stationStreamUrl);
    return receiverControl.start();
  }

  async function toggleRadio(startOnly = false) {
    startOnly = startOnly === true;
    if (!stationStreamUrl) {
      say("The live stream is unavailable.");
      return;
    }
    try {
      if (!audio) {
        audio = new Audio();
        audio.crossOrigin = "anonymous";
        if (window.CCSurroundReceiver) window.CCSurroundReceiver.attach(audio, stationStreamUrl, cfg);
        else audio.src = stationStreamUrl;
        audio.setAttribute("data-cc-player", "1");
        window.CCPlayerAudio = audio;
        if (!cfg.surroundUrl) audio.dataset.ccStereoBoost = "1";
        audio.preload = "none";
        const output = window.CCEQEngine?.prepareOutput?.();
        if (!output) {
          const player = audio;
          player.volume = vol.value / 100;
          vol.addEventListener("input", () => (player.volume = vol.value / 100));
        }
        receiverControl = liveReceiver(audio, stationStreamUrl, output, recoverNativeOutput);
      }
      if (receiverControl.active() && !startOnly) receiverControl.toggleMute();
      else return receiverControl.start();
    } catch (_) {
      setLive(false);
      say("Couldn't reach the stream — it may be offline. Try again in a bit.");
    }
  }

  function startRadio() {
    return toggleRadio(true);
  }
  playBtn.addEventListener("click", () => toggleRadio());
  // ENTER is a start command, never a pause command. Keep the same audio across sign-in.
  window.CCToggleRadio = startRadio;
  window.CCStartRadio = startRadio;
  // The email curtain must never strand a listener when a browser requires
  // a fresh gesture after a reload or denied play request.
  document.addEventListener("click", event => {
    if (event.target?.id === "entryResume") startRadio();
  });

  /* ============================================================
     3 BROADCAST MODES — switch on the fly
     AI DJ: Sonny Daze voice + songs from the bucket
     STRAIGHT R2: just the music, no voice
     GO LIVE: station ID on repeat, then studio stream
     ============================================================ */
  const modeAIDJ = $("modeAIDJ");
  const modeStraight = $("modeStraight");
  const modeLive = $("modeLive");
  let bcastMode = "aidj";
  let straightAudio = null;
  let liveAudio = null;

  function stopAllModes() {
    if (window.CCRadioDJ && !window.CCRadioDJ.isStopped()) window.CCRadioDJ.stop();
    if (straightAudio) { try { straightAudio.pause(); } catch (e) {} straightAudio = null; }
    if (liveAudio) { try { liveAudio.pause(); } catch (e) {} liveAudio = null; }
    receiverControl?.dispose();
    receiverControl = null;
    audio = null;
  }
  function setModeButtons(mode) {
    bcastMode = mode;
    [[modeAIDJ, "aidj"], [modeStraight, "straight"], [modeLive, "live"]].forEach(([btn, m]) => {
      if (!btn) return;
      const on = m === mode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  // Straight R2: fetch /now, play the track, repeat.
  async function playStraight() {
    try {
      const r = await fetch("/now");
      const now = await r.json();
      if (!now.id) { nowPlaying.textContent = "No tracks in the bucket."; return; }
      nowPlaying.textContent = now.title;
      straightAudio = new Audio("/t/" + now.id);
      straightAudio.addEventListener("ended", () => { if (bcastMode === "straight" && playing) playStraight(); });
      straightAudio.addEventListener("error", () => { if (bcastMode === "straight" && playing) setTimeout(playStraight, 3000); });
      await straightAudio.play();
    } catch (e) {
      nowPlaying.textContent = "Couldn't reach the station — retrying…";
      setTimeout(() => { if (bcastMode === "straight" && playing) playStraight(); }, 5000);
    }
  }
  // GO LIVE: station ID song on repeat until studio stream is set.
  async function playLiveStandby() {
    try {
      const r = await fetch("/station-id");
      const sid = await r.json();
      if (!sid.id) { nowPlaying.textContent = "No station ID found."; return; }
      nowPlaying.textContent = "STANDBY — " + sid.title + " (on repeat)";
      liveAudio = new Audio("/t/" + sid.id);
      liveAudio.loop = true;
      await liveAudio.play();
    } catch (e) {
      nowPlaying.textContent = "Standby…";
    }
  }
  function switchMode(mode) {
    // Reselecting the live DJ must not destroy the live DigitalOcean receiver.
    if (mode === "aidj" && bcastMode === mode && stationStreamUrl && receiverControl?.active()) return;
    const wasPlaying = playing;
    stopAllModes();
    setLive(false);
    setModeButtons(mode);
    if (!wasPlaying) return;
    // Restart in the new mode.
    if (mode === "aidj" && stationStreamUrl) {
      // The DigitalOcean broadcast is authoritative; never start a second browser DJ.
      startRadio();
    } else if (mode === "aidj" && window.CCRadioDJ) {
      window.CCRadioDJ.start(nowPlaying);
      setLive(true);
    } else if (mode === "straight") {
      setLive(true);
      playStraight();
    } else if (mode === "live") {
      const url = (cfg.streamUrl || "").trim();
      if (url) {
        // Studio stream is ready — play it.
        audio = new Audio();
        audio.crossOrigin = "anonymous";
        if (window.CCSurroundReceiver) window.CCSurroundReceiver.attach(audio, url, cfg);
        else audio.src = url;
        audio.setAttribute("data-cc-player", "1");
        window.CCPlayerAudio = audio;
        if (window.CCEQRail) window.CCEQRail.attachTo(audio);
        receiverControl = liveReceiver(audio, url);
        receiverControl.start();
      } else {
        // No studio stream yet — station ID on repeat.
        setLive(true);
        playLiveStandby();
      }
    }
  }
  if (modeAIDJ) modeAIDJ.addEventListener("click", () => switchMode("aidj"));
  if (modeStraight) modeStraight.addEventListener("click", () => switchMode("straight"));
  // Studio capture owns modeLive; it is wired by cc-studio-page.js.

  /* Song ratings: A=Like, B=Hate, C=Background. Kinetic announces results on air. */
  const RATE_KEY = "ccr-ratings";
  function loadRatings() {
    try { return JSON.parse(localStorage.getItem(RATE_KEY) || "{}"); }
    catch (_) { return {}; }
  }
  function saveRating(songId, vote) {
    try {
      const r = loadRatings();
      if (!r[songId]) r[songId] = { like: 0, hate: 0, bg: 0 };
      r[songId][vote]++;
      localStorage.setItem(RATE_KEY, JSON.stringify(r));
    } catch (_) {}
  }
  function getRatingPct(songId) {
    const r = loadRatings()[songId];
    if (!r) return null;
    const total = r.like + r.hate + r.bg;
    if (!total) return null;
    return Math.round((r.like / total) * 100);
  }
  ["rateLike", "rateHate", "rateBg"].forEach((id, i) => {
    const btn = $(id);
    if (!btn) return;
    btn.addEventListener("click", () => {
      const songId = nowPlaying.textContent || "current";
      const votes = ["like", "hate", "bg"];
      saveRating(songId, votes[i]);
      const pct = getRatingPct(songId);
      say(pct !== null ? `${pct}% like this one.` : "Vote counted.");
      btn.disabled = true;
      setTimeout(() => { btn.disabled = false; }, 5000);
    });
  });
  // Kinetic announces rating + comment between songs.
  window.CCKineticAnnounce = function (songTitle, comment) {
    const r = loadRatings()[songTitle];
    let script = "";
    if (r) {
      const total = r.like + r.hate + r.bg;
      if (total > 0) {
        // % who voted = has opinion (simplified: total votes vs baseline)
        script += `${total}% has opinion. `;
      }
    }
    if (comment) {
      script += `A listener says: ${comment}. `;
    }
    return script;
  };
  const putMeOnBtn = $("putMeOnBtn");
  const putMeOnStatus = $("putMeOnStatus");
  if (putMeOnBtn) putMeOnBtn.addEventListener("click", () => {
    if (putMeOnStatus) {
      putMeOnStatus.hidden = false;
      putMeOnStatus.textContent = "You're in the queue — Sonny Daze picks who's on.";
    }
    putMeOnBtn.disabled = true;
    putMeOnBtn.textContent = "IN THE QUEUE";
  });

  /* Kinetic talk break: James types it, Kinetic says it, music resumes. */
  const kineticSay = $("kineticSay");
  const kineticSayBtn = $("kineticSayBtn");
  if (kineticSayBtn) kineticSayBtn.addEventListener("click", () => {
    const text = (kineticSay.value || "").trim();
    if (!text) return;
    // Pause whatever is playing.
    stopAllModes();
    setLive(false);
    if (studioStatus) studioStatus.textContent = "Kinetic is talking…";
    // Kinetic says it.
    const done = () => {
      if (kineticSay) kineticSay.value = "";
      if (studioStatus) studioStatus.textContent = "Back to the music.";
      // Resume in current mode.
      if (bcastMode === "aidj" && window.CCRadioDJ) {
        window.CCRadioDJ.start(nowPlaying);
        setLive(true);
      } else if (bcastMode === "straight") {
        setLive(true);
        playStraight();
      }
    };
    if (!('speechSynthesis' in window)) { done(); return; }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.onend = done;
      u.onerror = done;
      setTimeout(() => { try { window.speechSynthesis.cancel(); } catch (e) {} done(); }, 30000);
      window.speechSynthesis.speak(u);
    } catch (e) { done(); }
  });

  /* GONG IT: kill the song, say your piece, Kinetic takes back over. */
  const gongBtn = $("gongBtn");
  function speakAsKinetic(text, done) {
    if (!('speechSynthesis' in window)) { done(); return; }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.onend = done;
      u.onerror = done;
      setTimeout(() => { try { window.speechSynthesis.cancel(); } catch (e) {} done(); }, 30000);
      window.speechSynthesis.speak(u);
    } catch (e) { done(); }
  }
  if (gongBtn) gongBtn.addEventListener("click", () => {
    const text = (kineticSay.value || "").trim();
    // Gong the current song — stop everything now.
    stopAllModes();
    setLive(false);
    if (studioStatus) studioStatus.textContent = "GONGED! 🔔";
    const resume = () => {
      if (kineticSay) kineticSay.value = "";
      if (studioStatus) studioStatus.textContent = "Kinetic takes back over.";
      if (bcastMode === "aidj" && window.CCRadioDJ) {
        window.CCRadioDJ.next(); // skip to next track
        if (window.CCRadioDJ.isStopped()) window.CCRadioDJ.start(nowPlaying);
        setLive(true);
      } else if (bcastMode === "straight") {
        setLive(true);
        playStraight();
      }
    };
    if (text) {
      speakAsKinetic(text, resume);
    } else {
      setTimeout(resume, 800); // brief gong pause, then next song
    }
  });

  /* ============================================================
     STUDIO BROADCAST — Sonny Daze goes live from the studio
     ============================================================ */
  const studioUrl = $("studioStreamUrl");
  const goLiveBtn = $("goLiveBtn");
  const goOffAirBtn = $("goOffAirBtn");
  const studioStatus = $("studioStatus");
  // Remember the stream URL between visits.
  try {
    const saved = localStorage.getItem("cc-studio-url") || "";
    if (saved && studioUrl) studioUrl.value = saved;
    if (saved) cfg.streamUrl = saved;
  } catch (e) {}
  function setStudioLive(on) {
    if (goLiveBtn) goLiveBtn.hidden = on;
    if (goOffAirBtn) goOffAirBtn.hidden = !on;
    if (studioStatus) {
      studioStatus.textContent = on
        ? "ON AIR — you're broadcasting live from the studio."
        : "Standby — paste your stream URL and hit GO LIVE.";
      studioStatus.classList.toggle("live", on);
    }
  }
  if (goLiveBtn) goLiveBtn.addEventListener("click", () => {
    const url = (studioUrl.value || "").trim();
    if (!url) {
      if (studioStatus) studioStatus.textContent = "Paste your stream URL first.";
      return;
    }
    cfg.streamUrl = url;
    try { localStorage.setItem("cc-studio-url", url); } catch (e) {}
    // Stop the bucket DJ — the studio is live now.
    if (window.CCRadioDJ && !window.CCRadioDJ.isStopped()) window.CCRadioDJ.stop();
    setLive(true);
    setStudioLive(true);
    say("You're live from the studio!");
  });
  if (goOffAirBtn) goOffAirBtn.addEventListener("click", () => {
    cfg.streamUrl = "";
    try { localStorage.removeItem("cc-studio-url"); } catch (e) {}
    if (studioUrl) studioUrl.value = "";
    setLive(false);
    setStudioLive(false);
    say("Off air — Sonny Daze is back on the bucket.");
  });
  setStudioLive(!!(cfg.streamUrl || "").trim());

  /* AI DJ toggle — Kinetic talks between songs or stays silent. */
  const aiDjToggle = $("aiDjToggle");
  let aiDjOn = true;
  try {
    aiDjOn = localStorage.getItem("cc-ai-dj") !== "off";
  } catch (e) {}
  function setAiDj(on) {
    aiDjOn = on;
    window.CCKineticEnabled = on;
    try { localStorage.setItem("cc-ai-dj", on ? "on" : "off"); } catch (e) {}
    if (aiDjToggle) {
      aiDjToggle.textContent = on ? "ON" : "OFF";
      aiDjToggle.classList.toggle("is-on", on);
      aiDjToggle.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }
  if (aiDjToggle) aiDjToggle.addEventListener("click", () => setAiDj(!aiDjOn));
  setAiDj(aiDjOn);
  window.CCKineticEnabled = aiDjOn;

  /* ============================================================
     THE EASEL — draggable 2x2 video canvas
     Touch-hold-drag-let-go. Double-tap enlarges.
     Sound never changes — layout only.
     ============================================================ */
  const easel = $("easel");
  if (easel) { // the easel lives on easel.html now
  const squares = Array.from(easel.querySelectorAll(".video-square"));
  let dragEl = null, dropTarget = null;

  function squareAtPoint(x, y, exclude) {
    return squares.find((sq) => {
      if (sq === exclude) return false;
      const r = sq.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }) || null;
  }

  function swapSquares(a, b) {
    if (!a || !b || a === b) return;
    const aNext = a.nextElementSibling;
    if (aNext === b) easel.insertBefore(b, a);
    else if (b.nextElementSibling === a) easel.insertBefore(a, b);
    else { easel.insertBefore(a, b.nextElementSibling); easel.insertBefore(b, aNext); }
  }

  function clearDrop() {
    squares.forEach((sq) => sq.classList.remove("drop-target"));
    dropTarget = null;
  }

  squares.forEach((sq) => {
    let startX = 0, startY = 0, moved = false, lastTap = 0;

    sq.addEventListener("pointerdown", (e) => {
      // double-tap enlarges; single quick tap does nothing
      const t = Date.now();
      if (t - lastTap < 320 && !moved) {
        sq.classList.toggle("enlarged");
        lastTap = 0;
        return;
      }
      lastTap = t;
      moved = false;
      startX = e.clientX; startY = e.clientY;
      sq.setPointerCapture(e.pointerId);
    });

    sq.addEventListener("pointermove", (e) => {
      if (!sq.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 12) {
        moved = true;
        dragEl = sq;
        sq.classList.add("dragging");
      }
      if (moved) {
        clearDrop();
        dropTarget = squareAtPoint(e.clientX, e.clientY, sq);
        if (dropTarget) dropTarget.classList.add("drop-target");
      }
    });

    const endDrag = (e) => {
      if (moved && dragEl) {
        if (dropTarget) swapSquares(dragEl, dropTarget);
        dragEl.classList.remove("dragging");
        clearDrop();
        dragEl = null;
        say("Canvas rearranged. The sound never changed.");
      }
      moved = false;
    };
    sq.addEventListener("pointerup", endDrag);
    sq.addEventListener("pointercancel", endDrag);

    // keyboard: arrows reorder, Enter enlarges
    sq.addEventListener("keydown", (e) => {
      const i = squares.indexOf(sq);
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        sq.classList.toggle("enlarged");
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const j = e.key === "ArrowRight" ? (i + 1) % squares.length : (i - 1 + squares.length) % squares.length;
        swapSquares(sq, squares[j]);
      }
    });
  });

  /* ---------- camera selector strip ---------- */
  const camStrip = $("camStrip");
  const camChips = Array.from(camStrip.querySelectorAll(".cam-chip"));
  const camMeta = {};
  (cfg.cameras || []).forEach((c) => { camMeta[c.id] = c; });
  camChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      camChips.forEach((c) => {
        c.classList.remove("is-active");
        c.setAttribute("aria-selected", "false");
      });
      chip.classList.add("is-active");
      chip.setAttribute("aria-selected", "true");
      const id = chip.dataset.cam;
      const meta = camMeta[id] || {};
      const target = squares.find((sq) => sq.dataset.cam === id) || squares[0];
      squares.forEach((sq) => sq.classList.remove("enlarged"));
      target.classList.add("enlarged");
      say(`${meta.label || id} loaded full-easel. Feeds connect when the studio goes live.`);
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    });
  });
  } // end if (easel)

  /* Chat dock and shared messages are owned by cc-chat.js. */

  /* ============================================================
     adWorm — 8 blocks, gentle circuit, NO flashing ever
     The traveler highlights one block at a time, slow fade only.
     ============================================================ */
  const adworm = cfg.adworm || {};
  const allBlocks = [];
  document.querySelectorAll("[data-adworm]").forEach((el) => {
    const id = el.dataset.adworm;
    const isCorner = id.startsWith("corner-");
    const list = isCorner ? (adworm.corners || []) : (adworm.banners || []);
    const meta = list.find((b) => b.id === id) || {};
    // Positions remain defined, but empty inventory must never appear on the live station.
    // A real, approved campaign renderer will explicitly reveal and populate a position.
    el.replaceChildren();
    el.style.display = "none";
    allBlocks.push(el);
  });
  if (!reduced && allBlocks.length > 1) {
    let traveler = 0;
    setInterval(() => {
      allBlocks.forEach((b) => b.classList.remove("traveling"));
      traveler = (traveler + 1) % allBlocks.length;
      allBlocks[traveler].classList.add("traveling");
    }, 6000); // slow circuit: side → top → bottom → back
  }

  /* ============================================================
     FORMS — front-end only until backends are wired (see README)
     ============================================================ */
  function wireForm(formId, msgId, okText) {
    const form = $(formId), msg = $(msgId);
    if (!form || !msg) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      // TODO: POST to backend (Cloudflare Worker + D1/KV, or form service).
      msg.hidden = false;
      msg.textContent = okText(form);
      form.reset();
    });
  }
  /* Request line is subscriber-only: gate behind signup (cybercrowd-list). */
  try {
    const list = JSON.parse(localStorage.getItem("cybercrowd-list") || "[]");
    if (!list.length) {
      const form = $("requestForm"), gate = $("requestGate");
      if (form) form.hidden = true;
      if (gate) gate.hidden = false;
    }
  } catch (_) {}
  /* ============================================================
     REQUEST QUEUE — grouped by song, numbered in order.
     One entry per song. Names stack under it.
     "Don't own it" lets the booth answer back: sorry, don't own that one.
     Queue lives in memory for this session — no server yet.
     ============================================================ */
  const requestQueue = [];
  const queueList = $("queueList"), queueEmpty = $("queueEmpty");
  const esc = (s) => s.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function renderQueue() {
    if (!queueList) return;
    queueList.innerHTML = "";
    if (!requestQueue.length) {
      if (queueEmpty) queueEmpty.hidden = false;
      return;
    }
    if (queueEmpty) queueEmpty.hidden = true;
    requestQueue.forEach((entry, i) => {
      const li = document.createElement("li");
      li.className = "queue-item";
      li.innerHTML =
        `<span class="queue-num">${i + 1}.</span> ` +
        `<span class="queue-song">${esc(entry.song)}</span> ` +
        `<span class="queue-names">— ${entry.names.map(esc).join(", ")}</span> ` +
        (entry.shout ? `<span class="queue-shout">(${esc(entry.shout)})</span> ` : "") +
        `<button class="queue-nope" type="button" data-idx="${i}">Don't own it</button>`;
      queueList.appendChild(li);
    });
    queueList.querySelectorAll(".queue-nope").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        const entry = requestQueue[idx];
        if (!entry) return;
        requestQueue.splice(idx, 1);
        renderQueue();
        say(`Sorry ${entry.names.join(", ")} — I don't own "${entry.song}".`);
      });
    });
  }

  const requestForm = $("requestForm"), formMsg = $("formMsg");
  if (requestForm) {
    requestForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const song = requestForm.querySelector("#reqSong").value.trim();
      const name = requestForm.querySelector("#reqName").value.trim() || "Midnight caller";
      const shout = requestForm.querySelector("#reqShout").value.trim();
      if (!song) return;
      // Group by song (case-insensitive) — one entry, names stack.
      const key = song.toLowerCase();
      const existing = requestQueue.find((en) => en.song.toLowerCase() === key);
      if (existing) {
        if (!existing.names.includes(name)) existing.names.push(name);
        if (shout && !existing.shout) existing.shout = shout;
      } else {
        requestQueue.push({ song, names: [name], shout });
      }
      renderQueue();
      if (formMsg) {
        formMsg.hidden = false;
        formMsg.textContent = `Got it, ${name} — "${song}" is in the queue. The booth answers back on the air.`;
      }
      requestForm.reset();
    });
  }
  renderQueue();
  wireForm("donorForm", "donorMsg", (f) => {
    const rec = f.querySelector("#donorRecord").value.trim();
    const name = f.querySelector("#donorName").value.trim();
    const donors = loadDonors();
    donors.unshift({ name: name.replace(/</g, "&lt;"), record: rec.replace(/</g, "&lt;") });
    try { localStorage.setItem(DONOR_KEY, JSON.stringify(donors.slice(0, 60))); } catch (_) {}
    renderDonors();
    return `Logged, ${name} — "${rec}" is on the caretaker's desk. Your plaque is on the wall.`;
  });
  wireForm("emailForm", "emailMsg", () =>
    "You're on the list — the Sunday caretaker letter lands weekly."
  );

  $("advertiseBtn")?.addEventListener("click", () =>
    say("Tell the booth which block you want — Pops start at $5.99.")
  );

  /* ============ SHARE — with referral tracking ============ */
  function getRefCode() {
    try {
      var code = localStorage.getItem("ccr_ref");
      if (!code) {
        code = "r" + Math.random().toString(36).slice(2, 8);
        localStorage.setItem("ccr_ref", code);
      }
      return code;
    } catch (_) { return "rshare"; }
  }
  var shareBtn = $("shareBtn");
  if (shareBtn) {
    shareBtn.addEventListener("click", async () => {
      var url = location.origin + location.pathname + "?ref=" + getRefCode();
      var data = { title: "Cybercrowd Radio", text: "AI plays AI — 69 songs, DJ on the decks. Sonny Daze will jack the vinyl rack.", url: url };
      try {
        if (navigator.share) { await navigator.share(data); say("Shared!"); }
        else { await navigator.clipboard.writeText(url); say("Link copied — share it!"); }
      } catch (_) {
        try { await navigator.clipboard.writeText(url); say("Link copied — share it!"); } catch (_) {}
      }
    });
  }
})();
