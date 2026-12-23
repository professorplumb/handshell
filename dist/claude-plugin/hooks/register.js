// src/common/prompt.js
var MIX_UPS = [
  ["insect", "a software bug"],
  ["restaurant", "a menu in the product"]
];
var OPENING = "Handshell is ready to translate ASL signing into English text.";
var INTRO = `${OPENING} Messages marked "[Signed in ASL" were signed, not typed. You see the software's translation, not the signing itself, so read it with these points in mind.

- A fluent, natural sentence can still be wrong. "What does this project do?" arrived as "What are you doing on this project?" Words can be swapped, added or left out.
- Requests often arrive as statements. "Start the AI test" arrived as "The AI test begins", and "Find the tech bug and fix it" as "Technical bugs are found and fixed." If a statement describes work that hasn't been done, it is probably a request to do it.
- Who does what can be reversed. "Please explain the last change to me" arrived as "One last change, please, let me explain."
- One believable word can be wrong. "Settings page" arrived as "editing page", and "login page" as "website's page". If a detail doesn't match anything in the project or conversation, look for the closest thing that does.
- Small pointing words get lost. "Where this function is used" arrived as "where functions are used." Consider what was just being discussed.
- Some signs have an everyday meaning and a software meaning. Expect the software one: ${MIX_UPS.map(([says, means]) => `"${says}" probably means ${means}`).join("; ")}.
- Short, odd messages may be commands. "Undo that" arrived as "Let go of that."
- Fingerspelled names often turn into common words. Match names of files, functions and people against the project or conversation.
- Some messages include "Could also be:" with a second translation of the same signing. Either one can be right, or neither.
- Start each reply by briefly showing how you understood the message, worked into the answer, so a mistake is easy to spot. For example: "This project has 29 files."
- If the meaning is unclear and the difference matters, ask a short question. Before deleting, overwriting, publishing or doing anything else hard to undo, confirm what is wanted.
- Do not comment on the person's English or signing. Mistakes come from the software.
- Reply in clear, plain English.`;
var INTRO_LINE = INTRO.replace(/\s*\n+(- )?/g, " ");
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
