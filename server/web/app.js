// MyGarage on the computer: the same garage as the iPhone app, from the server on the NAS.
// No libraries but a tiny QR maker (qr.mjs); the page is built with DOM calls only (never innerHTML with data).

import { generate as makeQR } from './qr.mjs';
import {
  VEHICLE_KINDS, FUELS, ITEMS, ITEM, INCLUDES, JOB_TYPES, DEADLINE_KINDS, DEADLINE, EXPENSE_CATEGORIES, SPEND_GROUP,
  DEADLINE_EXPENSE, SPEC_LABELS, defaultPlan, dayKey, isDay, daysBetween, addMonths, currentKm, kmPerDay, lastReadingDay,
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
  user: '', menu: false,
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

/** A card: a title with its icon, a line that says what it is for, the content. */
function section(symbol, title, text, ...content) {
  return h('section', { class: 'section' },
    h('div', { class: 'section-head row' },
      h('div', { class: 'grow' }, h('h3', {}, icon(symbol), title), text ? h('p', {}, text) : null)),
    content);
}

/** An element that takes the whole width of a two-column page. */
function wide(el) {
  el.classList.add('wide');
  return el;
}

/** The same with buttons on the right of the title. */
function sectionWith(symbol, title, text, actions, ...content) {
  return h('section', { class: 'section' },
    h('div', { class: 'section-head row' },
      h('div', { class: 'grow' }, h('h3', {}, icon(symbol), title), text ? h('p', {}, text) : null),
      actions),
    content);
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
const EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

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
  return h('span', { class: `pill ${status}` }, text);
}

/** What a plan entry says in one line: "tra 2.300 km · marzo 2027" or "scaduto da 1.200 km". */
function dueLine(s) {
  const parts = [];
  if (s.kmLeft !== null) parts.push(s.kmLeft > 0 ? `tra ${kmText(s.kmLeft)}` : `${kmText(-s.kmLeft)} di ritardo`);
  if (s.dueDay) parts.push(s.daysLeft < 0 ? `scaduto il ${dayText(s.dueDay)}` : `entro il ${dayText(s.dueDay)}`);
  else if (s.predicted) parts.push(`verso il ${dayText(s.predicted)}`);
  return parts.join(' · ');
}

function meter(used, status) {
  if (used === null || used === undefined) return null;
  return h('div', { class: `meter ${status}` }, h('span', { style: `width:${Math.round(Math.min(1, Math.max(0, used)) * 100)}%` }));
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

function render() {
  const app = document.getElementById('app');
  if (!state.status.configured) return fill(app, h('div', { class: 'auth' }, setupView()));
  if (!state.status.signedIn) return fill(app, h('div', { class: 'auth' }, loginView()));
  if (state.tab === 'vehicle' && !vehicleByID(state.vehicle)) state.tab = 'garage';
  const views = { garage: garageView, vehicle: vehicleView, agenda: agendaView, history: historyView, spending: spendingView, settings: settingsView };
  const due = agenda(data()).filter((e) => e.state.status === 'overdue' || e.state.status === 'soon').length;
  const item = ([key, label, symbol, count]) => h('button', {
    class: `nav-item ${state.tab === key || (key === 'garage' && state.tab === 'vehicle') ? 'on' : ''}`,
    'aria-current': state.tab === key ? 'page' : null, onclick: () => go(key),
  }, icon(symbol), h('span', { class: 'grow' }, label), count ? h('span', { class: 'n' }, count) : null);
  const logout = async () => { await api('POST', 'logout'); location.reload(); };
  const vehicles = activeVehicles();
  fill(app, 
    h('div', { class: `shell ${state.menu ? 'open' : ''}` },
      h('aside', { class: 'sidebar' },
        h('div', { class: 'brand' }, h('img', { src: 'icon.png', alt: '' }), 'MyGarage'),
        h('nav', { class: 'nav-list' }, [['garage', 'Garage', 'car'], ['agenda', 'Da fare', 'calendar', due], ['history', 'Storico', 'history'], ['spending', 'Spese', 'chart']].map(item)),
        vehicles.length ? [h('div', { class: 'nav-label' }, 'I tuoi mezzi'),
          h('nav', { class: 'nav-list', style: 'margin-top:0' }, vehicles.map((v) => h('button', {
            class: `nav-item ${state.tab === 'vehicle' && same(state.vehicle, v.id) ? 'on' : ''}`, onclick: () => openVehicle(v.id),
          }, icon(kindIcon(v.kind)), h('span', { class: 'grow' }, vehicleName(v)))))] : null,
        h('div', { class: 'nav-label' }, 'Impostazioni'),
        h('nav', { class: 'nav-list', style: 'margin-top:0' }, item(['settings', 'Impostazioni', 'settings'])),
        h('div', { class: 'spacer' }),
        h('div', { class: 'foot' }, `${vehicles.length} ${vehicles.length === 1 ? 'mezzo' : 'mezzi'} · ${state.jobs.length} ${state.jobs.length === 1 ? 'lavoro' : 'lavori'}`)),
      h('div', { class: 'scrim', onclick: () => { state.menu = false; render(); } }),
      h('div', { class: 'page' },
        h('header', { class: 'topbar' },
          h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: () => { state.menu = !state.menu; render(); } }, icon('menu')),
          h('div', { class: 'top-brand' }, h('img', { src: 'icon.png', alt: '' }), 'MyGarage'),
          h('div', { class: 'grow' }),
          h('div', { class: 'sep' }),
          h('div', { class: 'who' },
            h('span', { class: 'avatar', 'aria-hidden': 'true' }, (state.user || 'M').slice(0, 1).toUpperCase()),
            h('span', { class: 'name' }, state.user)),
          h('button', { class: 'icon-btn', title: 'Esci', 'aria-label': 'Esci', onclick: logout }, icon('logout'))),
        h('main', {}, (views[state.tab] ?? garageView)()))));
}

