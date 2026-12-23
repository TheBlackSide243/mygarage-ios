// MyGarage on the computer: the same garage as the iPhone app, from the server on the NAS.
// No libraries but a tiny QR maker (qr.mjs); the page is built with DOM calls only (never innerHTML with data).

import { generate as makeQR } from './qr.mjs';
import {
  VEHICLE_KINDS, FUELS, ITEMS, ITEM, INCLUDES, JOB_TYPES, DEADLINE_KINDS, DEADLINE, EXPENSE_CATEGORIES, SPEND_GROUP,
  DEADLINE_EXPENSE, SPEC_LABELS, DOCUMENT_KINDS, DOCUMENT, defaultPlan, typicalInterval, dayKey, isDay, daysBetween, addMonths, currentKm, kmPerDay, lastReadingDay,
  odometer, taskKey, taskName, taskState, deadlineName, deadlineState, nextDue, agenda, headline, costs, totals, monthly,
  costPerKm, nextInspection,
} from './logic.mjs';

const KINDS = ['vehicles', 'tasks', 'jobs', 'deadlines', 'expenses', 'readings'];
const VEHICLE_KIND = Object.fromEntries(VEHICLE_KINDS);
const FUEL = Object.fromEntries(FUELS);
const JOB_TYPE = Object.fromEntries(JOB_TYPES);
const EXPENSE = Object.fromEntries(EXPENSE_CATEGORIES);

const state = {
  status: null, vehicles: [], tasks: [], jobs: [], deadlines: [], expenses: [], readings: [], files: new Set(),
  tab: localStorage.getItem('mg-tab') || 'garage',
  vehicle: localStorage.getItem('mg-vehicle') || null,
  user: '', sweep: true,
  // The history: which vehicle, which kind of job, what is searched.
  history: { vehicle: null, type: null, query: '' },
  // The spending: the last 12 months, this year or everything.
  period: 'months',
  specsBusy: null, specsError: '',
};

// ---------- helpers ----------

// Line icons drawn for MyGarage (24×24, stroke).
const ICONS = {
  car: '<path d="M4.5 12 6.6 7a2 2 0 0 1 1.8-1.2h7.2A2 2 0 0 1 17.4 7l2.1 5"/><path d="M3.5 12.5a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1V17a1 1 0 0 1-1 1H18v1.5h-2.5V18h-7v1.5H6V18H4.5a1 1 0 0 1-1-1Z"/><path d="M6.5 15h1.5M16 15h1.5"/>',
  moto: '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16 9 9.5h5l4.5 6.5M9 9.5 7.5 7H5M14 9.5l1.5-3H18M10.5 16h4"/>',
  van: '<path d="M3.5 6.5h11v10h-11ZM14.5 9.5h3.2l2.8 3.2v3.8h-6"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  wrench: '<path d="M15 4a4.6 4.6 0 0 0-4.4 6L4.4 16.2a2.2 2.2 0 0 0 3.1 3.1l6.2-6.2A4.6 4.6 0 0 0 20 8.9l-2.9 2.9-2.6-.8-.8-2.6L16.6 5.5A4.6 4.6 0 0 0 15 4Z"/>',
  gauge: '<path d="M4.3 17.5a8.5 8.5 0 1 1 15.4 0"/><path d="m12 13.5 4-4.5"/><circle cx="12" cy="13.5" r="1.3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9M12 8v4.5l3 2"/>',
  chart: '<path d="M4 20.5h16"/><rect x="5.5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="6" width="3" height="12" rx="1"/><rect x="15.5" y="13.5" width="3" height="4.5" rx="1"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>',
  logout: '<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  fingerprint: '<path d="M7.5 19.5c1-2 1.5-4.2 1.5-6.5a3 3 0 0 1 6 0c0 1.2-.1 2.4-.3 3.5"/><path d="M12 13c0 3-.7 5.7-2 8"/><path d="M5 16.5c.6-1.2 1-2.3 1-3.5a6 6 0 0 1 10.2-4.3"/><path d="M18.2 11c.2.6.3 1.3.3 2 0 2.5-.4 4.8-1.2 7"/><path d="M4.5 9.5A8.5 8.5 0 0 1 12 4.5c2 0 3.8.7 5.3 1.8"/>',
  sparkles: '<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6Z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7Z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  devices: '<rect x="3" y="4.5" width="13" height="10" rx="1.5"/><path d="M6.5 18.5h6"/><rect x="17" y="8.5" width="4.5" height="11" rx="1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 2-2 0-1.7 1-2.5 2.5-2.5H18a2.5 2.5 0 0 0 2.5-2.5c0-5.5-3.8-10-8.5-10Z"/><circle cx="8" cy="11" r="1"/><circle cx="11.5" cy="7.5" r="1"/><circle cx="16" cy="9.5" r="1"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  right: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  photo: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 4.8-4.3a1.5 1.5 0 0 1 2 0L14 15.5l1.7-1.5a1.5 1.5 0 0 1 2 0l2.8 2.6"/>',
  file: '<path d="M7 3.5h7l4.5 4.5v12.5h-11.5Z"/><path d="M14 3.5V8h4.5M9.5 13h5M9.5 16.5h5"/>',
  receipt: '<path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3Z"/><path d="M9 8h6M9 11.5h6M9 15h3"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4Z"/><path d="M12 10v4.5M12 17.3v.2"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6Z"/>',
  edit: '<path d="M4.5 19.5h4l10-10-4-4-10 10Z"/><path d="m13 7 4 4"/>',
  doc: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/>',
  camera: '<path d="M4.5 8.5h3L9 6h6l1.5 2.5h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.3"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5S9.4 5.9 12 3.5Z"/>',
  book: '<path d="M5 4.5h10.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3Z"/><path d="M5 17a3 3 0 0 1 3-3h10.5M9 8.5h5.5"/>',
};
const SVG = 'http://www.w3.org/2000/svg';

function icon(name, cls = '') {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('class', `i ${cls}`.trim());
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = ICONS[name] ?? '';
  return el;
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/** Puts the children in an element, skipping the empty ones (replaceChildren would write "null"). */
function fill(el, ...children) {
  el.replaceChildren(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/** Adds the children to an element, skipping the empty ones. */
function addTo(el, ...children) {
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/** The title of a page, a line under it and its buttons on the right. */
function pageHead(title, subtitle, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, title), subtitle ? h('p', {}, subtitle) : null),
    actions.flat().filter(Boolean).length ? h('div', { class: 'actions' }, actions) : null);
}

/** A block: a title, a line that says what it is for, its buttons on the right, and the rows on one rounded card. */
function block(title, text, actions, ...content) {
  return h('section', { class: 'block' },
    h('div', { class: 'block-head' },
      h('div', { class: 'grow' }, h('h2', {}, title), text ? h('p', {}, text) : null),
      actions),
    h('div', { class: 'group' }, content));
}

/** A block with free content (text, tiles, a form) in place of rows. */
function section(title, text, ...content) {
  return sectionWith(title, text, null, ...content);
}

/** The same with buttons on the right of the title. */
function sectionWith(title, text, actions, ...content) {
  const el = block(title, text, actions, ...content);
  el.lastChild.classList.add('pad');
  return el;
}

function emptyState(symbol, title, text, ...actions) {
  return h('div', { class: 'empty' }, h('div', { class: 'big' }, icon(symbol)), h('h2', {}, title), text ? h('p', {}, text) : null,
    actions.length ? h('div', { class: 'row center', style: 'margin-top:14px' }, actions) : null);
}

function field(label, control, ...rest) {
  return h('label', { class: 'field' }, label, control, ...rest);
}

const up = (id) => String(id ?? '').toUpperCase();
const same = (a, b) => up(a) === up(b);

function uuid() {
  return crypto.randomUUID().toUpperCase();
}

function toast(text, ms = 2600) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), ms);
}

// 'always': in italiano Intl non mette il punto nei numeri di 4 cifre (2800 invece di 2.800).
const NUMBER = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });
const EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });

function kmText(km) {
  return Number.isFinite(km) ? `${NUMBER.format(km)} km` : '—';
}

function money(value) {
  return Number.isFinite(value) ? EURO.format(value) : '—';
}

/** A day written for people: 22 dic 2026. */
function dayText(day, long = false) {
  if (!isDay(day)) return '—';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('it-IT', long ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

function monthText(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'short' });
}

/** How far a day is, in words: oggi, tra 5 giorni, tra 3 mesi, scaduto da 2 giorni. */
function inDays(days) {
  if (days === null || days === undefined) return '';
  if (days === 0) return 'oggi';
  if (days === 1) return 'domani';
  if (days === -1) return 'ieri';
  const n = Math.abs(days);
  const amount = n < 45 ? `${n} giorni` : n < 548 ? `${Math.round(n / 30.4)} mesi` : `${(n / 365).toFixed(1).replace('.', ',')} anni`;
  return days > 0 ? `tra ${amount}` : `${amount} fa`;
}

/** A number typed by hand: 120.000, 120 000 or 120000 → 120000; empty → null. */
function readInt(text) {
  const clean = String(text ?? '').replace(/[\s.']/g, '');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
}

/** A price typed by hand (49,90 or 1.249,00) as a number; empty → null. */
function readMoney(text) {
  const raw = String(text ?? '').trim().replace(/\s|€/g, '');
  if (!raw) return null;
  const value = Number(raw.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : NaN;
}

function moneyInput(value) {
  return Number.isFinite(value) ? (Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',')) : '';
}

function intInput(value) {
  return Number.isFinite(value) ? NUMBER.format(value) : '';
}

async function api(method, path, body, raw) {
  const ask = () => fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'x-mygarage': 'web',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(raw ? { 'content-type': raw.type || 'application/octet-stream' } : {}),
    },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  let res = await ask();
  // 408: a proxy in front of the server gave up receiving the request, so the server never had it:
  // once more is safe and usually goes through.
  if (res.status === 408) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    res = await ask();
  }
  const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null;
  if (res.status === 401 && data?.error === 'Accedi prima.') {
    state.status = { ...state.status, signedIn: false };
    render();
  }
  if (!res.ok) throw new Error(data?.error ?? `Errore ${res.status}`);
  // A slow answer (the AI) starts with 200 before the server knows how it ends: a failure then
  // comes in the body.
  if (data?.late === true && typeof data.error === 'string') throw new Error(data.error);
  return data;
}

// ---------- the records ----------

const vehicleByID = (id) => state.vehicles.find((v) => same(v.id, id));
const of = (kind, vehicle) => state[kind].filter((r) => same(r.vehicle, vehicle.id));
const data = () => ({ vehicles: state.vehicles, tasks: state.tasks, deadlines: state.deadlines, jobs: state.jobs, readings: state.readings, expenses: state.expenses });
const activeVehicles = () => state.vehicles.filter((v) => !v.archived).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'it'));

function vehicleName(v) {
  return v?.name?.trim() || [v?.make, v?.model].filter(Boolean).join(' ') || 'Veicolo';
}

function vehicleLine(v) {
  return [v.make, v.model, v.version, v.year].filter(Boolean).join(' ');
}

// What the title leaves out: under a name of its own the whole line, under make and model only
// version and year.
function vehicleDetail(v) {
  if (v.name?.trim() || !(v.make || v.model)) return vehicleLine(v);
  return [v.version, v.year].filter(Boolean).join(' · ');
}

function kindIcon(kind) {
  return kind === 'moto' || kind === 'scooter' ? 'moto' : kind === 'van' || kind === 'camper' ? 'van' : 'car';
}

function fileURL(file) {
  return `/api/files/${up(file.id)}.${file.type}`;
}

/** Saves one record and keeps the copy the server answered. */
async function put(kind, record) {
  const saved = await api('PUT', `${kind}/${record.id}`, record);
  const i = state[kind].findIndex((r) => same(r.id, saved.id));
  if (i >= 0) state[kind][i] = saved;
  else state[kind].push(saved);
  return saved;
}

async function remove(kind, id) {
  await api('DELETE', `${kind}/${id}`);
  state[kind] = state[kind].filter((r) => !same(r.id, id));
  if (kind === 'vehicles') for (const k of KINDS.slice(1)) state[k] = state[k].filter((r) => !same(r.vehicle, id));
}

/** A photo made small (2000 px, JPEG) or a PDF as it is, sent to the server; the file record back. */
async function upload(file) {
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  let blob = file;
  if (!pdf) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  }
  if (blob.size > 40 * 1024 * 1024) throw new Error('Il file è troppo grande (più di 40 MB).');
  const record = { id: uuid(), type: pdf ? 'pdf' : 'jpg', name: file.name.slice(0, 120) };
  await api('PUT', `files/${record.id}.${record.type}`, undefined, new Blob([blob], { type: pdf ? 'application/pdf' : 'image/jpeg' }));
  state.files.add(`${record.id}.${record.type}`);
  return record;
}

/** Facts of one vehicle: km now, pace, plan with states, deadlines with states. */
function facts(vehicle, today = dayKey()) {
  const km = currentKm(vehicle, state.readings, state.jobs);
  const rate = kmPerDay(vehicle, state.readings, state.jobs);
  const plan = of('tasks', vehicle).map((task) => ({ task, state: taskState(task, { jobs: state.jobs, km, rate, today, vehicle }) }));
  const RANK = { overdue: 0, soon: 1, ok: 2, unknown: 3, paused: 4 };
  plan.sort((a, b) => RANK[a.state.status] - RANK[b.state.status] || (a.state.when ?? '9').localeCompare(b.state.when ?? '9') || taskName(a.task).localeCompare(taskName(b.task)));
  const dues = of('deadlines', vehicle).map((d) => ({ deadline: d, state: deadlineState(d, today) }))
    .sort((a, b) => (a.deadline.done - b.deadline.done) || (a.deadline.due ?? '9').localeCompare(b.deadline.due ?? '9'));
  return { km, rate, plan, dues, lastDay: lastReadingDay(vehicle, state.readings, state.jobs) };
}

