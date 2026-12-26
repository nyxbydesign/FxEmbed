// Only canonical public content paths. Never forward a share URL's tracking
// parameters, an arbitrary redirect target, or a provider's embed HTML.
export const socialPageHosts = {
  facebook: ['www.facebook.com'],
  reddit: ['www.reddit.com'],
  tumblr: ['www.tumblr.com'],
  pinterest: ['www.pinterest.com', 'pin.it']
};
export const socialImageHosts = {
  facebook: ['fbcdn.net'],
  reddit: [],
  tumblr: ['media.tumblr.com'],
  pinterest: ['i.pinimg.com']
};

const tumblrReserved = new Set((
  'api article artworks audio blog blogs clip clips comments dashboard embed explore facebook ' +
  'furaffinity hashtag home i instagram iwara login logout mastodon media newgrounds p page pages ' +
  'photo pin pinterest pixiv playlist post posts profile r reddit reel reels search settings share ' +
  'signup spotify status statuses stories tagged threads tiktok track tumblr tv twitch twitter ' +
  'user users v video videos view watch web www'
).split(' '));

function target(provider, label, path, id) {
  return { provider, label, post: 'https://' + socialPageHosts[provider][0] + path, id };
}

function facebook(path, search) {
  const explicit = path.startsWith('/facebook/');
  const local = explicit ? path.slice(9) : path;
  const content = /^\/(?:[a-zA-Z0-9][a-zA-Z0-9.]{0,62}\/(?:posts|videos)|groups\/[A-Za-z0-9_.-]{1,80}\/(?:posts|permalink))\/([1-9]\d{0,23}|pfbid[a-zA-Z0-9]{8,160})$/.exec(local);
  if (content) return target('facebook', 'Facebook', local + '/', content[1]);
  // Instagram uses these same paths on the default host.
  if (explicit) {
    const shared = /^\/(?:reel|share(?:\/[prv])?)\/([a-zA-Z0-9_-]{1,128})$/.exec(local);
    if (shared) return target('facebook', 'Facebook', local + '/', shared[1]);
  }
  const key = local === '/watch' ? 'v' : local === '/photo' || local === '/photo.php' ? 'fbid' : null;
  if (!key || typeof search !== 'string' || search.length > 2048) return null;
  const ids = new URLSearchParams(search).getAll(key);
  if (ids.length !== 1 || !/^[1-9]\d{0,23}$/.test(ids[0])) return null;
  return target('facebook', 'Facebook', local + (local.endsWith('.php') ? '?' : '/?') + key + '=' + ids[0], ids[0]);
}

export function socialTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || pathname.length > 420 || !pathname.startsWith('/') ||
      /[^A-Za-z0-9_./-]/.test(pathname) || pathname.includes('//') || pathname.includes('..') ||
      /\/\.(?:\/|$)/.test(pathname)) return null;
  const path = pathname.replace(/\/$/, '');
  const pin = /^\/(?:pinterest\/)?pin\/([1-9]\d{4,24})$/.exec(path);
  if (pin) return target('pinterest', 'Pinterest', '/pin/' + pin[1] + '/', pin[1]);
  const short = /^\/(?:pinterest\/short|pin\.it)\/([a-zA-Z0-9_-]{4,48})$/.exec(path);
  if (short) return { provider: 'pinterest', label: 'Pinterest', post: 'https://pin.it/' + short[1], id: short[1] };

  const redditPath = path.replace(/^\/reddit\//, '/');
  const post = /^\/(?:r\/[A-Za-z0-9_]{2,32}\/)?comments\/([a-z0-9]{3,12})(?:\/[A-Za-z0-9_-]{1,200}(?:\/[a-z0-9]{3,12})?)?$/.exec(redditPath);
  const shortPost = /^\/(?:reddit|redd\.it)\/([a-z0-9]{3,12})$/.exec(path);
  if (post || shortPost) {
    const id = (post || shortPost)[1];
    const item = target('reddit', 'Reddit', post ? redditPath + '/' : '/comments/' + id + '/', id);
    return { ...item, format: 'json', lookup: 'https://www.reddit.com/oembed?url=' + encodeURIComponent(item.post) + '&format=json' };
  }
  const share = /^\/r\/[A-Za-z0-9_]{2,32}\/s\/([a-zA-Z0-9_-]{4,48})$/.exec(redditPath);
  if (share) return { ...target('reddit', 'Reddit', redditPath + '/', share[1]), redirectOnly: true };

  const blog = /^\/(tumblr\/)?([A-Za-z0-9][A-Za-z0-9-]{0,31})\/(?:post\/)?([1-9]\d{0,20})(\/[a-zA-Z0-9_-]{1,200})?$/.exec(path);
  if (blog && (blog[1] || (blog[3].length >= 11 && !tumblrReserved.has(blog[2].toLowerCase())))) {
    // Tumblr 301s bare post IDs to the canonical slug. Retain the slug on that hop.
    return target('tumblr', 'Tumblr', '/' + blog[2] + '/' + blog[3] + (blog[4] || ''), blog[3]);
  }
  return facebook(path, search);
}

