import { extraPlatformTarget } from './extra-platform-routes.mjs';
import { inferPlatformPath } from './infer-platform.mjs';
import { moreTarget } from './more-paths.mjs';
import { nativeTarget } from './native-meta.mjs';
import { ngIwaraTarget } from './ng-iwara.mjs';
import { publicExtraTarget } from './public-extras.mjs';
import { shortLinkTarget } from './short-links.mjs';
import { statsGraph, statsView } from './stats-view.mjs';

const hour = 3600000;
const day = 24 * hour;
const maxCount = 1000000000;
const serviceHosts = {
  x: ['x.com', 'twitter.com'],
  bluesky: ['bsky.app'], tiktok: ['tiktok.com'],
  threads: ['threads.com', 'threads.net'], mastodon: ['mastodon.social'],
  twitch: ['twitch.tv'], instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.watch'], reddit: ['reddit.com', 'redd.it'],
  tumblr: ['tumblr.com'], pinterest: ['pinterest.com', 'pin.it'],
  pixiv: ['pixiv.net'], furaffinity: ['furaffinity.net'], deviantart: ['deviantart.com'],
  spotify: ['spotify.com'], bilibili: ['bilibili.com', 'b23.tv'],
  newgrounds: ['newgrounds.com'], iwara: ['iwara.tv']
};
const rows = Object.entries(serviceHosts);
const redirectCodes = new Set([301, 302, 303, 307, 308]);
const excluded = /^\/(?:api|atmosphere|blueskyapi|stats|healthz?|assets?|static|favicon(?:\.ico)?|robots\.txt|version|_.*)(?:\/|$)/i;
const xStatus = /^\/(?:i\/web\/|[A-Za-z0-9_]{1,15}\/)?status(?:es)?\/[0-9]{2,20}\/?$/;
const xArticle = /^\/(?:i\/)?article\/[0-9]{2,20}\/?$/;
const bare = /^\/[A-Za-z0-9_-]{1,128}\/?$/;
const servicePath = {
  bluesky: /^\/(?:bluesky\/|bsky\.app\/)?profile\/[A-Za-z0-9_.:%-]{1,253}\/post\/[a-z2-7]{13}\/?$/,
  instagram: /^\/instagram\/(?:p|reels?|tv)\/[A-Za-z0-9_-]{1,24}\/?$/,
  tiktok: /^\/tiktok\/@[A-Za-z0-9_.]{1,32}\/(?:video|photo)\/[0-9]{1,22}\/?$/,
  threads: /^\/threads\/@[A-Za-z0-9_.]{1,32}\/post\/[A-Za-z0-9_-]{1,24}\/?$/,
  twitch: /^\/twitch\/(?:[A-Za-z0-9_]{1,25}|videos\/[0-9]{1,19}|(?:[A-Za-z0-9_]{1,25}\/)?clip\/[A-Za-z0-9_-]{4,128})\/?$/
};

const isService = value => Object.hasOwn(serviceHosts, value);
const floor = (value, size) => Math.floor(value / size) * size;
const firstDay = value => floor(value, day) - 6 * day;

function providerFromUrl(value) {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return rows.find(([, hosts]) =>
      hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host)))?.[0] || null;
  } catch {
    return null;
  }
}

function routeProvider(url) {
  const { pathname: path, search } = url;
  const alias = moreTarget(path, search);
  const normalized = alias?.path || path;
  const target = ngIwaraTarget(path) || nativeTarget(path, search) ||
    (alias?.provider && alias) || nativeTarget(normalized, search) ||
    extraPlatformTarget(normalized) || publicExtraTarget(normalized, search) || shortLinkTarget(path, search);
  if (target && isService(target.provider)) return target.provider;
  const inferred = inferPlatformPath(path)?.split('/')[1];
  if (isService(inferred)) return inferred;
  if (xStatus.test(path) || xArticle.test(path)) return 'x';
  return Object.entries(servicePath).find(([, pattern]) => pattern.test(path))?.[0] || null;
}