const STATUS = { overdue: 'Scaduto', soon: 'Presto', ok: 'In regola', unknown: 'Da impostare', paused: 'In pausa', done: 'Fatto' };

function pill(status, text = STATUS[status]) {
  return h('span', { class: `tag ${status}` }, text);
}

/** What a plan entry says in one line: "tra 2.300 km · marzo 2027" or "scaduto da 1.200 km". */
function dueLine(s) {
  const parts = [];
  if (s.kmLeft !== null) parts.push(s.kmLeft > 0 ? `tra ${kmText(s.kmLeft)}` : `${kmText(-s.kmLeft)} di ritardo`);
  if (s.dueDay) parts.push(s.daysLeft < 0 ? `scaduto il ${dayText(s.dueDay)}` : `entro il ${dayText(s.dueDay)}`);
  else if (s.predicted) parts.push(`verso il ${dayText(s.predicted)}`);
  return parts.join(' · ');
}

/** A length of time as a number and its unit: 41 giorni, 7 mesi, 1,5 anni. */
function amount(days) {
  const n = Math.abs(days);
  if (n < 45) return [String(n), n === 1 ? 'giorno' : 'giorni'];
  if (n < 548) {
    const months = Math.round(n / 30.4);
    return [String(months), months === 1 ? 'mese' : 'mesi'];
  }
  return [(n / 365).toFixed(1).replace('.', ','), 'anni'];
}

function monthYear(day) {
  const [y, m] = day.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
}

// ---------- drawings ----------
// Built from numbers only: the words of the garage never go through innerHTML.

function svgEl(viewBox, cls, markup) {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('class', cls);
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = markup;
  return el;
}

/** A point on a circle; 0° is up, clockwise. */
function pt(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [(cx + r * Math.cos(a)).toFixed(2), (cy + r * Math.sin(a)).toFixed(2)];
}

function arc(cx, cy, r, from, to) {
  const [x0, y0] = pt(cx, cy, r, from);
  const [x1, y1] = pt(cx, cy, r, to);
  return `M${x0} ${y0}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

/** A small ring: how much of an interval is used, in the color of its state. */
function ring(used, status = 'ok') {
  const u = Number.isFinite(used) ? Math.min(1, Math.max(0, used)) : 0;
  return svgEl('0 0 36 36', `ring ${status}`, `<path class="track" d="${arc(18, 18, 14, -135, 135)}"/>${u > 0.01 ? `<path class="val" d="${arc(18, 18, 14, -135, -135 + 270 * u)}"/>` : ''}`);
}

/** An Italian plate, with the spaces of the real ones: FX 482 KM, AB 12345. */
function plate(text, cls = '') {
  const raw = String(text ?? '').toUpperCase().replace(/\s+/g, '');
  const spaced = raw.replace(/^([A-Z]{2})(\d{3})([A-Z]{2})$/, '$1 $2 $3').replace(/^([A-Z]{2})(\d{5})$/, '$1 $2');
  return h('span', { class: `plate ${cls}`.trim() }, h('span', {}, spaced));
}

// The steps of the instrument: [between two numbers, between two marks].
const KM_STEPS = [[1000, 200], [2000, 500], [5000, 1000], [10000, 2000], [20000, 5000], [50000, 10000], [100000, 20000], [200000, 50000]];
const MONTH_STEPS = [[1, 0.5], [2, 1], [3, 1], [6, 2], [12, 3], [24, 6], [60, 12]];
const steps = (max, list) => list.find(([major]) => max / major <= 6) ?? list.at(-1);

/** Whether the next service is counted by time (no km limit, the date already passed, or the date comes first). */
function countedByTime(s) {
  const lateByTime = s.daysLeft !== null && s.daysLeft < 0 && !(s.kmLeft !== null && s.kmLeft <= 0);
  return s.daysLeft !== null && (s.kmLeft === null || lateByTime || Boolean(s.dueDay && s.predicted && s.dueDay < s.predicted && s.kmLeft > 0));
}

/**
 * The instrument of a plan entry: the km (or the months) since it was last done, on a scale that
 * goes a fifth past the limit; amber before the limit, red after it.
 */
function gaugeOf(entry) {
  const s = entry.state;
  const task = entry.record;
  if (countedByTime(s) && task.everyMonths > 0) {
    const due = task.everyMonths;
    const perMonth = (s.last?.day ? daysBetween(s.last.day, s.dueDay) : due * 30.44) / due;
    const max = due * 1.2;
    const [major, minor] = steps(max, MONTH_STEPS);
    return { max, due, soon: Math.max(0, due - 30 / perMonth), value: Math.max(0, due - s.daysLeft / perMonth), major, minor, unit: 'mesi', div: 1 };
  }
  if (s.kmLeft !== null && task.everyKm > 0) {
    const due = task.everyKm;
    const max = due * 1.2;
    const [major, minor] = steps(max, KM_STEPS);
    return { max, due, soon: due - Math.min(1500, Math.max(300, Math.round(due * 0.1))), value: Math.max(0, due - s.kmLeft), major, minor, unit: 'km × 1000', div: 1000 };
  }
  return null;
}

/** Half a dial with its marks, its numbers and the needle; `sweep` makes the needle rise from zero. */
function dial(g, sweep) {
  const ang = (v) => -90 + (Math.min(v, g.max) / g.max) * 180;
  let s = `<path class="arc" d="${arc(100, 100, 90, -90, 90)}"/><path class="zone-soon" d="${arc(100, 100, 90, ang(g.soon), ang(g.due))}"/><path class="zone-over" d="${arc(100, 100, 90, ang(g.due), 90)}"/>`;
  const each = Math.round(g.major / g.minor);
  for (let i = 0; i * g.minor <= g.max + 1e-9; i += 1) {
    const v = i * g.minor;
    const major = i % each === 0;
    const [x0, y0] = pt(100, 100, major ? 73 : 79, ang(v));
    const [x1, y1] = pt(100, 100, 86, ang(v));
    s += `<line class="tick${major ? ' major' : ''}${v > g.due ? ' over' : ''}" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"/>`;
    if (major) {
      const [x, y] = pt(100, 100, 59, ang(v));
      s += `<text x="${x}" y="${y}">${String(Math.round((v / g.div) * 10) / 10).replace('.', ',')}</text>`;
    }
  }
  s += `<text class="unit" x="100" y="70">${g.unit}</text><path class="needle" d="M97.4 106 99.4 22h1.2L102.6 106Z"/><circle class="hub" cx="100" cy="100" r="9.5"/><circle class="pin" cx="100" cy="100" r="3"/>`;
  const el = svgEl('0 0 200 112', `dial${sweep ? ' sweep' : ''}`, s);
  el.querySelector('.needle').style.setProperty('--a', `${ang(g.value).toFixed(1)}deg`);
  return el;
}

// The vehicle drawn in a garage, for the ones without a photo: a car, a motorbike or a van.
const WHEEL = (x, y = 118, r = 26.5) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#09090a"/><circle r="${(r * 0.7).toFixed(1)}" fill="url(#mg-rim)"/>${[0, 72, 144, 216, 288].map((a) => `<path d="M-2.6 -${(r * 0.66).toFixed(1)}h5.2L1.6 -4h-3.2Z" fill="#1a1c20" transform="rotate(${a})"/>`).join('')}<circle r="4.6" fill="#101114"/><circle r="${r}" fill="none" stroke="#000" stroke-width="2"/></g>`;
const ART = {
  car: `<path d="M20 118C18 100 20 86 27 76L40 60C52 42 70 26 96 21C135 13 186 13 212 20C240 29 262 47 280 62C320 64 350 72 368 84C378 92 382 104 381 118L378 128H335.3A31 31 0 1 0 276.7 128H115.3A31 31 0 1 0 56.7 128H24C21 126 20 122 20 118Z" fill="url(#mg-car)"/>
    <path d="M54 60C63 46 78 33 98 28C136 22 180 22 206 26C226 32 246 46 262 60Z" fill="url(#mg-glass)"/><rect x="147" y="23" width="6" height="38" fill="#0c2233"/><path d="M92 30 84 60" stroke="#0c2233" stroke-width="5"/>
    <path d="M30 70C120 62 230 62 300 66C330 68 352 74 366 84" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.4"/>
    <path d="M150 62V124M236 64V124" stroke="#061019" stroke-opacity=".6" stroke-width="1.2" fill="none"/><path d="M120 76h14M206 76h14" stroke="#061019" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M256 58l12-3 3 6-13 2Z" fill="#12344d"/><path d="M350 79C360 80 368 84 373 91L356 91Z" fill="#eaf5ff"/><path d="M21 80 31 73 33 86 21 90Z" fill="#ff3b30"/>
    <path d="M24 128H378" stroke="#040608" stroke-width="5"/>${WHEEL(86)}${WHEEL(306)}`,
  van: `<path d="M18 118V34C18 24 24 18 34 18H246C258 18 266 22 274 32L300 66C330 68 356 74 370 84C378 90 382 102 381 118L378 128H331.3A31 31 0 1 0 272.7 128H121.3A31 31 0 1 0 62.7 128H24C20 126 18 122 18 118Z" fill="url(#mg-van)"/>
    <path d="M226 30H257C262 30 266 32 269 36L292 66H226Z" fill="url(#mg-glass)"/>
    <path d="M216 22V124M128 22V124" stroke="#000" stroke-opacity=".3" stroke-width="1.4"/><path d="M22 74H300" stroke="#fff" stroke-opacity=".45" stroke-width="1.4"/>
    <path d="M194 80h14M234 80h14" stroke="#000" stroke-opacity=".55" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M282 64l12-3 3 6-13 2Z" fill="#3b4048"/><path d="M352 79C362 80 369 84 374 91L358 91Z" fill="#eaf5ff"/><path d="M18 58h7v24h-7Z" fill="#ff3b30"/>
    <path d="M22 128H378" stroke="#040608" stroke-width="5"/>${WHEEL(92)}${WHEEL(302)}`,
  moto: `${WHEEL(88, 114, 31)}${WHEEL(312, 114, 31)}
    <path d="M88 114 176 102" stroke="#2a2d33" stroke-width="8" stroke-linecap="round"/><path d="M112 76 152 84" stroke="#2a2d33" stroke-width="6" stroke-linecap="round"/>
    <path d="M182 110C150 118 106 118 62 108L64 98C106 106 150 104 182 98Z" fill="url(#mg-rim)"/>
    <path d="M156 82H240L252 120C228 128 186 128 166 120Z" fill="#1d1f24"/><path d="M172 92H232M176 102H238M180 112H242" stroke="#3a3d44" stroke-width="2.4"/>
    <path d="M268 60 312 114" stroke="#c9cdd4" stroke-width="6.5" stroke-linecap="round"/><path d="M276 92A37 37 0 0 1 346 100" fill="none" stroke="url(#mg-moto)" stroke-width="7" stroke-linecap="round"/>
    <path d="M166 60C184 40 232 38 256 52L266 68C244 80 206 84 174 80Z" fill="url(#mg-moto)"/><path d="M176 56C196 46 228 46 248 54" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.6"/>
    <path d="M102 62C128 55 156 56 170 62L176 80C152 84 124 82 106 76Z" fill="#141518"/>
    <path d="M70 48 106 60 108 76 90 70Z" fill="url(#mg-moto)"/><path d="M68 47 78 50 76 57 68 54Z" fill="#ff3b30"/>
    <path d="M254 44C270 36 286 42 290 56L272 70 258 62Z" fill="url(#mg-moto)"/><path d="M262 40C270 27 279 25 285 30L287 43C279 38 270 38 262 40Z" fill="url(#mg-glass)" opacity=".85"/>
    <path d="M288 47C293 50 294 56 290 61L283 56Z" fill="#eaf5ff"/><path d="M262 45 244 35" stroke="#0c0d0f" stroke-width="5.5" stroke-linecap="round"/>`,
};
const ART_DEFS = `<defs>
  <linearGradient id="mg-car" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fb0e6"/><stop offset=".3" stop-color="#1f6ea6"/><stop offset=".62" stop-color="#11456b"/><stop offset="1" stop-color="#081f31"/></linearGradient>
  <linearGradient id="mg-van" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#dde1e6"/><stop offset=".7" stop-color="#a9afb8"/><stop offset="1" stop-color="#5f656e"/></linearGradient>
  <linearGradient id="mg-moto" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a70"/><stop offset=".35" stop-color="#d92b1e"/><stop offset=".75" stop-color="#8f150e"/><stop offset="1" stop-color="#4a0906"/></linearGradient>
  <linearGradient id="mg-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9d6ea" stop-opacity=".75"/><stop offset=".45" stop-color="#16293a"/><stop offset="1" stop-color="#0a141d"/></linearGradient>
  <radialGradient id="mg-rim" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#e2e5ea"/><stop offset="1" stop-color="#6d7179"/></radialGradient>
  <linearGradient id="mg-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="mg-refl"><rect x="0" y="145" width="400" height="115" fill="url(#mg-fade)"/></mask>
  <filter id="mg-blur" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="6"/></filter>
</defs>`;

function art(kind) {
  const drawing = ART[kindIcon(kind)];
  const el = h('div', { class: 'art' });
  el.append(svgEl('0 0 400 260', '', `${ART_DEFS}<ellipse cx="200" cy="147" rx="176" ry="8" fill="#000" opacity=".75" filter="url(#mg-blur)"/><g mask="url(#mg-refl)"><g transform="translate(0 290) scale(1 -1)">${drawing}</g></g>${drawing}`));
  return el;
}

// ---------- passkeys ----------

const toB64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), (c) => c.charCodeAt(0));
const canPasskey = () => window.isSecureContext && 'PublicKeyCredential' in window;
const deviceName = () => `Browser ${navigator.platform || ''}`.trim();

