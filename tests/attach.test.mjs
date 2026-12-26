import assert from 'node:assert/strict';
import { EXTENSION } from './paths.mjs';

const { sendFilesToTab } = await import(new URL('shared/attach.js', EXTENSION));
const payload = Buffer.alloc(4 * 1024 * 1024 + 7, 87);
payload.write('tail', payload.length - 4);
const source = new Blob([payload]);
const blob = {
  size: source.size,
  slice(start, end) {
    assert.ok(end - start <= 1.5 * 1024 * 1024);
    return source.slice(start, end);
  },
  arrayBuffer() { throw new Error('Read a whole asset'); },
};
const files = [{ name: 'take.bin', type: 'application/octet-stream', blob }];
const chunks = [];
const progress = [];
globalThis.chrome = { runtime: { async sendMessage(message) {
  if (message.type === 'EDGE_STUDIO_ATTACH_CHUNK') {
    chunks.push(Buffer.from(message.base64, 'base64'));
  }
  return { success: true };
} } };
const result = await sendFilesToTab(10, files, { onProgress: ({ sent }) => progress.push(sent) });
assert.equal(result.bytes, payload.length);
assert.deepEqual(Buffer.concat(chunks), payload);
assert.deepEqual(progress, [1572864, 3145728, payload.length]);

const messages = [];
chrome.runtime.sendMessage = async ({ type }) => {
  messages.push(type);
  return { success: type !== 'EDGE_STUDIO_ATTACH_CHUNK', reason: 'Tab closed' };
};
const failure = await sendFilesToTab(10, files);
assert.deepEqual(failure, { success: false, reason: 'Tab closed' });
assert.deepEqual(messages, ['EDGE_STUDIO_ATTACH_BEGIN', 'EDGE_STUDIO_ATTACH_CHUNK']);
console.log('Chunk boundaries, bytes, progress and interrupted transfer passed');