function validBucket(counts) {
  return Array.isArray(counts) && counts.length === 3 &&
    counts.every(value => Number.isSafeInteger(value) && value >= 0 && value <= maxCount);
}

function loadState(value, now) {
  const fresh = { version: 1, startedAt: now, hours: {} };
  if (value === null) return fresh;
  if (value?.version !== 1 || !Number.isSafeInteger(value.startedAt) ||
      value.startedAt < 0 || value.startedAt > now ||
      !value.hours || typeof value.hours !== 'object' || Array.isArray(value.hours) ||
      Object.keys(value).length !== 3) throw new Error('Invalid stats state');
  const entries = Object.entries(value.hours);
  if (entries.length > 168) throw new Error('Invalid stats window');
  fresh.startedAt = value.startedAt;
  for (const [key, bucket] of entries) {
    const start = Number(key);
    if (!Number.isSafeInteger(start) || String(start) !== key || start % hour ||
        start < floor(value.startedAt, hour) || start > floor(now, hour) ||
        !bucket || typeof bucket !== 'object' || Array.isArray(bucket) ||
        !Object.entries(bucket).every(([service, counts]) => isService(service) && validBucket(counts))) {
      throw new Error('Invalid stats bucket');
    }
    if (start >= firstDay(now)) fresh.hours[key] = bucket;
  }
  return fresh;
}

function snapshot(state, now) {
  const hourStart = floor(now, hour) - 23 * hour;
  const dayStart = firstDay(now);
  const hourly = Array.from({ length: 24 }, () => [0, 0, 0]);
  const daily = Array.from({ length: 7 }, () => [0, 0, 0]);
  const lastDay = new Map(), lastWeek = new Map();
  const add = (a, b) => { for (let i = 0; i < 3; i++) a[i] += b[i]; };
  const addService = (map, service, counts) => {
    if (!map.has(service)) map.set(service, [0, 0, 0]);
    add(map.get(service), counts);
  };
  for (const [key, bucket] of Object.entries(state.hours)) {
    const timestamp = Number(key);
    const dayIndex = Math.floor((timestamp - dayStart) / day);
    const hourIndex = Math.floor((timestamp - hourStart) / hour);
    for (const [service, counts] of Object.entries(bucket)) {
      if (daily[dayIndex]) {
        add(daily[dayIndex], counts);
        addService(lastWeek, service, counts);
      }
      if (hourly[hourIndex]) {
        add(hourly[hourIndex], counts);
        addService(lastDay, service, counts);
      }
    }
  }
  const outcomes = ([previews, redirects, failures]) => ({ previews, redirects, failures });
  const byTime = (buckets, start, step) => buckets.map((counts, i) => ({ start: start + i * step, ...outcomes(counts) }));
  const total = values => values.reduce((sum, value) => sum + value, 0);
  const byService = map => [...map].sort(([a, first], [b, second]) =>
    total(second) - total(first) || a.localeCompare(b)).map(([service, counts]) => ({ service, ...outcomes(counts) }));
  return {
    startedAt: state.startedAt, observedAt: now, hourly: byTime(hourly, hourStart, hour),
    daily: byTime(daily, dayStart, day), services: byService(lastWeek), services24: byService(lastDay)
  };
}

