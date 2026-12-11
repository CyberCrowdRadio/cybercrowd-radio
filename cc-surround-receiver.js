/* Use the existing audio element. Karaoke retains its clock and analysis source. */
(function () {
  'use strict';
  var Hls = window.Hls;
  function attach(audio, streamUrl, config) {
    if (audio.__ccSurroundReceiver) audio.__ccSurroundReceiver.dispose();
    var surround = config && config.surroundUrl;
    if (!surround || streamUrl !== config.surroundForStreamUrl) {
      audio.src = streamUrl;
      return 'stream';
    }
    var state = {wanted: false, failed: false, hls: null, disposed: false};
    function playingRequested() {state.wanted = true;}
    function paused() {state.wanted = false;}
    audio.addEventListener('play', playingRequested);
    audio.addEventListener('pause', paused);
    function fallback() {
      if (state.failed || state.disposed) return;
      state.failed = true;
      var resume = state.wanted;
      if (state.hls) {state.hls.destroy(); state.hls = null;}
      audio.removeEventListener('error', fallback);
      audio.src = streamUrl;
      audio.load();
      if (resume) audio.play().catch(function () {});
    }
    state.dispose = function () {
      state.disposed = true;
      if (state.hls) state.hls.destroy();
      audio.removeEventListener('play', playingRequested);
      audio.removeEventListener('pause', paused);
      audio.removeEventListener('error', fallback);
    };
    audio.__ccSurroundReceiver = state;
    if (audio.canPlayType('application/vnd.apple.mpegurl')) {
      audio.addEventListener('error', fallback);
      audio.src = surround;
      return 'native-hls';
    }
    if (Hls && Hls.isSupported()) {
      try {
        state.hls = new Hls({enableWorker: true, lowLatencyMode: false,
          liveSyncDurationCount: 2, maxBufferLength: 12,
          manifestLoadingMaxRetry: 0, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 1});
        state.hls.on(Hls.Events.ERROR, function (_, data) {if (data.fatal) fallback();});
        state.hls.loadSource(surround);
        state.hls.attachMedia(audio);
        return 'media-source-hls';
      } catch (_) {fallback(); return 'stream';}
    }
    fallback();
    return 'stream';
  }
  window.CCSurroundReceiver = {attach: attach};
})();
