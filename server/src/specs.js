// The technical sheet of a vehicle, looked up on the internet and written by the house's AI.
// The server searches Wikipedia (Italian and English) and, when one is set, the user's own SearXNG;
// the pages found go to Ollama, which keeps what fits this exact vehicle. Only the make, the model,
// the version, the year and the fuel leave the house: never the plate or the frame number.

/** The fields of the sheet, in the order they are shown. The app and the site have the same list. */
export const SPEC_KEYS = [
  'engine', 'engineCode', 'displacement', 'power', 'torque', 'gearbox', 'drive', 'consumption', 'emissions',
  'topSpeed', 'acceleration', 'weight', 'dimensions', 'tank', 'range', 'oil', 'coolant', 'tyres', 'pressure',
  'battery', 'sparkPlugs', 'timing', 'serviceInterval', 'production',
];

const HINTS = {
  engine: 'motore: tipo, cilindri, alimentazione (es. "1.2 Fire 4 cilindri benzina")',
  engineCode: 'codice motore del costruttore (es. "169A4000")',
  displacement: 'cilindrata in cm³',
  power: 'potenza in kW e CV',
  torque: 'coppia massima in Nm e a quanti giri',
  gearbox: 'cambio (manuale/automatico, marce)',
  drive: 'trazione (anteriore, posteriore, integrale; per le moto la trasmissione finale)',
  consumption: 'consumo medio (l/100 km o kWh/100 km), ciclo',
  emissions: 'classe Euro e CO2 g/km',
  topSpeed: 'velocità massima in km/h',
  acceleration: 'accelerazione 0-100 km/h in secondi',
  weight: 'massa in ordine di marcia in kg',
  dimensions: 'lunghezza × larghezza × altezza in mm',
  tank: 'capacità del serbatoio in litri (per le elettriche la batteria in kWh)',
  range: 'autonomia (solo elettriche e ibride plug-in)',
  oil: 'olio motore: gradazione/specifica e quantità con filtro',
  coolant: 'liquido refrigerante: tipo e quantità',
  tyres: 'misura dei pneumatici di serie',
  pressure: 'pressione dei pneumatici anteriori/posteriori in bar',
  battery: 'batteria di servizio 12 V (Ah, A)',
  sparkPlugs: 'candele (tipo) o candelette',
  timing: 'distribuzione: cinghia o catena, e ogni quanto si sostituisce',
  serviceInterval: 'intervallo del tagliando previsto dal costruttore (km e mesi)',
  production: 'anni di produzione di questa generazione',
};

const UA = 'MyGarage-server/0.1 (self-hosted vehicle maintenance app)';
const BLANK = /^(|unknown|sconosciut[oa]|n\/?[ad]|non (disponibile|noto|nota|specificat[oa])|none|nessun[oa]?|-|—|\?)$/i;

function clip(text, n) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > n ? `${value.slice(0, n)}…` : value;
}

/** What is asked about: the words of the vehicle that can leave the house. */
export function describeVehicle(v) {
  const kinds = { car: 'auto', moto: 'moto', scooter: 'scooter', van: 'furgone', camper: 'camper', other: 'veicolo' };
  const fuels = { petrol: 'benzina', diesel: 'diesel', lpg: 'benzina/GPL', cng: 'benzina/metano', hybrid: 'ibrida', plugin: 'ibrida plug-in', electric: 'elettrica', other: '' };
  const text = (value, n = 60) => clip(typeof value === 'string' ? value : '', n);
  const year = Number.isInteger(v?.year) && v.year > 1900 && v.year < 2100 ? v.year : null;
  return {
    kind: kinds[v?.kind] ?? 'veicolo',
    make: text(v?.make),
    model: text(v?.model),
    version: text(v?.version, 80),
    year,
    fuel: fuels[v?.fuel] ?? '',
  };
}