async function previewProvider(response, matchedService) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  let head = '', size = 0;
  const decoder = new TextDecoder();
  try {
    while (size < 65536 && !/<\/head\s*>/i.test(head)) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, 65536 - size);
      size += chunk.length;
      head += decoder.decode(chunk, { stream: true });
    }
    head = head.split(/<\/head\s*>/i, 1)[0];
    if (/<meta\s[^>]*(?:property|name)=["']og:title["']/i.test(head)) {
      const url = /<meta\s[^>]*(?:property|name)=["']og:url["'][^>]*\bcontent=["']([^"']{1,2048})["']/i.exec(head)?.[1];
      const canonicalService = providerFromUrl(url);
      if (canonicalService) return canonicalService;
    }
    if (!matchedService) return null;
    const body = /<script\s+id=["']discord:component-embed["']\s+type=["']application\/json["']\s*>([^<]{1,3000})<\/script>/i.exec(head)?.[1];
    if (!body) return null;
    try {
      const { component } = JSON.parse(body);
      return component?.type === 17 && component.components?.length > 0 ? matchedService : null;
    } catch { return null; }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export function withUsageStats(worker, hostname, { read, write, now = Date.now } = {}) {
  const initialized = Promise.resolve().then(async () => loadState(read ? await read() : null, now()));
  let saving;
  let dirty = false;
  let inspections = 0;
  function persist(state) {
    if (!write) return;
    dirty = true;
    if (!saving) saving = Promise.resolve().then(async () => {
      try {
        while (dirty) {
          dirty = false;
          try { await write(structuredClone(state)); } catch { /* Stats never interrupt previews. */ }
        }
      } finally { saving = undefined; }
    });
    return saving;
  }
  void initialized.then(state => persist(state)).catch(() => undefined);

  async function record(service, outcome) {
    const state = await initialized;
    const time = now();
    const start = floor(time, hour);
    for (const key of Object.keys(state.hours)) {
      if (Number(key) < firstDay(time)) delete state.hours[key];
    }
    const bucket = state.hours[start] ??= {};
    const counts = bucket[service] ??= [0, 0, 0];
    counts[outcome] = Math.min(maxCount, counts[outcome] + 1);
    await persist(state);
  }

  function background(work, context) {
    const safe = work.catch(() => undefined);
    try { context?.waitUntil?.(safe); } catch { /* Node still runs the promise. */ }
  }

  return {
    ...worker,
    async fetch(request, env, context) {
      const url = new URL(request.url);
      if (url.hostname !== hostname) return worker.fetch(request, env, context);
      if (['/stats', '/stats/', '/stats/embed', '/stats/graph.png'].includes(url.pathname)) {
        if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
        const headers = {
          'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'User-Agent',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'"
        };
        try {
          const current = snapshot(await initialized, now());
          const png = url.pathname.endsWith('.png');
          const ua = request.headers.get('user-agent') || '';
          const format = /\bFluxerbot\//i.test(ua) ? 'fluxer' : 'discord';
          const embed = url.pathname === '/stats/embed' || /\b(?:Discordbot|Fluxerbot)\b/i.test(ua);
          return new Response(request.method === 'HEAD' ? null : png ? await statsGraph(current) :
            statsView(current, { embed, origin: 'https://' + hostname, format }), {
            headers: { ...headers, 'content-type': png ? 'image/png' : 'text/html; charset=utf-8' }
          });
        } catch {
          return new Response('Usage stats unavailable', { status: 503, headers });
        }
      }
      if (request.method !== 'GET' || excluded.test(url.pathname) || url.pathname.length > 512 || url.search.length > 2048) {
        return worker.fetch(request, env, context);
      }
      let service;
      try { service = routeProvider(url); } catch { /* Ignore unrecognized paths. */ }
      let response;
      try { response = await worker.fetch(request, env, context); } catch (error) {
        if (service) background(record(service, 2), context);
        throw error;
      }
      if (!service && !bare.test(url.pathname)) return response;
      if (redirectCodes.has(response.status)) {
        const redirected = providerFromUrl(response.headers.get('location'));
        if (redirected || service) background(record(redirected || service, 1), context);
      } else if (response.status === 200 && /^text\/html\b/i.test(response.headers.get('content-type') || '') && inspections < 32) {
        try {
          const copy = response.clone();
          inspections++;
          const inspection = previewProvider(copy, service).then(rendered =>
            rendered ? record(rendered, 0) : service ? record(service, 2) : undefined
          ).finally(() => { inspections--; });
          background(inspection, context);
        } catch { /* Never change the delivered preview. */ }
      } else if (response.status >= 400 && service) {
        background(record(service, 2), context);
      }
      return response;
    }
  };
}
