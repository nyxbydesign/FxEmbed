// Match only complete provider paths. Redirect-only destinations never supply
// a fetch URL and receive no caller-controlled host or query string.
function original(provider, label, post) {
  return { provider, label, post, redirectOnly: true };
}

const tumblrReserved = new Set((
  'api article artworks audio blog blogs clip clips comments dashboard embed explore facebook ' +
  'furaffinity hashtag home i instagram iwara login logout mastodon media newgrounds p page pages ' +
  'photo pin pinterest pixiv playlist post posts profile r reddit reel reels search settings share ' +
  'signup spotify status statuses stories tagged threads tiktok track tumblr tv twitch twitter ' +
  'user users v video videos view watch web www bbs news deviation opus full series'
).split(' '));

export function moreTarget(pathname, search = '') {
  if (typeof pathname !== 'string' || pathname.length > 420 || !pathname.startsWith('/') ||
      /[^A-Za-z0-9_./-]/.test(pathname) || pathname.includes('//') || pathname.includes('..') ||
      /\/\.(?:\/|$)/.test(pathname)) return null;
  const path = pathname.replace(/\/$/, '');

  const spotify = /^\/(spotify\/)?(intl-[a-zA-Z]{2}\/)?user\/([A-Za-z0-9_.-]{1,64})$/.exec(path);
  if (spotify && (spotify[1] || spotify[2] || /^[a-zA-Z0-9]{22}$/.test(spotify[3]))) {
    return original('spotify', 'Spotify', 'https://open.spotify.com/user/' + spotify[3]);
  }

  const reddit = path.replace(/^\/reddit\//, '/');
  const user = /^\/(?:u|user)\/([A-Za-z0-9_-]{1,32})(?:\/(comments|submitted|posts|overview|s\/[A-Za-z0-9_-]{4,80}))?$/.exec(reddit);
  if (user) {
    const tail = user[2] ? user[2] + '/' : '';
    return original('reddit', 'Reddit', 'https://www.reddit.com/user/' + user[1] + '/' + tail);
  }
  const comment = /^\/(?:(?:u|user)\/[A-Za-z0-9_-]{1,32}\/|(r\/[A-Za-z0-9_]{2,32}\/))?comments\/([A-Za-z0-9]{3,12})(\/[A-Za-z0-9_-]{1,200})?(?:\/([A-Za-z0-9]{3,12}))?$/.exec(reddit);
  if (comment) {
    const [, subreddit, id, slug, reply] = comment;
    // The existing oEmbed reader validates a post ID, not an individual reply.
    const keys = typeof search === 'string' && search.length <= 2048
      ? new URLSearchParams(search).getAll('comment') : [];
    if (reply || (keys.length === 1 && /^[A-Za-z0-9]{3,12}$/.test(keys[0]))) {
      return original('reddit', 'Reddit', 'https://www.reddit.com' + reddit + '/' +
        (reply ? '' : '?comment=' + keys[0]));
    }
    return { path: '/' + (subreddit || '') + 'comments/' + id.toLowerCase() +
      (slug || '') };
  }
  if (/^\/r\/[A-Za-z0-9_]{2,32}\/s\/[A-Za-z0-9_-]{4,80}$/.test(reddit)) {
    return original('reddit', 'Reddit', 'https://www.reddit.com' + reddit + '/');
  }

  const da = /^\/(?:deviantart\/)?(deviation\/[1-9]\d{0,14}|[\w-]{1,50}\/journal\/[\w-]{1,235})$/.exec(path);
  if (da) return original('deviantart', 'DeviantArt', 'https://www.deviantart.com/' + da[1]);
  const ng = /^\/(?:newgrounds\/)?(news\/post\/[1-9]\d{0,14}|bbs\/topic\/[1-9]\d{0,14}(?:\/[1-9]\d{0,5})?|series\/[\w-]{1,160})$/.exec(path);
  if (ng) return original('newgrounds', 'Newgrounds', 'https://www.newgrounds.com/' + ng[1]);
  const bili = /^\/(?:bilibili\/)?(opus\/[1-9]\d{0,21}|audio\/au[1-9]\d{0,18})$/.exec(path);
  if (bili) return original('bilibili', 'Bilibili', 'https://www.bilibili.com/' + bili[1]);

  // Bilibili video identifiers have precedence over Iwara's generic video path.
  const iwara = /^\/(video|image)\/([A-Za-z0-9_-]{1,64})(?:\/[A-Za-z0-9_-]{1,160})?$/.exec(path);
  if (iwara && !(iwara[1] === 'video' && /^(?:BV[A-Za-z0-9]{10}|av[1-9]\d{0,18})$/.test(iwara[2]))) {
    return { path: '/iwara' + path };
  }

  const blog = /^\/([A-Za-z0-9][A-Za-z0-9-]{0,31})\/(?:post\/)?([1-9]\d{0,9})(\/[A-Za-z0-9_-]{1,200})?$/.exec(path);
  if (blog && !tumblrReserved.has(blog[1].toLowerCase())) {
    return { path: '/tumblr/' + blog[1] + '/' + blog[2] + (blog[3] || '') };
  }
  return null;
}