async function getJSON(fetcher, url, timeout = 12_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error(`${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Wiki markup made readable enough for a model: no references, comments or files. */
export function plainWikitext(text) {
  return String(text ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\[\[(?:File|Immagine|Image|Categoria|Category):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/'{2,}/g, '')
    .replace(/<br\s*\/?>/gi, '; ')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const TECH_SECTION = /(motorizzazion|caratteristiche tecniche|dati tecnici|scheda tecnica|motori|versioni|engine|specification|powertrain|technical)/i;

/** The best page of one Wikipedia about the vehicle: its opening (with the infobox) and its engines. */
async function wikipedia(fetcher, lang, query) {
  const base = `https://${lang}.wikipedia.org/w/api.php?format=json&utf8=1&formatversion=2`;
  const found = await getJSON(fetcher, `${base}&action=query&list=search&srnamespace=0&srlimit=1&srsearch=${encodeURIComponent(query)}`);
  const title = found?.query?.search?.[0]?.title;
  if (!title) return null;
  const page = encodeURIComponent(title);
  const lead = await getJSON(fetcher, `${base}&action=parse&page=${page}&prop=wikitext|sections&section=0&redirects=1`).catch(() => null);
  let text = plainWikitext(lead?.parse?.wikitext ?? '').slice(0, 4500);
  const all = await getJSON(fetcher, `${base}&action=parse&page=${page}&prop=sections&redirects=1`).catch(() => null);
  const tech = (all?.parse?.sections ?? []).filter((s) => TECH_SECTION.test(s.line ?? '')).slice(0, 2);
  for (const section of tech) {
    const part = await getJSON(fetcher, `${base}&action=parse&page=${page}&prop=wikitext&section=${encodeURIComponent(section.index)}&redirects=1`).catch(() => null);
    const body = plainWikitext(part?.parse?.wikitext ?? '');
    if (body) text += `\n\n== ${section.line} ==\n${body.slice(0, 4000)}`;
  }
  if (!text.trim()) return null;
  return { title: `Wikipedia (${lang}) – ${title}`, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, text };
}

/** The first results of the user's SearXNG (its JSON answer must be switched on): titles and snippets only. */
async function searxng(fetcher, address, query) {
  const data = await getJSON(fetcher, `${address}/search?format=json&language=it&q=${encodeURIComponent(query)}`);
  return (data?.results ?? []).slice(0, 6)
    .filter((r) => typeof r.url === 'string' && /^https?:\/\//.test(r.url))
    .map((r) => ({ title: clip(r.title, 120), url: r.url, text: clip(r.content, 600) }))
    .filter((r) => r.text);
}

/** Everything found about the vehicle, best first, at most about 14,000 characters in all. */
export async function lookUp(vehicle, { fetcher = fetch, searx = '' } = {}) {
  const v = describeVehicle(vehicle);
  const name = [v.make, v.model].filter(Boolean).join(' ');
  if (!name) return [];
  const sources = [];
  for (const lang of ['it', 'en']) {
    try {
      const page = await wikipedia(fetcher, lang, name);
      if (page && !sources.some((s) => s.url === page.url)) sources.push(page);
    } catch {
      // Wikipedia not reachable: the other sources and the model's own knowledge.
    }
  }
  if (searx) {
    try {
      const query = [name, v.version, v.year, 'scheda tecnica'].filter(Boolean).join(' ');
      sources.push(...await searxng(fetcher, searx, query));
    } catch {
      // SearXNG off or without JSON: the rest.
    }
  }
  let room = 14_000;
  const kept = [];
  for (const source of sources) {
    if (room <= 300) break;
    const text = source.text.slice(0, room);
    room -= text.length;
    kept.push({ ...source, text });
  }
  return kept;
}

export const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    ...Object.fromEntries(SPEC_KEYS.map((k) => [k, { type: 'string' }])),
    sources: { type: 'array', items: { type: 'integer' } },
  },
  required: ['summary', ...SPEC_KEYS, 'sources'],
};

export function prompt(vehicle, sources) {
  const v = describeVehicle(vehicle);
  const what = [v.kind, v.make, v.model, v.version].filter(Boolean).join(' ');
  const lines = [
    `Veicolo: ${what}${v.year ? `, anno ${v.year}` : ''}${v.fuel ? `, alimentazione ${v.fuel}` : ''}.`,
    '',
  ];
  if (sources.length) {
    lines.push('Fonti trovate su internet. Possono parlare anche di altre versioni o generazioni dello stesso modello: usa solo i dati di questo veicolo preciso (motore, anno, alimentazione).');
    sources.forEach((s, i) => lines.push('', `[${i + 1}] ${s.title}`, s.text));
    lines.push('');
  } else {
    lines.push('Non ho trovato fonti su internet: usa solo quello che sai con certezza.', '');
  }
  lines.push(
    'Compila la scheda tecnica di questo veicolo. Ogni valore breve, con l\'unità di misura (es. "51 kW (69 CV)", "175/65 R14", "5W-40, 3,1 l con filtro").',
    'Se un dato non è nelle fonti e non lo sai con certezza, scrivi "" (stringa vuota): meglio vuoto che inventato.',
    'summary: una o due frasi sul veicolo (generazione, anni, carattere), in italiano.',
    'sources: i numeri delle fonti che hai usato davvero (vuoto se nessuna).',
    '',
    'Campi:',
    ...SPEC_KEYS.map((k) => `- ${k}: ${HINTS[k]}`),
  );
  return lines.join('\n');
}

/** The model's JSON, kept to the fields of the sheet, with the sources it says it used. */
export function cleanSheet(text, sources, by, day) {
  let raw;
  try {
    raw = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    const match = String(text ?? '').match(/\{[\s\S]*\}/);
    try {
      raw = match ? JSON.parse(match[0]) : {};
    } catch {
      raw = {};
    }
  }
  const items = [];
  for (const k of SPEC_KEYS) {
    const value = clip(typeof raw?.[k] === 'number' ? String(raw[k]) : raw?.[k], 140);
    if (typeof raw?.[k] !== 'string' && typeof raw?.[k] !== 'number') continue;
    if (BLANK.test(value)) continue;
    items.push({ key: k, value });
  }
  const used = Array.isArray(raw?.sources) ? raw.sources.filter((n) => Number.isInteger(n) && n >= 1 && n <= sources.length) : [];
  // Some models leave the list empty even when they read the pages: then every page counts.
  const shown = (used.length ? [...new Set(used)].map((n) => sources[n - 1]) : sources).map((s) => ({ title: s.title, url: s.url }));
  return { items, summary: clip(raw?.summary, 400), sources: shown, by, day };
}
