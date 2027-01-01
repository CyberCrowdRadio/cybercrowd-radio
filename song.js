(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const playButton = el('play');
  const song = window.CCSharedSong.mountPlayer({
    playButton, title: el('title'), volume: el('volume'),
    showPlaying(on) {
      el('disc').style.animationPlayState = on ? 'running' : 'paused';
      playButton.textContent = on ? 'Pause' : 'Play';
    }
  });
  if (!song) {
    el('title').textContent = 'Invalid song link';
    el('current').textContent = 'Ask for a new link to this recording.';
    el('controls').hidden = true;
    el('controls').style.display = 'none';
    return;
  }
  const {audio, track} = song;
  playButton.onclick = song.toggle;
  const signup = new URL('/signup', window.location.origin);
  const ref = new URL(window.location.href).searchParams.get('ref');
  if (ref) signup.searchParams.set('ref', ref);
  el('entrance').href = signup.href;
  const seek = el('seek');
  let cues = [], last = -2;
  function clock(seconds) {
    return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2,'0');
  }
  function update() {
    const t = audio.currentTime;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      seek.disabled = false;
      seek.max = audio.duration;
      seek.value = t;
      el('clock').textContent = clock(t) + ' / ' + clock(audio.duration);
    }
    if (!cues.length || audio.error) return;
    const next = cues.findIndex(c => c[0] > t);
    const i = next < 0 ? cues.length - 1 : next - 1;
    const active = i >= 0 && t < cues[i][1];
    const state = i + '/' + active;
    if (last === state) return;
    last = state;
    el('current').textContent = active ? cues[i][2] : '♫';
    el('next').textContent = cues[i+1]?.[2] || '';
  }
  seek.oninput = () => { audio.currentTime = Number(seek.value); update(); };
  for (const event of ['timeupdate','seeked','loadedmetadata','durationchange']) audio.addEventListener(event,update);
  audio.addEventListener('error', () => {
    el('current').textContent = 'This version could not be loaded.';
    el('next').textContent = '';
    playButton.textContent = 'Enter station';
    seek.disabled = true;
  });
  async function lyrics() {
    const response = await fetch('/station-captions.json',{cache:'no-cache'});
    if (!response.ok) throw Error();
    const record = (await response.json())[track.key];
    if (record?.revision !== track.revision || !record.cues?.length) throw Error();
    cues = record.cues;
    update();
    // Accept edits only when they still match the original timed line.
    const edits = await window.CCAuthority?.ask('/api/caption-corrections',{action:'list',record:track.key});
    if (!edits?.success || !Array.isArray(edits.corrections)) return;
    for (const {index,text,signature} of edits.corrections) {
      if (!Number.isInteger(index) || !cues[index] || typeof text !== 'string') continue;
      const data = new TextEncoder().encode(JSON.stringify(cues[index]));
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',data));
      if (Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('') === signature) cues[index][2] = text;
    }
    last = -2;
    update();
  }
  lyrics().catch(() => {
    if (!audio.error && !cues.length) el('current').textContent = 'Lyrics unavailable for this recording.';
  });
})();
