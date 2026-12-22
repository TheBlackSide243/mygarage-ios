import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer, makeSetupCode, sameSetupCode } from '../src/server.js';
import { Store, isoNow, time, filesOf } from '../src/store.js';

const CAR = '6A9D6F1C-2E1B-4C55-9C4B-6C0F9D1E2A11';
const BIKE = '0B1C2D3E-4F50-4612-8734-9A8B7C6D5E4F';
const TASK = 'C0FFEE00-1111-4222-8333-444455556666';
const JOB = 'DEADBEEF-1111-4222-8333-444455556666';
const DUE = 'ABCDEF00-2222-4333-8444-555566667777';
const SPEND = 'ABCDEF00-3333-4444-8555-666677778888';
const READ = 'ABCDEF00-4444-4555-8666-777788889999';
const PHOTO = '11111111-2222-4333-8444-555555555555';
const PDF = '22222222-3333-4444-8555-666666666666';

async function start(t, options = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'mg-'));
  const app = await createServer({ dataDir: dir, ...options });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => {
    await new Promise((r) => app.server.close(r));
    await rm(dir, { recursive: true, force: true });
  });
  return { ...app, base, dir };
}

async function call(base, method, pathname, { token, body, raw, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, headers: res.headers, json: type.includes('json') ? await res.json() : null, res };
}

async function setup(base) {
  const r = await call(base, 'POST', '/api/setup', { body: { user: 'Anna', password: 'una password lunga', device: 'Test' } });
  assert.equal(r.status, 200);
  return r.json.token;
}

const at = (ms) => new Date(ms).toISOString();
const vehicle = (id, updated, extra = {}) => ({ id, name: 'Panda', kind: 'car', fuel: 'petrol', startKm: 50000, created: updated, updated, ...extra });
const child = (id, vehicleID, updated, extra = {}) => ({ id, vehicle: vehicleID, created: updated, updated, ...extra });

test('the status says which app this is, setup once, then login', async (t) => {
  const { base } = await start(t);
  const status = (await call(base, 'GET', '/api/status')).json;
  assert.equal(status.app, 'mygarage');
  assert.equal(status.configured, false);
  assert.equal((await call(base, 'GET', '/api/garage')).status, 401);
  const token = await setup(base);
  assert.equal((await call(base, 'POST', '/api/setup', { body: { user: 'altro', password: "un'altra password" } })).status, 409);
  const garage = await call(base, 'GET', '/api/garage', { token });
  assert.equal(garage.status, 200);
  for (const kind of ['vehicles', 'tasks', 'jobs', 'deadlines', 'expenses', 'readings', 'files']) assert.deepEqual(garage.json[kind], []);
  assert.equal((await call(base, 'POST', '/api/login', { body: { user: 'anna', password: 'una password lunga' } })).status, 200);
});

test('setup codes: twelve letters, spaces and case do not matter', () => {
  const code = makeSetupCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.equal(sameSetupCode(code.toLowerCase().replace(/(....)/g, '$1 '), code), true);
  assert.equal(sameSetupCode('', code), false);
});

test('sync: the iPhone sends its garage, a second device gets it', async (t) => {
  const { base } = await start(t);
  const token = await setup(base);
  const t0 = Date.parse('2026-12-01T10:00:00.000Z');
  const records = {
    vehicles: [vehicle(CAR, at(t0))],
    tasks: [child(TASK, CAR, at(t0), { kind: 'oil', everyKm: 15000, everyMonths: 12, lastKm: 50000, lastDay: '2026-01-10' })],
    jobs: [child(JOB, CAR, at(t0), { day: '2026-11-30', km: 64000, type: 'ordinary', items: ['oil', 'oilFilter'], cost: 180.5, files: [{ id: PDF, type: 'pdf', name: 'fattura.pdf' }] })],
    deadlines: [child(DUE, CAR, at(t0), { kind: 'insurance', due: '2027-03-01', everyMonths: 12 })],
    expenses: [child(SPEND, CAR, at(t0), { day: '2026-03-01', category: 'insurance', amount: 420 })],
    readings: [child(READ, CAR, at(t0), { day: '2026-12-01', km: 64200 })],
  };
  const manifest = Object.fromEntries(Object.entries(records).map(([k, list]) => [k, list.map((r) => ({ id: r.id, updated: r.updated }))]));
  const answer = (await call(base, 'POST', '/api/sync/compare', { token, body: manifest })).json;
  for (const kind of Object.keys(records)) assert.deepEqual(answer.need[kind], [records[kind][0].id], kind);
  assert.equal((await call(base, 'POST', '/api/sync/push', { token, body: records })).json.changed, 6);

  const other = (await call(base, 'POST', '/api/sync/compare', { token, body: {} })).json;
  for (const kind of Object.keys(records)) assert.equal(other.send[kind].length, 1, kind);
  assert.equal(other.send.jobs[0].cost, 180.5);

  // Up to date: nothing either way.
  const again = (await call(base, 'POST', '/api/sync/compare', { token, body: manifest })).json;
  for (const kind of Object.keys(records)) {
    assert.deepEqual(again.need[kind], []);
    assert.deepEqual(again.send[kind], []);
  }
});