function passkeyError(error) {
  return error?.name === 'NotAllowedError' || error?.name === 'AbortError' ? 'Accesso con la passkey annullato.' : error.message;
}

async function signInWithPasskey() {
  const options = await api('POST', 'passkey/options', {});
  const credential = await navigator.credentials.get({
    publicKey: { challenge: fromB64(options.challenge), rpId: options.rpId, timeout: options.timeout, userVerification: options.userVerification, allowCredentials: [] },
  });
  const r = credential.response;
  await api('POST', 'passkey/login', {
    id: credential.id,
    response: { clientDataJSON: toB64(r.clientDataJSON), authenticatorData: toB64(r.authenticatorData), signature: toB64(r.signature), userHandle: r.userHandle ? toB64(r.userHandle) : null },
    device: deviceName(),
  });
}

async function addPasskey(name) {
  const o = await api('POST', 'passkeys/options', {});
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: fromB64(o.challenge), rp: o.rp, user: { ...o.user, id: fromB64(o.user.id) },
      pubKeyCredParams: o.pubKeyCredParams, timeout: o.timeout, attestation: o.attestation,
      authenticatorSelection: o.authenticatorSelection,
      excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: fromB64(c.id) })),
    },
  });
  return api('POST', 'passkeys', {
    response: { clientDataJSON: toB64(credential.response.clientDataJSON), attestationObject: toB64(credential.response.attestationObject) },
    name,
  });
}

// ---------- start ----------

async function boot() {
  try {
    state.status = await api('GET', 'status');
  } catch (error) {
    return renderMessage(error.message);
  }
  if (state.status.signedIn) await load();
  render();
}

async function load() {
  const garage = await api('GET', 'garage');
  for (const k of KINDS) state[k] = garage[k] ?? [];
  state.files = new Set(garage.files ?? []);
  state.user = await api('GET', 'account').then((a) => a.user ?? '').catch(() => '');
}

function renderMessage(text) {
  fill(document.getElementById('app'), h('p', { class: 'loading' }, text));
}

/** The pages before signing in: the garage behind, the form on a sheet of glass. */
function authPage(form) {
  return h('div', { class: 'auth' }, h('div', { class: 'auth-art', 'aria-hidden': 'true' }, art('car')), form);
}

const TABS = [['garage', 'Garage', 'car'], ['agenda', 'Da fare', 'calendar'], ['history', 'Storico', 'history'], ['spending', 'Spese', 'chart'], ['settings', 'Impostazioni', 'settings']];

function render() {
  const app = document.getElementById('app');
  if (!state.status.configured) return fill(app, authPage(setupView()));
  if (!state.status.signedIn) return fill(app, authPage(loginView()));
  if (state.tab === 'vehicle' && !vehicleByID(state.vehicle)) state.tab = 'garage';
  const views = { garage: garageView, vehicle: vehicleView, agenda: agendaView, history: historyView, spending: spendingView, settings: settingsView };
  const due = agenda(data()).filter((e) => e.state.status === 'overdue' || e.state.status === 'soon').length;
  const tab = ([key, label, symbol]) => {
    const on = state.tab === key || (key === 'garage' && state.tab === 'vehicle');
    return h('button', { class: `tab ${on ? 'on' : ''}`, 'aria-current': on ? 'page' : null, onclick: () => go(key) },
      icon(symbol), h('span', {}, label), key === 'agenda' && due ? h('span', { class: 'n', 'aria-label': `${due} da fare` }, due) : null);
  };
  const logout = async () => { await api('POST', 'logout'); location.reload(); };
  const view = (views[state.tab] ?? garageView)();
  fill(app,
    h('header', { class: 'topbar' },
      h('button', { class: 'cap brand', onclick: () => go('garage') }, h('img', { src: 'icon.png', alt: '' }), 'MyGarage'),
      h('div', { class: 'cap who' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, (state.user || 'M').slice(0, 1).toUpperCase()),
        h('span', { class: 'name' }, state.user),
        h('button', { class: 'round sm', title: 'Esci', 'aria-label': 'Esci', onclick: logout }, icon('logout', 'sm')))),
    h('nav', { class: 'cap tabs', 'aria-label': 'Pagine' }, TABS.map(tab)),
    h('main', {}, state.tab === 'vehicle' ? view : h('div', { class: 'page' }, view)));
}

/** Opens a page of the site. */
function go(key) {
  state.tab = key;
  localStorage.setItem('mg-tab', key);
  render();
  window.scrollTo(0, 0);
}

function openVehicle(id) {
  state.vehicle = up(id);
  localStorage.setItem('mg-vehicle', state.vehicle);
  state.specsError = '';
  // The needle of the instrument rises from zero when the page of a vehicle opens.
  state.sweep = true;
  go('vehicle');
}

function setupView() {
  const user = h('input', { type: 'text', placeholder: 'es. mario', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', autofocus: true, required: true });
  const one = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const two = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  // Opened from the internet: the code the server wrote in its log.
  const code = state.status.needsSetupCode ? h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true }) : null;
  const error = h('div', { class: 'error' });
  const submit = async (event) => {
    event.preventDefault();
    if (one.value !== two.value) return (error.textContent = 'Le password non sono uguali.');
    try {
      await api('POST', 'setup', { user: user.value, password: one.value, device: deviceName(), setupCode: code?.value });
      state.status = await api('GET', 'status');
      await load();
      render();
    } catch (e) {
      error.textContent = e.message;
    }
  };
  return h('form', { class: 'login', onsubmit: submit },
    h('div', { class: 'logo' }, h('img', { src: 'icon.png', alt: '' })),
    h('h1', {}, 'Benvenuto'),
    h('p', { class: 'lead' }, 'Crea l\'accesso al tuo server MyGarage'),
    field('Nome utente', user),
    field('Password', one, h('span', { class: 'sub small' }, 'Almeno 10 caratteri: meglio qualche parola che nessuno indovina.')),
    field('Ripeti la password', two),
    code ? field('Codice di installazione', code, h('span', { class: 'sub small' }, 'Lo scrive il server nel suo log al primo avvio (per esempio con docker logs). Serve solo se apri il server da internet.')) : null,
    error,
    h('button', { class: 'btn primary wide', type: 'submit' }, 'Crea l\'accesso'),
    h('p', { class: 'note' }, 'Il sito e l\'app sull\'iPhone useranno questo nome utente e questa password per collegarsi.'));
}

function loginView() {
  const user = h('input', { type: 'text', placeholder: 'es. mario', autocomplete: 'username webauthn', autocapitalize: 'none', spellcheck: 'false', autofocus: true, required: true });
  const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const error = h('div', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary wide', type: 'submit' }, 'Accedi');
  const signIn = async (event) => {
    event.preventDefault();
    error.textContent = '';
    submit.disabled = true;
    try {
      await api('POST', 'login', { user: user.value.trim(), password: password.value, device: deviceName() });
      state.status = await api('GET', 'status');
      await load();
      render();
    } catch (e) {
      error.textContent = e.message;
      password.select();
    } finally {
      submit.disabled = false;
    }
  };
  const passkey = async () => {
    try {
      await signInWithPasskey();
      state.status = await api('GET', 'status');
      await load();
      render();
    } catch (e) {
      error.textContent = passkeyError(e);
    }
  };
  const withPasskey = canPasskey() && state.status.passkeys;
  return h('form', { class: 'login', onsubmit: signIn },
    h('div', { class: 'logo' }, h('img', { src: 'icon.png', alt: '' })),
    h('h1', {}, 'Accedi'),
    h('p', { class: 'lead' }, 'Accedi per vedere il tuo garage'),
    field('Nome utente', user),
    field('Password', password),
    error,
    submit,
    withPasskey ? [h('div', { class: 'divider' }, 'oppure'),
      h('button', { class: 'btn wide', type: 'button', onclick: passkey }, icon('fingerprint', 'sm'), 'Accedi con una passkey')] : null,
    h('p', { class: 'note' }, 'I tuoi mezzi, dal server di casa. Lo stesso account vale per l\'app sull\'iPhone.'));
}

// ---------- the garage ----------

/** The photo of a vehicle, or its kind drawn in a garage. */
function vehiclePicture(v) {
  if (v.photo?.id) return h('img', { src: fileURL(v.photo), alt: '', loading: 'lazy' });
  return art(v.kind);
}

/** How far a plan entry is, in a few words: "tra 3.200 km", "in ritardo di 400 km", "tra 2 mesi". */
function shortDue(s) {
  if (countedByTime(s)) return s.daysLeft < 0 ? `in ritardo di ${amount(s.daysLeft).join(' ')}` : inDays(s.daysLeft);
  if (s.kmLeft !== null) return s.kmLeft > 0 ? `tra ${kmText(s.kmLeft)}` : `in ritardo di ${kmText(-s.kmLeft)}`;
  return '';
}

function garageView() {
  const vehicles = activeVehicles();
  const sold = state.vehicles.filter((v) => v.archived);
  const todo = agenda(data()).filter((e) => e.state.status === 'overdue' || e.state.status === 'soon');
  const add = () => vehicleDialog(null);
  if (!vehicles.length && !sold.length) {
    return h('div', {}, pageHead('Garage', 'I tuoi mezzi, i tagliandi e le scadenze.'),
      h('div', { class: 'vcard empty-card' }, art('car'),
        h('div', { class: 'vcard-glass' },
          h('h2', {}, 'Il garage è vuoto'),
          h('p', {}, 'Aggiungi la tua auto o la tua moto: ti preparo il piano di manutenzione tipico e ti dico quanti km mancano al prossimo tagliando.'),
          h('button', { class: 'btn primary', onclick: add }, icon('plus', 'sm'), 'Aggiungi un veicolo'))));
  }
  return h('div', {},
    pageHead('Garage', `${vehicles.length} ${vehicles.length === 1 ? 'mezzo' : 'mezzi'}${todo.length ? `, ${todo.length} ${todo.length === 1 ? 'cosa' : 'cose'} da fare presto` : ''}`,
      h('button', { class: 'btn primary', onclick: add }, icon('plus', 'sm'), 'Aggiungi un veicolo')),
    h('div', { class: 'vgrid' }, vehicles.map(vehicleCard)),
    todo.length ? block('Da fare presto', null,
      todo.length > 4 ? h('button', { class: 'btn small', onclick: () => go('agenda') }, `Vedi tutte (${todo.length})`) : null,
      todo.slice(0, 4).map(agendaRow)) : null,
    sold.length ? h('details', { class: 'bought' }, h('summary', {}, `Venduti o non più usati: ${sold.length}`),
      sold.map((v) => h('button', { class: 'bought-row', onclick: () => openVehicle(v.id) }, h('span', { class: 'grow' }, vehicleName(v)), h('span', { class: 'sub' }, vehicleLine(v))))) : null);
}

function vehicleCard(v) {
  const f = facts(v);
  const next = headline(v, data());
  return h('button', { class: 'vcard', onclick: () => openVehicle(v.id) },
    vehiclePicture(v),
    h('div', { class: 'vcard-glass' },
      h('div', { class: 'row' }, h('span', { class: 'name grow' }, vehicleName(v)), v.plate ? plate(v.plate, 'sm') : null),
      h('div', { class: 'line' }, h('span', { class: 'km' }, kmText(f.km)),
        next ? [ring(next.state.used, next.state.status), h('span', { class: `d ${next.state.status}` }, `${taskName(next.record)} ${shortDue(next.state)}`)]
          : h('span', {}, 'Nessun piano di manutenzione'))));
}

/** How much of the wait for a deadline is gone: of its period when it repeats, of a year when it does not. */
function dueUsed(d, s) {
  if (s.daysLeft === null) return null;
  const period = (d.everyMonths > 0 ? d.everyMonths : 12) * 30.44;
  return Math.min(1, Math.max(0.04, 1 - s.daysLeft / period));
}

function agendaRow(entry) {
  const { record, vehicle, state: s } = entry;
  const isTask = entry.type === 'task';
  const title = isTask ? taskName(record) : deadlineName(record);
  const detail = isTask ? dueLine(s) : `${s.daysLeft < 0 ? 'scaduta' : 'scade'} il ${dayText(record.due)} (${inDays(s.daysLeft)})`;
  const open = () => (isTask ? taskDialog(vehicle, record) : deadlineDialog(vehicle, record));
  return h('div', { class: 'rowi' },
    h('button', { class: 'rowi-main', onclick: open },
      ring(isTask ? s.used : dueUsed(record, s), s.status),
      h('div', { class: 'grow' },
        h('div', { class: 't' }, title, h('span', { class: 'e' }, vehicleName(vehicle))),
        h('div', { class: `d ${s.status}` }, detail))),
    isTask
      ? h('button', { class: 'btn small', onclick: () => jobDialog(vehicle, null, [taskKey(record)]) }, 'Fatto')
      : h('button', { class: 'btn small', onclick: () => payDialog(vehicle, record) }, record.kind === 'inspection' ? 'Fatta' : 'Pagata'));
}

// ---------- one vehicle ----------

function vehicleView() {
  const v = vehicleByID(state.vehicle);
  const f = facts(v);
  const next = headline(v, data());
  const jobs = of('jobs', v).sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || (b.km ?? 0) - (a.km ?? 0));
  const assumed = f.plan.some((p) => p.state.last?.assumed);
  const open = f.dues.filter((d) => !d.deadline.done);
  const sweep = state.sweep;
  state.sweep = false;
  const add = (label, onclick) => h('button', { class: 'round sm', title: label, 'aria-label': label, onclick }, icon('plus', 'sm'));
  return h('div', { class: 'vehicle' },
    h('div', { class: 'vphoto' }, vehiclePicture(v)),
    v.photo && v.photoCredit ? h(v.photoSource ? 'a' : 'span', { class: 'credit', href: v.photoSource || null, target: '_blank', rel: 'noopener noreferrer' }, v.photoCredit) : null,
    h('div', { class: 'vnav' },
      h('button', { class: 'round glass', title: 'Garage', 'aria-label': 'Torna al garage', onclick: () => go('garage') }, icon('left')),
      h('div', { class: 'grow' }),
      h('button', { class: 'round glass', title: 'Foto', 'aria-label': 'Foto del veicolo', onclick: () => photoDialog(v) }, icon('camera')),
      h('button', { class: 'round glass', title: 'Modifica', 'aria-label': 'Modifica il veicolo', onclick: () => vehicleDialog(v) }, icon('edit'))),
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-head' }, h('h1', {}, vehicleName(v)), v.plate ? plate(v.plate) : null),
      h('p', { class: 'sheet-sub' }, [vehicleDetail(v) || (vehicleLine(v) ? '' : VEHICLE_KIND[v.kind]), FUEL[v.fuel], kmText(f.km)].filter(Boolean).join(' · '),
        v.archived ? h('span', { class: 'tag' }, 'Venduto') : null),
      h('div', { class: 'cluster' },
        gaugeCard(v, next, sweep),
        h('div', { class: 'side' },
          open.length ? h('div', { class: 'dues' }, open.slice(0, 3).map(({ deadline, state: s }) => dueTile(v, deadline, s)))
            : h('button', { class: 'due add', onclick: () => deadlineDialog(v, null) }, icon('calendar'), 'Aggiungi revisione, bollo e assicurazione'),
          h('div', { class: 'acts' },
            h('button', { class: 'btn primary', onclick: () => kmDialog(v) }, icon('gauge', 'sm'), 'Aggiorna i km'),
            h('button', { class: 'btn', onclick: () => jobDialog(v, null) }, icon('wrench', 'sm'), 'Nuovo lavoro')))),
      h('div', { class: 'cols' },
        h('div', { class: 'col' },
          block('Piano di manutenzione', 'Ogni voce con ogni quanto si fa: per km, per tempo o tutti e due.', add('Aggiungi una voce', () => taskDialog(v, null)),
            f.plan.length ? f.plan.map(({ task, state: s }) => planRow(v, task, s))
              : h('div', { class: 'rowi' }, h('div', { class: 'grow d' }, 'Nessuna voce. Il piano tipico mette quelle di solito previste per questo tipo di veicolo: poi controllale col libretto.'),
                h('button', { class: 'btn small', onclick: () => addTypicalPlan(v) }, 'Piano tipico')),
            assumed ? h('div', { class: 'rowi' }, h('div', { class: 'd' }, 'Le voci senza un lavoro nello storico partono da quando hai aggiunto il veicolo. Aggiungi i vecchi tagliandi nello storico, o scrivi in ogni voce quando l\'hai fatta l\'ultima volta.')) : null),
          block('Scadenze', 'Revisione, bollo, assicurazione, gomme…', add('Aggiungi una scadenza', () => deadlineDialog(v, null)),
            f.dues.length ? f.dues.map(({ deadline, state: s }) => dueRow(v, deadline, s)) : h('div', { class: 'rowi' }, h('div', { class: 'd' }, 'Nessuna scadenza.'))),
          documentsBlock(v),
          specsSection(v)),
        h('div', { class: 'col' },
          block('Storico dei lavori', 'Tagliandi, sostituzioni e riparazioni, con foto e fatture.', add('Aggiungi un lavoro', () => jobDialog(v, null)),
            jobs.length ? jobs.map((j) => jobRow(j)) : h('div', { class: 'rowi' }, h('div', { class: 'd' }, 'Ancora nessun lavoro. Aggiungi anche quelli vecchi: il piano li usa per sapere quando tocca di nuovo.'))),
          vehicleSpending(v),
          notesSection(v)))));
}

