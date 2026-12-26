// Only first-party public pages or oEmbed documents. Embed HTML is never rendered.
export const nativeSocialPageHosts = {
  reddit: ['www.reddit.com', 'reddit.com', 'redd.it'],
  facebook: ['www.facebook.com', 'facebook.com', 'm.facebook.com'],
  instagram: ['www.instagram.com', 'instagram.com'],
  pinterest: ['www.pinterest.com', 'pinterest.com', 'pin.it']
};
export const nativeSocialImageHosts = {
  reddit: ['styles.redditmedia.com', 'i.redd.it', 'preview.redd.it'],
  facebook: ['fbcdn.net'],
  instagram: ['cdninstagram.com', 'fbcdn.net'],
  pinterest: ['i.pinimg.com']
};

const labels = { reddit: 'Reddit', facebook: 'Facebook', instagram: 'Instagram', pinterest: 'Pinterest' };
function page(provider, path, id, kind) {
  const post = 'https://' + nativeSocialPageHosts[provider][0] + path + '/';
  return { provider, label: labels[provider], post, id, kind };
}
function embed(item) {
  const endpoint = item.provider === 'reddit' ? '/oembed?format=json&url=' : '/oembed.json?url=';
  return { ...item, lookup: new URL(item.post).origin + endpoint + encodeURIComponent(item.post), format: 'json' };
}

