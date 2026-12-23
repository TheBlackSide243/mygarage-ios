import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  isDay, nextInspection, addMonths, addDays, daysBetween, defaultPlan, typicalInterval, currentKm, kmPerDay, lastDone, taskState, deadlineState, nextDue,
  agenda, headline, costs, totals, monthly, costPerKm, ITEM, ITEMS, SPEND_GROUP, taskKey,
} from '../web/logic.mjs';

const CAR = 'AAAAAAAA-0000-4000-8000-000000000001';
const car = { id: CAR, name: 'Panda', kind: 'car', fuel: 'petrol', startKm: 50000, startDay: '2025-01-01' };

test('days and months: the 31st, leap years, summer time', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-11-15', 14), '2028-01-15');
  assert.equal(addMonths('2026-03-10', -3), '2025-12-10');
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.ok(isDay('2026-02-28') && isDay('2028-02-29'));
  assert.ok(!isDay('2026-02-30') && !isDay('2026-02-29') && !isDay('2026-13-01') && !isDay(null));
});

test('the oils of a four-wheel drive are items with a typical interval; a repair has none', () => {
  assert.equal(ITEM.frontDiffOil, 'Olio differenziale anteriore');
  assert.equal(ITEM.transferOil, 'Olio ripartitore');
  assert.equal(ITEM.rearDiffOil, 'Olio differenziale posteriore');
  for (const key of ['frontDiffOil', 'transferOil', 'rearDiffOil']) {
    assert.deepEqual(typicalInterval('car', 'diesel', key), [60000, 48]);
    // Not every car has them: they are not on the plan a new vehicle starts with.
    assert.ok(!defaultPlan('car', 'diesel').some(([k]) => k === key));
  }
  assert.equal(typicalInterval('car', 'diesel', 'turbo'), null);
  assert.equal(new Set(ITEMS.map(([k]) => k)).size, ITEMS.length, 'no key twice');
  assert.equal(new Set(ITEMS.map(([, name]) => name)).size, ITEMS.length, 'no name twice');
});

test('the app has the same items as the site, in the same order', async (t) => {
  let swift;
  try {
    swift = await readFile(new URL('../../Sources/Model/Catalog.swift', import.meta.url), 'utf8');
  } catch {
    return t.skip('the sources of the app are not here');
  }
  const list = swift.slice(swift.indexOf('static let items'), swift.indexOf('static let commonItems'));
  const inApp = [...list.matchAll(/\.init\(key: "([^"]+)", name: "([^"]+)"\)/g)].map(([, key, name]) => [key, name]);
  assert.deepEqual(inApp, ITEMS);
});

test('a new vehicle gets a plan that fits it', () => {
  const keys = (plan) => plan.map(([k]) => k);
  assert.ok(keys(defaultPlan('car', 'diesel')).includes('fuelFilter'));
  assert.ok(!keys(defaultPlan('car', 'diesel')).includes('sparkPlugs'));
  // The service includes oil and oil filter: three items due together would only repeat themselves.
  assert.ok(!keys(defaultPlan('car', 'petrol')).includes('oil') && !keys(defaultPlan('moto', 'petrol')).includes('oilFilter'));
  assert.ok(keys(defaultPlan('car', 'lpg')).includes('gasFilter'));
  assert.ok(!keys(defaultPlan('car', 'electric')).includes('oil'));
  assert.ok(keys(defaultPlan('moto', 'petrol')).includes('chain'));
  assert.ok(keys(defaultPlan('scooter', 'petrol')).includes('cvtBelt'));
  for (const kind of ['car', 'moto', 'scooter', 'van']) {
    for (const fuel of ['petrol', 'diesel', 'electric', 'lpg']) {
      for (const [k, km, months] of defaultPlan(kind, fuel)) {
        assert.ok(ITEM[k], k);
        assert.ok(km || months, `${k} has an interval`);
      }
    }
  }
});

test('km: the highest known, and the pace of the last year', () => {
  const readings = [
    { vehicle: CAR, day: '2025-07-01', km: 55000 },
    { vehicle: CAR, day: '2026-01-01', km: 60000 },
  ];
  const jobs = [{ vehicle: CAR, day: '2025-10-01', km: 57500 }, { vehicle: 'other', day: '2026-01-02', km: 999999 }];
  assert.equal(currentKm(car, readings, jobs), 60000);
  // From 2025-01-01 (inside the year before 2026-01-01) to 2026-01-01: 10,000 km in 365 days.
  assert.ok(Math.abs(kmPerDay(car, readings, jobs) - 10000 / 365) < 1e-9);
  assert.equal(kmPerDay(car, [], []), null);
  assert.equal(kmPerDay(car, [{ vehicle: CAR, day: '2025-01-05', km: 50100 }], []), null, 'too close together');
  assert.equal(currentKm({ id: CAR }, [], []), null);
});

