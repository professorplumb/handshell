// src/common/place.js
var WIDTH = 440;
var HEIGHT = 860;
function beside(terminal, screen, width, height) {
  const right = screen.x + screen.width - (terminal.x + terminal.width);
  const left = terminal.x - screen.x;
  const isRight = right >= width || right >= left;
  const clamp = (value, low, high) => Math.round(Math.max(low, Math.min(value, high)));
  const tall = Math.min(Math.max(height, terminal.height), screen.height);
  return [
    clamp(isRight ? terminal.x + terminal.width : terminal.x - width, screen.x, screen.x + screen.width - width),
    clamp(terminal.y, screen.y, screen.y + screen.height - tall),
    width,
    Math.round(tall)
  ];
}

// src/common/open-mac.js
var SCRIPT = `
ObjC.import('AppKit')
ObjC.import('CoreGraphics')
ObjC.bindFunction('CFMakeCollectable', ['id', ['void *']])
const beside = ${beside}
const CHROME = 'com.google.Chrome'
const frontPid = () => $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier
// Lets this script hear about changes to other apps, too.
const rest = seconds => $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(seconds))
// Front to back. Full-screen apps have a second, short window for the title bar.
const windowsOf = pids => ObjC.deepUnwrap($.CFMakeCollectable($.CGWindowListCopyWindowInfo(17, 0)))
  .filter(w => pids.includes(w.kCGWindowOwnerPID) && w.kCGWindowLayer === 0 && w.kCGWindowBounds.Height > 100)
const chromeWindows = () => windowsOf($.NSRunningApplication.runningApplicationsWithBundleIdentifier(CHROME).js.map(app => app.processIdentifier))

/** The person has just pressed Enter in the terminal, so it is the app in front. */
function findPlace() {
  const [terminal] = windowsOf([frontPid()])
  if (!terminal) return null
  const { X: x, Y: y, Width: width, Height: height } = terminal.kCGWindowBounds
  const all = $.NSScreen.screens.js
  const bottom = all[0].frame.size.height // Screens are measured from the bottom of the first one.
  const screens = all.map(({ visibleFrame: { origin, size } }) => (
    { x: origin.x, y: bottom - origin.y - size.height, width: size.width, height: size.height }))
  const overlap = s => Math.max(0, Math.min(x + width, s.x + s.width) - Math.max(x, s.x))
    * Math.max(0, Math.min(y + height, s.y + s.height) - Math.max(y, s.y))
  return beside({ x, y, width, height }, screens.sort((a, b) => overlap(b) - overlap(a))[0], ${WIDTH}, ${HEIGHT})
}

function run([url]) {
  const place = findPlace()
  const known = chromeWindows().map(w => w.kCGWindowNumber)
  const [left, top, width, height] = place || [0, 0, ${WIDTH}, ${HEIGHT}]
  const task = $.NSTask.launchedTaskWithLaunchPathArguments('/usr/bin/env', ['open', '-na', 'Google Chrome', '--args',
    '--app=' + url + (place ? '&at=' + place : ''), '--window-size=' + width + ',' + height,
    ...(place ? ['--window-position=' + left + ',' + top] : [])])
  task.waitUntilExit
  if (task.terminationStatus) throw new Error('Chrome did not open')
  let opened
  for (let i = 0; i < 60 && !opened; i++) {
    rest(0.1)
    opened = chromeWindows().find(w => !known.includes(w.kCGWindowNumber))
  }
  if (!opened) return 'not seen'
  const pid = opened.kCGWindowOwnerPID
  // Until it has stayed in front for half a second.
  for (let i = 0, steady = 0; i < 20 && steady < 5; i++) {
    if (frontPid() === pid) steady++
    else {
      steady = 0
      $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid).activateWithOptions(2)
    }
    rest(0.1)
  }
  return frontPid() === pid ? 'in front' : 'behind'
}
`;
var openOnMac = (url) => ["osascript", "-l", "JavaScript", "-e", SCRIPT, url];

// src/common/link.js
var SERVER = "https://handshell.onrender.com";
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
var pageUrl = (server, token, agent) => `${server}/#pair=${token}&agent=${agent}`;
var openCommands = (url) => [
  openOnMac(url),
  ["open", url],
  ["xdg-open", url]
];

