// The garage on the server: one JSON file (garage.json) and the photos and invoices in files/.
// Same records as the iPhone app (vehicles, maintenance plan, jobs, deadlines, expenses, odometer
// readings), plus tombstones for deletions so a record deleted on one device disappears from the others.

import { promises as fs } from 'node:fs';
import path from 'node:path';

export const KINDS = ['vehicles', 'tasks', 'jobs', 'deadlines', 'expenses', 'readings'];
/** The records that belong to a vehicle: they go with it when it is deleted. */
const CHILDREN = KINDS.filter((k) => k !== 'vehicles');
const FILE_NAME = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}\.(jpg|png|pdf)$/;
const ID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;

export function isFileName(name) {
  return typeof name === 'string' && FILE_NAME.test(name);
}

export function isID(id) {
  return typeof id === 'string' && ID.test(id);
}

/** Dates as the app writes them (ISO 8601); a missing or broken one counts as very old. */
export function time(value) {
  const t = Date.parse(value ?? '');
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Now as the app writes dates: ISO 8601 with milliseconds. Whole seconds are not enough: two
 * changes in the same second would look the same age.
 */
export function isoNow(ms = Date.now()) {
  return new Date(ms).toISOString();
}

/** The ids are UUIDs: the app writes them upper case, the web lower case. One form only. */
export function key(id) {
  return String(id).toUpperCase();
}

/** The files a record points to: the photo and the papers of a vehicle, the photos and invoices of a job or an expense. */
export function filesOf(record) {
  const out = [];
  const add = (file) => {
    if (file && isID(file.id) && ['jpg', 'png', 'pdf'].includes(file.type)) out.push(`${key(file.id)}.${file.type}`);
  };
  add(record?.photo);
  for (const file of Array.isArray(record?.files) ? record.files : []) add(file);
  for (const file of Array.isArray(record?.documents) ? record.documents : []) add(file);
  return out;
}

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'garage.json');
    this.files = path.join(dir, 'files');
    this.data = { deleted: {} };
    for (const k of KINDS) this.data[k] = {};
    this.writing = Promise.resolve();
  }

  async open() {
    await fs.mkdir(this.files, { recursive: true });
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8'));
      for (const k of [...KINDS, 'deleted']) this.data[k] = raw[k] && typeof raw[k] === 'object' ? raw[k] : {};
    } catch (error) {
      if (error.code !== 'ENOENT') {
        // Never write over a file that did not read: keep it aside and start empty.
        const aside = path.join(this.dir, `garage-illeggibile-${Date.now()}.json`);
        await fs.rename(this.file, aside).catch(() => {});
        console.error(`garage.json unreadable, moved to ${aside}:`, error.message);
      }
    }
    return this;
  }

  /** Writes garage.json (one write at a time, through a temporary file). */
  save() {
    this.writing = this.writing.then(async () => {
      const tmp = `${this.file}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(this.data, null, 1));
      await fs.rename(tmp, this.file);
    });
    return this.writing;
  }

  list(kind) {
    return Object.values(this.data[kind]);
  }

  get(kind, id) {
    return this.data[kind][key(id)];
  }

  /** Puts a record in, unless the one already there (or its deletion) is newer. Returns whether it went in. */
  put(kind, record) {
    if (!KINDS.includes(kind) || !record || !isID(record.id)) return false;
    if (kind !== 'vehicles' && !isID(record.vehicle)) return false;
    const id = key(record.id);
    const stamp = time(record.updated);
    const gone = this.data.deleted[id];
    if (gone && stamp <= time(gone.at)) return false;
    // A record of a vehicle deleted later than it was written goes with the vehicle.
    if (kind !== 'vehicles') {
      const vehicleGone = this.data.deleted[key(record.vehicle)];
      if (vehicleGone && stamp <= time(vehicleGone.at)) return false;
    }
    const current = this.data[kind][id];
    if (current && time(current.updated) > stamp) return false;
    this.data[kind][id] = { ...record, id: record.id };
    if (gone) delete this.data.deleted[id];
    return true;
  }

  /** Deletes a record and remembers it, so the other devices delete it too. A vehicle takes its records with it. */
  remove(kind, id, at = isoNow()) {
    if (!KINDS.includes(kind) || !isID(id)) return false;
    const k = key(id);
    const current = this.data[kind][k];
    if (current && time(current.updated) > time(at)) return false;
    delete this.data[kind][k];
    this.data.deleted[k] = { kind, id, at };
    if (kind === 'vehicles') {
      for (const child of CHILDREN) {
        for (const record of Object.values(this.data[child])) {
          if (key(record.vehicle) !== k) continue;
          delete this.data[child][key(record.id)];
          this.data.deleted[key(record.id)] = { kind: child, id: record.id, at };
        }
      }
    }
    return true;
  }

  /**
   * The first half of a sync. The device says what it has (ids and when each changed) and what it
   * deleted; the answer says what the server needs from it and what it is missing.
   */
  compare(manifest) {
    for (const gone of manifest.deleted ?? []) this.remove(gone.kind, gone.id, gone.at);

    const answer = { need: Object.fromEntries(KINDS.map((k) => [k, []])), send: Object.fromEntries(KINDS.map((k) => [k, []])) };
    for (const kind of KINDS) {
      const theirs = new Map();
      for (const entry of manifest[kind] ?? []) {
        const id = typeof entry === 'string' ? entry : entry?.id;
        if (isID(id)) theirs.set(key(id), typeof entry === 'string' ? 0 : time(entry.updated));
      }
      for (const [id, stamp] of theirs) {
        const gone = this.data.deleted[id];
        if (gone && stamp <= time(gone.at)) continue;
        const mine = this.data[kind][id];
        if (!mine || stamp > time(mine.updated)) answer.need[kind].push(id);
      }
      for (const [id, record] of Object.entries(this.data[kind])) {
        if (!theirs.has(id) || time(record.updated) > theirs.get(id)) answer.send[kind].push(record);
      }
    }
    answer.deleted = Object.values(this.data.deleted);
    return answer;
  }

  /** The second half: the records the server asked for. Vehicles first, so their records find them. */
  push(records) {
    let changed = 0;
    for (const kind of KINDS) {
      for (const record of records[kind] ?? []) if (this.put(kind, record)) changed += 1;
    }
    return changed;
  }

  // Files: photos (jpg, png) and invoices (pdf)

  /** The file on disk: the id upper case as the app writes it, the extension lower case. */
  filePath(name) {
    if (!isFileName(name)) return null;
    const [base, ext] = name.split('.');
    return path.join(this.files, `${base.toUpperCase()}.${ext.toLowerCase()}`);
  }

  async fileNames() {
    try {
      return (await fs.readdir(this.files)).filter(isFileName);
    } catch {
      return [];
    }
  }

  async writeFile(name, bytes) {
    const file = this.filePath(name);
    if (!file) return false;
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, bytes);
    await fs.rename(tmp, file);
    return true;
  }

  /** Files no record points to any more (after deletions), removed once older than `age` ms. */
  async pruneFiles(age = 24 * 3_600_000) {
    const used = new Set();
    for (const kind of ['vehicles', 'jobs', 'expenses']) {
      for (const record of this.list(kind)) for (const name of filesOf(record)) used.add(name);
    }
    let removed = 0;
    for (const name of await this.fileNames()) {
      const [base, ext] = name.split('.');
      if (used.has(`${base.toUpperCase()}.${ext.toLowerCase()}`)) continue;
      const file = path.join(this.files, name);
      const stat = await fs.stat(file).catch(() => null);
      if (!stat || Date.now() - stat.mtimeMs < age) continue;
      await fs.rm(file, { force: true });
      removed += 1;
    }
    return removed;
  }
}
