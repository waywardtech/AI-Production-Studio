# Edge Prompt Studio

A Chrome extension for The Far Edge studio's AI work: build prompts from
reusable blocks and put them into ChatGPT, Claude or Gemini; capture what
comes back; turn scripts into shot lists and hand them to Sora or Veo; and
keep all of it organised by project — in Google Docs, once connected.

It never calls an AI model itself and never presses send. It works through
the chat tabs you already have open, and every prompt waits in the input
box for you.

## Install (unpacked, Chrome only)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** → choose this `extension/` folder.
3. Click the Edge Prompt Studio toolbar icon. The side panel opens with a short
   "How Edge Prompt Studio works" guide at the top.

## Permissions and privacy

Edge Prompt Studio has no server and no account. Everything it knows lives in
your browser, and the only place any of it can travel to is your own
Google Drive, after you connect it in Settings.

**What leaves the browser.** Two hosts, and only once Google is
connected: `googleapis.com` for Drive, and `oauth2.googleapis.com` to
sign in and to revoke the token on Disconnect. That is the complete list
of network calls in the extension. There is no analytics, no telemetry,
no error reporting, and no third-party code — Manifest V3 forbids loading
remote scripts, and nothing here tries to.

**What it never does.** It never calls an AI model. A prompt is written
into a chat tab you already have open and left in the input box; you
press send. The same goes for a file attached to a prompt, and for
Produce handing a shot to Sora or Veo. Nothing is submitted on your
behalf, so nothing is ever spent without you doing it.

**Where your work is kept.** Records — projects, prompts, replies,
productions, assets, documents — in `chrome.storage.local`, one key each.
Imported file bytes in IndexedDB, because they are too big to belong in
a record. Tab labels and Google access tokens in `storage.session`, which
Chrome clears when the browser closes, so a token is never written to
disk.

**On the chat pages.** The content script runs on six URL patterns and
nowhere else: ChatGPT (two hosts), Claude, Gemini, Sora and Flow. On
those pages it reads the composer to put a prompt in, reads replies when
you capture one, reads a usage figure if the page happens to show one,
and hands over files you chose to attach. It does not watch you type, and
it sends nothing anywhere — the side panel asks it for something and it
answers.

**Google scopes.** `drive.file` covers only files Edge Prompt Studio itself
created — never the rest of your Drive — and `drive.appdata` is a hidden
folder for its index. Neither is a sensitive scope. Importing media you
already have in Drive needs `drive.readonly`, which is a separate grant,
asked for only when you turn on **Allow Drive browsing** in Settings, and
used only to read the files you pick. The OAuth client ID is one you
create under your own Google account; there is no key bundled here.

| Permission | Why it's there |
|---|---|
| `storage`, `unlimitedStorage` | Your records, and the imported files behind your assets |
| `tabs` | Finding your open chat and generator tabs, and telling them apart |
| `scripting` | Reaching a tab that was already open when the extension loaded — a manifest content script only runs on navigation |
| `sidePanel` | The side panel itself |
| `clipboardWrite` | The fallback when a page won't take an insert |
| `identity` | Google sign-in, via `launchWebAuthFlow` |
| `alarms` | The five-minute sync tick |

## How it's organised

**Projects.** Everything belongs to a project — a client, a show, a
campaign. The project bar at the top of every page switches between them,
and every page follows the same choice: pick "Apex" in the side panel and
the studio shows Apex too. In Google Drive a project is a folder.

**Three places to work.**

| Where | What it's for |
|---|---|
| **Side panel** (toolbar icon) | Sits beside your chats. **Prompts**: build, insert, optimize, save. **Replies**: capture and reuse what came back. **Usage**: how much quota each service has left. |
| **Studio ↗** (full window) | Productions: scenes, an asset pool, shot prompts for Sora and Veo, Produce, review, dailies. **Composer** in its header opens the side panel beside it. |
| **Settings ⚙** | Connect Google Docs; download or restore a backup. |

**Chat tabs.** Open ChatGPT, Claude, Gemini, Sora or Flow tabs are listed
at the top of the side panel, badged by platform. Tick the ones to act on;
give one a label ("Client X") and it's called that everywhere, in the
studio's pickers too. Labels last until the browser closes.

**Where your work is.** In this browser from the start; in Google Docs as
well once connected. The line under the project bar always says which —
*Local only*, *In Google Docs · 2 min ago*, *Syncing…*, or *Reconnect
Google* — and clicking it opens Settings.

