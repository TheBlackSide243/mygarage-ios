import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';
import { cleanSheet, describeVehicle, lookUp, plainWikitext, prompt, SPEC_KEYS } from '../src/specs.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A tiny Wikipedia: one page about the Panda, with a section of engines. Remembers what was asked. */
function fakeWikipedia(asked = []) {
  return async (url) => {
    asked.push(String(url));
    const u = new URL(url);
    const q = u.searchParams;
    if (q.get('list') === 'search') return json({ query: { search: [{ title: 'Fiat Panda (2012)' }] } });
    if (q.get('action') === 'parse' && q.get('section') === '0') {
      return json({ parse: { wikitext: "{{Auto|nome=Fiat Panda|motore=[[Motore Fire|1.2 Fire]]<ref>fonte</ref>|potenza=51 kW}}\n'''Fiat Panda''' è un'auto." } });
    }
    if (q.get('action') === 'parse' && q.get('prop') === 'sections') return json({ parse: { sections: [{ index: '3', line: 'Motorizzazioni' }, { index: '4', line: 'Curiosità' }] } });
    if (q.get('action') === 'parse' && q.get('section') === '3') return json({ parse: { wikitext: '1.2 Fire 69 CV, 102 Nm<br>0.9 TwinAir 85 CV' } });
    return json({}, 404);
  };
}

test('only make, model, version, year and fuel are asked about: never the plate', () => {
  const v = describeVehicle({ kind: 'car', make: 'Fiat', model: 'Panda', version: '1.2 Easy', year: 2015, fuel: 'petrol', plate: 'AB123CD', vin: 'ZFA123' });
  assert.deepEqual(v, { kind: 'auto', make: 'Fiat', model: 'Panda', version: '1.2 Easy', year: 2015, fuel: 'benzina' });
  const text = prompt({ make: 'Fiat', model: 'Panda', plate: 'AB123CD', vin: 'ZFA123' }, []);
  assert.doesNotMatch(text, /AB123CD|ZFA123/);
  for (const k of SPEC_KEYS) assert.match(text, new RegExp(`- ${k}:`));
});

test('wiki markup becomes plain text', () => {
  assert.equal(plainWikitext("[[Motore Fire|1.2 Fire]]<ref>x</ref> '''69''' CV<br/>[[File:a.jpg|x]]"), '1.2 Fire 69 CV;');
});

test('the pages found: the opening and the engines, from both Wikipedias, no plate in the queries', async () => {
  const asked = [];
  const sources = await lookUp({ make: 'Fiat', model: 'Panda', plate: 'AB123CD' }, { fetcher: fakeWikipedia(asked) });
  assert.equal(sources.length, 2);
  assert.match(sources[0].title, /Wikipedia \(it\) – Fiat Panda \(2012\)/);
  assert.match(sources[0].text, /1\.2 Fire/);
  assert.match(sources[0].text, /== Motorizzazioni ==/);
  assert.doesNotMatch(sources[0].text, /Curiosità|fonte/);
  assert.ok(asked.every((u) => !u.includes('AB123CD')));
  assert.ok(asked.some((u) => u.startsWith('https://en.wikipedia.org/')));
});

test('a Wikipedia that does not answer leaves the sheet to the model alone', async () => {
  const sources = await lookUp({ make: 'Fiat', model: 'Panda' }, { fetcher: async () => { throw new Error('offline'); } });
  assert.deepEqual(sources, []);
});

test('the sheet keeps the fields it knows, without empty or made-up words', () => {
  const sources = [{ title: 'A', url: 'https://a', text: 'x' }, { title: 'B', url: 'https://b', text: 'y' }];
  const sheet = cleanSheet(JSON.stringify({ summary: 'Utilitaria.', power: '51 kW (69 CV)', torque: 'sconosciuto', oil: '', weight: 940, colour: 'rosso', sources: [2, 9] }), sources, 'qwen', '2026-12-22');
  assert.deepEqual(sheet.items, [{ key: 'power', value: '51 kW (69 CV)' }, { key: 'weight', value: '940' }]);
  assert.deepEqual(sheet.sources, [{ title: 'B', url: 'https://b' }]);
  assert.equal(sheet.by, 'qwen');
  assert.equal(cleanSheet('non è json', sources, 'm', 'd').items.length, 0);
});

