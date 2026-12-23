// What the site works out from the garage: the catalog of maintenance items, when each is due
// (by kilometres and by time), the deadlines, the spending. The iPhone app does the same sums in
// Planner.swift: keep the two the same.

export const VEHICLE_KINDS = [
  ['car', 'Auto'], ['moto', 'Moto'], ['scooter', 'Scooter'], ['van', 'Furgone'], ['camper', 'Camper'], ['other', 'Altro'],
];
export const FUELS = [
  ['petrol', 'Benzina'], ['diesel', 'Diesel'], ['lpg', 'GPL'], ['cng', 'Metano'], ['hybrid', 'Ibrida'],
  ['plugin', 'Ibrida plug-in'], ['electric', 'Elettrica'], ['other', 'Altro'],
];

/** The maintenance items, ordinary and not: key, name. A plan entry and a job use these keys. */
export const ITEMS = [
  ['service', 'Tagliando'], ['oil', 'Olio motore'], ['oilFilter', 'Filtro olio'], ['airFilter', 'Filtro aria'],
  ['cabinFilter', 'Filtro abitacolo'], ['fuelFilter', 'Filtro carburante'], ['sparkPlugs', 'Candele'], ['glowPlugs', 'Candelette'],
  ['timingBelt', 'Cinghia distribuzione'], ['timingChain', 'Catena distribuzione'], ['auxBelt', 'Cinghia servizi'],
  ['waterPump', 'Pompa acqua'], ['coolant', 'Liquido refrigerante'], ['radiator', 'Radiatore'], ['brakeFluid', 'Liquido freni'],
  ['brakePads', 'Pastiglie freni'], ['brakeDiscs', 'Dischi freni'], ['tyres', 'Pneumatici'], ['alignment', 'Convergenza'],
  ['shocks', 'Ammortizzatori'], ['suspension', 'Bracci e silent block'], ['wheelBearings', 'Cuscinetti ruota'],
  ['cvJoints', 'Giunti e cuffie semiassi'], ['steeringFluid', 'Olio servosterzo'], ['gearboxOil', 'Olio cambio'],
  ['frontDiffOil', 'Olio differenziale anteriore'], ['transferOil', 'Olio ripartitore'], ['rearDiffOil', 'Olio differenziale posteriore'],
  ['clutch', 'Frizione'], ['flywheel', 'Volano'], ['battery', 'Batteria'], ['alternator', 'Alternatore'], ['starter', 'Motorino d\'avviamento'],
  ['aircon', 'Climatizzatore'], ['wipers', 'Spazzole tergicristallo'], ['lights', 'Lampadine'], ['chain', 'Kit catena'],
  ['cvtBelt', 'Cinghia variatore'], ['rollers', 'Rulli variatore'], ['forkOil', 'Olio forcella'], ['valves', 'Gioco valvole'],
  ['dpf', 'Filtro antiparticolato'], ['egr', 'Valvola EGR'], ['turbo', 'Turbina'], ['injectors', 'Iniettori'],
  ['exhaust', 'Scarico'], ['adblue', 'AdBlue'], ['gasFilter', 'Filtri GPL/metano'],
];
export const ITEM = Object.fromEntries(ITEMS);

/** Ticking these in a job ticks these too (a service changes oil and its filter). */
export const INCLUDES = { service: ['oil', 'oilFilter'] };

export const JOB_TYPES = [['ordinary', 'Ordinaria'], ['extraordinary', 'Straordinaria']];

export const DEADLINE_KINDS = [
  ['inspection', 'Revisione', 24], ['tax', 'Bollo', 12], ['insurance', 'Assicurazione', 12],
  ['tyresWinter', 'Gomme invernali', 12], ['tyresSummer', 'Gomme estive', 12], ['warranty', 'Garanzia', null],
  ['roadside', 'Soccorso stradale', 12], ['custom', 'Altro', null],
];
export const DEADLINE = Object.fromEntries(DEADLINE_KINDS.map(([k, name, months]) => [k, { name, months }]));

export const EXPENSE_CATEGORIES = [
  ['tax', 'Bollo'], ['insurance', 'Assicurazione'], ['inspection', 'Revisione'], ['tyres', 'Gomme'], ['parking', 'Parcheggio e garage'],
  ['toll', 'Pedaggi'], ['wash', 'Lavaggio'], ['fine', 'Multe'], ['accessory', 'Accessori'], ['other', 'Altro'],
];
/** The groups of the spending: the two kinds of job, then the expenses. */
export const SPEND_GROUPS = [['ordinary', 'Manutenzione ordinaria'], ['extraordinary', 'Manutenzione straordinaria'], ...EXPENSE_CATEGORIES];
export const SPEND_GROUP = Object.fromEntries(SPEND_GROUPS);

