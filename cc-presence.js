/* cc-presence.js — Live listener count via Firebase. 2026-10-18.
 * James: "I want to see 2 people listening now or 55,000000"
 *
 * Each listener's app writes presence/{uid} with a timestamp.
 * We count active signed-in stage names once; anonymous connections separately.
 * Only a listener-started receiver that actually begins playing registers.
 * Presence auto-cleans on disconnect via onDisconnect().remove().
 *
 * REQUIRES: Firebase Realtime Database. Config in window.STATION_CONFIG.firebaseConfig.
 *
 * DOES: count live listeners, display the number, log peaks.
 * DOES NOT: track who specifically is listening (privacy).
 * Owner roster may read these keys; public count still number only.
 */

(function () {
  "use strict";
  if (window.CCPresence) return;

  var db = null;
  var presenceRef = null;
  var myRef = null;
  var countEl = null;
  var initialized = false;
  var uid = null;
  var listening = false;
  var listenerIntent = false;
  var observedAudio = null;
  var lastPresence = Object.create(null);

  // Presence keys identify this page connection, never the member's stage name.
  // A fresh key per load prevents one tab's disconnect from removing another.
  var connectionId = null;
  function getUid() {
    if (connectionId) return connectionId;
    var bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
      connectionId = 'u_' + Array.prototype.map.call(bytes, function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    } else {
      connectionId = 'u_' + Date.now().toString(36) + '_' +
        Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    }
    return connectionId;
  }
  function formatCount(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return '' + n;
  }

  // Shared identity aggregation for both the counter and the welcome roster.
  // Stage names are the existing public, unique account labels. Connection
  // IDs remain independent so closing one tab cannot delete another.
  function activeListeners(data, now) {
    now = typeof now === 'number' ? now : Date.now();
    var cutoff = now - 90000;
    var unique = Object.create(null);
    if (data && typeof data === 'object') {
      Object.keys(data).forEach(function(key) {
        var val = data[key];
        if (!val || typeof val !== 'object') return;
        var t = Number(val.t);
        if (!Number.isFinite(t) || t <= cutoff || t > now + 30000) return;
        var name = typeof val.stageName === 'string' ? val.stageName.trim() : '';
        var verified = val.v === 2 && val.hasAccount === 1 && !!name &&
          name.toLowerCase() !== 'guest';
        var group = verified ? 'account:' + name.toLowerCase() : 'guest:' + key;
        var existing = unique[group];
        if (!existing || t > existing.t) {
          unique[group] = {key: group, name: verified ? name : 'Guest', verified: verified, t: t};
        }
      });
    }
    return Object.keys(unique).map(function(key) { return unique[key]; });
  }

  function refreshCount() {
    updateDisplay(activeListeners(lastPresence).length);
  }

  function updateDisplay(count) {
    if (!countEl) {
      countEl = document.getElementById('listenerCount');
    }
    if (countEl) {
      countEl.textContent = formatCount(count);
    }
    // Also update any element with data-listener-count
    try {
      var els = document.querySelectorAll('[data-listener-count]');
      for (var i = 0; i < els.length; i++) {
        els[i].textContent = formatCount(count);
      }
    } catch (e) {}
  }

  function identityMetadata() {
    var account = window.CCAccount;
    var verified = !!(account && account.verified === true && account.stageName);
    return { t: Date.now(), v: 2, stageName: verified ? account.stageName : 'guest', hasAccount: verified ? 1 : 0 };
  }

  var connected = false;
  var active = true;
  var registered = false;
  var generation = 0;

  function publish() {
    if (listening && active && connected && registered) {
      myRef.set(identityMetadata()).catch(function () {
        console.warn('[CCPresence] Heartbeat failed');
      });
    }
  }

  function registerConnection() {
    var attempt = ++generation;
    registered = false;
    if (!listening || !active || !connected || !myRef) return;
    myRef.onDisconnect().remove().then(function () {
      if (attempt !== generation) return;
      registered = true;
      publish();
    }).catch(function () {
      console.warn('[CCPresence] Could not register disconnect cleanup');
    });
  }

  // Observe the existing receiver only. No Audio construction, play() calls,
  // mode changes or authentication are performed by presence.
  function startListening() {
    if (listening || !listenerIntent || !active) return;
    listening = true;
    if (initialized) registerConnection();
    else init();
  }

  function observeReceiver() {
    if (!listenerIntent || !active || listening) return;
    var player = window.CCPlayerAudio;
    if (!player) return;
    if (player !== observedAudio) {
      observedAudio = player;
      player.addEventListener('playing', function() {
        if (window.CCPlayerAudio === player) startListening();
      });
    }
    if (!player.paused && !player.ended && player.readyState >= 2) startListening();
  }

  function listenerStartIntent() {
    listenerIntent = true;
    init();
    observeReceiver();
  }

  function init() {
    // A sign-in updates the existing connection's display metadata.
    // It must not create a second presence record or replace the connection key.
    if (initialized) {
      publish();
      return;
    }
    if (typeof firebase === 'undefined') {
      console.warn('[CCPresence] Firebase SDK not loaded');
      return;
    }
    var cfg = (window.STATION_CONFIG && window.STATION_CONFIG.firebaseConfig) || window.CC_FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey) {
      console.warn('[CCPresence] No Firebase config');
      return;
    }

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(cfg);
      }
      db = firebase.database();
    } catch (e) {
      console.warn('[CCPresence] Firebase init failed', e);
      return;
    }

    uid = getUid();
    presenceRef = db.ref('presence');
    myRef = presenceRef.child(uid);

    db.ref('.info/connected').on('value', function (snap) {
      connected = snap.val() === true;
      registerConnection();
    });
    window.addEventListener('pagehide', function () {
      active = false;
      registerConnection();
      if (connected && listening) myRef.remove().catch(function () {
        // The server-side disconnect handler also covers a closing page.
      });
    });
    window.addEventListener('pageshow', function () {
      if (active) return;
      active = true;
      registerConnection();
    });
    setInterval(function () {
      refreshCount();
      if (!listening) return;
      if (registered) publish();
      else if (active && connected) registerConnection();
    }, 30000);

    // Read-only listener count is available before ENTER; no presence is
    // written until successful playback after a human start action.
    presenceRef.on('value', function (snap) {
      lastPresence = snap.val() || Object.create(null);
      refreshCount();
    });

    initialized = true;
    console.log('[CCPresence] Listening as ' + uid);
  }

  // The landing page dispatches this event only after the ENTER click.
  document.addEventListener('cc-station-entered', listenerStartIntent);
  // A direct station visitor can start the existing player explicitly.
  document.addEventListener('click', function(event) {
    if (event.target && event.target.closest && event.target.closest('#playBtn')) {
      listenerStartIntent();
    }
  });
  // Handle an asynchronously attached receiver without creating one.
  document.addEventListener('cc-station-source-change', observeReceiver);
  
  // Auto-init the read-only count on DOM ready.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // Delay slightly to let Firebase SDK load
    setTimeout(init, 1000);
  }

  window.CCPresence = {
    init: init,
    getUid: getUid,
    activeListeners: activeListeners
  };
})();
