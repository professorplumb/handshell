// src/codex-plugin/hooks/bridge-loop.js
import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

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

// src/codex-plugin/hooks/terminal.js
import { execFileSync } from "node:child_process";
var ps = (...args) => {
  try {
    return execFileSync("ps", args, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
function startOf(pid) {
  const [, state, started] = /^(\S+)\s+(.+)$/.exec(ps("-o", "stat=,lstart=", "-p", String(pid))) ?? [];
  return state && !state.startsWith("Z") ? started : "";
}
var isOpen = (window) => !!window.started && startOf(window.pid) === window.started;

// src/codex-plugin/hooks/bridge-loop.js
var CHECK_MS = 1e3;
var POLL_TIMEOUT_MS = 3e4;
var queueInCodex = (codex, session, text) => promisify(execFile)(codex, ["queue", `--thread=${session}`, `--message=${text}`], { timeout: 2e4 });
var Bridge = class {
  #link;
  #isOpen;
  #queue;
  #checkMs;
  #over = new AbortController();
  #lastId = 0;
  /** Messages Codex has, but hasn't begun: `{ id, prompt, shown }`. */
  #waiting = [];
  constructor({ isWindowOpen = isOpen, queue = queueInCodex, checkMs = CHECK_MS, ...link2 }) {
    this.#link = link2;
    this.#isOpen = isWindowOpen;
    this.#queue = queue;
    this.#checkMs = checkMs;
  }
  async run() {
    const watching = this.#watch();
    while (!this.#over.signal.aborted) await this.#collect();
    await watching;
    await this.#post("/api/end", {}).catch(() => {
    });
  }
  /** Our run, or null once the hook replaced it, removed it, or the window closed. */
  #current() {
    const { runs, session, id } = this.#link;
    const run = runs.get(session);
    if (run?.id !== id) return null;
    if (this.#isOpen(run.window)) return run;
    runs.remove(session);
    return null;
  }
  async #watch() {
    for (let run; run = this.#current(); await sleep(this.#checkMs)) this.#report(run);
    this.#over.abort();
  }
  #report({ begun, isStopped }) {
    for (const message of this.#waiting) {
      const state = begun.includes(message.prompt) ? "started" : isStopped ? "blocked" : "";
      if (!state || state === message.shown) continue;
      message.shown = state;
      void this.#post("/api/state", { id: message.id, state }).catch(() => {
      });
    }
    this.#waiting = this.#waiting.filter((message) => message.shown !== "started");
  }
  async #collect() {
    const { server, token } = this.#link;
    try {
      const response = await fetch(`${server}/api/messages?after=${this.#lastId}`, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.any([this.#over.signal, AbortSignal.timeout(POLL_TIMEOUT_MS)])
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const { messages } = await response.json();
      for (const message of messages) {
        if (message.id <= this.#lastId) continue;
        this.#lastId = message.id;
        await this.#deliver(message);
      }
    } catch {
      if (!this.#over.signal.aborted) await sleep(this.#checkMs);
    }
  }
  async #deliver(message) {
    if (!this.#current()) return this.#over.abort();
    const { runs, session, codex } = this.#link;
    const prompt = mark(message);
    runs.update(session, (run) => ({ begun: run.begun.filter((text) => text !== prompt) }));
    try {
      this.#waiting.push({ id: message.id, prompt, shown: "" });
      await this.#queue(codex, session, prompt);
    } catch {
      this.#waiting = this.#waiting.filter((waiting) => waiting.id !== message.id);
      await this.#post("/api/state", { id: message.id, state: "failed" }).catch(() => {
      });
    }
  }
  async #post(path, body) {
    const { server, token } = this.#link;
    await fetch(server + path, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5e3)
    });
  }
};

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
  #path(session) {
    if (!NAME.test(session)) throw new Error("bad session id");
    return join(this.#folder, `${session}.json`);
  }
  /** `{ id, window, isStopped, begun }`, or null when not connected. */
  get(session) {
    try {
      return JSON.parse(readFileSync(this.#path(session), "utf8"));
    } catch {
      return null;
    }
  }
  set(session, run) {
    const path = this.#path(session);
    writeFileSync(`${path}.new`, JSON.stringify(run), { mode: 384 });
    renameSync(`${path}.new`, path);
  }
  update(session, change) {
    const run = this.get(session);
    if (run) this.set(session, { ...run, ...change(run) });
  }
  /** The bridge notices that its file is gone, and stops. */
  remove(session) {
    rmSync(this.#path(session), { force: true });
  }
  sessions() {
    return readdirSync(this.#folder).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5));
  }
};

// src/codex-plugin/hooks/bridge.js
var link = JSON.parse(process.env.HANDSHELL_LINK);
delete process.env.HANDSHELL_LINK;
await new Bridge({ ...link, runs: new Runs(process.env.PLUGIN_DATA) }).run();
process.exit();