/** Which expense a paid deadline becomes. */
export const DEADLINE_EXPENSE = { inspection: 'inspection', tax: 'tax', insurance: 'insurance', tyresWinter: 'tyres', tyresSummer: 'tyres', roadside: 'insurance' };

/** The papers of a vehicle: the registration certificate first. */
export const DOCUMENT_KINDS = [['registration', 'Libretto'], ['ownership', 'Certificato di proprietà'], ['insurance', 'Polizza dell\'assicurazione'], ['other', 'Altro documento']];
export const DOCUMENT = Object.fromEntries(DOCUMENT_KINDS);

/** The fields of the technical sheet (the same keys as the server's specs.js). */
export const SPEC_LABELS = {
  engine: 'Motore', engineCode: 'Codice motore', displacement: 'Cilindrata', power: 'Potenza', torque: 'Coppia',
  gearbox: 'Cambio', drive: 'Trazione', consumption: 'Consumo', emissions: 'Emissioni', topSpeed: 'Velocità massima',
  acceleration: '0-100 km/h', weight: 'Massa', dimensions: 'Dimensioni', tank: 'Serbatoio', range: 'Autonomia',
  oil: 'Olio motore', coolant: 'Liquido refrigerante', tyres: 'Pneumatici', pressure: 'Pressione gomme', battery: 'Batteria 12 V',
  sparkPlugs: 'Candele', timing: 'Distribuzione', serviceInterval: 'Intervallo tagliando', production: 'Anni di produzione',
};

// ---------- the plan a new vehicle starts with ----------

/**
 * Typical intervals [key, km, months] for a vehicle, to be checked against its booklet. A car on
 * petrol: service every 15,000 km or a year, the timing belt at 120,000 km or 5 years… Oil and oil
 * filter are not on it: the service (tagliando) includes them (INCLUDES); whoever changes the oil
 * more often adds the item.
 */
export function defaultPlan(kind, fuel) {
  const electric = fuel === 'electric';
  if (kind === 'moto' || kind === 'scooter') {
    if (electric) return [['service', 10000, 12], ['brakeFluid', null, 24], ['brakePads', 15000, null], ['tyres', 12000, 48]];
    if (kind === 'scooter') {
      return [['service', 5000, 12], ['airFilter', 10000, 24], ['sparkPlugs', 10000, 24], ['cvtBelt', 15000, 24],
        ['rollers', 15000, null], ['brakeFluid', null, 24], ['brakePads', 10000, null], ['tyres', 10000, 48]];
    }
    return [['service', 6000, 12], ['airFilter', 12000, 24], ['sparkPlugs', 12000, 24],
      ['brakeFluid', null, 24], ['brakePads', 15000, null], ['chain', 20000, null], ['coolant', null, 36], ['tyres', 12000, 48], ['valves', 24000, null]];
  }
  if (electric) {
    return [['service', 30000, 24], ['cabinFilter', 15000, 12], ['brakeFluid', null, 24], ['brakePads', 60000, null], ['tyres', 40000, 60],
      ['battery', null, 60], ['aircon', null, 24]];
  }
  const plan = [['service', 15000, 12], ['airFilter', 30000, 24], ['cabinFilter', 15000, 12]];
  if (fuel === 'diesel') plan.push(['fuelFilter', 30000, 24]);
  else plan.push(['sparkPlugs', 60000, 48]);
  if (fuel === 'lpg' || fuel === 'cng') plan.push(['gasFilter', 20000, 12]);
  plan.push(['timingBelt', 120000, 60], ['brakeFluid', null, 24], ['brakePads', 40000, null], ['coolant', null, 48], ['tyres', 40000, 60], ['battery', null, 60]);
  return plan;
}

/**
 * Typical intervals [km, months] of the items a plan does not start with. The repairs done when
 * something breaks (turbo, alternator, wheel bearings…) have none.
 */
