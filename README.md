# Handshell

Sign to your coding agent in ASL.

Handshell translates your signing into text with [Sign-Speak](https://www.sign-speak.com), shows it to you, then sends it to your open Claude Code session. You get a few seconds to cancel or fix each message.

## Practice mode

Open the web app, enter an invite code or your own Sign-Speak key, and turn on the camera. Practice mode shows translations and lets you mark them right or wrong. It needs no install and sends nothing to an agent.

## Use it with Claude Code

1. Start Claude Code from a copy of this repository: `claude --plugin-dir ./plugin`
2. Type `/handshell`. A small window opens, already connected to your session.
3. Turn on the camera and sign.

`/handshell stop` disconnects. Claude Code still asks for tool approvals in the terminal, as usual.

If you press Esc to stop Claude, type anything in the terminal before signing again. Claude Code holds new messages until you do.

## Run it locally

Needs Node 24 or later and pnpm.

```sh
cp .env.example .env   # add your key and an invite code
pnpm install
pnpm dev               # http://localhost:3000
pnpm test
```

The plugin uses the hosted server unless you change its `server` option.

## Privacy

- Live video goes to Sign-Speak for translation. Handshell never saves video.
- Messages pass through the Handshell server. They stay in memory until your session collects them, for 10 minutes at most.
- Each session has its own random pairing token. Don't share the page's link.