test('when a plan entry was last done: the newest job with it, or what the entry says', () => {
  const task = { id: 'T', vehicle: CAR, kind: 'oil', everyKm: 15000, everyMonths: 12, lastDay: '2025-02-01', lastKm: 51000 };
  assert.deepEqual(lastDone(task, []), { day: '2025-02-01', km: 51000, job: null, assumed: false });
  const jobs = [
    { id: 'J1', vehicle: CAR, day: '2025-09-01', km: 56000, items: ['service', 'oil'] },
    { id: 'J2', vehicle: CAR, day: '2025-06-01', km: 54000, items: ['oil'] },
    { id: 'J3', vehicle: CAR, day: '2025-12-01', km: 59000, items: ['tyres'] },
  ];
  assert.deepEqual(lastDone(task, jobs), { day: '2025-09-01', km: 56000, job: 'J1', assumed: false });
  // A job older than what the entry says does not count.
  assert.deepEqual(lastDone({ ...task, lastDay: '2025-10-01', lastKm: 57000 }, jobs), { day: '2025-10-01', km: 57000, job: null, assumed: false });
  // Nothing written and no job: from when the vehicle was added, as a guess; an old job entered later wins.
  const bare = { id: 'T2', vehicle: CAR, kind: 'tyres', everyKm: 40000 };
  assert.deepEqual(lastDone(bare, [], car), { day: '2025-01-01', km: 50000, job: null, assumed: true });
  assert.equal(lastDone(bare, [{ id: 'OLD', vehicle: CAR, day: '2024-05-01', km: 41000, items: ['tyres'] }], car).job, 'OLD');
  assert.equal(lastDone(bare, [], null), null);
  // A custom entry is found by its id.
  const custom = { id: 'aaaaaaaa-1111-4111-8111-111111111111', vehicle: CAR, kind: 'custom', name: 'Tappi', everyKm: 1000 };
  assert.equal(taskKey(custom), 'AAAAAAAA-1111-4111-8111-111111111111');
  assert.equal(lastDone(custom, [{ id: 'J4', vehicle: CAR, day: '2025-01-01', km: 1, items: ['aaaaaaaa-1111-4111-8111-111111111111'] }]).job, 'J4');
});

test('a plan entry is due by km or by time, whichever comes first', () => {
  const task = { id: 'T', vehicle: CAR, kind: 'service', everyKm: 15000, everyMonths: 12, lastDay: '2026-01-10', lastKm: 60000 };
  const ok = taskState(task, { km: 66000, rate: 30, today: '2026-06-10' });
  assert.equal(ok.dueKm, 75000);
  assert.equal(ok.dueDay, '2027-01-10');
  assert.equal(ok.kmLeft, 9000);
  assert.equal(ok.status, 'ok');
  // 9,000 km at 30 a day: in 300 days, after the date: the date comes first.
  assert.equal(ok.predicted, addDays('2026-06-10', 300));
  assert.equal(ok.when, '2027-01-10');
  // Time used (151 of 365 days) is more than km used (6,000 of 15,000).
  assert.ok(Math.abs(ok.used - 151 / 365) < 1e-9);
  assert.equal(taskState(task, { km: 74000, rate: null, today: '2026-06-10' }).status, 'soon');
  assert.equal(taskState(task, { km: 75200, today: '2026-06-10' }).status, 'overdue');
  assert.equal(taskState(task, { km: 61000, today: '2027-01-11' }).status, 'overdue');
  assert.equal(taskState(task, { km: 61000, today: '2026-12-20' }).status, 'soon');
  // Fast driver: the km come before the date.
  const fast = taskState(task, { km: 74000, rate: 200, today: '2026-03-01' });
  assert.equal(fast.when, addDays('2026-03-01', 5));
  assert.equal(taskState({ ...task, lastDay: null, lastKm: null }, { km: 1 }).status, 'unknown');
  assert.equal(taskState({ ...task, paused: true }, { km: 99999 }).status, 'paused');
});

