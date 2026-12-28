// The metadata store.
//
// Collections of records keyed by id, kept in memory and saved to disk.
// Two rules matter more than the storage medium:
//
//   - Some collections are immutable. A recipe, a take, a Story Bible
//     version: once written they are never changed, only superseded.
//     insert() refuses to overwrite, so "edit" can't quietly destroy
//     lineage — it has to create something new.
//   - Nothing outside the store can change what is in it. A record is
//     copied on the way in and frozen, so reads hand back the stored
//     record itself: free to read, and an attempt to edit one in place
//     throws instead of silently changing the store. To change a record,
//     build a new one ({ ...old, field }) and put it.
//
// On disk: a snapshot (studio.json) and a journal (studio.json.log).
// Every change appends one line to the journal before the call returns,
// so a crash loses nothing that was acknowledged, and the cost of a
// change is the size of that record — not the size of the film. (The
// first version rewrote the whole file on every change, which made a
// 50-shot session forty times slower than the work itself.)
//
// When the journal outgrows the snapshot it is folded in: a new snapshot
// is written to a temporary name and renamed into place, then the
// journal is emptied. Loading replays the journal over the snapshot.
//   - A crash mid-append leaves a torn last line; it is ignored, and
//     everything before it stands.
//   - A crash after the rename but before the journal is emptied replays
//     changes the snapshot already holds. Each entry sets or removes a
//     whole record, so replaying it twice changes nothing.

import { randomUUID } from 'node:crypto';
import { appendFileSync, constants, copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { deepFreeze } from './ids.mjs';

export const IMMUTABLE = new Set(['recipes', 'takes', 'bibleVersions', 'blobs']);
const COLLECTIONS = ['project', 'bible', 'bibleVersions', 'scenes', 'shots', 'recipes', 'takes', 'blobs', 'jobs', 'batches'];

// The journal is folded in once it is larger than the snapshot, so the
// total written stays a small multiple of the data. Below this it is
// left alone: a small film has no reason to rewrite anything.
const MIN_JOURNAL_BYTES = 256 * 1024;

export function createStore({ file = null } = {}) {
  const data = Object.fromEntries(COLLECTIONS.map((name) => [name, new Map()]));
  const journal = file && `${file}.log`;
  let revision = 0;
  let snapshotBytes = 0;
  let journalBytes = 0;
  let appendFailed = false;

  function requireWritable() {
    if (appendFailed) throw new Error('Journal write failed. Check storage and reopen the studio.');
  }

  const freeze = (record) => deepFreeze(structuredClone(record));
  const apply = (entry) => {
    const records = data[entry.name];
    if (entry.op === 'remove') records.delete(entry.id);
    else records.set(entry.record.id, deepFreeze(entry.record));
  };

  if (file && existsSync(file)) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file));
    snapshotBytes = Buffer.byteLength(text);
    const saved = JSON.parse(text);
    COLLECTIONS.forEach((name) => (saved[name] || []).forEach((record) => data[name].set(record.id, deepFreeze(record))));
  }
  if (journal && existsSync(journal)) {
    const bytes = readFileSync(journal);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let start = 0;
    let line = 0;
    while (start < bytes.length) {
      line += 1;
      const end = bytes.indexOf(10, start);
      const raw = bytes.subarray(start, end === -1 ? bytes.length : end);
      start = end === -1 ? bytes.length : end + 1;
      if (!raw.length) continue;
      let entry;
      try {
        entry = JSON.parse(decoder.decode(raw));
      } catch (cause) {
        // Only the final unterminated write can be treated as a crash tail.
        if (end !== -1) throw new Error(`Unreadable journal line ${line}. Original files retained.`, { cause });
        copyFileSync(journal, `${journal}.torn-${randomUUID()}`, constants.COPYFILE_EXCL);
        break;
      }
      const put = entry?.op === 'put' && entry.record?.id;
      const remove = entry?.op === 'remove' && entry.id && !IMMUTABLE.has(entry.name);
      if (!COLLECTIONS.includes(entry?.name) || !(put || remove)) {
        throw new Error(`Invalid journal line ${line}. Original files retained.`);
      }
      apply(entry);
    }
    // A complete entry without a newline also needs folding before the next append.
    if (bytes.length) compact();
  }

  function compact() {
    requireWritable();
    if (!file) return;
    const out = Object.fromEntries(COLLECTIONS.map((name) => [name, [...data[name].values()]]));
    const text = JSON.stringify(out);
    writeFileSync(`${file}.tmp`, text);
    renameSync(`${file}.tmp`, file);
    writeFileSync(journal, '');
    snapshotBytes = Buffer.byteLength(text);
    journalBytes = 0;
  }

  function record(entry) {
    requireWritable();
    if (journal) {
      const line = `${JSON.stringify(entry)}\n`;
      try {
        appendFileSync(journal, line);
      } catch (error) {
        // A partial write may remain. Never append to it or compact over it.
        appendFailed = true;
        throw error;
      }
      journalBytes += Buffer.byteLength(line);
    }
    apply(entry);
    revision += 1;
    if (journalBytes > Math.max(snapshotBytes, MIN_JOURNAL_BYTES)) compact();
  }

  const table = (name) => {
    if (!Object.hasOwn(data, name)) throw new Error(`Unknown collection "${name}"`);
    return data[name];
  };

  return {
    get(name, id) {
      return table(name).get(id) || null;
    },
    has: (name, id) => table(name).has(id),
    list(name, predicate = () => true) {
      return [...table(name).values()].filter(predicate);
    },
    // Create only. For immutable collections this is the only way in.
    // Returns false, changing nothing, if the id is already taken.
    insert(name, value) {
      if (!value?.id) throw new Error(`A ${name} record needs an id`);
      if (table(name).has(value.id)) return false;
      const stored = freeze(value);
      record({ op: 'put', name, record: stored });
      return true;
    },
    // Create or replace — mutable collections only.
    put(name, value) {
      if (IMMUTABLE.has(name)) throw new Error(`${name} is immutable: insert a new record instead of changing one`);
      if (!value?.id) throw new Error(`A ${name} record needs an id`);
      table(name);
      record({ op: 'put', name, record: freeze(value) });
      return value;
    },
    remove(name, id) {
      if (IMMUTABLE.has(name)) throw new Error(`${name} is immutable: records are never removed`);
      if (!table(name).has(id)) return;
      record({ op: 'remove', name, id });
    },
    // Bumped by every write. Lets a caller cache anything derived from
    // the store and know exactly when to throw it away.
    revision: () => revision,
    // Fold the journal into the snapshot now (on shutdown, or before
    // reading the snapshot file directly).
    compact,
  };
}
