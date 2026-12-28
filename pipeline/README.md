# Production Studio guide

The Production Studio is a local web app for running a film production
made with generative AI. It keeps the story's canon, lays out the shots,
writes each shot's prompt, and keeps every take with the recipe that made
it. It never calls an AI model: you make takes through your own ChatGPT
or Gemini subscription and bring them back, or with the built-in mock
models while you try things out.

How it works inside (the data model, the promotion rules, the job state
machine, storage) is in [PIPELINE_ARCHITECTURE.md](../PIPELINE_ARCHITECTURE.md).
This guide is about using it.

- [Start](#start)
- [The screen](#the-screen)
- [The Story Bible](#the-story-bible)
- [Making a take](#making-a-take)
- [Hand-offs: ChatGPT and Gemini, by hand](#hand-offs-chatgpt-and-gemini-by-hand)
- [Choosing a generator](#choosing-a-generator)
- [Proxy and master](#proxy-and-master)
- [When the story changes](#when-the-story-changes)
- [Jobs, failures and restarts](#jobs-failures-and-restarts)
- [Keyboard and shortcuts](#keyboard-and-shortcuts)
- [Settings](#settings)
- [Your data](#your-data)
- [The HTTP API](#the-http-api)
- [Limits](#limits)

## Start

Needs [Node.js](https://nodejs.org) 20 or later, and nothing else.

```
npm run studio
```

Open <http://localhost:4173>. The first start creates a demo film, *two
scenes and five shots with Wes, Ana and a truck*, so there is something to
work on. Your work is saved as you go; stop the server with Ctrl+C.

## The screen

![The storyboard, the Story Bible on the left and the inspector on the right](../docs/images/studio-storyboard.png)

| Area | What it is |
|---|---|
| **Story Bible** (left) | The canon: characters, locations, props, the look and the delivery format. Hover an entry to see which shots it feeds. |
| **Storyboard** | Scenes as strips. Each card is as wide as its shot is long, so a row reads as time. The badge says where the shot stands. |
| **Dependency graph** | The same film as a graph: Story Bible → scenes → shots. An edge turns dashed orange when the change that put a shot out of date came along it. |
| **Hand-offs** | Shots waiting for you to make them in ChatGPT or Gemini. |
| **Inspector** (right) | The selected shot: notes, camera, the compiled prompt clause by clause, warnings, references, and its takes. |
| **Jobs** (bottom) | Renders in flight, waiting on you, failed or finished, and the failure simulator. |

A shot's badge is one of:

| Badge | Means |
|---|---|
| empty | No take yet |
| draft | Has takes; none approved |
| approved | An approved take, current with the story, no master yet |
| mastered | Approved and promoted to master |
| out of sync | The take it stands on was made from a version of the story that has since changed |
| new take to review | Out of sync, but a take made from the current story is waiting for your approval |

## The Story Bible

Click an entry to open it. Edit its fields and press **Save as new
version**. Nothing is overwritten: the old version stays, and the takes
made from it keep pointing at it, which is how they know they are out of
date.

**Reference images.** An open entry shows its images. Add your own with
**+ Add image…**, by dropping an image on the entry, or by pasting one
while the entry is open. Remove one with its **×**. Each change is a new
version, because the images are part of the canon: every shot that uses the
entry goes out of date, and the next hand-off for those shots attaches the
new images.

Character, location and prop images are attached to every shot that
features them. The look's images are attached as a style reference.

## Making a take

Select a shot. The inspector shows the prompt the studio compiled for it,
one clause per line (subject, action, location, lighting, camera, props,
look, format), each with where it came from.

- **lock** keeps a clause's text exactly as you write it, whatever changes
  upstream. Locked clauses are never dropped to fit a model's length limit.
- **Critic → refine** applies the fixes that need no decision: moving "no
  rain" into the negative prompt, removing filler such as "stunning 8k".
- **Before you render** lists what the critic and the continuity checks
  found. A blocker (for example, a reference image that is missing)
  disables rendering until it is fixed.
- **Render proxy** (or **Hand off proxy**) makes a draft take.

Each take is shown with its generator and seed. **Approve** marks the one
the shot stands on. **Branch (new seed)** makes another take from the same
locked prompt; the original is kept.

## Hand-offs: ChatGPT and Gemini, by hand

Set **Stills** or **Video** in the header to ChatGPT, Gemini, Sora or Flow,
or set it on the look (see below). Rendering a shot then writes a
hand-off instead of calling anything.

![A hand-off card](../docs/images/studio-handoff.png)

1. **Copy message & open Gemini ↗** copies the prompt and opens the site
   in a new tab.
2. Attach the listed reference images: drag them from the card into the
   chat, or click each one to download it.
3. Paste the message and send it yourself.
4. Bring the result back in any of these ways:
   - copy the image in the chat, come back, and press **Ctrl/Cmd+V**;
   - drop the file anywhere on the card;
   - **Import the result…** and pick the file.

Ctrl/Cmd+V goes to the card whose message you copied last (it is
outlined, and says so), or to the only one waiting. The result becomes a
take like any other. When the last hand-off is imported, the studio goes
back to the storyboard on that shot.

**It refused** records that the platform would not make the prompt, with
the same advice as any refused render: edit the shot, then **Retry**, which
puts it back in your hand-offs. **Withdraw** removes a hand-off.

Hand-offs never time out, and they survive a restart. The tab title counts
how many are waiting.

## Choosing a generator

The generator for a shot is decided in this order:

1. one chosen for that render;
2. the look's choice: open the **Look** entry in the Story Bible and set
   *stills made with* and *video made with*;
3. the project default: **Stills** and **Video** in the header;
4. the built-in mock.

Choosing a generator is a production decision, not canon, so it creates
no new version and puts nothing out of date.

**Compare generators** in the inspector sends the same shot, with the
same seed, to every hand-off generator for its kind, as one batch. Import
each result. On the take you prefer, **Use … from now on** makes that
generator the look's choice. Nothing is approved for you, and the other
take is kept.

## Proxy and master

A proxy is a fast draft. When a take is approved, **Promote to master**
re-runs its exact recipe at master resolution. The seed, prompt,
references, model and controls cannot change; the code refuses a
promotion that would change anything except the resolution.

Before anything is queued, the studio checks the promotion:

- On a model that keeps its composition across resolutions, it promotes.
- On a model that doesn't, it sends the proxy along as the frame to
  follow, and warns you. All hand-off generators are in this group.
- On a model that can do neither, it refuses, because the "master" would
  be a different shot.
- A take that is out of date warns you and names what changed. You can
  still promote it on purpose; the master will match the proxy, not the
  current story.

**Promote N approved to master** in the header promotes every approved
proxy at once, and skips (with the reason) any that are out of date.

A take with a master shows both in a wipe: drag the slider to compare.
For mock models the studio also checks the composition is unchanged. For
imported masters it cannot, and says so.

## When the story changes

Edit a character, a location or a scene, and the shots that depend on it
go **out of sync**, each card naming what changed. Nothing is re-rendered
and no approved take is touched.

- **Re-render N out-of-sync shots** (header) makes new proxy takes for
  exactly those shots, on the same seeds, so the framing carries over.
- Once a fresh take exists, the shot says **new take to review**. Approve
  the new take to settle it. Asking to re-render again does nothing,
  because a take is already waiting for you.
- The old take stays in the history.

## Jobs, failures and restarts

The Jobs panel lists what needs you first: failed, waiting on you,
running, queued. Finished work is folded away after a few.

A failure is classified before anything happens:

| Class | Retried by itself | What to do |
|---|---|---|
| transient, timeout | Yes, with backoff | Usually nothing. If it keeps failing, **Retry with fallback model** |
| content filter | No | Edit the shot or its locked clauses |
| malformed prompt | No | Recompile, or switch model |
| interrupted | No | It was running each time the studio stopped; check the shot first |

**Resume failed batch** retries only the failed jobs in a batch; the
finished ones are not redone. If the studio stops mid-render, the job is
picked up on the next start, and a take that was already written is not
rendered again.

**Simulate** (Jobs panel) makes the built-in mock models fail, so you can
see retries and fallbacks without a real outage. It has no effect on
hand-offs.

## Keyboard and shortcuts

| Key | Does |
|---|---|
| ← → or j k | Previous / next shot, in story order |
| Esc | Deselect the shot |
| Ctrl/Cmd+V | Paste an image: into the open Story Bible entry, or as the result of a hand-off |

The view and the selected shot are kept in the address, so a reload or a
bookmark comes back to the same place.

## Settings

Environment variables, all optional:

| Variable | Default | What it sets |
|---|---|---|
| `PORT` | `4173` | The port |
| `HOST` | `127.0.0.1` | The address to listen on. `0.0.0.0` makes the studio reachable from your network, **with no sign-in**; read [SECURITY.md](../SECURITY.md) first |
| `DATA_FILE` | `pipeline/.data/studio.json` | Where the film is kept. Imported files go in a `files/` folder beside it |
| `LATENCY_MS` | `700` | How long a mock render pretends to take |

```
PORT=4174 DATA_FILE=~/films/vo/studio.json npm run studio
```

## Your data

Everything is in `pipeline/.data/` (or beside your `DATA_FILE`):

| File | Holds |
|---|---|
| `studio.json` | The snapshot: every record |
| `studio.json.log` | Changes since the snapshot, one per line. Folded into the snapshot as it grows, and on shutdown |
| `files/` | Imported takes and reference images, named by content hash |

**To back up**, stop the studio and copy the folder. **To start a new
film**, point `DATA_FILE` somewhere new. Nothing leaves your computer.

If a write fails, stop the studio, check disk space and permissions, then
reopen it. Before recovering a partial final entry the studio copies the
original journal to `studio.json.log.torn-<id>`. A damaged complete line stops
startup and reports its line number. Keep the snapshot and journal together.
Make a copy before attempting repairs so later entries remain recoverable.

## The HTTP API

The page uses a small JSON API, which scripts on the same computer can use
too. Changes are accepted only from the studio's own page or from clients
that send no `Origin` header (scripts, `curl`).

| Method and path | Does |
|---|---|
| `GET /api/state` | Everything the page shows. Send `If-None-Match` with the last `ETag` to get `304` when nothing changed |
| `GET /api/shots/:id` | One shot: compiled prompt, issues, references, takes |
| `POST /api/shots/:id` | Edit a shot (`notes`, `camera`, …) |
| `POST /api/shots/:id/render` | Render or hand off a proxy (`modelId`, `seed` optional) |
| `POST /api/shots/:id/bakeoff` | Compare generators (`modelIds`) |
| `POST /api/shots/:id/approve` | Approve a take (`takeId`) |
| `POST /api/takes/:id/promote` | Promote to master |
| `POST /api/takes/:id/branch` | New take on a new seed |
| `POST /api/takes/:id/prefer` | Make this take's generator the look's choice |
| `POST /api/jobs/:id/deliver` | Import a hand-off result (the file is the body; `?name=`) |
| `POST /api/bible/:id` | Save a new version (`fields`) |
| `POST /api/bible/:id/references` | Add a reference image (the file is the body) |
| `POST /api/routing` | Set a generator (`kind`, `modelId`, optional `entityId` of a look) |
| `POST /api/rerender` | Re-render shots (`shotIds`) |
| `POST /api/promote-approved` | Promote every approved proxy |

The rest (`refine`, `lock`, `references/remove`, `retry`, `fallback`,
`refused`, `cancel`, `resume`, `chaos`)
are in [`server.mjs`](server.mjs).

## Limits

- No model API is connected. Adding one means implementing one function
  in [`src/adapters.mjs`](src/adapters.mjs); nothing else changes.
- One person, one computer: there are no accounts.
- There is no edit, sound or grade stage yet. Delivery is a list of
  mastered takes in order, not a rendered film.
- The sizes asked for in a hand-off are requests. The platform decides
  what it returns, and the studio does not check.
- Pasting a copied image relies on the browser putting the image on the
  clipboard as a file, which Chrome does. Other browsers were not tried.