/** The instrument and, beside it, how far the next service is. */
function gaugeCard(v, next, sweep) {
  if (!next) {
    return h('div', { class: 'gauge none' },
      h('div', { class: 'l1' }, 'Nessun tagliando in vista'),
      h('div', { class: 'l2' }, 'Aggiungi il piano di manutenzione: lo strumento ti dice quanti km mancano al prossimo.'),
      h('button', { class: 'btn small', onclick: () => addTypicalPlan(v) }, 'Aggiungi il piano tipico'));
  }
  const s = next.state;
  const name = taskName(next.record);
  const g = gaugeOf(next);
  let label;
  let big;
  let unit = '';
  let more;
  if (countedByTime(s)) {
    const late = s.daysLeft < 0;
    label = s.daysLeft === 0 ? `${name} entro` : late ? `${name} in ritardo di` : `${name} tra`;
    [big, unit] = s.daysLeft === 0 ? ['oggi', ''] : amount(s.daysLeft);
    more = [`${late ? 'era entro' : 'entro'} il ${dayText(s.dueDay)}`, s.kmLeft > 0 ? `mancano ${kmText(s.kmLeft)}` : null];
  } else {
    const late = s.kmLeft <= 0;
    label = late ? `${name} in ritardo di` : `${name} tra`;
    big = NUMBER.format(Math.abs(s.kmLeft));
    unit = 'km';
    more = [s.dueKm ? `a ${kmText(s.dueKm)}` : null, s.dueDay ? `entro il ${dayText(s.dueDay)}` : s.predicted ? `verso ${monthYear(s.predicted)}` : null];
  }
  return h('div', { class: `gauge ${s.status}` },
    g ? dial(g, sweep) : null,
    h('div', { class: 'grow' },
      h('div', { class: 'l1' }, label),
      h('div', { class: 'big' }, big, unit ? h('small', {}, unit) : null),
      h('div', { class: 'l2' }, more.filter(Boolean).join(' · ')),
      h('button', { class: 'btn small', onclick: () => jobDialog(v, null, [taskKey(next.record)]) }, icon('check', 'sm'), 'Segna come fatto')));
}

/** A deadline with its light: green, amber when it is near, red when it has passed. */
function dueTile(v, d, s) {
  const value = s.daysLeft === null ? '—' : s.daysLeft < 0 ? inDays(s.daysLeft) : inDays(s.daysLeft).replace(/^tra /, '');
  return h('button', { class: `due ${s.status}`, onclick: () => deadlineDialog(v, d) },
    h('div', { class: 'n' }, h('span', {}, deadlineName(d))), h('div', { class: 'v' }, value));
}

function planRow(v, task, s) {
  const every = [task.everyKm ? `ogni ${kmText(task.everyKm)}` : null, task.everyMonths ? `ogni ${task.everyMonths} mesi` : null].filter(Boolean).join(' o ');
  const line = s.status === 'paused' ? 'In pausa' : s.status === 'unknown' ? (every ? 'Scrivi quando l\'hai fatta l\'ultima volta' : 'Scrivi ogni quanto si fa') : dueLine(s);
  return h('div', { class: 'rowi' },
    h('button', { class: 'rowi-main', onclick: () => taskDialog(v, task) },
      ring(s.used, s.status),
      h('div', { class: 'grow' },
        h('div', { class: 't' }, taskName(task), every ? h('span', { class: 'e' }, every) : null),
        h('div', { class: `d ${s.status}` }, line))),
    h('button', { class: 'round sm', title: 'Fatto adesso', 'aria-label': `${taskName(task)}: fatto adesso`, onclick: () => jobDialog(v, null, [taskKey(task)]) }, icon('check', 'sm')));
}

function dueRow(v, d, s) {
  const more = [d.everyMonths ? `ogni ${d.everyMonths} mesi` : 'una volta', Number.isFinite(d.amount) ? money(d.amount) : null].filter(Boolean).join(' · ');
  return h('div', { class: 'rowi' },
    h('button', { class: 'rowi-main', onclick: () => deadlineDialog(v, d) },
      ring(d.done ? 1 : dueUsed(d, s), s.status),
      h('div', { class: 'grow' },
        h('div', { class: 't' }, deadlineName(d), h('span', { class: 'e' }, more)),
        h('div', { class: `d ${s.status}` }, d.done ? 'Fatta' : `${s.daysLeft < 0 ? 'scaduta' : 'scade'} il ${dayText(d.due)} (${inDays(s.daysLeft)})`))),
    d.done ? null : h('button', { class: 'btn small', onclick: () => payDialog(v, d) }, d.kind === 'inspection' ? 'Fatta' : 'Pagata'));
}

/** The day of a job as on a calendar leaf: the number, and the month with the year under it. */
function dayLeaf(day) {
  if (!isDay(day)) return h('div', { class: 'when' }, h('div', { class: 'dd' }, '—'));
  const [y, m, d] = day.split('-').map(Number);
  return h('div', { class: 'when' }, h('div', { class: 'dd' }, String(d)),
    h('div', { class: 'mm' }, new Date(y, m - 1, d).toLocaleDateString('it-IT', { month: 'short', year: '2-digit' }).replace('.', '')));
}

function jobRow(j, showVehicle = false) {
  const v = vehicleByID(j.vehicle);
  const names = (j.items ?? []).map((k) => ITEM[k] ?? taskName(state.tasks.find((t) => same(t.id, k)) ?? { kind: 'custom', name: 'Voce tolta' }));
  const title = j.title?.trim() || names.slice(0, 3).join(', ') || 'Lavoro';
  const photos = (j.files ?? []).filter((f) => f.type !== 'pdf').length;
  const pdfs = (j.files ?? []).filter((f) => f.type === 'pdf').length;
  const detail = [showVehicle && v ? vehicleName(v) : null, Number.isFinite(j.km) ? kmText(j.km) : null, j.shop || (j.diy ? 'Fatto da me' : null), names.length > 3 || j.title ? names.join(', ') : null].filter(Boolean).join(' · ');
  return h('button', { class: 'job-row', onclick: () => jobDialog(v, j) },
    dayLeaf(j.day),
    h('div', { class: 'grow' },
      h('div', { class: 'name' }, title),
      detail ? h('div', { class: 'sub small' }, detail) : null,
      j.type === 'extraordinary' || photos || pdfs ? h('div', { class: 'chips wrap' },
        j.type === 'extraordinary' ? h('span', { class: 'badge extra' }, JOB_TYPE[j.type]) : null,
        photos ? h('span', { class: 'badge' }, icon('photo', 'xs'), String(photos)) : null,
        pdfs ? h('span', { class: 'badge' }, icon('file', 'xs'), String(pdfs)) : null) : null),
    h('div', { class: 'cost' }, Number.isFinite(j.cost) ? money(j.cost) : ''));
}

function vehicleSpending(v) {
  const list = costs({ jobs: of('jobs', v), expenses: of('expenses', v) });
  const year = String(new Date().getFullYear());
  const thisYear = totals(list.filter((c) => c.day.startsWith(year)));
  const all = totals(list);
  const perKm = costPerKm(list, kmPerDay(v, state.readings, state.jobs));
  const recent = of('expenses', v).sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')).slice(0, 5);
  return sectionWith('Spese', 'Lavori, bollo, assicurazione e il resto.',
    h('button', { class: 'round sm', title: 'Aggiungi una spesa', 'aria-label': 'Aggiungi una spesa', onclick: () => expenseDialog(v, null) }, icon('plus', 'sm')),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('div', { class: 'value' }, money(thisYear.all)), h('span', { class: 'sub small' }, `nel ${year}`)),
      h('div', { class: 'tile' }, h('div', { class: 'value' }, money(all.all)), h('span', { class: 'sub small' }, 'in tutto')),
      perKm ? h('div', { class: 'tile' }, h('div', { class: 'value' }, `${perKm.toFixed(2).replace('.', ',')} €`), h('span', { class: 'sub small' }, 'al km, ultimo anno')) : null),
    thisYear.groups.length ? groupBars(thisYear) : null,
    recent.length ? h('div', { class: 'rows' }, recent.map((e) => expenseRow(e))) : null);
}

function expenseRow(e, showVehicle = false) {
  const v = vehicleByID(e.vehicle);
  return h('button', { class: 'job-row', onclick: () => expenseDialog(v, e) },
    dayLeaf(e.day),
    h('div', { class: 'grow' }, h('div', { class: 'name' }, EXPENSE[e.category] ?? 'Altro'),
      h('div', { class: 'sub small' }, [showVehicle && v ? vehicleName(v) : null, e.note].filter(Boolean).join(' · '))),
    h('div', { class: 'cost' }, money(e.amount)));
}