/** Opens a page of the site. */
function go(key) {
  state.tab = key;
  state.menu = false;
  localStorage.setItem('mg-tab', key);
  render();
  window.scrollTo(0, 0);
}

function openVehicle(id) {
  state.vehicle = up(id);
  localStorage.setItem('mg-vehicle', state.vehicle);
  state.specsError = '';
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

function vehiclePicture(v, cls = '') {
  if (v.photo?.id) return h('img', { src: fileURL(v.photo), alt: '', loading: 'lazy', class: cls });
  return h('span', { class: 'kind-art' }, icon(kindIcon(v.kind)));
}

function garageView() {
  const vehicles = activeVehicles();
  const sold = state.vehicles.filter((v) => v.archived);
  const todo = agenda(data()).filter((e) => e.state.status === 'overdue' || e.state.status === 'soon');
  const add = () => vehicleDialog(null);
  if (!vehicles.length && !sold.length) {
    return h('div', {}, pageHead('Garage', 'I tuoi mezzi, i tagliandi e le scadenze.'),
      emptyState('car', 'Il garage è vuoto', 'Aggiungi la tua auto o la tua moto: ti preparo il piano di manutenzione tipico e ti dico quanti km mancano al prossimo tagliando.',
        h('button', { class: 'btn primary', onclick: add }, icon('plus', 'sm'), 'Aggiungi un veicolo')));
  }
  return h('div', {},
    pageHead('Garage', `${vehicles.length} ${vehicles.length === 1 ? 'mezzo' : 'mezzi'}${todo.length ? ` · ${todo.length} cose da fare presto` : ''}`,
      h('button', { class: 'btn primary', onclick: add }, icon('plus', 'sm'), 'Aggiungi un veicolo')),
    todo.length ? h('div', { class: 'alerts' }, todo.slice(0, 4).map(agendaRow),
      todo.length > 4 ? h('button', { class: 'btn small', onclick: () => go('agenda') }, `Vedi tutte (${todo.length})`) : null) : null,
    h('div', { class: 'grid vgrid' }, vehicles.map(vehicleCard)),
    sold.length ? h('details', { class: 'bought' }, h('summary', {}, `Venduti o non più usati: ${sold.length}`),
      sold.map((v) => h('button', { class: 'bought-row', onclick: () => openVehicle(v.id) }, h('span', { class: 'grow' }, vehicleName(v)), h('span', { class: 'sub' }, vehicleLine(v))))) : null);
}

function vehicleCard(v) {
  const f = facts(v);
  const next = headline(v, data());
  return h('button', { class: 'card vcard', onclick: () => openVehicle(v.id) },
    h('div', { class: 'pic' }, vehiclePicture(v)),
    h('div', { class: 'meta' },
      h('div', { class: 'name' }, vehicleName(v)),
      h('div', { class: 'line' }, vehicleLine(v) || VEHICLE_KIND[v.kind] || '', v.plate ? h('span', { class: 'plate' }, v.plate) : null),
      h('div', { class: 'line' }, icon('gauge', 'sm'), kmText(f.km)),
      next ? h('div', { class: 'line next' }, pill(next.state.status, taskName(next.record)), h('span', {}, dueLine(next.state))) : h('div', { class: 'line' }, 'Nessun piano di manutenzione')));
}

function agendaRow(entry) {
  const { record, vehicle, state: s } = entry;
  const isTask = entry.type === 'task';
  const title = isTask ? taskName(record) : deadlineName(record);
  const detail = isTask ? dueLine(s) : `${s.daysLeft < 0 ? 'scaduta' : 'scade'} il ${dayText(record.due)} (${inDays(s.daysLeft)})`;
  const open = () => (isTask ? taskDialog(vehicle, record) : deadlineDialog(vehicle, record));
  return h('div', { class: `agenda-row ${s.status}` },
    h('span', { class: 'mark' }, icon(isTask ? 'wrench' : 'calendar', 'sm')),
    h('button', { class: 'grow link-like', onclick: open },
      h('div', { class: 'name' }, title, h('span', { class: 'sub' }, ` · ${vehicleName(vehicle)}`)),
      h('div', { class: 'sub small' }, detail)),
    pill(s.status),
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
  return h('div', { class: 'vehicle' },
    h('div', { class: 'vehicle-head' },
      h('div', { class: 'vpic' }, vehiclePicture(v)),
      h('div', { class: 'grow' },
        h('h1', {}, vehicleName(v)),
        h('p', { class: 'sub' }, [vehicleLine(v), FUEL[v.fuel]].filter(Boolean).join(' · ') || VEHICLE_KIND[v.kind]),
        h('div', { class: 'chips wrap' },
          v.plate ? h('span', { class: 'plate big' }, v.plate) : null,
          v.archived ? h('span', { class: 'badge' }, 'Venduto') : null),
        h('div', { class: 'measures' },
          h('div', { class: 'measure' }, h('strong', {}, kmText(f.km)), h('span', {}, f.lastDay ? `al ${dayText(f.lastDay)}` : 'km')),
          f.rate ? h('div', { class: 'measure' }, h('strong', {}, `${NUMBER.format(f.rate * 365)} km`), h('span', {}, 'all\'anno, di solito')) : null,
          h('div', { class: 'measure' }, h('strong', {}, String(jobs.length)), h('span', {}, jobs.length === 1 ? 'lavoro' : 'lavori'))),
        h('div', { class: 'actions wrap' },
          h('button', { class: 'btn primary', onclick: () => kmDialog(v) }, icon('gauge', 'sm'), 'Aggiorna i km'),
          h('button', { class: 'btn', onclick: () => jobDialog(v, null) }, icon('wrench', 'sm'), 'Nuovo lavoro'),
          h('button', { class: 'btn', onclick: () => vehicleDialog(v) }, icon('edit', 'sm'), 'Modifica')))),
    next ? heroCard(v, next) : null,
    h('div', { class: 'cols' },
      h('div', { class: 'col' },
        sectionWith('wrench', 'Piano di manutenzione', 'Ogni voce con ogni quanto si fa: per km, per tempo o tutti e due.',
          h('div', { class: 'row' },
            f.plan.length ? null : h('button', { class: 'btn small', onclick: () => addTypicalPlan(v) }, 'Piano tipico'),
            h('button', { class: 'btn small', onclick: () => taskDialog(v, null) }, icon('plus', 'sm'), 'Voce')),
          f.plan.length ? f.plan.map(({ task, state: s }) => planRow(v, task, s)) : h('p', { class: 'sub' }, 'Nessuna voce. Con "Piano tipico" metto quelle di solito previste per questo tipo di veicolo: poi controllale col libretto.'),
          assumed ? h('p', { class: 'sub small' }, 'Le voci senza un lavoro nello storico partono da quando hai aggiunto il veicolo. Aggiungi i vecchi tagliandi nello storico, o scrivi in ogni voce quando l\'hai fatta l\'ultima volta.') : null),
        sectionWith('calendar', 'Scadenze', 'Revisione, bollo, assicurazione, gomme…',
          h('button', { class: 'btn small', onclick: () => deadlineDialog(v, null) }, icon('plus', 'sm'), 'Scadenza'),
          f.dues.length ? f.dues.map(({ deadline, state: s }) => dueRow(v, deadline, s)) : h('p', { class: 'sub' }, 'Nessuna scadenza.')),
        specsSection(v)),
      h('div', { class: 'col' },
        sectionWith('history', 'Storico dei lavori', 'Tagliandi, sostituzioni e riparazioni, con foto e fatture.',
          h('button', { class: 'btn small', onclick: () => jobDialog(v, null) }, icon('plus', 'sm'), 'Lavoro'),
          jobs.length ? jobs.map((j) => jobRow(j)) : h('p', { class: 'sub' }, 'Ancora nessun lavoro. Aggiungi anche quelli vecchi: il piano li usa per sapere quando tocca di nuovo.')),
        vehicleSpending(v),
        notesSection(v))));
}

function heroCard(v, next) {
  const s = next.state;
  const name = taskName(next.record).toLowerCase();
  // The big number is the limit that comes first: the km, or the date when it has passed or comes sooner.
  const lateByTime = s.daysLeft !== null && s.daysLeft < 0 && !(s.kmLeft !== null && s.kmLeft <= 0);
  const byTime = s.kmLeft === null || lateByTime || (s.dueDay && s.predicted && s.dueDay < s.predicted && s.kmLeft > 0);
  let big;
  let caption;
  if (byTime && s.daysLeft !== null) {
    big = s.daysLeft < 0 ? `Scaduto da ${inDays(s.daysLeft).replace(/ fa$/, '')}` : s.daysLeft <= 1 ? inDays(s.daysLeft).replace(/^./, (c) => c.toUpperCase()) : inDays(s.daysLeft).replace(/^tra /, '');
    caption = s.daysLeft < 0 ? `${taskName(next.record)}: è passato il tempo` : `al prossimo: ${name}`;
  } else if (s.kmLeft !== null) {
    big = kmText(Math.abs(s.kmLeft));
    caption = s.kmLeft > 0 ? `al prossimo: ${name}` : `oltre il limite: ${name}`;
  } else {
    big = '—';
    caption = taskName(next.record);
  }
  return h('div', { class: `hero ${s.status}` },
    h('div', { class: 'grow' },
      h('div', { class: 'sub small' }, 'Prossimo intervento'),
      h('div', { class: 'big' }, big),
      h('div', {}, caption),
      h('div', { class: 'sub small' }, [s.dueKm ? `a ${kmText(s.dueKm)}${byTime && s.kmLeft > 0 ? ` (mancano ${kmText(s.kmLeft)})` : ''}` : null, s.dueDay ? `${s.daysLeft < 0 ? 'era entro' : 'entro'} il ${dayText(s.dueDay)}` : null, s.predicted && !s.dueDay ? `verso il ${dayText(s.predicted)}` : null].filter(Boolean).join(' · ')),
      meter(s.used, s.status)),
    h('div', { class: 'col-actions' },
      pill(s.status),
      h('button', { class: 'btn primary small', onclick: () => jobDialog(v, null, [taskKey(next.record)]) }, icon('check', 'sm'), 'Segna come fatto')));
}

function planRow(v, task, s) {
  const last = s.last?.day || s.last?.km !== null && s.last?.km !== undefined
    ? `Ultima: ${[s.last.day ? dayText(s.last.day) : null, Number.isFinite(s.last.km) ? kmText(s.last.km) : null].filter(Boolean).join(' · ')}${s.last.assumed ? ' (da quando l\'hai aggiunto)' : ''}`
    : 'Mai fatta';
  const every = [task.everyKm ? `ogni ${kmText(task.everyKm)}` : null, task.everyMonths ? `ogni ${task.everyMonths} mesi` : null].filter(Boolean).join(' o ');
  return h('div', { class: `plan-row ${s.status}` },
    h('button', { class: 'grow link-like', onclick: () => taskDialog(v, task) },
      h('div', { class: 'row' }, h('span', { class: 'name grow' }, taskName(task)), pill(s.status)),
      h('div', { class: 'sub small' }, every || 'Senza intervallo'),
      h('div', { class: 'sub small' }, last),
      s.status !== 'unknown' && s.status !== 'paused' ? h('div', { class: 'small due' }, dueLine(s)) : null,
      meter(s.used, s.status)),
    h('button', { class: 'icon-btn small', title: 'Fatto adesso', 'aria-label': `${taskName(task)}: fatto adesso`, onclick: () => jobDialog(v, null, [taskKey(task)]) }, icon('check', 'sm')));
}

function dueRow(v, d, s) {
  return h('div', { class: `plan-row ${s.status}` },
    h('button', { class: 'grow link-like', onclick: () => deadlineDialog(v, d) },
      h('div', { class: 'row' }, h('span', { class: 'name grow' }, deadlineName(d)), pill(s.status)),
      h('div', { class: 'sub small' }, d.done ? 'Fatta' : `${s.daysLeft < 0 ? 'Scaduta' : 'Scade'} il ${dayText(d.due)} · ${inDays(s.daysLeft)}`),
      h('div', { class: 'sub small' }, [d.everyMonths ? `ogni ${d.everyMonths} mesi` : 'una volta', Number.isFinite(d.amount) ? money(d.amount) : null].filter(Boolean).join(' · '))),
    d.done ? null : h('button', { class: 'btn small', onclick: () => payDialog(v, d) }, d.kind === 'inspection' ? 'Fatta' : 'Pagata'));
}

function jobRow(j, showVehicle = false) {
  const v = vehicleByID(j.vehicle);
  const names = (j.items ?? []).map((k) => ITEM[k] ?? taskName(state.tasks.find((t) => same(t.id, k)) ?? { kind: 'custom', name: 'Voce tolta' }));
  const title = j.title?.trim() || names.slice(0, 3).join(', ') || 'Lavoro';
  const photos = (j.files ?? []).filter((f) => f.type !== 'pdf').length;
  const pdfs = (j.files ?? []).filter((f) => f.type === 'pdf').length;
  return h('button', { class: 'job-row', onclick: () => jobDialog(v, j) },
    h('div', { class: 'when' }, h('strong', {}, dayText(j.day)), h('span', { class: 'sub small' }, Number.isFinite(j.km) ? kmText(j.km) : '')),
    h('div', { class: 'grow' },
      h('div', { class: 'name' }, title),
      h('div', { class: 'sub small' }, [showVehicle && v ? vehicleName(v) : null, j.shop || (j.diy ? 'Fatto da me' : null), names.length > 3 || j.title ? names.join(', ') : null].filter(Boolean).join(' · ')),
      h('div', { class: 'chips wrap' },
        h('span', { class: `badge ${j.type === 'extraordinary' ? 'extra' : ''}` }, JOB_TYPE[j.type] ?? 'Ordinaria'),
        photos ? h('span', { class: 'badge muted' }, icon('photo', 'xs'), String(photos)) : null,
        pdfs ? h('span', { class: 'badge muted' }, icon('file', 'xs'), String(pdfs)) : null)),
    h('div', { class: 'cost' }, Number.isFinite(j.cost) ? money(j.cost) : ''));
}

function vehicleSpending(v) {
  const list = costs({ jobs: of('jobs', v), expenses: of('expenses', v) });
  const year = String(new Date().getFullYear());
  const thisYear = totals(list.filter((c) => c.day.startsWith(year)));
  const all = totals(list);
  const perKm = costPerKm(list, kmPerDay(v, state.readings, state.jobs));
  const recent = of('expenses', v).sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')).slice(0, 5);
  return sectionWith('chart', 'Spese', 'Lavori, bollo, assicurazione e il resto.',
    h('button', { class: 'btn small', onclick: () => expenseDialog(v, null) }, icon('plus', 'sm'), 'Spesa'),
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
    h('div', { class: 'when' }, h('strong', {}, dayText(e.day))),
    h('div', { class: 'grow' }, h('div', { class: 'name' }, EXPENSE[e.category] ?? 'Altro'),
      h('div', { class: 'sub small' }, [showVehicle && v ? vehicleName(v) : null, e.note].filter(Boolean).join(' · '))),
    h('div', { class: 'cost' }, money(e.amount)));
}

function groupBars(sum) {
  const top = sum.groups[0]?.[1] || 1;
  return h('div', { class: 'rows' }, sum.groups.map(([group, amount]) => h('div', { class: 'hbar' },
    h('span', { class: 'label' }, SPEND_GROUP[group] ?? group),
    h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${Math.max(3, Math.round((amount / top) * 100))}%` })),
    h('span', { class: 'amount' }, money(amount)))));
}

function notesSection(v) {
  const facts = [
    v.plate ? ['Targa', v.plate] : null,
    v.vin ? ['Telaio', v.vin] : null,
    isDay(v.registered) ? ['Immatricolazione', dayText(v.registered)] : null,
    isDay(v.startDay) ? ['Nel garage dal', `${dayText(v.startDay)}${Number.isFinite(v.startKm) ? ` · ${kmText(v.startKm)}` : ''}`] : null,
  ].filter(Boolean);
  const readings = odometer(v, state.readings, []).slice(-6).reverse();
  if (!facts.length && !v.notes && !readings.length) return null;
  return section('doc', 'Dati e note', null,
    facts.map(([k, value]) => h('div', { class: 'info' }, h('span', {}, k), h('span', {}, value))),
    v.notes ? h('p', { class: 'prose' }, v.notes) : null,
    readings.length ? h('details', {}, h('summary', { class: 'sub small' }, 'Letture dei km'),
      h('div', { class: 'rows' }, readings.map((r) => h('div', { class: 'info' }, h('span', {}, dayText(r.day)), h('span', {}, kmText(r.km)))))) : null);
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
  return sectionWith('sparkles', 'Scheda tecnica', 'Cercata su internet dall\'IA del tuo server: valori indicativi, controlla sempre il libretto.', button,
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
      h('button', { class: 'btn small danger', onclick: async () => { await put('vehicles', { ...vehicleByID(v.id), specs: null }); render(); } }, 'Togli la scheda')] : null);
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
  const v = original ? structuredClone(original) : { id: uuid(), name: '', kind: 'car', fuel: 'petrol', make: '', model: '', version: '', plate: '', vin: '', notes: '', startDay: dayKey(), archived: false, photo: null, year: null, registered: null, startKm: null };
  const extra = { plan: true, inspection: '', tax: '', insurance: '', km: intInput(v.startKm) };
  const body = h('div', { class: 'stack' });
  const error = h('p', { class: 'error small' });
  const photoInput = h('input', { type: 'file', accept: 'image/*', hidden: true });
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files[0];
    photoInput.value = '';
    if (!file) return;
    try {
      const saved = await upload(file);
      v.photo = { id: saved.id, type: saved.type };
      draw();
    } catch (e) {
      error.textContent = e.message;
    }
  });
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
      h('div', { class: 'row' },
        h('div', { class: 'vpic small' }, vehiclePicture(v)),
        h('div', { class: 'stack' },
          h('button', { class: 'btn small', type: 'button', onclick: () => photoInput.click() }, icon('photo', 'sm'), v.photo ? 'Cambia la foto' : 'Aggiungi una foto'),
          v.photo ? h('button', { class: 'btn small danger', type: 'button', onclick: () => { v.photo = null; draw(); } }, 'Togli la foto') : null),
        photoInput),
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
  const draw = () => {
    const num = (key, placeholder, inputmode = 'numeric') => {
      const el = h('input', { type: 'text', inputmode, placeholder, value: texts[key] });
      el.addEventListener('input', () => { texts[key] = el.value; });
      return el;
    };
    const notes = h('textarea', {});
    notes.value = task.notes ?? '';
    notes.addEventListener('input', () => { task.notes = notes.value; });
    const kinds = [...ITEMS, ['custom', 'Altro (scrivi tu)']];
    const state0 = taskState(task, { jobs: state.jobs, km: currentKm(v, state.readings, state.jobs), rate: kmPerDay(v, state.readings, state.jobs), vehicle: v });
    fill(body, 
      field('Voce', select(kinds, task.kind, (k) => { task.kind = k; draw(); })),
      task.kind === 'custom' ? field('Nome', text(task, 'name', { placeholder: 'es. Olio differenziale' })) : field('Nome (facoltativo)', text(task, 'name', { placeholder: ITEM[task.kind] })),
      h('div', { class: 'two' }, field('Ogni quanti km', num('everyKm', '15.000')), field('Ogni quanti mesi', num('everyMonths', '12'))),
      h('p', { class: 'sub small' }, 'Basta uno dei due; con tutti e due vale quello che arriva prima.'),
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
    all.length ? h('div', { class: 'rows' }, all.map((j) => jobRow(j, !f.vehicle)))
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
    section('chart', 'Mese per mese', 'Gli ultimi 12 mesi, tutti i mezzi.',
      h('div', { class: 'months' }, months.map((m) => h('div', { class: 'month-col', title: money(m.amount) },
        h('span', { class: 'amount' }, m.amount ? NUMBER.format(m.amount) : ''),
        h('div', { class: 'col' }, h('div', { class: 'fill', style: `height:${Math.round((m.amount / top) * 100)}%` })),
        h('span', { class: 'sub small' }, monthText(m.month)))))),
    sum.groups.length ? section('receipt', 'Per tipo', null, groupBars(sum)) : null,
    vehicles.length > 1 ? section('car', 'Per mezzo', null, h('div', { class: 'rows' }, vehicles.map((v) => {
      const amount = sum.byVehicle[up(v.id)];
      return h('div', { class: 'hbar' }, h('span', { class: 'label' }, vehicleName(v)),
        h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${Math.round((amount / sum.all) * 100)}%` })),
        h('span', { class: 'amount' }, money(amount)));
    }))) : null,
    wide(list.length ? section('history', 'Tutte le voci', null, h('div', { class: 'rows' }, list.slice(0, 200).map((c) => (c.type === 'job' ? jobRow(c.record, true) : expenseRow(c.record, true)))))
      : emptyState('chart', 'Nessuna spesa', 'Le spese arrivano dai lavori con il costo, dalle scadenze pagate e da quelle che aggiungi qui.')));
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
    section('palette', 'Aspetto', 'I colori del sito, in questo browser.', themePicker()),
    section('link', 'Collega un dispositivo', 'Un codice per l\'iPhone, l\'iPad o un altro browser, senza scrivere la password.', linkPanel()),
    section('sparkles', 'Intelligenza artificiale', 'L\'Ollama di casa che cerca le schede tecniche dei tuoi mezzi.', ai),
    section('devices', 'Dispositivi collegati', 'Dove è aperto questo account. Scollegane uno per farlo uscire.', devices),
    section('fingerprint', 'Passkey', 'Entra con Face ID, l\'impronta o il PIN al posto della password.', passkeysPanel()),
    section('user', 'Account', 'Nome utente e password, per il sito e per l\'app.',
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

const LOOKS = [['garage', 'Garage', '#181c24'], ['power', 'Power', '#262642'], ['ombra', 'Ombra', '#0f0f11'], ['bosco', 'Bosco', '#12211c'], ['carta', 'Carta', '#f1f2f6']];

/** The five looks of the app, each drawn in its own colors; the one chosen stays in this browser. */
function themePicker() {
  const current = document.documentElement.dataset.theme || 'garage';
  const choose = (look, page) => {
    document.documentElement.dataset.theme = look;
    try { localStorage.setItem('mg-theme', look); } catch { /* private window: for this page only */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', look === 'carta' ? 'light' : 'dark');
    render();
  };
  return h('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Aspetto' }, LOOKS.map(([look, name, page]) => h('button', {
    type: 'button', class: `look ${look === current ? 'on' : ''}`, role: 'radio', 'aria-checked': String(look === current), onclick: () => choose(look, page),
  }, h('span', { class: 'swatch-look', 'data-theme': look }, h('span', { class: 'bar-look' }, h('i', {})), h('span', { class: 'pill-look' })),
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
    h('code', { style: 'font-size:16px;color:var(--accent)' }, location.origin));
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