function reddit(path, search) {
  const local = path.replace(/^\/reddit\//, '/');
  const share = /^\/(r|u|user)\/([a-zA-Z0-9_-]{1,32})\/s\/([a-zA-Z0-9_-]{4,80})$/.exec(local);
  if (share) return page('reddit', local, share[3], 'short');
  const user = /^\/(?:u|user)\/([A-Za-z0-9_-]{1,32})(?:\/(comments|submitted|posts|overview))?$/.exec(local);
  if (user) {
    if (!path.startsWith('/reddit/') && /^\/user\/[A-Za-z0-9]{22}$/.test(path)) return null;
    return page('reddit', '/user/' + user[1] + (user[2] ? '/' + user[2] : ''), user[1], 'user');
  }
  const thread = /^\/(?:(?:u|user)\/[A-Za-z0-9_-]{1,32}\/|(r\/[A-Za-z0-9_]{2,32}\/))?comments\/([A-Za-z0-9]{3,12})(\/[A-Za-z0-9_-]{1,200})?(?:\/([A-Za-z0-9]{3,12}))?$/.exec(local);
  const short = /^\/(?:reddit|redd\.it)\/([A-Za-z0-9]{3,12})$/.exec(path);
  if (!thread && !short) return null;
  const id = (thread?.[2] || short[1]).toLowerCase();
  const params = new URLSearchParams(search).getAll('comment');
  if (params.length && (params.length !== 1 || !/^[a-zA-Z0-9]{3,12}$/.test(params[0]))) return null;
  const reply = (thread?.[4] || params[0] || '').toLowerCase();
  const base = '/' + (thread?.[1] || '') + 'comments/' + id;
  const suffix = reply ? '/comment/' + reply : thread?.[3] || '';
  return embed({ ...page('reddit', base + suffix, id, 'thread'), reply });
}

export function nativeSocialTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || pathname.length > 420 || !pathname.startsWith('/') ||
      typeof search !== 'string' || search.length > 2048 || /[^A-Za-z0-9_./-]/.test(pathname) ||
      pathname.includes('//') || pathname.includes('..') || /\/\.(?:\/|$)/.test(pathname)) return null;
  const path = pathname.replace(/\/$/, '');
  const pin = /^\/(?:pinterest\/)?pin\/([1-9]\d{4,24})$/.exec(path);
  if (pin) return embed(page('pinterest', '/pin/' + pin[1], pin[1], 'pin'));
  const small = /^\/(?:pinterest\/short|pin\.it)\/([a-zA-Z0-9_-]{4,48})$/.exec(path);
  if (small) return { provider: 'pinterest', label: 'Pinterest', post: 'https://pin.it/' + small[1], id: small[1], kind: 'short' };

  const fb = path.replace(/^\/facebook\//, '/');
  const event = /^\/events\/(?:s\/[a-zA-Z0-9_.-]{1,180}\/)?([1-9]\d{0,23})$/.exec(fb);
  if (event) return page('facebook', '/events/' + event[1], event[1], 'event');
  const group = /^\/groups\/([a-zA-Z0-9_.-]{1,80})$/.exec(fb);
  if (group) return page('facebook', fb, group[1], 'group');
  const video = /^\/facebook\/videos\/([1-9]\d{0,23})$/.exec(path);
  if (video) return page('facebook', fb, video[1], 'video');
  const fbPost = /^\/(?:[a-zA-Z0-9_.-]{1,80}\/(?:posts|videos)|groups\/[a-zA-Z0-9_.-]{1,80}\/(?:posts|permalink))\/(?:[a-zA-Z0-9_-]{1,160}\/)?(pfbid[a-zA-Z0-9]{8,160}|[1-9]\d{0,23})$/.exec(fb);
  if (fbPost) return page('facebook', fb, fbPost[1], 'post');

  const ig = path.replace(/^\/instagram\//, '/');
  const story = /^\/stories\/[a-zA-Z0-9_][a-zA-Z0-9_.]{0,29}\/([0-9]{1,24})$/.exec(ig);
  if (story && !/^\/stories\/(?:status(?:es)?|article)\//.test(path)) return page('instagram', ig, story[1], 'story');
  return reddit(path, search);
}

export function followNativeSocial(target, location) {
  if (target.kind !== 'short' || !['reddit', 'pinterest'].includes(target.provider)) return null;
  let url;
  try { url = new URL(location); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !nativeSocialPageHosts[target.provider].includes(url.hostname)) return null;
  const next = nativeSocialTarget(url.pathname, url.search);
  return next?.provider === target.provider && ['thread', 'pin'].includes(next.kind) ? next : null;
}

function oEmbed(target, data) {
  if (data?.type !== 'rich' || typeof data.title !== 'string' || !data.title.trim() ||
      typeof data.html !== 'string' || data.html.length > 32768 || data.nsfw || data.over_18 ||
      /\b(?:nsfw|quarantined|removed|deleted|adult content)\b/i.test(data.title)) return null;
  if (target.provider === 'pinterest') {
    if (data.provider_name !== 'Pinterest' || data.provider_url !== 'https://www.pinterest.com') return null;
    const ref = /<iframe\s[^>]*?\bsrc=["']https:\/\/assets\.pinterest\.com\/ext\/embed\.html\?id=(\d+)(?:&|["'])/i.exec(data.html);
    if (ref?.[1] !== target.id) return null;
    const image = typeof data.thumbnail_url === 'string' &&
      /^https:\/\/i\.pinimg\.com\/[a-zA-Z0-9_/.-]+\.(?:png|jpe?g|webp|gif)$/i.test(data.thumbnail_url);
    return {
      author: { name: data.author_name || 'Pinterest' }, text: data.title,
      media: { all: image ? [{ type: 'photo', url: data.thumbnail_url }] : [] }
    };
  }
  if (data.provider_name !== 'reddit' || data.provider_url !== 'https://www.reddit.com') return null;
  const first = /<a\s+href="https:\/\/www\.reddit\.com(\/[^"?#]{1,400})/.exec(data.html);
  const actual = first && reddit(first[1].replace(/\/$/, ''), '');
  if (actual?.kind !== 'thread' || actual.id !== target.id || actual.reply !== target.reply) return null;
  // Reddit returns the parent submission's title and sometimes its author
  // even for a reply. Never present those as the comment's own text or author.
  const user = typeof data.author_name === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(data.author_name)
    ? 'u/' + data.author_name : 'Reddit';
  return { author: { name: target.reply ? 'Reddit' : user }, text: (target.reply ? 'Comment on ' : '') + data.title };
}

export function normalizeNativeSocial(target, { meta, data }) {
  if (target.format === 'json') return oEmbed(target, data);
  const title = meta['og:title'];
  const text = meta['og:description'] || '';
  if (!title || !text || target.kind === 'short' ||
      /\b(?:log\s?in|sign\s?in|sign\s?up|nsfw|age.restricted|sensitive content|private (?:account|group)|quarantined|password protected|content unavailable)\b/i.test(title + ' ' + text)) return null;
  let url;
  try { url = new URL(meta['og:url']); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !nativeSocialPageHosts[target.provider].includes(url.hostname)) return null;
  const actual = nativeSocialTarget(url.pathname, url.search);
  if (!actual || actual.provider !== target.provider || actual.kind !== target.kind || actual.id !== target.id) return null;
  if (target.kind === 'story' && actual.post !== target.post) return null;
  if (target.kind === 'post' && target.post.includes('/groups/') && !/\bpublic group\b/i.test(text)) return null;
  return undefined;
}