function groupBars(sum) {
  const top = sum.groups[0]?.[1] || 1;
  return h('div', { class: 'rows' }, sum.groups.map(([group, value]) => h('div', { class: 'hbar' },
    h('span', { class: 'label' }, SPEND_GROUP[group] ?? group),
    h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${Math.max(3, Math.round((value / top) * 100))}%` })),
    h('span', { class: 'amount' }, money(value)))));
}

function notesSection(v) {
  const f = facts(v);
  const list = [
    ['Contachilometri', `${kmText(f.km)}${f.lastDay ? ` al ${dayText(f.lastDay)}` : ''}`],
    f.rate ? ['Di solito', `${NUMBER.format(f.rate * 365)} km all'anno`] : null,
    v.plate ? ['Targa', v.plate] : null,
    v.vin ? ['Telaio', v.vin] : null,
    isDay(v.registered) ? ['Immatricolazione', dayText(v.registered)] : null,
    isDay(v.startDay) ? ['Nel garage dal', `${dayText(v.startDay)}${Number.isFinite(v.startKm) ? ` · ${kmText(v.startKm)}` : ''}`] : null,
  ].filter(Boolean);
  const readings = odometer(v, state.readings, []).slice(-6).reverse();
  return section('Dati e note', null,
    h('div', {}, list.map(([k, value]) => h('div', { class: 'info' }, h('span', {}, k), h('span', {}, value)))),
    v.notes ? h('p', { class: 'prose' }, v.notes) : null,
    readings.length ? h('details', {}, h('summary', { class: 'sub small' }, 'Letture dei km'),
      h('div', { class: 'rows' }, readings.map((r) => h('div', { class: 'info' }, h('span', {}, dayText(r.day)), h('span', {}, kmText(r.km)))))) : null);
}

// ---------- the photo ----------

/**
 * The photo of a vehicle: one of yours, or one of the model found on Wikipedia (only make and model
 * are sent). Changes the draft and draws again.
 */
function photoPicker(v, redraw) {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const status = h('p', { class: 'sub small', role: 'status' });
  const found = h('div', { class: 'wiki' });
  const say = (text, bad = false) => {
    status.className = bad ? 'error small' : 'sub small';
    status.textContent = text;
  };
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    say('Carico la foto…');
    try {
      const saved = await upload(file);
      Object.assign(v, { photo: { id: saved.id, type: saved.type }, photoCredit: null, photoSource: null });
      redraw();
    } catch (error) {
      say(error.message, true);
    }
  });
  const take = async (photo) => {
    say('Prendo la foto…');
    try {
      const saved = await api('POST', 'photos/take', { lang: photo.lang, file: photo.file });
      state.files.add(`${saved.id}.${saved.type}`);
      Object.assign(v, { photo: { id: saved.id, type: saved.type }, photoCredit: saved.credit, photoSource: saved.source || null });
      redraw();
    } catch (error) {
      say(error.message, true);
    }
  };
  const search = async () => {
    fill(found);
    if (!v.make?.trim() && !v.model?.trim()) return say('Scrivi prima marca e modello: cerco con quelli.', true);
    say('Cerco su Wikipedia…');
    try {
      const { photos } = await api('POST', 'photos/search', { vehicle: { make: v.make, model: v.model, year: v.year } });
      if (!photos.length) return say('Nessuna foto trovata: controlla marca e modello, o usa una tua foto.', true);
      say('Scegli quella che gli somiglia di più.');
      fill(found, photos.map((p) => h('button', { type: 'button', onclick: () => take(p) },
        h('img', { src: p.preview, alt: '' }),
        h('span', { class: 'wcap' }, h('b', {}, p.title), p.credit.replace(/^Foto: /, '')))));
    } catch (error) {
      say(error.message, true);
    }
  };
  return h('div', { class: 'stack' },
    h('div', { class: 'row start wrap' },
      h('div', { class: 'vpic' }, vehiclePicture(v)),
      h('div', { class: 'stack tight' },
        h('button', { class: 'btn small', type: 'button', onclick: () => input.click() }, icon('photo', 'sm'), v.photo ? 'Cambia con una tua foto' : 'Scegli una tua foto'),
        h('button', { class: 'btn small', type: 'button', onclick: search }, icon('globe', 'sm'), 'Cerca su Wikipedia'),
        v.photo ? h('button', { class: 'btn small danger', type: 'button', onclick: () => { Object.assign(v, { photo: null, photoCredit: null, photoSource: null }); redraw(); } }, 'Togli la foto') : null),
      input),
    v.photo && v.photoCredit ? h('p', { class: 'sub small' }, v.photoCredit) : null,
    status, found);
}

/** The photo alone, from the page of the vehicle. */
function photoDialog(original) {
  const v = structuredClone(original);
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const save = async () => {
    try {
      await put('vehicles', { ...vehicleByID(original.id), photo: v.photo, photoCredit: v.photoCredit ?? null, photoSource: v.photoSource ?? null });
      closeDialog();
      render();
    } catch (e) {
      error.textContent = e.message;
    }
  };
  const draw = () => fill(body,
    photoPicker(v, draw),
    h('p', { class: 'sub small' }, 'Per cercare, il server manda a Wikipedia solo marca e modello: mai la targa. Le foto di Wikipedia sono libere e portano il nome di chi le ha fatte.'),
    error,
    h('div', { class: 'bar' }, h('div', { class: 'grow' }), h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  draw();
  dialog(`Foto · ${vehicleName(v)}`, body, [closeButton()]);
}

// ---------- the papers ----------

const documentName = (d) => d.title?.trim() || DOCUMENT[d.label] || 'Documento';

/** The registration certificate and the other papers of the vehicle: photos or PDFs, a tap opens them. */
function documentsBlock(v) {
  const docs = v.documents ?? [];
  const add = () => documentDialog(v);
  const take = async (d) => {
    if (!confirm(`Togliere ${documentName(d)}? Non si può annullare.`)) return;
    try {
      await put('vehicles', { ...vehicleByID(v.id), documents: docs.filter((x) => !same(x.id, d.id)) });
    } catch (error) {
      toast(error.message, 5000);
    }
    render();
  };
  return block('Documenti', 'Il libretto e le altre carte del mezzo, qui e sull\'iPhone.',
    h('button', { class: 'round sm', title: 'Aggiungi un documento', 'aria-label': 'Aggiungi un documento', onclick: add }, icon('plus', 'sm')),
    docs.length ? docs.map((d) => h('div', { class: 'rowi' },
      h('a', { class: 'rowi-main', href: fileURL(d), target: '_blank', rel: 'noopener' },
        d.type === 'pdf' ? h('span', { class: 'thumb' }, icon('file')) : h('img', { class: 'thumb', src: fileURL(d), alt: '', loading: 'lazy' }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, documentName(d)), h('div', { class: 'd' }, d.type === 'pdf' ? (d.name || 'PDF') : 'Foto'))),
      h('button', { class: 'round sm', title: 'Togli', 'aria-label': `Togli ${documentName(d)}`, onclick: () => take(d) }, icon('x', 'sm'))))
      : h('div', { class: 'rowi' },
        h('button', { class: 'rowi-main', onclick: add }, h('span', { class: 'thumb' }, icon('book')),
          h('div', { class: 'grow' }, h('div', { class: 't' }, 'Aggiungi il libretto'), h('div', { class: 'd' }, 'Una foto o un PDF: lo ritrovi qui quando serve.')))));
}

function documentDialog(v) {
  const draft = { label: (v.documents ?? []).some((d) => d.label === 'registration') ? 'other' : 'registration', title: '', files: [] };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const save = async () => {
    error.textContent = '';
    if (!draft.files.length) return (error.textContent = 'Aggiungi almeno una foto o un PDF.');
    if (draft.label === 'other' && !draft.title.trim()) return (error.textContent = 'Scrivi che documento è.');
    const added = draft.files.map((f) => ({ ...f, label: draft.label, title: draft.label === 'other' ? draft.title.trim() : '' }));
    try {
      const now = vehicleByID(v.id);
      await put('vehicles', { ...now, documents: [...(now.documents ?? []), ...added] });
      closeDialog();
      render();
      toast('Documento salvato.');
    } catch (e) {
      error.textContent = e.message;
    }
  };
  const draw = () => fill(body,
    field('Che documento è', select(DOCUMENT_KINDS, draft.label, (k) => { draft.label = k; draw(); })),
    draft.label === 'other' ? field('Nome', text(draft, 'title', { placeholder: 'es. Certificato di conformità, tagliando della garanzia' })) : null,
    field('Foto o PDF', filesEditor(draft, draw), h('span', { class: 'sub small' }, 'Per il libretto bastano le foto delle pagine, o la scansione in PDF.')),
    error,
    h('div', { class: 'bar' }, h('div', { class: 'grow' }), h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  draw();
  dialog(`Documento · ${vehicleName(v)}`, body, [closeButton()]);
}

// ---------- the technical sheet ----------

function specsSection(v) {
  const sheet = v.specs;
  const ai = state.status.ai ?? {};
  const busy = state.specsBusy && same(state.specsBusy, v.id);
  const canAsk = ai.available && ai.model;
  const ask = async () => {
    state.specsBusy = up(v.id);
    state.specsError = '';
    render();
    try {
      const vehicle = { kind: v.kind, make: v.make, model: v.model, version: v.version, year: v.year, fuel: v.fuel };
      const found = await api('POST', 'ai/specs', { vehicle });
      if (!found.items.length) throw new Error('L\'IA non ha trovato dati per questo veicolo: controlla marca, modello e versione.');
      await put('vehicles', { ...vehicleByID(v.id), specs: found });
      toast('Scheda tecnica aggiornata.');
    } catch (error) {
      state.specsError = error.message;
    } finally {
      state.specsBusy = null;
      render();
    }
  };
  const button = h('button', { class: 'btn small', disabled: busy || !canAsk, onclick: ask }, icon('sparkles', 'sm'), sheet ? 'Cerca di nuovo' : 'Cerca con l\'IA');
  return sectionWith('Scheda tecnica', 'Cercata su internet dall\'IA del tuo server: valori indicativi, controlla sempre il libretto.', button,
    busy ? h('p', { class: 'sub' }, h('span', { class: 'spin' }), ' Cerco su Wikipedia e chiedo all\'IA: può volerci qualche minuto…') : null,
    state.specsError && !busy ? h('p', { class: 'error small' }, state.specsError) : null,
    !canAsk ? h('p', { class: 'sub small' }, ai.available ? 'Scegli un modello di Ollama in Impostazioni → Intelligenza artificiale.' : 'Collega Ollama in Impostazioni → Intelligenza artificiale.') : null,
    !v.make && !v.model ? h('p', { class: 'sub small' }, 'Scrivi marca e modello del veicolo (Modifica) per cercare la scheda.') : null,
    sheet ? [
      sheet.summary ? h('p', { class: 'prose' }, sheet.summary) : null,
      h('div', { class: 'specs' }, sheet.items.map((i) => h('div', { class: 'info' }, h('span', {}, SPEC_LABELS[i.key] ?? i.key), h('span', {}, i.value)))),
      h('p', { class: 'sub small' }, `Fonti: `, sheet.sources?.length
        ? sheet.sources.map((s, n) => [n ? ', ' : '', h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title)])
        : 'quello che sa il modello (nessuna pagina trovata)', ` · ${sheet.by ?? ''}, ${dayText(sheet.day)}`),
      h('div', {}, h('button', { class: 'btn small danger', onclick: async () => { await put('vehicles', { ...vehicleByID(v.id), specs: null }); render(); } }, 'Togli la scheda'))] : null);
}

// ---------- dialogs ----------

function dialog(title, body, actions) {
  const dlg = document.getElementById('dialog');
  fill(dlg, 
    h('div', { class: 'dlg-head' }, h('h3', {}, title), ...actions),
    h('div', { class: 'dlg-body' }, body));
  if (!dlg.open) dlg.showModal();
  return dlg;
}

function closeDialog() {
  document.getElementById('dialog').close();
}

const closeButton = () => h('button', { class: 'icon-btn', 'aria-label': 'Chiudi', onclick: closeDialog }, icon('x'));

/** A text input bound to a field of the record. */
function text(object, key, attrs = {}) {
  const el = h('input', { type: 'text', value: object[key] ?? '', ...attrs });
  el.addEventListener('input', () => { object[key] = el.value; });
  return el;
}

function dateInput(object, key) {
  const el = h('input', { type: 'date', value: object[key] ?? '' });
  el.addEventListener('input', () => { object[key] = el.value || null; });
  return el;
}

function select(options, value, onchange) {
  const el = h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([k, label]) => h('option', { value: k }, label)));
  el.value = value ?? options[0][0];
  return el;
}

function confirmDelete(what, action) {
  return h('button', { class: 'btn danger', type: 'button', onclick: async () => {
    if (!confirm(`Eliminare ${what}? Non si può annullare.`)) return;
    try {
      await action();
      closeDialog();
      render();
    } catch (error) {
      toast(error.message, 5000);
    }
  } }, 'Elimina');
}

/** Photos and invoices of a record: thumbnails, PDF names, add more, take one away. */
function filesEditor(record, redraw) {
  record.files ??= [];
  const input = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, hidden: true });
  const status = h('span', { class: 'sub small' });
  input.addEventListener('change', async () => {
    const chosen = [...input.files];
    input.value = '';
    for (const [n, file] of chosen.entries()) {
      status.textContent = `Carico ${n + 1} di ${chosen.length}…`;
      try {
        record.files.push(await upload(file));
      } catch (error) {
        toast(error.message, 5000);
      }
    }
    status.textContent = '';
    redraw();
  });
  return h('div', { class: 'stack' },
    record.files.length ? h('div', { class: 'files' }, record.files.map((file, i) => h('figure', {},
      file.type === 'pdf'
        ? h('a', { class: 'pdf', href: fileURL(file), target: '_blank', rel: 'noopener' }, icon('file'), h('span', {}, file.name || 'Fattura.pdf'))
        : h('a', { class: 'pic', href: fileURL(file), target: '_blank', rel: 'noopener' }, h('img', { src: fileURL(file), alt: file.name || '' })),
      h('button', { class: 'btn small danger', type: 'button', onclick: () => { record.files.splice(i, 1); redraw(); } }, 'Togli')))) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn small', type: 'button', onclick: () => input.click() }, icon('photo', 'sm'), 'Aggiungi foto o PDF'),
      status, input));
}

