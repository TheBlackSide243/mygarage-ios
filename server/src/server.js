// MyGarage server: keeps the garage of the iPhone app (vehicles, services, jobs, deadlines,
// expenses) in sync between devices and serves the web site to open it from a computer.
// Only Node's own modules: it runs on the plain node image, no install step.

import http from 'node:http';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { promises as fs, createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, KINDS, isID, isFileName, isoNow } from './store.js';
import { Auth, TOKEN_DAYS } from './auth.js';
import { Ollama } from './ollama.js';
import { SCHEMA, cleanSheet, lookUp, prompt as specsPrompt } from './specs.js';
import { photoQuery, searchPhotos, takePhoto } from './photos.js';
import { BusyError, warmUp } from './password.js';
import { lockout, budget } from './limit.js';
import { ALGORITHMS, PasskeyError, challenges, originOK, verifyAssertion, verifyRegistration } from './webauthn.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const VERSION = '0.1.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function tooMany(ms) {
  return new HttpError(429, 'Troppi tentativi sbagliati: aspetta qualche minuto e riprova.', { 'retry-after': String(Math.ceil(ms / 1000)) });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'Troppo grande.'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJSON(req, limit = 20 * 1024 * 1024) {
  const body = await readBody(req, limit);
  if (!body.length) return {};
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON non valido.');
  }
}

function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'content-type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(json ? JSON.stringify(body) : body);
}

/**
 * An answer that may take minutes, while the model writes. A proxy in front of the server gives up
 * on a request that stays silent (Cloudflare after 100 seconds, with a 524), and so does the iPhone.
 * A quick answer goes out as usual, with its own status. A slow one starts with 200 and a space
 * every few seconds (spaces before JSON mean nothing to whoever reads it) and ends with the
 * answer; if the work fails by then, the status is gone, so it ends with {"error": …, "late": true}
 * and the site and the app look for that.
 */
async function patiently(res, work, { after = 10_000, every = 10_000 } = {}) {
  let timer;
  const quick = await Promise.race([
    work.then((value) => ({ value }), (error) => ({ error })),
    new Promise((resolve) => { timer = setTimeout(() => resolve(null), after); }),
  ]);
  clearTimeout(timer);
  if (quick) {
    if (quick.error) throw quick.error;
    return send(res, 200, quick.value);
  }
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    // no-transform: a proxy that compresses would hold the spaces back; the other is for nginx.
    'cache-control': 'no-store, no-transform',
    'x-accel-buffering': 'no',
  });
  const beat = () => { if (!res.writableEnded && !res.destroyed) res.write(' '); };
  beat();
  const beating = setInterval(beat, every);
  try {
    const value = await work;
    res.end(JSON.stringify(value));
  } catch (error) {
    const status = error.status ?? 500;
    if (status === 500) console.error(error);
    res.end(JSON.stringify({ error: status === 500 ? 'Errore del server.' : error.message, late: true }));
  } finally {
    clearInterval(beating);
  }
}

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** A code for creating the first account from outside the house: 12 letters and digits, no look-alikes. */
export function makeSetupCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join('');
}

/** Whether the code typed is the setup code (spaces, dashes and case do not matter). */
export function sameSetupCode(typed, code) {
  const a = Buffer.from(String(typed ?? '').toUpperCase().replace(/[\s-]/g, ''));
  const b = Buffer.from(String(code ?? ''));
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

/** Loopback, private (10/8, 172.16/12, 192.168/16), link-local and IPv6 ULA addresses. */
export function isPrivate(ip) {
  const a = String(ip || '').replace(/^::ffff:/, '');
  return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) || a === '::1' || /^f[cd]/i.test(a) || /^fe80:/i.test(a);
}

/**
 * The address of whoever is asking. Behind a proxy in the house (Nginx Proxy Manager, the
 * Cloudflare tunnel) the real one is in the headers; they are trusted only from a home address.
 */
export function clientAddress(req) {
  const peer = req.socket.remoteAddress ?? '?';
  if (!isPrivate(peer)) return peer;
  const forwarded = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.headers['x-real-ip'];
  return forwarded || peer;
}

