// Only public, positively rated metadata. Never fetch player URLs or media.
const targets = new WeakSet();
const limit = 512 * 1024;
export function ngIwaraTarget(pathname) {
  if (typeof pathname !== 'string' || pathname.length > 300 || /[^A-Za-z0-9_/-]/.test(pathname)) return null;
  const ng = /^\/(?:newgrounds\/)?(art\/view\/[\w-]{1,50}\/[\w-]{1,200}|(?:audio\/listen|portal\/view)\/[1-9]\d{0,14})\/?$/.exec(pathname);
  const iw = /^\/(iwara\/)?(video|image)\/([a-zA-Z0-9_-]{1,64})(\/[a-zA-Z0-9_-]{1,160})?\/?$/.exec(pathname);
  let target;
  if (ng) {
    target = { provider: 'newgrounds', label: 'Newgrounds', id: ng[1], post: 'https://www.newgrounds.com/' + ng[1] };
  } else if (iw) {
    if (!iw[1] && iw[2] === 'video' && /^(?:BV[A-Za-z0-9]{10}|av[1-9]\d{0,18})$/.test(iw[3])) return null;
    target = { provider: 'iwara', label: 'Iwara', kind: iw[2], id: iw[3],
      post: 'https://www.iwara.tv/' + iw[2] + '/' + iw[3] + (iw[4] || '') };
  } else return null;
  targets.add(target);
  return Object.freeze(target);
}

// Neither provider supplies a separate rating for thumbnails.
export function validatedNgIwaraImage() { return undefined; }

async function page(url, signal, json = true) {
  const response = await fetch(url, {
    method: 'GET', signal, credentials: 'omit', redirect: 'error',
    headers: { Accept: json ? 'application/json' : 'text/html', 'User-Agent': 'FxEmbed/1.0' }
  });
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > limit ||
      mime !== (json ? 'application/json' : 'text/html')) {
    await response.body?.cancel();
    return null;
  }
  let bytes = 0, text = '';
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > limit) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  text += decoder.decode();
  return json ? JSON.parse(text) : text;
}

function clean(value) {
  return typeof value === 'string'
    ? value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').replace(/https?:\/\/\S+/gi, '').trim().slice(0, 250)
    : '';
}

function safe(item, id) {
  return item?.id === id && item.status === 'active' && item.rating === 'general' &&
    item.user?.status === 'active' && !item.embedUrl &&
    Array.isArray(item.tags) && item.tags.every(tag => tag?.sensitive === false);
}

async function iwara(target, signal) {
  const base = 'https://api.iwara.tv/';
  const item = await page(base + target.kind + '/' + target.id, signal);
  if (!safe(item, target.id)) return null;
  if (item.private !== false || item.unlisted !== false) {
    // Image records can omit visibility flags. Require the exact public listing.
    if (target.kind !== 'image' || 'private' in item || 'unlisted' in item || !item.user.id) return null;
    const listing = await page(base + 'images?rating=general&limit=32', signal);
    if (!Array.isArray(listing?.results) || !listing.results.some(row => safe(row, target.id) &&
      row.user.id === item.user.id && row.title === item.title && !row.private && !row.unlisted)) return null;
  }
  const name = clean(item.user.name) || clean(item.user.username);
  const text = clean(item.title);
  if (!name || !text || /\b(?:nsfw|explicit|adult|r-?18)\b/i.test(name + ' ' + text)) return null;
  const post = { author: { name }, text };
  const created = Math.floor(Date.parse(item.createdAt) / 1000);
  if (created > 0) post.created_timestamp = created;
  for (const [key, count] of [['views', item.numViews], ['likes', item.numLikes], ['replies', item.numComments]]) {
    if (Number.isSafeInteger(count) && count >= 0) post[key] = count;
  }
  return post;
}

async function newgrounds(target, signal) {
  const html = await page(target.post, signal, false);
  if (!html || /NG Guard|challenge-platform/i.test(html)) return null;
  const head = html.split(/<\/head\s*>/i, 1)[0];
  const meta = new Map();
  for (const [tag] of head.matchAll(/<meta\s[^<>]{1,4096}>/gi)) {
    const name = /\s(?:name|property|itemprop)=["']([\w:.-]+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const value = /\scontent=(?:"([^"]+)"|'([^']+)')/i.exec(tag);
    if (name && value) meta.set(name, value[1] || value[2]);
  }
  if (meta.get('og:url')?.replace(/\/$/, '') !== target.post) return null;
  const rating = meta.get('contentrating') || meta.get('rating');
  if (!/^(?:E|Everyone|Rated E for Everyone)$/i.test(rating || '')) return null;
  const text = clean(meta.get('og:title'));
  if (!text) return null;
  return { author: { name: clean(meta.get('author')) || 'Newgrounds' }, text };
}

export async function fetchNgIwara(target, callerSignal) {
  if (!targets.has(target)) return null;
  try {
    const deadline = AbortSignal.timeout(5000);
    const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
    const post = await (target.provider === 'iwara' ? iwara(target, signal) : newgrounds(target, signal));
    if (post) return { ...post, provider: target.provider, id: target.id, url: target.post, media: { all: [] } };
  } catch { /* Leave unavailable content with its provider. */ }
  return null;
}
