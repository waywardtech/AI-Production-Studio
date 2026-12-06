// The studio server: a JSON API over the studio service, and the UI.
//
//   node pipeline/server.mjs          → http://localhost:4173
//
// Listens on 127.0.0.1 only, and refuses requests from other web pages
// (see refusedRequest below).
//
// node:http and nothing else. State lives in pipeline/.data/studio.json.
// Imported media lives beside it in pipeline/.data/files/.
//
// Nothing here calls an AI service. Generators are either the built-in
// mocks or hand-offs to a chat subscription (src/handoff.mjs), where a
// person sends the prompt and imports the result.

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './src/store.mjs';
import { createAdapters, ModelError } from './src/adapters.mjs';
import { createStudio } from './src/studio.mjs';
import { seedDemo } from './src/demo.mjs';
import { hashOf } from './src/ids.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 4173);
// Loopback only, by default. The studio has no accounts, so anything that
// can reach it can change the film. HOST=0.0.0.0 opens it to your network
// on purpose (see SECURITY.md before doing that).
const HOST = process.env.HOST || '127.0.0.1';
const LOOPBACK = ['127.0.0.1', 'localhost', '::1'].includes(HOST);
const DATA = process.env.DATA_FILE || join(ROOT, '.data', 'studio.json');
mkdirSync(join(DATA, '..'), { recursive: true });

// "Chaos" lets the recovery paths be seen without waiting for a real
// outage: make the first attempt of everything fail, or take the video
// model down entirely.
let chaos = 'none';
const faults = (recipe, attempt) => {
  if (chaos === 'flaky' && attempt === 1) throw new ModelError('transient', 'Simulated: upstream 503 on the first attempt.');
  if (chaos === 'video-down' && recipe.modelId === 'motion-v2') throw new ModelError('timeout', 'Simulated: motion-v2 is not answering.');
};

// Imported files are named by content hash, so writing one twice is
// harmless and none is ever changed.
const FILES = join(DATA, '..', 'files');
mkdirSync(FILES, { recursive: true });
const filePath = (id) => join(FILES, id.replace(/[^a-zA-Z0-9_]/g, ''));
const files = {
  put: (id, bytes) => { if (!existsSync(filePath(id))) writeFileSync(filePath(id), bytes); },
  get: (id) => (existsSync(filePath(id)) ? readFileSync(filePath(id)) : null),
};
const MAX_UPLOAD = 1024 * 1024 * 1024;
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_UPLOAD) throw Object.assign(new Error('That file is larger than 1 GB.'), { refusal: true });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const store = createStore({ file: DATA });
const studio = createStudio({ store, files, adapters: createAdapters({ faults, latencyMs: Number(process.env.LATENCY_MS || 700) }), queueOptions: { backoffMs: (n) => 400 * n } });
if (store.list('shots').length === 0) seedDemo(studio);

// Anything left "running" by a previous process is dealt with before the
// queue starts handing out work.
const recovered = studio.queue.recover ? studio.queue.recover() : null;
if (recovered?.requeued) console.log(`Recovered ${recovered.requeued} interrupted job(s).`);
setInterval(() => { studio.queue.pump().catch((error) => console.error(error)); }, 250);

const shotDetail = (id) => {
  const view = studio.inspect(id);
  const takes = studio.takesOf(id).map((take) => ({ ...take, master: studio.masterOf(take), promotion: studio.promotionCheck(take.id) }));
  return { ...view, world: undefined, takes, status: studio.staleness(id) };
};

// A JSON body worked out ahead of time, with its tag. Route handlers
// return one of these to skip serialising on every request.
const PREPARED = Symbol('prepared');
const prepared = (value) => {
  const body = JSON.stringify(value);
  return { [PREPARED]: true, body, etag: `"${hashOf(body)}"` };
};