function vehicleDialog(original) {
  const isNew = !original;
  const v = original ? structuredClone(original) : { id: uuid(), name: '', kind: 'car', fuel: 'petrol', make: '', model: '', version: '', plate: '', vin: '', notes: '', startDay: dayKey(), archived: false, photo: null, photoCredit: null, photoSource: null, documents: [], year: null, registered: null, startKm: null };
  const extra = { plan: true, inspection: '', tax: '', insurance: '', km: intInput(v.startKm) };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const draw = () => {
    const year = h('input', { type: 'number', min: '1900', max: '2100', value: v.year ?? '', placeholder: '2018' });
    year.addEventListener('input', () => { v.year = year.value ? Number(year.value) : null; });
    const km = h('input', { type: 'text', inputmode: 'numeric', placeholder: '85.000', value: extra.km });
    km.addEventListener('input', () => { extra.km = km.value; });
    const registered = dateInput(v, 'registered');
    const inspection = h('input', { type: 'date', value: extra.inspection });
    inspection.addEventListener('input', () => { extra.inspection = inspection.value; });
    registered.addEventListener('change', () => {
      if (isNew && !extra.inspection && isDay(v.registered)) {
        extra.inspection = nextInspection(v.registered);
        inspection.value = extra.inspection;
      }
    });
    const dateFor = (key) => {
      const el = h('input', { type: 'date', value: extra[key] });
      el.addEventListener('input', () => { extra[key] = el.value; });
      return el;
    };
    const notes = h('textarea', {});
    notes.value = v.notes ?? '';
    notes.addEventListener('input', () => { v.notes = notes.value; });
    fill(body, 
      photoPicker(v, draw),
      field('Tipo', h('div', { class: 'kinds' }, VEHICLE_KINDS.map(([k, label]) => h('button', { type: 'button', class: `kind ${v.kind === k ? 'on' : ''}`, onclick: () => { v.kind = k; draw(); } }, icon(kindIcon(k), 'sm'), ' ', label)))),
      field('Nome', text(v, 'name', { placeholder: 'es. La Panda di casa' }), h('span', { class: 'sub small' }, 'Facoltativo: senza nome uso marca e modello.')),
      h('div', { class: 'two' }, field('Marca', text(v, 'make', { placeholder: 'Fiat' })), field('Modello', text(v, 'model', { placeholder: 'Panda' }))),
      h('div', { class: 'two' }, field('Versione o motore', text(v, 'version', { placeholder: '1.2 69 CV Easy' })), field('Anno', year)),
      h('div', { class: 'two' }, field('Alimentazione', select(FUELS, v.fuel, (x) => { v.fuel = x; })), field('Targa', text(v, 'plate', { placeholder: 'AB123CD', autocapitalize: 'characters' }))),
      h('div', { class: 'two' }, field('Immatricolazione', registered), field('Numero di telaio', text(v, 'vin', { placeholder: 'facoltativo' }))),
      isNew ? h('div', { class: 'two' }, field('Km di oggi', km), field('Prossima revisione', inspection, h('span', { class: 'sub small' }, 'Dalla data di immatricolazione la calcolo io.'))) : null,
      isNew ? h('div', { class: 'two' }, field('Scadenza del bollo', dateFor('tax')), field('Scadenza dell\'assicurazione', dateFor('insurance'))) : null,
      isNew ? h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: extra.plan, onchange: (e) => { extra.plan = e.target.checked; } }),
        'Aggiungi il piano di manutenzione tipico (tagliando, olio, filtri, cinghia…): poi controllalo col libretto') : null,
      field('Note', notes),
      isNew ? null : h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: Boolean(v.archived), onchange: (e) => { v.archived = e.target.checked; } }), 'Venduto o non più usato (resta nello storico)'),
      error,
      h('div', { class: 'bar' },
        h('div', { class: 'grow' }),
        isNew ? null : confirmDelete(`${vehicleName(v)} con tutti i suoi lavori, scadenze e spese`, () => remove('vehicles', v.id)),
        h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  };
  const save = async () => {
    error.textContent = '';
    if (!v.name.trim() && !v.make.trim() && !v.model.trim()) return (error.textContent = 'Scrivi almeno un nome, o marca e modello.');
    if (isNew) {
      const km = readInt(extra.km);
      if (Number.isNaN(km)) return (error.textContent = 'I km non sono un numero.');
      v.startKm = km;
      v.startDay = dayKey();
    }
    v.plate = (v.plate ?? '').toUpperCase().replace(/\s+/g, '');
    try {
      const saved = await put('vehicles', v);
      if (isNew) {
        if (extra.plan) {
          for (const [kind, everyKm, everyMonths] of defaultPlan(v.kind, v.fuel)) {
            await put('tasks', { id: uuid(), vehicle: saved.id, kind, name: '', everyKm, everyMonths, lastKm: null, lastDay: null, notes: '', paused: false });
          }
        }
        const dues = [['inspection', extra.inspection], ['tax', extra.tax], ['insurance', extra.insurance]];
        for (const [kind, due] of dues) {
          if (!isDay(due)) continue;
          await put('deadlines', { id: uuid(), vehicle: saved.id, kind, name: '', due, everyMonths: DEADLINE[kind].months, amount: null, remindDays: 30, notes: '', done: false });
        }
      }
      closeDialog();
      if (isNew) openVehicle(saved.id);
      else render();
    } catch (e) {
      error.textContent = e.message;
    }
  };
  draw();
  dialog(isNew ? 'Nuovo veicolo' : vehicleName(v), body, [closeButton()]);
}

async function addTypicalPlan(v) {
  try {
    for (const [kind, everyKm, everyMonths] of defaultPlan(v.kind, v.fuel)) {
      await put('tasks', { id: uuid(), vehicle: v.id, kind, name: '', everyKm, everyMonths, lastKm: null, lastDay: null, notes: '', paused: false });
    }
    toast('Piano tipico aggiunto: controllalo col libretto.');
  } catch (error) {
    toast(error.message, 5000);
  }
  render();
}

function taskDialog(v, original) {
  const isNew = !original;
  const task = original ? structuredClone(original) : { id: uuid(), vehicle: v.id, kind: 'service', name: '', everyKm: null, everyMonths: null, lastKm: null, lastDay: null, notes: '', paused: false };
  const texts = { everyKm: intInput(task.everyKm), lastKm: intInput(task.lastKm), everyMonths: task.everyMonths ?? '' };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  // A new entry starts with the typical interval of its item, until you write your own.
  const typical = () => (task.kind === 'custom' ? null : typicalInterval(v.kind, v.fuel, task.kind));
  const useTypical = () => {
    const [km, months] = typical() ?? [null, null];
    texts.everyKm = intInput(km);
    texts.everyMonths = months ?? '';
  };
  let untouched = isNew;
  if (isNew) useTypical();
  const draw = () => {
    const num = (key, placeholder, inputmode = 'numeric') => {
      const el = h('input', { type: 'text', inputmode, placeholder, value: texts[key] });
      el.addEventListener('input', () => {
        texts[key] = el.value;
        if (key !== 'lastKm') {
          untouched = false;
          tell();
        }
      });
      return el;
    };
    const usual = typical();
    const usualText = usual ? [usual[0] ? `ogni ${kmText(usual[0])}` : null, usual[1] ? `ogni ${usual[1]} mesi` : null].filter(Boolean).join(' o ') : '';
    const hint = h('p', { class: 'sub small' });
    const reset = h('div', {});
    const tell = () => {
      const isUsual = usual && readInt(texts.everyKm) === (usual[0] ?? null) && readInt(String(texts.everyMonths)) === (usual[1] ?? null);
      hint.textContent = `Basta uno dei due; con tutti e due vale quello che arriva prima.${!usual ? '' : isUsual
        ? ' È il valore tipico: cambialo se il libretto del tuo mezzo dice altro.' : ` Il valore tipico è ${usualText}.`}`;
      fill(reset, usual && !isUsual ? h('button', { class: 'btn small', type: 'button', onclick: () => { useTypical(); draw(); } }, 'Rimetti il valore tipico') : null);
      reset.hidden = !usual || isUsual;
    };
    tell();
    const notes = h('textarea', {});
    notes.value = task.notes ?? '';
    notes.addEventListener('input', () => { task.notes = notes.value; });
    const kinds = [...ITEMS, ['custom', 'Altro (scrivi tu)']];
    const state0 = taskState(task, { jobs: state.jobs, km: currentKm(v, state.readings, state.jobs), rate: kmPerDay(v, state.readings, state.jobs), vehicle: v });
    fill(body, 
      field('Voce', select(kinds, task.kind, (k) => {
        task.kind = k;
        if (untouched) useTypical();
        draw();
      })),
      task.kind === 'custom' ? field('Nome', text(task, 'name', { placeholder: 'es. Ingrassaggio crociere' })) : field('Nome (facoltativo)', text(task, 'name', { placeholder: ITEM[task.kind] })),
      h('div', { class: 'two' }, field('Ogni quanti km', num('everyKm', '15.000')), field('Ogni quanti mesi', num('everyMonths', '12'))),
      hint,
      reset,
      h('div', { class: 'two' }, field('Ultima volta: giorno', dateInput(task, 'lastDay')), field('Ultima volta: km', num('lastKm', '60.000'))),
      h('p', { class: 'sub small' }, 'Lascialo vuoto se il lavoro è nello storico: lo prendo da lì.'),
      !isNew && state0.last ? h('div', { class: 'info' }, h('span', {}, 'Conto da'), h('span', {}, [state0.last.day ? dayText(state0.last.day) : null, Number.isFinite(state0.last.km) ? kmText(state0.last.km) : null].filter(Boolean).join(' · '), state0.last.job ? ' (dallo storico)' : state0.last.assumed ? ' (da quando l\'hai aggiunto)' : '')) : null,
      field('Note', notes),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: Boolean(task.paused), onchange: (e) => { task.paused = e.target.checked; } }), 'In pausa: non avvisarmi'),
      error,
      h('div', { class: 'bar' }, h('div', { class: 'grow' }),
        isNew ? null : confirmDelete(`la voce ${taskName(task)}`, () => remove('tasks', task.id)),
        h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  };
  const save = async () => {
    error.textContent = '';
    const everyKm = readInt(texts.everyKm);
    const lastKm = readInt(texts.lastKm);
    const everyMonths = readInt(texts.everyMonths);
    if ([everyKm, lastKm, everyMonths].some(Number.isNaN)) return (error.textContent = 'Km e mesi devono essere numeri interi.');
    if (task.kind === 'custom' && !task.name.trim()) return (error.textContent = 'Scrivi il nome della voce.');
    Object.assign(task, { everyKm: everyKm || null, lastKm, everyMonths: everyMonths || null });
    try {
      await put('tasks', task);
      closeDialog();
      render();
    } catch (e) {
      error.textContent = e.message;
    }
  };
  draw();
  dialog(isNew ? 'Nuova voce del piano' : taskName(task), body, [closeButton()]);
}

/** A job, new (with some items already ticked) or to change. */
function jobDialog(v, original, ticked = []) {
  if (!v) return;
  const isNew = !original;
  const km = currentKm(v, state.readings, state.jobs);
  const job = original ? structuredClone(original) : { id: uuid(), vehicle: v.id, day: dayKey(), km, type: 'ordinary', items: [...ticked], title: '', shop: '', cost: null, diy: false, notes: '', files: [] };
  if (isNew) for (const k of ticked) for (const more of INCLUDES[k] ?? []) if (!job.items.includes(more)) job.items.push(more);
  job.items ??= [];
  const texts = { km: intInput(job.km), cost: moneyInput(job.cost) };
  let showAll = false;
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const plan = of('tasks', v);
  const draw = () => {
    const kmInput = h('input', { type: 'text', inputmode: 'numeric', placeholder: '85.000', value: texts.km });
    kmInput.addEventListener('input', () => { texts.km = kmInput.value; });
    const cost = h('input', { type: 'text', inputmode: 'decimal', placeholder: '180,00', value: texts.cost });
    cost.addEventListener('input', () => { texts.cost = cost.value; });
    const notes = h('textarea', { placeholder: 'Pezzi usati, marca dell\'olio, cosa ha detto il meccanico…' });
    notes.value = job.notes ?? '';
    notes.addEventListener('input', () => { job.notes = notes.value; });
    const has = (key) => job.items.some((i) => (key.includes('-') ? same(i, key) : i === key));
    const toggle = (key) => {
      if (has(key)) job.items = job.items.filter((i) => !(key.includes('-') ? same(i, key) : i === key));
      else {
        job.items.push(key);
        for (const more of INCLUDES[key] ?? []) if (!job.items.includes(more)) job.items.push(more);
      }
      draw();
    };
    const planKeys = plan.map(taskKey);
    const chip = (key, label) => h('button', { type: 'button', class: `chip ${has(key) ? 'on' : ''}`, onclick: () => toggle(key) }, has(key) ? icon('check', 'xs') : null, label);
    const others = ITEMS.filter(([k]) => !planKeys.includes(k));
    fill(body, 
      h('div', { class: 'two' }, field('Giorno', dateInput(job, 'day')), field('Km', kmInput)),
      field('Tipo', h('div', { class: 'segmented' }, JOB_TYPES.map(([k, label]) => h('button', { type: 'button', class: job.type === k ? 'on' : '', onclick: () => { job.type = k; draw(); } }, label)))),
      field('Cosa è stato fatto', h('div', { class: 'chips wrap' },
        plan.map((t) => chip(taskKey(t), taskName(t))),
        (showAll ? others : others.filter(([k]) => has(k))).map(([k, label]) => chip(k, label)),
        h('button', { type: 'button', class: 'chip ghost', onclick: () => { showAll = !showAll; draw(); } }, showAll ? 'Meno voci' : 'Altre voci…'))),
      field('Titolo (facoltativo)', text(job, 'title', { placeholder: 'es. Tagliando dei 60.000, sostituzione frizione' })),
      h('div', { class: 'two' }, field('Officina', text(job, 'shop', { placeholder: 'es. Officina Rossi' })), field('Costo (€)', cost)),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: Boolean(job.diy), onchange: (e) => { job.diy = e.target.checked; } }), 'Fatto da me'),
      field('Note', notes),
      field('Foto e fatture', filesEditor(job, draw)),
      error,
      h('div', { class: 'bar' }, h('div', { class: 'grow' }),
        isNew ? null : confirmDelete('questo lavoro', () => remove('jobs', job.id)),
        h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  };
  const save = async () => {
    error.textContent = '';
    const kmValue = readInt(texts.km);
    const costValue = readMoney(texts.cost);
    if (Number.isNaN(kmValue)) return (error.textContent = 'I km non sono un numero.');
    if (Number.isNaN(costValue)) return (error.textContent = 'Il costo non è un numero.');
    if (!isDay(job.day)) return (error.textContent = 'Scegli il giorno.');
    if (!job.items.length && !job.title.trim()) return (error.textContent = 'Scegli cosa è stato fatto o scrivi un titolo.');
    Object.assign(job, { km: kmValue, cost: costValue });
    try {
      await put('jobs', job);
      closeDialog();
      render();
      toast('Lavoro salvato.');
    } catch (e) {
      error.textContent = e.message;
    }
  };
  draw();
  dialog(isNew ? `Nuovo lavoro · ${vehicleName(v)}` : 'Lavoro', body, [closeButton()]);
}

