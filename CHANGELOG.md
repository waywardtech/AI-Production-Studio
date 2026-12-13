# Changelog

Releases are named (v1a is the first public one) and published on the
[releases page](https://github.com/waywardtech/AI-Production-Studio/releases).
Each also has the numeric version Chrome requires, in
`extension/manifest.json`. Edge Prompt Studio (named Edge Studio until v1a) and the Production Studio are
released together. Dates are when the work reached `main`.

## Unreleased

- **Edge Studio is now Edge Prompt Studio**, under The Far Edge's naming
  standard: *Edge* is the suite, *Prompt* is where prompts are made and
  kept, and a *Studio* is a creative workspace. The new name shows in
  Chrome, the side panel, the studio and the settings.
- **The Google Drive folder follows the rename.** On its next sync, a
  folder still called "Edge Studio" is renamed "Edge Prompt Studio" in
  place, so every project, Doc and asset stays where it is and no second
  folder is made. A folder you renamed yourself keeps your name.
  Internal names (stored data, messages, Drive's app properties) keep
  "edge-studio", so nothing already saved has to move.

## v1a, alpha (7 December 2026), version 0.12.0

The first public release. *Alpha* means the tools are complete and tested,
but have not yet been run against everything live: see
[what has and hasn't been proven](README.md#what-has-and-hasnt-been-proven).

### Production Studio (new)

A local web app for running a production, in `pipeline/`. Start it with
`npm run studio`. See the [guide](pipeline/README.md).

- **Story Bible with versions.** Characters, locations, props, the look and
  the format. An edit makes a new version; takes remember which version
  they were made from, so "out of date" is computed, never a flag to forget.
- **Prompt compiler.** Each shot's prompt is built clause by clause from
  canon, with sources, locks, a token budget per model, a critic, and a
  diff against the current take.
- **Consistency checks.** Reference images are attached automatically.
  Wardrobe, lighting, aspect and missing-reference problems are flagged
  before a render.
- **Proxy → master.** Promotion re-runs the exact recipe at master
  resolution and nothing else, and refuses when the model cannot hold the
  composition. Proxy and master can be compared with a wipe.
- **Hand-offs.** Takes made through your own ChatGPT, Gemini, Sora or
  Flow subscription, by hand: the studio writes the prompt and lists the
  attachments, you send it, and paste or drop the result back. No API, no
  per-render charge.
- **Routing and bake-offs.** A generator per look for stills and video,
  and *Compare generators* to judge the same shot from each.
- **Reference images** can be added to Story Bible entries by upload,
  drop or paste.
- **Job recovery.** Classified failures, retry with backoff, retry with a
  fallback model, resume a failed batch, and restart recovery that never
  pays for a finished render twice.
- **Storyboard and dependency graph** views, keyboard navigation, and a
  page that only redraws what changed.
- **Storage** as a snapshot plus a journal: every change is on disk before
  the action returns, at a cost that does not grow with the film.
- **Local only.** The server listens on 127.0.0.1 and refuses requests
  from other websites.

### Edge Studio

- **No more waiting forever.** A hung Google Drive request no longer stalls
  sync, a frozen chat tab is given up on at a deadline, and the reply
  watcher stops after a limit. The rules are in
  [HARNESS_CHANGELOG.md](HARNESS_CHANGELOG.md).
- Records saved in the same millisecond keep their order
  (`updatedAt` always moves forward).

### Project

- CI runs every Node test on Node 20 and 22.
- New documentation: this changelog, [SECURITY.md](SECURITY.md),
  [CONTRIBUTING.md](CONTRIBUTING.md), [troubleshooting](docs/TROUBLESHOOTING.md),
  the [Production Studio guide](pipeline/README.md) and
  [PIPELINE_ARCHITECTURE.md](PIPELINE_ARCHITECTURE.md).

## 0.11.0 (14 September 2026): files

- Import any file from disk or from your Google Drive, and keep its bytes.
- Each project's asset files are mirrored to its own Drive folder.
- Attach files to a chat along with the prompt.
- **Check page** reports what Insert, Attach and Capture would find on the
  page in front of you, so the site selectors can be checked live.
- A plain-language account of what the extension does with your data
  (23 September).

## 0.10.0 (12 September 2026): one product

- The side panel, the studio and Settings work as one product: one project
  choice followed everywhere, one sync status, one guide.

## 0.9.0 (12 September 2026): Google Docs

- Everything that is a document is kept as a Google Doc, organised by
  project, with two-way sync.

## 0.8.0 (12 September 2026): projects

- Everything belongs to a project, on one shared record store, with
  migration from earlier builds.

## 0.7.1 (12 September 2026): video production

- Module 4, the video and media production pipeline: scenes, an asset pool,
  the shot builder, Produce for Sora and Veo, review and dailies.
- The extension moved to `extension/`, with shared code in its own folder.

## Before 0.7 (27–28 August 2026): the composer

- The prompt composer with parameter blocks, inserted into the chat's input
  box.
- Reply capture; the panel split into Prompts and Replies; optimize, block
  editing and tags.
- Claude and Gemini support alongside ChatGPT.
- The Usage tab and the composer's cost estimate.
