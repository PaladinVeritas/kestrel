#!/usr/bin/env node
// Kestrel local relay. Lets the Kestrel page fetch public APIs from your own
// IP (no CORS limits, no shared server rate limits), optionally through a
// SOCKS5 proxy such as Tor, and run raw port-43 WHOIS lookups.
//
//   node kestrel-relay.mjs --origin https://your-kestrel-site [--socks socks5h://127.0.0.1:9050]
//
// Node 20+, no dependencies. Listens on 127.0.0.1 only and answers only the
// one site origin you pass in.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import zlib from 'node:zlib';

const VERSION = 2; // 2: /fetch answers with the raw upstream body
const PORT = 47823; // fixed: the site's Content-Security-Policy allows only this port
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_WHOIS_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 20_000;
const WHOIS_TIMEOUT_MS = 5_000;
const MAX_REDIRECTS = 3;
const MAX_CONCURRENT = 8;
const MAX_QUEUED = 64;
const FORWARD_HEADERS = new Set([
  'accept',
  'accept-language',
  'content-type',
  'user-agent',
  'authorization',
  'x-subscription-token',
  'x-api-key',
]);
const HOSTNAME_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/i;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const m = /^--(origin|socks)(?:=(.*))?$/.exec(argv[i]);
    if (!m) continue;
    out[m[1]] = m[2] ?? argv[(i += 1)];
  }
  return out;
}

function die(msg) {
  console.error(`kestrel-relay: ${msg}`);
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));
if (!args.origin) die('missing --origin (the Kestrel site address, e.g. https://example.com)');
let ORIGIN;
try {
  ORIGIN = new URL(args.origin).origin;
} catch {
  die(`--origin is not a valid URL: ${args.origin}`);
}
let SOCKS = null;
if (args.socks) {
  try {
    const u = new URL(args.socks);
    if (u.protocol !== 'socks5h:' && u.protocol !== 'socks5:') throw new Error();
    SOCKS = { host: u.hostname, port: Number(u.port) || 1080 };
  } catch {
    die(`--socks must look like socks5h://127.0.0.1:9050, got: ${args.socks}`);
  }
}

// ---------- address checks: never let the page reach your LAN ----------

function ipv4Private(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return ipv4Private(ip);
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return ipv4Private(mapped[1]);
  return (
    v6 === '::' || v6 === '::1' ||
    /^f[cd]/.test(v6) || // unique local
    /^fe[89ab]/.test(v6) || // link-local
    v6.startsWith('ff') // multicast
  );
}

function blocked(msg) {
  return Object.assign(new Error(msg), { code: 'EBLOCKED' });
}

// Resolves once and checks every address before connecting, so a hostname
// can't be switched to a private address between check and connect.
function safeLookup(hostname, options, cb) {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
      return cb(blocked(`${hostname} resolves to a private address`));
    }
    if (options.all) cb(null, addrs);
    else cb(null, addrs[0].address, addrs[0].family);
  });
}

function checkTarget(rawUrl, viaSocks) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw blocked('Invalid URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw blocked('Only http(s) URLs');
  if (u.username || u.password) throw blocked('URLs with credentials are not allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost')) throw blocked('Local addresses are not allowed');
  if (net.isIP(host) && isPrivateIp(host)) throw blocked('Private addresses are not allowed');
  if (host.endsWith('.onion') && !viaSocks) throw blocked('.onion addresses need viaSocks');
  return u;
}

// ---------- SOCKS5 (CONNECT with remote DNS, so names never leak locally) ----------

function socksConnect(host, port) {
  return new Promise((resolve, reject) => {
    if (Buffer.byteLength(host) > 255) return reject(new Error('Hostname too long for SOCKS'));
    const sock = net.connect(SOCKS.port, SOCKS.host);
    let buf = Buffer.alloc(0);
    let stage = 0;
    const fail = (e) => {
      sock.destroy();
      reject(e);
    };
    sock.setTimeout(15_000, () => fail(new Error('SOCKS proxy timed out')));
    sock.once('error', fail);
    sock.once('connect', () => sock.write(Buffer.from([5, 1, 0])));
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0) {
        if (buf.length < 2) return;
        if (buf[0] !== 5 || buf[1] !== 0) return fail(new Error('SOCKS proxy refused (auth not supported)'));
        buf = buf.subarray(2);
        stage = 1;
        const h = Buffer.from(host);
        sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, Buffer.from([port >> 8, port & 255])]));
      }
      if (stage === 1) {
        if (buf.length < 5) return;
        if (buf[1] !== 0) return fail(new Error(`SOCKS connect failed (code ${buf[1]})`));
        const len = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : 7 + buf[4];
        if (buf.length < len) return;
        sock.removeListener('data', onData);
        sock.removeListener('error', fail);
        sock.setTimeout(0);
        const rest = buf.subarray(len);
        if (rest.length) sock.unshift(rest);
        resolve(sock);
      }
    };
    sock.on('data', onData);
  });
}

