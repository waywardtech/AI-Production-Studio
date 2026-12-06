// Derived views are cached per store revision, and reference images can
// be brought into the Story Bible from outside.
import { makeChecker, seedFilm, testStudio } from './helpers.mjs';

const { eq, done } = makeChecker();
const png = (label) => Buffer.from(`\x89PNG fake ${label}`);
const refusal = (fn) => { try { fn(); return null; } catch (error) { return error.refusal ? error.message : `not a refusal: ${error.message}`; } };

console.log('--- views are worked out once per change ---');
{
  const { studio } = testStudio();
  const film = seedFilm(studio);
  studio.render(film.shots[0].id, { seed: 1 });
  await studio.queue.drain();
  const a = studio.board();
  eq(studio.board() === a, true, 'asking twice with nothing changed returns the same answer without recomputing it');
  studio.approve(film.shots[0].id, studio.takesOf(film.shots[0].id)[0].id);
  const b = studio.board();
  eq([b === a, b[0].shots.find((s) => s.id === film.shots[0].id).status.state], [false, 'approved'], 'any write and the next answer is fresh');

  let threw = false;
  try { b[0].shots[0].status.state = 'mastered'; } catch { threw = true; }
  eq([threw, studio.board()[0].shots[0].status.state], [true, 'approved'], 'a caller cannot spoil the cached answer by editing it');

  eq(studio.staleness(film.shots[1].id).state, 'empty', 'staleness before an edit');
  studio.render(film.shots[1].id, { seed: 2 });
  await studio.queue.drain();
  studio.reviseEntity(film.ana.id, { fields: { wardrobe: 'flight suit' } });
  eq(studio.staleness(film.shots[1].id).state, 'stale', 'and immediately after one — never a remembered answer from before the edit');
}

console.log('\n--- the graph marks the edge the change came along ---');
{
  const { studio } = testStudio();
  const film = seedFilm(studio);
  const shot = film.shots[1]; // Wes and Ana
  studio.render(shot.id, { seed: 3 });
  await studio.queue.drain();
  const edge = (from) => studio.graph().edges.find((e) => e.from === from && e.to === shot.id);
  eq([edge(film.wes.id).stale, edge(film.ana.id).stale, edge(film.scene.id).stale], [false, false, false], 'nothing stale while the take is current');
  studio.reviseEntity(film.ana.id, { fields: { wardrobe: 'flight suit' } });
  eq([edge(film.wes.id).stale, edge(film.ana.id).stale, edge(film.scene.id).stale], [false, true, false], 'an edit to Ana marks only the Ana edge');
  studio.updateScene(film.scene.id, { lighting: 'overcast' });
  eq(edge(film.scene.id).stale, true, 'an edit to the scene marks the scene edge');
  eq(studio.graph().edges.filter((e) => e.to === shot.id).length, 3, 'one edge per input, no duplicates');
}

console.log('\n--- bringing in your own reference images ---');
{
  const { studio } = testStudio();
  const film = seedFilm(studio);
  const shot = film.shots[2]; // Ana only
  studio.render(shot.id, { seed: 4 });
  await studio.queue.drain();
  const v1 = studio.head(film.ana.id).version;

  const added = studio.addReference(film.ana.id, { bytes: png('ana sheet'), mime: 'image/png', filename: 'Ana turnaround v2.png' });
  const v2 = studio.head(film.ana.id).version;
  eq([v2.n, v2.referenceAssetIds.length], [v1.n + 1, v1.referenceAssetIds.length + 1], 'adding an image makes a new version of the entry, with the image added');
  eq(added.affected.includes(shot.id) && studio.staleness(shot.id).state, 'stale', 'and every shot that uses the entry is out of date — the references are canon');
  const ref = studio.referencesOf(film.ana.id).at(-1);
  eq([ref.label, ref.mime], ['Ana turnaround v2', 'image/png'], 'named from the file');
  eq(Buffer.compare(studio.readBlob(ref.assetId).bytes, png('ana sheet')), 0, 'and readable byte for byte');

  const { job } = studio.render(shot.id, { modelId: 'gemini-video', seed: 5 });
  eq(studio.handoffSheet(job.id).attachments.some((a) => a.blobId === ref.assetId && a.label === 'Ana turnaround v2'), true, 'a hand-off for the shot now attaches it');

  const again = studio.addReference(film.ana.id, { bytes: png('ana sheet'), mime: 'image/png', filename: 'copy.png' });
  eq([again.unchanged, studio.head(film.ana.id).version.n], [true, v2.n], 'the same image twice changes nothing');
  eq(!!refusal(() => studio.addReference(film.ana.id, { bytes: Buffer.from('ftyp'), mime: 'video/mp4' })), true, 'a video is refused as a reference');
  eq(!!refusal(() => studio.addReference(film.ana.id, { bytes: Buffer.alloc(0), mime: 'image/png' })), true, 'and so is an empty file');

  studio.removeReference(film.ana.id, ref.assetId);
  eq([studio.head(film.ana.id).version.n, studio.head(film.ana.id).version.referenceAssetIds.includes(ref.assetId)], [v2.n + 1, false], 'removing one is another new version');
  eq(studio.store.get('bibleVersions', v2.id).referenceAssetIds.includes(ref.assetId), true, 'and the version that had it still does');
  eq(!!refusal(() => studio.removeReference(film.ana.id, ref.assetId)), true, 'removing one that is not there is refused');
}

done();
