// The studio server is for the person at this computer, and nobody else.
//
// It has no accounts, so it must not be reachable from the network, and
// a web page open in the same browser must not be able to drive it: any
// site can send a request to localhost, and the browser will deliver it.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeChecker, sleep } from './helpers.mjs';

const { eq, done } = makeChecker();
const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const PORT = 4300 + Math.floor(Math.random() * 500);

const child = spawn(process.execPath, [SERVER], {
  env: { ...process.env, PORT: String(PORT), DATA_FILE: join(mkdtempSync(join(tmpdir(), 'srv-')), 'studio.json'), LATENCY_MS: '0', HOST: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', (chunk) => (output += chunk));
child.stderr.on('data', (chunk) => (output += chunk));
for (let i = 0; i < 50 && !output.includes('running'); i += 1) await sleep(100);

// Raw requests, so the Host and Origin headers are exactly what a
// browser — or an attacker's page — would send.
const send = (path, { method = 'GET', host = `localhost:${PORT}`, origin, address = '127.0.0.1', body } = {}) => new Promise((resolve) => {
  const req = request({ host: address, port: PORT, path, method, headers: { Host: host, ...(origin ? { Origin: origin } : {}), ...(body ? { 'Content-Type': 'text/plain' } : {}) } }, (res) => {
    let text = '';
    res.on('data', (c) => (text += c));
    res.on('end', () => resolve({ status: res.statusCode, text }));
  });
  req.on('error', (error) => resolve({ status: 0, error: error.code }));
  if (body) req.write(body);
  req.end();
});

try {
  console.log('--- reachable from this computer, as before ---');
  const state = await send('/api/state');
  eq(state.status, 200, 'the page loads its state from localhost');
  const shotId = JSON.parse(state.text).board[0].shots[0].id;
  eq((await send(`/api/shots/${shotId}`, { method: 'POST', origin: `http://localhost:${PORT}`, body: JSON.stringify({ notes: 'from the studio page' }) })).status, 200, 'and the studio page itself can make changes');
  eq((await send(`/api/shots/${shotId}`, { method: 'POST', body: JSON.stringify({ notes: 'from a script' }) })).status, 200, 'so can a script on this computer, which sends no Origin');
  eq((await send('/api/state', { host: `127.0.0.1:${PORT}` })).status, 200, 'and 127.0.0.1 works as well as localhost');

  console.log('\n--- not from another web page ---');
  const forged = await send(`/api/shots/${shotId}`, { method: 'POST', origin: 'https://evil.example', body: JSON.stringify({ notes: 'pwned' }) });
  eq(forged.status, 403, 'a change sent by another site (the browser marks its Origin) is refused');
  eq(JSON.parse((await send(`/api/shots/${shotId}`)).text).shot.notes, 'from a script', 'and changed nothing');
  eq((await send('/api/state', { host: 'attacker.example' })).status, 403, 'a request addressed to another name (DNS rebinding) is refused, reads included');

  console.log('\n--- not from the network ---');
  const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal);
  if (lan) {
    const fromLan = await send('/api/state', { address: lan.address, host: `${lan.address}:${PORT}` });
    eq(fromLan.status, 0, `nothing answers on this computer's network address (${lan.address})`);
  } else {
    console.log('(no network interface here to try)');
  }
} finally {
  child.kill('SIGTERM');
}
done();
