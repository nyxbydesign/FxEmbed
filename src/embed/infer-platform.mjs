const providers = [
  ['bluesky', /^\/profile\/[A-Za-z0-9-]{1,63}\.bsky\.social\/post\/[a-z2-7]{13}$/],
  ['tiktok', /^\/@[A-Za-z0-9_.]{1,32}\/(?:video|photo)\/[0-9]{1,22}$/],
  ['threads', /^\/@[A-Za-z0-9_.]{1,32}\/post\/[A-Za-z0-9_-]{1,24}$/],
  ['mastodon', /^\/@[A-Za-z0-9_]{1,32}\/[0-9]{1,22}$/],
  ['twitch', /^\/videos\/[1-9][0-9]{0,18}$/],
  ['twitch', /^\/(?:[A-Za-z0-9_]{1,25}\/)?clip\/[A-Za-z0-9_-]{4,128}$/],
];

const instagram = /^\/(p|reels?|tv)\/([A-Za-z0-9_-]{1,24})$/;

// Infer only from complete, unambiguous pathname shapes. Existing explicit
// routes and the default X route are resolved by the caller.
export function inferPlatformPath(pathname) {
  if (typeof pathname !== 'string' || pathname.length > 200 ||
      !pathname.startsWith('/') || /[^A-Za-z0-9_./@-]/.test(pathname)) {
    return null;
  }

  const path = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const instagramMatch = instagram.exec(path);
  if (instagramMatch) {
    const [, type, id] = instagramMatch;
    return '/instagram/' + (type === 'reels' ? 'reel' : type) + '/' + id;
  }

  for (const [provider, pattern] of providers) {
    if (pattern.test(path)) return '/' + provider + path;
  }
  return null;
}

const xHandle = /^[A-Za-z0-9_]{1,15}$/;
const twitchChannel = /^[A-Za-z0-9_]{1,25}$/;
const twitchClip = /^[A-Za-z0-9_-]{4,128}$/;
const reserved = new Set((
  'activate api article atmosphere bluesky blueskyapi browse clip clips dashboard directory downloads drops ' +
  'embed error explore friends hashtag health home i instagram inventory jobs login logout messages notifications ' +
  'owoembed payments prime products search set_base_redirect settings signup status statuses subscriptions ' +
  'tiktok threads mastodon turbo twitch twitter version videos wallet'
).split(' '));
const lookupBudgetMs = 2500;

function matchedTwitch(post, candidate) {
  return post?.provider === 'twitch' && post.id === candidate.id &&
    post.url === candidate.url && typeof post.author?.name === 'string' && post.author.name.length > 0 &&
    (!candidate.login || post.author.screen_name === candidate.login);
}

async function resolveCandidates(slug, { checkX, checkTwitch }, signal) {
  if (xHandle.test(slug) && await checkX(slug, signal) !== 'absent') return null;
  if (signal.aborted) return null;

  const candidates = [];
  if (twitchChannel.test(slug)) {
    const login = slug.toLowerCase();
    candidates.push({ id: login, login, path: '/twitch/' + login, url: 'https://www.twitch.tv/' + login });
  }
  if (twitchClip.test(slug)) {
    candidates.push({ id: slug, path: '/twitch/clip/' + slug, url: 'https://clips.twitch.tv/' + slug });
  }

  const results = await Promise.allSettled(candidates.map(async candidate => {
    const post = await checkTwitch(candidate.path, signal);
    return matchedTwitch(post, candidate) ? { path: candidate.path, post } : null;
  }));
  const matches = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  return matches.length === 1 ? matches[0] : null;
}

// A bare segment can be both an X handle and a Twitch channel or clip.
// Preserve X whenever its existence cannot be ruled out. Require exactly one
// matching public Twitch result, and return it for reuse by the renderer.
export async function resolveBare(pathname, { checkX, checkTwitch }) {
  const match = typeof pathname === 'string' && /^\/([A-Za-z0-9_-]{1,128})\/?$/.exec(pathname);
  if (!match || match[0] !== pathname || reserved.has(match[1].toLowerCase())) return null;
  const slug = match[1];
  if (!twitchChannel.test(slug) && !twitchClip.test(slug)) return null;

  const controller = new AbortController();
  let timer;
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, lookupBudgetMs);
  });
  try {
    return await Promise.race([resolveCandidates(slug, { checkX, checkTwitch }, controller.signal), deadline]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
