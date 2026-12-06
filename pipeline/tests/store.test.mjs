// The store on disk: every change durable before the call returns, at a
// cost that does not grow with the size of the film.
//
// Each case "restarts" by opening a second store on the same file
// without closing the first, which is what a crash leaves behind.
import { appendFileSync, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeChecker } from './helpers.mjs';
import { createStore } from '../src/store.mjs';

const { eq, done } = makeChecker();
const dataFile = () => join(mkdtempSync(join(tmpdir(), 'store-')), 'studio.json');
const ids = (store, name) => store.list(name).map((r) => r.id).sort();

console.log('--- every change is on disk when the call returns ---');
{
  const file = dataFile();
  const a = createStore({ file });
  a.put('shots', { id: 's1', name: 'wide' });
  a.insert('takes', { id: 't1', shotId: 's1' });
  a.put('shots', { id: 's1', name: 'wide, tighter' });
  a.put('jobs', { id: 'j1', status: 'running' });
  a.remove('jobs', 'j1');
  const b = createStore({ file }); // a is never closed: a crash
  eq([b.get('shots', 's1').name, ids(b, 'takes'), ids(b, 'jobs')], ['wide, tighter', ['t1'], []], 'a crash after the last call loses nothing');
}

console.log('\n--- a crash in the middle of writing ---');
{
  const file = dataFile();
  const a = createStore({ file });
  a.put('shots', { id: 's1', name: 'kept' });
  appendFileSync(`${file}.log`, '{"op":"put","name":"shots","record":{"id":"s2","na'); // torn last line
  const b = createStore({ file });
  eq([ids(b, 'shots'), b.get('shots', 's1').name], [['s1'], 'kept'], 'a half-written last change is ignored; everything before it stands');
  b.put('shots', { id: 's3', name: 'after' });
  eq(ids(createStore({ file }), 'shots'), ['s1', 's3'], 'and writing carries on cleanly after it');
}

console.log('\n--- the cost of a change does not grow with the film ---');
{
  const file = dataFile();
  const a = createStore({ file });
  const big = 'x'.repeat(2000);
  for (let i = 0; i < 400; i += 1) a.insert('recipes', { id: `r${i}`, prompt: big });
  const before = existsSync(file) ? statSync(file).size : 0;
  const t0 = performance.now();
  for (let i = 0; i < 200; i += 1) a.put('jobs', { id: 'j', status: 'running', beat: i });
  const perChange = (performance.now() - t0) / 200;
  eq(perChange < 1, true, `a heartbeat on an 800 KB film costs well under a millisecond (${perChange.toFixed(3)} ms)`);
  eq(existsSync(file) ? statSync(file).size : 0, before, 'and does not rewrite the snapshot');

  const logBefore = statSync(`${file}.log`).size;
  a.compact();
  eq([statSync(`${file}.log`).size, logBefore > 0], [0, true], 'compacting folds the journal into the snapshot');
  const b = createStore({ file });
  eq([ids(b, 'recipes').length, b.get('jobs', 'j').beat], [400, 199], 'with nothing lost');
}

console.log('\n--- the journal is folded in on its own ---');
{
  const file = dataFile();
  const a = createStore({ file });
  for (let i = 0; i < 3000; i += 1) a.put('jobs', { id: `j${i % 10}`, status: 'running', beat: i, pad: 'y'.repeat(200) });
  // ~800 KB of changes in all; the journal is folded in at 256 KB.
  eq(statSync(`${file}.log`).size < 300 * 1024, true, 'a long run of changes does not grow the journal without bound');
  eq(createStore({ file }).get('jobs', 'j9').beat, 2999, 'and the latest value of each record survives');
}

console.log('\n--- a crash between writing the snapshot and clearing the journal ---');
{
  const file = dataFile();
  const a = createStore({ file });
  a.put('shots', { id: 's1', name: 'one' });
  a.remove('shots', 's1');
  a.put('shots', { id: 's2', name: 'two' });
  const journal = readFileSync(`${file}.log`, 'utf8');
  a.compact();
  writeFileSync(`${file}.log`, journal); // the journal was never cleared
  eq(ids(createStore({ file }), 'shots'), ['s2'], 'replaying changes the snapshot already holds changes nothing');
}

console.log('\n--- files written before the journal existed ---');
{
  const file = dataFile();
  writeFileSync(file, JSON.stringify({ shots: [{ id: 'old', name: 'from an earlier build' }] }));
  const a = createStore({ file });
  eq(a.get('shots', 'old').name, 'from an earlier build', 'an existing studio.json opens as it is');
  a.put('shots', { id: 'new', name: 'added' });
  eq(ids(createStore({ file }), 'shots'), ['new', 'old'], 'and keeps working');
}

console.log('\n--- reads are safe without copying ---');
{
  const a = createStore();
  const original = { id: 's1', name: 'wide', characterIds: ['c1'] };
  a.put('shots', original);
  original.characterIds.push('c2');
  eq(a.get('shots', 's1').characterIds, ['c1'], 'changing the object that was stored does not reach the store');
  let threw = false;
  try { a.get('shots', 's1').characterIds.push('c3'); } catch { threw = true; }
  eq([threw, a.get('shots', 's1').characterIds], [true, ['c1']], 'and a read cannot be changed in place — it throws instead of quietly editing the store');
  eq({ ...a.get('shots', 's1'), name: 'edited' }.name, 'edited', 'copying a read to make a new record works as before');
  eq(a.get('shots', 's1') === a.get('shots', 's1'), true, 'two reads of an unchanged record are the same object (nothing copied)');
  eq(a.list('shots').push({ id: 'x' }) > 0 && a.list('shots').length, 1, 'a list is a new array each time');
}

console.log('\n--- a revision number for "has anything changed?" ---');
{
  const a = createStore();
  const r0 = a.revision();
  a.get('shots', 'nope'); a.list('shots');
  eq(a.revision(), r0, 'reads do not move it');
  a.put('shots', { id: 's1' });
  eq(a.revision() > r0, true, 'a write does');
  const r1 = a.revision();
  a.insert('takes', { id: 't1' });
  a.insert('takes', { id: 't1' }); // refused: already there
  eq(a.revision(), r1 + 1, 'a refused insert does not');
}

done();
