// The studio UI. One page, two views of the same film:
//
//   Storyboard — scenes as strips, each shot as wide as it is long, so
//                the row reads as time.
//   Graph      — what feeds what: Story Bible → scene → shot.
//
// Both draw from /api/state and both show the same thing about a shot:
// whether the take it stands on still matches what it was made from.
// Nothing here decides anything; every rule lives in the service, and a
// refused action comes back with its reason to be shown.
//
// The page asks the server once a second whether anything has changed
// (ETag / 304), and redraws only the parts whose data did. A playing
// clip, a hover, a scroll position or a half-typed note is not thrown
// away by a refresh that changed nothing it shows.

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  kids.flat().forEach((kid) => kid != null && node.append(kid));
  return node;
};
const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
};
// A file as the request body (hand-off results, reference images).
async function upload(path, file) {
  const res = await fetch(`/api/${path}?name=${encodeURIComponent(file.name || '')}`, { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}
// GET with the tag of what the page already has; null when unchanged.
async function fetchIfChanged(path, tag) {
  const res = await fetch(`/api/${path}`, { cache: 'no-store', headers: tag ? { 'If-None-Match': tag } : {} });
  if (res.status === 304) return null;
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return { data, tag: res.headers.get('ETag') };
}
const blobUrl = (id) => `/api/blob/${id}`;
// A take is a picture or a clip; imported clips play muted on a loop.
const media = (take, alt = '') => (take.mime?.startsWith('video/')
  ? el('video', { src: blobUrl(take.blobId), muted: true, loop: true, autoplay: true, playsInline: true, controls: false })
  : el('img', { src: blobUrl(take.blobId), alt }));
const modelsOf = (kind) => ui.state.models.filter((m) => m.kind === kind);
const modelLabel = (id) => ui.state.models.find((m) => m.id === id)?.label || id;
// A generator picker. `none` is the label for "no preference".
function generatorSelect(kind, value, none, onPick) {
  const select = el('select', {}, el('option', { value: '', textContent: none }), modelsOf(kind).map((m) => el('option', { value: m.id, textContent: m.label })));
  select.value = value || '';
  select.onclick = (e) => e.stopPropagation();
  select.onchange = act(() => onPick(select.value || null));
  return select;
}

const ui = { state: null, view: 'board', shotId: null, detail: null, openEntity: null, hoverEntity: null, cuts: {}, armed: null, showFinished: false };
const net = { stateTag: null, detailTag: null, detailFor: null, offline: false };

function toast(message, kind = 'info') {
  $('toast').textContent = message;
  $('toast').className = kind;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('toast').hidden = true), kind === 'error' ? 9000 : 6000);
}
// Every action goes through here. The button that started it is
// disabled until it finishes, so a double click cannot queue the same
// thing twice; a refusal is shown as an error; then the page refreshes.
const act = (fn) => async (event, ...rest) => {
  const button = event?.currentTarget instanceof HTMLButtonElement ? event.currentTarget : null;
  if (button?.dataset.busy) return;
  if (button) { button.dataset.busy = '1'; button.disabled = true; }
  try { await fn(event, ...rest); } catch (error) { toast(error.message, 'error'); } finally {
    if (button) { delete button.dataset.busy; button.disabled = false; }
  }
  await refresh({ force: true });
};
// Redraw a section only when what it shows has changed.
const drawn = {};
function changed(section, ...parts) {
  const signature = JSON.stringify(parts);
  if (drawn[section] === signature) return false;
  drawn[section] = signature;
  return true;
}

// ---------- Story Bible ----------

