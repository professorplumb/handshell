# Handshell

Sign to your coding agent in ASL.

Handshell translates your signing into text with [Sign-Speak](https://www.sign-speak.com), shows it to you, then sends it to your open Claude Code session. You get a few seconds to cancel or fix each message.

## Practice mode

Open the web app, enter your invite code, and press the hand button to turn signing on. Practice mode shows translations and lets you mark them right or wrong. It needs no install and sends nothing to an agent.

## Use it with Claude Code

You need Google Chrome, a camera and an invite code. In a terminal:

```sh
claude plugin marketplace add professorplumb/handshell
claude plugin install handshell@handshell
```

While this repository is private, you also need access to it and to be signed in to GitHub on your computer (`gh auth login`, then `gh auth setup-git`).

1. Start Claude Code in a window that is not full screen: `claude`
2. Type `/handshell`. A small window opens, already connected to your session. The first time, enter your invite code and allow the camera.
3. Press the hand button (or the spacebar) and sign. Press it again to stop. While it is off, no video is sent.

`/handshell stop` disconnects. Claude Code still asks for tool approvals in the terminal, as usual.

If you press Esc to stop Claude, type anything in the terminal before signing again. Claude Code holds new messages until you do.

To update: `claude plugin marketplace update handshell`, then `claude plugin update handshell@handshell`, then restart Claude Code.

## Chrome extension

An early test version for claude.ai, chatgpt.com and gemini.google.com. It shows your camera and puts a test message in the chat box. Signing isn't connected yet.

1. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and pick `dist/chrome-extension`.
2. Open a supported chat, or reload it if it was already open.
3. Click the Handshell icon. You may need to pin it from the puzzle-piece menu first.

How the parts divide the work:

| File | Job |
|---|---|
| `background.js` | Turns the extension on for supported sites, passes messages along, and will call our server |
| `panel.*` | Everything the person sees and controls. Also the camera and live video, which Chrome doesn't allow in the background |
| `content.js` | Puts text in the page's chat box, and nothing else |
| `permission.*` | Asks for the camera once, in a tab, because a side panel can't |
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
| `src/web` | The web app: practice mode, and the window Claude Code opens |
| `src/server` | Serves the web app, gets Sign-Speak session secrets, passes messages to the plugin |
| `src/claude-plugin` | Claude Code plugin |
| `src/chrome-extension` | Chrome extension |
| `dist/<name>` | What people install. Built from `src/<name>`; never edit it by hand |

- **`dist/` is committed** because Claude Code installs plugins straight from the repository. Run `pnpm build` before committing; a test fails if you forget.
- **To add a target,** such as `codex-cli`, create `src/codex-cli` and add it to `TARGETS` in `scripts/build.js`.
- **To try the plugin while working on it:** run `pnpm build:watch`, and start Claude Code with `claude --plugin-dir ./dist/claude-plugin`.
- The web app and server run directly from `src/`, with no build. The plugin uses the hosted server unless you change its `server` option.

## Privacy

- While signing is on, live video goes to Sign-Speak for translation. Handshell never saves video.
- Messages pass through the Handshell server. They stay in memory until your session collects them, for 10 minutes at most.
- Each session has its own random pairing token. Don't share the page's link.

## Credits

Icons are from [Lucide](https://lucide.dev) (ISC license).
