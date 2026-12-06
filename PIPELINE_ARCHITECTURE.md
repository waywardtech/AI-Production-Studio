# Production Studio — pipeline architecture

`pipeline/` is a local web app for making a film with generative models
the way a production house does: Development → Pre-production →
Production → Post → Delivery. Run it with `npm run studio` and open
<http://localhost:4173>.

It has no dependencies. The server is `node:http`, the store is one JSON
file, the UI is plain HTML, CSS and JavaScript.

**What is real and what is not.** The data model, compiler, consistency
checks, job queue and UI are real and tested. The studio calls no AI
service. A generator is one of two things:

- a **hand-off** to a chat subscription (ChatGPT, Gemini, Sora, Flow):
  the studio writes the prompt and the attachment list, a person sends
  it and imports the result (section 4);
- a **built-in mock** that draws a deterministic SVG from a recipe. The
  mocks reproduce the properties that matter (seed lock or its absence,
  tiers, latency, the failure classes) so the rules below can be tested.

No API adapter exists yet. The hand-off path has been run end to end in a
browser with stand-in files, not with real output from those platforms.
Voice and lip-sync models are declared but no UI stage uses them.

## 1. Assets

Everything is one of two kinds of record.

| Kind | Collections | Rule |
|---|---|---|
| Immutable | `bibleVersions`, `recipes`, `takes`, `blobs` | Written once. The store refuses to overwrite or remove them. |
| Pointers | `bible`, `scenes`, `shots`, `jobs`, `batches`, `project` | Small mutable records that point at immutable ones. |

An edit never changes an existing version. It writes a new immutable
record and moves a pointer.

Records are frozen when stored, so a read hands back the stored record
itself and an attempt to edit one in place throws.

**On disk** (`pipeline/.data/`): a snapshot, `studio.json`, and a journal,
`studio.json.log`. Every change appends one line to the journal before
the call returns, so the cost of a change is the size of that record, not
the size of the film. Once the journal is larger than the snapshot (and
over 256 KB), it is folded into a new snapshot. Loading replays the
journal over the snapshot. Imported media and reference images are
separate files in `files/`, named by content hash.

```
Story Bible entry ──head──→ bibleVersion v3 ──parent──→ v2 ──→ v1
  (character, prop, location, look, format)

scene ──→ shot ──approvedTakeId──→ take ──recipeId──→ recipe ──inputs──→ the bibleVersions,
            └────headTakeId─────→ take                                  scene and shot revisions
                                   ├─ parentTakeId        (branched or re-rendered from)
                                   ├─ promotedFromTakeId  (the proxy this master came from)
                                   └─ blobId → blob       (the rendered file, keyed by content hash)
```

### The generation recipe

A recipe is the complete, replayable instruction for one render.

| Field | Meaning |
|---|---|
| `seed` | The random seed. |
| `compiledPrompt`, `negativePrompt` | Output of the prompt compiler. |
| `referenceAssetIds`, `referenceHashes` | Canonical vault images, by id and by content hash. |
| `modelId` | Which adapter. |
| `controlParams` | Duration, aspect ratio, camera and similar. |
| `resolutionTier`, `resolution` | `proxy` or `master`, and the pixel size. |
| `promotedFromRecipeId`, `upscaleGuidance` | Present on masters only. |
| `inputs` | Provenance: the Story Bible version ids and the scene and shot revisions it was compiled from. |

The recipe id is a hash of everything except `inputs`, so the same
instruction always has the same id. A take's id is derived from its
recipe's id: one recipe, one take.

### Staleness is computed, never stored

A take is out of sync when its recipe's `inputs` differ from the current
heads. Nothing is flagged at edit time, so nothing can be missed and
nothing needs clearing. Shot states:

| State | Meaning |
|---|---|
| `empty` | No take yet. |
| `draft` | Has a current take, not approved. |
| `approved` | Approved take is current; no master. |
| `mastered` | Approved take is current and has a master. |
| `stale` | The take the shot stands on was compiled from superseded inputs. |
| `review` | The approved take is stale, and a take compiled from current inputs is waiting for approval (`candidateTakeId`). |

An approved take stays approved until a person approves another. A Story
Bible edit changes no take, recipe or file, and starts no render.

## 2. Proxy → master invariants

Promotion re-runs a proxy take's own recipe at master resolution.