test('the newer copy wins, to the millisecond', async (t) => {
  const { base, store } = await start(t);
  const token = await setup(base);
  const t0 = Date.parse('2026-12-01T10:00:00.000Z');
  await call(base, 'POST', '/api/sync/push', { token, body: { vehicles: [vehicle(CAR, at(t0), { name: 'Prima' })] } });
  await call(base, 'POST', '/api/sync/push', { token, body: { vehicles: [vehicle(CAR, at(t0 - 1), { name: 'Vecchia' })] } });
  assert.equal(store.get('vehicles', CAR).name, 'Prima');
  await call(base, 'POST', '/api/sync/push', { token, body: { vehicles: [vehicle(CAR, at(t0 + 1), { name: 'Dopo' })] } });
  assert.equal(store.get('vehicles', CAR).name, 'Dopo');
  const answer = (await call(base, 'POST', '/api/sync/compare', { token, body: { vehicles: [{ id: CAR, updated: at(t0) }] } })).json;
  assert.equal(answer.send.vehicles[0].name, 'Dopo');
});

test('a deleted vehicle takes its records with it, on every device', async (t) => {
  const { base, store } = await start(t);
  const token = await setup(base);
  const t0 = Date.parse('2026-12-01T10:00:00.000Z');
  await call(base, 'POST', '/api/sync/push', { token, body: {
    vehicles: [vehicle(CAR, at(t0)), vehicle(BIKE, at(t0), { kind: 'moto' })],
    jobs: [child(JOB, CAR, at(t0), { day: '2026-11-30' })],
    tasks: [child(TASK, BIKE, at(t0), { kind: 'chain' })],
  } });
  const answer = (await call(base, 'POST', '/api/sync/compare', { token, body: { deleted: [{ kind: 'vehicles', id: CAR, at: at(t0 + 5) }] } })).json;
  assert.equal(store.get('vehicles', CAR), undefined);
  assert.equal(store.get('jobs', JOB), undefined);
  assert.ok(store.get('tasks', TASK), 'the other vehicle keeps its plan');
  const kinds = answer.deleted.map((d) => d.kind).sort();
  assert.deepEqual(kinds, ['jobs', 'vehicles']);
  // A phone that still has the old job does not bring it back.
  await call(base, 'POST', '/api/sync/push', { token, body: { jobs: [child(JOB, CAR, at(t0 + 1), { day: '2026-11-30' })] } });
  assert.equal(store.get('jobs', JOB), undefined);
  // Nor a new record for the vehicle written before it was deleted.
  await call(base, 'POST', '/api/sync/push', { token, body: { readings: [child(READ, CAR, at(t0 + 2), { day: '2026-12-01', km: 1 })] } });
  assert.equal(store.get('readings', READ), undefined);
});

test('a record without its vehicle is refused', async (t) => {
  const { base, store } = await start(t);
  const token = await setup(base);
  await call(base, 'POST', '/api/sync/push', { token, body: { jobs: [{ id: JOB, updated: isoNow(), day: '2026-11-30' }] } });
  assert.equal(store.get('jobs', JOB), undefined);
});

