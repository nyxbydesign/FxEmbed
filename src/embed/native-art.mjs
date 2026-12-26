import { artTarget, normalizeArt } from './art-routes.mjs';

export const nativeArtPageHosts = {
  deviantart: ['www.deviantart.com'],
  bilibili: ['www.bilibili.com', 'api.bilibili.com']
};
export const nativeArtImageHosts = { deviantart: [], bilibili: ['hdslb.com'] };

export function nativeArtTarget(pathname) {
  if (typeof pathname !== 'string' || pathname.length > 360 || pathname.includes('..')) return null;
  const path = pathname.replace(/\/$/, '');
  const da = /^\/(?:deviantart\/)?((?:deviation\/|[\w-]{1,50}\/journal\/(?:[\w-]|%[0-9a-fA-F]{2}){1,235}-)([1-9]\d{0,14}))$/.exec(path);
  if (da && !/%(?:2f|5c|25|3f|23|2e|0[ad])/i.test(path)) return {
    provider: 'deviantart', label: 'DeviantArt', id: da[2], post: 'https://www.deviantart.com/' + da[1]
  };
  // The numeric /deviation/ alias redirects to a canonical artwork or journal.
  // The caller accepts a redirect only for the same provider and deviation ID.
  const art = artTarget(pathname);
  if (art?.provider === 'deviantart') return art;

  const bili = /^\/(?:bilibili\/)?(bangumi\/play\/(?:ep|ss)|audio\/au)([1-9]\d{0,14})$/.exec(path);
  if (!bili) return null;
  const [, prefix, id] = bili;
  const kind = prefix.slice(-2);
  const lookup = kind === 'au'
    ? 'https://www.bilibili.com/audio/music-service-c/web/song/info?sid=' + id
    : 'https://api.bilibili.com/pgc/view/web/season?' + (kind === 'ep' ? 'ep_id=' : 'season_id=') + id;
  return {
    provider: 'bilibili', label: 'Bilibili', kind, id,
    post: 'https://www.bilibili.com/' + prefix + id, lookup, format: 'json'
  };
}

function cover(url) {
  if (typeof url !== 'string' || !/^https?:\/\/i[0-9]\.hdslb\.com\/bfs\/(?:archive|bangumi|music)\/[a-f0-9]{32,64}\.(?:png|jpe?g|webp)$/i.test(url)) return [];
  return [{ url: url.replace(/^http:/, 'https:') }];
}

function describe(title, by, image, stats, date) {
  if (typeof title !== 'string' || !title.trim()) return null;
  return {
    text: title, author: { name: by || 'Bilibili' }, media: { all: cover(image) },
    views: stats?.play ?? stats?.views, likes: stats?.likes, replies: stats?.reply ?? stats?.comment,
    created_timestamp: date
  };
}

export function normalizeNativeArt(target, fields) {
  if (target.provider === 'deviantart') return normalizeArt(target, fields);
  const { data } = fields;
  if (target.provider !== 'bilibili' || data?.code !== 0) return null;
  if (target.kind === 'au') {
    // This endpoint returns song information only. Never follow media or lyric URLs.
    const song = data.data;
    if (song?.id !== Number(target.id) || song.limit !== 0 || song.statistic?.sid !== song.id) return null;
    return describe(song.title, song.author || song.uname, song.cover, song.statistic, song.passtime);
  }
  const season = data.result;
  if (season?.rights?.can_watch !== 1) return null;
  const by = season.up_info?.uname;
  if (target.kind === 'ss' && season.season_id === Number(target.id)) {
    return describe(season.title, by, season.cover, season.stat);
  }
  if (target.kind !== 'ep') return null;
  // Extras can belong to a separate section. Never substitute season totals for episode stats.
  const sections = Array.isArray(season.section) ? season.section.slice(0, 100) : [];
  for (const section of [season, ...sections]) {
    if (!Array.isArray(section?.episodes)) continue;
    const ep = section.episodes.find(row => row?.id === Number(target.id));
    if (ep && ep.ep_id === ep.id && ep.rights?.area_limit === 0) {
      return describe(ep.share_copy || ep.show_title || ep.long_title, by, ep.cover, ep.stat, ep.pub_time);
    }
  }
  return null;
}