1. **Only resolution changes.** `promoteRecipe` copies the proxy recipe
   and changes `resolutionTier`, `resolution`, `promotedFromRecipeId` and
   optionally `upscaleGuidance`. `assertPromotionInvariant` throws if
   any other field differs: `seed`, `compiledPrompt`, `negativePrompt`,
   `referenceAssetIds`, `referenceHashes`, `modelId` and `controlParams`
   are identical by construction and by check.
2. **The recipe that runs is the locked one**, not a recompile. Promoting
   a stale take gives a master that matches its proxy, not today's canon.
3. **Same aspect ratio.** A master tier of a different shape is refused.
4. **The model must be able to hold the composition.**
   `promotionCheck(takeId)` decides before anything is queued:

   | Model | Result |
   |---|---|
   | Locks its seed across resolutions | Promote. |
   | No seed lock, accepts an init frame | Promote with `upscaleGuidance: { mode: 'init-frame', fromTakeId }` and warn. |
   | Neither | Refused. No job is queued. |

5. **Drift is visible.** Each take records a `composition` key. The UI
   compares proxy and master and offers an A/B wipe.
6. **Stale takes need a decision.** Promoting one by hand warns and names
   what changed. Batch promotion skips it and reports why.
7. **Promotion is idempotent.** Same proxy, same master recipe id, same
   job, one model call.

## 3. Job recovery state machine

```
            enqueue (deduplicated by key = render:<recipeId>)
                │
                ▼
   ┌───────► queued ───────► running ───────► succeeded
   │            ▲               │
   │            │               ├─ transient / timeout, attempts left ──→ queued (with backoff)
   │            │               ├─ any other failure, or attempts spent ─→ failed
   │            │               └─ process died ─→ recover() at start-up ─→ queued
   │            │                                   (after 3 interruptions → failed: interrupted)
   │            │
   └── Retry · Resume failed batch          failed ──→ Retry with fallback: a new recipe,
        (the same job, attempts reset)                  recompiled for the fallback model
```

- **Heartbeat and timeout.** A running job beats every second and is
  aborted at its timeout (60 s by default), which counts as a `timeout`
  failure.
- **Failures are classified first**, because the class decides the
  response:

  | Class | Retried automatically | What the creator is told |
  |---|---|---|
  | `transient` | Yes | Retrying usually works. |
  | `timeout` | Yes | Retry, or use the fallback model. |
  | `content_filter` | No | Edit the shot; the same recipe will be refused again. |
  | `malformed_prompt` | No | Recompile, or switch model. |
  | `interrupted` | No | Running at every crash; check it before retrying. |
  | `unknown` | No | Nothing was retried. |

- **Finished work is never redone.** A job's key is its recipe, a take's
  id is its recipe, and the handler returns the existing take if there is
  one. A job interrupted between writing its take and being marked done
  finishes on the next run without a model call. Resuming a batch
  re-queues only its failed jobs.
- **Recovery does not cost an attempt.** An interrupted run is the
  studio's fault, not the model's.
- **Every change is on disk before the call returns.** A crash
  mid-append leaves a torn last journal line, which is ignored. A crash
  while folding the journal in replays entries the snapshot already
  holds, which changes nothing, because each entry sets or removes a
  whole record. Snapshots are written to a temp file and renamed.

## 4. Generators, routing and hand-off

**Routing.** Which generator a shot goes to is decided in this order: a
choice made for that render, the look's preference, the project default,
the built-in mock. Stills and video are routed separately. A preference
is stored on the look's pointer record, not in a version, so changing it
creates no new canon and marks nothing out of sync.

**Hand-off.** Rendering on a hand-off generator creates a job in the
`waiting` state. It is never pumped, never times out and is untouched by
restart recovery, because the work is a person's.

```
render ──→ waiting ──deliver(file)──→ succeeded   (an ordinary take, marked imported)
              ├──── "it refused" ───→ failed: content_filter ──Retry──→ waiting
              └──── withdraw ───────→ cancelled
```

The sheet for a waiting job gives the platform to open, the vault
references to attach, and the message to paste (the compiled prompt, word
for word). For a master it also attaches the proxy as the composition to
follow. The studio sends nothing.

Delivery refuses an empty file, the wrong kind of file, a job that is not
waiting, and a file that is already another take. Imported files are
stored on disk by content hash (`pipeline/.data/files/`), outside the
JSON store.

None of the hand-off generators locks a seed, so every promotion is
guided by its proxy (section 2). The studio cannot measure drift on a
file made elsewhere: an imported take has no `composition` key and the UI
says to check the wipe by eye.

**Reference images.** Each Story Bible entry can hold your own images
(upload, drop or paste). Adding or removing one makes a new version, so
dependent shots go out of date, and hand-offs attach them.

