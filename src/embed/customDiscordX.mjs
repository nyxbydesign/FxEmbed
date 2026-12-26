import {
  counts, creationTime, displayText, escapedHtml, quoteParts, renderDiscordCard, utcTime, visibleText
} from './customDiscordCard.mjs';

const handleOf = value => typeof value === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(value) ? value : '';

function asset(value, role) {
  if (typeof value !== 'string' || value.length > 2048) return;
  let url;
  try { url = new URL(value); } catch { return; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return;
  const host = url.hostname;
  const path = url.pathname;
  const image = host === 'pbs.twimg.com';
  if (role === 'avatar') {
    if (image && path.startsWith('/profile_images/')) return url.href;
  } else if (role === 'video') {
    if (host === 'video.twimg.com' && /\.(?:mp4|webm|mov)$/i.test(path)) return url.href;
  } else if (image && /^\/(?:media|tweet_video_thumb|ext_tw_video_thumb|amplify_video_thumb)\//.test(path)) {
    return url.href;
  }
}

function statusMedia(post) {
  const media = post?.media;
  const all = Array.isArray(media?.all) && media.all.length > 0
    ? media.all : [...(media?.photos ?? []), ...(media?.videos ?? [])];
  return all.flatMap(entry => {
    const video = asset(entry?.url, 'video');
    const image = asset(entry?.url, 'image');
    const poster = asset(entry?.thumbnail_url, 'image');
    return video ? [{ url: video, poster }] : image ? [{ url: image, poster: image }] : [];
  });
}

function externalCard(headers) {
  const values = new Map();
  for (const [tag] of headers.matchAll(/<meta\b[^>]*>/gi)) {
    const key = tag.match(/\s(?:name|property)="(twitter:player|og:video:url|og:video|og:image)"/i)?.[1];
    const value = tag.match(/\scontent="([^"]*)"/i)?.[1];
    if (key && value && !values.has(key.toLowerCase())) values.set(key.toLowerCase(), value.replace(/&amp;/g, '&'));
  }
  for (const key of ['twitter:player', 'og:video:url', 'og:video']) {
    const candidate = values.get(key);
    if (!candidate || candidate.length > 512) continue;
    let url;
    try { url = new URL(candidate); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) continue;
    if (['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)) {
      const id = /^\/embed\/([A-Za-z0-9_-]{11})$/.exec(url.pathname)?.[1];
      if (id) return {
        poster: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
        youtubeId: id,
        youtubeUrl: 'https://www.youtube.com/watch?v=' + id
      };
    }
    if (['x.com', 'twitter.com'].includes(url.hostname) &&
        /^\/i\/(?:broadcasts|spaces)\/[A-Za-z0-9]{1,30}$/.test(url.pathname)) {
      return {
        poster: asset(values.get('og:image'), 'image'),
        button: { type: 2, style: 5, label: 'Watch on X', url: 'https://x.com' + url.pathname }
      };
    }
  }
  return { poster: asset(values.get('og:image'), 'image') };
}

function hasYouTubeLink(text, id) {
  for (const [candidate] of text.matchAll(/https:\/\/[^\s<>"'\])]+/g)) {
    let url;
    try { url = new URL(candidate.replace(/[.,!?;:]+$/, '')); } catch { continue; }
    if (url.username || url.password || url.port) continue;
    if (url.hostname === 'youtu.be' && url.pathname === '/' + id) return true;
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)) continue;
    if (url.pathname === '/watch' && url.searchParams.get('v') === id) return true;
    if (url.pathname === '/shorts/' + id || url.pathname === '/embed/' + id) return true;
  }
  return false;
}

export function renderCustomDiscordX(headers, post) {
  const external = externalCard(headers);
  const text = displayText(post);
  const youtubeLink = external.youtubeUrl && !hasYouTubeLink(text, external.youtubeId) ? external.youtubeUrl : '';
  const caption = [text, youtubeLink].filter(Boolean).join('\n\n');
  const quote = quoteParts(post.quote, handleOf);
  const entries = Array.from(new Map([
    ...statusMedia(post), ...statusMedia(post.quote)
  ].map(item => [item.url, item])).values());
  const engagement = counts(post);
  const timestamp = creationTime(post);
  const description = [caption, quote.plain, engagement, timestamp ? utcTime(timestamp) : ''].filter(Boolean).join('\n\n');
  let result = headers
    .replace(/<meta property="(?:og:site_name|theme-color)" content="[^"]*"\/?>/g, '')
    .replace(/<link rel="alternate" href="https:\/\/[^"\/]+\/owoembed\?[^"]*" type="application\/json\+oembed"[^>]*>/g, '')
    .replace(/<script id="discord:component-embed"[^>]*>[\s\S]*?<\/script>/g, '');
  if (description) {
    result = result.replace(/(<meta property="og:description" content=")[^"]*(" *\/?>)/,
      (_all, open, close) => open + escapedHtml(description) + close);
  }
  result += '<meta property="theme-color" content="#a855f7"/>';
  for (const { poster } of entries) {
    if (poster && !result.includes('property="og:image" content="' + escapedHtml(poster) + '"')) {
      result += '<meta property="og:image" content="' + escapedHtml(poster) + '"/>';
    }
  }
  const includePoster = external.button || external.youtubeUrl || (!entries.length && (post.media?.external || post.media?.broadcast));
  if (includePoster && external.poster && entries.length < 10 && !entries.some(item => item.url === external.poster)) {
    entries.push({ url: external.poster });
  }
  const handle = handleOf(post.author?.screen_name);
  const profile = handle ? 'https://x.com/' + handle : '';
  const postUrl = profile && typeof post.id === 'string' && /^[0-9]{1,20}$/.test(post.id)
    ? profile + '/status/' + post.id : '';
  return result + renderDiscordCard({
    name: visibleText(post.author?.name).replace(/\n/g, ' ') || (handle ? '@' + handle : 'X'),
    handle,
    profile,
    avatar: asset(post.author?.avatar_url, 'avatar'),
    caption,
    quote: quote.rendered,
    entries,
    engagement,
    watch: external.button,
    timestamp,
    postUrl,
    fallbackLabel: 'View on X'
  });
}
