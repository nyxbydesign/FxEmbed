import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
const worker = (await import('../dist/worker.js')).default;

const HOST = (process.env.CUSTOM_EMBED_HOST || '').trim().toLowerCase();
if (!/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/.test(HOST)) {
  throw new TypeError('Set CUSTOM_EMBED_HOST to the public hostname');
}
const ADDRESS = '127.0.0.1';
const PORT = Number(process.env.PORT ?? '8787');
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new RangeError('Invalid PORT');
const HOPS = [
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection',
  'te', 'trailer', 'transfer-encoding', 'upgrade'
];

if (typeof worker?.fetch !== 'function') throw new TypeError('Invalid stock worker export');
const env = Object.freeze({});

function stripHopHeaders(headers) {
  const named = (headers.get('connection') ?? '').split(',').map(value => value.trim());
  for (const key of HOPS.concat(named)) if (key) headers.delete(key);
}

const server = createServer({ headersTimeout: 10000, requestTimeout: 30000 }, async (incoming, reply) => {
  if (incoming.headers.host !== HOST || incoming.headersDistinct.host?.length !== 1
      || !incoming.url?.startsWith('/') || incoming.url.startsWith('//') || incoming.url.includes('\\')) {
    reply.writeHead(421).end();
    return;
  }
  const disconnect = new AbortController();
  reply.once('close', () => disconnect.abort());
  const keepAlive = new Set();
  const context = {
    waitUntil(promise) {
      const work = Promise.resolve(promise).catch(() => undefined).finally(() => keepAlive.delete(work));
      keepAlive.add(work);
    },
    passThroughOnException() {}
  };
  try {
    const headers = new Headers();
    for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
      headers.append(incoming.rawHeaders[index], incoming.rawHeaders[index + 1]);
    }
    stripHopHeaders(headers);
    const init = { method: incoming.method, headers, signal: disconnect.signal };
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const response = await worker.fetch(new Request('https://' + HOST + incoming.url, init), env, context);
    const out = new Headers(response.headers);
    stripHopHeaders(out);
    const cookies = out.getSetCookie();
    out.delete('set-cookie');
    const outgoing = Object.fromEntries(out);
    if (cookies.length > 0) outgoing['set-cookie'] = cookies;
    reply.writeHead(response.status, outgoing);
    if (response.body && incoming.method !== 'HEAD') await pipeline(Readable.fromWeb(response.body), reply);
    else reply.end();
  } catch {
    if (reply.destroyed) return;
    if (reply.headersSent) reply.destroy();
    else reply.writeHead(502, { 'cache-control': 'no-store' }).end();
  }
});
server.on('upgrade', (_req, socket) => socket.destroy());
server.on('connect', (_req, socket) => socket.destroy());
server.listen(PORT, ADDRESS);
process.once('SIGTERM', () => server.close());