const TYPICAL = {
  airFilter: [30000, 24], cabinFilter: [15000, 12], fuelFilter: [30000, 24], sparkPlugs: [60000, 48], glowPlugs: [100000, null],
  timingBelt: [120000, 60], auxBelt: [90000, 60], waterPump: [120000, 60], coolant: [null, 48], brakeFluid: [null, 24],
  brakePads: [40000, null], brakeDiscs: [80000, null], tyres: [40000, 60], alignment: [30000, 24], shocks: [100000, null],
  gearboxOil: [60000, 48], frontDiffOil: [60000, 48], transferOil: [60000, 48], rearDiffOil: [60000, 48],
  clutch: [150000, null], battery: [null, 60], aircon: [null, 24], wipers: [null, 12],
  chain: [20000, null], cvtBelt: [15000, 24], rollers: [15000, null], forkOil: [30000, 36], valves: [24000, null],
  dpf: [150000, null], gasFilter: [20000, 12],
};

/**
 * The typical interval [km, months] of one item on a vehicle, or null when there is none (bulbs,
 * AdBlue): the one of its typical plan, else a general one. Oil and oil filter follow the service.
 * It is what a new plan entry starts with; the booklet of the vehicle has the last word.
 */
export function typicalInterval(kind, fuel, item) {
  const plan = defaultPlan(kind, fuel);
  const entry = plan.find(([key]) => key === (item === 'oil' || item === 'oilFilter' ? 'service' : item));
  if (entry) return [entry[1], entry[2]];
  return TYPICAL[item] ?? null;
}

// ---------- days ----------

const pad = (n) => String(n).padStart(2, '0');

/** A day as the app writes it: 2026-12-22, in local time. */
export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "YYYY-MM-DD" of a day that exists (not 30 February). */
export function isDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Days from a to b (b later: positive), whatever the hour and the summer time. */
export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The same day n months later; the 31st becomes the last day of a shorter month. */
export function addMonths(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const month = m - 1 + n;
  const year = y + Math.floor(month / 12);
  const mm = ((month % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, mm + 1, 0)).getUTCDate();
  return `${year}-${pad(mm + 1)}-${pad(Math.min(d, last))}`;
}

const up = (id) => String(id ?? '').toUpperCase();
const sameVehicle = (record, vehicle) => up(record.vehicle) === up(vehicle.id ?? vehicle);

// ---------- kilometres ----------

/** What the odometer said and when: the start, the readings, the jobs with their km. Oldest first. */
export function odometer(vehicle, readings = [], jobs = []) {
  const points = [];
  if (Number.isFinite(vehicle.startKm) && isDay(vehicle.startDay)) points.push({ day: vehicle.startDay, km: vehicle.startKm });
  for (const r of readings) if (sameVehicle(r, vehicle) && Number.isFinite(r.km) && isDay(r.day)) points.push({ day: r.day, km: r.km });
  for (const j of jobs) if (sameVehicle(j, vehicle) && Number.isFinite(j.km) && isDay(j.day)) points.push({ day: j.day, km: j.km });
  return points.sort((a, b) => a.day.localeCompare(b.day) || a.km - b.km);
}

/** The highest km known. */
export function currentKm(vehicle, readings = [], jobs = []) {
  const all = odometer(vehicle, readings, jobs).map((p) => p.km);
  if (Number.isFinite(vehicle.startKm)) all.push(vehicle.startKm);
  return all.length ? Math.max(...all) : null;
}

/** The day of the last reading or job: how fresh the km are. */
export function lastReadingDay(vehicle, readings = [], jobs = []) {
  const points = odometer(vehicle, readings, jobs);
  return points.length ? points[points.length - 1].day : null;
}

/**
 * Km a day, from the last year of readings (or all of them, when the year has too few): null
 * until there are two readings at least two weeks apart.
 */
export function kmPerDay(vehicle, readings = [], jobs = []) {
  const points = odometer(vehicle, readings, jobs);
  if (points.length < 2) return null;
  const last = points.reduce((a, b) => (b.day > a.day || (b.day === a.day && b.km > a.km) ? b : a));
  const yearAgo = addDays(last.day, -365);
  const recent = points.filter((p) => p.day >= yearAgo);
  let first = recent[0];
  if (daysBetween(first.day, last.day) < 30) first = points[0];
  const days = daysBetween(first.day, last.day);
  if (days < 14) return null;
  const rate = (last.km - first.km) / days;
  return rate > 0 && rate < 3000 ? rate : null;
}

// ---------- the plan ----------

/** What a plan entry is called in a job: its kind, or its own id when it is one of the user's. */
export function taskKey(task) {
  return task.kind === 'custom' ? up(task.id) : task.kind;
}

export function taskName(task) {
  return task.name?.trim() || ITEM[task.kind] || 'Manutenzione';
}

function jobHas(job, key) {
  return (job.items ?? []).some((i) => (key.includes('-') ? up(i) === key : i === key));
}

