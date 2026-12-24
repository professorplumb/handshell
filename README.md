# Handshell

Sign to your coding agent in ASL.

Handshell translates your signing into text with [Sign-Speak](https://www.sign-speak.com), shows it to you, then sends it to your open Claude Code or Codex session, or puts it in a web chat. You get a few seconds to cancel or fix each message.

## Practice mode

Open the web app, enter your invite code, and press the hand button to turn signing on. Practice mode shows translations and lets you mark them right or wrong. It needs no install and sends nothing to an agent.

## Use it with Claude Code

You need Google Chrome, a camera, and an invite code or your own Sign-Speak API key. In a terminal:

```sh
claude plugin marketplace add professorplumb/handshell
claude plugin install handshell@handshell
```

While this repository is private, you also need access to it and to be signed in to GitHub on your computer (`gh auth login`, then `gh auth setup-git`).

1. Start Claude Code in a window that is not full screen: `claude`
2. Type `/handshell`. A small window opens, already connected to your session. Enter your invite code or API key, and allow the camera. A code is remembered, but a key has to be entered in each new window.
3. Press the hand button (or the spacebar) and sign. Press it again to stop. While it is off, no video is sent.

`/handshell stop` disconnects. The window closes by itself when you disconnect, use `/clear`, or quit Claude Code. Claude Code still asks for tool approvals in the terminal, as usual.

If you press Esc to stop Claude, type anything in the terminal before signing again. Claude Code holds new messages until you do.

To update: `claude plugin marketplace update handshell`, then `claude plugin update handshell@handshell`, then restart Claude Code.

## Use it with Codex

You need Codex CLI in a terminal on macOS or Linux, [Node](https://nodejs.org) 24 or later, Google Chrome, a camera, and an invite code or your own Sign-Speak API key.

```sh
codex plugin marketplace add professorplumb/handshell
codex plugin add handshell@handshell
```

1. Start Codex in a window that is not full screen: `codex`
2. The first time, Codex says that hooks need review. Choose **Trust all and continue**, or review them first. Handshell can't start without them. Codex asks again after an update.
3. Type `$handshell` and press Enter twice: once to pick it, once to send it. A small window opens, already connected. Then sign as described for Claude Code above.

`$handshell stop` disconnects, and the window closes by itself when you quit Codex. After `/new` or switching conversations, type `$handshell` again **before signing**. Until you type something there, signed messages still go to the earlier conversation.

If you press Esc to stop Codex, type anything before signing again, as with Claude Code.

To update: `codex plugin marketplace upgrade handshell`, then `codex plugin add handshell@handshell`, then restart Codex.

## Chrome extension

Sign to Claude, ChatGPT or Gemini in Chrome, on claude.ai, chatgpt.com and gemini.google.com. Handshell puts your message in the chat box, and you press Send.

**Install:** download the latest version from [Releases](https://github.com/professorplumb/handshell/releases/latest), which has step-by-step instructions.

**Or install from this repository**

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked**, and pick the `dist/chrome-extension` folder.

**Use**

1. Open a chat, and click the hand symbol in the chat box. If you don't see it, use the Handshell icon in Chrome's toolbar, which may be in the puzzle-piece menu.
2. Enter an invite code (testers) or your own Sign-Speak API key (judges). Your key is not stored. It goes only to Sign-Speak, and is forgotten when you close Chrome.
3. Press **Put in chat**, then send the introduction. It tells the assistant what to expect. Do this once in each chat. If you skip it, it is added to your first signed message, unless you close the card.
4. Press the hand button, wait for "Ready for signing", then sign. The first time, allow the camera in the tab that opens.
5. After a short countdown, your message goes into the chat box. Press Send there, or sign more to add to it.

**Send automatically:** turn this on in Settings to have Handshell press Send too. It is off by default. Check each site's rules on automated use first. If the chat box already has text in it, Handshell leaves sending to you.

**If something goes wrong:** use **Download test log** in Settings before closing the panel. The log covers everything since the panel opened, and is lost when it closes. It includes your translated messages, but no video, codes or keys.

How the parts divide the work:

| File | Job |
|---|---|
| `background.js` | Turns the extension on for supported sites, opens the panel, and passes messages along |
| `access.js` | Holds the invite code or key for the background, and gets session secrets with it |
| `panel.*` | Everything the person sees and controls. Also the camera and live video, which Chrome doesn't allow in the background |
| `content.js` | Runs in the chat page, using the two files below |
| `chat-box.js` | Finds the chat box and types into it |
| `open-button.js` | Adds the hand symbol, copying the look of the page's own buttons |
| `permission.*` | Asks for the camera once, in a tab, because a side panel can't |
| `introduced.js` | Remembers which chats already have the introduction |
| `sites.js` | Supported sites, and how to find each chat box |

## Develop

Needs Node 24 or later and pnpm.

```sh
cp .env.example .env   # add your key and an invite code
pnpm install
pnpm dev               # the web app, at http://localhost:3000
pnpm build             # rebuilds dist/
pnpm test
```

| Folder | What it is |
|---|---|
| `src/common` | Shared code: camera, Sign-Speak session, review countdown, what agents are told |
| `src/web` | The web app: practice mode, and the window Claude Code and Codex open |
| `src/server` | Serves the web app, gets Sign-Speak session secrets, passes messages to the plugin |
| `src/claude-plugin` | Claude Code plugin |
| `src/codex-plugin` | Codex plugin. `hook.js` runs briefly for each prompt; `bridge.js` keeps running while connected, and passes messages to `codex queue` |
| `src/chrome-extension` | Chrome extension |
| `dist/<name>` | What people install. Built from `src/<name>`; never edit it by hand |

- **`dist/` is committed** because Claude Code and Codex install plugins straight from the repository. Run `pnpm build` before committing; a test fails if you forget.
- **To release the extension:** bump `version` in `package.json`, run `pnpm build`, commit, push, then run `pnpm release`. It runs the tests, zips `dist/chrome-extension` and publishes a GitHub release. Install steps are in `scripts/release-notes.md`.
- **To add a target,** create `src/<name>` and add it to `TARGETS` in `scripts/build.js`.
- **To try the plugin while working on it:** run `pnpm build:watch`, and start Claude Code with `claude --plugin-dir ./dist/claude-plugin`. For Codex, run `codex plugin marketplace add .` and `codex plugin add handshell@handshell`, and set `HANDSHELL_SERVER` to use another server.
- The web app and server run directly from `src/`, with no build. The plugin uses the hosted server unless you change its `server` option.

## Privacy

- While signing is on, live video goes to Sign-Speak for translation. Handshell never saves video.
- Messages pass through the Handshell server. They stay in memory until your session collects them, for 10 minutes at most.
- Your own Sign-Speak API key is kept in memory only. It goes straight to Sign-Speak, never to our server.
- Each session has its own random pairing token. Don't share the page's link.

## Credits

Icons are from [Lucide](https://lucide.dev) (ISC license).

## License

[MIT](LICENSE)
