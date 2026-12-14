// The names Chrome shows for the extension.
import { readFileSync } from 'node:fs';
import { makeChecker } from './fake-chrome.mjs';
import { EXTENSION } from './paths.mjs';

const manifest = JSON.parse(readFileSync(new URL('manifest.json', EXTENSION), 'utf8'));
const { eq, done } = makeChecker();

eq(manifest.name, 'Edge Prompt Studio', 'the full name is Edge Prompt Studio');
// Chrome recommends a short name of 12 characters or fewer and may cut a
// longer one off. "Prompt" is the word that says what the tool is for, so
// it has to survive whole.
eq(manifest.short_name.length <= 12, true, `the short name fits in 12 characters ("${manifest.short_name}")`);
eq(/\bPrompt\b/.test(manifest.short_name), true, 'the short name shows "Prompt" in full');

done();