function redditPost(target, data) {
  if (data?.provider_name !== 'reddit' || data.provider_url !== 'https://www.reddit.com' ||
      data.type !== 'rich' || typeof data.title !== 'string' || !data.title.trim() ||
      typeof data.html !== 'string' || data.html.length > 32768 || data.over_18 || data.nsfw ||
      /\b(?:nsfw|quarantined|removed|deleted)\b/i.test(data.title)) return null;
  // Read only the ID from the first canonical post link. Never pass the HTML to the renderer.
  const id = /<a\s+href="https:\/\/www\.reddit\.com\/(?:r\/[A-Za-z0-9_]+\/)?comments\/([a-z0-9]+)\//.exec(data.html)?.[1];
  if (id !== target.id) return null;
  const author = typeof data.author_name === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(data.author_name)
    ? 'u/' + data.author_name : 'Reddit';
  return { text: data.title, author: { name: author }, media: { all: [] } };
}

export function normalizeSocial(target, { meta, data }) {
  if (target.provider === 'reddit') return redditPost(target, data);
  const title = meta['og:title'] || '';
  const body = meta['og:description'] || '';
  if (!title || /^(?:(?:log|sign) ?in|register|page not found|facebook|tumblr|pinterest|content unavailable)(?:$|[ |:–-])/i.test(title) ||
      /\b(?:nsfw|age.restricted|mature content|sensitive content|restricted content|login required|password protected)\b/i.test(title + ' ' + body)) return null;
  let url;
  try { url = new URL(meta['og:url']); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !socialPageHosts[target.provider]?.includes(url.hostname)) return null;
  if (target.provider === 'tumblr') {
    const match = /^\/([A-Za-z0-9-]+)\/(\d+)(?:\/|$)/.exec(url.pathname);
    if (!match || match[2] !== target.id || meta['og:type'] !== 'article' || !body) return null;
    const image = meta['og:image'];
    const avatar = Number(meta['og:image:width']) <= 200 && Number(meta['og:image:height']) <= 200;
    const result = { author: { name: '@' + match[1] }, text: body, media: { all: [] } };
    if (image && avatar) result.author.avatar_url = image;
    else if (image) result.media.all.push({ type: 'photo', url: image });
    const date = Date.parse(meta['article:published_time']);
    if (Number.isFinite(date) && date > 0) result.created_timestamp = Math.floor(date / 1000);
    return result;
  }
  if (target.provider === 'pinterest') {
    if (url.pathname !== '/pin/' + target.id + '/' && url.pathname !== '/pin/' + target.id) return null;
  } else if (target.provider === 'facebook') {
    if (!url.pathname.split('/').includes(target.id) &&
        !['v', 'fbid', 'story_fbid'].some(key => url.searchParams.get(key) === target.id)) return null;
  } else return null;
  return undefined;
}