## The everyday loop

1. **Open a chat** and press **Refresh** under Chat tabs; tick it.
2. **Build a prompt** on **Prompts**: click a block (Scenario, Expertise,
   Ask, Format…), write, repeat. Press **Insert** — it lands in the chat's
   input box; press Enter there.
3. **Capture the answer** on **Replies** → **Latest response**, or
   highlight part of it in the page → **Selection**. Trim it, then:
   **Save**, **To builder**, **New prompt**, or **To studio**.
4. **For video**, a script or scene list sent **To studio** waits in the
   production's in-box → **Break into shots** → **Fill blanks** → **Produce**.
5. **Review** in the out-box: paste each clip's link, keep / reject /
   regenerate, then **File dailies report**.

## Prompts (the composer)

**Blocks.** Click or drag a block into the builder. Each block has a type
dropdown, so an Ask that should have been a Scenario is one click to
change. **Manage** renames, removes or adds block types — a studio that
thinks in "Guard Rails" or "Reference" blocks can have those instead.
Renaming keeps the underlying id, so saved prompts follow the new name.

**Variables.** A token like `<client>` or `w<current-week>` is a variable.
On **Insert**, a form asks for each value once and fills every
occurrence; the saved prompt keeps the placeholder for next time, and the
last value you used is prefilled.

- A name must look like an identifier, so `</closing>` tags,
  `<you@example.com>`, `<https://…>` and `Map<string,int>` are left
  alone.
- **Blank means leave it as-is** — `<li>` or `Array<string>` look like
  variables, so they appear in the form; leave them blank and they pass
  through untouched.
- `\<li\>` escapes the brackets and is never offered as a variable.

