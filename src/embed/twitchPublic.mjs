// Only fetch the public page for an explicitly typed Twitch resource. The page's
// player URL is an iframe, not a video asset, and is never dereferenced.
const SITE = 'https://www.twitch.tv/';
const CLIPS = 'https://clips.twitch.tv/';
const LOGIN = /^[a-zA-Z0-9_]{1,25}$/;
const RESERVED = new Set('activate browse clip clips dashboard directory downloads drops embed friends inventory jobs login logout messages payments prime products search settings signup subscriptions turbo videos wallet'.split(' '));
const MAX_BYTES = 384 * 1024;

export function twitchTarget(pathname) {
  if (typeof pathname !== 'string' || pathname.length > 200) return null;
  const clip = /^\/(?:twitch\/(?:([a-zA-Z0-9_]{1,25})\/)?clip\/|clips\.twitch\.tv\/)([a-zA-Z0-9_-]{4,128})\/?$/.exec(pathname);
  if (clip) return { kind: 'clip', id: clip[2], url: CLIPS + clip[2] };
  const video = /^\/twitch\/videos\/([1-9][0-9]{0,18})\/?$/.exec(pathname);
  if (video) return { kind: 'video', id: video[1], url: SITE + 'videos/' + video[1] };
  const channel = /^\/twitch\/([a-zA-Z0-9_]{1,25})\/?$/.exec(pathname);
  const login = channel?.[1].toLowerCase();
  return login && !RESERVED.has(login) ? { kind: 'channel', id: login, login, url: SITE + login } : null;
}

function decode(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return value.replace(/&(amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (_, key) => {
    if (key[0] !== '#') return named[key];
    const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

function image(url, avatar = false) {
  if (typeof url !== 'string' || url.length > 1024 || url.includes('..')) return;
  if (avatar) return /^https:\/\/static-cdn\.jtvnw\.net\/jtv_user_pictures\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(url) ? url : undefined;
  return /^https:\/\/(?:static-cdn\.jtvnw\.net\/(?:cf_vods|twitch-video-assets|previews)|clips-media-assets2\.twitch\.tv)\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(url) ? url : undefined;
}

function publicPost(target, html) {
  const meta = new Map();
  for (const [tag] of html.matchAll(/<meta\s[^<>]{1,4096}>/gi)) {
    const key = tag.match(/\sproperty="(og:[\w:]+)"/i)?.[1];
    const content = tag.match(/\scontent="([^"]*)"/i)?.[1];
    if (key && content && !meta.has(key)) meta.set(key, decode(content));
  }
  const title = meta.get('og:title');
  if (!title || meta.get('og:url') !== target.url || meta.get('og:site_name') !== 'Twitch') return null;
  const post = { provider: 'twitch', id: target.id, url: target.url, media: { all: [] } };
  if (target.kind === 'channel') {
    if (meta.get('og:profile:username')?.toLowerCase() !== target.login) return null;
    post.author = { name: title.replace(/ - Twitch$/, ''), screen_name: target.login,
      url: target.url, avatar_url: image(meta.get('og:image'), true) };
    post.text = (meta.get('og:description') || '').split(' — ')[0].trim();
    return post;
  }
  if (meta.get('og:type') !== 'video.other') return null;
  let graph = [];
  const ld = html.match(/<script type="application\/ld\+json">([^<]{1,32768})<\/script>/i);
  if (ld) {
    try {
      const entries = JSON.parse(ld[1])?.['@graph'];
      if (Array.isArray(entries)) graph = entries;
    } catch { /* Optional metadata. Open Graph still carries the title and poster. */ }
  }
  const crumbs = graph.find(item => item?.['@type'] === 'BreadcrumbList')?.itemListElement;
  const channel = Array.isArray(crumbs) ? crumbs.find(item => item?.position === 2) : null;
  const suffix = title.match(/ - ([^<>]{1,80}) on Twitch$/);
  const name = channel?.name || suffix?.[1] || 'Twitch';
  const account = channel?.item?.startsWith?.(SITE) ? channel.item.slice(SITE.length) : suffix?.[1];
  const login = LOGIN.test(account || '') ? account.toLowerCase() : '';
  post.author = { name, screen_name: login, url: login ? SITE + login : undefined };
  post.text = suffix ? title.slice(0, suffix.index) : title;
  const poster = image(meta.get('og:image'));
  if (poster) post.media.all.push({ type: 'photo', url: poster });
  const date = Date.parse(meta.get('og:video:release_date'));
  if (Number.isFinite(date) && date > 0) post.created_timestamp = Math.floor(date / 1000);
  const video = graph.find(item => item?.['@type'] === 'VideoObject');
  const stats = video?.interactionStatistic;
  if (/^https?:\/\/schema\.org\/WatchAction$/.test(stats?.interactionType?.['@type']) &&
      Number.isSafeInteger(stats.userInteractionCount) && stats.userInteractionCount >= 0) {
    post.views = stats.userInteractionCount;
  }
  if (target.kind === 'clip') {
    const seconds = meta.get('og:video:duration');
    if (/^[1-9][0-9]{0,3}$/.test(seconds || '')) post.duration = Number(seconds);
    const creator = video?.creator;
    if (login && creator?.['@type'] === 'Person' && creator.url === post.author.url) {
      post.author.avatar_url = image(creator.image, true);
      // reviewedBy describes a metadata reviewer, not a partner badge.
      const follows = creator.interactionStatistic;
      if (/^https?:\/\/schema\.org\/FollowAction$/.test(follows?.interactionType?.['@type']) &&
          Number.isSafeInteger(follows.userInteractionCount) && follows.userInteractionCount >= 0) {
        post.author.followers = follows.userInteractionCount;
      }
    }
    const description = meta.get('og:description') || '';
    const prefix = 'Watch ' + name + "'s ";
    const ending = ' clip titled "' + post.text + '" on Twitch.';
    if (description.startsWith(prefix) && description.endsWith(ending)) {
      const category = description.slice(prefix.length, -ending.length).trim();
      if (category && category.length <= 120) post.category = category;
    }
  }
  return post;
}

export async function fetchTwitchPublic(pathname, signal) {
  const target = twitchTarget(pathname);
  if (!target) return null;
  try {
    const response = await fetch(target.url, {
      redirect: 'error', credentials: 'omit', signal: signal || AbortSignal.timeout(5500),
      headers: { Accept: 'text/html', 'Accept-Language': 'en', 'User-Agent': 'FxEmbed/1.0' }
    });
    if (response.status !== 200 || !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '') ||
        Number(response.headers.get('content-length')) > MAX_BYTES) {
      await response.body?.cancel();
      return null;
    }
    const decoder = new TextDecoder();
    let html = '', size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) return null;
      html += decoder.decode(chunk, { stream: true });
      if (html.includes('</head>')) break;
    }
    return publicPost(target, html.split('</head>', 1)[0]);
  } catch {
    return null;
  }
}