// src/common/prompt.js
var MIX_UPS = [
  ["insect", "a software bug"],
  ["restaurant", "a menu in the product"],
  ["proposal", "a prompt"],
  ["stimulate", "to prompt"],
  ["station", "a system"]
];
var OPENING = "Handshell ASL is ready to translate ASL signing into English text.";
var RULES = `${OPENING} Messages marked "[Signed in ASL]" are machine translations of signing. They often read as fluent English and are still wrong, so work out the intent from the conversation and project before taking the words literally.

The person signs in ASL, a full language with its own grammar. Treat them as a fully capable communicator: odd or brief wording comes from the translation, not from them. Read each message as a whole, because a phrase may stand for one idea: "machines work with no people" may mean automation.

"[Edit]" is a correction that the person added to the message before it. Where they differ, follow the edit: "Where is the service menu? [Edit] Settings, not service" asks about the settings menu.

Common errors, as meant -> received:
- Requests and questions become statements or trail off: "Start the AI test" -> "The AI test begins". "Please tell me how to say 'What's your name?' in French" -> "Please tell me, I'm French, and your name is..."
- Roles and objects swap: "Please explain the last change to me" -> "One last change, please, let me explain". "Add a search box to the homepage" -> "Home pages are added to the search screen".
- One word is wrong but believable: "settings page" -> "editing page". "Undo that" -> "Let go of that".
- Opposites swap: "upload" -> "download".
- Words drop out: "where this function is used" -> "where functions are used".
- Fingerspelled names become common words.
- When the topic is software, an everyday sense replaces the technical one: ${MIX_UPS.map(([says, means]) => `"${says}" may mean ${means}`).join(", ")}.

How to respond:
- Work your interpretation into the start of the reply, so a mistake is easy to spot, such as "This project has 29 files."
- Match unclear words and names to the closest thing in the conversation or project.
- If two readings would lead to different answers, ask one short question. Confirm before doing anything hard to undo.
- Do not comment on the person's English or signing. Reply in clear English, without oversimplifying technical ideas.`;
var INTRO = `${RULES}
- "[Signed in ASL. Could also be: ...]" adds a second translation of the same signing. Either, both or neither may be right.`;
var NOTE_TITLE = "A note about my messages, from Handshell ASL:";
var INTRO_NOTE = `${NOTE_TITLE}

"[Signed in ASL]" marks a machine translation of my signing. It can read as fluent English and still be wrong, so work out what I mean from our conversation.

Common mistakes: questions turn into statements, opposites swap ("upload" becomes "download"), spelled-out names become common words, and software terms get an everyday meaning ("insect" for a bug).

"[Edit]" marks my correction. Follow it over the text before it.

Show how you understood me as you start your reply. If two readings would lead to different answers, ask me one short question. Please don't comment on my English or signing.`;
function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, " ").replace(/"/g, "'");
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ""}] ${text}`;
}

// src/claude-plugin/hooks/register.ts
var STOPPED = "the session was stopped and nobody has sent input since";
var DROPPED = "was removed from the queue before it ran";
var link = null;
var held = [];
async function post($, to, path, body) {
  try {
    await $.http.fetch(to.server + path, {
      method: "POST",
      headers: { authorization: `Bearer ${to.token}`, "content-type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch {
  }
}
async function report($, to, id, state) {
  await post($, to, "/api/state", { id, state });
}
async function disconnect($) {
  const old = link;
  link = null;
  held = [];
  $.ui.status(void 0);
  if (old) await post($, old, "/api/end", {});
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
    if (link === current && current.failures === 3) $.ui.status("reconnecting to Handshell ASL...");
  } finally {
    current.isPolling = false;
  }
}
async function openPage($, url) {
  for (const argv of openCommands(url)) {
    try {
      if ((await $.process.run(argv, { timeoutMs: 12e3 })).exitCode === 0) return true;
    } catch {
    }
  }
  return false;
}
function register(on, options) {
  const server = String(options.server || SERVER).replace(/\/+$/, "");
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
    await disconnect($);
    if (e.args.trim() === "stop") {
      return { text: "Handshell ASL is disconnected." };
    }
    link = { server, token: newToken(), lastId: 0, isPolling: false, failures: 0 };
    const url = pageUrl(server, link.token, "claude");
    const isOpen = await openPage($, url);
    $.ui.status("ready for signing");
    if (!isOpen) $.ui.log(`Open this private link in Chrome: ${url}`);
    return {
      text: isOpen ? "Handshell ASL is open. Sign in its window." : "Open the link above in Chrome to sign.",
      context: [INTRO]
      // Claude reads this. The person doesn't see it.
    };
  });
  on("session.end", async ($, e, next) => {
    await disconnect($);
    return next(e);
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
