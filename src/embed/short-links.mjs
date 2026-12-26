// Match only public, finite URL shapes. Query strings and request headers are
// never forwarded. Provider redirects are evidence, not fetch destinations.
const hosts = {
  tiktok: ['www.tiktok.com', 'm.tiktok.com', 'tiktok.com'],
  threads: ['www.threads.com', 'threads.com', 'www.threads.net', 'threads.net'],
  instagram: ['www.instagram.com', 'instagram.com'],
  facebook: ['www.facebook.com', 'facebook.com', 'm.facebook.com']
};
const labels = { tiktok: 'TikTok', threads: 'Threads', instagram: 'Instagram', facebook: 'Facebook' };
const known = new WeakSet();

function route(provider, path, direct, options = [], host = hosts[provider][0]) {
  const post = 'https://' + host + path;
  const target = Object.freeze({ provider, label: labels[provider], post, direct, options: Object.freeze(options) });
  known.add(target);
  return target;
}

export function shortLinkTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || pathname.length > 360 || !pathname.startsWith('/') ||
      /[^A-Za-z0-9._/-]/.test(pathname) || pathname.includes('//') || pathname.includes('..') ||
      /\/\.(?:\/|$)/.test(pathname)) return null;
  const path = pathname.replace(/\/$/, '');
  const tt = /^\/(?:tiktok\/(vm|vt)|(vm|vt)\.tiktok\.com)\/([A-Za-z0-9_-]{1,128})$/.exec(path);
  if (tt) return route('tiktok', '/' + tt[3] + '/', null, ['tiktok'], (tt[1] || tt[2]) + '.tiktok.com');
  if (/^\/(?:tiktok\/)?v\/[0-9]{1,22}\.html$/.test(path)) {
    return route('tiktok', path.replace(/^\/tiktok\//, '/'), null, ['tiktok'], 'm.tiktok.com');
  }
  const token = /^\/(?:(threads|tiktok)\/)?t\/([A-Za-z0-9_-]{1,128})$/.exec(path);
  if (token) {
    const first = token[1] || (/^Z[A-Za-z0-9]{6,12}$/.test(token[2]) ? 'tiktok' : 'threads');
    return route(first, '/t/' + token[2] + '/', null, token[1] ? [first] : ['threads', 'tiktok']);
  }
  const share = /^\/(?:(threads|instagram|facebook)\/)?share\/(?:(p|v|r)\/)?([A-Za-z0-9_-]{1,128})$/.exec(path);
  if (share) {
    const first = share[1] || (share[2] && share[2] !== 'p' ? 'facebook' : 'instagram');
    const options = share[1] || first === 'facebook' ? [first] : ['instagram', 'threads', 'facebook'];
    return route(first, path.slice(path.indexOf('/share/')) + '/', null, options);
  }
  // Instagram shortcodes can contain digits. An explicit Instagram path
  // always wins, while an all-digit unqualified Reel is a Facebook ID.
  if (/^\/reel\/[1-9][0-9]{0,23}$/.test(path)) return route('facebook', path, '/facebook' + path);
  const ig = /^\/(?:instagram\/)?([A-Za-z0-9_][A-Za-z0-9_.]{0,29})\/(p|reels?|tv)\/([A-Za-z0-9_-]{1,24})$/.exec(path);
  if (ig && !['facebook', 'share', 'stories', 'threads'].includes(ig[1])) {
    const local = '/' + (ig[2] === 'reels' ? 'reel' : ig[2]) + '/' + ig[3];
    return route('instagram', local + '/', '/instagram' + local);
  }
  const fb = path.replace(/^\/facebook\//, '/');
  if (/^\/events\/(?:s\/[A-Za-z0-9_.-]{1,180}\/)?[1-9]\d{0,23}$/.test(fb) ||
      /^\/[a-zA-Z0-9_.-]{1,80}\/(?:posts|videos)\/(?:[A-Za-z0-9_-]{1,160}\/)?(?:pfbid[a-zA-Z0-9]{8,160}|[1-9]\d{0,23})$/.test(fb) &&
      !/^\/[a-zA-Z0-9][a-zA-Z0-9.]{0,62}\/(?:posts|videos)\/(?:pfbid[a-zA-Z0-9]{8,160}|[1-9]\d{0,23})$/.test(fb) ||
      /^\/facebook\/videos\/[1-9]\d{0,23}$/.test(path)) return route('facebook', fb + '/');
  return null;
}

function canonical(provider, url) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts[provider].includes(url.hostname)) return null;
  const path = url.pathname.replace(/\/$/, '');
  switch (provider) {
    case 'tiktok':
      if (/^\/@[A-Za-z0-9_.]{1,32}\/(?:video|photo)\/\d{1,22}$/.test(path)) return '/tiktok' + path;
      break;
    case 'threads':
      if (/^\/@[A-Za-z0-9_.]{1,32}\/post\/[A-Za-z0-9_-]{1,24}$/.test(path)) return '/threads' + path;
      break;
    case 'instagram':
      if (/^\/(?:p|reels?|tv)\/[A-Za-z0-9_-]{1,24}$/.test(path)) return '/instagram' + path.replace(/^\/reels\//, '/reel/');
      break;
    case 'facebook':
      if (/^\/(?:reel|[A-Za-z0-9.]{1,63}\/(?:posts|videos))\/(?:pfbid[a-zA-Z0-9]{8,160}|[1-9]\d{0,23})$/.test(path)) return '/facebook' + path;
      break;
  }
  return null;
}

async function lookup(target, provider, signal) {
  const source = provider === target.provider ? target.post : 'https://' + hosts[provider][0] + new URL(target.post).pathname;
  const response = await fetch(source, {
    redirect: 'manual', credentials: 'omit', signal,
    headers: { accept: 'text/html', 'user-agent': 'FxEmbed/1.0' }
  });
  try {
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      return location && location.length <= 2048 ? canonical(provider, new URL(location, source)) : null;
    }
    if (response.status !== 200 || !/^text\/html\b/i.test(response.headers.get('content-type') || '') || !response.body) return null;
    let html = '';
    const decoder = new TextDecoder();
    const reader = response.body.getReader();
    try {
      while (html.length < 65536 && !/<\/head>/i.test(html)) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value.subarray(0, 65536 - html.length), { stream: true });
      }
    } finally { reader.releaseLock(); }
    for (const [tag] of html.split(/<\/head>/i, 1)[0].matchAll(/<(?:meta|link)\s[^<>]{1,2048}>/gi)) {
      if (!/\s(?:property=["']og:url["']|rel=["']canonical["'])/i.test(tag)) continue;
      const href = /\s(?:content|href)=["'](https:\/\/[^"']+)["']/i.exec(tag)?.[1];
      if (href) {
        const path = canonical(provider, new URL(href));
        if (path) return path;
      }
    }
    return null;
  } finally { response.body?.cancel().catch(() => {}); }
}

export async function resolveShortLink(target, signal) {
  if (!known.has(target)) return null;
  if (target.direct || !target.options.length) return target.direct || null;
  const deadline = AbortSignal.timeout(2400);
  const bounded = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const results = await Promise.allSettled(target.options.map(provider => lookup(target, provider, bounded)));
  const matches = results.filter(row => row.status === 'fulfilled' && row.value);
  return matches.length === 1 ? matches[0].value : null;
}

export async function resolveShort(pathname, search = '', signal) {
  const target = shortLinkTarget(pathname, search);
  if (!target) return null;
  const path = await resolveShortLink(target, signal);
  return path ? { path } : { provider: target.provider, label: target.label, post: target.post, redirectOnly: true };
}
