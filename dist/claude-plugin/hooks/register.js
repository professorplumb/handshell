// src/common/prompt.js
var INTRO = `Handshell is connected. The user signs in ASL, and software interprets it live into English. Those messages start with "[Signed in ASL". You see the interpretation, not what the user actually signed.

- A fluent, natural sentence can still be wrong. Real examples: "What does this project do?" arrived as "Is this project done?", and "How many files are in the project?" arrived as "How many files do you have?". Words can be swapped for similar signs, added or left out.
- Fingerspelled names often turn into common words ("Iiaac" became "Isaac"). Match names of files, functions and people against the project.
- Some messages include "Could also be:" with a second interpretation of the same signing. Neither one is a correction of the other. Both can be right, both can be wrong, and each may have caught a different part.
- Use the project and the conversation to work out what the user most likely meant.
- Start each reply by briefly showing how you understood the message, worked into the answer, so the user can spot a mistake. For example: "This project has 29 files."
- If the meaning is unclear and the difference matters, ask a short question. Before deleting, overwriting, publishing or doing anything else hard to undo, confirm what they want.
- Do not comment on the user's English or signing. Mistakes come from the software.
- Reply in clear, plain English.`;
function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, " ").replace(/"/g, "'");
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ""}] ${text}`;
}

// src/claude-plugin/hooks/register.ts
var STOPPED = "the session was stopped and nobody has sent input since";
var DROPPED = "was removed from the queue before it ran";
var link = null;
var held = [];
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function report($, to, id, state) {
  try {
    await $.http.fetch(`${to.server}/api/state`, {
      method: "POST",
      headers: { authorization: `Bearer ${to.token}`, "content-type": "application/json" },
      body: JSON.stringify({ id, state })
    });
  } catch {
  }
}
async function deliver($, to, message) {
  let reason = "";
  try {
    const result = await $.prompt.submit({ text: mark(message), asUser: true });
    reason = result.drop ?? "";
  } catch (error) {
    reason = String(error);
  }
  if (link !== to) return;
  if (!reason) return report($, to, message.id, "started");
  if (reason.includes(STOPPED) || reason.includes(DROPPED)) {
    held.push(message);
    $.ui.toast("Signed message is waiting. Type anything to continue.");
    return report($, to, message.id, "blocked");
  }
  return report($, to, message.id, "failed");
}
async function poll($) {
  const current = link;
  if (!current || current.isPolling) return;
  current.isPolling = true;
  try {
    const response = await $.http.fetch(`${current.server}/api/messages?after=${current.lastId}`, {
      headers: { authorization: `Bearer ${current.token}` }
    });
    if (link !== current) return;
    if (response.status !== 200) throw new Error(`status ${response.status}`);
    const { messages } = JSON.parse(response.text);
    if (current.failures >= 3) $.ui.status("ready for signing");
    current.failures = 0;
    for (const message of messages) {
      if (message.id <= current.lastId) continue;
      current.lastId = message.id;
      void deliver($, current, message);
    }
  } catch {
    current.failures += 1;
    if (link === current && current.failures === 3) $.ui.status("reconnecting to Handshell...");
  } finally {
    current.isPolling = false;
  }
}
async function openPage($, url) {
  const attempts = [
    // A small Chrome window with no tabs, beside the terminal.
    ["open", "-na", "Google Chrome", "--args", `--app=${url}`, "--window-size=440,860"],
    ["open", url],
    ["xdg-open", url]
  ];
  for (const argv of attempts) {
    try {
      if ((await $.process.run(argv, { timeoutMs: 1e4 })).exitCode === 0) return true;
    } catch {
    }
  }
  return false;
}
function register(on, options) {
  const server = String(options.server || "https://handshell.onrender.com").replace(/\/+$/, "");
  on("session.start", async ($, e, next) => {
    $.clock.every(1e3, () => poll($));
    await $.command.register({
      name: "handshell",
      description: "Sign to Claude in ASL",
      argumentHint: "[stop]"
    });
    return next(e);
  });
  on("command.run", { command: "handshell" }, async ($, e) => {
    held = [];
    if (e.args.trim() === "stop") {
      link = null;
      $.ui.status(void 0);
      return { text: "Handshell is disconnected." };
    }
    link = { server, token: newToken(), lastId: 0, isPolling: false, failures: 0 };
    const url = `${server}/#pair=${link.token}`;
    const isOpen = await openPage($, url);
    $.ui.status("ready for signing");
    if (!isOpen) $.ui.log(`Open this private link in Chrome: ${url}`);
    return { text: INTRO };
  });
  on("turn.complete", async ($, e, next) => {
    const waiting = held;
    held = [];
    if (link) for (const message of waiting) void deliver($, link, message);
    return next(e);
  });
}
export {
  register
};