// ---------- HTTP fetch ----------

function decode(res) {
  const enc = String(res.headers['content-encoding'] || '').toLowerCase();
  if (enc === 'gzip' || enc === 'x-gzip') return res.pipe(zlib.createGunzip());
  if (enc === 'deflate') return res.pipe(zlib.createInflate());
  if (enc === 'br') return res.pipe(zlib.createBrotliDecompress());
  return res;
}

// Direct requests reuse connections across a sweep (many calls hit the same
// hosts), saving a TCP+TLS handshake each. safeLookup still runs on every new
// connection; a reused one was checked when it opened.
const KEEP_ALIVE = { keepAlive: true, maxSockets: MAX_CONCURRENT, lookup: safeLookup };
const httpAgent = new http.Agent(KEEP_ALIVE);
const httpsAgent = new https.Agent(KEEP_ALIVE);

function requestOnce(u, { method, headers, body, viaSocks, signal }) {
  return new Promise((resolve, reject) => {
    const isHttps = u.protocol === 'https:';
    const port = Number(u.port) || (isHttps ? 443 : 80);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const opts = {
      method,
      headers: { ...headers, 'accept-encoding': 'gzip, deflate, br' },
      signal,
    };
    if (viaSocks) {
      // One circuit stream per request; nothing is pooled through the proxy.
      opts.headers.connection = 'close';
      // No `agent` here: Node uses createConnection only when no agent is set
      // (agent: false still builds a default Agent and would connect directly).
      opts.createConnection = (_o, cb) => {
        socksConnect(host, port).then(
          (sock) => cb(null, isHttps ? tls.connect({ socket: sock, servername: net.isIP(host) ? undefined : host }) : sock),
          (err) => cb(err),
        );
      };
    } else {
      opts.agent = isHttps ? httpsAgent : httpAgent;
      opts.lookup = safeLookup;
    }
    const req = (isHttps ? https : http).request(u, opts, (res) => {
      const chunks = [];
      let size = 0;
      const stream = decode(res);
      stream.on('data', (c) => {
        size += c.length;
        if (size > MAX_RESPONSE_BYTES) {
          req.destroy(new Error('Response larger than 2 MB'));
          return;
        }
        chunks.push(c);
      });
      stream.on('end', () =>
        resolve({
          status: res.statusCode || 502,
          location: res.headers.location,
          contentType: res.headers['content-type'] || '',
          body: Buffer.concat(chunks),
        }),
      );
      stream.on('error', reject);
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function relayFetch(input, clientSignal) {
  const method = input.method === 'POST' ? 'POST' : 'GET';
  const viaSocks = Boolean(input.viaSocks);
  if (viaSocks && !SOCKS) throw blocked('Relay has no SOCKS proxy (start it with --socks socks5h://127.0.0.1:9050)');
  const headers = {};
  for (const [k, v] of Object.entries(input.headers || {})) {
    const key = k.toLowerCase();
    if (FORWARD_HEADERS.has(key) && typeof v === 'string' && v.length <= 2048 && !/[\r\n]/.test(v)) {
      headers[key] = v;
    }
  }
  const body = method === 'POST' && typeof input.body === 'string' ? input.body : undefined;

  // Stop the upstream request when the page gives up, so it doesn't hold a slot.
  const signal = AbortSignal.any([AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), clientSignal]);
  let u = checkTarget(input.url, viaSocks);
  for (let hop = 0; ; hop += 1) {
    const res = await requestOnce(u, { method, headers, body, viaSocks, signal });
    const isRedirect = [301, 302, 303, 307, 308].includes(res.status) && res.location;
    if (!isRedirect || method !== 'GET' || hop >= MAX_REDIRECTS) {
      return res;
    }
    u = checkTarget(new URL(res.location, u).href, viaSocks);
  }
}

// ---------- WHOIS (port 43) ----------

function whoisQuery(server, query, signal) {
  return new Promise((resolve, reject) => {
    // signal: the page gave up, so stop holding a relay slot for the rest of the chain.
    const sock = net.connect({ host: server, port: 43, lookup: safeLookup, signal });
    const chunks = [];
    let size = 0;
    sock.setTimeout(WHOIS_TIMEOUT_MS, () => sock.destroy(new Error(`${server} timed out`)));
    sock.on('connect', () => sock.write(`${query}\r\n`));
    sock.on('data', (c) => {
      size += c.length;
      if (size > MAX_WHOIS_BYTES) return sock.destroy();
      chunks.push(c);
    });
    sock.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
    sock.on('error', reject);
  });
}

function referral(text, pattern) {
  const m = pattern.exec(text);
  if (!m) return null;
  const host = m[1].trim().replace(/^[a-z]+:\/\//i, '').replace(/[/:].*$/, '').toLowerCase();
  // Hostnames only: an IP literal would skip safeLookup's private-address check.
  return HOSTNAME_RE.test(host) && !net.isIP(host) ? host : null;
}

async function whois(domainRaw, signal) {
  const domain = String(domainRaw || '').trim().toLowerCase().replace(/\.$/, '');
  if (!HOSTNAME_RE.test(domain)) throw blocked('Not a domain name');
  const tld = domain.split('.').pop();
  const servers = ['whois.iana.org'];
  const iana = await whoisQuery('whois.iana.org', tld, signal);
  const registry = referral(iana, /^(?:refer|whois):\s*(\S+)/im);
  if (!registry) return { servers, text: iana };
  servers.push(registry);
  const regText = await whoisQuery(registry, domain, signal);
  const registrar = referral(regText, /Registrar WHOIS Server:\s*(\S+)/i);
  if (!registrar || registrar === registry || signal.aborted) return { servers, text: regText };
  try {
    const rText = await whoisQuery(registrar, domain, signal);
    servers.push(registrar);
    return { servers, text: rText.trim() ? `${regText}\n\n${rText}` : regText };
  } catch {
    return { servers, text: regText };
  }
}

// ---------- server ----------

let active = 0;
const queue = [];
function acquire() {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return Promise.resolve();
  }
  if (queue.length >= MAX_QUEUED) return Promise.reject(Object.assign(new Error('Relay busy'), { status: 429 }));
  return new Promise((resolve) => queue.push(resolve));
}
function release() {
  const next = queue.shift();
  if (next) next();
  else active -= 1;
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_REQUEST_BYTES) {
        reject(Object.assign(new Error('Request too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  // Host check defeats DNS rebinding; Origin check keeps every other website out.
  const hostOk = req.headers.host === `127.0.0.1:${PORT}` || req.headers.host === `localhost:${PORT}`;
  if (!hostOk) return send(res, 403, { error: 'Bad Host header' });
  if (req.headers.origin !== ORIGIN) return send(res, 403, { error: 'Origin not allowed' });
  res.setHeader('Access-Control-Allow-Origin', ORIGIN);
  res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
      'Access-Control-Max-Age': '600',
    });
    return res.end();
  }

  const path = new URL(req.url || '/', 'http://relay').pathname;
  try {
    if (req.method === 'GET' && path === '/health') {
      return send(res, 200, { ok: true, version: VERSION, socks: Boolean(SOCKS) });
    }
    if (req.method !== 'POST' || (path !== '/fetch' && path !== '/whois')) {
      return send(res, 404, { error: 'Not found' });
    }
    const input = await readJson(req);
    const clientGone = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) clientGone.abort();
    });
    await acquire();
    try {
      if (clientGone.signal.aborted) return;
      if (path === '/whois') return send(res, 200, await whois(input.domain, clientGone.signal));
      // The body goes back as-is (no JSON wrapping, so the page parses it once).
      // X-Relay-Status tells the page this is an upstream answer, not a relay error.
      const out = await relayFetch(input, clientGone.signal);
      res.writeHead(200, {
        'Content-Type': out.contentType || 'application/octet-stream',
        'X-Relay-Status': String(out.status),
        'Access-Control-Expose-Headers': 'X-Relay-Status',
        'Cache-Control': 'no-store',
      });
      return res.end(out.body);
    } finally {
      release();
    }
  } catch (err) {
    const status = err.status || (err.code === 'EBLOCKED' ? 400 : 502);
    const message =
      err.name === 'AbortError' || err.name === 'TimeoutError' ? 'Upstream timed out' : err.message || 'Relay error';
    if (!res.headersSent) send(res, status, { error: message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Kestrel relay v${VERSION} on http://127.0.0.1:${PORT}`);
  console.log(`Answering only: ${ORIGIN}`);
  console.log(SOCKS ? `SOCKS5 proxy for sources that ask for it: ${SOCKS.host}:${SOCKS.port}` : 'No SOCKS proxy (custom sources set to Tor will be skipped)');
  console.log('Sources now see your own IP address. Press Ctrl+C to stop.');
});
server.on('error', (err) => die(err.code === 'EADDRINUSE' ? `port ${PORT} is already in use (is the relay already running?)` : err.message));