/**
 * When the entry was last done: the newest job with it; or the day and km written in the entry
 * (when newer than the jobs); or, with neither, the day the vehicle was added (`assumed`: a guess
 * to be replaced by entering the old jobs in the history).
 */
export function lastDone(task, jobs = [], vehicle = null) {
  const key = taskKey(task);
  let best = null;
  for (const job of jobs) {
    if (!sameVehicle(job, { id: task.vehicle }) || !isDay(job.day) || !jobHas(job, key)) continue;
    if (!best || job.day > best.day || (job.day === best.day && (job.km ?? -1) > (best.km ?? -1))) best = job;
  }
  const written = isDay(task.lastDay) || Number.isFinite(task.lastKm)
    ? { day: isDay(task.lastDay) ? task.lastDay : null, km: Number.isFinite(task.lastKm) ? task.lastKm : null, job: null, assumed: false }
    : null;
  if (best && (!written?.day || best.day >= written.day)) {
    return { day: best.day, km: Number.isFinite(best.km) ? best.km : null, job: best.id, assumed: false };
  }
  if (written) return written;
  if (vehicle && (isDay(vehicle.startDay) || Number.isFinite(vehicle.startKm))) {
    return { day: isDay(vehicle.startDay) ? vehicle.startDay : null, km: Number.isFinite(vehicle.startKm) ? vehicle.startKm : null, job: null, assumed: true };
  }
  return null;
}

/** How near a plan entry is: by km and by time, whichever comes first. */
export function taskState(task, { jobs = [], km = null, rate = null, today = dayKey(), vehicle = null } = {}) {
  const last = lastDone(task, jobs, vehicle);
  const everyKm = Number.isFinite(task.everyKm) && task.everyKm > 0 ? task.everyKm : null;
  const everyMonths = Number.isFinite(task.everyMonths) && task.everyMonths > 0 ? task.everyMonths : null;
  const dueKm = everyKm && Number.isFinite(last?.km) ? last.km + everyKm : null;
  const dueDay = everyMonths && last?.day ? addMonths(last.day, everyMonths) : null;
  const kmLeft = dueKm !== null && Number.isFinite(km) ? dueKm - km : null;
  const daysLeft = dueDay ? daysBetween(today, dueDay) : null;
  // When the km will be reached at the usual pace.
  const kmDays = kmLeft !== null && kmLeft > 0 && rate ? Math.ceil(kmLeft / rate) : null;
  const predicted = kmDays !== null ? addDays(today, kmDays) : null;
  const soonKm = everyKm ? Math.min(1500, Math.max(300, Math.round(everyKm * 0.1))) : 0;
  let status = 'ok';
  if (task.paused) status = 'paused';
  else if (dueKm === null && dueDay === null) status = 'unknown';
  else if ((kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft < 0)) status = 'overdue';
  else if ((kmLeft !== null && kmLeft <= soonKm) || (daysLeft !== null && daysLeft <= 30) || (kmDays !== null && kmDays <= 30)) status = 'soon';
  // How much of the interval is used: the larger of the two.
  const parts = [];
  if (everyKm && Number.isFinite(last?.km) && Number.isFinite(km)) parts.push((km - last.km) / everyKm);
  if (dueDay && last?.day) parts.push(daysBetween(last.day, today) / Math.max(1, daysBetween(last.day, dueDay)));
  const used = parts.length ? Math.max(0, Math.max(...parts)) : null;
  // The day it is expected, the earlier of the two.
  const when = [dueDay, predicted].filter(Boolean).sort()[0] ?? null;
  return { last, dueKm, dueDay, kmLeft, daysLeft, predicted, when, status, used };
}

export function deadlineName(deadline) {
  return deadline.name?.trim() || DEADLINE[deadline.kind]?.name || 'Scadenza';
}

export function deadlineState(deadline, today = dayKey()) {
  if (deadline.done) return { daysLeft: null, status: 'done' };
  if (!isDay(deadline.due)) return { daysLeft: null, status: 'unknown' };
  const daysLeft = daysBetween(today, deadline.due);
  const remind = Number.isFinite(deadline.remindDays) ? deadline.remindDays : 30;
  return { daysLeft, status: daysLeft < 0 ? 'overdue' : daysLeft <= remind ? 'soon' : 'ok' };
}

/** The next due day of a deadline paid or done today: one period after the old one. */
export function nextDue(deadline) {
  return Number.isFinite(deadline.everyMonths) && deadline.everyMonths > 0 && isDay(deadline.due) ? addMonths(deadline.due, deadline.everyMonths) : null;
}

