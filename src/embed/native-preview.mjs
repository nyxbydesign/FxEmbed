import { fetchNative, nativeTarget, validatedNativeImage } from './native-meta.mjs';
import { fetchNgIwara, ngIwaraTarget, validatedNgIwaraImage } from './ng-iwara.mjs';

const escape = text => String(text).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const clean = value => typeof value === 'string'
  ? value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim()
  : '';
const markdown = value => clean(value).replace(/[\\*_\x60~|[\]>]/g, '\\$&')
  .replace(/@(?=everyone\b|here\b)/gi, '@\u200b').replace(/<(?=[@#])/g, '<\u200b');

function preview(target, post, fluxer, validatedImage) {
  const title = clean(post.author?.name).replace(/\n/g, ' ').slice(0, 140) || target.label;
  const text = clean(post.text).slice(0, 6000);
  const number = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const stats = [['replies', '💬'], ['reposts', '🔁'], ['likes', '❤️'], ['views', '👁️']]
    .filter(([key]) => Number.isSafeInteger(post[key]) && post[key] >= 0)
    .map(([key, icon]) => icon + ' ' + number.format(post[key])).join(' · ');
  const seconds = Number.isSafeInteger(post.created_timestamp) &&
    post.created_timestamp > 0 && post.created_timestamp <= 253402300799 ? post.created_timestamp : null;
  const time = seconds ? new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
  const images = [...new Set((Array.isArray(post.media?.all) ? post.media.all : []).slice(0, 10)
    .map(item => validatedImage(target.provider, item?.url)).filter(Boolean))];
  const fields = [
    ['og:title', title], ['og:description', [text, stats, time].filter(Boolean).join('\n\n')],
    ['og:url', target.post], ['og:type', 'website'], ['theme-color', '#a855f7'],
    ...(fluxer ? images : images.slice(0, 1)).map(url => ['og:image', url])
  ];
  const head = fields.map(([key, value]) => '<meta property="' + key + '" content="' + escape(value) + '">').join('');
  let component = '';
  if (!fluxer) {
    const author = { type: 10, content: markdown(title) };
    const avatar = validatedImage(target.provider, post.author?.avatar_url);
    const rows = [avatar ? {
      type: 9, components: [author], accessory: { type: 11, size: 4, media: { url: avatar } }
    } : author];
    if (text) rows.push({ type: 10, content: markdown(text) });
    if (images.length) rows.push({ type: 12, items: images.map(url => ({ media: { url } })) });
    rows.push({ type: 14, divider: true }, {
      type: 1, components: [{ type: 2, style: 5, label: stats || 'View on ' + target.label, url: target.post }]
    });
    if (seconds) rows.push({ type: 10, content: '-# <t:' + seconds + ':f>' });
    const data = JSON.stringify({ component: { type: 17, accent_color: 0xa855f7, components: rows } }).replace(/</g, '\\u003c');
    if (new TextEncoder().encode(data).length <= 3000) {
      component = '<script id="discord:component-embed" type="application/json">' + data + '</script>';
    }
  }
  return new Response('<!doctype html><html><head><meta charset="utf-8">' + head + component + '</head><body></body></html>', {
    headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=120',
      'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'none'", vary: 'User-Agent'
    }
  });
}

function original(target) {
  return new Response(null, {
    status: 302, headers: { location: target.post, 'cache-control': 'no-store', vary: 'User-Agent' }
  });
}

export function withNativeRoutes(previous, hostname) {
  return {
    ...previous,
    async fetch(request, env, context) {
      const url = new URL(request.url);
      if (url.hostname !== hostname || !['GET', 'HEAD'].includes(request.method)) {
        return previous.fetch(request, env, context);
      }
      const sfwTarget = ngIwaraTarget(url.pathname, url.search);
      const target = sfwTarget || nativeTarget(url.pathname, url.search);
      if (!target) return previous.fetch(request, env, context);
      const ua = request.headers.get('user-agent') || '';
      const fluxer = /(?:^|[\s;(])Fluxerbot\/\d+(?:\.\d+)*(?=[\s;)]|$)/i.test(ua);
      if (!fluxer && !/Discordbot\b/i.test(ua)) return original(target);
      const existing = await previous.fetch(request, env, context);
      if (![302, 404, 502].includes(existing.status)) return existing;
      await existing.body?.cancel();
      const post = sfwTarget
        ? await fetchNgIwara(target, request.signal)
        : await fetchNative(target, request.signal);
      if (post?.provider !== target.provider || (target.id && post.id !== target.id) ||
          (!clean(post.text) && !clean(post.author?.name))) return original(target);
      return preview(target, post, fluxer, sfwTarget ? validatedNgIwaraImage : validatedNativeImage);
    }
  };
}
