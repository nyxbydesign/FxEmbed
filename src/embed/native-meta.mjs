import { nativeSocialTarget, normalizeNativeSocial, nativeSocialPageHosts, nativeSocialImageHosts, followNativeSocial } from './native-social.mjs';
import { nativeArtTarget, normalizeNativeArt, nativeArtPageHosts, nativeArtImageHosts } from './native-art.mjs';

function spotifyProfile(path) {
  const found = /^\/(spotify\/)?(intl-[a-zA-Z]{2}\/)?user\/([A-Za-z0-9_.-]{1,64})\/?$/.exec(path);
  if (!found || found[3].includes('..') || (!found[1] && !found[2] && !/^[a-zA-Z0-9]{22}$/.test(found[3]))) return null;
  return { provider: 'spotify', label: 'Spotify', id: found[3], post: 'https://open.spotify.com/user/' + found[3] };
}

function profileMetadata(target, { meta }) {
  if (meta['og:type'] !== 'profile' || meta['og:site_name'] !== 'Spotify' ||
      meta['og:url'] !== target.post || !meta['og:title']) return null;
  return { author: { name: meta['og:title'], avatar_url: meta['og:image'] }, text: meta['og:description'] || 'Spotify profile' };
}

const groups = [
  { route: spotifyProfile, parse: profileMetadata, pages: { spotify: ['open.spotify.com'] }, images: { spotify: ['scdn.co', 'spotifycdn.com'] } },
  { route: nativeArtTarget, parse: normalizeNativeArt, pages: nativeArtPageHosts, images: nativeArtImageHosts },
  { route: nativeSocialTarget, parse: normalizeNativeSocial, follow: followNativeSocial, pages: nativeSocialPageHosts, images: nativeSocialImageHosts }
];
const routes = new WeakMap();
const MAX_BYTES = 512 * 1024;
const MAX_URL = 2048;

function httpsURL(value) {
  if (typeof value !== 'string' || value.length > MAX_URL || !value.startsWith('https://') ||
      /[\x00-\x20\\\x7f]/.test(value)) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
  return url;
}

function page(group, provider, value) {
  const url = httpsURL(value);
  return url && Object.hasOwn(group.pages, provider) && group.pages[provider].includes(url.hostname) ? url : null;
}

// Only a descriptor constructed by a route parser is eligible for a lookup.
// Browser redirects use post, never the API or oEmbed URL.
export function nativeTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.length > 512 ||
      /[\x00-\x20\\?#\x7f]/.test(pathname) || pathname.includes('//') || /(?:^|\/)\.{1,2}(?:\/|$)/.test(pathname) ||
      typeof search !== 'string' || search.length > MAX_URL) return null;
  for (const group of groups) {
    const target = group.route(pathname, search);
    if (!target) continue;
    if (!page(group, target.provider, target.post) ||
        (target.lookup && !page(group, target.provider, target.lookup))) return null;
    routes.set(target, group);
    return Object.freeze(target);
  }
  return null;
}

export function validatedNativeImage(provider, value) {
  const url = httpsURL(value);
  if (!url || url.search || /%(?:2f|5c|00)/i.test(url.pathname) ||
      !groups.some(group => Object.hasOwn(group.images, provider) &&
        group.images[provider].some(host => url.hostname === host || url.hostname.endsWith('.' + host)))) return;
  if (provider === 'spotify') {
    if (!/^\/images?\/[A-Za-z0-9_-]+$/.test(url.pathname)) return;
  } else if (!/\.(?:png|jpe?g|gif|webp|avif)$/i.test(url.pathname)) return;
  return url.href;
}

