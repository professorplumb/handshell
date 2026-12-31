// src/codex-plugin/hooks/hook.js
import { execFileSync as execFileSync2, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync as readFileSync2 } from "node:fs";
import { basename as basename2, join as join2 } from "node:path";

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
var INTRO_ONLY = "For now, just say that you are ready.";
var NOTE_TITLE = "A note about my messages, from Handshell ASL:";
var INTRO_NOTE = `${NOTE_TITLE}

"[Signed in ASL]" marks a machine translation of my signing. It can read as fluent English and still be wrong, so work out what I mean from our conversation.

Common mistakes: questions turn into statements, opposites swap ("upload" becomes "download"), spelled-out names become common words, and software terms get an everyday meaning ("insect" for a bug).

"[Edit]" marks my correction. Follow it over the text before it.

Show how you understood me as you start your reply. If two readings would lead to different answers, ask me one short question. Please don't comment on my English or signing.`;
var squash = (text) => text.replace(/\s+/g, " ");
var isMarked = (text) => squash(text).replace(squash(INTRO_NOTE), "").includes("[Signed in ASL");

// src/codex-plugin/hooks/runs.js
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
var NAME = /^[\w-]{1,100}$/;
var Runs = class {
  #folder;
  constructor(folder) {
    this.#folder = join(folder, "runs");
    mkdirSync(this.#folder, { recursive: true, mode: 448 });
  }
  #path(session2) {
    if (!NAME.test(session2)) throw new Error("bad session id");
    return join(this.#folder, `${session2}.json`);
  }
  /** `{ id, window, isStopped, begun }`, or null when not connected. */
  get(session2) {
    try {
      return JSON.parse(readFileSync(this.#path(session2), "utf8"));
    } catch {
      return null;
    }
  }
  set(session2, run) {
    const path = this.#path(session2);
    writeFileSync(`${path}.new`, JSON.stringify(run), { mode: 384 });
    renameSync(`${path}.new`, path);
  }
  update(session2, change) {
    const run = this.get(session2);
    if (run) this.set(session2, { ...run, ...change(run) });
  }
  /** The bridge notices that its file is gone, and stops. */
  remove(session2) {
    rmSync(this.#path(session2), { force: true });
  }
  sessions() {
    return readdirSync(this.#folder).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5));
  }
};

// src/codex-plugin/hooks/terminal.js
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { basename } from "node:path";
var ps = (...args) => {
  try {
    return execFileSync("ps", args, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
var parseWindows = (output) => output.split("\n").flatMap((line) => {
  const [, pid, tty, command] = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line) ?? [];
  return pid && !tty.startsWith("?") && basename(command) === "codex" ? [{ pid: Number(pid), tty }] : [];
});
var lastTyped = (tty) => {
  try {
    return statSync(`/dev/${tty}`).atimeMs;
  } catch {
    return 0;
  }
};
function startOf(pid) {
  const [, state, started] = /^(\S+)\s+(.+)$/.exec(ps("-o", "stat=,lstart=", "-p", String(pid))) ?? [];
  return state && !state.startsWith("Z") ? started : "";
}
function currentWindow() {
  const [latest] = parseWindows(ps("-Ao", "pid=,tty=,comm=")).map((found) => ({ ...found, at: lastTyped(found.tty) })).sort((a, b) => b.at - a.at);
  return latest ? { pid: latest.pid, started: startOf(latest.pid) } : null;
}

// src/codex-plugin/hooks/hook.js
var COMMAND = /^\s*\$handshell(?::handshell)?(?:\s+(stop))?\s*$/;
var input = JSON.parse(readFileSync2(0, "utf8"));
var session = input.session_id;
var runs = new Runs(process.env.PLUGIN_DATA);
var reply = (value) => console.log(JSON.stringify(value));
var refuse = (reason) => reply({ decision: "block", reason });
function openPage(url) {
  return openCommands(url).some(([command, ...args]) => {
    try {
      execFileSync2(command, args, { stdio: "ignore", timeout: 12e3 });
      return true;
    } catch {
      return false;
    }
  });
}
function codexPath() {
  try {
    const parent = execFileSync2("ps", ["-o", "comm=", "-p", String(process.ppid)], { encoding: "utf8" }).trim();
    if (parent.startsWith("/") && basename2(parent) === "codex") return parent;
  } catch {
  }
  return "codex";
}
function start() {
  const window = currentWindow();
  if (!window) return refuse("Handshell ASL works with Codex in a terminal. It could not find one.");
  const server = (process.env.HANDSHELL_SERVER || SERVER).replace(/\/+$/, "");
  const token = newToken();
  const id = randomUUID();
  runs.set(session, { id, window, isStopped: false, begun: [] });
  spawn(process.execPath, [join2(import.meta.dirname, "bridge.js")], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, HANDSHELL_LINK: JSON.stringify({ server, token, session, id, codex: codexPath() }) }
  }).unref();
  const url = pageUrl(server, token, "codex");
  reply({
    systemMessage: openPage(url) ? "Handshell ASL is open. Sign in its window." : `Open this private link in Chrome: ${url}`,
    hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: `${INTRO}

${INTRO_ONLY}` }
  });
}
function leaveOthers() {
  const others = runs.sessions().filter((other) => other !== session);
  if (!others.length) return;
  const window = currentWindow();
  const left = others.filter((other) => window && runs.get(other)?.window.pid === window.pid);
  for (const other of left) runs.remove(other);
  if (left.length) reply({ systemMessage: "Handshell ASL was connected to your last conversation, and is now closed. Type $handshell to use it here." });
}
function prompt() {
  const command = COMMAND.exec(input.prompt);
  if (command?.[1]) {
    runs.remove(session);
    return refuse("Handshell ASL is disconnected.");
  }
  if (isMarked(input.prompt)) {
    return runs.update(session, (run) => ({ isStopped: false, begun: [...run.begun, input.prompt].slice(-20) }));
  }
  leaveOthers();
  if (command) return start();
  runs.update(session, () => ({ isStopped: false }));
}
if (input.hook_event_name === "UserPromptSubmit") prompt();
if (input.hook_event_name === "Interrupt") runs.update(session, () => ({ isStopped: true }));
if (input.hook_event_name === "SessionEnd") runs.remove(session);