// The page polls this once a second. It is built once per store
// revision and, when the page already has it, answered with a bare
// "304 Not Modified". The tag is a hash of the content, so a write the
// page cannot see (a job's heartbeat) does not make it fetch again.
let stateCache = { key: null, value: null };
function state() {
  const key = `${store.revision()}:${chaos}`;
  if (stateCache.key === key) return stateCache.value;
  const { generatedAt, ...delivery } = studio.exportManifest();
  stateCache = {
    key,
    value: prepared({
      board: studio.board(), graph: studio.graph(), models: studio.models, chaos, routing: studio.routing(),
      handoffs: store.list('jobs', (job) => job.byHand && job.status === 'waiting').sort((a, b) => a.createdAt - b.createdAt).map((job) => ({ ...studio.handoffSheet(job.id), createdAt: job.createdAt })),
      bible: store.list('bible').map((entity) => ({ ...entity, version: store.get('bibleVersions', entity.headVersionId), downstream: studio.downstreamShots(entity.id).length, references: studio.referencesOf(entity.id) })),
      // Only what the jobs panel shows: no heartbeat, payload or result.
      jobs: store.list('jobs').sort((a, b) => b.createdAt - a.createdAt).slice(0, 40)
        .map(({ id, status, label, attempts, maxAttempts, error, fallbackOf, recoveredAt, byHand, batchId, createdAt }) => ({ id, status, label, attempts, maxAttempts, error, fallbackOf, recoveredAt, byHand, batchId, createdAt })),
      delivery,
    }),
  };
  return stateCache.value;
}

const routes = [
  ['GET', /^\/api\/state$/, () => state()],
  ['GET', /^\/api\/shots\/([^/]+)$/, (m) => prepared(shotDetail(m[1]))],
  ['POST', /^\/api\/shots\/([^/]+)$/, (m, body) => studio.updateShot(m[1], body)],
  ['POST', /^\/api\/shots\/([^/]+)\/render$/, (m, body) => studio.render(m[1], body)],
  ['POST', /^\/api\/shots\/([^/]+)\/refine$/, (m) => studio.applyRefine(m[1])],
  ['POST', /^\/api\/shots\/([^/]+)\/lock$/, (m, body) => studio.setLock(m[1], body.key, body.text)],
  ['POST', /^\/api\/shots\/([^/]+)\/approve$/, (m, body) => studio.approve(m[1], body.takeId)],
  ['POST', /^\/api\/takes\/([^/]+)\/promote$/, (m) => studio.promote(m[1])],
  ['POST', /^\/api\/takes\/([^/]+)\/branch$/, (m, body) => studio.branch(m[1], body)],
  ['POST', /^\/api\/promote-approved$/, (m, body) => studio.promoteApproved(body)],
  ['POST', /^\/api\/rerender$/, (m, body) => studio.rerender(body.shotIds)],
  ['POST', /^\/api\/bible\/([^/]+)$/, (m, body) => studio.reviseEntity(m[1], body)],
  ['POST', /^\/api\/bible\/([^/]+)\/references\/remove$/, (m, body) => studio.removeReference(m[1], body.assetId)],
  ['POST', /^\/api\/jobs\/([^/]+)\/retry$/, (m) => studio.queue.retry(m[1])],
  ['POST', /^\/api\/jobs\/([^/]+)\/fallback$/, (m) => studio.retryWithFallback(m[1])],
  ['POST', /^\/api\/batches\/([^/]+)\/resume$/, (m) => studio.queue.resumeBatch(m[1])],
  ['POST', /^\/api\/shots\/([^/]+)\/bakeoff$/, (m, body) => studio.bakeoff(m[1], body)],
  ['POST', /^\/api\/takes\/([^/]+)\/prefer$/, (m) => studio.preferGeneratorOf(m[1])],
  ['POST', /^\/api\/routing$/, (m, body) => studio.setRouting(body)],
  ['POST', /^\/api\/jobs\/([^/]+)\/refused$/, (m, body) => studio.reportRefusal(m[1], body.message)],
  ['POST', /^\/api\/jobs\/([^/]+)\/cancel$/, (m) => studio.cancelHandoff(m[1])],
  ['POST', /^\/api\/chaos$/, (m, body) => ({ chaos: (chaos = body.mode) })],
];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

