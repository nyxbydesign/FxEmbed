export const mediaPageHosts = {
  spotify: ['open.spotify.com'],
  bilibili: ['www.bilibili.com', 'api.bilibili.com'],
  iwara: ['www.iwara.tv']
};
export const mediaImageHosts = {
  spotify: ['scdn.co', 'spotifycdn.com'],
  bilibili: ['hdslb.com'],
  iwara: []
};

const spotify = 'https://open.spotify.com';
const bili = 'https://www.bilibili.com';

export function mediaTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || pathname.length > 300 || /[^A-Za-z0-9_/-]/.test(pathname)) return null;
  const path = pathname.replace(/\/$/, '');
  const music = /^\/(?:spotify\/)?(?:intl-[a-zA-Z]{2}\/)?(track|album|playlist|artist|show|episode|audiobook)\/([a-zA-Z0-9]{22})$/.exec(path);
  if (music) {
    const [, kind, id] = music;
    const post = spotify + '/' + kind + '/' + id;
    return {
      label: 'Spotify', provider: 'spotify', kind, id, post,
      lookup: spotify + '/oembed?url=' + encodeURIComponent(post), format: 'json'
    };
  }
  const video = /^\/(?:bilibili\/)?video\/(BV[a-zA-Z0-9]{10}|av[1-9][0-9]{0,18})$/.exec(path);
  if (video) {
    const id = video[1];
    const selector = id.startsWith('BV') ? 'bvid=' + id : 'aid=' + id.slice(2);
    const page = typeof search === 'string' && search.length < 2048 ? new URLSearchParams(search).get('p') : null;
    return {
      label: 'Bilibili', provider: 'bilibili', id,
      post: bili + '/video/' + id + '/' + (/^[1-9][0-9]{0,3}$/.test(page) ? '?p=' + page : ''),
      lookup: 'https://api.bilibili.com/x/web-interface/view?' + selector, format: 'json'
    };
  }
  const series = /^\/(?:bilibili\/)?(bangumi\/play\/(?:ep|ss)[1-9][0-9]{0,18}|read\/cv[1-9][0-9]{0,18})$/.exec(path);
  if (series) return { label: 'Bilibili', provider: 'bilibili', post: bili + '/' + series[1], redirectOnly: true };

  // Generic video and image paths do not identify their source. Iwara also
  // requires a content gate, so leave the page and its media on the original site.
  const iwara = /^\/iwara\/((?:video|image)\/[a-zA-Z0-9_-]{1,64}(?:\/[a-zA-Z0-9_-]{1,160})?|profile\/[a-zA-Z0-9_-]{1,64})$/.exec(path);
  if (iwara) return { label: 'Iwara', provider: 'iwara', post: 'https://www.iwara.tv/' + iwara[1], redirectOnly: true };
  return null;
}

function artwork(value, allowed) {
  if (typeof value !== 'string' || value.length > 1024 || !allowed.test(value)) return [];
  return [{ type: 'photo', url: value.replace(/^http:/, 'https:') }];
}

function spotifyInfo(target, data) {
  if (data?.provider_name !== 'Spotify' || typeof data.title !== 'string' || !data.title.trim()) return null;
  // Bind the response to the requested item. Never render or fetch the player.
  let url;
  try { url = new URL(data.iframe_url); } catch { return null; }
  const expected = '/embed/' + target.kind + '/' + target.id;
  if (url.origin !== spotify || url.username || url.password ||
      (url.pathname !== expected && url.pathname !== expected + '/video')) return null;
  return {
    text: data.title.trim(), author: { name: 'Spotify · ' + target.kind },
    media: { all: artwork(data.thumbnail_url, /^https:\/\/[a-z0-9-]+\.(?:scdn\.co|spotifycdn\.com)\/(?:image|images)\/[a-zA-Z0-9_-]+$/) }
  };
}

function biliInfo(target, envelope) {
  const item = envelope?.data;
  if (envelope?.code !== 0 || item?.state !== 0 || typeof item.title !== 'string' || !item.title.trim()) return null;
  if (target.id.startsWith('BV') ? item.bvid !== target.id : 'av' + item.aid !== target.id) return null;
  const rights = item.rights;
  if (!rights || rights.no_share !== 0 || rights.pay !== 0 || rights.ugc_pay || rights.arc_pay ||
      rights.ugc_pay_preview || item.is_upower_exclusive || item.is_story || item.is_stein_gate) return null;
  const post = {
    text: item.title.trim(),
    author: { name: typeof item.owner?.name === 'string' && item.owner.name.trim() || 'Bilibili' },
    media: { all: artwork(item.pic, /^https?:\/\/i[0-9]\.hdslb\.com\/bfs\/(?:archive|garb|creative|video)\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i) }
  };
  if (Number.isSafeInteger(item.pubdate) && item.pubdate > 0) post.created_timestamp = item.pubdate;
  for (const [field, key] of [['views', 'view'], ['likes', 'like'], ['replies', 'reply']]) {
    const value = item.stat?.[key];
    if (Number.isSafeInteger(value) && value >= 0) post[field] = value;
  }
  return post;
}

export function normalizeMedia(target, { data }) {
  if (target.provider === 'spotify') return spotifyInfo(target, data);
  if (target.provider === 'bilibili' && !target.redirectOnly) return biliInfo(target, data);
  return null;
}