function renderBible() {
  const editing = document.activeElement?.closest?.('.entity form, .entity .routing');
  if (editing) return; // don't redraw a form someone is typing in
  if (!changed('bible', ui.state.bible, ui.openEntity, ui.state.models.length)) return;
  $('bible').replaceChildren(...ui.state.bible.map((entity) => {
    const open = ui.openEntity === entity.id;
    const card = el('div', { className: `entity${open ? ' open' : ''}` },
      el('div', { className: 'kind', textContent: entity.kind }),
      el('div', { textContent: entity.name }),
      el('div', { className: 'meta', textContent: `v${entity.version.n} · feeds ${entity.downstream} shot${entity.downstream === 1 ? '' : 's'}${entity.references.length ? ` · ${entity.references.length} image${entity.references.length === 1 ? '' : 's'}` : ''}` }));
    card.dataset.entity = entity.id;
    dropTarget(card, (file) => addReference(entity, file));
    // Hovering canon shows what an edit to it would reach.
    card.onmouseenter = () => { ui.hoverEntity = entity.id; markDownstream(); };
    card.onmouseleave = () => { ui.hoverEntity = null; markDownstream(); };
    card.onclick = (e) => { if (e.target.closest('form, .refs, .routing, button')) return; ui.openEntity = open ? null : entity.id; renderBible(); };
    if (open) {
      // Reference images: canon, so adding or removing one is a new version.
      const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
      pick.onchange = async () => { for (const file of pick.files) await addReference(entity, file); };
      const add = el('button', { className: 'small', textContent: '+ Add image…', title: 'Or drop an image on this card, or paste one while it is open' });
      add.onclick = (e) => { e.stopPropagation(); pick.click(); };
      card.append(el('div', { className: 'refs' }, entity.references.map((r) => {
        const remove = el('button', { className: 'small remove', textContent: '×', title: `Remove ${r.label || 'this image'} (makes a new version)` });
        remove.onclick = act(() => api(`bible/${entity.id}/references/remove`, { assetId: r.assetId }));
        return el('figure', {}, r.missing ? 'missing' : el('img', { src: blobUrl(r.assetId), alt: r.label || '' }), el('figcaption', { textContent: r.label || '' }), remove);
      }), add, pick));
      const form = el('form');
      Object.entries(entity.version.fields).forEach(([key, value]) => form.append(el('label', { textContent: key }), el('input', { type: 'text', name: key, value })));
      form.append(el('button', { className: 'primary', textContent: 'Save as new version' }));
      form.onsubmit = act(async (e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(form));
        const { affected } = await api(`bible/${entity.id}`, { fields });
        document.activeElement.blur();
        toast(affected.length ? `${entity.name} is now v${entity.version.n + 1}. ${affected.length} shot${affected.length === 1 ? '' : 's'} downstream may be out of date — nothing was re-rendered.` : `${entity.name} saved.`);
      });
      card.append(form);
      if (entity.kind === 'look') {
        // Not part of the form: choosing a generator is not a new version.
        const pick = (kind) => generatorSelect(kind, entity.routing?.[kind], 'project default', (modelId) => api('routing', { entityId: entity.id, kind, modelId }));
        const box = el('div', { className: 'routing' }, el('label', { textContent: 'stills made with' }), pick('image'), el('label', { textContent: 'video made with' }), pick('video'),
          el('div', { className: 'meta', textContent: 'A production choice, not canon: changing it marks nothing out of sync.' }));
        box.onclick = (e) => e.stopPropagation();
        card.append(box);
      }
    }
    return card;
  }));
}

async function addReference(entity, file) {
  try {
    const r = await upload(`bible/${entity.id}/references`, file);
    toast(r.unchanged ? `${entity.name} already has that image.` : `Added to ${entity.name} (now v${r.version.n}).${r.affected.length ? ` ${r.affected.length} shot${r.affected.length === 1 ? '' : 's'} may be out of date.` : ''}`);
  } catch (error) { toast(error.message, 'error'); }
  await refresh({ force: true });
}

function markDownstream() {
  const edges = ui.state.graph.edges;
  const scenes = new Set(edges.filter((e) => e.from === ui.hoverEntity).map((e) => e.to));
  const entity = ui.state.bible.find((b) => b.id === ui.hoverEntity);
  document.querySelectorAll('.shot').forEach((card) => {
    const hit = !!entity && (entity.kind === 'look' || entity.kind === 'format'
      || edges.some((e) => e.to === card.dataset.id && (e.from === ui.hoverEntity || scenes.has(e.from))));
    card.classList.toggle('downstream', hit);
  });
}

// ---------- storyboard ----------

