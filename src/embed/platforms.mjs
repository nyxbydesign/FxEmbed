import {
  counts, creationTime, displayText, escapedHtml, quoteParts, renderDiscordCard, utcTime, visibleText
} from './customDiscordCard.mjs';
import { fetchTwitchPublic, twitchTarget } from './twitchPublic.mjs';
import { inferPlatformPath, resolveBare } from './infer-platform.mjs';
import { extraPlatformTarget } from './extra-platform-routes.mjs';
import { fetchPublicExtra, publicExtraTarget, validatedExtraImage } from './public-extras.mjs';
import { shortLinkTarget, resolveShortLink } from './short-links.mjs';
import { moreTarget } from './more-paths.mjs';

const HANDLE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}$/;

function handleOf(value) {
  return typeof value === 'string' && HANDLE.test(value) ? value : '';
}

const accountDomain = /^(?=.{3,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

function validDid(actor) {
  if (/^did:plc:[a-z2-7]{24}$/.test(actor)) return true;
  if (!actor.startsWith('did:web:')) return false;
  const [host, ...path] = actor.slice(8).split(':');
  return accountDomain.test(host) && path.length <= 6 &&
    path.every(part => /^[A-Za-z0-9._~-]{1,63}$/.test(part) && part !== '.' && part !== '..');
}

function blueskyTarget(pathname) {
  const match = /^\/(?:bluesky\/)?profile\/([^/]{1,512})\/post\/([a-z2-7]{13})\/?$/.exec(pathname);
  if (!match) return null;
  let actor;
  try { actor = decodeURIComponent(match[1]); } catch { return null; }
  const did = validDid(actor);
  if (!did && (!accountDomain.test(actor) || /\.bsky\.social$/i.test(actor))) return null;
  actor = did ? actor : actor.toLowerCase();
  const id = match[2];
  return { provider: 'bluesky', label: 'Bluesky', id, actor, appView: true,
    post: 'https://bsky.app/profile/' + actor + '/post/' + id };
}

function simpleAlias(pathname) {
  pathname = pathname.replace(/^\/instagram\/reels\//, '/instagram/reel/');
  const pixiv = /^\/(?:pixiv\/)?i\/([1-9][0-9]{0,14})\/?$/.exec(pathname);
  if (pixiv) return '/pixiv/artworks/' + pixiv[1];
  const spotify = /^\/(?:spotify\/)?(?:intl-[A-Za-z]{2}\/)?embed\/(track|album|playlist|artist|show|episode|audiobook)\/([A-Za-z0-9]{22})\/?$/.exec(pathname);
  return spotify ? '/spotify/' + spotify[1] + '/' + spotify[2] : pathname;
}

function extraStatusTarget(pathname) {
  const mastodon = /^\/(?:(?:mastodon(?:\/mastodon\.social)?|mastodon\.social)\/(?:web\/)?|web\/)statuses\/([0-9]{1,22})\/?$/.exec(pathname);
  if (mastodon) {
    const id = mastodon[1];
    return { provider: 'mastodon', label: 'Mastodon', id, webStatus: true,
      post: 'https://mastodon.social/statuses/' + id,
      api: '/atmosphere/2/mastodon/mastodon.social/status/' + id };
  }
  const instagram = /^\/instagram\/([A-Za-z0-9_][A-Za-z0-9_.]{0,29})\/?$/.exec(pathname);
  if (instagram && !/^(?:accounts|direct|explore|p|reel|reels|share|stories|tv)$/i.test(instagram[1])) {
    return { provider: 'instagram', label: 'Instagram', redirectOnly: true,
      post: 'https://www.instagram.com/' + instagram[1] + '/' };
  }
  return null;
}

async function shortAlias(path, search, signal, crawler) {
  // Keep the existing Instagram share handler and use explicit prefixes for other shares.
  if (/^\/(?:instagram\/)?share(?:\/|$)/.test(path) && !/^\/share\/[rv]\//.test(path)) return null;
  let scoped = path;
  const token = /^\/t\/([A-Za-z0-9_-]+)\/?$/.exec(path)?.[1];
  if (token) scoped = (/^Z[A-Za-z0-9]{6,12}$/.test(token) ? '/tiktok' : '/threads') + path;
  const target = shortLinkTarget(scoped, search);
  if (!target) return null;
  const canonical = target.direct || (crawler ? await resolveShortLink(target, signal) : null);
  return canonical ? { path: canonical } :
    { provider: target.provider, label: target.label, post: target.post, redirectOnly: true };
}

function previewHandle(provider, author) {
  if (provider === 'mastodon') return mastodonHandle(author);
  if (provider === 'bluesky' && typeof author?.screen_name === 'string' && accountDomain.test(author.screen_name)) {
    return author.screen_name;
  }
  return handleOf(author?.screen_name);
}

async function fetchAppView(target, callerSignal) {
  const uri = 'at://' + target.actor + '/app.bsky.feed.post/' + target.id;
  const query = new URLSearchParams({ uri, depth: '0', parentHeight: '0' });
  const response = await fetch('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?' + query, {
    credentials: 'omit', redirect: 'error',
    headers: { accept: 'application/json' },
    signal: AbortSignal.any([callerSignal, AbortSignal.timeout(4500)])
  });
  if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel();
    return null;
  }
  const raw = (await stockJSON(response))?.thread?.post;
  const author = raw?.author;
  const did = author?.did;
  if (typeof did !== 'string' || !validDid(did) ||
      raw.uri !== 'at://' + did + '/app.bsky.feed.post/' + target.id ||
      (validDid(target.actor) ? target.actor !== did : target.actor !== author.handle?.toLowerCase()) ||
      typeof raw.record?.text !== 'string' ||
      [raw.labels, author.labels].some(labels => labels?.some?.(item => item?.val === '!no-unauthenticated' && !item.neg))) return null;
  const embed = raw.embed?.media || raw.embed;
  const entries = Array.isArray(embed?.images) ? embed.images.slice(0, 4)
    .map(item => ({ type: 'photo', url: item?.fullsize || item?.thumb })) :
    embed?.thumbnail ? [{ type: 'photo', url: embed.thumbnail }] : [];
  return {
    provider: 'bluesky', id: target.id, text: raw.record.text,
    author: { name: author.displayName || author.handle, screen_name: author.handle, avatar_url: author.avatar },
    media: { all: entries }, created_timestamp: Math.floor(Date.parse(raw.record.createdAt) / 1000),
    likes: raw.likeCount, replies: raw.replyCount, reposts: raw.repostCount
  };
}

function mastodonPost(target, post) {
  if (!target.webStatus || typeof post.url !== 'string') return target;
  try {
    const url = new URL(post.url);
    const match = /^\/@[A-Za-z0-9_]{1,32}\/([0-9]{1,22})\/?$/.exec(url.pathname);
    if (url.origin === 'https://mastodon.social' && !url.username && !url.password && match?.[1] === target.id) {
      return { ...target, post: url.origin + url.pathname };
    }
  } catch { /* Retain the fixed-origin status URL. */ }
  return target;
}

function pathTarget(pathname) {
  const canonical = pathname.replace(/^\/((?:mastodon\/)?mastodon\.social\/|mastodon\/)?web\/(?=@|%40)/,
    (_, prefix = '') => '/' + prefix);
  const extra = blueskyTarget(canonical) || extraPlatformTarget(canonical) || extraStatusTarget(canonical);
  if (extra) return extra;
  let match = /^\/bluesky\/profile\/([A-Za-z0-9-]{1,63}\.bsky\.social)\/post\/([a-z2-7]{13})\/?$/.exec(pathname);
  if (match) {
    const [, handle, id] = match;
    return { provider: 'bluesky', label: 'Bluesky', id, post: 'https://bsky.app/profile/' + handle + '/post/' + id,
      api: '/blueskyapi/2/status/' + handle + '/' + id };
  }
  match = /^\/instagram\/(p|reel|tv)\/([A-Za-z0-9_-]{1,24})\/?$/.exec(pathname);
  if (match) {
    const [, type, id] = match;
    return { provider: 'instagram', label: 'Instagram', id, post: 'https://www.instagram.com/' + type + '/' + id + '/',
      api: '/atmosphere/2/instagram/status/' + id };
  }
  match = /^\/tiktok\/@([A-Za-z0-9_.]{1,32})\/(video|photo)\/([0-9]{1,22})\/?$/.exec(pathname);
  if (match) {
    const [, handle, type, id] = match;
    return { provider: 'tiktok', label: 'TikTok', id, post: 'https://www.tiktok.com/@' + handle + '/' + type + '/' + id,
      api: '/atmosphere/2/tiktok/status/' + id };
  }
  match = /^\/threads\/@([A-Za-z0-9_.]{1,32})\/post\/([A-Za-z0-9_-]{1,24})\/?$/.exec(pathname);
  if (match) {
    const [, handle, id] = match;
    return { provider: 'threads', label: 'Threads', id, post: 'https://www.threads.com/@' + handle + '/post/' + id,
      api: '/atmosphere/2/threads/status/' + id };
  }
  const twitch = twitchTarget(pathname);
  if (twitch && /^https:\/\/(?:www|clips)\.twitch\.tv\//.test(twitch.url)) {
    return { provider: 'twitch', label: 'Twitch', post: twitch.url };
  }
}

function profileLink(provider, handle) {
  if (!handle) return '';
  switch (provider) {
    case 'bluesky': return accountDomain.test(handle) ? 'https://bsky.app/profile/' + handle : '';
    case 'instagram': return 'https://www.instagram.com/' + handle + '/';
    case 'tiktok': return 'https://www.tiktok.com/@' + handle;
    case 'threads': return 'https://www.threads.com/@' + handle;
    case 'mastodon': return 'https://mastodon.social/@' + handle;
    case 'twitch': return /^[A-Za-z0-9_]{1,25}$/.test(handle) ? 'https://www.twitch.tv/' + handle : '';
  }
}

const mediaDomains = {
  bluesky: ['cdn.bsky.app', 'video.bsky.app'],
  instagram: ['cdninstagram.com', 'fbcdn.net'],
  tiktok: ['tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'byteimg.com'],
  threads: ['cdninstagram.com', 'fbcdn.net'],
  mastodon: ['files.mastodon.social'],
  twitch: ['static-cdn.jtvnw.net', 'clips-media-assets2.twitch.tv']
};

function platformMedia(provider, value, role) {
  if (typeof value !== 'string' || value.length > 2000) return;
  if (role !== 'video') {
    const extra = validatedExtraImage(provider, value);
    if (extra) return extra;
  }
  let url;
  try { url = new URL(value); } catch { return; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return;
  if (!mediaDomains[provider]?.some(host => url.hostname === host ||
      (['instagram', 'threads', 'tiktok'].includes(provider) && url.hostname.endsWith('.' + host)))) return;
  if (provider === 'twitch' &&
      !/^\/(?:jtv_user_pictures|cf_vods|twitch-video-assets|previews)\//.test(url.pathname) &&
      url.hostname !== 'clips-media-assets2.twitch.tv') return;
  // Never publish Twitch playback parameters or access tokens from provider metadata.
  if (provider === 'twitch' && role === 'video' && url.search) return;
  if (role === 'video' && !/\.(?:mp4|webm|mov)$/i.test(url.pathname)) return;
  if (role !== 'video' && /\.(?:mp4|webm|mov|m3u8)$/i.test(url.pathname)) return;
  return url.href;
}

function platformEntries(provider, media) {
  const values = Array.isArray(media?.all) ? media.all :
    [ ...(Array.isArray(media?.photos) ? media.photos : []), ...(Array.isArray(media?.videos) ? media.videos : []) ];
  return values.slice(0, 10).flatMap(entry => {
    const source = entry?.url;
    const image = platformMedia(provider, entry?.thumbnail_url, 'image');
    const video = provider !== 'tiktok' && platformMedia(provider, source, 'video');
    if (video) return [{ url: video, poster: image }];
    // TikTok video URLs can carry an upstream /proxy URL, including a request cookie.
    const picture = image || (entry?.type !== 'video' && platformMedia(provider, source, 'image'));
    return picture ? [{ url: picture, poster: picture }] : [];
  });
}

function decodeChunks(parts) {
  const decoder = new TextDecoder();
  return parts.map(part => decoder.decode(part, { stream: true })).join('') + decoder.decode();
}

async function stockJSON(response) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  try {
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      size += row.value.length;
      if (size > 524288) { await reader.cancel(); return null; }
      parts.push(row.value);
    }
    return JSON.parse(decodeChunks(parts));
  } finally { reader.releaseLock(); }
}

async function parseStockResponse(response) {
  if (!response.ok) { await response.body?.cancel(); return null; }
  return (await stockJSON(response))?.status ?? null;
}

async function probeX(worker, context, handle, signal, publicHost) {
  if (!/^[a-zA-Z0-9_]{1,15}$/.test(handle) || signal.aborted) return 'unknown';
  const response = await worker.fetch(new Request('https://localhost/api/2/profile/' + handle, {
    headers: { 'user-agent': 'FxEmbed (+https://' + publicHost + ')', accept: 'application/json' },
    signal
  }), Object.freeze({}), context);
  if (signal.aborted || ![200, 404].includes(response.status)) {
    await response.body?.cancel();
    return 'unknown';
  }
  const result = await stockJSON(response);
  if (response.status === 200 && result?.code === 200 &&
      result.user?.screen_name?.toLowerCase() === handle.toLowerCase()) return 'present';
  if (response.status === 404 && result?.code === 404 && result.message === 'User not found' &&
      !result.reason && !result.user) return 'absent';
  return 'unknown';
}

function twitchDetails(post, originalUrl) {
  const clean = value => visibleText(value).replace(/\n/g, ' ').slice(0, 100);
  const number = new Intl.NumberFormat('en-US');
  const followers = post.author.followers;
  const followersText = Number.isSafeInteger(followers) && followers >= 0 ? '👥 ' + number.format(followers) + ' followers' : '';
  const clipper = clean(post.clipper);
  const category = clean(post.category);
  const details = [followersText, category ? '🎮 ' + category : '', clipper ? '✂️ Clipped by ' + clipper : ''].filter(Boolean).join(' · ');
  const total = post.duration;
  let duration = '';
  if (typeof total === 'number' && Number.isFinite(total) && total > 0 && total < 864000) {
    const seconds = Math.floor(total);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const tail = String(seconds % 60).padStart(2, '0');
    duration = '⏱️ ' + (hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + tail : minutes + ':' + tail);
  }
  const links = [];
  const channel = profileLink('twitch', handleOf(post.author.screen_name));
  if (channel && channel !== originalUrl) links.push({ type: 2, style: 5, label: 'Channel', url: channel });
  if (typeof post.vod_url === 'string' && /^https:\/\/www\.twitch\.tv\/videos\/[1-9][0-9]{0,18}(?:\?t=(?=[0-9])(?:[0-9]{1,3}h)?(?:[0-9]{1,3}m)?(?:[0-9]{1,5}s)?)?$/.test(post.vod_url) &&
      post.vod_url !== originalUrl) {
    links.push({ type: 2, style: 5, label: 'Full VOD', url: post.vod_url });
  }
  return { verified: post.author.verified === true, details, duration, links };
}

function mastodonHandle(author) {
  const match = /^([A-Za-z0-9_]{1,32})(?:@mastodon\.social)?$/i.exec(author?.screen_name ?? '');
  if (!match) return '';
  if (author.url) {
    let url;
    try { url = new URL(author.url); } catch { return ''; }
    const pathname = url.pathname.replace(/%40/g, '@').replace(/\/$/, '').toLowerCase();
    const handle = match[1].toLowerCase();
    if (url.origin !== 'https://mastodon.social' || url.username || url.password ||
        (pathname !== '/@' + handle && pathname !== '/users/' + handle)) return '';
  }
  return match[1];
}

function platformTimestamp(provider, post) {
  if (provider !== 'mastodon') return creationTime(post);
  const source = post.created_timestamp;
  const seconds = Number.isFinite(source) && source > 0 ? Math.floor(source) :
    (typeof post.created_at === 'string' && /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/i.test(post.created_at)
      ? Math.floor(Date.parse(post.created_at) / 1000) : 0);
  return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 253402300799 ? seconds : null;
}

function redirectToProvider(url) {
  return new Response(null, {
    status: 302, headers: { location: url, 'cache-control': 'no-store', vary: 'User-Agent' }
  });
}

async function resolveInstagramShare(target, requestSignal) {
  let current = target.post;
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(3000)]);
  try {
    for (let hop = 0; hop < 3; hop++) {
      const response = await fetch(current, {
        credentials: 'omit', redirect: 'manual', signal,
        headers: { accept: 'text/html', 'user-agent': 'FxEmbed/1.0' }
      });
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (![301, 302, 303, 307, 308].includes(response.status) || !location || location.length > 2000) return null;
      const next = new URL(location, current);
      if (!['https://instagram.com', 'https://www.instagram.com'].includes(next.origin) ||
          next.username || next.password || next.port) return null;
      const path = '/instagram' + next.pathname.replace(/^\/reels\//, '/reel/');
      const candidate = pathTarget(path);
      if (candidate?.provider !== 'instagram') return null;
      if (candidate.api) return candidate;
      if (!candidate.share || candidate.post === current) return null;
      current = candidate.post;
    }
  } catch { /* Leave unavailable shares on Instagram. */ }
  return null;
}

function fluxerMedia(fields, entries) {
  const images = [...new Set(entries.map(item => item.poster).filter(Boolean))].slice(0, 10);
  const video = entries.find(item => /\.(?:mp4|webm|mov)$/i.test(new URL(item.url).pathname));
  if (video) {
    const extension = new URL(video.url).pathname.split('.').at(-1).toLowerCase();
    fields['og:type'] = 'video.other';
    fields['og:video'] = video.url;
    fields['og:video:secure_url'] = video.url;
    fields['og:video:type'] = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }[extension];
  }
  return images.map(url => ['og:image', url]);
}

function preview(target, post, fluxer) {
  const title = visibleText(post.author?.name).slice(0, 140) || target.label;
  const text = displayText(post).slice(0, 12000);
  const timestamp = platformTimestamp(target.provider, post);
  const quote = quoteParts(post.quote, handleOf);
  const entries = platformEntries(target.provider, post.media);
  const engagement = counts(post);
  const twitch = target.provider === 'twitch' ? twitchDetails(post, target.post) : null;
  const fields = { 'og:title': title, 'og:description': [twitch?.details, text, quote.plain, engagement, twitch?.duration, timestamp ? utcTime(timestamp) : ''].filter(Boolean).join('\n\n'),
    'og:url': target.post, 'og:type': 'website', 'theme-color': '#a855f7', 'twitter:card': 'summary_large_image' };
  const poster = entries.find(item => item.poster)?.poster;
  if (poster && !fluxer) fields['og:image'] = poster;
  const images = fluxer ? fluxerMedia(fields, entries) : [];
  const metadata = [...Object.entries(fields), ...images]
    .map(([key, value]) => '<meta property="' + key + '" content="' + escapedHtml(value) + '">').join('');
  const handle = previewHandle(target.provider, post.author);
  const card = fluxer ? '' : renderDiscordCard({
    name: title.replace(/\n/g, ' '),
    handle,
    profile: profileLink(target.provider, handle),
    avatar: platformMedia(target.provider, post.author?.avatar_url, 'avatar'),
    caption: text,
    quote: quote.rendered,
    entries,
    engagement,
    timestamp,
    postUrl: target.post,
    fallbackLabel: 'View on ' + target.label,
    twitch
  });
  return new Response('<!doctype html><html><head><meta charset="utf-8">' + metadata + card + '</head><body></body></html>', {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=120', vary: 'User-Agent', 'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'none'" }
  });
}

const UPSTREAM_FALLBACK = 'https://github.com/FxEmbed/FxEmbed';
const FORK_FALLBACK = 'https://github.com/nyxbydesign/FxEmbed';

async function fluxerStockHTML(response) {
  if (response.status !== 200 || !response.body ||
      !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '') ||
      response.headers.has('content-encoding')) return response;
  const reader = response.clone().body.getReader();
  const decoder = new TextDecoder();
  let html = '', size = 0;
  try {
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      size += row.value.length;
      if (size > 524288) {
        void reader.cancel().catch(() => undefined);
        return response;
      }
      html += decoder.decode(row.value, { stream: true });
    }
  } catch {
    return response;
  } finally {
    reader.releaseLock();
  }
  html += decoder.decode();
  const cleaned = html.replace(/<meta\s+http-equiv=["']refresh["'][^>]*>/gi, '');
  if (cleaned === html) return response;
  void response.body.cancel().catch(() => undefined);
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('etag');
  if (headers.get('vary') !== '*') headers.append('vary', 'User-Agent');
  return new Response(cleaned, { status: 200, statusText: response.statusText, headers });
}

async function stockFallback(worker, request, env, context, fluxer) {
  const response = await worker.fetch(request, env, context);
  if (fluxer && response.status === 200) return fluxerStockHTML(response);
  if (response.status !== 302 || response.headers.get('location') !== UPSTREAM_FALLBACK) return response;

  // A configured base can intentionally lead to the same URL on a real profile route.
  const base = request.headers.get('cookie')?.match(/(?:^|;\s*)base_redirect=([^;]+)/)?.[1];
  const pathname = new URL(request.url).pathname.replace(/\/$/, '');
  if (base && base.replace(/\/$/, '') + pathname === UPSTREAM_FALLBACK) return response;

  const headers = new Headers(response.headers);
  headers.set('location', FORK_FALLBACK);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function withPlatformRoutes(worker, publicHost) {
  return {
    ...worker,
    async fetch(request, env, context) {
      const url = new URL(request.url);
      if (url.hostname !== publicHost || !['GET', 'HEAD'].includes(request.method)) {
        return worker.fetch(request, env, context);
      }
      const userAgent = request.headers.get('user-agent') || '';
      const fluxer = /(?:^|[\s;(])Fluxerbot\/\d+(?:\.\d+)*(?=[\s;)]|$)/i.test(userAgent);
      let path = simpleAlias(url.pathname);
      let search = url.search;
      const discord = /Discordbot\b/i.test(userAgent);
      const alias = moreTarget(path, search) || await shortAlias(path, search, request.signal, fluxer || discord);
      if (alias?.path) {
        path = alias.path;
        search = alias.search || '';
      }
      const publicExtra = publicExtraTarget(path, search);
      const legacyTikTok = alias?.provider === 'tiktok' && alias.redirectOnly &&
        /^https:\/\/m\.tiktok\.com\/v\/([0-9]{1,22})\.html$/.exec(alias.post)?.[1];
      let target = legacyTikTok ? {
        ...alias, id: legacyTikTok, api: '/atmosphere/2/tiktok/status/' + legacyTikTok, redirectOnly: false
      } : alias?.redirectOnly ? alias : publicExtra || pathTarget(path);
      let resolved;
      if (!target) {
        const inferred = inferPlatformPath(path);
        if (inferred) {
          path = inferred;
        } else {
          try {
            resolved = await resolveBare(path, {
              checkX: (handle, signal) => probeX(worker, context, handle, signal, publicHost),
              checkTwitch: fetchTwitchPublic
            });
          } catch { /* Leave unconfirmed bare links to the original X worker. */ }
          if (!resolved) return stockFallback(worker, request, env, context, fluxer);
          path = resolved.path;
        }
        target = pathTarget(path);
        if (!target) return stockFallback(worker, request, env, context, fluxer);
      }
      if ((!fluxer && !discord) || target.redirectOnly) return redirectToProvider(target.post);
      if (target.share) {
        const resolvedShare = await resolveInstagramShare(target, request.signal);
        if (!resolvedShare) return redirectToProvider(target.post);
        target = resolvedShare;
      }
      try {
        const post = target.appView ? await fetchAppView(target, request.signal) : publicExtra ? await fetchPublicExtra(publicExtra, request.signal) : target.provider === 'twitch'
          ? resolved?.post ?? await fetchTwitchPublic(path)
          : await parseStockResponse(await worker.fetch(new Request('https://localhost' + target.api, {
              headers: { 'user-agent': 'FxEmbed (+https://' + publicHost + ')', accept: 'application/json' },
              signal: request.signal
            }), Object.freeze({}), context));
        if (post?.provider === target.provider && post.author && (!target.id || post.id === target.id)) {
          return preview(mastodonPost(target, post), post, fluxer);
        }
      } catch {
        if (publicExtra || target.appView || legacyTikTok) return redirectToProvider(target.post);
        return new Response('Preview unavailable', { status: 502, headers: { 'cache-control': 'no-store' } });
      }
      if (publicExtra || target.appView || legacyTikTok) return redirectToProvider(target.post);
      return new Response('Public preview unavailable', { status: 404, headers: { 'cache-control': 'no-store' } });
    }
  };
}