test('deadlines: overdue, soon by their own reminder, next one after paying', () => {
  assert.equal(deadlineState({ due: '2026-12-01' }, '2026-12-22').status, 'overdue');
  assert.equal(deadlineState({ due: '2027-01-10' }, '2026-12-22').status, 'soon');
  assert.equal(deadlineState({ due: '2027-01-10', remindDays: 7 }, '2026-12-22').status, 'ok');
  assert.equal(deadlineState({ due: '2027-01-10', done: true }, '2026-12-22').status, 'done');
  assert.equal(nextDue({ due: '2026-02-28', everyMonths: 12 }), '2027-02-28');
  assert.equal(nextDue({ due: '2026-02-28' }), null);
});

test('the agenda: overdue first, then the nearest; the service is the headline', () => {
  const data = {
    vehicles: [car, { id: 'GONE', archived: true }],
    tasks: [
      { id: 'A', vehicle: CAR, kind: 'tyres', everyKm: 40000, lastKm: 50000, lastDay: '2025-01-01' },
      { id: 'B', vehicle: CAR, kind: 'service', everyKm: 15000, everyMonths: 12, lastKm: 50000, lastDay: '2025-01-01' },
      { id: 'C', vehicle: CAR, kind: 'brakeFluid', everyMonths: 24, lastDay: '2025-01-01' },
      { id: 'D', vehicle: 'GONE', kind: 'oil', everyKm: 1, lastKm: 0 },
    ],
    deadlines: [{ id: 'E', vehicle: CAR, kind: 'insurance', due: '2027-01-05' }, { id: 'F', vehicle: CAR, kind: 'tax', due: '2027-06-01', done: true }],
    readings: [{ vehicle: CAR, day: '2026-12-01', km: 63000 }],
    jobs: [],
  };
  const list = agenda(data, '2026-12-22');
  assert.deepEqual(list.map((e) => e.record.id), ['B', 'C', 'E', 'A']);
  assert.equal(list[0].state.status, 'overdue');
  assert.equal(headline(car, data, '2026-12-22').record.id, 'B');
});

test('spending: jobs by kind, expenses by category, months, cost a km', () => {
  const list = costs({
    jobs: [{ vehicle: CAR, day: '2026-11-03', cost: 200, type: 'ordinary' }, { vehicle: CAR, day: '2026-05-03', cost: 900, type: 'extraordinary' }, { vehicle: CAR, day: '2026-05-03' }],
    expenses: [{ vehicle: CAR, day: '2026-12-01', amount: 400, category: 'insurance' }, { vehicle: CAR, day: '2025-01-01', amount: 50, category: 'weird' }],
  });
  assert.equal(list.length, 4);
  const sum = totals(list);
  assert.equal(sum.all, 1550);
  assert.deepEqual(sum.groups[0], ['extraordinary', 900]);
  assert.equal(sum.groups.find(([g]) => g === 'other')[1], 50);
  assert.equal(sum.byVehicle[CAR], 1550);
  const months = monthly(list, '2026-12-22');
  assert.equal(months.length, 12);
  assert.equal(months[11].month, '2026-12');
  assert.equal(months[11].amount, 400);
  assert.equal(months[4].amount, 900);
  assert.ok(Math.abs(costPerKm(list, 10000 / 365, '2026-12-22') - 1500 / 10000) < 1e-9);
  assert.equal(costPerKm(list, null), null);
  assert.ok(SPEND_GROUP.ordinary && SPEND_GROUP.insurance);
});

test('the next inspection: four years after registration, then every two', () => {
  assert.equal(nextInspection('2024-03-15', '2026-12-22'), '2028-03-15');
  assert.equal(nextInspection('2019-03-15', '2026-12-22'), '2027-03-15');
  assert.equal(nextInspection('2019-03-15', '2027-03-16'), '2029-03-15');
  assert.equal(nextInspection(null), null);
});

test('the typical interval of an item: the one of the plan of the vehicle, else a general one', () => {
  assert.deepEqual(typicalInterval('car', 'petrol', 'service'), [15000, 12]);
  assert.deepEqual(typicalInterval('moto', 'petrol', 'service'), [6000, 12]);
  assert.deepEqual(typicalInterval('moto', 'petrol', 'oil'), [6000, 12], 'the oil follows the service');
  assert.deepEqual(typicalInterval('car', 'electric', 'brakePads'), [60000, null]);
  assert.deepEqual(typicalInterval('car', 'petrol', 'clutch'), [150000, null], 'not in the plan: the general one');
  assert.equal(typicalInterval('car', 'petrol', 'lights'), null);
});
