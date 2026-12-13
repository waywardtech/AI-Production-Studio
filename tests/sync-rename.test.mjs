// The Drive folder follows the extension's rename from "Edge Studio" to
// "Edge Prompt Studio" without losing or duplicating anyone's work.
import { installFakeChrome, makeChecker } from './fake-chrome.mjs';
import { createFakeDrive } from './fake-drive.mjs';
import { EXTENSION } from './paths.mjs';

const fake = installFakeChrome();
const store = await import(new URL('shared/store.js', EXTENSION));
const model = await import(new URL('shared/model.js', EXTENSION));
const { createDrive } = await import(new URL('shared/drive.js', EXTENSION));
const { createSyncEngine, ROOT_FOLDER_NAME } = await import(new URL('shared/sync.js', EXTENSION));
const { eq, done } = makeChecker();

const roots = (driveFake) =>
  [...driveFake.files.values()].filter((f) => f.appProperties?.edgeStudioRole === 'root' && !f.trashed);

async function scenario({ existingName, rememberId }) {
  fake.areas.local.clear();
  const driveFake = createFakeDrive();
  const client = createDrive({ fetchImpl: driveFake.fetchImpl, auth: driveFake.auth() });
  let old = null;
  if (existingName) {
    old = await client.createFolder({ name: existingName, appProperties: { edgeStudioRole: 'root' } });
  }
  await store.setSetting('google', { connected: true, ...(rememberId && old ? { rootFolderId: old.id } : {}) });
  await store.put('projects', { ...model.newProject('Apex'), id: 'prj-apex' });
  const summary = await createSyncEngine({ drive: client }).run();
  return { driveFake, old, summary };
}

console.log('--- the new name ---');
eq(ROOT_FOLDER_NAME, 'Edge Prompt Studio', 'the Drive folder is named after Edge Prompt Studio');

console.log('--- a fresh install ---');
{
  const { driveFake, summary } = await scenario({});
  const all = roots(driveFake);
  eq([summary.errors.length, all.length, all[0]?.name], [0, 1, 'Edge Prompt Studio'], 'makes one "Edge Prompt Studio" folder');
}

console.log('--- this computer already made "Edge Studio" ---');
{
  const { driveFake, old, summary } = await scenario({ existingName: 'Edge Studio', rememberId: true });
  const all = roots(driveFake);
  eq([summary.errors.length, all.length, all[0]?.id === old.id, all[0]?.name], [0, 1, true, 'Edge Prompt Studio'],
    'renames the same folder in place, without making a second one');
  const [apex] = driveFake.byName('Apex');
  eq(apex.parents[0], old.id, 'the projects stay inside it');
}

console.log('--- another computer made "Edge Studio" ---');
{
  const { driveFake, old } = await scenario({ existingName: 'Edge Studio', rememberId: false });
  const all = roots(driveFake);
  eq([all.length, all[0]?.id === old.id, all[0]?.name], [1, true, 'Edge Prompt Studio'],
    'finds it by its app property and renames it in place');
}

console.log('--- the person gave the folder their own name ---');
{
  const { driveFake, old } = await scenario({ existingName: 'Films 2026', rememberId: true });
  const all = roots(driveFake);
  eq([all.length, all[0]?.id === old.id, all[0]?.name], [1, true, 'Films 2026'], 'a name the person chose is left alone');
}

done();
