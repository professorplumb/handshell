// src/common/button.js
var ICONS = {
  camera: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>'
};
function toggleButton(app2, { id, icon, name, press, isOn }) {
  const element = document.createElement("div");
  element.className = "toggle";
  element.innerHTML = `
    <button id="${id}" aria-labelledby="${id}-label">
      <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}<path class="slash" d="M2 2l20 20"/></svg>
    </button>
    <span id="${id}-label"></span>`;
  const button = element.querySelector("button");
  button.onclick = () => app2.dispatch(press);
  app2.subscribe(({ state }) => {
    button.setAttribute("aria-pressed", isOn(state));
    element.querySelector("span").textContent = `${name} ${isOn(state) ? "on" : "off"}`;
  });
  return element;
}

// src/common/state.js
var whileSigningIsOn = {
  camera: "off",
  hand: "preview",
  cameraLost: "off",
  sessionLost: "preview"
};
var TRANSITIONS = {
  off: { camera: "preview", hand: "starting" },
  preview: { camera: "off", hand: "starting", cameraLost: "off" },
  starting: { ...whileSigningIsOn, queued: "waiting", ready: "listening" },
  waiting: { ...whileSigningIsOn, ready: "listening" },
  listening: { ...whileSigningIsOn, signs: "reading", translated: "listening" },
  reading: { ...whileSigningIsOn, signs: "reading", translated: "listening" }
};
var isCameraOn = (state) => state !== "off";
var App = class {
  state = "off";
  #listeners = [];
  #queue = [];
  #isRunning = false;
  /** The listener gets { state, previous, event } after every accepted event. */
  subscribe(listener) {
    this.#listeners.push(listener);
    listener({ state: this.state, previous: this.state, event: { type: "init" } });
  }
  /** Events that make no sense in the current state are ignored. */
  dispatch(type, data = {}) {
    this.#queue.push({ ...data, type });
    if (this.#isRunning) return;
    this.#isRunning = true;
    try {
      while (this.#queue.length) {
        const event = this.#queue.shift();
        const next = TRANSITIONS[this.state][event.type];
        if (!next) continue;
        const previous = this.state;
        this.state = next;
        for (const listener of this.#listeners) listener({ state: next, previous, event });
      }
    } finally {
      this.#isRunning = false;
    }
  }
};

// src/common/camera.js
var Camera = class {
  /** Resolves to the stream, or null if the camera was refused or turned off. */
  ready = Promise.resolve(null);
  #app;
  #video;
  #isWanted = false;
  constructor(app2, video) {
    this.#app = app2;
    this.#video = video;
    app2.subscribe(({ state }) => {
      if (isCameraOn(state) === this.#isWanted) return;
      this.#isWanted = !this.#isWanted;
      if (this.#isWanted) this.ready = this.#open();
      else this.#close();
    });
  }
  async #open() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }
      });
      if (!this.#isWanted) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      stream.getVideoTracks()[0].onended = () => this.#app.dispatch("cameraLost", { reason: "camera_lost" });
      this.#video.srcObject = stream;
      return stream;
    } catch (error) {
      this.#app.dispatch("cameraLost", { reason: error.name });
      return null;
    }
  }
  #close() {
    this.#video.srcObject = null;
    void this.ready.then((stream) => stream?.getTracks().forEach((track) => track.stop()));
  }
};

// src/common/prompt.js
function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, " ").replace(/"/g, "'");
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ""}] ${text}`;
}

// src/chrome-extension/sites.js
var ANY_TEXTBOX = '[contenteditable="true"][role="textbox"]';
var SITES = [
  { name: "Claude", origin: "https://claude.ai", inputs: ['.ProseMirror[contenteditable="true"]', ANY_TEXTBOX] },
  { name: "ChatGPT", origin: "https://chatgpt.com", inputs: ["#prompt-textarea", "#mobile-composer-prompt", '.ProseMirror[contenteditable="true"]', ANY_TEXTBOX, 'textarea[name="prompt"]'] },
  { name: "Gemini", origin: "https://gemini.google.com", inputs: ['rich-textarea .ql-editor[contenteditable="true"]', ANY_TEXTBOX] }
];
function siteFor(url) {
  const origin = URL.canParse(url) ? new URL(url).origin : "";
  return SITES.find((site2) => site2.origin === origin) ?? null;
}

// src/chrome-extension/panel.js
var $ = (id) => document.getElementById(id);
var say = (text) => {
  $("message").textContent = text;
};
var tabId = Number(new URLSearchParams(location.search).get("tab"));
var site = siteFor((await chrome.tabs.get(tabId)).url);
$("site").textContent = `Sending to: ${site?.name ?? "nothing"}`;
var app = new App();
new Camera(app, $("video"));
$("controls").append(
  toggleButton(app, { id: "camera-button", icon: "camera", name: "Camera", press: "camera", isOn: isCameraOn })
);
app.subscribe(({ state }) => {
  $("camera").dataset.state = state;
  $("status").textContent = isCameraOn(state) ? "Camera is on" : "Camera is off";
});
var CAMERA_ERRORS = {
  NotFoundError: "No camera was found.",
  NotReadableError: "Another app is using the camera. Close it, then try again.",
  camera_lost: "The camera was disconnected."
};
var permission = await navigator.permissions.query({ name: "camera" });
var isAsking = false;
app.subscribe(({ event }) => {
  if (event.type === "camera") say("");
  if (event.type !== "cameraLost") return;
  if (event.reason !== "NotAllowedError") return say(CAMERA_ERRORS[event.reason] ?? `Camera problem: ${event.reason}`);
  if (permission.state === "denied") {
    return say('Camera access is blocked. Right-click the Handshell icon, choose "View web permissions", and allow the camera.');
  }
  isAsking = true;
  say("Allow the camera in the new tab.");
  void chrome.tabs.create({ url: "permission.html", openerTabId: tabId });
});
function followVisibility() {
  if (document.hidden) {
    if (isCameraOn(app.state)) app.dispatch("camera");
  } else if (isAsking && permission.state === "granted") {
    isAsking = false;
    if (!isCameraOn(app.state)) app.dispatch("camera");
  }
}
document.addEventListener("visibilitychange", followVisibility);
permission.addEventListener("change", followVisibility);
var INSERT_ERRORS = {
  unsupported_page: "This page isn't a supported chat.",
  reload_page: "Reload the chat page, then try again.",
  no_chat_box: "Handshell couldn't find the chat box on this page.",
  not_inserted: "The text may not have gone in correctly. Check the chat box."
};
$("message-form").onsubmit = async (e) => {
  e.preventDefault();
  const text = mark({ text: $("text").value.trim() });
  const { ok, error } = await chrome.runtime.sendMessage({ type: "insert", tabId, text });
  say(ok ? "Added to the chat box. Press Send there when you are ready." : INSERT_ERRORS[error] ?? "Something went wrong. Try again.");
};
