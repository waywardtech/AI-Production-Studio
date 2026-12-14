# Troubleshooting

Find the symptom, then the likely cause and the fix. If yours isn't here,
[open an issue](https://github.com/waywardtech/AI-Production-Studio/issues/new/choose)
with what you did, what you expected and what happened.

## Production Studio

| Symptom | Likely cause | Fix |
|---|---|---|
| `Port 4173 is already in use` | The studio is already running, or something else has the port | Use the tab that's already open, or start another on a new port: `PORT=4174 npm run studio` |
| A red bar: *The studio server is not answering* | The server stopped (its terminal was closed, or Ctrl+C) | Run `npm run studio` again. Nothing is lost: every change was saved as it happened |
| The page loads from another computer, phone or name and says *This studio only answers to localhost* | The studio is on loopback by design | Open it on the computer it runs on. To share it on a trusted network, read [SECURITY.md](../SECURITY.md) and start it with `HOST=0.0.0.0` |
| *Changes are only accepted from the studio page itself* | A request came from another website or a browser extension's page | Make the change from the studio page. Scripts with no `Origin` header (curl, Node) are accepted |
| **Render proxy** is greyed out | The shot has a blocker, such as a missing reference image | Hover the button for the reason, or read **Before you render** in the inspector |
| Pressing Ctrl/Cmd+V does nothing | The clipboard holds a link or text, not the image | In the chat, right-click the image → **Copy image**, then paste. Or drop the downloaded file on the hand-off card |
| *Several hand-offs are waiting* when pasting | The studio can't tell which one the image is for | Press **Copy only** on the right card first (it gets an outline), or drop the file on that card |
| *That exact file is already take N of …* | The same file was picked twice, often in a bake-off | Pick the file this hand-off produced |
| *… needs an image file; that was video/mp4* | A still's hand-off was given a clip, or the reverse | Import the right file. The kind is fixed by the shot: frame or video |
| The platform won't make the prompt | Its content policy refused it | **It refused** on the card records it. Edit the shot or a locked clause, then **Retry** in the Jobs panel |
| **Promote to master** is greyed out | The take is already a master, already has one, or its model can hold neither the seed nor a guide frame | Hover the button for the reason. Render the shot on another generator |
| A shot says **out of sync** | Something it depends on changed in the Story Bible or the scene. The card names what | **Re-render N out-of-sync shots**, then approve the new take. Or leave it: the approved take is untouched |
| **Re-render** does nothing for a shot | A take made from the current story is already waiting | Approve it (the shot says **new take to review**) |
| Jobs keep failing as *transient* or *timeout* | **Simulate** is set, or a mock model is set to fail | Set **Simulate** (Jobs panel) back to *healthy models* |
| A job failed as *interrupted* | It was running each of the last few times the studio stopped, and may be the cause | Check the shot, then **Retry** |
| The demo film came back | `DATA_FILE` pointed at a new, empty place | Start with the `DATA_FILE` your film is in |
| Starting over | | Stop the studio and move `pipeline/.data/` aside. The next start creates the demo again |

## Edge Prompt Studio

| Symptom | Likely cause | Fix |
|---|---|---|
| *No open chat tabs found* | No ChatGPT, Claude, Gemini, Sora or Flow tab is open, or it opened before the list was refreshed | Open one, then press **Refresh** under Chat tabs |
| **Insert** put the prompt on the clipboard instead | The site's input box wasn't found, usually after a redesign | Paste it yourself (Ctrl/Cmd+V). Run **Check page** and report what it shows |
| **Attach** pasted text, or attached nothing | The site's attach control wasn't found | **Check page** shows which control it would use. Report its output in an issue |
| Capture finds no reply | The reply is still streaming, or the site's markup changed | Wait for the reply to finish. If it still fails, run **Check page** |
| The sync line says *Reconnect Google* | Google ended the session. Apps left in *Testing* are asked about weekly | Settings → **Connect** |
| `redirect_uri_mismatch` when connecting | The extension was loaded from a different folder, which changes its ID | Copy the redirect URI shown in Settings into your OAuth client again |
| *Access blocked* when connecting | Your Google account isn't a test user of your OAuth app | Add it under the OAuth consent screen's test users |
| **From Drive** can't see your files | Browsing your own Drive is a separate permission | Turn on **Allow Drive browsing** in Settings |
| Usage meters never move | Most services publish no usage figure | Enter usage by hand with ✎ on the Usage tab |
| Work missing after moving to another computer | Work lives in the browser, and in Drive only if connected | Settings → download a backup on the old one, restore on the new. Or connect Google Docs on both |

## Still stuck

Run the tests (`npm test`) to confirm the code itself is sound on your
machine, and include the output in your issue. For Edge Prompt Studio, the text
from **Check page** is the most useful thing you can send.