/** Whether the page was asked for over https: directly, or through a proxy in the house. */
export function isHttps(req) {
  if (req.socket.encrypted) return true;
  if (!isPrivate(req.socket.remoteAddress)) return false;
  if (String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https') return true;
  // The Cloudflare tunnel says it this way.
  return /"scheme"\s*:\s*"https"/.test(String(req.headers['cf-visitor'] || ''));
}

/** The host the browser asked for (behind a proxy in the house: the one it passes on). */
export function requestHost(req) {
  const forwarded = isPrivate(req.socket.remoteAddress) ? String(req.headers['x-forwarded-host'] || '').split(',')[0].trim() : '';
  return (forwarded || String(req.headers.host || '')).toLowerCase();
}

/**
 * Whether a request that changes something comes from a page of this server. Browsers say where a
 * request comes from (Sec-Fetch-Site, Origin) and no page can fake it; the iPhone app sends neither.
 * Also stops another site from signing a visitor in to an account it chose (login CSRF).
 */
export function fromThisSite(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === requestHost(req);
  } catch {
    return false;
  }
}

// Over https the cookie is __Host-: the browser then keeps it to this exact host, https only.
const COOKIE_HTTPS = '__Host-mg_session';
const COOKIE_HTTP = 'mg_session';

function sessionCookie(req, token, maxAge = TOKEN_DAYS * 86_400) {
  return isHttps(req)
    ? `${COOKIE_HTTPS}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`
    : `${COOKIE_HTTP}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

export async function createServer({ dataDir, webDir = path.join(here, '..', 'web'), ollamaURL = '', searxURL = '', fetcher, webFetcher, setupCode = makeSetupCode(), patience } = {}) {
  await fs.mkdir(dataDir, { recursive: true });
  const store = await new Store(dataDir).open();
  const auth = await new Auth(dataDir).open();
  const settingsFile = path.join(dataDir, 'settings.json');
  // ollamaURL, searxURL: the addresses chosen on the site; empty means the ones of the environment.
  let settings = { aiModel: '', ollamaURL: '', searxURL: '' };
  try {
    settings = { ...settings, ...JSON.parse(await fs.readFile(settingsFile, 'utf8')) };
  } catch {
    // First start: defaults.
  }
  const defaultOllama = Ollama.normalize(ollamaURL) || '';
  const defaultSearx = Ollama.normalize(searxURL) || '';
  const ollama = new Ollama(settings.ollamaURL || defaultOllama, fetcher);
  const searx = () => settings.searxURL || defaultSearx;
  /** Who reads the internet for the technical sheets (Wikipedia, SearXNG): the tests give a fake one. */
  const web = webFetcher ?? fetch;

  /** The settings as the site sees them: with the addresses in use when none is chosen. */
  const shownSettings = () => ({ ...settings, ollamaDefault: defaultOllama, ollamaInUse: ollama.url, searxDefault: defaultSearx, searxInUse: searx() });

  /** The model for a question: the one this iPhone chose, or the server's. */
  const modelFor = (asked) => (typeof asked === 'string' && asked.trim() ? asked.trim().slice(0, 200) : settings.aiModel);

  async function saveSettings() {
    await fs.writeFile(settingsFile, JSON.stringify(settings, null, 1));
  }

  /** The device or browser behind the request: a Bearer token (app) or the session cookie (web). */
  function caller(req) {
    const header = req.headers.authorization ?? '';
    if (header.startsWith('Bearer ')) return { device: auth.find(header.slice(7)), web: false };
    const jar = cookies(req);
    const token = jar[COOKIE_HTTPS] ?? jar[COOKIE_HTTP];
    return { device: auth.find(token), web: true, token };
  }

  // Wrong passwords and codes: per address, 5 free, then a pause of 1 minute that doubles up to an
  // hour. From the internet, all addresses together also count for the account (20 free, up to
  // 15 minutes), so many machines cannot guess side by side; from home that one never blocks.
  const tries = lockout({ free: 5, baseMs: 60_000, maxMs: 3_600_000 });
  const accountTries = lockout({ free: 20, baseMs: 60_000, maxMs: 15 * 60_000 });
  // And at most 30 sign-in requests a minute per address, right or wrong.
  const requests = budget({ max: 30, windowMs: 60_000 });
  const ceremonies = challenges();

  /** Before any sign-in: the address within its budget and not paused. */
  function gate(req) {
    const from = clientAddress(req);
    if (!requests.take(from)) throw tooMany(60_000);
    const wait = tries.wait(from);
    if (wait) throw tooMany(wait);
    const outside = !isPrivate(from);
    if (outside && accountTries.wait('account')) throw tooMany(accountTries.wait('account'));
    return {
      from,
      /** Counts a try; the function it returns says how it went (true: right). */
      attempt() {
        const back = [tries.attempt(from), outside ? accountTries.attempt('account') : () => {}];
        return (right) => {
          if (right === true) {
            tries.reset(from);
            if (outside) accountTries.reset('account');
          } else if (right === null) back.forEach((f) => f());
        };
      },
    };
  }

  /** The password, checked under the lockout; throws 401 when wrong. */
  async function checkPassword(req, user, password) {
    const done = gate(req).attempt();
    let right;
    try {
      right = await auth.check(user, password);
    } catch (error) {
      done(null);
      if (error instanceof BusyError) throw new HttpError(503, 'Il server è occupato: riprova tra poco.');
      throw error;
    }
    done(right);
    return right;
  }

  async function login(req, res, user, password, name) {
    if (!(await checkPassword(req, user, password))) throw new HttpError(401, 'Nome utente o password sbagliati.');
    const token = await auth.issue(name, 'password');
    send(res, 200, { token }, { 'set-cookie': sessionCookie(req, token) });
  }

  /**
   * The site name of a passkey for this request: the host without its port. Passkeys need a name,
   * not an address like 192.168.1.10 (only this computer is allowed by number). That the page is
   * https is checked by the browser and again on the answer (originOK), whatever the proxy says.
   */
  function passkeySite(req) {
    const host = requestHost(req);
    let site = null;
    try {
      site = new URL(`https://${host}`).hostname;
    } catch {
      // Not a host at all.
    }
    const loopback = site === 'localhost' || site === '127.0.0.1' || site === '[::1]';
    const number = /^\d+\.\d+\.\d+\.\d+$/.test(site ?? '') || site?.startsWith('[');
    if (!site || (number && !loopback)) throw new HttpError(400, 'Le passkey funzionano solo aprendo il sito del server con il suo dominio in https.');
    return { host, site };
  }

  // The files of the site are always checked with the server (no-cache) and answered with 304
  // when they have not changed: after an update the page never runs with an old script or style.
  async function staticFile(req, res, name) {
    const file = path.join(webDir, name);
    if (!file.startsWith(webDir)) throw new HttpError(404, 'Non trovato.');
    try {
      const stat = await fs.stat(file);
      const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { etag, 'cache-control': 'no-cache' });
        return res.end();
      }
      const body = await fs.readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
        etag,
        'content-security-policy': "default-src 'self'; img-src 'self' blob: data: https:; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      });
      res.end(body);
    } catch {
      throw new HttpError(404, 'Non trovato.');
    }
  }

  const FILE_TYPES = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };

  async function file(req, res, name) {
    const where = store.filePath(name);
    if (!where) throw new HttpError(404, 'File non trovato.');
    let stat;
    try {
      stat = await fs.stat(where);
    } catch {
      throw new HttpError(404, 'File non trovato.');
    }
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { etag });
      return res.end();
    }
    const ext = name.split('.').pop().toLowerCase();
    res.writeHead(200, {
      'content-type': FILE_TYPES[ext],
      'content-length': stat.size,
      'content-disposition': 'inline',
      'cache-control': 'private, max-age=0, must-revalidate',
      etag,
    });
    createReadStream(where).pipe(res);
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://local');
    const parts = url.pathname.split('/').filter(Boolean);
    const method = req.method;

    // The web site.
    if (parts[0] !== 'api') {
      if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'Metodo non ammesso.');
      const name = parts.length === 0 ? 'index.html' : parts.join('/');
      if (!/^[\w.-]+$/.test(name)) return staticFile(req, res, 'index.html');
      return staticFile(req, res, name);
    }

    const route = parts.slice(1);
    // Nothing that changes things from a page of another site, signed in or not.
    if (method !== 'GET' && method !== 'HEAD' && !fromThisSite(req)) throw new HttpError(403, 'Richiesta non ammessa.');

    // Open to anyone: whether the server is set up, the first account (from the house only), the
    // sign-ins (password, passkey, code from another device).
    if (route[0] === 'status' && method === 'GET') {
      const who = caller(req);
      return send(res, 200, {
        app: 'mygarage',
        version: VERSION,
        configured: auth.configured,
        signedIn: Boolean(who.device),
        // No account yet and the page is not in the house: the site asks for the setup code.
        needsSetupCode: !auth.configured && !isPrivate(clientAddress(req)),
        passkeys: auth.data.passkeys.length > 0,
        ai: { available: ollama.configured, model: settings.aiModel || null, search: Boolean(searx()) },
      });
    }
    if (route[0] === 'setup' && method === 'POST') {
      if (auth.configured) throw new HttpError(409, 'Il server ha già un account.');
      gate(req);
      const body = await readJSON(req, 10_000);
      // Until there is an account, anyone could choose it: from the internet only with the setup code,
      // which the server writes in its log.
      if (!isPrivate(clientAddress(req)) && !sameSetupCode(body.setupCode, setupCode)) {
        throw new HttpError(403, "Il primo accesso si crea dalla rete di casa, oppure con il codice di installazione scritto nel log del server.");
      }
      try {
        await auth.setAccount(body.user, body.password);
      } catch (error) {
        throw new HttpError(error instanceof BusyError ? 503 : 400, error instanceof BusyError ? 'Il server è occupato: riprova tra poco.' : error.message);
      }
      const token = await auth.issue(body.device || 'Browser', 'password');
      return send(res, 200, { token }, { 'set-cookie': sessionCookie(req, token) });
    }
    if (route[0] === 'login' && method === 'POST') {
      const body = await readJSON(req, 10_000);
      return login(req, res, body.user, body.password, body.device || 'Browser');
    }
    // Sign-in with a passkey: first a challenge, then the signed answer.
    if (route[0] === 'passkey' && route[1] === 'options' && method === 'POST') {
      gate(req);
      const { site } = passkeySite(req);
      return send(res, 200, {
        challenge: ceremonies.make('get'),
        rpId: site,
        timeout: 300_000,
        userVerification: 'required',
        allowCredentials: [],
      });
    }
    if (route[0] === 'passkey' && route[1] === 'login' && method === 'POST') {
      gate(req);
      const body = await readJSON(req, 20_000);
      const { host } = passkeySite(req);
      const response = body.response ?? {};
      const ceremony = ceremonies.take(response.clientDataJSON, 'get');
      if (!ceremony) throw new HttpError(400, 'Richiesta della passkey scaduta: riprova.');
      const passkey = auth.passkey(body.id);
      const handle = typeof response.userHandle === 'string' ? response.userHandle : null;
      if (!passkey || (handle && handle !== auth.userHandle)) throw new HttpError(401, 'Questa passkey non è più del server: accedi con la password.');
      let count;
      try {
        count = verifyAssertion(response, passkey, { challenge: ceremony.challenge, host });
      } catch (error) {
        if (error instanceof PasskeyError) throw new HttpError(401, error.message);
        throw error;
      }
      await auth.usedPasskey(passkey, count);
      const token = await auth.issue(body.device || 'Browser', 'passkey');
      return send(res, 200, { token }, { 'set-cookie': sessionCookie(req, token) });
    }
    // A new device with the code shown by one already signed in (the site: Collega un dispositivo).
    if (route[0] === 'link' && route[1] === 'redeem' && method === 'POST') {
      const done = gate(req).attempt();
      const body = await readJSON(req, 10_000);
      const right = await auth.useLink(body.code);
      done(right);
      if (!right) throw new HttpError(401, 'Codice sbagliato o scaduto: creane uno nuovo dal sito.');
      const token = await auth.issue(body.device || 'Dispositivo', 'codice');
      return send(res, 200, { token });
    }

    // Everything else needs a device token or the session cookie.
    const who = caller(req);
    if (!who.device) throw new HttpError(401, 'Accedi prima.');
    // A page on another site cannot set this header: no cross-site requests with the cookie.
    if (who.web && method !== 'GET' && req.headers['x-mygarage'] !== 'web') throw new HttpError(403, 'Richiesta non ammessa.');

    if (route[0] === 'logout' && method === 'POST') {
      await auth.revoke(who.device.id);
      return send(res, 200, { ok: true }, { 'set-cookie': sessionCookie(req, '', 0) });
    }

    if (route[0] === 'garage' && method === 'GET') {
      const all = Object.fromEntries(KINDS.map((k) => [k, store.list(k)]));
      return send(res, 200, { ...all, files: await store.fileNames() });
    }

    if (route[0] === 'sync' && route[1] === 'compare' && method === 'POST') {
      const manifest = await readJSON(req);
      const answer = store.compare(manifest);
      await store.save();
      answer.files = await store.fileNames();
      answer.serverTime = isoNow();
      return send(res, 200, answer);
    }
    if (route[0] === 'sync' && route[1] === 'push' && method === 'POST') {
      const changed = store.push(await readJSON(req));
      await store.save();
      return send(res, 200, { changed });
    }

    // One record at a time, for the web site.
    if (KINDS.includes(route[0]) && route[1]) {
      const kind = route[0];
      const id = route[1];
      if (!isID(id)) throw new HttpError(400, 'Id non valido.');
      if (method === 'PUT') {
        const record = await readJSON(req, 1_000_000);
        record.id = id;
        const before = store.get(kind, id);
        // Always after the copy it replaces, even when this clock is behind the iPhone's.
        record.updated = isoNow(Math.max(Date.now(), before ? Date.parse(before.updated) + 1 || 0 : 0));
        if (!record.created) record.created = before?.created ?? record.updated;
        if (kind !== 'vehicles' && !isID(record.vehicle)) throw new HttpError(400, 'Manca il veicolo.');
        if (kind !== 'vehicles' && !store.get('vehicles', record.vehicle)) throw new HttpError(409, 'Il veicolo non c\'è più.');
        if (!store.put(kind, record)) throw new HttpError(409, 'Cambiato nel frattempo da un altro dispositivo.');
        await store.save();
        return send(res, 200, store.get(kind, id));
      }
      if (method === 'DELETE') {
        const before = store.get(kind, id);
        store.remove(kind, id, isoNow(Math.max(Date.now(), before ? Date.parse(before.updated) + 1 || 0 : 0)));
        await store.save();
        return send(res, 200, { ok: true });
      }
    }

    if (route[0] === 'files' && route[1]) {
      const name = route[1];
      if (!isFileName(name)) throw new HttpError(400, 'Nome del file non valido.');
      if (method === 'GET') return file(req, res, name);
      if (method === 'PUT') {
        const bytes = await readBody(req, 40 * 1024 * 1024);
        const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
        const pdf = bytes.subarray(0, 5).toString('latin1') === '%PDF-';
        const ext = name.split('.').pop().toLowerCase();
        if ((ext === 'png' && !png) || (ext === 'jpg' && !jpeg) || (ext === 'pdf' && !pdf)) throw new HttpError(400, 'Il file non è del tipo dichiarato.');
        await store.writeFile(name, bytes);
        return send(res, 200, { ok: true });
      }
    }

    // A photo of the model from Wikipedia, for a vehicle without one: the pictures to choose from,
    // then the one chosen, kept with the files of the garage.
    if (route[0] === 'photos' && method === 'POST') {
      if (route[1] === 'search') {
        const body = await readJSON(req, 20_000);
        if (!photoQuery(body.vehicle)) throw new HttpError(400, 'Scrivi prima marca e modello del veicolo.');
        try {
          return send(res, 200, { photos: await searchPhotos(body.vehicle, { fetcher: web }) });
        } catch (error) {
          throw new HttpError(502, error.message);
        }
      }
      if (route[1] === 'take') {
        const body = await readJSON(req, 5_000);
        let photo;
        try {
          photo = await takePhoto(body, { fetcher: web });
        } catch (error) {
          throw new HttpError(502, `Non riesco a prendere la foto: ${error.message}`);
        }
        const id = randomUUID().toUpperCase();
        await store.writeFile(`${id}.${photo.type}`, photo.bytes);
        return send(res, 200, { id, type: photo.type, credit: photo.credit, source: photo.source });
      }
    }

    if (route[0] === 'ai') {
      // The models of an address being tried on the site, before it is saved.
      if (route[1] === 'models' && method === 'GET' && url.searchParams.has('url')) {
        const tried = Ollama.normalize(url.searchParams.get('url'));
        if (!tried) throw new HttpError(400, 'Indirizzo non valido: scrivi per esempio http://192.168.1.10:11434');
        try {
          return send(res, 200, { models: await new Ollama(tried, fetcher).models(), url: tried });
        } catch (error) {
          throw new HttpError(502, `Ollama non risponde a ${tried}: ${error.message}`);
        }
      }
      if (!ollama.configured) throw new HttpError(503, "Il server non ha Ollama: scrivi il suo indirizzo nelle impostazioni del sito.");
      if (route[1] === 'models' && method === 'GET') {
        try {
          return send(res, 200, { models: await ollama.models(), model: settings.aiModel || null });
        } catch (error) {
          throw new HttpError(502, `Ollama non risponde: ${error.message}`);
        }
      }
      // The technical sheet of a vehicle: the server looks it up on the internet, the model writes it.
      if (route[1] === 'specs' && method === 'POST') {
        const body = await readJSON(req, 20_000);
        const model = modelFor(body.model);
        if (!model) throw new HttpError(503, 'Nessun modello scelto: sceglilo nelle impostazioni del sito.');
        const vehicle = body.vehicle ?? {};
        if (!String(vehicle.make ?? '').trim() && !String(vehicle.model ?? '').trim()) throw new HttpError(400, 'Scrivi prima marca e modello del veicolo.');
        // Minutes, with a big model: the answer is kept alive while it writes.
        return patiently(res, (async () => {
          const sources = await lookUp(vehicle, { fetcher: web, searx: searx() });
          let text;
          try {
            text = await ollama.chat(model, {
              system: 'Sei un meccanico esperto e conosci bene le schede tecniche di auto e moto. Rispondi in italiano, solo con il JSON chiesto.',
              prompt: specsPrompt(vehicle, sources),
              format: SCHEMA,
              context: 12_288,
              timeout: 280_000,
            });
          } catch (error) {
            throw new HttpError(502, `L'IA non ha risposto: ${error.message}`);
          }
          return cleanSheet(text, sources, model, isoNow().slice(0, 10));
        })(), patience);
      }
      // Whatever else the app asks (reading an invoice): the app writes the question, the server
      // only passes it to its model, with a photo when there is one.
      if (route[1] === 'chat' && method === 'POST') {
        const body = await readJSON(req, 30 * 1024 * 1024);
        const model = modelFor(body.model);
        if (!model) throw new HttpError(503, 'Nessun modello scelto: sceglilo nelle impostazioni del sito.');
        const question = typeof body.prompt === 'string' ? body.prompt.slice(0, 60_000) : '';
        if (!question) throw new HttpError(400, 'Manca la domanda.');
        const system = typeof body.system === 'string' ? body.system.slice(0, 20_000) : '';
        let image = null;
        if (typeof body.image === 'string' && body.image) {
          image = Buffer.from(body.image, 'base64');
          if (image.length < 100) throw new HttpError(400, 'Foto non valida.');
        }
        return patiently(res, (async () => {
          try {
            return { text: await ollama.chat(model, { system, prompt: question, image, format: body.json === true ? 'json' : null }) };
          } catch (error) {
            throw new HttpError(502, `L'IA non ha risposto: ${error.message}`);
          }
        })(), patience);
      }
    }

    if (route[0] === 'settings') {
      if (method === 'GET') return send(res, 200, shownSettings());
      if (method === 'PUT') {
        const body = await readJSON(req, 10_000);
        if (typeof body.ollamaURL === 'string') {
          const chosen = Ollama.normalize(body.ollamaURL);
          if (chosen === null) throw new HttpError(400, 'Indirizzo non valido: scrivi per esempio http://192.168.1.10:11434');
          // The address of OLLAMA_URL is not stored: it stays the default if it changes.
          settings.ollamaURL = chosen === defaultOllama ? '' : chosen;
          ollama.setURL(settings.ollamaURL || defaultOllama);
        }
        if (typeof body.searxURL === 'string') {
          const chosen = Ollama.normalize(body.searxURL);
          if (chosen === null) throw new HttpError(400, 'Indirizzo di SearXNG non valido: scrivi per esempio http://192.168.1.10:8888');
          settings.searxURL = chosen === defaultSearx ? '' : chosen;
        }
        if (typeof body.aiModel === 'string') settings.aiModel = body.aiModel.slice(0, 200);
        await saveSettings();
        return send(res, 200, shownSettings());
      }
    }

    if (route[0] === 'devices') {
      if (method === 'GET' && !route[1]) {
        return send(res, 200, { devices: auth.devices().map((d) => ({ ...d, current: d.id === who.device.id })) });
      }
      if (method === 'DELETE' && route[1]) {
        if (!(await auth.revoke(route[1]))) throw new HttpError(404, 'Dispositivo non trovato.');
        return send(res, 200, { ok: true });
      }
    }

    if (route[0] === 'account' && method === 'GET') {
      return send(res, 200, { user: auth.user });
    }
    // New user name and/or password, with the current password.
    if ((route[0] === 'account' || route[0] === 'password') && method === 'POST') {
      const body = await readJSON(req, 10_000);
      if (!(await checkPassword(req, auth.user, body.current))) throw new HttpError(401, 'La password attuale è sbagliata.');
      const user = typeof body.user === 'string' && body.user.trim() && body.user.trim() !== auth.user ? body.user : null;
      const next = typeof body.next === 'string' && body.next ? body.next : null;
      try {
        await auth.setAccount(user, next);
      } catch (error) {
        throw new HttpError(400, error.message);
      }
      // A new password signed every device out: this one gets a new token.
      if (!next) return send(res, 200, { user: auth.user });
      const token = await auth.issue(who.device.name, who.device.via);
      return send(res, 200, { user: auth.user, token }, who.web ? { 'set-cookie': sessionCookie(req, token) } : {});
    }

    // Passkeys of the account: list, add (from the site, signed in), remove.
    if (route[0] === 'passkeys') {
      if (method === 'GET' && !route[1]) return send(res, 200, { passkeys: auth.passkeys() });
      if (method === 'POST' && route[1] === 'options') {
        const { site } = passkeySite(req);
        return send(res, 200, {
          challenge: ceremonies.make('create', { device: who.device.id }),
          rp: { name: 'MyGarage', id: site },
          user: { id: auth.userHandle, name: auth.user || 'mygarage', displayName: auth.user || 'MyGarage' },
          pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: 'public-key', alg })),
          timeout: 300_000,
          attestation: 'none',
          authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
          excludeCredentials: auth.data.passkeys.filter((p) => p.rpId === site).map((p) => ({ type: 'public-key', id: p.id })),
        });
      }
      if (method === 'POST' && !route[1]) {
        const body = await readJSON(req, 50_000);
        const { host } = passkeySite(req);
        const response = body.response ?? {};
        const ceremony = ceremonies.take(response.clientDataJSON, 'create');
        if (!ceremony || ceremony.device !== who.device.id) throw new HttpError(400, 'Richiesta della passkey scaduta: riprova.');
        try {
          await auth.addPasskey(verifyRegistration(response, { challenge: ceremony.challenge, host }), body.name);
        } catch (error) {
          throw new HttpError(400, error.message);
        }
        return send(res, 200, { passkeys: auth.passkeys() });
      }
      if (method === 'DELETE' && route[1]) {
        if (!(await auth.removePasskey(route[1]))) throw new HttpError(404, 'Passkey non trovata.');
        return send(res, 200, { passkeys: auth.passkeys() });
      }
    }

    // A code (and its QR) to connect another device without typing the password there.
    if (route[0] === 'link' && !route[1]) {
      if (method === 'POST') return send(res, 200, await auth.makeLink());
      if (method === 'DELETE') {
        auth.data.link = null;
        await auth.save();
        return send(res, 200, { ok: true });
      }
    }

    throw new HttpError(404, 'Non trovato.');
  }

  const server = http.createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-frame-options', 'DENY');
    // Over https: the browser keeps to https for this host from now on.
    if (isHttps(req)) res.setHeader('strict-transport-security', 'max-age=31536000');
    handle(req, res).catch((error) => {
      const status = error.status ?? 500;
      if (status === 500) console.error(error);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Errore del server.' : error.message }, error.headers ?? {});
      else res.end();
    });
  });
  warmUp();

  // Once a day, files no record uses any more (older than a day, so uploads in flight stay).
  const prune = setInterval(() => store.pruneFiles().catch(() => {}), 24 * 3_600_000);
  prune.unref();
  server.on('close', () => clearInterval(prune));

  return { server, store, auth, settings, setupCode };
}

// Started directly (node src/server.js): listen.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  const { server, auth, setupCode } = await createServer({
    dataDir: process.env.DATA_DIR || path.join(here, '..', 'data'),
    ollamaURL: process.env.OLLAMA_URL || '',
    searxURL: process.env.SEARXNG_URL || '',
    ...(process.env.SETUP_CODE ? { setupCode: process.env.SETUP_CODE.toUpperCase().replace(/[\s-]/g, '') } : {}),
  });
  server.listen(port, () => {
    console.log(`MyGarage server ${VERSION} on :${port}`);
    if (!auth.configured) {
      console.log(`No account yet. From the home network, open the site and create it. From the internet, use this setup code: ${setupCode}`);
      console.log(`Nessun account. Dalla rete di casa apri il sito e crealo. Da internet usa questo codice di installazione: ${setupCode}`);
    }
  });
}