// Cards are kept by shot and rebuilt only when their own shot changed,
// so a clip playing in one card does not restart because another did.
const cards = new Map();
function renderBoard() {
  if (!changed('board', ui.state.board, ui.shotId)) return;
  $('board').replaceChildren(...ui.state.board.map((scene) => el('div', { className: 'scene' },
    el('h3', { textContent: scene.name }),
    el('div', { className: 'beat', textContent: `${scene.beat} · ${scene.timeOfDay}, ${scene.lighting}` }),
    el('div', { className: 'strip' }, scene.shots.map((shot) => {
      const signature = JSON.stringify([shot, ui.shotId === shot.id]);
      const kept = cards.get(shot.id);
      if (kept?.signature === signature) return kept.card;
      const shown = shot.master || shot.take;
      const card = el('div', { className: `shot is-${shot.status.state}${ui.shotId === shot.id ? ' selected' : ''}` },
        el('div', { className: 'thumb' }, shown ? media(shown, shot.name) : 'no take yet'),
        el('div', { className: 'name' }, el('span', { textContent: shot.name }), el('span', { className: `badge state-${shot.status.state}`, textContent: shot.status.state === 'stale' ? 'out of sync' : shot.status.state === 'review' ? 'new take to review' : shot.status.state })),
        el('div', { className: 'sub', textContent: `${shot.kind} · ${shot.durationS}s · ${shot.takeCount} take${shot.takeCount === 1 ? '' : 's'}${shown ? ` · ${shown.tier}` : ''}` }),
        shot.status.reasons.length ? el('div', { className: 'ripple', textContent: `↯ ${shot.status.reasons.map((r) => r.message).join('; ')}` }) : null);
      card.style.setProperty('--dur', shot.durationS);
      card.dataset.id = shot.id;
      card.onclick = () => selectShot(shot.id);
      cards.set(shot.id, { signature, card });
      return card;
    })))));
  markDownstream();
}

// ---------- graph ----------

