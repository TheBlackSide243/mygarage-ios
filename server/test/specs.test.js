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
