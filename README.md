# Handshell ASL

Sign to your AI agent in ASL.

Handshell ASL translates your signing into text with [Sign-Speak](https://www.sign-speak.com) and shows it to you. After a few seconds to cancel or fix it, the message goes to your agent.

[![Watch the video: How to use Handshell ASL](https://i.ytimg.com/vi/l6CBnaP-hrw/maxresdefault.jpg)](https://handshell.onrender.com/video)

| To sign to | Install |
|---|---|
| Claude, ChatGPT or Gemini on the web | [Chrome extension](#chrome-extension) (easiest) |
| Claude Code in a terminal | [Claude Code plugin](#claude-code-plugin) |
| Codex in a terminal | [Codex plugin](#codex-plugin) |
| Nobody, just to try the translation | Nothing. Open [practice mode](https://handshell.onrender.com) |

**You need:**
- A Mac. We've only tested on macOS.
- Google Chrome and a camera.
- An invite code (testers) or your own Sign-Speak API key (judges). Your key goes only to Sign-Speak and is never saved to disk.

To build everything yourself, see [Install from source](#install-from-source).

## Chrome extension

**Install**

1. From the [latest release](https://github.com/professorplumb/handshell/releases/latest), download **handshell-chrome-extension.zip**. If it's still a zip file, double-click it to open it.
2. Move the **handshell-chrome-extension** folder to **Documents**. Chrome keeps using it, so don't delete it.
3. In Chrome, go to `chrome://extensions` and turn on **Developer mode**, at the top right.
4. Click **Load unpacked** and choose that folder.

**Use**

1. Open a chat on claude.ai, chatgpt.com or gemini.google.com.
2. Click the hand symbol in or beside the chat box. If you don't see it, click the Handshell ASL icon in Chrome's toolbar, which may be in the puzzle-piece menu.
3. Enter your invite code or API key. A key is forgotten when you close Chrome.
4. [Sign](#signing), and use [gestures](#gestures) to send, cancel or edit. Your message goes in the chat box, and you press Send. Your first message in each chat includes a [short note](#how-agents-make-sense-of-imperfect-translations) for the assistant.

To have Handshell ASL press Send too, turn on **Send automatically once confirmed** below the message. Check the site's rules on automated use first.

**Update**

1. Download and open the new zip file, and replace the old folder in Documents with the new one.
2. In `chrome://extensions`, click the round arrow on Handshell ASL. Then reload your chat pages.

## Claude Code plugin

**Install**

```sh
claude plugin marketplace add professorplumb/handshell
claude plugin install handshell@handshell
```

You can ignore the note about a `userConfig` option.

**Use**

1. Start `claude` in a terminal window that is not full screen.
2. Type `/handshell`. A small window opens beside your terminal, connected to your session.
3. Enter your invite code or API key. A key has to be entered again in each new window.
4. [Sign](#signing), and use [gestures](#gestures) to send, cancel or edit. Messages are sent to Claude Code when the countdown ends.

- **To disconnect,** type `/handshell stop`. The window also closes when you use `/clear` or quit.
- **If you press Esc to stop Claude,** type anything in the terminal before signing again. Messages wait until you do.
- Claude Code still asks for permissions in the terminal.

**Update,** then restart Claude Code:

```sh
claude plugin marketplace update handshell
claude plugin update handshell@handshell
```

## Codex plugin

You also need [Node](https://nodejs.org) 24 or later.

**Install**

```sh
codex plugin marketplace add professorplumb/handshell
codex plugin add handshell@handshell
```

**Use**

1. Start `codex` in a terminal window that is not full screen.
2. The first time, and after updates, Codex says that hooks need review. Choose **Trust all and continue**, or review them first. Handshell ASL can't start without them.
3. Type `$handshell` and press Enter twice: once to pick it, once to send it. A small window opens beside your terminal, connected to your session.
4. Enter your invite code or API key. A key has to be entered again in each new window.
5. [Sign](#signing), and use [gestures](#gestures) to send, cancel or edit. Messages are sent to Codex when the countdown ends.

- **To disconnect,** type `$handshell stop`. The window also closes when you quit.
- **After `/new` or switching conversations,** type `$handshell` again before signing. Until you type something there, signed messages still go to the earlier conversation.
- **If you press Esc to stop Codex,** type anything in the terminal before signing again. Messages wait until you do.

**Update,** then restart Codex:

```sh
codex plugin marketplace upgrade handshell
codex plugin add handshell@handshell
```

## Signing

1. Turn signing on: click **Signing**, press the spacebar, or, if the camera is already on, hold **one finger** on the target in either top corner of the picture. The first time, allow the camera.
2. Wait for **Ready for signing**, then sign. The translation appears as you go.
3. When you pause, a 10-second countdown starts. To change its length, move the **Time to check it** slider. Do nothing to let the message go, or use a [gesture](#gestures) or the buttons. You can also click in the text to fix it by typing, then press the send button.
4. Turn signing off when you're done, the same way you turned it on. While it's off, no video is sent.

In **Settings** you can add a short wait after you stop signing, in case your sentences get cut off. If the changing words distract you while you sign, turn off **Show live translation**. You'll see "Translating..." until the final text is ready. The shortcuts are listed there too. The IRIS model and your code or key are under **Advanced**. For a reminder of all this, click **How to use** at the top of the window.

### Gestures

Once the camera is on, you can sign and send without touching the computer. Gestures work the same way **everywhere you use Handshell ASL**: in the Chrome extension with Claude, ChatGPT and Gemini, and in the Claude Code and Codex plugins.

**At any time: turn signing on or off.** Hold one finger on the target in either top corner of the camera picture for a second, until it fills up. Only a single pointing finger counts, so other signs near a corner don't turn signing off.

**During the countdown: decide what happens to your message.** The outline turns dashed, and a reminder of the four gestures appears under the picture. You can also click them.

| Gesture | What it does |
|---|---|
| 👍 Thumbs up | Sends the message now |
| 👎 Thumbs down | Cancels the message |
| ☝️ Index finger up | Edits it. After "[Edit]" appears, sign your correction, such as "I meant settings, not service." |
| ✋ Any other raised hand | Adds more. Sign the rest of your message. |

Hold the gesture for one second, while its name fills up. Then carry on: you don't have to lower your hand first.

- The countdown waits while your hands are up, and gestures are never translated.
- After ☝️ or ✋, the message waits until you sign something. Then the countdown starts again.
- **In Claude, ChatGPT and Gemini,** 👍 puts the message in the chat box. To have it sent too, turn on **Send automatically once confirmed** below the message. **In Claude Code and Codex,** it always sends.
- [Practice mode](https://handshell.onrender.com) has no messages to send, so only the corners work there.

### Getting better translations

- **Be easy to see.** Keep your hands, face and upper body in view, in good light.
- **Read before it sends.** A translation can be fluent English and still be wrong: "settings page" once became "editing page".
- **Requests may turn into statements.** "Start the AI test" became "The AI test begins." Agents are told to expect this, so it's often fine to send.
- **Some signs have an everyday and a software meaning.** A software "bug" may come out as an insect, and a "menu" as a restaurant's.
- **Add context.** Longer, complete sentences often come through better than a few words.
- **For technical words, fingerspell or use common signs.** In our tests, fingerspelling words like "debug", "prompt" and "backend" usually worked. Specialist software signs often didn't.
- **Spelled-out file and project names are less reliable.** They can turn into common words. Type them in, or describe the thing instead: "the settings file".
- **If it's wrong, sign it again** or phrase it another way. A second try often works.

### How agents make sense of imperfect translations

Before your first message, Handshell ASL gives the agent a short introduction, or "pre-prompt". It explains that messages marked `[Signed in ASL]` are machine translations, lists common mistakes like those above, and asks the agent to:

- work out what you meant from the conversation or project, not just the literal words
- show how it understood you at the start of its reply, so a mistake is easy to spot
- ask when two meanings would lead to different answers, and confirm before doing anything hard to undo

So a message doesn't have to be perfect to work. If the agent still misunderstands, just correct it.

The plugins send the introduction when you start Handshell ASL. You won't see it there. Websites have no hidden place for it, so the Chrome extension adds a shorter version below your first signed message in each chat. Both are in [`src/common/prompt.js`](src/common/prompt.js).

With the plugins, if the live translation differed from the final one, the agent gets both.

## If something goes wrong

- **The first try is slow:** with an invite code or a plugin, our server may need about a minute to wake up.
- **The translation is wrong:** cancel and sign it again, or fix the text. See [Getting better translations](#getting-better-translations).
- **Phrases get cut off:** choose a longer wait in Settings.
- **Anything else:** before you close Handshell ASL, open **Settings**, then **Advanced**, and download the test log. Send us the file and say what happened. It includes your translated messages, but no video, codes or keys.

## Install from source

You need git, [Node](https://nodejs.org) 24 or later, and [pnpm](https://pnpm.io/installation).

```sh
git clone https://github.com/professorplumb/handshell.git
cd handshell
pnpm install
pnpm build
```

Then, from the `handshell` folder:

| | Install |
|---|---|
| **Chrome extension** | In `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose `dist/chrome-extension` |
| **Claude Code** | `claude plugin marketplace add ./`, then `claude plugin install handshell@handshell` |
| **Codex** | `codex plugin marketplace add ./`, then `codex plugin add handshell@handshell` |

From there, follow **Use** in each section above.

**Update:** run `git pull`, `pnpm install` and `pnpm build`. Then:
- **Chrome extension:** click the round arrow on Handshell ASL in `chrome://extensions`, and reload your chat pages.
- **Claude Code:** run the two update commands above, and restart it.
- **Codex:** run `codex plugin add handshell@handshell` again, and restart it.

The plugins open the web app on our server, which passes messages to your session. With your own API key, the extension doesn't use our server at all.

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
| `src/common` | Shared code: camera, Sign-Speak session, review countdown, gestures, what agents are told. `state.js` lists every mode and what leads to it |
| `src/vendor` | The hand detector |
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

How the Chrome extension's parts divide the work:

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

## Privacy

- While signing is on, live video goes to Sign-Speak for translation. Handshell ASL never saves video.
- Gestures are read on your own computer, by Google's MediaPipe hand detector. It sends nothing to Google. While signing is off, your video never leaves your computer.
- With the plugins, messages pass through the Handshell ASL server. They stay in memory until your session collects them, for 10 minutes at most.
- Your own Sign-Speak API key is kept in memory only. It goes straight to Sign-Speak, never to our server.
- Each session has its own random pairing token. Don't share the page's link.

## Credits

Icons are from [Lucide](https://lucide.dev) (ISC license). The hand detector is [MediaPipe](https://ai.google.dev/edge/mediapipe) (Apache 2.0).

## License

[MIT](LICENSE)
