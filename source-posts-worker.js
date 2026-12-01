/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: source-posts-worker.js
Movements: Store, discover, and open original CyberCrowd posts and live announcements.
Purpose: Resolve public post links and keep publishing tied to the creator's verified UIDL.
Does NOT: Syndicate posts automatically or start an encoder.
*/
const PREFIX = 'source-posts/';
const SORT_EPOCH = 9999999999999;
const ID = /^(\d{13})-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const AUTHORITY = 'https://radio-authority.cybercrowdradio.workers.dev/api/session';
const STATION = 'https://cybercrowdradio.com';
const NO_CACHE = { 'Cache-Control': 'no-store' };

function reply(body, status = 200) {
  return Response.json(body, { status, headers: NO_CACHE });
}

function problem(error, status) {
  return reply({ error }, status);
}

function postKey(id) {
  const timestamp = ID.exec(id)?.[1];
  return timestamp ? PREFIX + String(SORT_EPOCH - Number(timestamp)).padStart(13, '0') + '/' + id : null;
}

function publicPost({ id, author, title, text, createdAt, live, endedAt, mediaType, mediaUrl }) {
  return { id, author, title, text, createdAt, live, endedAt, mediaType, mediaUrl: endedAt ? null : mediaUrl };
}

async function actor(request) {
  const session = request.headers.get('Authorization')?.match(/^Bearer (\S{1,2048})$/)?.[1];
  if (!session) return problem('Sign in to publish or manage your posts.', 401);
  const upstream = await fetch(AUTHORITY, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', Origin: STATION },
    body: JSON.stringify({ session }),
  });
  if (!upstream.ok) return problem('Account verification is unavailable. Try again.', 503);
  const account = await upstream.json();
  if (!account.success) return problem('Your session ended. Sign in again.', 401);
  if (account.identityStatus === 'unavailable') return problem('UIDL verification is unavailable. Try again.', 503);
  if (!account.uidl) return problem('Connect your UIDL before publishing.', 409);
  return { uidl: account.uidl, author: account.stageName || 'CyberCrowd creator' };
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let json = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 32_768) {
      await reader.cancel();
      return null;
    }
    json += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(json + decoder.decode()); }
  catch { return null; }
}

function safeMediaUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

async function publish(request, bucket) {
  const body = await readBody(request);
  const key = typeof body?.id === 'string' && postKey(body.id);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const live = body?.live === true;
  const mediaUrl = safeMediaUrl(body?.mediaUrl);
  const mediaType = body?.mediaType;
  if (!key || !title || title.length > 120 || text.length > 5000)
    return problem('Enter a title of up to 120 characters and post text of up to 5,000 characters.', 400);
  if ((live || body.mediaUrl) && (!mediaUrl || !['audio', 'video'].includes(mediaType)))
    return problem('Add a public HTTPS audio or video stream URL.', 400);
  if (!live && !text && !mediaUrl) return problem('Add post text or media before publishing.', 400);

  const account = await actor(request);
  if (account instanceof Response) return account;
  const createdAt = Number(body.id.slice(0, 13));
  const prior = await bucket.get(key);
  if (prior) {
    const post = await prior.json();
    return post.owner === account.uidl ? reply(publicPost(post)) : problem('Post already exists.', 409);
  }
  if (Math.abs(Date.now() - createdAt) > 3_600_000) return problem('Refresh the page and try publishing again.', 400);

  const post = {
    id: body.id, owner: account.uidl, author: account.author, title, text,
    createdAt, live, endedAt: null, mediaType: mediaUrl ? mediaType : null, mediaUrl,
  };
  const stored = await bucket.put(key, JSON.stringify(post), { onlyIf: new Headers({ 'If-None-Match': '*' }) });
  if (stored) return reply(publicPost(post), 201);
  const existing = await (await bucket.get(key))?.json();
  return existing?.owner === account.uidl ? reply(publicPost(existing)) : problem('Post already exists.', 409);
}

async function manage(request, bucket, key, object, post) {
  const account = await actor(request);
  if (account instanceof Response) return account;
  const owner = account.uidl === post.owner;
  if (request.method === 'POST') return reply({ canEnd: owner && post.live && !post.endedAt });
  if (!owner) return problem('Only the creator can end this live announcement.', 403);
  if (!post.live) return problem('This post is not a live announcement.', 409);
  if (post.endedAt) return reply(publicPost(post));
  const updated = { ...post, endedAt: Date.now(), mediaUrl: null };
  const stored = await bucket.put(key, JSON.stringify(updated), { onlyIf: { etagMatches: object.etag } });
  if (stored) return reply(publicPost(updated));
  const current = await (await bucket.get(key))?.json();
  return current?.endedAt ? reply(publicPost(current)) : problem('The post changed. Try again.', 409);
}

