# Contributing

Thank you for looking. Issues and pull requests are welcome. This page
covers how the project is put together, and what a change needs before it
is merged.

## Ground rules

These are the product, not style preferences. A change that breaks one
will not be merged, however useful it is otherwise.

1. **Nothing presses send.** Neither tool calls an AI model or submits
   anything on the user's behalf. A prompt is left in the input box; a
   hand-off is sent by the person. A future model API belongs behind the
   adapter interface in `pipeline/src/adapters.mjs`, and only ever runs
   when the person asks.
2. **No dependencies.** Both tools run from a clone with no install and no
   build step. Use what Node and the browser provide. (`playwright-core`
   for the optional browser tests is the one exception, and is never
   shipped.)
3. **Nothing leaves the computer** except what the person sends to a chat
   site and, in Edge Prompt Studio, Google Drive once connected.
4. **History is never rewritten.** Story Bible versions, recipes, takes
   and stored files are written once. An edit makes a new record.
5. **Say what isn't proven.** If something hasn't been checked against a
   live site or service, the docs say so.

## Setup

```
git clone https://github.com/waywardtech/AI-Production-Studio.git
cd AI-Production-Studio
npm test              # every Node test, both tools
npm run studio        # the Production Studio on http://localhost:4173
```

Node 20 or later. For Edge Prompt Studio, load `extension/` unpacked in Chrome.

The optional real-browser tests for the extension:

```
npm install --no-save playwright-core
npm run test:browser
```

## Where things are

| Path | What |
|---|---|
| `pipeline/src/` | The Production Studio service, with no HTTP in it: `studio.mjs` (everything a person can do), `store.mjs`, `jobs.mjs`, `compiler.mjs`, `recipe.mjs`, `consistency.mjs`, `adapters.mjs`, `handoff.mjs` |
| `pipeline/server.mjs` | The HTTP layer, and nothing else |
| `pipeline/ui/` | The page: plain HTML, CSS and ES modules |
| `pipeline/tests/` | One file per concern; `run.mjs` runs them each in its own process |
| `extension/` | Edge Prompt Studio. `shared/` is used by every page; see the [code layout](extension/README.md#code-layout) |
| `tests/` | Edge Prompt Studio's Node tests (against a fake `chrome.*`) and `tests/browser/` |

The rules a change must keep are written down:
[PIPELINE_ARCHITECTURE.md](PIPELINE_ARCHITECTURE.md) for the studio, and
[HARNESS_CHANGELOG.md](HARNESS_CHANGELOG.md) for the extension's timeouts.

## How changes are made here

**Tests first, for anything that fixes a failure.** Write the test, run it,
and see it fail for the reason you expect. Then make the fix and see it
pass. Then undo the fix for a moment and check the test catches it again.
A test that passes without the fix proves nothing.

**Tests are plain Node.** No framework: a file prints `PASS` or `FAIL` per
check and exits non-zero on a failure. Name each check as a sentence about
the behaviour (`'a crash after the last call loses nothing'`), because the
output is read as a list of what the software promises.

**Comments say why.** What the code does is in the code. A comment is for
the reason: the failure it prevents, the trade-off it makes, the thing
that would go wrong if it were "simplified".

**Commit messages tell the story.** The subject says what changed for the
person using it, in plain words ("Give up on a frozen tab instead of
waiting on it"). The body says what was wrong, what changed, and how it
was checked, including numbers if it was about speed.

**User-facing text is plain.** Say what happened and what to do next, in
the words a filmmaker would use, not the code's.

## Before you open a pull request

- [ ] `npm test` passes.
- [ ] New behaviour has tests; a fix has a test that failed without it.
- [ ] Anything a person sees has been looked at in a real browser.
- [ ] The guides and the architecture doc still describe what the code
      does.
- [ ] Anything not checked against a live service says so.
- [ ] A line in [CHANGELOG.md](CHANGELOG.md) under *Unreleased*.

Security problems go to [SECURITY.md](SECURITY.md), not to an issue.

By contributing you agree your work is released under the
[MIT License](LICENSE).