test('the server asks Ollama with the pages found and answers the sheet', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mg-ai-'));
  let question = null;
  const ollama = async (url, options) => {
    if (String(url).endsWith('/api/chat')) {
      question = JSON.parse(options.body);
      return json({ message: { content: JSON.stringify({ summary: 'Seconda serie.', power: '51 kW (69 CV)', engine: '1.2 Fire', sources: [1] }) } });
    }
    return json({ models: [] });
  };
  const app = await createServer({ dataDir: dir, ollamaURL: 'http://ollama:11434', fetcher: ollama, webFetcher: fakeWikipedia() });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => {
    await new Promise((r) => app.server.close(r));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const token = (await (await fetch(`${base}/api/setup`, { method: 'POST', body: JSON.stringify({ user: 'Anna', password: 'una password lunga' }) })).json()).token;
  const ask = (body) => fetch(`${base}/api/ai/specs`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  // No model chosen yet.
  assert.equal((await ask({ vehicle: { make: 'Fiat', model: 'Panda' } })).status, 503);
  const set = await fetch(`${base}/api/settings`, { method: 'PUT', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ aiModel: 'qwen3:8b' }) });
  assert.equal(set.status, 200);
  assert.equal((await ask({ vehicle: {} })).status, 400);
  const res = await ask({ vehicle: { make: 'Fiat', model: 'Panda', year: 2015, fuel: 'petrol', plate: 'AB123CD' } });
  assert.equal(res.status, 200);
  const sheet = await res.json();
  assert.deepEqual(sheet.items.map((i) => i.key), ['engine', 'power']);
  assert.equal(sheet.sources[0].url, 'https://it.wikipedia.org/wiki/Fiat_Panda_(2012)');
  assert.equal(sheet.by, 'qwen3:8b');
  assert.equal(question.model, 'qwen3:8b');
  assert.equal(question.options.num_ctx, 12288);
  assert.match(question.messages[1].content, /Motorizzazioni/);
  assert.doesNotMatch(question.messages[1].content, /AB123CD/);
  const status = await (await fetch(`${base}/api/status`)).json();
  assert.deepEqual(status.ai, { available: true, model: 'qwen3:8b', search: false });
});