async function listPosts(url, bucket) {
  const cursor = url.searchParams.get('cursor') || undefined;
  const query = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 120);
  const onAir = url.searchParams.get('onAir') === '1';
  const page = await bucket.list({ prefix: PREFIX, limit: 24, cursor });
  const entries = await Promise.all(page.objects.map(async ({ key }) => (await bucket.get(key))?.json()));
  const posts = entries.filter(post => post && (!onAir || (post.live && !post.endedAt)) &&
    (!query || [post.title, post.author, post.text].some(value => value.toLowerCase().includes(query))));
  return reply({ posts: posts.map(publicPost), cursor: page.truncated ? page.cursor : null });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

async function postPage(request, assets, post) {
  const source = await assets.fetch(new Request(new URL('/channels', request.url)));
  if (!source.ok) return new Response('The Channels page is unavailable.', { status: 503 });
  const canonical = new URL('/post/' + post.id, STATION).href;
  const title = post.live && !post.endedAt ? `${post.author} is live · ${post.title}` : post.title;
  const description = post.text.slice(0, 220) || (post.endedAt ? `${post.author}’s broadcast ended.` : `Open ${post.author}’s post on CyberCrowd.`);
  const metadata = [
    '<link rel="canonical" href="' + canonical + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="CyberCrowd Radio">',
    '<meta property="og:url" content="' + canonical + '">',
    '<meta property="og:title" content="' + escapeHtml(title) + '">',
    '<meta property="og:description" content="' + escapeHtml(description) + '">',
    '<meta property="og:image" content="' + STATION + '/cc-channels-console-art.jpg">',
    '<meta name="twitter:card" content="summary_large_image">',
  ].join('\n');
  const headers = new Headers(NO_CACHE);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  if (request.method === 'HEAD') return new Response(null, { headers });
  return new HTMLRewriter()
    .on('head', { element(element) { element.append(metadata, { html: true }); } })
    .on('title', { element(element) { element.setInnerContent(title + ' | CyberCrowd'); } })
    .on('meta[name="description"]', { element(element) { element.setAttribute('content', description); } })
    .on('#sourcePosts', { element(element) { element.removeAttribute('hidden'); } })
    .on('#sourcePostDetail', { element(element) { element.removeAttribute('hidden'); } })
    .on('#sourcePostFeed', { element(element) { element.setAttribute('hidden', ''); } })
    .on('#sourcePostDirectTitle', { element(element) { element.setInnerContent(post.title); } })
    .on('#sourcePostDirectAuthor', { element(element) { element.setInnerContent(post.author); } })
    .on('#sourcePostDirectText', { element(element) { element.setInnerContent(post.text); } })
    .transform(new Response(source.body, { headers }));
}

export async function serveSourcePosts(request, env, url) {
  const method = request.method;
  const api = url.pathname.startsWith('/api/');
  const root = url.pathname === '/api/source-posts';
  const read = method === 'GET' || method === 'HEAD';
  try {
    const bucket = env.MEDIA;
    if (root) {
      if (method === 'GET') return await listPosts(url, bucket);
      if (method === 'POST') return await publish(request, bucket);
      return problem('Method unavailable.', 405);
    }
    const key = postKey(url.pathname.split('/').at(-1));
    const object = key && await bucket.get(key);
    if (!object) return api ? problem('Post not found.', 404) : new Response('Post not found.', { status: 404 });
    const post = await object.json();
    if (read && !api) return await postPage(request, env.ASSETS, post);
    if (method === 'GET' && api) return reply(publicPost(post));
    if (api && (method === 'POST' || method === 'PATCH')) return await manage(request, bucket, key, object, post);
    return problem('Method unavailable.', 405);
  } catch (error) {
    console.error('Source posts request failed', error?.name);
    return api ? problem('CyberCrowd posts are temporarily unavailable. Try again.', 503)
      : new Response('CyberCrowd posts are temporarily unavailable. Try again.', { status: 503 });
  }
}
