export const artPageHosts = {
  pixiv: ['www.pixiv.net'], furaffinity: ['www.furaffinity.net'],
  deviantart: ['www.deviantart.com'], newgrounds: ['www.newgrounds.com']
};
export const artImageHosts = {
  pixiv: ['embed.pixiv.net'], furaffinity: ['t.furaffinity.net'],
  deviantart: [], newgrounds: []
};

export function artTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || pathname.length > 360 || pathname.includes('..')) return null;
  const path = pathname.replace(/\/$/, '');
  let id = /^\/(?:pixiv\/)?(?:[a-z]{2}(?:-[a-z]{2})?\/)?artworks\/([1-9]\d{0,14})$/.exec(path)?.[1];
  if (!id && /^\/(?:pixiv\/)?member_illust\.php$/.test(path) && search.length < 512) {
    const ids = new URLSearchParams(search).getAll('illust_id');
    if (ids.length === 1 && /^[1-9]\d{0,14}$/.test(ids[0])) id = ids[0];
  }
  if (id) return {
    provider: 'pixiv', label: 'Pixiv', id, post: 'https://www.pixiv.net/artworks/' + id,
    lookup: 'https://www.pixiv.net/ajax/illust/' + id, format: 'json'
  };
  id = /^\/(?:(?:furaffinity|fa)\/)?(?:view|full)\/([1-9]\d{0,14})$/.exec(path)?.[1];
  if (id) return {
    provider: 'furaffinity', label: 'Fur Affinity', id,
    post: 'https://www.furaffinity.net/view/' + id + '/'
  };
  const da = /^\/(?:deviantart\/)?([\w-]{1,50})\/art\/((?:[\w-]|%[0-9a-fA-F]{2}){1,235}-([1-9]\d{0,14}))$/.exec(path);
  if (da && !/%(?:2f|5c|25|3f|23|2e|0[ad])/i.test(da[2])) return {
    provider: 'deviantart', label: 'DeviantArt', id: da[3],
    post: 'https://www.deviantart.com/' + da[1].toLowerCase() + '/art/' + da[2]
  };
  const ng = /^\/(?:newgrounds\/)?(art\/view\/[\w-]{1,50}\/[\w-]{1,200}|(?:audio\/listen|portal\/view)\/[1-9]\d{0,14})$/.exec(path);
  if (ng) return {
    provider: 'newgrounds', label: 'Newgrounds', redirectOnly: true,
    post: 'https://www.newgrounds.com/' + ng[1]
  };
  return null;
}

function timestamp(date) {
  const seconds = Math.floor(Date.parse(date) / 1000);
  return seconds > 0 ? seconds : undefined;
}

function pixiv(target, data) {
  const work = data?.body;
  if (data?.error !== false || work?.id !== target.id || work.restrict !== 0 ||
      work.xRestrict !== 0 || ![0, 1, 2].includes(work.sl) || work.isMasked ||
      typeof work.userName !== 'string' || typeof work.title !== 'string') return null;
  return {
    author: { name: work.userName }, text: work.title, created_timestamp: timestamp(work.createDate),
    likes: work.likeCount, views: work.viewCount, replies: work.commentCount,
    media: { all: [{ url: 'https://embed.pixiv.net/decorate.php?illust_id=' + target.id }] }
  };
}

function furAffinity(target, meta, html) {
  if (meta['og:url'] !== target.post || meta['twitter:label2'] !== 'Rating' ||
      meta['twitter:data2'] !== 'General') return null;
  const title = meta['og:title'] || '';
  const pos = title.lastIndexOf(' by ');
  const image = meta['og:image'];
  const date = /<span\s+class="popup_date"[^>]{0,192}\sdata-time="(\d{9,11})"/.exec(html)?.[1];
  const thumb = /^https:\/\/t\.furaffinity\.net\/(\d+)@\d+-\d+\.(?:png|jpe?g|webp)$/.exec(image);
  return {
    author: { name: pos > 0 ? title.slice(pos + 4) : target.label },
    text: pos > 0 ? title.slice(0, pos) : title,
    media: { all: thumb?.[1] === target.id ? [{ url: image }] : [] },
    created_timestamp: date ? Number(date) : undefined
  };
}

function deviantArt(target, ld) {
  const nodes = ld.flatMap(value => Array.isArray(value?.['@graph']) ? value['@graph'] : [value]);
  const item = nodes.find(node => node?.['@type'] === 'WebPage' && node.url === target.post)?.mainEntity;
  if (item?.url !== target.post || item.contentRating !== 'Safe' || item.isAccessibleForFree !== true ||
      typeof item.name !== 'string') return null;
  const artist = nodes.find(node => node?.['@type'] === 'Person' && node['@id'] === item.creator?.['@id']);
  const count = action => Array.isArray(item.interactionStatistic)
    ? item.interactionStatistic.find(row => row?.interactionType === 'https://schema.org/' + action)?.userInteractionCount
    : undefined;
  // The upstream artwork URL can contain a signed access token. Keep it out of previews.
  return {
    author: { name: artist?.name || target.label },
    text: item.name.replace(/ by [\w-]+ on DeviantArt$/, ''),
    likes: count('LikeAction'), views: count('ViewAction'), replies: count('CommentAction'),
    created_timestamp: timestamp(item.datePublished), media: { all: [] }
  };
}

export function normalizeArt(target, { meta, ld, data, html }) {
  switch (target.provider) {
    case 'pixiv': return pixiv(target, data);
    case 'furaffinity': return furAffinity(target, meta, html);
    case 'deviantart': return deviantArt(target, ld);
    case 'newgrounds': return null;
  }
}