**Bake-off.** "Compare generators" sends the same shot and seed to each
hand-off generator of that kind as one batch. The takes sit side by side;
"Use … from now on" makes the winner the look's generator. Nothing is
approved automatically.

**Adding an API later.** Add a model declaration without
`mode: 'handoff'` and implement `generate(recipe)` for it in
`src/adapters.mjs`. Routing, recipes, takes, promotion and the queue do
not change.

## 5. The five pillars, and where they live

| Pillar | Code | What the creator sees |
|---|---|---|
| Proxy → master | `src/recipe.mjs`, `promote*` in `src/studio.mjs` | Promote on a take, "Promote N approved", A/B wipe, drift note, warnings and refusals before spending. |
| Prompt compiler | `src/compiler.mjs` | Clause-by-clause prompt with each clause's source, token budget, locks, a diff against the current take, Critic → Refine. |
| Consistency | `src/consistency.mjs` | References injected from the vault automatically; wardrobe, lighting, aspect and missing-reference flags before render. |
| Job recovery | `src/jobs.mjs` | Jobs panel with the error class and advice, Retry, Retry with fallback model, Resume failed batch, Branch from any take. |
| UI | `ui/` | Storyboard sized by shot duration, dependency graph with stale edges, ripple reasons on each card, "Re-render N out-of-sync" for only the affected shots. |

## 6. Performance

Everything derived from the store (staleness, the board, the graph, the
take indexes) is computed once per store revision, frozen, and reused
until the next write. The server builds the state the page polls for
once per revision and tags it with a hash of its content. The page sends
that tag back and gets `304 Not Modified` while nothing it shows has
changed, so a job's heartbeat does not count. The page redraws only the
sections whose data changed and keeps storyboard cards whose shot did
not, so playing clips are not restarted. It stops polling while the tab
is hidden.

Measured on a 53-shot film with 291 takes:

| | Before | After |
|---|---|---|
| A full session on the file store (render ×4, approve, promote, edit, re-render) | 8.7 s | 0.15 s |
| State request after an edit | 52 ms, 116 KB | 6.5 ms, 108 KB |
| State request while idle | 52 ms, 116 KB | 0.4 ms, 0 bytes (304) |
| Idle traffic per open tab | ~6.5 MB/min | ~0 |

## 7. Verification

`npm run test:pipeline` — eight files, no network, mocked slow and failing
models.

| File | Checks | Covers |
|---|---|---|
| `core.test.mjs` | 61 | Store immutability, compiler, critic, consistency, recipes, promotion on a seed-locked model, queue retries, fallback, batch resume. |
| `recovery.test.mjs` | 20 | Cycle 1 — a restart mid-render: orphaned jobs resume, completed shots are not rendered twice, a crash-looping job stops. |
| `promotion.test.mjs` | 19 | Cycle 2 — models without seed lock, guided and refused promotions, stale takes, double promotion, aspect ratio. |
| `handoff.test.mjs` | 41 | Hand-off jobs wait and survive restarts, the sheet, delivery and its refusals, routing precedence, bake-off, promoting an imported proxy. |
| `store.test.mjs` | 20 | The journal: durability across a crash, a torn line, compaction, old files, frozen reads, the revision counter. |
| `server.test.mjs` | 8 | The running server: reachable from this computer; refuses other websites, rebound host names and the network. |
| `views.test.mjs` | 20 | Cached views are fresh after every write and cannot be edited; graph edges; adding and removing reference images. |
| `canon.test.mjs` | 21 | Cycle 3 — a Story Bible edit under approved work: dependents marked, approvals and takes untouched, re-render leads to `review` and stops repeating. |

Each hardening test was written first and seen to fail, then seen to
fail again with its fix removed.

## 8. Known limits

- No real model has produced a take here yet (see the top of this file).
- Tier sizes for hand-off generators are what is asked for; the platform
  decides what it returns, and the studio does not check dimensions.
- The server listens on 127.0.0.1 and refuses cross-site changes and
  rebound host names ([SECURITY.md](SECURITY.md)). It has no accounts.
- One process, one JSON file: single user, and a large film would want a
  real database and blob storage.
- No audio, edit or grade stage in the UI; delivery is a manifest of
  mastered takes, not a rendered film.
- The UI was exercised in a real browser by script, not by an automated
  browser test kept in the repo. Pasting a copied image depends on the
  browser putting the image on the clipboard as a file, which Chrome
  does; other browsers were not tried.