**Optimize.** Rewrites the prompt for ChatGPT, Claude or Gemini using a
chat you already have open (never a generator page, which can't answer).
Edge Prompt Studio writes the request into that chat, you press Enter, it waits
for the full answer, then shows the rewrite to edit, **Copy**, or
**Replace builder**. The request tells the model to keep `<placeholders>`
intact and to use headings rather than XML-style tags, which would come
back looking like placeholders.

**Saved prompts.** **Save** stores the builder in the current project,
with tags. With **All** selected they're grouped by tag — a prompt tagged
`apex` and `work` shows under both; a tag chip narrows to one. ✎ edits
name, tags and Status (Draft / In Review / Approved / Archived). Once
synced, **Doc ↗** opens the prompt in Google Docs.

**Cost estimate.** Under the preview: a rough token count (about four
characters per token — a size signal, not a bill) and a meter for each
service you're about to send to, red at its warning threshold.

## Replies

**Latest response** captures the newest answer from each ticked chat;
**Selection** captures what you've highlighted in the page. Captures are
staged in editable boxes — trimming one down *is* how you save part of an
answer.

Saved replies carry a link to the conversation they came from, tags and a
Status, and a filter across title, text, tags and source. On each:

- **To builder** — append to the current prompt.
- **New prompt** — start a fresh prompt from it.
- **To studio** — into the in-box of the production the studio has open.
- **Copy MD** — Markdown with its source link.
- **Doc ↗** — once synced, open it in Google Docs.

To builder, New prompt and To studio use whatever you've highlighted in
the reply's text box, or the whole reply if nothing is.

## The studio (productions)

```
 Scenes  │ 1 · Assets         │ 2 · Running order │ 3 · Shot builder
 ────────┼────────────────────┼───────────────────┼─────────────────────────
 Alpha   │ search, categories │ seed              │ still
 Bravo   │ click to attach    │ Location          │ time of day · look
 Charlie │ ☆ = opening frame  │ Setting           │ lighting · exposure
 Seq. A  │ upload / Drive /   │ Scene / Action    │ refine
         │ URL / describe     │ + add block       │ preview → Save to prompts
```

A project holds any number of productions (header: Production, **+ New**,
✎). Each production has scenes (drag to reorder, double-click to rename,
**Duplicate**, bundle into **Sequences**), an in-box and an out-box. The
**asset pool belongs to the project**, so a character or location is
reused across every production in it.

**Build a scene.** Write a one-line seed. **Fill blanks** asks an open chat
for the empty blocks and aspects only — anything already written survives
every pass. **Refine** takes a plain-language change and is the one path
allowed to rewrite written fields. Click into a block and its part of the
assembled prompt lights up in the preview. **Save to prompts** keeps a
finished shot in the project's Saved prompts, tagged `shot`.

**Generator and job profile.** Sora (the Sora page, or a ChatGPT chat) or
Veo (Flow, or a Gemini chat), and a profile — general, comic page → shots,
social vertical, establishing, dialogue two-shot, action beat, insert.
A profile fills its settings (duration, aspect ratio, what to avoid) into
every scene, replacing only values a profile set; anything you typed stays.

**Scripts and material.** Drop anything anywhere on the page: scripts and
notes land in the in-box as text, and images, clips, audio, PDFs and
documents join the asset pool. **Scenes from script…** turns a script or a
comic page into scenes; **Import material…** reads characters, locations,
wardrobe and so on from JSON directly (a list, `{assets:[…]}` or
`{characters:[…]}`) or from notes via a chat.

**Files.** An imported file's bytes are kept in this browser so they can be
sent to a chat later, and mirrored to `Edge Prompt Studio/<Project>/Assets` in
Drive. The tile badge says what a file is and whether it's actually here:
an outlined badge means reference only — either over the 50 MB limit, or
imported on another machine, in which case ✎ offers **Fetch file**.

**From Drive** browses the Drive you already have — walk folders, search by
name, tick what you want. Google Docs come across as text into the in-box;
everything else joins the asset pool with a link back to Drive. This reads
files Edge Prompt Studio didn't create, so it needs its own permission: turn on
**Allow Drive browsing** in Settings first.

**Produce.** Choose the scope (this scene, a sequence, every scene), the
generator tab, and optionally a *separate* chat to reword each shot for
the generator first — never the generator tab itself, which would spend
its quota. If the shots have reference files behind them, **attach each
shot's reference files** sends them into the tab too — the still first,
then the rest. Each shot is written into the generator's input box and the
run **waits** for you to send it before the next one replaces it. Stopping
records only what was actually sent.

**Review.** The out-box lists every render with its exact prompt: paste
the clip's link, keep / reject, or **Regenerate** with a note that's
carried into the next attempt. **File dailies report** writes the lot up —
filed in the out-box, downloadable, and a Google Doc when connected.

## Sending files with a prompt

The studio attaches a shot's own references automatically. From the side
panel, **Attach files…** picks from the project's files by hand; the line
under the builder says what will go, and **Insert** sends the prompt and
the files into each ticked tab. The choice is per prompt — a successful
insert clears it.

Files go to the page's own file input where there is one, otherwise as a
paste or a drop on the composer. As with the text, **nothing is sent**:
the files wait in the composer with the prompt. A file that isn't on this
machine, or is over the size limit, is listed but can't be ticked, so the
reason is visible before you try.

Whether a given site will take a file is a question about its markup, and
**Check page** (next to Refresh, under Chat tabs) answers it: open the
site, press it, and read what Insert, Attach and Capture would actually
find there — which selector matched, whether there's a file input, how
many replies it can see. Copy the report and keep it; that record, with
its URL and date, is what "these selectors are verified" means.

If a page has nowhere to put a file, the toast says so and the prompt is
still in the box to attach by hand.

## Usage

One row per service with a meter that drains as quota is spent, turning
red at a threshold you set (default 10% left). None of the chat services
publishes a usage API or reliably shows a quota, so **manual entry (✎) is
the reliable path**; **Read from tabs** is a best-effort scan for phrasings
like "12 messages remaining" and says plainly when it finds nothing.
**Add service** covers anything else with a budget.

## Check page

Under **Chat tabs**, next to Refresh. Runs on the ticked tabs — or on
every open one if nothing is ticked — and reports, per page:

```
Insert    ✓ #prompt-textarea (contenteditable)
Attach    ✓ file input — input[type="file"][multiple], accept="image/*", multiple
Capture   ✓ [data-message-author-role="assistant"] — 6 found
Usage     — no figure shown right now
```

It uses the adapter's own selector lists and the same lookup Insert and
Attach use, so it can't drift from what they really do: if it says a file
input was found, that's the element an attach would go to. It also lists
every selector tried and what each matched, which is what you need when a
site redesigns and something stops working.

The heading counts how many pages are fully supported. A page where
attaching would fall back to pasting is honest about it rather than
counted as working.

## Google Docs and Settings

Connected, Edge Prompt Studio keeps a Google Doc for everything that's a
document, organised by project:

```
Edge Prompt Studio/
  <Project>/
    Prompts/          a Doc per saved prompt — edit the text under each [Heading]
    Replies/          a Doc per saved reply
    Assets/           the image, clip or document behind each asset
    Productions/
      <Production>/   its shot list (generated from the studio)
        In-box/       a Doc per script or note
        Out-box/      a Doc per dailies report
```

- **Edits in Google Docs come back** on the next sync — text under a
  prompt's `[Heading]`, a new heading as a new block, a fixed typo in a
  reply or script, a renamed Doc. If it was also changed in Edge Prompt Studio
  since, the later edit wins. A prompt Doc with every heading deleted is
  ignored rather than wiping the prompt. The shot list is one-way and says so.
- **The folder used to be called "Edge Studio".** If you connected Drive
  before the rename, the next sync renames that folder in place. Everything
  inside stays where it is, and no second folder is made. A folder you
  renamed yourself keeps your name.
- **Deleting moves Docs to Drive's trash**, where they can be restored —
  delete dialogs say so when Google is connected.
- **Tags and status** go into each Doc's Drive description, so Drive search
  finds them.
- **A second computer catches up** from a small hidden index in Drive's
  app-data folder, without duplicating a folder or a Doc.
- Sync runs in the background a few seconds after an edit, every five
  minutes, and on **Sync now**.

**Setting it up** — once, about five minutes; Settings walks through it
and shows the exact values to copy:

1. Create a Google Cloud project and enable the **Google Drive API**.
2. OAuth consent screen: **Internal** for a Google Workspace account;
   otherwise **External**, left in **Testing**, with your address added as
   a test user (Google may then ask you to reconnect about weekly).
3. Create an **OAuth client ID** → **Web application**, with the redirect
   URI Settings shows (`https://<extension-id>.chromiumapp.org/`).
4. Paste the client ID into Settings → **Connect**.

Edge Prompt Studio asks for `drive.file` (only files it creates — never the rest
of your Drive) and `drive.appdata` (its hidden index). Neither is a
sensitive scope, so there's no Google review.

**Importing from your own Drive is a separate permission.** `drive.file`
can't see a file Edge Prompt Studio didn't create, so browsing your Drive needs
`drive.readonly`, asked for only when you turn on **Allow Drive browsing**
in Settings and used only to read the files you pick. Google classes it as
restricted: fine while your OAuth app stays in **Testing** with you as the
test user, but publishing it would need Google's review. Turning it off
stops Edge Prompt Studio asking for it; Google keeps the grant until you
Disconnect, which revokes everything. Access tokens live in
session storage only. The extension ID comes from the folder Edge Prompt Studio
is loaded from, so loading it from somewhere else changes the redirect URI;
Settings always shows the current one.

**Backup.** Settings downloads everything in this browser as one file and
restores it by merging — missing or newer records come in, nothing is
deleted or replaced with an older copy.

**What's verified.** The sync engine is tested against a simulated Drive
that follows the documented API (`tests/sync.test.mjs`). It hasn't run
against Google's live servers, which needs your client ID — the first real
sync is the confirmation.

---

## Reference

### Ticket status

| Area | Status |
|---|---|
| Core: projects, record store, migration (CORE-4) | ✅ |
| Core: Google sign-in (CORE-1), Drive folders (CORE-3), Docs sync (CORE-4) | ✅ — live Google untested, see above |
| Core: folder picker (CORE-2) | Superseded — Edge Prompt Studio owns an `Edge Prompt Studio/<Project>` tree instead |
| Core: Status + tags (CORE-5) | ✅ Status on projects, productions, scenes, prompts, replies; custom tags on prompts, replies, assets |
| Core: chat transcript export (CORE-6) | ❌ |
| Core: backup / restore (CORE-7) | ✅ |
| Core: usage tab + thresholds (CORE-8/9) | ✅ — scraping best-effort |
| Core: shared chat round trip (CORE-10) | ✅ |
| Module 1: composer, injection, variables, optimize (M1-1…M1-11, M1.5-1…7) | ✅ |
| Module 1: usage scrape (M1-10, M1.5-8) | ⚠️ best-effort |
| Module 2: capture, save, reuse (M2-1…3) | ✅ |
| Module 2: Gemini native save (M2-4), reformat pipeline (M2-6) | ❌ |
| Module 2: export to Drive (M2-5) | ✅ via Google Docs sync |
| Module 2: other export formats (M2-7) | ⚠️ Copy MD only |
| Module 3: visual reference pipeline | ❌ not ticketed |
| Module 4: production pipeline (M4-1…M4-17) | ✅ |
| Module 4: cost estimate, continuity, more generators, contact sheet (M4-18…21) | ❌ P1 |
| Files: import anything, byte store (M5-1) | ✅ |
| Files: asset files in Drive (M5-2) | ✅ — live Google untested |
| Files: import from Drive (M5-3) | ✅ — live Google untested |
| Files: attach to a chat (M5-4) | ✅ machinery proven in Chrome; site selectors unverified |
| Files: verify selectors on the live sites (M5-5) | ⚠️ **Check page** built; the five sites still to be checked |
| Files: chosen Drive folder, attachment reuse (M5-6/7) | ❌ P1 |
| Files: browser tests (M5-8) | ✅ `npm run test:browser` |

Full notes per ticket: `docs/tickets-phase-0-2.md`, `docs/tickets-phase-4.md`
and `docs/tickets-phase-5.md`.

### Code layout

```
background.js         tab detection, the content-script relay, and Google sync
content-scripts/
  chat-adapter.js     the only code that touches chat and generator pages
shared/               used by every page (and some by the background worker)
  store.js            every record and setting, one key each; change events
  model.js            projects, prompts, replies, documents; statuses, tags
  projects.js         the active project; create, rename, delete
  project-bar.js      the project switcher every page shows
  migrate.js          brings data from earlier builds into projects
  tabs.js             open chat tabs and what they're called
  google-auth.js      signing in to Google; tokens kept per session
  drive.js            the few Drive v3 calls Edge Prompt Studio makes
  docs-format.js      how records read as Docs, and how edits come back
  sync.js             pull, read back, push — the Google Docs sync engine
  sync-status.js      the "where is my work" line; delete-dialog wording
  modal.js            the one dialog every page uses
  ui.js               toasts, tab switching, clipboard, selection
  roundtrip.js        one trip through an open chat: send, wait, read
  reply-watcher.js    the wait itself: one ask at a time, stops if idle — pure
  relay.js            page → content script; always answers, within a bound
  watchdog.js         deadlines and the single-flight lock — pure
  blobs.js            imported file bytes, in IndexedDB; the size limit
  attach.js           sending files to a tab: chunking and encoding
  probe-format.js     the page check, as readable lines — pure
  variables.js        <placeholder> logic — pure
sidepanel/            Prompts, Replies, Usage (lib/: one module per concern)
studio/               productions (lib/: model and prompt are pure)
settings/             Google Docs connection, backup and restore
```

`shared/store.js` is the only durable-storage module, so no page knows or
cares whether a record came from this browser or from Drive. Sync runs
only in the background worker, so two open pages can never push the same
change twice. Neither page imports the other's code.

Records stay small: an imported file's bytes live in `shared/blobs.js`
(IndexedDB), and the record keeps a reference. That's why listing a
project's assets doesn't touch a single byte of video.

Nothing waits forever: every Drive request, every message to a tab and
every wait for a reply has a bound, and a stall comes back as an ordinary
failure. The rules, and the tests that pin them, are in
`HARNESS_CHANGELOG.md` at the repo root.

Tests are at the repo root: `npm test` for the Node suite, and
`npm run test:browser` for the ones that need a real Chrome with the
extension loaded (`tests/browser/README.md`).

### Chat and generator pages

`content-scripts/chat-adapter.js` holds one `PLATFORMS` table — the single
place a site redesign lands. Selectors run most-specific first and fall
back to generic structure:

| Platform | Prompt box | Replies |
|---|---|---|
| ChatGPT | `#prompt-textarea` → contenteditable → textarea | `[data-message-author-role="assistant"]` → turns minus the user's |
| Claude | `.ProseMirror` → contenteditable → textarea | `[data-testid="assistant-message"]` → `.font-claude-message` → `[data-is-streaming]` |
| Gemini | `rich-textarea .ql-editor` → `.ql-editor` → contenteditable → textarea | `model-response` → `.model-response-text` |
| Sora, Flow | textarea → contenteditable | — (generator pages; no replies) |

These sites change their markup without notice, so the selectors are
best-effort — the Sora and Flow ones especially, which are generic. When a
prompt box can't be found, the prompt goes to the clipboard with a clear
message, and a capture that finds nothing says so. A tab that was open before the extension
loaded gets the adapter injected on demand — no reload needed.

Tab labels live in `chrome.storage.session` because Chrome reuses tab IDs
after a restart; a label saved to disk would eventually reattach to the
wrong tab.