test('the site writes one record at a time, with the time of the server', async (t) => {
  const { base, store } = await start(t);
  const token = await setup(base);
  const web = { 'x-mygarage': 'web' };
  const login = await call(base, 'POST', '/api/login', { body: { user: 'Anna', password: 'una password lunga' } });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  // Without the header of the page: refused.
  assert.equal((await call(base, 'PUT', `/api/vehicles/${CAR}`, { body: vehicle(CAR, ''), headers: { cookie } })).status, 403);
  const made = await call(base, 'PUT', `/api/vehicles/${CAR}`, { body: { name: 'Golf', kind: 'car' }, headers: { cookie, ...web } });
  assert.equal(made.status, 200);
  assert.ok(time(made.json.updated) > 0);
  assert.equal(made.json.created, made.json.updated);
  // A job of a vehicle that does not exist: refused.
  assert.equal((await call(base, 'PUT', `/api/jobs/${JOB}`, { body: { vehicle: BIKE, day: '2026-01-01' }, headers: { cookie, ...web } })).status, 409);
  assert.equal((await call(base, 'PUT', `/api/jobs/${JOB}`, { body: { day: '2026-01-01' }, headers: { cookie, ...web } })).status, 400);
  const job = await call(base, 'PUT', `/api/jobs/${JOB}`, { body: { vehicle: CAR, day: '2026-01-01', items: ['service'] }, headers: { cookie, ...web } });
  assert.equal(job.status, 200);
  // The app (with its token) sees it in the next sync.
  const answer = (await call(base, 'POST', '/api/sync/compare', { token, body: {} })).json;
  assert.equal(answer.send.jobs[0].items[0], 'service');
  // An edit keeps the date it was made.
  const edited = await call(base, 'PUT', `/api/vehicles/${CAR}`, { body: { name: 'Golf GTI', kind: 'car' }, headers: { cookie, ...web } });
  assert.equal(edited.json.created, made.json.created);
  assert.ok(time(edited.json.updated) > time(made.json.updated));
  assert.equal((await call(base, 'DELETE', `/api/vehicles/${CAR}`, { headers: { cookie, ...web } })).status, 200);
  assert.equal(store.get('jobs', JOB), undefined);
});

test('photos and invoices: only real jpg, png and pdf, served back with their type', async (t) => {
  const { base } = await start(t);
  const token = await setup(base);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
  assert.equal((await call(base, 'PUT', `/api/files/${PHOTO}.jpg`, { token, raw: jpeg })).status, 200);
  assert.equal((await call(base, 'PUT', `/api/files/${PDF}.pdf`, { token, raw: pdf })).status, 200);
  assert.equal((await call(base, 'PUT', `/api/files/${PDF}.pdf`, { token, raw: jpeg })).status, 400);
  assert.equal((await call(base, 'PUT', `/api/files/${PHOTO}.png`, { token, raw: jpeg })).status, 400);
  assert.equal((await call(base, 'PUT', `/api/files/nome.exe`, { token, raw: jpeg })).status, 400);
  const got = await call(base, 'GET', `/api/files/${PDF.toLowerCase()}.pdf`, { token });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await got.res.arrayBuffer()).toString('latin1').slice(0, 5), '%PDF-');
  const listed = (await call(base, 'GET', '/api/garage', { token })).json.files.sort();
  assert.deepEqual(listed, [`${PHOTO}.jpg`, `${PDF}.pdf`].sort());
  assert.equal((await call(base, 'GET', `/api/files/${PHOTO}.jpg`)).status, 401);
});

test('files no record uses are removed after a day', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mg-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = await new Store(dir).open();
  const t0 = isoNow();
  store.put('vehicles', vehicle(CAR, t0, { photo: { id: PHOTO, type: 'jpg' } }));
  store.put('jobs', child(JOB, CAR, t0, { files: [{ id: PDF, type: 'pdf' }] }));
  const orphan = '33333333-4444-4555-8666-777777777777.png';
  await store.writeFile(`${PHOTO}.jpg`, Buffer.from([0xff, 0xd8]));
  await store.writeFile(`${PDF}.pdf`, Buffer.from('%PDF-'));
  await store.writeFile(orphan, Buffer.from([0x89]));
  assert.equal(await store.pruneFiles(), 0, 'young files stay');
  const old = new Date(Date.now() - 2 * 86_400_000);
  for (const name of await readdir(store.files)) await utimes(path.join(store.files, name), old, old);
  assert.equal(await store.pruneFiles(), 1);
  assert.deepEqual((await store.fileNames()).sort(), [`${PHOTO}.jpg`, `${PDF}.pdf`].sort());
  assert.deepEqual(filesOf({ photo: { id: PHOTO.toLowerCase(), type: 'jpg' }, files: [{ id: 'x', type: 'pdf' }] }), [`${PHOTO}.jpg`]);
  assert.deepEqual(filesOf({ documents: [{ id: PDF, type: 'pdf', label: 'registration' }] }), [`${PDF}.pdf`], 'the papers of a vehicle are its files too');
});

test('the garage survives a restart, and an unreadable file is kept aside', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mg-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = await new Store(dir).open();
  store.put('vehicles', vehicle(CAR, isoNow()));
  await store.save();
  const again = await new Store(dir).open();
  assert.equal(again.get('vehicles', CAR).name, 'Panda');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(dir, 'garage.json'), '{ rotto');
  const broken = await new Store(dir).open();
  assert.equal(broken.list('vehicles').length, 0);
  assert.ok((await readdir(dir)).some((n) => n.startsWith('garage-illeggibile-')));
});
