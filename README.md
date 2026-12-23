<p align="center"><img src="extension/icons/icon-128.png" width="96" alt="Edge Prompt Studio icon"></p>

<h1 align="center">AI Production Studio</h1>

<p align="center"><b>Make films with AI, and keep your hand on the send button.</b><br>
Two tools: a <b>Chrome extension</b> that keeps your prompts beside your chats, and a <b>local web app</b><br>
that remembers every take, every version of your story, and exactly how each shot was made.</p>

<p align="center"><a href="#start">Start</a> ·
<a href="pipeline/README.md">Production Studio guide</a> ·
<a href="extension/README.md">Edge Prompt Studio guide</a> ·
<a href="PIPELINE_ARCHITECTURE.md">Architecture</a> ·
<a href="CHANGELOG.md">Changelog</a></p>

<p align="center"><a href="https://github.com/waywardtech/AI-Production-Studio/actions/workflows/ci.yml"><img src="https://github.com/waywardtech/AI-Production-Studio/actions/workflows/ci.yml/badge.svg" alt="CI status"></a></p>

![The Production Studio mid-shoot: five shots laid out as time, three mastered, two flagged out of sync because a character's costume changed in the Story Bible](docs/images/studio-storyboard.png)
<sub>The Production Studio with its demo film. The coloured shapes are placeholder shots from the built-in mock generator, not AI output.</sub>

## Why this exists

Making a short film with generative AI as a one-person studio is mostly not
generating. It is bookkeeping.

The prompt that got a good result is lost somewhere in a chat history.
ChatGPT, Gemini and Claude each have their own strengths and a house style
you can see in what they make. A character's jacket is canvas in one shot
and leather in the next, because nobody told the fourth prompt about the
first. The 4K render of an approved draft comes back as a different shot,
because the model never promised it would be the same one. And a render
that died at 2 a.m. takes the record of what was running with it.

This repository is The Far Edge studio's answer, built for its own films
(the spec names one of them, *V.O.*) and published so anyone can use it. It
is two tools on one principle: **the software prepares everything and the
person presses send.** Neither tool calls an AI model, spends a credit, or
submits anything on your behalf. They work through the ChatGPT, Gemini and
Claude subscriptions you already have, and keep the record that chat
windows don't.

## The two tools

<table>
<tr>
<td width="64%"><img src="docs/images/studio-graph.png" alt="The dependency graph: Story Bible entries feed scenes, scenes feed shots; the edges from Ana's changed entry are dashed orange"></td>
<td width="36%"><b>Production Studio</b> &nbsp;<code>pipeline/</code><br><br>
A local web app for running a production. It holds the Story Bible (characters, places, props, the look),
lays out shots by scene and duration, compiles each shot's prompt from canon, and keeps every take with
the exact recipe that made it. It shows what each shot depends on, and which ones a change to the story
has left behind.<br><br>
<a href="pipeline/README.md">Guide →</a></td>
</tr>
<tr>
<td width="64%"><img src="docs/images/extension-studio.png" alt="Edge Prompt Studio's studio page: scenes, an asset pool, a running order of filled-in blocks, and a shot prompt written for Sora"></td>
<td width="36%"><b>Edge Prompt Studio</b> &nbsp;<code>extension/</code><br><br>
A Chrome extension that sits beside ChatGPT, Claude, Gemini, Sora and Flow. Build prompts from
reusable blocks and put them in the chat's input box. Capture what comes back. Turn a script into
shots, attach your reference files, and keep everything organised by project, in Google Docs if you
connect it.<br><br>
<a href="extension/README.md">Guide →</a></td>
</tr>
</table>

## The ideas inside

**Nothing presses send.** A prompt lands in the input box, and a file lands in
the attach tray. In the Production Studio a shot becomes a *hand-off*: the
compiled prompt, the reference images to attach, and a button that copies the
message and opens the right site. You send it. You paste the result back with
Ctrl/Cmd+V, and it becomes a take. There is no per-render bill, because there
is no API.

**Canon has versions, and "out of date" is computed, never remembered.**
Editing a character never changes the old entry; it makes version 2. Every
take records which version of everything it was compiled from. Change Ana's
costume and the two shots she is in turn orange, each naming the change, while
the shots she isn't in stay green. The approved takes are not touched or
re-rendered: what happens next is your decision.

**Proxy first, then master.** The studio borrows the oldest economy in post
production: work fast and cheap, then finish only what made the cut. A draft
is a proxy; promoting it re-runs its exact recipe with one thing changed, the
resolution, and the code refuses any other difference. If a model can't hold
a composition across resolutions, the studio sends the proxy along as the
frame to follow. If it can't do that either, the studio refuses to promote
rather than spend money on a different shot.

![The proxy and master of one take, compared with a wipe](docs/images/studio-wipe.png)

**The right model for the look.** Each platform has a visible style. A look
that wants old medium-format film might go to one, and a felt-puppet look to
another. Each look in the Story Bible can name its own generator for stills
and for video. *Compare generators* sends the same shot and seed to both, side
by side, and one click makes the winner that look's choice from then on.

**Built to be interrupted.** Every change is written to disk before the action
finishes. A render interrupted by a crash resumes on restart without being
paid for twice; a job that keeps crashing the server is stopped and flagged;
a failure is classified before anything retries it. In the extension, a frozen
tab or a hung Google request gives up on a deadline instead of hanging forever.
The rules are in [PIPELINE_ARCHITECTURE.md](PIPELINE_ARCHITECTURE.md) and
[HARNESS_CHANGELOG.md](HARNESS_CHANGELOG.md), and the tests that hold them to
it are in the repo.

![A hand-off: the reference images to attach, the compiled prompt, and buttons to copy it, open Gemini and import the result](docs/images/studio-handoff.png)

## Start

Both tools are free, with no account, no build step and no dependencies to
install.

**Production Studio:** needs [Node.js](https://nodejs.org) 20 or later.

```
git clone https://github.com/waywardtech/AI-Production-Studio.git
cd AI-Production-Studio
npm run studio
```

Open <http://localhost:4173>. It starts on a small demo film you can work on
straight away. Pick ChatGPT or Gemini under **Stills** in the header, select a
shot, and press **Hand off proxy**. The [guide](pipeline/README.md) covers
the rest.

**Edge Prompt Studio:** needs Chrome 114 or later.

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and choose the `extension/` folder.
3. Click the toolbar icon. The side panel opens with a four-step guide.

Google Docs sync is optional and uses an OAuth client you create under your
own Google account; the [Edge Prompt Studio guide](extension/README.md#google-docs-and-settings)
walks through it.

## Your work and your data

- **No server, account, analytics or telemetry.** Nothing is sent to the
  authors or to anyone else.
- **Neither tool calls an AI model.** What reaches ChatGPT, Gemini or Claude
  is what you send yourself, in their own pages.
- **The Production Studio** keeps everything in `pipeline/.data/` on your
  computer. It only answers to `localhost`, and refuses requests from other
  websites.
- **Edge Prompt Studio** keeps your work in the browser. The only network calls it
  makes are to Google Drive, and only after you connect it. It asks for
  access only to the files it creates.

The extension's permissions, each with its reason, are listed in the
[Edge Prompt Studio guide](extension/README.md#permissions-and-privacy). How to
report a vulnerability, and what each tool defends against, is in
[SECURITY.md](SECURITY.md).

## What has and hasn't been proven

These need live services to confirm, so they are said plainly here rather
than left for you to discover:

- **The chat sites' markup.** Edge Prompt Studio finds each site's input box and
  attach button with selectors, which break when a site is redesigned.
  **Check page** in the side panel reports, on the page in front of you, what
  Insert, Attach and Capture would actually find.
- **Google Docs sync** has run against a simulated Drive, not yet against
  Google's servers.
- **Hand-offs** have been run end to end with stand-in images, not yet with
  real output from ChatGPT or Gemini. The studio cannot measure drift between
  a proxy and a master made elsewhere; it shows them in a wipe and leaves the
  judgement to you.

## Repository

| Path | What it holds |
|---|---|
| `pipeline/` | The Production Studio: service (`src/`), server, page (`ui/`), tests. [Guide](pipeline/README.md) |
| `extension/` | Edge Prompt Studio, the Chrome extension. Load this folder unpacked. [Guide](extension/README.md) |
| `tests/` | The extension's tests: Node, plus real-browser tests in `tests/browser/` |
| `docs/` | The product spec, ticket lists, [troubleshooting](docs/TROUBLESHOOTING.md), and the [documentation index](docs/README.md) |
| `PIPELINE_ARCHITECTURE.md` | The studio's asset model, proxy-to-master rules, job recovery and storage |
| `HARNESS_CHANGELOG.md` | The extension's timeout and watchdog rules |

`npm test` runs every Node test for both tools (over 500 checks, no network,
no accounts). CI runs it on Node 20 and 22. [CONTRIBUTING.md](CONTRIBUTING.md)
covers the rest.

## Status

| Part | State |
|---|---|
| **Production Studio**: Story Bible, versioned takes, prompt compiler, consistency checks, proxy → master, hand-offs, routing and bake-offs, job recovery | Built and tested. No model API is connected yet, by design: hand-offs use your subscriptions, and built-in mocks stand in for testing |
| **Edge Prompt Studio core**: projects, one shared record store, backup and restore, usage meters | Built |
| **Edge Prompt Studio prompts**: composer, variables, optimize, insert into ChatGPT, Claude, Gemini, Sora, Flow | Built |
| **Edge Prompt Studio replies**: capture, save, reuse, send to the studio | Built. Gemini's native save and the reformat pipeline are open |
| **Edge Prompt Studio production**: scenes, assets, shot builder, Produce, review, dailies | Built. Some extras are open |
| **Files**: import from disk or Drive, keep them, attach them to a chat | Built. Attach selectors not yet confirmed on the live sites (see above) |
| **Google Docs sync** | Built. Tested against a simulated Drive only |
| **Visual reference pipeline** (Module 3 of the spec) | Specified, not built |

Releases are listed in the [changelog](CHANGELOG.md).

## Credits

Designed and built by [Daniel Teixeira-Gomes](https://github.com/waywardtech)
at [The Far Edge](https://thefaredge.com), Fort Collins, Colorado, starting from a
notebook of handwritten production notes. The repository has no
third-party code.

AI Production Studio is not affiliated with OpenAI, Anthropic or Google.
ChatGPT, Sora, Claude, Gemini and Flow are their owners' trademarks.
[MIT License](LICENSE).