const RANK = { overdue: 0, soon: 1, ok: 2, unknown: 3, paused: 4, done: 5 };

/**
 * Everything to do on the vehicles, the nearest first: plan entries and deadlines together.
 * Each entry: { type: 'task' | 'deadline', record, vehicle, state, days } (days: how far, by the earlier of km and time).
 */
export function agenda({ vehicles = [], tasks = [], deadlines = [], jobs = [], readings = [] }, today = dayKey()) {
  const out = [];
  for (const vehicle of vehicles) {
    if (vehicle.archived) continue;
    const km = currentKm(vehicle, readings, jobs);
    const rate = kmPerDay(vehicle, readings, jobs);
    for (const task of tasks) {
      if (!sameVehicle(task, vehicle) || task.paused) continue;
      const state = taskState(task, { jobs, km, rate, today, vehicle });
      if (state.status === 'unknown') continue;
      out.push({ type: 'task', record: task, vehicle, state, days: state.when ? daysBetween(today, state.when) : null });
    }
    for (const deadline of deadlines) {
      if (!sameVehicle(deadline, vehicle) || deadline.done) continue;
      const state = deadlineState(deadline, today);
      if (state.status === 'unknown') continue;
      out.push({ type: 'deadline', record: deadline, vehicle, state, days: state.daysLeft });
    }
  }
  const far = (e) => (e.days ?? (e.state.kmLeft ?? 1e9) / 50);
  return out.sort((a, b) => RANK[a.state.status] - RANK[b.state.status] || far(a) - far(b));
}

/** The plan entry shown big on a vehicle: the service when there is one, else the nearest. */
export function headline(vehicle, data, today = dayKey()) {
  const mine = agenda({ ...data, vehicles: [vehicle] }, today).filter((e) => e.type === 'task');
  return mine.find((e) => e.record.kind === 'service') ?? mine[0] ?? null;
}

// ---------- spending ----------

/** Every cost with its day, group and vehicle: jobs by their kind, expenses by their category. */
export function costs({ jobs = [], expenses = [] }) {
  const out = [];
  for (const j of jobs) {
    if (Number.isFinite(j.cost) && j.cost > 0 && isDay(j.day)) out.push({ day: j.day, amount: j.cost, group: j.type === 'extraordinary' ? 'extraordinary' : 'ordinary', vehicle: up(j.vehicle), record: j, type: 'job' });
  }
  for (const e of expenses) {
    if (Number.isFinite(e.amount) && e.amount > 0 && isDay(e.day)) out.push({ day: e.day, amount: e.amount, group: SPEND_GROUP[e.category] ? e.category : 'other', vehicle: up(e.vehicle), record: e, type: 'expense' });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day));
}

/** Totals of a list of costs: in all, by group (largest first), by vehicle. */
export function totals(list) {
  const byGroup = {};
  const byVehicle = {};
  let all = 0;
  for (const c of list) {
    all += c.amount;
    byGroup[c.group] = (byGroup[c.group] ?? 0) + c.amount;
    byVehicle[c.vehicle] = (byVehicle[c.vehicle] ?? 0) + c.amount;
  }
  return { all, groups: Object.entries(byGroup).sort((a, b) => b[1] - a[1]), byVehicle };
}

/** The last `n` months (oldest first) with what was spent in each: [{ month: '2026-12', amount }]. */
export function monthly(list, today = dayKey(), n = 12) {
  const months = [];
  const [y, m] = today.split('-').map(Number);
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push({ month: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`, amount: 0 });
  }
  const index = Object.fromEntries(months.map((x, i) => [x.month, i]));
  for (const c of list) {
    const i = index[c.day.slice(0, 7)];
    if (i !== undefined) months[i].amount += c.amount;
  }
  return months;
}

/** Cost of a km over the last year: what was spent in it over the km driven, or null. */
export function costPerKm(list, rate, today = dayKey()) {
  if (!rate) return null;
  const from = addDays(today, -365);
  const spent = list.filter((c) => c.day > from && c.day <= today).reduce((s, c) => s + c.amount, 0);
  return spent > 0 ? spent / (rate * 365) : null;
}

/**
 * The next inspection (revisione) from the day of registration: in Italy the first after four
 * years, then every two (the end of that month is the deadline; the same day is close enough).
 */
export function nextInspection(registered, today = dayKey()) {
  if (!isDay(registered)) return null;
  let due = addMonths(registered, 48);
  while (due < today) due = addMonths(due, 24);
  return due;
}
