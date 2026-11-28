import { NekoClient, mount } from '@m1k1o/neko';
import { createAudioHandoff } from './audio-handoff.mjs';

const endpoint = new URL('/neko/', location.href).href;
let pane;

function button(text, onClick) {
  const result = document.createElement('button');
  result.type = 'button';
  result.textContent = text;
  result.addEventListener('click', onClick);
  return result;
}

function sendKey(client, keysym, down) {
  client.send(down ? 'control/keydown' : 'control/keyup', {keysym});
}

function navigate(client, href) {
  // Use the same ordered WebSocket for the browser shortcut, paste and Return.
  sendKey(client, 0xffe3, true);
  sendKey(client, 0x006c, true);
  sendKey(client, 0x006c, false);
  sendKey(client, 0xffe3, false);
  client.paste(href);
  sendKey(client, 0xff0d, true);
  sendKey(client, 0xff0d, false);
}

function open(href, container) {
  close();
  const client = new NekoClient({autoplay: true});
  const handoff = createAudioHandoff(active => window.CCEQEngine?.setExternalAudioActive(active));
  const controls = document.createElement('div');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const stage = document.createElement('div');
  stage.className = 'cc-browser-stage';
  const root = document.createElement('section');
  root.className = 'cc-browser-pane';
  root.append(controls, status, stage);
  container.append(root);
  const unmount = mount(client, stage);
  let context, analyser, audioSource, audioTrack, interval, deadline;
  let navigated = false;
  let controlRequested = false;
  let connected = false;

  const session = {dispose() {
    unsubscribe();
    clearTimeout(deadline);
    clearInterval(interval);
    handoff.stop();
    audioSource?.disconnect();
    context?.close().catch(() => {});
    unmount();
    client.disconnect();
    root.closest('dialog')?.classList.remove('cc-browser-expanded');
    root.remove();
  }};
  pane = session;

  controls.append(button('Enable browser sound', async () => {
    try {
      context ||= new AudioContext();
      await context.resume();
      if (pane !== session) return;
      client.unmute();
      await client.play();
      if (pane !== session) return;
      clearInterval(interval);
      interval = setInterval(() => {
        const video = client.transport.element;
        const track = video?.srcObject?.getAudioTracks()?.[0];
        if (track !== audioTrack) {
          audioSource?.disconnect();
          audioSource = analyser = null;
          audioTrack = track;
          if (track?.readyState === 'live') {
            audioSource = context.createMediaStreamSource(new MediaStream([track]));
            analyser = context.createAnalyser();
            analyser.fftSize = 1024;
            audioSource.connect(analyser);
          }
        }
        const audible = Boolean(analyser && context.state === 'running' && track?.readyState === 'live'
          && video && !video.paused && !video.muted && video.volume > 0);
        let power = 0;
        if (audible) {
          analyser.getFloatTimeDomainData(samples);
          for (const sample of samples) power += sample * sample;
        }
        handoff.sample(Math.sqrt(power / samples.length), audible, performance.now());
      }, 75);
      status.textContent = 'Browser sound enabled.';
    } catch {
      handoff.stop();
      if (pane === session) status.textContent = 'Tap Enable browser sound again once the browser has loaded.';
    }
  }), button('Expand', async () => {
    const dialog = root.closest('dialog');
    if (!dialog) return;
    if (dialog.requestFullscreen && !document.fullscreenElement) {
      try {await dialog.requestFullscreen(); return;} catch {}
    }
    if (document.fullscreenElement === dialog) await document.exitFullscreen();
    else dialog.classList.toggle('cc-browser-expanded');
  }));
  const samples = new Float32Array(1024);

  const unsubscribe = client.store.subscribe(state => {
    if (pane !== session) return;
    if (state.connection.status === 'connected' && state.video.playable) {
      if (!controlRequested) {
        controlRequested = true;
        client.request();
      }
      if (!navigated && client.controlling) {
        navigated = true;
        clearTimeout(deadline);
        navigate(client, href);
        status.textContent = 'Browser connected.';
      }
    } else {
      handoff.stop();
      controlRequested = false;
    }
  });

  function connect() {
    if (connected || pane !== session) return;
    connected = true;
    status.textContent = 'Connecting to browser…';
    client.connect();
    deadline = setTimeout(() => {
      if (!navigated) status.textContent = 'The browser did not respond. Close the pane and try again.';
    }, 20000);
  }

  client.setUrl(endpoint);
  status.textContent = 'Checking browser session…';
  client.authenticate().then(connect).catch(() => {
    if (pane !== session) return;
    const login = document.createElement('form');
    const password = document.createElement('input');
    password.type = 'password';
    password.autocomplete = 'current-password';
    password.required = true;
    password.setAttribute('aria-label', 'Test browser password');
    const submit = document.createElement('button');
    submit.textContent = 'Connect browser';
    login.append(password, submit);
    login.addEventListener('submit', async event => {
      event.preventDefault();
      const value = password.value;
      password.value = '';
      submit.disabled = true;
      try {
        await client.login('admin', value);
        if (pane === session) {
          login.remove();
          connect();
        }
      } catch {
        if (pane === session) status.textContent = 'Could not connect. Check the browser password and try again.';
      } finally {
        submit.disabled = false;
      }
    });
    status.textContent = 'Connect to the private test browser.';
    root.insertBefore(login, stage);
  });
}

function close() {
  const previous = pane;
  pane = null;
  previous?.dispose();
}

window.CCBrowserPilot = {open, close};