function renderGraph() {
  if (!changed('graph', ui.state.graph)) return;
  const { nodes, edges } = ui.state.graph;
  const cols = { bible: nodes.filter((n) => n.type === 'bible'), scene: nodes.filter((n) => n.type === 'scene'), shot: nodes.filter((n) => n.type === 'shot') };
  const W = 190, H = 34, GAP = 14, X = { bible: 20, scene: 330, shot: 640 };
  const pos = {};
  Object.entries(cols).forEach(([type, list]) => list.forEach((n, i) => (pos[n.id] = { x: X[type], y: 40 + i * (H + GAP) })));
  const height = 60 + Math.max(...Object.values(cols).map((l) => l.length)) * (H + GAP);
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs, text) => { const n = document.createElementNS(ns, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); if (text) n.textContent = text; return n; };
  const svg = s('svg', { viewBox: `0 0 850 ${height}`, height });
  [['bible', 'Story Bible'], ['scene', 'Scenes'], ['shot', 'Shots']].forEach(([t, label]) => svg.append(s('text', { x: X[t], y: 22, class: 'col' }, label)));
  edges.filter((e) => pos[e.from] && pos[e.to]).forEach((e) => {
    const a = pos[e.from], b = pos[e.to], x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2, mid = (x1 + x2) / 2;
    svg.append(s('path', { d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`, class: `edge${e.stale ? ' stale' : ''}` }));
  });
  nodes.forEach((n) => {
    const g = s('g', { class: `node ${n.type} ${n.state || ''}`, transform: `translate(${pos[n.id].x},${pos[n.id].y})` });
    g.append(s('rect', { width: W, height: H }), s('text', { x: 10, y: 21 }, `${n.label}${n.type === 'bible' ? `  · v${n.version}` : n.state === 'stale' ? '  ↯' : n.state === 'review' ? '  ?' : ''}`));
    if (n.type === 'shot') g.onclick = () => selectShot(n.id);
    svg.append(g);
  });
  $('graph').replaceChildren(svg);
}

// ---------- inspector ----------

async function selectShot(id) {
  ui.shotId = id;
  remember();
  await refresh();
  document.querySelector(`.shot[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderInspector() {
  const d = ui.detail;
  if (!d) return;
  if ($('inspector').contains(document.activeElement) && ['TEXTAREA', 'INPUT'].includes(document.activeElement.tagName) && document.activeElement.type !== 'range') return;
  if (!changed('inspector', d)) return;
  const { shot, compiled } = d;
  const root = el('div');

  const note = el('textarea', { rows: 3, value: shot.notes });
  const camera = el('input', { type: 'text', value: shot.camera, placeholder: 'camera' });
  const saveShot = act(() => api(`shots/${shot.id}`, { notes: note.value, camera: camera.value }));
  note.onchange = saveShot; camera.onchange = saveShot;
  const via = { shot: 'chosen for this shot', look: 'the look\'s generator', project: 'project default', default: 'built-in mock' }[d.routedBy] || '';
  root.append(el('h2', { textContent: `${shot.name} · ${d.model.label}` }), el('div', { className: 'meta', textContent: `${via}${d.model.mode === 'handoff' ? ' · by hand, through your subscription' : ''}` }), note, el('div', { className: 'row' }, camera));

  root.append(el('h3', {}, 'Compiled prompt', el('span', { className: `budget${compiled.overBudget ? ' over' : ''}`, textContent: `${compiled.tokens} / ${compiled.budget} tokens` })));
  compiled.clauses.filter((c) => c.text).forEach((c) => {
    const lock = el('button', { className: 'small', textContent: c.locked ? 'unlock' : 'lock', title: c.locked ? 'Go back to the compiled text' : 'Keep this text exactly, whatever changes upstream' });
    lock.onclick = act(async () => {
      if (c.locked) return api(`shots/${shot.id}/lock`, { key: c.key, text: null });
      const text = prompt(`Lock "${c.key}" as:`, c.text);
      if (text !== null) await api(`shots/${shot.id}/lock`, { key: c.key, text });
    });
    root.append(el('div', { className: `clause${c.dropped ? ' dropped' : ''}${c.locked ? ' locked' : ''}` },
      el('span', { className: 'key', textContent: c.key }),
      el('div', {}, el('div', { className: 'text', textContent: c.text }), el('div', { className: 'src', textContent: c.dropped ? `${c.source} — left out to fit the budget` : c.source })),
      lock));
  });
  if (compiled.negativePrompt) root.append(el('div', { className: 'note info', textContent: `Negative: ${compiled.negativePrompt}` }));

  if (d.diff.length) {
    root.append(el('h3', { textContent: 'Changed since the current take' }));
    d.diff.forEach((x) => root.append(el('div', { className: 'diff' }, el('b', { textContent: `${x.key}: ` }), x.before ? el('del', { textContent: x.before }) : null, ' ', x.after ? el('ins', { textContent: x.after }) : null)));
  }

  const notes = [...d.issues, ...d.continuity];
  if (notes.length) {
    root.append(el('h3', { textContent: 'Before you render' }));
    notes.forEach((n) => root.append(el('div', { className: `note ${n.severity}`, textContent: n.message })));
  }

  const fixable = d.issues.some((i) => i.fixable);
  const render = el('button', { className: 'primary', textContent: 'Render proxy', disabled: d.blockers.length > 0, title: d.blockers[0] || 'A fast draft at proxy resolution' });
  const refineBtn = el('button', { textContent: 'Critic → refine', disabled: !fixable, title: fixable ? 'Apply the fixes that need no decision' : 'Nothing to fix automatically' });
  refineBtn.onclick = act(async () => { const r = await api(`shots/${shot.id}/refine`, {}); toast(r.changes.join(' · ') || 'Nothing to change.'); });
  const byHand = d.model.mode === 'handoff';
  if (byHand) { render.textContent = 'Hand off proxy'; if (!d.blockers.length) render.title = 'Writes the prompt and attachment list for you to send'; }
  const rivals = modelsOf(d.model.kind).filter((m) => m.mode === 'handoff');
  const bake = el('button', { textContent: 'Compare generators', disabled: d.blockers.length > 0 || rivals.length < 2, title: `The same shot and seed to ${rivals.map((m) => m.label.split(' (')[0]).join(' and ')}, to judge side by side` });
  bake.onclick = act(async () => { await api(`shots/${shot.id}/bakeoff`, { modelIds: rivals.map((m) => m.id) }); showView('handoffs'); toast(`${rivals.length} hand-offs written for ${shot.name}. Nothing is sent for you.`); });
  render.onclick = act(async () => { await api(`shots/${shot.id}/render`, {}); if (byHand) showView('handoffs'); });
  root.append(el('div', { className: 'row' }, render, refineBtn, bake));

  if (d.references.length) {
    root.append(el('h3', { textContent: 'References attached automatically' }));
    root.append(el('div', { className: 'refs' }, d.references.map((r) => el('figure', {}, r.missing ? 'missing' : el('img', { src: blobUrl(r.assetId) }), el('figcaption', { textContent: `${r.from} · ${r.role}` })))));
  }

  root.append(el('h3', { textContent: `Takes (${d.takes.length})` }));
  [...d.takes].reverse().filter((t) => !t.promotedFromTakeId).forEach((take) => root.append(takeCard(take, shot, d.status)));
  $('inspector').replaceChildren(root);
}

function takeCard(take, shot, status) {
  const approved = shot.approvedTakeId === take.id;
  const card = el('div', { className: `take${approved ? ' approved' : ''}` },
    el('div', { className: 'head' }, el('span', { textContent: `Take ${take.n} · ${modelLabel(take.modelId).split(' (')[0]}${take.imported ? ' · imported' : ` · seed ${take.seed}`}${take.parentTakeId ? ' · branched' : ''}` }), el('span', { textContent: approved ? (status?.state === 'review' || status?.state === 'stale' ? 'approved · out of date' : 'approved') : status?.candidateTakeId === take.id ? 'matches current canon — approve to replace' : '' })));

  if (take.master) {
    // Proxy underneath, master on top, clipped at the slider.
    const wipe = el('div', { className: 'wipe' }, media(take),
      el('div', { className: 'top' }, media(take.master)), el('div', { className: 'bar' }),
      el('span', { className: 'tag a', textContent: 'proxy' }), el('span', { className: 'tag b', textContent: 'master' }));
    const slider = el('input', { type: 'range', min: 0, max: 100, value: ui.cuts[take.id] ?? 50 });
    const cut = () => { ui.cuts[take.id] = slider.value; wipe.style.setProperty('--cut', `${slider.value}%`); };
    slider.oninput = cut; cut();
    card.append(wipe, slider);
    card.append(el('div', { className: 'note info', textContent: take.master.composition == null ? 'Imported master: the studio cannot measure drift on files made elsewhere. Drag the wipe and check the framing yourself.' : take.master.composition === take.composition ? 'Same composition as the proxy — only the resolution changed.' : 'Composition differs from the proxy.' }));
  } else {
    card.append(media(take));
  }

  const row = el('div', { className: 'row' });
  if (!approved) { const b = el('button', { className: 'small', textContent: 'Approve' }); b.onclick = act(() => api(`shots/${shot.id}/approve`, { takeId: take.id })); row.append(b); }
  if (!take.master) {
    const check = take.promotion;
    const b = el('button', { className: 'small', textContent: 'Promote to master', disabled: !!check?.blockers?.length, title: check?.blockers?.[0] || 'Re-run this exact recipe at master resolution' });
    b.onclick = act(async () => { const r = await api(`takes/${take.id}/promote`, {}); toast(`Promoting: only ${r.changed.join(', ')} change.${r.warnings.length ? ` ${r.warnings[0]}` : ''}`); });
    row.append(b);
    [...(check?.blockers || []), ...(check?.warnings || [])].forEach((w) => card.append(el('div', { className: `note ${check.blockers.includes(w) ? 'block' : ''}`, textContent: w })));
  }
  const branch = el('button', { className: 'small', textContent: 'Branch (new seed)', title: 'Another take from the same locked prompt. This one is kept.' });
  branch.onclick = act(() => api(`takes/${take.id}/branch`, {}));
  row.append(branch);
  if (ui.detail && ui.detail.model.id !== take.modelId && take.tier === 'proxy') {
    const prefer = el('button', { className: 'small', textContent: `Use ${modelLabel(take.modelId).split(' (')[0]} from now on`, title: 'Make this take\'s generator the one this look uses. Approves nothing.' });
    prefer.onclick = act(async () => { const r = await api(`takes/${take.id}/prefer`, {}); toast(`${modelLabel(r.modelId)} is now the ${r.kind === 'image' ? 'stills' : 'video'} generator for ${r.lookName || 'the project'}.`); });
    row.append(prefer);
  }
  card.append(row);
  return card;
}

// ---------- jobs ----------

// What needs you first (failed, waiting on you, running), then the
// finished ones, folded away after a few.
const JOB_ORDER = { failed: 0, waiting: 1, running: 2, queued: 3 };
function renderJobs() {
  if (!changed('jobs', ui.state.jobs, ui.showFinished)) return;
  const sorted = [...ui.state.jobs].sort((a, b) => (JOB_ORDER[a.status] ?? 9) - (JOB_ORDER[b.status] ?? 9));
  const open = sorted.filter((j) => j.status in JOB_ORDER);
  const finished = sorted.filter((j) => !(j.status in JOB_ORDER));
  const jobs = [...open, ...(ui.showFinished ? finished : finished.slice(0, 4))];
  const hidden = finished.length - (jobs.length - open.length);
  const failedBatches = [...new Set(jobs.filter((j) => j.status === 'failed' && j.batchId).map((j) => j.batchId))];
  const rows = jobs.map((job) => {
    const buttons = el('span', { className: 'row' });
    if (job.status === 'failed') {
      const retry = el('button', { className: 'small', textContent: 'Retry' }); retry.onclick = act(() => api(`jobs/${job.id}/retry`, {})); buttons.append(retry);
      if (!job.byHand) { const fb = el('button', { className: 'small', textContent: 'Retry with fallback model' }); fb.onclick = act(() => api(`jobs/${job.id}/fallback`, {})); buttons.append(fb); }
    }
    return el('div', { className: 'job' },
      el('span', { className: `s-${job.status}`, textContent: job.status === 'queued' && job.error ? `retrying (${job.attempts}/${job.maxAttempts})` : job.status === 'waiting' ? 'waiting for you' : job.status }),
      el('div', {}, el('div', { textContent: `${job.label}${job.fallbackOf ? ' · fallback' : ''}${job.recoveredAt ? ' · recovered after restart' : ''}` }),
        job.error ? el('div', { className: 'advice', textContent: `${job.error.class}: ${job.error.message} ${job.error.advice}` }) : null),
      buttons);
  });
  const resume = failedBatches.map((id) => { const b = el('button', { className: 'small warn', textContent: 'Resume failed batch' }); b.onclick = act(() => api(`batches/${id}/resume`, {})); return b; });
  const more = hidden > 0 || ui.showFinished ? el('button', { className: 'small', textContent: ui.showFinished ? 'Show fewer' : `Show ${hidden} more finished` }) : null;
  if (more) more.onclick = () => { ui.showFinished = !ui.showFinished; renderJobs(); };
  $('jobs').replaceChildren(...(resume.length ? [el('div', { className: 'row' }, resume)] : []), ...(rows.length ? rows : [el('p', { className: 'empty', textContent: 'Nothing has been rendered yet.' })]), ...(more ? [more] : []));
}

// ---------- hand-offs ----------
//
// One card per take that is waiting on a person. The studio has written
// the message and gathered the attachments; sending is done by hand, in
// the platform's own page.

function renderHandoffs() {
  const list = ui.state.handoffs;
  $('handoffs-tab').textContent = list.length ? `Hand-offs (${list.length})` : 'Hand-offs';
  // The paste target: the one whose message was copied last, or the
  // only one waiting.
  if (ui.armed && !list.some((h) => h.jobId === ui.armed)) ui.armed = null;
  const target = pasteTarget();
  // Redrawing would drop a text selection or a half-chosen file, so only
  // redraw when the hand-offs themselves (or the paste target) changed.
  if (!changed('handoffs', list.map((h) => h.jobId), target?.jobId)) return;
  if (!list.length) return $('handoffs').replaceChildren(el('p', { className: 'empty', textContent: 'Nothing is waiting on you. Route stills or video to ChatGPT or Gemini (top right, or on the look) and render a shot: the prompt and attachments will appear here for you to send.' }));
  $('handoffs').replaceChildren(...list.map((h) => {
    const name = h.generator.split(' (')[0];
    const copyOpen = el('button', { className: 'primary', textContent: `Copy message & open ${name} ↗`, title: 'Copies the message, then opens the platform in a new tab. You send it yourself.' });
    copyOpen.onclick = async () => {
      await copyMessage(h);
      window.open(h.url, '_blank', 'noopener');
    };
    const copy = el('button', { textContent: 'Copy only' });
    copy.onclick = () => copyMessage(h);
    const file = el('input', { type: 'file', accept: h.accepts, hidden: true });
    const importBtn = el('button', { className: 'primary', textContent: 'Import the result…' });
    importBtn.onclick = () => file.click();
    file.onchange = () => file.files[0] && deliver(h, file.files[0]);
    const refused = el('button', { className: 'small', textContent: 'It refused', title: 'Record that the platform would not make this' });
    refused.onclick = act(() => api(`jobs/${h.jobId}/refused`, {}));
    const cancel = el('button', { className: 'small', textContent: 'Withdraw' });
    cancel.onclick = act(() => api(`jobs/${h.jobId}/cancel`, {}));
    const isTarget = target?.jobId === h.jobId;
    const card = el('div', { className: `handoff${isTarget ? ' armed' : ''}` },
      el('h3', {}, `${h.shotName} · ${h.tier} · ${h.generator}`, isTarget ? el('span', { className: 'paste-hint', textContent: `${navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+'}V pastes the result here` }) : null),
      el('ol', {}, h.steps.map((step) => el('li', { textContent: step }))),
      h.attachments.length ? el('div', { className: 'refs' }, h.attachments.map((a) => el('a', { href: `${blobUrl(a.blobId)}?download=${encodeURIComponent(a.label)}`, title: `Click to download, or drag into the chat — ${a.why}` },
        el('figure', {}, el('img', { src: blobUrl(a.blobId) }), el('figcaption', { textContent: `↓ ${a.label}` }))))) : null,
      el('pre', { textContent: h.message }),
      el('div', { className: 'row' }, copyOpen, copy, importBtn, file, el('span', { className: 'spacer' }), refused, cancel),
      el('div', { className: 'drop-hint', textContent: 'Drop the result anywhere on this card, pick it with Import, or copy the image in the chat and paste it here.' }));
    dropTarget(card, (dropped) => deliver(h, dropped));
    return card;
  }));
}

function pasteTarget() {
  const list = ui.state?.handoffs || [];
  return list.find((h) => h.jobId === ui.armed) || (list.length === 1 ? list[0] : null);
}

async function copyMessage(h) {
  await navigator.clipboard.writeText(h.message);
  ui.armed = h.jobId;
  renderHandoffs();
  toast('Copied. Paste it into the chat and send it yourself — then paste or drop the result back here.');
}

async function deliver(h, file) {
  try {
    const data = await upload(`jobs/${h.jobId}/deliver`, file);
    ui.shotId = h.shotId;
    if (ui.armed === h.jobId) ui.armed = null;
    // Nothing else waiting: go and look at what came back.
    if (ui.state.handoffs.length <= 1) { showView('board'); drawn.board = null; }
    remember();
    toast(`Imported as take ${data.take.n} of ${h.shotName}.`);
  } catch (error) { toast(error.message, 'error'); }
  await refresh({ force: true });
}

// Accept a dropped file on an element, with a highlight while dragging.
function dropTarget(node, onFile) {
  node.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); node.classList.add('dropping'); } });
  node.addEventListener('dragleave', () => node.classList.remove('dropping'));
  node.addEventListener('drop', (e) => {
    node.classList.remove('dropping');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    onFile(file);
  });
}

function showView(view) {
  ui.view = view;
  remember();
  document.querySelectorAll('.views button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  ['board', 'graph', 'handoffs'].forEach((id) => ($(id).hidden = id !== view));
}

// ---------- header ----------

function renderHeader() {
  const shots = ui.state.board.flatMap((s) => s.shots);
  const stale = shots.filter((s) => s.status.state === 'stale');
  const promotable = shots.filter((s) => s.status.state === 'approved' && s.take?.tier === 'proxy');
  $('rerender-stale').hidden = stale.length === 0;
  $('rerender-stale').textContent = `Re-render ${stale.length} out-of-sync shot${stale.length === 1 ? '' : 's'}`;
  $('rerender-stale').onclick = act(async () => { await api('rerender', { shotIds: stale.map((s) => s.id) }); toast(`Queued ${stale.length} proxy re-render${stale.length === 1 ? '' : 's'}. Approved takes stay approved until you approve a replacement.`); });
  $('promote-approved').hidden = promotable.length === 0;
  $('promote-approved').textContent = `Promote ${promotable.length} approved to master`;
  $('promote-approved').onclick = act(async () => {
    const r = await api('promote-approved', {});
    const skipped = r.skipped || [];
    toast(`Promoting ${r.results.length} to master.${skipped.length ? ` Skipped ${skipped.length}: ${skipped.map((s) => `${s.name} — ${s.reason}`).join(' ')}` : ''}`);
  });
  const waiting = ui.state.handoffs.length;
  document.title = waiting ? `(${waiting}) Production Studio` : 'Production Studio';
  const d = ui.state.delivery;
  $('delivery').textContent = `${d.rows.filter((r) => r.state === 'mastered').length}/${d.rows.length} shots mastered · ${d.totalS}s`;
  $('chaos').value = ui.state.chaos;
  // Project-wide generators. Left alone while one is open.
  ['image', 'video'].forEach((kind) => {
    const select = $(`route-${kind}`);
    if (document.activeElement === select) return;
    select.replaceChildren(el('option', { value: '', textContent: 'built-in mock' }), ...modelsOf(kind).map((m) => el('option', { value: m.id, textContent: m.label })));
    select.value = ui.state.routing[kind] || '';
    select.onchange = act(async () => { await api('routing', { kind, modelId: select.value || null }); select.blur(); });
  });
}

// One refresh: ask whether the state changed; fetch the selected shot's
// detail only when something did (or the selection moved); redraw only
// the sections whose data changed.
async function refresh({ force = false } = {}) {
  let next;
  try {
    next = await fetchIfChanged('state', force ? null : net.stateTag);
    setOffline(false);
  } catch (error) {
    setOffline(true);
    return;
  }
  if (next) { ui.state = next.data; net.stateTag = next.tag; }
  if (!ui.state) return;
  let detailChanged = false;
  if (ui.shotId && (next || force || net.detailFor !== ui.shotId)) {
    const same = net.detailFor === ui.shotId && !force;
    const detail = await fetchIfChanged(`shots/${ui.shotId}`, same ? net.detailTag : null).catch(() => null);
    if (detail) { ui.detail = detail.data; net.detailTag = detail.tag; net.detailFor = ui.shotId; detailChanged = true; }
  } else if (!ui.shotId && ui.detail) {
    ui.detail = null; net.detailFor = null; detailChanged = true;
    $('inspector').replaceChildren(el('p', { className: 'empty', textContent: 'Select a shot to inspect its prompt, references and takes. ← → steps through shots.' }));
    drawn.inspector = null;
  }
  if (!next && !detailChanged) return;
  renderHeader(); renderBible(); renderJobs(); renderInspector(); renderHandoffs();
  renderView();
}

// The board and graph are drawn only while showing, so switching to one
// draws it from what the page already has: the server may well answer
// "nothing changed", and that must not leave the new view blank.
function renderView() {
  if (!ui.state) return;
  if (ui.view === 'board') renderBoard();
  if (ui.view === 'graph') renderGraph();
}

function setOffline(offline) {
  if (net.offline === offline) return;
  net.offline = offline;
  $('offline').hidden = !offline;
}

// The view and selected shot live in the address, so a reload (or a
// bookmark) comes back to the same place.
function remember() {
  const params = new URLSearchParams();
  if (ui.view !== 'board') params.set('view', ui.view);
  if (ui.shotId) params.set('shot', ui.shotId);
  history.replaceState(null, '', params.size ? `#${params}` : location.pathname);
}
function recall() {
  const params = new URLSearchParams(location.hash.slice(1));
  ui.shotId = params.get('shot');
  showView(['board', 'graph', 'handoffs'].includes(params.get('view')) ? params.get('view') : 'board');
}

document.querySelectorAll('.views button').forEach((button) => {
  button.onclick = () => { showView(button.dataset.view); drawn.board = drawn.graph = null; renderView(); refresh(); };
});
$('chaos').onchange = act(() => api('chaos', { mode: $('chaos').value }));

// ← → (or j / k) step through shots in story order; Esc deselects.
document.addEventListener('keydown', (e) => {
  if (!ui.state || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, select, [contenteditable]')) return;
  const order = ui.state.board.flatMap((scene) => scene.shots.map((shot) => shot.id));
  const step = { ArrowRight: 1, ArrowLeft: -1, j: 1, k: -1 }[e.key];
  if (step) {
    e.preventDefault();
    const at = order.indexOf(ui.shotId);
    const next = order[at === -1 ? 0 : Math.min(order.length - 1, Math.max(0, at + step))];
    if (next && next !== ui.shotId) selectShot(next);
  } else if (e.key === 'Escape' && ui.shotId) {
    ui.shotId = null;
    remember();
    refresh();
  }
});

// Paste an image or clip: into the open Story Bible entry if one is open,
// otherwise as the result of the hand-off it belongs to.
document.addEventListener('paste', (e) => {
  if (e.target.closest?.('input, textarea, [contenteditable]')) return;
  const file = [...(e.clipboardData?.files || [])][0];
  if (!file || !ui.state) return;
  e.preventDefault();
  const entity = ui.state.bible.find((b) => b.id === ui.openEntity);
  if (entity) return addReference(entity, file);
  const target = pasteTarget();
  if (target) return deliver(target, file);
  toast(ui.state.handoffs.length ? 'Several hand-offs are waiting. Click "Copy" on the one this belongs to, or drop the file on its card.' : 'Nothing to paste into. Open a Story Bible entry to add a reference image, or hand off a shot first.', 'error');
});
// A file dropped anywhere else is ignored rather than opened in place of the studio.
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

// Poll once a second while the tab is visible; catch up the moment it is.
function poll() {
  setTimeout(async () => {
    if (!document.hidden) await refresh().catch(() => {});
    poll();
  }, 1000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

// A link or an edited address can change the view without a reload.
// (remember() uses replaceState, which does not fire this, so no loop.)
window.addEventListener('hashchange', () => { recall(); drawn.board = drawn.graph = null; renderView(); refresh({ force: true }); });

recall();
refresh();
poll();
