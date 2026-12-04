/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-source-posts.js
Movements: Publish, discover, play and share CyberCrowd originals in the Channels rotator.
Purpose: Give each post a permanent CyberCrowd destination.
Does NOT: Submit anything to a third-party account without the creator's action.
*/
(function () {
  'use strict';
  const el = name => document.getElementById(name);
  const panel = el('sourcePosts');
  const open = el('sourcePostsOpen');
  const status = el('sourcePostsStatus');
  const feed = el('sourcePostFeed');
  const detail = el('sourcePostDetail');
  const list = el('sourcePostList');
  const more = el('sourcePostMore');
  const search = el('sourcePostQuery');
  const form = el('sourcePostForm');
  const compose = el('sourcePostsCompose');
  const signIn = el('sourcePostSignIn');
  const kind = el('sourcePostKind');
  const mediaUrl = el('sourcePostMediaUrl');
  const publish = el('sourcePostPublish');
  const publishStatus = el('sourcePostPublishStatus');
  const play = el('sourcePostPlay');
  const end = el('sourcePostEnd');
  const mediaStatus = el('sourcePostLiveStatus');
  const share = el('sourcePostShare');
  const shareStatus = el('sourcePostShareStatus');
  const api = '/api/source-posts';
  const feedUrl = '/channels#sourcePosts';
  let screen = 0;
  let cursor;
  let onAir = false;
  let query = '';
  let selected;
  let media;
  let pausedRadio;
  let pendingId;

  function session() {
    try { return localStorage.getItem('ccr-session'); }
    catch { return null; }
  }

  async function request(path, options = {}) {
    const { authenticated, ...fetchOptions } = options;
    if (authenticated) fetchOptions.headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session() || '') };
    const response = await fetch(path, { ...fetchOptions, cache: 'no-store' });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw Object.assign(new Error(body?.error || 'Could not reach CyberCrowd posts. Try again.'), { status: response.status });
    return body;
  }

  function postPath(id) { return '/post/' + id; }

  function showPanel() {
    panel.hidden = false;
    open.setAttribute('aria-expanded', 'true');
  }

  function focusPanel(target) {
    target.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
  }

  function restoreRadio() {
    const radio = pausedRadio;
    pausedRadio = null;
    if (radio?.isConnected && radio.paused) radio.play().catch(() => {});
  }

  function releaseMedia() {
    const player = media;
    media = null;
    if (player) {
      if (player instanceof HTMLMediaElement) {
        player.pause();
        player.removeAttribute('src');
        player.load();
      }
      player.remove();
    }
    restoreRadio();
  }

  function showFeed(focus = true) {
    screen++;
    selected = null;
    releaseMedia();
    showPanel();
    detail.hidden = true;
    feed.hidden = false;
    if (focus) focusPanel(el('sourcePostsTitle'));
    return loadFeed(true);
  }

  async function loadFeed(reset) {
    const view = ++screen;
    if (reset) {
      cursor = null;
      list.replaceChildren();
    }
    more.disabled = true;
    more.hidden = true;
    status.textContent = 'Loading posts…';
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (onAir) params.set('onAir', '1');
    if (cursor) params.set('cursor', cursor);
    try {
      const result = await request(api + '?' + params);
      if (view !== screen) return;
      for (const post of result.posts) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = postPath(post.id);
        link.textContent = post.title;
        const author = document.createElement('p');
        author.textContent = post.author + (post.live ? (post.endedAt ? ' · Broadcast ended' : ' · Live announced') : '');
        row.append(link, author);
        list.append(row);
      }
      cursor = result.cursor;
      more.hidden = !cursor;
      more.textContent = 'Load more posts';
      status.textContent = list.childElementCount ? '' : cursor ? 'No matches in this group of posts. Load more to continue.' : 'No posts found.';
    } catch (error) {
      if (view !== screen) return;
      more.textContent = 'Retry';
      more.hidden = false;
      status.textContent = error.message;
    } finally {
      if (view === screen) more.disabled = false;
    }
  }

  function paintPost(post) {
    selected = post;
    el('sourcePostDirectTitle').textContent = post.title;
    el('sourcePostDirectAuthor').textContent = post.author;
    el('sourcePostDirectText').textContent = post.text;
    mediaStatus.textContent = post.endedAt ? 'This broadcast has ended.' : post.live ? 'Live announced by the creator.' : '';
    play.hidden = !post.mediaUrl;
    play.textContent = post.live ? (post.mediaType === 'audio' ? 'Listen live' : 'Watch live') : 'Play';
    end.hidden = true;
    const link = new URL(postPath(post.id), location.origin).href;
    const message = post.live && !post.endedAt ? `${post.author} is live on CyberCrowd: ${post.title}` : post.title;
    el('sourcePostFacebook').href = 'https://www.facebook.com/sharer/sharer.php?' + new URLSearchParams({ u: link });
    el('sourcePostX').href = 'https://twitter.com/intent/tweet?' + new URLSearchParams({ url: link, text: message.slice(0, 120) });
    el('sourcePostNative').hidden = typeof navigator.share !== 'function';
    shareStatus.textContent = '';
    share.hidden = false;
  }

  async function showPost(id, knownPost) {
    const view = ++screen;
    releaseMedia();
    showPanel();
    selected = null;
    feed.hidden = true;
    detail.hidden = false;
    share.hidden = end.hidden = play.hidden = true;
    status.textContent = knownPost ? '' : 'Loading post…';
    try {
      const post = knownPost || await request(api + '/' + id);
      if (view !== screen) return;
      paintPost(post);
      status.textContent = '';
      focusPanel(el('sourcePostDirectTitle'));
      if (session() && post.live && !post.endedAt) {
        const management = await request(api + '/' + id, { method: 'POST', authenticated: true }).catch(() => null);
        if (view === screen) end.hidden = !management?.canEnd;
      }
    } catch (error) {
      if (view !== screen) return;
      for (const name of ['sourcePostDirectTitle', 'sourcePostDirectAuthor', 'sourcePostDirectText', 'sourcePostLiveStatus']) el(name).textContent = '';
      status.textContent = error.message;
      focusPanel(el('sourcePostsTitle'));
    }
  }

  function goToPost(id, post) {
    history.pushState(null, '', postPath(id));
    showPost(id, post);
  }

  function closePanel() {
    screen++;
    selected = null;
    releaseMedia();
    panel.hidden = true;
    open.setAttribute('aria-expanded', 'false');
  }

  function route(focus) {
    const id = /^\/post\/([^/]+)$/.exec(location.pathname)?.[1];
    if (id) return showPost(id);
    if (location.hash === '#sourcePosts') return showFeed(focus);
    closePanel();
  }

  open.addEventListener('click', () => {
    if (location.hash !== '#sourcePosts') history.pushState(null, '', feedUrl);
    showFeed();
  });
  el('sourcePostsClose').addEventListener('click', () => {
    history.pushState(null, '', '/channels');
    closePanel();
    open.focus();
  });
  el('sourcePostListBack').addEventListener('click', () => {
    history.pushState(null, '', feedUrl);
    showFeed();
  });
  list.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goToPost(new URL(link.href).pathname.split('/').at(-1));
  });
  window.addEventListener('popstate', () => route(true));
  window.addEventListener('pagehide', releaseMedia);
  more.addEventListener('click', () => loadFeed(false));
  el('sourcePostSearch').addEventListener('submit', event => {
    event.preventDefault();
    query = search.value.trim();
    loadFeed(true);
  });
  function setOnAir(value) {
    onAir = value;
    el('sourcePostsAll').setAttribute('aria-pressed', String(!value));
    el('sourcePostsOnAir').setAttribute('aria-pressed', String(value));
    loadFeed(true);
  }
  el('sourcePostsAll').addEventListener('click', () => setOnAir(false));
  el('sourcePostsOnAir').addEventListener('click', () => setOnAir(true));

  function startComposer() {
    const signedIn = Boolean(session());
    form.hidden = !signedIn;
    signIn.hidden = signedIn;
    signIn.href = '/signin.html?return=posts' + (kind.value === 'live' ? '&kind=live' : '');
    compose.setAttribute('aria-expanded', String(signedIn));
    (signedIn ? el('sourcePostTitle') : signIn).focus();
  }

  function syncComposer() {
    const live = kind.value === 'live';
    mediaUrl.required = live;
    el('sourcePostMediaLabel').textContent = live ? 'Public HTTPS live stream URL' : 'Public HTTPS audio or video URL (optional)';
    el('sourcePostLiveHelp').hidden = !live;
  }

  compose.addEventListener('click', startComposer);
  kind.addEventListener('change', syncComposer);
  form.addEventListener('input', () => { pendingId = null; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (publish.disabled) return;
    const publishingFrom = screen;
    publish.disabled = true;
    publishStatus.textContent = 'Publishing on CyberCrowd…';
    const post = {
      id: pendingId ||= Date.now() + '-' + crypto.randomUUID(),
      title: el('sourcePostTitle').value,
      text: el('sourcePostText').value,
      live: kind.value === 'live',
      mediaUrl: mediaUrl.value.trim(),
      mediaType: el('sourcePostMediaType').value,
    };
    try {
      const published = await request(api, { method: 'POST', authenticated: true, body: JSON.stringify(post) });
      if (pendingId === post.id) {
        pendingId = null;
        form.reset();
        form.hidden = true;
        compose.setAttribute('aria-expanded', 'false');
        syncComposer();
      }
      publishStatus.textContent = '';
      if (publishingFrom === screen) goToPost(published.id, published);
    } catch (error) {
      publishStatus.textContent = error.message;
      if (error.status === 401) signIn.hidden = false;
      if (error.status === 400) pendingId = null;
    } finally {
      publish.disabled = false;
    }
  });

  play.addEventListener('click', async () => {
    if (!selected?.mediaUrl) return;
    if (media instanceof HTMLIFrameElement) {
      releaseMedia();
      play.textContent = selected.live ? 'Watch live' : 'Play';
      mediaStatus.textContent = '';
      return;
    }
    if (media) return;
    const post = selected;
    if (post.mediaType === 'video') {
      let url;
      try { url = new URL(post.mediaUrl); } catch {}
      let id = null;
      if (url?.protocol === 'https:' && !url.username && !url.password) {
        if (url.hostname === 'youtu.be') id = url.pathname.split('/')[1];
        else if (['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)) {
          id = url.pathname === '/watch' ? url.searchParams.get('v') :
            /^\/(shorts|live|embed)\//.test(url.pathname) ? url.pathname.split('/')[2] : null;
        }
      }
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) {
        const frame = document.createElement('iframe');
        frame.title = post.title;
        frame.src = 'https://www.youtube-nocookie.com/embed/' + id;
        frame.allow = 'encrypted-media; fullscreen; picture-in-picture';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.style.cssText = 'display:block;width:100%;aspect-ratio:16/9;min-height:200px;border:0;background:#000';
        media = frame;
        play.hidden = false;
        play.textContent = 'Close video';
        mediaStatus.textContent = 'Press play in the video. Use Radio Disconnect if you prefer video audio only. Some videos prohibit embedding.';
        el('sourcePostMedia').append(frame);
        return;
      }
    }
    const player = document.createElement(post.mediaType);
    player.controls = true;
    player.preload = 'none';
    if (post.mediaType === 'video') player.playsInline = true;
    player.src = post.mediaUrl;
    media = player;
    play.hidden = true;
    mediaStatus.textContent = 'Connecting…';
    el('sourcePostMedia').append(player);
    let connected = false;
    player.addEventListener('play', () => {
      const radio = document.querySelector('audio[data-cc-player]');
      if (radio && !radio.paused && media === player) {
        pausedRadio = radio;
        radio.pause();
      }
    });
    player.addEventListener('playing', () => {
      if (media !== player) return;
      connected = true;
      mediaStatus.textContent = post.live ? 'Playing the live stream.' : '';
    });
    player.addEventListener('pause', () => {
      if (media === player && connected) restoreRadio();
    });
    function finish(message) {
      if (media !== player) return;
      releaseMedia();
      play.hidden = false;
      mediaStatus.textContent = message;
    }
    player.addEventListener('error', () => finish('This media could not play. Check the stream and try again.'));
    player.addEventListener('ended', () => finish(post.live ? 'The stream disconnected.' : 'Playback ended.'));
    try { await player.play(); }
    catch { finish('This media could not play. Check the stream and try again.'); }
  });

  document.addEventListener('play', event => {
    if (event.target.matches?.('audio[data-cc-player]') && media instanceof HTMLMediaElement && !media.paused) media.pause();
  }, true);

  end.addEventListener('click', async () => {
    if (!selected || end.disabled) return;
    const view = screen;
    end.disabled = true;
    try {
      const updated = await request(api + '/' + selected.id, { method: 'PATCH', authenticated: true });
      if (view === screen) {
        releaseMedia();
        paintPost(updated);
      }
    } catch (error) {
      if (view === screen) mediaStatus.textContent = error.message;
    } finally {
      end.disabled = false;
    }
  });

  function sharedUrl() { return new URL(postPath(selected.id), location.origin).href; }

  el('sourcePostNative').addEventListener('click', async () => {
    if (!selected) return;
    try { await navigator.share({ title: selected.title, url: sharedUrl() }); }
    catch (error) { if (error.name !== 'AbortError') shareStatus.textContent = 'Could not open sharing. Try Copy post link.'; }
  });

  el('sourcePostCopy').addEventListener('click', async () => {
    if (!selected) return;
    const link = sharedUrl();
    try {
      await navigator.clipboard.writeText(link);
      shareStatus.textContent = 'Post link copied.';
    } catch { shareStatus.textContent = link; }
  });

  route(false);
  const composeMode = new URLSearchParams(location.search).get('compose');
  if (location.hash === '#sourcePosts' && composeMode) {
    if (composeMode === 'live') kind.value = 'live';
    syncComposer();
    startComposer();
  }
})();
