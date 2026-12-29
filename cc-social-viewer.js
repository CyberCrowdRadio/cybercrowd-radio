/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-social-viewer.js
Movements: Remove social widget fallback; report Chromium connection failures directly.
Purpose: Open saved profiles inside the Channels rotator using Chromium.
Does NOT: Substitute social widgets or modify radio playback.
*/
(function () {
  'use strict';
  const providers = new Map([
    ['facebook.com', 'Facebook'], ['m.facebook.com', 'Facebook'],
    ['x.com', 'X'], ['twitter.com', 'X'], ['mobile.twitter.com', 'X'],
    ['reddit.com', 'Reddit'], ['old.reddit.com', 'Reddit'],
    ['instagram.com', 'Instagram'], ['tiktok.com', 'TikTok']
  ]);

  function platformFor(href) {
    try {
      const url = new URL(href);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      const host = url.hostname.replace(/^www\./, '');
      const alias = providers.get(host) || ({'youtu.be':'YouTube','vm.tiktok.com':'TikTok','threads.net':'Threads'})[host];
      if (typeof alias === 'string') return alias;
      for (const [, name,, base] of window.CCServiceCatalog?.services || []) {
        if (!base) continue;
        const domain = new URL(base.replace('{handle}', 'cc-placeholder')).hostname.replace(/^www\./, '');
        if (host === domain || (domain.startsWith('cc-placeholder.') && host.endsWith(domain.slice(14)))) return name;
      }
      if (/(^|\.)myshopify\.com$/.test(host)) return 'Shopify';
      if (/^vinted\.(com|co\.uk|fr|de)$/.test(host)) return 'Vinted';
      return null;
    } catch {
      return null;
    }
  }

  const panel = document.getElementById('social-content-viewer');
  if (!panel) return;
  const radioOrigin = 'https://cybercrowdradio.com';
  const browserOrigin = 'https://browser.cybercrowdradio.com';
  const frame = panel.querySelector('iframe');
  const title = panel.querySelector('h2');
  const form = panel.querySelector('form');
  const field = form.querySelector('input');
  const note = panel.querySelector('[role="status"]');
  let previousFocus;
  const select = panel.querySelector('#social-content-platform');
  const recent = new Map();
  const saved = new Map();
  const savedSelect = document.getElementById('social-saved-profiles');
  const guestKey = 'cc-channels-guest-profiles-v1';
  const session = localStorage.getItem('ccr-session');
  const saveButton = form.querySelector('[type=submit]');
  const removeButton = form.querySelector('#social-remove-link');
  let activeHref;
  let browserWork = Promise.resolve();
  let browserSession = false;

  function setBrowserPlaying(playing) {
    panel.dispatchEvent(new CustomEvent('cc-social-browser-audio', {detail: {playing}}));
  }

  async function closeBrowser() {
    if (!browserSession) return;
    const response = await fetch(browserOrigin + '/_cc/close', {
      method: 'POST', credentials: 'include', keepalive: true, signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw Error('The previous browser session is still closing.');
    browserSession = false;
  }

  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry Chromium';
  retry.hidden = true;
  note.after(retry);
  retry.addEventListener('click', () => {
    if (!panel.open || !activeHref || retry.hidden) return;
    openBrowser(activeHref, title.textContent, ++viewVersion);
  });

  async function requestBrowserTicket() {
    let timer;
    try {
      return await Promise.race([
        window.CCAuthority.ask('/api/channel-projects', {session, action: 'browser-ticket'}),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Browser sign-in timed out.')), 15000);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function openBrowser(href, platform, version) {
    retry.hidden = true;
    frame.hidden = true;
    note.textContent = 'Opening ' + platform + ' in the browser…';
    browserWork = browserWork.then(async () => {
      if (version !== viewVersion) return;
      await closeBrowser();
      if (version !== viewVersion) return;
      if (session !== localStorage.getItem('ccr-session')) throw Error('Reload Channels to use the current account.');
      const result = await requestBrowserTicket();
      if (version !== viewVersion) return;
      if (!result.success || typeof result.ticket !== 'string') {
        throw Error(result.signIn ? 'Sign in again to open the browser.' : 'Browser sign-in is temporarily unavailable.');
      }
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(href));
      const slot = Array.from(new Uint8Array(digest, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
      if (version !== viewVersion) return;
      const response = await fetch(browserOrigin + '/_cc/admit', {
        method: 'POST', credentials: 'include', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ticket: result.ticket, slot, url: href}), signal: AbortSignal.timeout(90000)
      });
      if (!response.ok) throw Error('The browser is temporarily unavailable.');
      browserSession = true;
      const admission = await response.json().catch(() => null);
      if (version !== viewVersion || admission?.url !== href) {
        await closeBrowser();
        if (version === viewVersion) throw Error('The browser gateway needs an update to open this profile.');
        return;
      }
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      frame.setAttribute('allow', 'autoplay; fullscreen');
      frame.src = browserOrigin + '/';
      setBrowserPlaying(true);
      frame.hidden = false;
      note.textContent = '';
    }).catch(error => {
      if (version === viewVersion) {
        const message = error.name === 'TimeoutError' || error instanceof TypeError
          ? 'The browser gateway could not be reached.' : error.message;
        frame.hidden = true;
        setBrowserPlaying(false);
        note.textContent = message;
        retry.hidden = false;
      }
    });
  }
  function rememberOne(href, hint) {
    let url;
    try {url = new URL(href);} catch {return;}
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    const platform = platformFor(url.href) || hint || 'Public profile';
    saved.set(url.href, platform);
    if (!recent.has(platform)) recent.set(platform, url.href);
    if (!Array.from(savedSelect.options).some(o => o.value === url.href)) {
      savedSelect.add(new Option(platform + ' · ' + url.hostname + url.pathname + url.search, url.href));
    }
    document.getElementById('social-saved-label').hidden = false;
  }
  savedSelect.add(new Option('Choose a saved profile', ''));
  savedSelect.onchange = () => {
    const href = savedSelect.value;
    if (href) open(href, savedSelect, saved.get(href));
  };
  function restoreGuest() {
    if (session) return;
    try {
      const entries = JSON.parse(localStorage.getItem(guestKey) || '[]');
      for (const [url, provider] of entries) rememberOne(url, provider);
    } catch {}
  }
  async function attach(href, provider) {
    if (session !== localStorage.getItem('ccr-session')) throw Error('Reload Channels to use the current account.');
    if (saved.has(href)) return;
    if (session) {
      const result = await window.CCAuthority.ask('/api/channel-projects', {session,action:'attach-social',url:href});
      if (!result.success) throw Error(result.error || 'Your profile could not be saved. Sign in and try again.');
    } else {
      const links = new Map(JSON.parse(localStorage.getItem(guestKey) || '[]'));
      links.set(href, provider);
      localStorage.setItem(guestKey, JSON.stringify([...links]));
    }
    rememberOne(href, provider);
    document.getElementById('ring-picker')?.dispatchEvent(new CustomEvent('cc-profile-attached',{bubbles:true,detail:{url:href}}));
  }
  function populate() {
    select.replaceChildren(new Option('Choose a platform', ''));
    for (const [,name,,,category] of window.CCServiceCatalog?.services || []) {
      let group = Array.from(select.children).find(el => el.label === category);
      if (!group) {group=document.createElement('optgroup');group.label=category;select.append(group);}
      group.append(new Option(name,name));
    }
  }
  populate();
  restoreGuest();
  window.addEventListener('cc-service-catalog-ready', () => {populate();restoreGuest();});
  function browse(trigger) {
    previousFocus = trigger;
    clearFrame(); frame.hidden = true; showPanel(); form.hidden = false;
    title.textContent = 'Socials'; select.value = ''; field.value = ''; note.textContent = '';
    select.focus({preventScroll:true});
  }

  let viewVersion = 0;
  function showPanel() {
    panel.hidden = false;
    if (!panel.open) panel.showModal();
  }
  function clearFrame() {
    retry.hidden = true;
    viewVersion++;
    activeHref = null;
    removeButton.hidden = true;
    frame.removeAttribute('src');
    frame.removeAttribute('srcdoc');
    frame.setAttribute('allow', 'fullscreen');
    setBrowserPlaying(false);
    browserWork = browserWork.then(closeBrowser).catch(() => {});
  }

  function open(href, trigger, chosen) {
    const platform = platformFor(href) || chosen;
    if (!platform) return false;
    let checked;
    try {checked = new URL(href);} catch {return false;}
    if (checked.protocol !== 'https:' || checked.username || checked.password || checked.port || checked.origin === location.origin) return false;
    if (trigger) previousFocus = trigger;
    else if (panel.hidden) previousFocus = document.activeElement;
    if (platform === 'Public profile' && !Array.from(select.options).some(option => option.value === platform)) select.add(new Option(platform, platform));
    select.value = platform;
    recent.set(platform, href);
    showPanel();
    clearFrame();
    activeHref = checked.href;
    removeButton.hidden = !saved.has(activeHref);
    title.textContent = platform;
    frame.title = platform + ' content';
    frame.dataset.platform = platform;
    form.hidden = false;
    field.value = href;
    savedSelect.value = saved.has(href) ? href : '';
    saveButton.textContent = saved.has(href) ? 'View' : 'Save and view';
    if (session && location.origin === radioOrigin) openBrowser(checked.href, platform, viewVersion);
    else {
      frame.hidden = true;
      note.textContent = session ? 'Open CyberCrowd Radio to connect to Chromium.' : 'Sign in to open your private Chromium browser.';
    }
    title.focus({ preventScroll: true });

    return true;
  }

  panel.querySelector('#social-content-close').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    if (panel.open) return;
    clearFrame();
    panel.hidden = true;
    previousFocus?.focus({preventScroll:true});
  });
  window.addEventListener('pagehide', () => {
    viewVersion++;
    closeBrowser().catch(() => {});
  });
  removeButton.addEventListener('click', async () => {
    const href = activeHref;
    if (!saved.has(href) || saveButton.disabled || !window.confirm('Remove this saved link from Radio?\n\n' + href)) return;
    const version = viewVersion;
    removeButton.disabled = saveButton.disabled = true;
    try {
      if (session !== localStorage.getItem('ccr-session')) throw Error('Reload Channels to use the current account.');
      if (session) {
        const result = await window.CCAuthority.ask('/api/channel-projects', {session, action:'remove-social', url:href});
        if (!result.success) throw Error(result.error || 'The saved link could not be removed.');
      } else {
        const links = new Map(JSON.parse(localStorage.getItem(guestKey) || '[]'));
        links.delete(href);
        localStorage.setItem(guestKey, JSON.stringify([...links]));
      }
      saved.delete(href);
      for (const [provider, url] of recent) {
        if (url === href) recent.delete(provider);
      }
      Array.from(savedSelect.options).find(option => option.value === href)?.remove();
      document.getElementById('social-saved-label').hidden = saved.size === 0;
      if (activeHref === href && panel.open) panel.close();
      document.getElementById('ring-picker')?.dispatchEvent(new CustomEvent('cc-profile-removed', {bubbles:true, detail:{url:href}}));
    } catch (error) {
      if (viewVersion === version) note.textContent = error.message;
    } finally {
      removeButton.disabled = saveButton.disabled = false;
    }
  });
  field.oninput = () => {saveButton.textContent = 'Save and view';};
  select.onchange = () => {
    savedSelect.value = '';
    saveButton.textContent = 'Save and view';
    const platform = select.value;
    if (recent.has(platform)) {open(recent.get(platform));return;}
    clearFrame();
    frame.hidden = true;
    title.textContent = platform;
    note.textContent = platform === 'Reddit' ? 'Enter a public post link.' : 'Enter a username or public link.';
    field.value = '';
    field.focus();
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saveButton.disabled) return;
    let href = field.value.trim();
    const catalog = window.CCServiceCatalog;
    const service = catalog?.services.find(row => row[1] === select.value);
    try {
      if (!/^https:\/\//i.test(href)) {
        if (!service) throw Error('Choose a platform first.');
        href = catalog.profileAddress(service[3], href);
      }
      const known = platformFor(href);
      const custom = service && !service[3] ? service[1] : null;
      const platform = known || custom;
      const address = new URL(href);
      if (!platform || address.protocol !== 'https:' || address.username || address.password || address.port || address.origin === location.origin) throw Error('Enter a public HTTPS link for the selected platform.');
      saveButton.disabled = true;
      await attach(address.href, platform);
      if (!panel.hidden) open(address.href, null, platform);
    } catch (error) {note.textContent = error.message;} finally {saveButton.disabled = false;}
  });
  window.CCSocialViewer = {platformFor, open, browse, savedLinks: () => [...saved.keys()], remember(urls) {
    for (const href of urls) {
      const platform = platformFor(href);
      rememberOne(href, platform);
    }
  }};
})();