function deadlineDialog(v, original) {
  const isNew = !original;
  const d = original ? structuredClone(original) : { id: uuid(), vehicle: v.id, kind: 'insurance', name: '', due: '', everyMonths: 12, amount: null, remindDays: 30, notes: '', done: false };
  const texts = { amount: moneyInput(d.amount), everyMonths: d.everyMonths ?? '', remindDays: d.remindDays ?? 30 };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const draw = () => {
    const num = (key, placeholder, inputmode = 'numeric') => {
      const el = h('input', { type: 'text', inputmode, placeholder, value: texts[key] });
      el.addEventListener('input', () => { texts[key] = el.value; });
      return el;
    };
    const notes = h('textarea', { placeholder: 'Compagnia, numero di polizza, dove fare la revisione…' });
    notes.value = d.notes ?? '';
    notes.addEventListener('input', () => { d.notes = notes.value; });
    fill(body, 
      field('Scadenza', select(DEADLINE_KINDS.map(([k, n]) => [k, n]), d.kind, (k) => {
        d.kind = k;
        if (isNew) texts.everyMonths = DEADLINE[k].months ?? '';
        draw();
      })),
      d.kind === 'custom' ? field('Nome', text(d, 'name', { placeholder: 'es. Tagliando garanzia, ZTL' })) : null,
      h('div', { class: 'two' }, field('Scade il', dateInput(d, 'due')), field('Si ripete ogni (mesi)', num('everyMonths', 'una volta'))),
      h('div', { class: 'two' }, field('Importo (€)', num('amount', '350,00', 'decimal')), field('Avvisami prima (giorni)', num('remindDays', '30'))),
      field('Note', notes),
      error,
      h('div', { class: 'bar' }, h('div', { class: 'grow' }),
        isNew ? null : confirmDelete(`la scadenza ${deadlineName(d)}`, () => remove('deadlines', d.id)),
        h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  };
  const save = async () => {
    error.textContent = '';
    const amount = readMoney(texts.amount);
    const everyMonths = readInt(texts.everyMonths);
    const remindDays = readInt(texts.remindDays);
    if ([amount, everyMonths, remindDays].some(Number.isNaN)) return (error.textContent = 'Importo, mesi e giorni devono essere numeri.');
    if (!isDay(d.due)) return (error.textContent = 'Scegli quando scade.');
    if (d.kind === 'custom' && !d.name.trim()) return (error.textContent = 'Scrivi il nome della scadenza.');
    Object.assign(d, { amount, everyMonths: everyMonths || null, remindDays: remindDays ?? 30 });
    try {
      await put('deadlines', d);
      closeDialog();
      render();
    } catch (e) {
      error.textContent = e.message;
    }
  };
  draw();
  dialog(isNew ? 'Nuova scadenza' : deadlineName(d), body, [closeButton()]);
}

/** A deadline paid or done: the expense goes in the spending, the deadline moves to the next period. */
function payDialog(v, d) {
  const pay = { day: dayKey(), amount: moneyInput(d.amount), files: [] };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const next = nextDue(d);
  const draw = () => {
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: pay.amount });
    amount.addEventListener('input', () => { pay.amount = amount.value; });
    fill(body, 
      h('p', {}, next ? `La prossima scadenza diventa il ${dayText(next, true)}.` : 'La scadenza non si ripete: la segno come fatta.'),
      h('div', { class: 'two' }, field('Giorno', dateInput(pay, 'day')), field('Quanto hai speso (€)', amount)),
      field('Ricevuta (facoltativa)', filesEditor(pay, draw)),
      error,
      h('div', { class: 'bar' }, h('div', { class: 'grow' }), h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Conferma')));
  };
  const save = async () => {
    const amount = readMoney(pay.amount);
    if (Number.isNaN(amount)) return (error.textContent = 'L\'importo non è un numero.');
    if (!isDay(pay.day)) return (error.textContent = 'Scegli il giorno.');
    try {
      if (amount) {
        await put('expenses', { id: uuid(), vehicle: v.id, day: pay.day, category: DEADLINE_EXPENSE[d.kind] ?? 'other', amount, note: deadlineName(d), deadline: d.id, files: pay.files });
      }
      await put('deadlines', next ? { ...d, due: next, amount: amount ?? d.amount } : { ...d, done: true });
      closeDialog();
      render();
      toast(next ? `Fatto. Prossima scadenza: ${dayText(next)}.` : 'Segnata come fatta.');
    } catch (e) {
      error.textContent = e.message;
    }
  };
  draw();
  dialog(`${deadlineName(d)} · ${vehicleName(v)}`, body, [closeButton()]);
}

function expenseDialog(v, original) {
  if (!v) return;
  const isNew = !original;
  const e = original ? structuredClone(original) : { id: uuid(), vehicle: v.id, day: dayKey(), category: 'other', amount: null, note: '', deadline: null, files: [] };
  const texts = { amount: moneyInput(e.amount) };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const draw = () => {
    const amount = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: texts.amount });
    amount.addEventListener('input', () => { texts.amount = amount.value; });
    fill(body, 
      h('div', { class: 'two' }, field('Giorno', dateInput(e, 'day')), field('Importo (€)', amount)),
      field('Categoria', select(EXPENSE_CATEGORIES, e.category, (c) => { e.category = c; })),
      field('Nota', text(e, 'note', { placeholder: 'es. Lavaggio interni, multa ZTL' })),
      field('Ricevute', filesEditor(e, draw)),
      error,
      h('div', { class: 'bar' }, h('div', { class: 'grow' }),
        isNew ? null : confirmDelete('questa spesa', () => remove('expenses', e.id)),
        h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Salva')));
  };
  const save = async () => {
    const amount = readMoney(texts.amount);
    if (Number.isNaN(amount) || !amount) return (error.textContent = 'Scrivi l\'importo.');
    if (!isDay(e.day)) return (error.textContent = 'Scegli il giorno.');
    e.amount = amount;
    try {
      await put('expenses', e);
      closeDialog();
      render();
    } catch (err) {
      error.textContent = err.message;
    }
  };
  draw();
  dialog(isNew ? `Nuova spesa · ${vehicleName(v)}` : 'Spesa', body, [closeButton()]);
}

function kmDialog(v) {
  const reading = { id: uuid(), vehicle: v.id, day: dayKey(), km: null };
  const now = currentKm(v, state.readings, state.jobs);
  const km = h('input', { type: 'text', inputmode: 'numeric', placeholder: now ? NUMBER.format(now) : '85.000', autofocus: true });
  const error = h('p', { class: 'error small' });
  const save = async (event) => {
    event?.preventDefault();
    const value = readInt(km.value);
    if (!Number.isFinite(value)) return (error.textContent = 'Scrivi i km del contachilometri.');
    if (now && value < now && !confirm(`Sono meno degli ultimi km che conosco (${kmText(now)}). Salvo lo stesso?`)) return;
    if (!isDay(reading.day)) return (error.textContent = 'Scegli il giorno.');
    reading.km = value;
    try {
      await put('readings', reading);
      closeDialog();
      render();
      toast('Km aggiornati.');
    } catch (e) {
      error.textContent = e.message;
    }
  };
  dialog(`Km · ${vehicleName(v)}`, h('form', { class: 'stack', onsubmit: save },
    h('div', { class: 'two' }, field('Contachilometri', km), field('Giorno', dateInput(reading, 'day'))),
    now ? h('p', { class: 'sub small' }, `Ultimi km noti: ${kmText(now)}.`) : null,
    error,
    h('div', { class: 'bar' }, h('div', { class: 'grow' }), h('button', { class: 'btn primary', type: 'submit' }, 'Salva'))), [closeButton()]);
  km.focus();
}

// ---------- to do ----------

function agendaView() {
  const list = agenda(data());
  const groups = [
    ['Scaduti', list.filter((e) => e.state.status === 'overdue')],
    ['Presto', list.filter((e) => e.state.status === 'soon')],
    ['Più avanti', list.filter((e) => e.state.status === 'ok')],
  ];
  if (!list.length) {
    return h('div', {}, pageHead('Da fare', 'Tagliandi, sostituzioni e scadenze di tutti i mezzi.'),
      emptyState('calendar', 'Niente da fare', state.vehicles.length ? 'Aggiungi un piano di manutenzione o una scadenza a un veicolo.' : 'Aggiungi prima un veicolo nel garage.'));
  }
  return h('div', {}, pageHead('Da fare', 'Tagliandi, sostituzioni e scadenze di tutti i mezzi, dal più vicino.'),
    groups.filter(([, entries]) => entries.length).map(([title, entries]) => h('div', { class: 'stack', style: 'margin-bottom:22px' },
      h('h2', { class: 'group-title' }, `${title} (${entries.length})`),
      h('div', { class: 'alerts' }, entries.map(agendaRow)))));
}

// ---------- history ----------

function historyView() {
  const f = state.history;
  const q = f.query.trim().toLowerCase();
  const all = state.jobs.filter((j) => vehicleByID(j.vehicle))
    .filter((j) => !f.vehicle || same(j.vehicle, f.vehicle))
    .filter((j) => !f.type || (j.type ?? 'ordinary') === f.type)
    .filter((j) => !q || [j.title, j.shop, j.notes, ...(j.items ?? []).map((k) => ITEM[k] ?? '')].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || (b.km ?? 0) - (a.km ?? 0));
  const search = h('input', { type: 'search', placeholder: 'Cerca: olio, frizione, officina…', value: f.query });
  search.addEventListener('input', () => {
    f.query = search.value;
    const pos = search.selectionStart;
    render();
    const again = document.querySelector('main input[type="search"]');
    again?.focus();
    again?.setSelectionRange(pos, pos);
  });
  const total = all.reduce((s, j) => s + (Number.isFinite(j.cost) ? j.cost : 0), 0);
  const vehicles = activeVehicles();
  const chip = (on, label, onclick) => h('button', { class: `chip ${on ? 'on' : ''}`, onclick }, label);
  return h('div', {},
    pageHead('Storico', `${all.length} ${all.length === 1 ? 'lavoro' : 'lavori'}${total ? ` · ${money(total)}` : ''}`,
      vehicles.length ? h('button', { class: 'btn primary', onclick: () => jobDialog(vehicleByID(f.vehicle) ?? vehicles[0], null) }, icon('plus', 'sm'), 'Nuovo lavoro') : null),
    h('div', { class: 'bar' }, h('div', { class: 'grow' }, search)),
    h('div', { class: 'chips wrap', style: 'margin-bottom:10px' },
      chip(!f.vehicle, 'Tutti i mezzi', () => { f.vehicle = null; render(); }),
      state.vehicles.map((v) => chip(same(f.vehicle, v.id), vehicleName(v), () => { f.vehicle = up(v.id); render(); }))),
    h('div', { class: 'chips wrap', style: 'margin-bottom:18px' },
      chip(!f.type, 'Tutti i lavori', () => { f.type = null; render(); }),
      JOB_TYPES.map(([k, label]) => chip(f.type === k, label, () => { f.type = k; render(); }))),
    all.length ? h('div', { class: 'group' }, all.map((j) => jobRow(j, !f.vehicle)))
      : emptyState('history', 'Nessun lavoro', 'Aggiungi i tagliandi e le riparazioni, anche quelle vecchie, con le foto e le fatture.'));
}

// ---------- spending ----------

function spendingView() {
  const today = dayKey();
  const all = costs(data());
  const year = today.slice(0, 4);
  const from = addMonths(today, -12);
  const PERIODS = [['months', 'Ultimi 12 mesi'], ['year', `Nel ${year}`], ['all', 'Sempre']];
  const list = state.period === 'all' ? all : state.period === 'year' ? all.filter((c) => c.day.startsWith(year)) : all.filter((c) => c.day > from && c.day <= today);
  const sum = totals(list);
  const months = monthly(all, today);
  const top = Math.max(1, ...months.map((m) => m.amount));
  const vehicles = state.vehicles.filter((v) => sum.byVehicle[up(v.id)]);
  const add = () => {
    const v = activeVehicles()[0];
    if (v) expenseDialog(v, null);
  };
  return h('div', { class: 'stats' },
    pageHead('Spese', 'Quanto costano i tuoi mezzi: lavori, bollo, assicurazione e il resto.',
      h('div', { class: 'segmented' }, PERIODS.map(([k, label]) => h('button', { class: state.period === k ? 'on' : '', onclick: () => { state.period = k; render(); } }, label))),
      state.vehicles.length ? h('button', { class: 'btn primary', onclick: add }, icon('plus', 'sm'), 'Spesa') : null),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('div', { class: 'value' }, money(sum.all)), h('span', { class: 'sub small' }, 'in tutto')),
      h('div', { class: 'tile' }, h('div', { class: 'value' }, money(sum.groups.filter(([g]) => g === 'ordinary' || g === 'extraordinary').reduce((s, [, a]) => s + a, 0))), h('span', { class: 'sub small' }, 'in manutenzione')),
      h('div', { class: 'tile' }, h('div', { class: 'value' }, String(list.length)), h('span', { class: 'sub small' }, 'voci di spesa'))),
    section('Mese per mese', 'Gli ultimi 12 mesi, tutti i mezzi.',
      h('div', { class: 'months' }, months.map((m) => h('div', { class: 'month-col', title: money(m.amount) },
        h('span', { class: 'amount' }, m.amount ? NUMBER.format(m.amount) : ''),
        h('div', { class: 'col' }, h('div', { class: 'fill', style: `height:${Math.round((m.amount / top) * 100)}%` })),
        h('span', { class: 'sub small' }, monthText(m.month)))))),
    sum.groups.length ? section('Per tipo', null, groupBars(sum)) : null,
    vehicles.length > 1 ? section('Per mezzo', null, h('div', { class: 'rows' }, vehicles.map((v) => {
      const amount = sum.byVehicle[up(v.id)];
      return h('div', { class: 'hbar' }, h('span', { class: 'label' }, vehicleName(v)),
        h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${Math.round((amount / sum.all) * 100)}%` })),
        h('span', { class: 'amount' }, money(amount)));
    }))) : null,
    list.length ? block('Tutte le voci', null, null, list.slice(0, 200).map((c) => (c.type === 'job' ? jobRow(c.record, true) : expenseRow(c.record, true))))
      : emptyState('chart', 'Nessuna spesa', 'Le spese arrivano dai lavori con il costo, dalle scadenze pagate e da quelle che aggiungi qui.'));
}

// ---------- settings ----------

/** The server's AI: the address of Ollama (tried before it is saved), the model, and SearXNG for the sheets. */
function aiPanel(holder) {
  addTo(holder, h('span', { class: 'sub' }, 'Carico…'));
  api('GET', 'settings').then((settings) => {
    const address = h('input', { type: 'text', placeholder: settings.ollamaDefault || 'http://192.168.1.10:11434', value: settings.ollamaURL || '', autocomplete: 'off', spellcheck: 'false' });
    const searx = h('input', { type: 'text', placeholder: settings.searxDefault || 'http://192.168.1.10:8888 (facoltativo)', value: settings.searxURL || '', autocomplete: 'off', spellcheck: 'false' });
    const model = h('select', {}, h('option', { value: '' }, '—'));
    const note = h('span', { class: 'sub small' });
    const tryButton = h('button', { class: 'btn small', type: 'button' }, 'Prova');
    const saveButton = h('button', { class: 'btn primary small', type: 'button' }, 'Salva');
    let current = settings.aiModel || '';
    const showModels = (models) => {
      fill(model, h('option', { value: '' }, '—'), ...models.map((m) => h('option', { value: m.name, selected: m.name === current }, m.name)));
      if (current && !models.some((m) => m.name === current)) addTo(model, h('option', { value: current, selected: true }, `${current} (non trovato)`));
    };
    const loadModels = async () => {
      const typed = address.value.trim() || settings.ollamaDefault || '';
      if (!typed) {
        showModels([]);
        note.className = 'sub small';
        note.textContent = 'Scrivi l\'indirizzo del tuo Ollama, per esempio http://192.168.1.10:11434, e premi Prova.';
        return;
      }
      tryButton.disabled = true;
      note.className = 'sub small';
      note.textContent = 'Carico i modelli…';
      try {
        const found = await api('GET', `ai/models?url=${encodeURIComponent(typed)}`);
        showModels(found.models);
        note.textContent = found.models.length ? `Ollama risponde (${found.url}): ${found.models.length} modelli.` : 'Ollama risponde ma non ha modelli: scaricane uno.';
      } catch (error) {
        showModels([]);
        note.className = 'error small';
        note.textContent = error.message;
      } finally {
        tryButton.disabled = false;
      }
    };
    saveButton.onclick = async () => {
      saveButton.disabled = true;
      try {
        const saved = await api('PUT', 'settings', { ollamaURL: address.value.trim(), aiModel: model.value, searxURL: searx.value.trim() });
        current = saved.aiModel || '';
        address.value = saved.ollamaURL || '';
        searx.value = saved.searxURL || '';
        state.status.ai = { available: Boolean(saved.ollamaInUse), model: saved.aiModel || null, search: Boolean(saved.searxInUse) };
        toast('Salvato.');
      } catch (error) {
        note.className = 'error small';
        note.textContent = error.message;
      } finally {
        saveButton.disabled = false;
      }
    };
    tryButton.onclick = loadModels;
    address.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); loadModels(); } });
    fill(holder, 
      field('Indirizzo di Ollama', h('div', { class: 'row' }, h('div', { class: 'grow' }, address), tryButton),
        h('span', { class: 'sub small' }, settings.ollamaDefault ? `Vuoto: quello della NAS (${settings.ollamaDefault}).` : 'Il computer o la NAS dove gira Ollama, con la porta (di solito 11434).')),
      note,
      field('Modello', model, h('span', { class: 'sub small' }, 'Per la scheda tecnica va bene un modello che scrive bene in italiano: più è grande, meno sbaglia i dati.')),
      field('SearXNG (facoltativo)', searx, h('span', { class: 'sub small' }, 'Se hai un tuo SearXNG con le risposte JSON attive, la scheda tecnica cerca anche lì oltre che su Wikipedia.')),
      h('div', { class: 'row' }, saveButton),
      h('span', { class: 'sub small' }, 'Per la scheda tecnica il server manda a Wikipedia (e al tuo SearXNG) solo marca, modello, versione, anno e alimentazione: mai targa o telaio.'));
    address.style.width = '100%';
    loadModels();
  }).catch(() => fill(holder, h('span', { class: 'error' }, 'Impostazioni non disponibili.')));
}

function settingsView() {
  const box = h('div', { class: 'stack' });
  const ai = h('div', { class: 'panel' });
  const devices = h('div', { class: 'panel' });
  const VIA = { password: 'con la password', passkey: 'con una passkey', codice: 'con un codice' };
  aiPanel(ai);
  api('GET', 'devices').then(({ devices: list }) => {
    for (const d of list) {
      addTo(devices, h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('div', {}, d.name, d.current ? h('span', { class: 'sub' }, ' (questo browser)') : null),
          h('div', { class: 'sub small' }, new Date(d.seen).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }), ' · ', VIA[d.via] ?? VIA.password)),
        h('button', { class: 'btn small danger', onclick: async () => {
          await api('DELETE', `devices/${d.id}`);
          if (d.current) location.reload(); else render();
        } }, 'Scollega')));
    }
  });
  const userName = h('input', { type: 'text', placeholder: 'Nome utente', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  api('GET', 'account').then((a) => { userName.value = a.user ?? ''; }).catch(() => {});
  const current = h('input', { type: 'password', placeholder: 'Password attuale', autocomplete: 'current-password' });
  const next = h('input', { type: 'password', placeholder: 'Nuova password (facoltativa, almeno 10 caratteri)', autocomplete: 'new-password' });
  const passError = h('div', { class: 'error' });
  addTo(box, 
    pageHead('Impostazioni', 'Aspetto, IA, dispositivi e accesso.'),
    section('Aspetto', 'Scuro o chiaro, in questo browser.', themePicker()),
    section('Collega un dispositivo', 'Un codice per l\'iPhone, l\'iPad o un altro browser, senza scrivere la password.', linkPanel()),
    section('Intelligenza artificiale', 'L\'Ollama di casa che cerca le schede tecniche dei tuoi mezzi.', ai),
    section('Dispositivi collegati', 'Dove è aperto questo account. Scollegane uno per farlo uscire.', devices),
    section('Passkey', 'Entra con Face ID, l\'impronta o il PIN al posto della password.', passkeysPanel()),
    section('Account', 'Nome utente e password, per il sito e per l\'app.',
      h('form', { class: 'panel', onsubmit: async (e) => {
        e.preventDefault();
        try {
          const changed = Boolean(next.value);
          await api('POST', 'account', { current: current.value, user: userName.value, next: next.value });
          current.value = '';
          next.value = '';
          passError.textContent = '';
          toast(changed ? 'Password cambiata: gli altri dispositivi devono riaccedere.' : 'Account aggiornato.', 5000);
          render();
        } catch (error) {
          passError.textContent = error.message;
        }
      } }, h('div', { class: 'two' }, field('Nome utente', userName), field('Password attuale', current)),
      field('Nuova password', next), passError, h('div', {}, h('button', { class: 'btn primary', type: 'submit' }, 'Salva')))),
    h('div', { class: 'bar' },
      h('span', { class: 'sub small grow' }, `Versione del server: ${state.status.version}`),
      h('button', { class: 'btn', onclick: async () => { await api('POST', 'logout'); location.reload(); } }, icon('logout', 'sm'), 'Esci')));
  return box;
}

const LOOKS = [['notte', 'Notte', '#0b0c0e'], ['giorno', 'Giorno', '#eceae4']];

/** The two looks of the site, each drawn in its own colors; the one chosen stays in this browser. */
function themePicker() {
  const current = document.documentElement.dataset.theme === 'giorno' ? 'giorno' : 'notte';
  const choose = (look, page) => {
    document.documentElement.dataset.theme = look;
    try { localStorage.setItem('mg-theme', look); } catch { /* private window: for this page only */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', look === 'giorno' ? 'light' : 'dark');
    render();
  };
  return h('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Aspetto' }, LOOKS.map(([look, name, page]) => h('button', {
    type: 'button', class: `look ${look === current ? 'on' : ''}`, role: 'radio', 'aria-checked': String(look === current), onclick: () => choose(look, page),
  }, h('span', { class: 'swatch-look', 'data-theme': look }, h('span', { class: 'sw-sheet' }, h('i', {}), h('b', {}))),
  h('span', { class: 'row', style: 'gap:5px;justify-content:center' }, look === current ? icon('check', 'xs') : null, name))));
}

/** A code (and its QR) for a new device: works ten minutes, once. */
function linkPanel() {
  const shown = h('div', { class: 'link-code' });
  const make = h('button', { class: 'btn primary', type: 'button' }, 'Crea un codice');
  let timer = null;
  const clear = () => {
    clearInterval(timer);
    fill(shown);
    make.hidden = false;
  };
  make.onclick = async () => {
    try {
      const { code, expires } = await api('POST', 'link');
      const until = new Date(expires);
      const canvas = h('canvas', { class: 'qr', 'aria-label': code });
      makeQR(`mygarage://link?server=${encodeURIComponent(location.origin)}&code=${code}`).toCanvas(canvas, { on: [15, 15, 17], off: [255, 255, 255, 255], pad: 3 });
      fill(shown, canvas,
        h('div', { class: 'code' }, code),
        h('div', { class: 'sub small' }, `Vale fino alle ${until.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`),
        h('button', { class: 'btn small', type: 'button', onclick: async () => { await api('DELETE', 'link'); clear(); toast('Codice annullato.'); } }, 'Annulla il codice'));
      make.hidden = true;
      clearInterval(timer);
      timer = setInterval(() => {
        if (!shown.isConnected) return clearInterval(timer);
        if (Date.now() >= until) {
          clear();
          toast('Codice scaduto: creane un altro.');
        }
      }, 5000);
    } catch (error) {
      toast(error.message, 5000);
    }
  };
  return h('div', { class: 'panel' },
    h('span', {}, 'Per collegare l\'iPhone, l\'iPad o un altro browser senza scrivere la password: crea un codice e inquadra il QR con la fotocamera dell\'iPhone, oppure scrivi il codice nell\'app (Impostazioni → Server → Collega al server → Codice dal sito). Vale 10 minuti e una volta sola.'),
    make, shown,
    h('span', { class: 'sub small' }, 'Oppure, nell\'app: Impostazioni → Server, con questo indirizzo, il nome utente e la password.'),
    h('code', { style: 'font-size:16px' }, location.origin));
}

/** The passkeys of the account: add one from this browser, delete one. */
function passkeysPanel() {
  const panel = h('div', { class: 'panel' },
    h('span', {}, 'Con una passkey entri sul sito con Face ID, l\'impronta o il PIN, senza password. Il server tiene solo la chiave pubblica: anche chi copiasse i suoi file non potrebbe entrare.'));
  const list = h('div', {});
  const show = (passkeys) => list.replaceChildren(...(passkeys.length ? passkeys.map((p) => h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('div', { style: 'font-weight:600' }, p.name),
      h('div', { class: 'sub small' }, `Creata il ${new Date(p.created).toLocaleDateString('it-IT')}`, p.used ? ` · usata il ${new Date(p.used).toLocaleDateString('it-IT')}` : '', ` · ${p.site}`)),
    h('button', { class: 'btn small danger', onclick: async () => {
      if (!confirm(`Togliere la passkey "${p.name}"?`)) return;
      show((await api('DELETE', `passkeys/${encodeURIComponent(p.id)}`)).passkeys);
    } }, 'Togli'))) : [h('span', { class: 'sub small' }, 'Nessuna passkey.')]));
  api('GET', 'passkeys').then((r) => show(r.passkeys)).catch(() => {});
  const name = h('input', { type: 'text', placeholder: 'Nome (es. iPhone, PC di casa)', value: deviceName() });
  const error = h('div', { class: 'error' });
  const add = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    error.textContent = '';
    try {
      show((await addPasskey(name.value.trim() || deviceName())).passkeys);
      state.status.passkeys = true;
      toast('Passkey aggiunta.');
    } catch (e) {
      error.textContent = passkeyError(e);
    }
  } }, icon('fingerprint', 'sm'), 'Aggiungi una passkey');
  addTo(panel, list, canPasskey()
    ? h('div', { class: 'stack' }, field('Nome', name), add, error)
    : h('span', { class: 'sub small' }, 'Le passkey funzionano solo aprendo il sito con il suo dominio in https.'));
  return panel;
}

boot();