function decode(value) {
  const named = { amp: '&', lt: '<', gt: '>', apos: "'", quot: '"', nbsp: ' ' };
  return value.replace(/&(amp|lt|gt|apos|quot|nbsp|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (_, key) => {
    if (key[0] !== '#') return named[key];
    const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

function documentFields(raw, json) {
  const meta = Object.create(null);
  const ld = [];
  if (json) return { meta, ld, data: JSON.parse(raw), html: '' };
  const head = raw.split(/<\/head\s*>/i, 1)[0].slice(0, 262144);
  for (const [tag] of head.matchAll(/<meta\s[^<>]{1,8192}>/gi)) {
    const attributes = Object.create(null);
    for (const [, field, quoted, single] of tag.matchAll(/\s(name|property|content|itemprop)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      attributes[field.toLowerCase()] = quoted ?? single;
    }
    const key = attributes.property || attributes.name || attributes.itemprop;
    if (key && key.length <= 96 && attributes.content) meta[key.toLowerCase()] ??= decode(attributes.content.trim());
  }
  for (const [, body] of raw.matchAll(/<script\b[^<>]{0,512}\btype=["']application\/ld\+json["'][^<>]{0,512}>([^<]{1,65536})<\/script>/gi)) {
    try {
      const item = JSON.parse(body);
      const entries = Array.isArray(item) ? item : Array.isArray(item?.['@graph']) ? item['@graph'] : [item];
      ld.push(...entries.slice(0, 32 - ld.length));
    } catch { /* Optional metadata may be malformed. */ }
    if (ld.length >= 32) break;
  }
  return { meta, ld, data: null, html: raw };
}

function plain(value, limit) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/https?:\/\/\S+/gi, '').trim().slice(0, limit);
}

function project(target, group, fields) {
  const { meta } = fields;
  if (/(?:adult|mature|restricted|explicit|nsfw|rta-5042)/i.test(meta.rating || '') ||
      /^(?:true|1|yes)$/i.test(meta.nsfw || '')) return null;
  let source = group.parse(target, fields);
  if (source === undefined && !target.lookup && meta['og:title']) {
    source = {
      text: [meta['og:title'], meta['og:description']].filter(Boolean).join('\n\n'),
      author: { name: meta.author || target.label },
      media: { all: [{ url: meta['og:image'] }] }
    };
  }
  if (!source) return null;
  const author = { name: plain(source.author?.name, 120) || target.label };
  const avatar = validatedNativeImage(target.provider, source.author?.avatar_url);
  if (avatar) author.avatar_url = avatar;
  const text = plain(source.text, 1100);
  const images = new Set();
  if (Array.isArray(source.media?.all)) {
    for (const entry of source.media.all.slice(0, 10)) {
      const url = validatedNativeImage(target.provider, entry?.url);
      if (url) images.add(url);
    }
  }
  if (!text && !images.size) return null;
  const result = {
    provider: target.provider, id: target.id, url: target.post, author, text,
    media: { all: Array.from(images, url => ({ type: 'photo', url })) }
  };
  for (const key of ['views', 'likes', 'replies', 'reposts', 'created_timestamp']) {
    const number = source[key];
    if (Number.isSafeInteger(number) && number >= 0 &&
        (key !== 'created_timestamp' || (number > 0 && number <= 253402300799))) result[key] = number;
  }
  return result;
}

function follow(target, group, location) {
  if (!location || target.lookup || target.format === 'json' || target.provider === 'spotify' || location.length > MAX_URL) return null;
  const next = page(group, target.provider, new URL(location, target.post).href);
  if (!next) return null;
  const old = new URL(target.post);
  if (old.origin === next.origin && old.pathname.replace(/\/$/, '') === next.pathname.replace(/\/$/, '') &&
      old.search === next.search) return { url: next.href, target };
  const parsed = group.follow ? group.follow(target, next.href) : group.route(next.pathname, next.search);
  if (!parsed || parsed.provider !== target.provider || parsed.redirectOnly ||
      (!group.follow && (parsed.lookup || !target.id || parsed.id !== target.id))) return null;
  const canonical = page(group, target.provider, parsed.post);
  const lookup = page(group, target.provider, parsed.lookup || parsed.post);
  return canonical && lookup ? { url: lookup.href, target: parsed } : null;
}

export async function fetchNative(target, callerSignal) {
  const group = routes.get(target);
  if (!group || target.redirectOnly) return null;
  let url = target.lookup || target.post;
  let bound = target;
  const deadline = AbortSignal.timeout(5000);
  const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
  try {
    for (let hop = 0; hop <= 1; hop++) {
      const json = bound.format === 'json';
      const headOnly = !json;
      const response = await fetch(url, {
        signal, redirect: 'manual', credentials: 'omit',
        headers: { accept: json ? 'application/json' : 'text/html', 'accept-language': 'en',
          'user-agent': 'FxEmbed/1.0' }
      });
      if (hop === 0 && [301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const redirected = follow(target, group, response.headers.get('location'));
        if (!redirected) return null;
        url = redirected.url;
        bound = redirected.target;
        continue;
      }
      const mime = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      if (response.status !== 200 || !response.body || (!headOnly && Number(response.headers.get('content-length')) > MAX_BYTES) ||
          !(json ? mime === 'application/json' || (bound.provider === 'bilibili' && mime === 'text/json') :
            mime === 'text/html' || mime === 'application/xhtml+xml')) {
        await response.body?.cancel();
        return null;
      }
      let raw = '', size = 0;
      const decoder = new TextDecoder();
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > MAX_BYTES) return null;
        raw += decoder.decode(chunk, { stream: true });
        if (headOnly && raw.includes('</head>')) break;
      }
      const post = project(bound, group, documentFields(raw + decoder.decode(), json));
      return post && { ...post, url: target.post, id: target.id };
    }
  } catch { /* No retry or secondary origin. The caller retains the canonical link. */ }
  return null;
}
