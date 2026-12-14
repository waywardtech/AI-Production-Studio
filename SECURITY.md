# Security

## Reporting a vulnerability

Please report it privately, not in a public issue:

- **GitHub:** the repository's **Security** tab → **Report a vulnerability**.
- If that isn't available, open an issue that says only that you have a
  security report and how to reach you. Leave out the details.

You'll get a reply within a week. A fix is credited to you in the
[changelog](CHANGELOG.md) unless you'd rather not be named.

Only the current `main` is supported. There are no long-term branches.

## What each tool defends, and how

Both tools are for one person on their own computer. Neither has accounts,
a server of its own on the internet, analytics, or third-party code. Neither
calls an AI model.

### Production Studio (`pipeline/`)

| Risk | Defence |
|---|---|
| Someone on the same network opens the studio | It listens on `127.0.0.1` only. Nothing answers on the network address. |
| A web page you visit sends requests to `localhost:4173` (cross-site request forgery) | A change (`POST`) whose `Origin` is not the studio's own page gets `403`. |
| A page uses a domain it controls that resolves to `127.0.0.1` (DNS rebinding) | On loopback, only `localhost`, `127.0.0.1` and `[::1]` are answered, reads included. |
| A request reaches outside the app's folder | Static files are served from `pipeline/ui/` only, after the path is normalised. Stored files are looked up by content hash, with every other character stripped. |
| A huge upload | Uploads over 1 GB are refused. |
| A crash corrupts the film | Every change is written to a journal before the action returns; a torn last line is ignored on load; snapshots are written to a temporary file and renamed. |

These are tested against the running server in
[`pipeline/tests/server.test.mjs`](pipeline/tests/server.test.mjs).

**`HOST=0.0.0.0` removes the first defence on purpose.** The studio then
answers anyone who can reach your computer, with no sign-in, and they can
read and change the film. Use it only on a network you trust, and prefer an
SSH tunnel or a VPN.

Imported files are stored and served as they are, with the type the
browser gave them on upload. The studio only displays files that you
imported yourself.

### Edge Prompt Studio (`extension/`)

| Risk | Defence |
|---|---|
| Your work leaving the browser | The only network calls are to Google (`googleapis.com`, `oauth2.googleapis.com`), and only after you connect Drive. |
| Broad Drive access | `drive.file` (files the extension created) and `drive.appdata`. Browsing your own Drive (`drive.readonly`) is a separate grant, asked for only if you turn it on. |
| A stolen token | Access tokens are kept in session storage, which Chrome clears when it closes, and are revoked on Disconnect. There is no bundled OAuth client or key: you create your own. |
| Remote code | Manifest V3 forbids loading remote scripts, and the extension loads none. |
| Watching what you type | The content script runs on six chat and generator URL patterns only, and reads the page only when you ask it to insert, attach, capture or check. |
| Acting without you | It never presses send. Prompts and files wait in the input box. |

Every permission is listed with its reason in the
[Edge Prompt Studio guide](extension/README.md#permissions-and-privacy).

## Out of scope

- Anything the chat platforms do with what you send them. That is between
  you and OpenAI, Anthropic or Google.
- An attacker who already runs code as you on your computer.
