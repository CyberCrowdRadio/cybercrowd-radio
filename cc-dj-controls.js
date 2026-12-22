/* Owner song settings: confirmed server identity, persistent Firebase settings. */
(function () {
  'use strict';
  var endpoint = 'https://radio-authority.cybercrowdradio.workers.dev/api/dj-controls';
  var snapshot = null, busy = false, reading = false;
  function status(text) {
    var el = document.getElementById('djControlStatus');
    if (!el) {
      var button = document.getElementById('fadeBtn');
      if (!button) return;
      el = document.createElement('p'); el.id = 'djControlStatus';
      el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      button.parentNode.insertAdjacentElement('afterend', el);
    }
    el.textContent = text;
  }
  function owner() {
    return window.CCAccount && window.CCAccount.verified === true &&
      window.CCAccount.email === 'cybercrowdradio@gmail.com';
  }
  function render() {
    ['thunder', 'fade', 'protectEnding'].forEach(function (mode) {
      var button = document.getElementById(mode + 'Btn');
      if (!button) return;
      var active = !!(snapshot && snapshot.settings[mode]);
      button.disabled = busy || !snapshot || !owner();
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
      if (mode === 'protectEnding') {
        document.getElementById('endingPanel').hidden = !owner();
        var available = !!(snapshot && snapshot.recordingId);
        button.disabled = button.disabled || !available || reading;
        button.textContent = active ? '✓ Ending protected · Tap to unlock' : 'Protect ending';
        button.style.background = active ? '#22543d' : '#30281e';
        document.getElementById('endingTitle').textContent = snapshot ? snapshot.now.title : 'Waiting for a recording';
        document.getElementById('endingHint').textContent = !available ? 'Waiting for a unique R2 recording.' :
          (active ? 'Full ending. Automatic tail fades blocked.' : 'Ending unlocked. DJ fades allowed.') + ' Applies when next prepared.';
      }
      button.title = snapshot ? ((mode === 'protectEnding' ? 'Ending protection' : mode.toUpperCase()) + ': ' + snapshot.now.title + ' — saved for future plays') : 'Waiting for the current song';
    });
  }
  async function read() {
    if (!owner()) { snapshot = null; render(); return; }
    if (reading || busy) return;
    reading = true; render();
    try {
      var response = await fetch(endpoint, {cache: 'no-store', signal: AbortSignal.timeout(10000)});
      var data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'DJ settings unavailable');
      if (!owner()) return;
      snapshot = data;
    } catch (_) { snapshot = null; status('DJ controls cannot reach the current song/settings.'); }
    finally { reading = false; render(); }
  }
  async function mark(mode) {
    if (busy || !owner() || !snapshot) return false;
    if (mode === 'protectEnding' && (reading || !snapshot.recordingId)) return false;
    var song = snapshot.now, enabled = !snapshot.settings[mode];
    busy = true; render(); status('Saving ' + (mode === 'protectEnding' ? 'Ending protection' : mode.toUpperCase()) + ' for ' + song.title + '…');
    try {
      var session = localStorage.getItem('ccr-session') || '';
      var response = await fetch(endpoint, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({session: session, id: song.id, recordingId: snapshot.recordingId, mode: mode, enabled: enabled}),
        signal: AbortSignal.timeout(15000)});
      var data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Setting was not confirmed');
      if (!owner()) return false;
      snapshot.settings[mode] = enabled;
      status((mode === 'protectEnding' ? 'Ending protection' : mode.toUpperCase()) + (enabled ? ' saved' : ' removed') + ' for ' + song.title + '. Applies when this song is next prepared.');
      return true;
    } catch (error) { status(error.message || 'Setting was not confirmed'); return false; }
    finally { busy = false; render(); read(); }
  }
  function init() {
    ['thunder', 'fade', 'protectEnding'].forEach(function (mode) {
      var button = document.getElementById(mode + 'Btn');
      if (button) button.addEventListener('click', function () { mark(mode); });
    });
    window.addEventListener('cc-account-verified', read);
    window.addEventListener('cc-account-cleared', function () { snapshot = null; status(''); render(); });
    read(); setInterval(read, 5000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
