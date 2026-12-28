import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStore } from '../src/store.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-journal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'studio.json');
  const snapshot = JSON.stringify({ shots: [{ id: 'old' }] });
  writeFileSync(file, snapshot);
  return { dir, file, log: file + '.log', snapshot };
}

const put = id => JSON.stringify({ op: 'put', name: 'shots', record: { id } });

for (const bad of ['{', '{}', '{"op":"remove","name":"takes","id":"keep"}', '{"op":"remove","name":"shots"}', '{"op":"put","name":"unknown","record":{"id":"x"}}']) {
  test('damaged complete record preserves later changes and snapshot: ' + bad, t => {
    const { file, log, snapshot } = fixture(t);
    const bytes = [put('first'), bad, put('last'), ''].join('\n');
    writeFileSync(log, bytes);
    assert.throws(() => createStore({ file }), /line 2/);
    assert.equal(readFileSync(log, 'utf8'), bytes);
    assert.equal(readFileSync(file, 'utf8'), snapshot);
  });
}

test('complete last record without newline survives another append and restart', t => {
  const { file, log } = fixture(t);
  writeFileSync(log, put('first'));
  createStore({ file }).put('shots', { id: 'second' });
  const next = createStore({ file });
  assert.ok(next.has('shots', 'first') && next.has('shots', 'second'));
});

test('only an unterminated torn tail is recovered, with the original bytes retained', t => {
  const { file, log, dir } = fixture(t);
  const bytes = Buffer.from(put('first') + '\n{"op":"put","record":');
  writeFileSync(log, bytes);
  assert.ok(createStore({ file }).has('shots', 'first'));
  const backup = readdirSync(dir).find(name => name.startsWith('studio.json.log.torn-'));
  assert.ok(backup);
  assert.deepEqual(readFileSync(join(dir, backup)), bytes);
});

for (const op of ['put', 'remove', 'insert']) {
  test('failed append never publishes a ' + op, t => {
    const { file, log } = fixture(t);
    const store = createStore({ file });
    mkdirSync(log); // A directory cannot accept a file append, even as root.
    const value = op === 'remove' ? 'old' : { id: op === 'insert' ? 'new' : 'old', changed: true };
    assert.throws(() => store[op]('shots', value));
    assert.deepEqual(store.list('shots'), [{ id: 'old' }]);
    assert.equal(store.revision(), 0);
    assert.throws(() => store.compact(), /reopen/i);
  });
}

test('invalid snapshot bytes cannot silently become replacement characters', t => {
  const { file, log } = fixture(t);
  const bytes = Buffer.concat([Buffer.from('{"shots":[{"id":"'), Buffer.from([255]), Buffer.from('"}]}')]);
  writeFileSync(file, bytes);
  writeFileSync(log, put('pending') + '\n');
  assert.throws(() => createStore({ file }));
  assert.deepEqual(readFileSync(file), bytes);
  assert.equal(readFileSync(log, 'utf8'), put('pending') + '\n');
});