test('a slow answer of the AI is kept alive with spaces, and tells a late failure in its body', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mg-slow-'));
  let fail = false;
  const ollama = async (url) => {
    if (String(url).endsWith('/api/chat')) {
      await new Promise((r) => setTimeout(r, 400));
      if (fail) return json({ error: 'out of memory' }, 500);
      return json({ message: { content: JSON.stringify({ power: '51 kW (69 CV)', sources: [1] }) } });
    }
    return json({ models: [] });
  };
  // A proxy would wait 100 seconds; here the answer is "slow" after 60 ms, with a space every 60.
  const app = await createServer({ dataDir: dir, ollamaURL: 'http://ollama:11434', fetcher: ollama, webFetcher: fakeWikipedia(), patience: { after: 60, every: 60 } });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => {
    await new Promise((r) => app.server.close(r));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const token = (await (await fetch(`${base}/api/setup`, { method: 'POST', body: JSON.stringify({ user: 'Anna', password: 'una password lunga' }) })).json()).token;
  const headers = { authorization: `Bearer ${token}` };
  await fetch(`${base}/api/settings`, { method: 'PUT', headers, body: JSON.stringify({ aiModel: 'qwen3:8b' }) });
  const ask = () => fetch(`${base}/api/ai/specs`, { method: 'POST', headers, body: JSON.stringify({ vehicle: { make: 'Fiat', model: 'Panda' } }) });

  // What is wrong with the request is still said at once, with its own status.
  const wrong = await fetch(`${base}/api/ai/specs`, { method: 'POST', headers, body: JSON.stringify({ vehicle: {} }) });
  assert.equal(wrong.status, 400);

  const res = await ask();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-transform/);
  const text = await res.text();
  assert.match(text, /^ {3,}\{/, 'spaces first, then the answer');
  assert.deepEqual(JSON.parse(text).items, [{ key: 'power', value: '51 kW (69 CV)' }]);

  fail = true;
  const late = await ask();
  assert.equal(late.status, 200);
  const told = await late.json();
  assert.equal(told.late, true);
  assert.match(told.error, /L'IA non ha risposto/);

  // The other slow road, a question to the model, goes the same way.
  fail = false;
  const chat = await fetch(`${base}/api/ai/chat`, { method: 'POST', headers, body: JSON.stringify({ prompt: 'Quanto fa?' }) });
  assert.equal(chat.status, 200);
  assert.match(await chat.text(), /^ +\{"text":/);
});

// ---------- a photo of the model from Wikipedia ----------

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

/** A tiny Wikipedia with pictures: two pages about the Golf, one with a logo. Remembers what was asked. */
function fakePictures(asked = []) {
  return async (url) => {
    asked.push(String(url));
    const u = new URL(url);
    if (u.hostname === 'thumb.wikimedia.org') return new Response(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg' } });
    const q = u.searchParams;
    if (q.get('generator') === 'search') {
      return json({ query: { pages: [
        { index: 2, title: 'Volkswagen Golf VII', pageimage: 'Golf_VII.jpg' },
        { index: 1, title: 'Volkswagen Golf', pageimage: 'Golf_8.jpg' },
        { index: 3, title: 'Volkswagen', pageimage: 'Volkswagen_logo.svg' },
        { index: 4, title: 'Wolfsburg' },
      ] } });
    }
    if (q.get('prop') === 'imageinfo') {
      const files = q.get('titles').split('|').map((t) => t.replace(/^File:/, ''));
      return json({ query: { pages: files.map((f) => ({ title: `File:${f.replace(/_/g, ' ')}`, imageinfo: [{
        thumburl: `https://thumb.wikimedia.org/thumb/${q.get('iiurlwidth')}px-${f}`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${f}`,
        extmetadata: { Artist: { value: '<a href="//x">Vauxford</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } },
      }] })) } });
    }
    return json({}, 404);
  };
}

test('photos of the model: the pages with a picture, best first, with author and licence', async () => {
  const asked = [];
  const { searchPhotos } = await import('../src/photos.js');
  const photos = await searchPhotos({ make: 'Volkswagen', model: 'Golf', plate: 'AB123CD', vin: 'WVW123' }, { fetcher: fakePictures(asked) });
  assert.deepEqual(photos.map((p) => p.title), ['Volkswagen Golf', 'Volkswagen Golf VII']);
  assert.equal(photos[0].file, 'Golf_8.jpg');
  assert.equal(photos[0].credit, 'Foto: Vauxford · CC BY-SA 4.0 · Wikimedia Commons');
  assert.match(photos[0].preview, /^data:image\/jpeg;base64,/);
  assert.ok(asked.every((u) => !/AB123CD|WVW123/.test(u)), 'the plate and the frame number stay home');
  assert.ok(asked.some((u) => u.includes('500px-Golf_8.jpg')));
});

test('the photo chosen comes from Wikimedia only, by the name of its file', async () => {
  const { takePhoto } = await import('../src/photos.js');
  const photo = await takePhoto({ lang: 'it', file: 'Golf_8.jpg' }, { fetcher: fakePictures() });
  assert.equal(photo.type, 'jpg');
  assert.equal(photo.source, 'https://commons.wikimedia.org/wiki/File:Golf_8.jpg');
  await assert.rejects(takePhoto({ lang: 'de', file: 'Golf_8.jpg' }, { fetcher: fakePictures() }), /non valida/);
  await assert.rejects(takePhoto({ lang: 'it', file: 'a.jpg|File:b.jpg' }, { fetcher: fakePictures() }), /non valida/);
  const elsewhere = async (url) => (new URL(url).searchParams.get('prop') === 'imageinfo'
    ? json({ query: { pages: [{ title: 'File:Golf 8.jpg', imageinfo: [{ thumburl: 'https://example.com/x.jpg' }] }] } })
    : json({}, 404));
  await assert.rejects(takePhoto({ lang: 'it', file: 'Golf_8.jpg' }, { fetcher: elsewhere }), /non trovata/);
});

test('the server offers the photos and keeps the one chosen with the files', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mg-'));
  const app = await createServer({ dataDir: dir, webFetcher: fakePictures() });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => {
    await new Promise((r) => app.server.close(r));
    await rm(dir, { recursive: true, force: true });
  });
  const setup = await fetch(`${base}/api/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'mario', password: 'una password lunga', device: 'test' }) });
  const { token } = await setup.json();
  const call = (path, body) => fetch(`${base}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const found = await (await call('photos/search', { vehicle: { make: 'Volkswagen', model: 'Golf' } })).json();
  assert.equal(found.photos.length, 2);
  assert.equal((await call('photos/search', { vehicle: { plate: 'AB123CD' } })).status, 400);
  const taken = await (await call('photos/take', { lang: found.photos[0].lang, file: found.photos[0].file })).json();
  assert.match(taken.id, /^[0-9A-F-]{36}$/);
  assert.equal(taken.type, 'jpg');
  const file = await fetch(`${base}/api/files/${taken.id}.jpg`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/jpeg');
});

test('the pictures of the generation of the vehicle come first', async () => {
  const { byGeneration } = await import('../src/photos.js');
  const list = ['Fiat Grande Panda', 'Fiat Panda (1980)', 'Fiat Panda (2012)', 'Fiat Panda (2003)'].map((title) => ({ title }));
  assert.deepEqual(byGeneration(list, 2016).map((p) => p.title), ['Fiat Panda (2012)', 'Fiat Panda (2003)', 'Fiat Panda (1980)', 'Fiat Grande Panda']);
  assert.deepEqual(byGeneration(list, 1990).map((p) => p.title)[0], 'Fiat Panda (1980)');
  assert.deepEqual(byGeneration(list, NaN), list);
});
