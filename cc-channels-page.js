/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-channels-page.js
Movements: Give each puzzle ring its own turning position.
Purpose: Browse published destinations inside the Channels console.
Does NOT: Publish drafts or expose an observer's private follows or likes.
*/
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const grid = byId('channelsGrid');
  if (!grid) return;
  const channels = (window.STATION_CONFIG?.channels || []).filter(item => item && secure(item.src));
  const viewer = byId('selectedChannelLink');
  const stage = byId('channelDetails');
  const placeholder = byId('channelEmptyInfo');
  let shownSocial;
  stage.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (link && window.CCSocialViewer?.open(link.href, link)) event.preventDefault();
  });
  function secure(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  function selectChannel(index) {
    shownSocial = null;
    const channel = channels[index];
    byId('selectedChannelName').textContent = channel.name || 'Creator channel';
    byId('selectedChannelDescription').textContent = channel.description || '';
    viewer.href = 'channel-view.html?channel=' + encodeURIComponent(String(channel.id || channel.name));
    const creatorLinks = byId('selectedCreatorLinks');
    const list = creatorLinks.querySelector('ul');
    list.replaceChildren();
    for (const entry of Array.isArray(channel.links) ? channel.links : []) {
      const href = secure(entry?.url);
      if (!href || !entry.label) continue;
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = href;
      link.textContent = entry.label;
      item.append(link);
      list.append(item);
    }
    creatorLinks.hidden = !list.childElementCount;
    placeholder.hidden = true;
    stage.hidden = false;
  }


  const returning = new URLSearchParams(location.search).get('selected');
  const entries = { socials: [], following: [], liked: [], new: [], news: [], attached: [] };
  channels.forEach((channel, index) => {
    const entry = { label: channel.name || 'Creator channel', index };
    entries.new.push(entry);
    if (channel.kind === 'news' || channel.category === 'news') entries.news.push(entry);
    if (channel.attached === true) entries.attached.push(entry);
  });

  for (const ring of grid.querySelectorAll('.lock-ring[data-lane]')) {
    const lane = ring.dataset.lane;
    const items = entries[lane];
    const isSocial = lane === 'socials';
    const turnBack = ring.querySelector('.turn-back');
    const turnNext = ring.querySelector('.turn-next');
    const face = ring.querySelector('.lock-face');
    const title = ring.querySelector('strong').textContent;
    const restored = lane === 'new' && returning
      ? items.findIndex(item => String(channels[item.index].id || channels[item.index].name) === returning) : -1;
    let position = Math.max(0, restored);
    let drag;
    let ignoreUntil = 0;
    let lastTap = -Infinity;
    function paint() {
      const item = items[position];
      const stops = isSocial ? items.length : Math.max(10, items.length);
      const value = item ? item.label : isSocial ? 'Add account' : 'Tap to open';
      const canTurn = stops > 1;
      turnBack.disabled = turnNext.disabled = !canTurn;
      ring.querySelector('.dial-before').textContent = canTurn ? (position + stops - 1) % stops + Number(isSocial) : '';
      ring.querySelector('.dial-after').textContent = canTurn ? (position + 1) % stops + Number(isSocial) : '';
      ring.querySelector('.dial-entry').textContent = value;
      const count = isSocial ? (item ? ', account ' + (position + 1) + ' of ' + stops : '') : ', position ' + position;
      face.setAttribute('aria-label', title + ', ' + value + count);
      face.setAttribute('aria-haspopup',item ? 'false' : 'dialog');
    }
    function turn(step) {
      const stops = isSocial ? items.length : Math.max(10, items.length);
      if (stops <= 1) return;
      position = (position + stops + step) % stops;
      lastTap = -Infinity;
      paint();
      if (face.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        face.animate([{ backgroundPositionX: (step * 21) + 'px' }, { backgroundPositionX: '0px' }], { duration: 220 });
      }
    }
    ring.querySelector('.turn-back').addEventListener('click', () => turn(-1));
    ring.querySelector('.turn-next').addEventListener('click', () => turn(1));
    ring.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? -1 : 1);
    });
    face.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      face.setPointerCapture(event.pointerId);
    });
    face.addEventListener('pointercancel', () => { drag = undefined; });
    face.addEventListener('pointerup', event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag = undefined;
      if (Math.abs(dx) < 28 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      ignoreUntil = performance.now() + 420;
      turn(dx < 0 ? 1 : -1);
    });
    function show(item) {
      viewer.onclick = null;
      if (item.personal) {
        shownSocial = item.href;
        byId('selectedChannelName').textContent = item.label;
        byId('selectedChannelDescription').textContent = item.href;
        byId('selectedCreatorLinks').hidden = true;
        placeholder.hidden = true;
        stage.hidden = false;
      } else selectChannel(item.index);
      viewer.textContent = item.href ? 'Open ' + item.label : 'Enter channel';
      if (item.href) viewer.href = item.href;
      const platform = window.CCSocialViewer?.platformFor(item.href) || (item.personal ? 'Public profile' : null);
      if (!platform) return false;
      viewer.textContent = 'View ' + platform;
      viewer.href = '#social-content-viewer';
      viewer.onclick = event => {
        event.preventDefault();
        window.CCSocialViewer.open(item.href, viewer, platform);
      };
      return window.CCSocialViewer.open(item.href, face, platform);
    }
    face.addEventListener('click', event => {
      const now = performance.now(), item = items[position];
      if (now < ignoreUntil) return;
      if (!item) { openEmpty(); return; }
      const inPage = show(item);
      if (!inPage && (event.detail === 2 || (event.pointerType === 'touch' && now - lastTap < 350))) viewer.click();
      lastTap = now;
    });
    const dialog = byId('ring-prompt');
    const actionLink = byId('ring-action'), note = byId('ring-message'), picker = byId('ring-picker');
    let socialState = 'guest';
    let refreshId = 0;
    function openEmpty() {
      if (isSocial && socialState === 'guest') {
        window.CCSocialViewer?.browse(face);
        return;
      }
      byId('ring-title').textContent = title;
      picker.hidden = true;
      actionLink.hidden = false;
      actionLink.onclick = null;
      if (isSocial) {
        note.textContent = socialState === 'loading' ? 'Checking your accounts…' :
          socialState === 'error' ? 'Your accounts couldn’t be loaded.' :
          socialState === 'expired' ? 'Sign in again to add an account.' : 'Choose a platform.';
        picker.hidden = socialState !== 'ready';
        actionLink.hidden = socialState !== 'error' && socialState !== 'expired';
        actionLink.textContent = socialState === 'expired' ? 'Sign in' : 'Try again';
        actionLink.href = socialState === 'expired' ? 'signin.html?return=uidl#socials' : '#socials';
        if (socialState === 'error') actionLink.onclick = event => {
          event.preventDefault();
          refreshSocials();
        };
      } else {
        const prompts = {
          following:['There’s no followed channel in this position.','Find a service','/service'],
          liked:['There’s no liked channel in this position.','Browse the archive','/archive'],
          new:['There’s no new listing in this position.','Open my projects','/uidl#projects'],
          news:['There’s no news channel in this position.','Explore the map','/palm'],
          attached:['There’s no attached channel in this position.','Open channel settings','/channel-department']
        };
        const [message,label,href] = prompts[lane];
        note.textContent = message; actionLink.textContent = label; actionLink.href = href;
      }
      dialog.dataset.lane = lane;
      if (!dialog.open) dialog.showModal();
      if (!actionLink.hidden) actionLink.focus();
    }
    function setAccounts(urls, attachedUrl) {
      const selectedHref = secure(attachedUrl) || items[position]?.href;
      const links = [...new Set(urls.map(secure).filter(Boolean))];
      items.splice(0, items.length, ...links.map(href => {
        const url = new URL(href);
        return {label:url.host.replace(/^www\./,'') + url.pathname.replace(/\/$/,'') + url.search, href, personal:true};
      }));
      position = Math.max(0, items.findIndex(item => item.href === selectedHref));
      window.CCSocialViewer?.remember(links);
      paint();
    }
    async function refreshSocials(attachedUrl = null) {
      const requestId = ++refreshId;
      const session = localStorage.getItem('ccr-session');
      if (!session) {
        setAccounts(window.CCSocialViewer?.savedLinks() || [], attachedUrl);
        return;
      }
      socialState = 'loading';
      const isOpen = () => dialog.open && dialog.dataset.lane === 'socials';
      if (isOpen()) openEmpty();
      try {
        const result = await window.CCAuthority.ask('/api/channel-projects', {session, action:'list-socials'});
        if (requestId !== refreshId) return;
        if (result.signIn) {
          socialState = 'expired';
          setAccounts([]);
        } else if (!Array.isArray(result.urls)) socialState = 'error';
        else {
          socialState = 'ready';
          setAccounts(result.urls, attachedUrl);
        }
      } catch {
        if (requestId !== refreshId) return;
        socialState = 'error';
      }
      if (isOpen()) {
        if (attachedUrl && socialState === 'ready' && items[position]?.href === secure(attachedUrl)) {
          dialog.close();
          show(items[position]);
        } else openEmpty();
      }
    }
    paint();
    if (isSocial) {
      refreshSocials();
      byId('browse-social-platforms').addEventListener('click', () => {
        if (socialState !== 'guest') openEmpty();
        else window.CCSocialViewer?.browse(byId('browse-social-platforms'));
      });
      picker.addEventListener('cc-profile-attached', event => refreshSocials(event.detail?.url));
      picker.addEventListener('cc-profile-removed', event => {
        const removedHref = event.detail?.url;
        if (shownSocial === removedHref) {
          shownSocial = null;
          viewer.onclick = null;
          viewer.removeAttribute('href');
          stage.hidden = true;
          placeholder.hidden = false;
        }
        ++refreshId;
        if (socialState === 'loading') socialState = 'ready';
        setAccounts(items.map(item => item.href).filter(href => href !== removedHref));
        if (localStorage.getItem('ccr-session')) refreshSocials();
      });
    }
    if (restored >= 0) show(items[restored]);
  }
})();
