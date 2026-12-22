// A photo of the model for a vehicle that has none of its own, from Wikipedia. The server searches
// the Italian and the English Wikipedia for the make and the model and offers the picture of each
// page found, with its author and licence (free pictures only); the one chosen is kept with the
// files of the garage. Only the make and the model leave the house: never the plate or the frame
// number. Pictures come from Wikimedia's own picture hosts (upload and thumb) and from nowhere else.

const UA = 'MyGarage-server/0.1 (self-hosted vehicle maintenance app)';
const LANGS = ['it', 'en'];
const PICTURES = /^https:\/\/(upload|thumb)\.wikimedia\.org\//;
/** Widths Wikimedia keeps ready: the small one to choose from, the large one to keep. */
const SMALL = 500;
const LARGE = 1920;

function clip(text, n) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > n ? `${value.slice(0, n)}…` : value;
}

/** The words searched: make and model. */
export function photoQuery(vehicle) {
  const word = (value) => clip(typeof value === 'string' ? value : '', 60);
  return [word(vehicle?.make), word(vehicle?.model)].filter(Boolean).join(' ');
}

async function ask(fetcher, url, accept, timeout) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(url, { headers: { 'user-agent': UA, accept }, signal: controller.signal });
    if (!response.ok) throw new Error(`${response.status}`);
    return accept === 'application/json' ? await response.json() : Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

/** The bytes of a picture: from Wikimedia only, a real JPEG or PNG, not larger than `max`. */
async function download(fetcher, url, max) {
  if (typeof url !== 'string' || !PICTURES.test(url)) throw new Error('Indirizzo della foto non ammesso.');
  const bytes = await ask(fetcher, url, 'image/jpeg,image/png', 30_000);
  if (bytes.length > max) throw new Error('La foto è troppo grande.');
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!png && !jpeg) throw new Error('Non è una foto.');
  return { bytes, type: png ? 'png' : 'jpg' };
}

const plain = (html) => clip(String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z]+;/g, ' '), 70);
const sameFile = (a, b) => a.replace(/_/g, ' ').toLowerCase() === b.replace(/_/g, ' ').toLowerCase();

/** "Foto: Vauxford · CC BY-SA 4.0 · Wikimedia Commons". */
function creditOf(meta) {
  const author = plain(meta?.Artist?.value);
  const licence = plain(meta?.LicenseShortName?.value);
  return `Foto: ${[author, licence, 'Wikimedia Commons'].filter(Boolean).join(' · ')}`;
}

/** Where each file is, at a width, with its author and licence. */
async function pictures(fetcher, lang, files, width) {
  const base = `https://${lang}.wikipedia.org/w/api.php?format=json&utf8=1&formatversion=2&action=query`;
  const titles = files.map((f) => `File:${f}`).join('|');
  const info = await ask(fetcher, `${base}&titles=${encodeURIComponent(titles)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${width}&iiextmetadatafilter=Artist|LicenseShortName`, 'application/json', 12_000);
  const out = [];
  for (const file of files) {
    const page = (info?.query?.pages ?? []).find((p) => typeof p.title === 'string' && sameFile(p.title.replace(/^[^:]+:/, ''), file));
    const image = page?.imageinfo?.[0];
    const url = image?.thumburl || image?.url;
    if (!url || !PICTURES.test(url)) continue;
    out.push({ file, url, credit: creditOf(image.extmetadata), source: typeof image.descriptionurl === 'string' ? image.descriptionurl : '' });
  }
  return out;
}

/** The pages one Wikipedia has about these words, each with the name of its picture. */
async function pages(fetcher, lang, query) {
  const base = `https://${lang}.wikipedia.org/w/api.php?format=json&utf8=1&formatversion=2&action=query`;
  const found = await ask(fetcher, `${base}&generator=search&gsrnamespace=0&gsrlimit=8&gsrsearch=${encodeURIComponent(query)}&prop=pageimages&piprop=name&pilicense=free`, 'application/json', 12_000);
  return (found?.query?.pages ?? [])
    .filter((p) => typeof p.pageimage === 'string' && /\.(jpe?g|png)$/i.test(p.pageimage))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => ({ title: clip(p.title, 80), file: p.pageimage }));
}

/**
 * The pages of the generation the vehicle belongs to come first: with a 2016 Panda, "Fiat Panda (2012)"
 * before "Fiat Panda (2003)" and "Fiat Panda (1980)". The year is only used here: it is not sent.
 */
export function byGeneration(list, year) {
  if (!Number.isInteger(year)) return list;
  const gap = (title) => {
    const from = Number(/\((\d{4})\)/.exec(title)?.[1]);
    return from && from <= year ? year - from : Infinity;
  };
  return list.map((item, n) => ({ item, n, gap: gap(item.title) })).sort((a, b) => (a.gap === b.gap ? a.n - b.n : a.gap - b.gap)).map((x) => x.item);
}

/**
 * Up to six pictures to choose from: [{ lang, file, title, credit, preview }], the preview a small
 * picture as a data URL (so the page never talks to Wikipedia itself).
 */
export async function searchPhotos(vehicle, { fetcher = fetch } = {}) {
  const query = photoQuery(vehicle);
  if (!query) return [];
  const found = [];
  let reached = false;
  for (const lang of LANGS) {
    if (found.length >= 6) break;
    try {
      const list = (await pages(fetcher, lang, query)).filter((p) => !found.some((f) => sameFile(f.file, p.file)));
      reached = true;
      if (!list.length) continue;
      const where = await pictures(fetcher, lang, list.map((p) => p.file), SMALL);
      for (const page of list) {
        const picture = where.find((w) => w.file === page.file);
        if (picture) found.push({ lang, file: page.file, title: page.title, credit: picture.credit, url: picture.url });
      }
    } catch {
      // This Wikipedia is not reachable: the other one.
    }
  }
  if (!reached) throw new Error('Wikipedia non risponde.');
  const chosen = byGeneration(found, Number(vehicle?.year)).slice(0, 6);
  await Promise.all(chosen.map(async (photo) => {
    try {
      const { bytes, type } = await download(fetcher, photo.url, 1_500_000);
      photo.preview = `data:image/${type === 'png' ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`;
    } catch {
      photo.preview = null;
    }
  }));
  return chosen.filter((p) => p.preview).map(({ lang, file, title, credit, preview }) => ({ lang, file, title, credit, preview }));
}

/** The picture chosen, large: { bytes, type, credit, source }. */
export async function takePhoto(choice, { fetcher = fetch } = {}) {
  const lang = LANGS.includes(choice?.lang) ? choice.lang : null;
  const file = typeof choice?.file === 'string' ? choice.file.trim() : '';
  // The name of a file of Wikipedia: no characters that would ask for something else.
  if (!lang || !file || file.length > 240 || /[\u0000-\u001f|#<>[\]{}]/.test(file) || !/\.(jpe?g|png)$/i.test(file)) throw new Error('Foto non valida.');
  const [picture] = await pictures(fetcher, lang, [file], LARGE);
  if (!picture) throw new Error('Foto non trovata.');
  const { bytes, type } = await download(fetcher, picture.url, 12 * 1024 * 1024);
  return { bytes, type, credit: picture.credit, source: picture.source };
}
