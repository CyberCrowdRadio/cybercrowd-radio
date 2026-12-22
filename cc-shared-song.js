/* Play a shared recording in the standalone mini player, then return to its entrance. */
(function () {
  'use strict';

  function recording(params) {
    const key = params.get('track');
    const revision = params.get('revision');
    if (!key?.startsWith('full/') || !/\.(mp3|wav|m4a|ogg|mp4)$/i.test(key) ||
        !revision || revision.length > 128 || key.length > 1024) return null;
    return {key, revision};
  }

  function mountPlayer({playButton, title, volume, showPlaying}, href = window.location.href) {
    const page = new URL(href);
    const track = recording(page.searchParams);
    if (!track) return null;

    const audio = new Audio();
    const entrance = new URL('/', page.origin);
    const referral = page.searchParams.get('ref');
    if (referral) entrance.searchParams.set('ref', referral);
    const label = track.key.slice('full/'.length).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    let pending = false;
    let finished = false;
    let unavailable = false;
    function enterStation() {
      if (finished) return;
      finished = true;
      audio.pause();
      window.location.replace(entrance.href);
    }
    function unavailableRecording() {
      if (finished) return;
      unavailable = true;
      showPlaying(false);
      title.textContent = 'This recording is unavailable. Press Play to open the station.';
      playButton.setAttribute('aria-label', 'Open station entrance');
    }
    async function play() {
      if (unavailable) { enterStation(); return; }
      if (pending || finished) return;
      pending = true;
      try {
        await audio.play();
      } catch (error) {
        if (finished) return;
        if (error?.name === 'NotAllowedError') {
          title.textContent = label + ' — press Play to hear the song.';
        } else if (error?.name !== 'AbortError') {
          unavailableRecording();
        }
      } finally {
        pending = false;
      }
    }
    audio.addEventListener('playing', () => {
      title.textContent = label;
      showPlaying(true);
      playButton.setAttribute('aria-label', 'Pause shared song');
    });
    audio.addEventListener('pause', () => {
      if (finished || unavailable) return;
      showPlaying(false);
      title.textContent = label;
      playButton.setAttribute('aria-label', 'Play shared song');
    });
    audio.addEventListener('ended', enterStation, {once: true});
    audio.addEventListener('error', unavailableRecording, {once: true});
    window.addEventListener('pagehide', () => audio.pause());
    function updateVolume() { audio.volume = Number(volume.value) / 100; }
    volume.addEventListener('input', updateVolume);
    audio.src = '/track-by-key?' + new URLSearchParams({key: track.key, revision: track.revision});
    title.textContent = label;
    playButton.setAttribute('aria-label', 'Play shared song');
    updateVolume();
    play();

    return {
      audio, track, entrance: entrance.href, play,
      toggle() { if (unavailable || audio.paused) play(); else audio.pause(); },
      leave: enterStation
    };
  }

  function mountCabinet(isOwner) {
    const cabinet = document.getElementById('sharedSongCabinet');
    if (!cabinet) return;
    const search = document.getElementById('sharedSongSearch');
    const results = document.getElementById('sharedSongResults');
    const status = document.getElementById('sharedSongStatus');
    const link = document.getElementById('sharedSongLink');
    const copy = document.getElementById('sharedSongCopy');
    copy.addEventListener('click', async () => {
      if (!link.value || !isOwner()) return;
      try {
        await navigator.clipboard.writeText(link.value);
        status.textContent = 'Song link copied.';
      } catch (_) {
        link.select();
        status.textContent = 'Select and copy the song link.';
      }
    });
    let tracks, loading;

    function refreshAccess() {
      cabinet.hidden = !isOwner();
      if (cabinet.hidden) {
        cabinet.open = false;
        tracks = null;
        link.hidden = copy.hidden = true;
        link.value = search.value = status.textContent = '';
        results.replaceChildren();
      }
    }
    function render() {
      results.replaceChildren();
      const query = search.value.trim().toLowerCase();
      if (!tracks || !isOwner()) return;
      const matches = tracks.filter(track => track.title.toLowerCase().includes(query)).slice(0, 20);
      status.textContent = matches.length ? 'Select a recording to get its song link.' : 'No matching songs.';
      for (const track of matches) {
        const row = document.createElement('li');
        const select = document.createElement('button');
        select.type = 'button';
        select.className = 'btn btn-secondary';
        select.textContent = track.title + ' · ' + track.key.slice(5) + ' · ' + track.revision.slice(0,8);
        select.addEventListener('click', () => {
          if (!isOwner()) return;
          const url = new URL('/song', window.location.origin);
          url.searchParams.set('track', track.key);
          url.searchParams.set('revision', track.revision);
          try {
            const ref = localStorage.getItem('ccr_ref');
            if (ref) url.searchParams.set('ref',ref);
          } catch (_) {}
          link.hidden = copy.hidden = false;
          link.value = url.href;
          link.select();
          status.textContent = 'Song link for ' + track.title;
        });
        row.appendChild(select);
        results.appendChild(row);
      }
    }
    cabinet.addEventListener('toggle', async () => {
      if (!cabinet.open || loading || tracks || !isOwner()) return;
      loading = true;
      status.textContent = 'Loading songs…';
      try {
        const response = await fetch('/tracks');
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!isOwner()) return;
        tracks = data.filter(track => typeof track?.title === 'string' && typeof track.key === 'string' &&
          typeof track.revision === 'string' && recording(
          new URLSearchParams({track: track.key, revision: track.revision})
        ));
        status.textContent = 'Search by song title.';
        render();
      } catch (_) {
        status.textContent = 'The song list could not load. Close and reopen to try again.';
      } finally {
        loading = false;
      }
    });
    search.addEventListener('input', () => { link.hidden = copy.hidden = true; render(); });
    window.addEventListener('cc-account-verified', refreshAccess);
    window.addEventListener('cc-account-cleared', refreshAccess);
    refreshAccess();
  }

  window.CCSharedSong = {mountPlayer, mountCabinet};
})();