// Two checks against other web pages, which can send requests to
// localhost from your own browser:
//   - A page on another site addressed to a name it controls but that
//     resolves here (DNS rebinding) carries that name in Host. While the
//     studio is on loopback, only loopback names are answered.
//   - A change sent by another site carries that site in Origin. Only
//     changes from the studio's own page (or with no Origin at all: a
//     script or curl on this computer) are accepted.
const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
function refusedRequest(req) {
  const host = String(req.headers.host || '');
  const name = host.replace(/:\d+$/, '').toLowerCase();
  if (LOOPBACK && !LOCAL_NAMES.has(name)) return 'This studio only answers to localhost.';
  const origin = req.headers.origin;
  if (req.method !== 'GET' && req.method !== 'HEAD' && origin && origin !== `http://${host}`) return 'Changes are only accepted from the studio page itself.';
  return null;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const refused = refusedRequest(req);
  if (refused) return res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: refused }));
  try {
    const blob = url.pathname.match(/^\/api\/blob\/([^/]+)$/);
    if (blob) {
      const found = studio.readBlob(blob[1]);
      if (!found?.bytes) return res.writeHead(404).end();
      // Outputs are addressed by content hash, so they never change.
      const headers = { 'Content-Type': found.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
      if (url.searchParams.has('download')) headers['Content-Disposition'] = `attachment; filename="${(url.searchParams.get('download') || blob[1]).replace(/[^\w .-]/g, '_')}"`;
      // Video players ask for byte ranges.
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range && (range[1] || range[2])) {
        const size = found.bytes.length;
        const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        if (start > end || start >= size) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
        return res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 }).end(found.bytes.subarray(start, end + 1));
      }
      return res.writeHead(200, { ...headers, 'Content-Length': found.bytes.length }).end(found.bytes);
    }
    // Files as the request body: the result of a hand-off, or a
    // reference image for a Story Bible entry.
    const delivery = req.method === 'POST' && url.pathname.match(/^\/api\/jobs\/([^/]+)\/deliver$/);
    const reference = req.method === 'POST' && url.pathname.match(/^\/api\/bible\/([^/]+)\/references$/);
    if (delivery || reference) {
      const upload = { bytes: await readBody(req), mime: req.headers['content-type'] || '', filename: url.searchParams.get('name') };
      const result = delivery ? studio.deliver(delivery[1], upload) : studio.addReference(reference[1], upload);
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
    }
    for (const [method, pattern, handler] of routes) {
      const match = req.method === method && url.pathname.match(pattern);
      if (!match) continue;
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const result = await handler(match, raw ? JSON.parse(raw) : {});
      const out = result?.[PREPARED] ? result : prepared(result ?? {});
      if (req.method === 'GET' && req.headers['if-none-match'] === out.etag) return res.writeHead(304, { ETag: out.etag }).end();
      return res.writeHead(200, { 'Content-Type': 'application/json', ...(req.method === 'GET' ? { ETag: out.etag, 'Cache-Control': 'no-cache' } : {}) }).end(out.body);
    }
    const path = normalize(join(ROOT, 'ui', url.pathname === '/' ? 'index.html' : url.pathname));
    if (path.startsWith(join(ROOT, 'ui')) && existsSync(path)) {
      return res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' }).end(readFileSync(path));
    }
    res.writeHead(404).end('Not found');
  } catch (error) {
    // A refused action (a blocked render, an unsafe promotion) is an
    // answer, not a crash: the reason goes back to be shown.
    res.writeHead(error.blockers || error.refusal ? 409 : 400, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ error: error.message, blockers: error.blockers || null }));
  }
});

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${PORT} is already in use — is the studio already running? Start it on another port with PORT=4174 npm run studio.`);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(LOOPBACK
  ? `Studio running at http://localhost:${PORT}`
  : `Studio running on ${HOST}:${PORT} — reachable from your network, with no sign-in. See SECURITY.md.`));

// Fold the journal into the snapshot on the way out, so the next start
// reads one file. (Nothing depends on this: every change is already on
// disk, and a crash is recovered from the journal.)
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    try { store.compact(); } catch (error) { console.error(error); }
    process.exit(0);
  });
}
