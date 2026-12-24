// src/common/log.js
var MAX_ENTRIES = 2e4;
var entries = [];
function record(source, detail) {
  entries.push({ ms: Math.round(performance.now()), source, ...detail });
  if (entries.length > MAX_ENTRIES) entries.shift();
}
function recordSignSpeak({ type, item_id, text, state, reason, queue_position, confidence, usage, error, preroll_frames, status, frames, attempt }, source = "sign-speak") {
  record(source, {
    type,
    item_id,
    text,
    state,
    reason,
    queue_position,
    confidence,
    usage,
    preroll_frames,
    status,
    frames,
    attempt,
    error: error && { code: error.code, message: error.message }
  });
}
function save(name, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1e3);
}
var saveLog = () => save("handshell-log.txt", entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");

// src/common/prompt.js
var MIX_UPS = [
  ["insect", "a software bug"],
  ["restaurant", "a menu in the product"]
];
var OPENING = "Handshell is ready to translate ASL signing into English text.";
var RULES = `${OPENING} Messages marked "[Signed in ASL]" are machine translations of signing. They often read as fluent English and are still wrong, so work out the intent from the conversation and project before taking the words literally.

Common errors, as meant -> received:
- Requests and questions become statements or trail off: "Start the AI test" -> "The AI test begins". "Please tell me how to say 'What's your name?' in French" -> "Please tell me, I'm French, and your name is..."
- Roles and objects swap: "Please explain the last change to me" -> "One last change, please, let me explain". "Add a search box to the homepage" -> "Home pages are added to the search screen".
- One word is wrong but believable: "settings page" -> "editing page". "Undo that" -> "Let go of that".
- Words drop out: "where this function is used" -> "where functions are used".
- Fingerspelled names become common words.
- When the topic is software, an everyday sense replaces the technical one: ${MIX_UPS.map(([says, means]) => `"${says}" may mean ${means}`).join(", ")}.

How to respond:
- Work your interpretation into the start of the reply, so a mistake is easy to spot, such as "This project has 29 files."
- Match unclear words and names to the closest thing in the conversation or project.
- If two readings would lead to different answers, ask one short question. Confirm before doing anything hard to undo.
- Do not comment on the person's English or signing. Reply in plain English.`;
var INTRO = `${RULES}
- "[Signed in ASL. Could also be: ...]" adds a second translation of the same signing. Either, both or neither may be right.`;
var INTRO_LINE = RULES.replace(/\s*\n+(- )?/g, " ");

// src/common/reasons.js
var BUSY = "Sign-Speak is busy. Try again in a few minutes.";
var REASONS = {
  invalid_invite: "That invite code is not right. Check it and try again.",
  invites_unavailable: "Invite codes are not set up on this server yet.",
  too_many_attempts: "Too many sessions started. Wait a while, then try again.",
  server_unreachable: "Handshell could not reach its server. Check your internet connection, then try again.",
  network_failed: "The network request failed. Check your internet connection, then try again.",
  no_access: "Enter your invite code or API key to continue.",
  invalid_api_key: "Sign-Speak did not accept that API key. Check that you copied all of it.",
  rate_limited: "Sign-Speak is refusing requests from this computer for now, after too many tries. Wait a few minutes, then try again.",
  sign_speak_timeout: "Sign-Speak is not answering. Try again in a minute.",
  wrong_key_type: "That is not the right kind of key. Use one that starts with s8k_sk_.",
  insufficient_credits: "The Sign-Speak account is out of credits.",
  quota_exceeded: "The Sign-Speak account has reached its limit.",
  too_many_waiting: BUSY,
  waiting_timeout: BUSY,
  overloaded: BUSY,
  connection_lost: "The connection to Sign-Speak was lost. Turn signing on to reconnect.",
  idle: "Signing turned off after 5 minutes without any signing.",
  connect_timeout: "Handshell could not connect to Sign-Speak after several tries. It may not be answering right now. Wait a minute, then turn signing on again. If that does not help, check your internet connection.",
  camera_timeout: "The camera is not sending any video. Close other apps that use it, then try again.",
  camera_lost: "The camera was disconnected.",
  NotAllowedError: "Camera access is blocked. Allow it in your browser settings, then try again.",
  NotFoundError: "No camera was found.",
  NotReadableError: "Another app is using the camera. Close it, then try again."
};
var ACCESS_REASONS = ["invalid_invite", "no_access", "invalid_api_key", "wrong_key_type"];
var explain = (reason, next = "Turn signing on to try again.") => REASONS[reason] ?? `Something went wrong (${reason}). ${next}`;
var isAccessProblem = (reason) => ACCESS_REASONS.includes(reason);

// src/common/compare.js
var plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
var isSame = (a, b) => plain(a) === plain(b);

// src/common/review.js
var join = (...parts) => parts.map((part) => part.trim()).filter(Boolean).join(" ");
var TICK_MS = 100;
var SENT_MS = 600;
var Review = class {
  #timer = null;
  #endsAt = 0;
  constructor({ seconds = 3, onChange = () => {
  }, onSend = () => {
  } } = {}) {
    Object.assign(this, { seconds, onChange, onSend });
    this.phase = "idle";
    this.text = "";
    this.live = "";
    this.reading = "";
    this.left = 0;
    this.isEditing = false;
  }
  /** The live version, if it says something different. */
  get other() {
    return isSame(this.text, this.reading) ? "" : this.reading;
  }
  #set(phase) {
    this.phase = phase;
    this.onChange(this);
  }
  #stopTimer() {
    clearTimeout(this.#timer);
    this.#timer = null;
  }
  /** Signing is under way. `live` is the translation so far, if there is one. */
  signing(live = "") {
    this.#stopTimer();
    this.live = live || this.live;
    this.#set("signing");
  }
  done(text, live = "") {
    this.#stopTimer();
    this.live = "";
    if (text.trim()) this.reading = join(this.reading, live.trim() ? live : text);
    this.text = join(this.text, text);
    if (!this.text) return this.#set("idle");
    if (this.isEditing) return this.#set("paused");
    this.left = this.seconds;
    this.#endsAt = Date.now() + this.seconds * 1e3;
    this.#set("countdown");
    this.#tick();
  }
  // Reads the clock, because browsers slow down timers in covered windows.
  #tick() {
    this.#timer = setTimeout(() => {
      this.left = Math.max(0, (this.#endsAt - Date.now()) / 1e3);
      if (!this.left) return this.send();
      this.onChange(this);
      this.#tick();
    }, TICK_MS);
  }
  /** Signing was turned off: drop unfinished signing, and wait for the person. */
  hold() {
    if (this.phase === "signing") this.done("");
    if (this.phase === "countdown") this.edit(this.text);
  }
  edit(text) {
    this.#stopTimer();
    this.isEditing = true;
    if (text !== this.text) this.reading = text;
    this.text = text;
    this.#set("paused");
  }
  send() {
    const text = this.text.trim();
    if (!text || this.phase === "signing") return;
    const { other } = this;
    this.#reset("sent");
    this.#timer = setTimeout(() => this.#set("idle"), SENT_MS);
    this.onSend(text, other);
  }
  cancel() {
    this.#reset();
  }
  #reset(phase = "idle") {
    this.#stopTimer();
    Object.assign(this, { text: "", live: "", reading: "", left: 0, isEditing: false });
    this.#set(phase);
  }
};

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
  starting: { ...whileSigningIsOn, step: "starting", reconnecting: "starting", queued: "waiting", ready: "listening" },
  waiting: { ...whileSigningIsOn, reconnecting: "starting", ready: "listening" },
  listening: { ...whileSigningIsOn, reconnecting: "starting", signs: "reading", translated: "listening" },
  reading: { ...whileSigningIsOn, reconnecting: "starting", signs: "reading", translated: "listening" }
};
var isCameraOn = (state) => state !== "off";
var isSigningOn = (state) => state !== "off" && state !== "preview";
var isConnected = (state) => state === "listening" || state === "reading";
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

// src/common/review-box.js
var $ = (id) => document.getElementById(id);
function startReviewBox({ app: app2, say: say2, action, describeOther, send }) {
  const review = new Review({
    seconds: Number(localStorage.getItem("seconds") ?? 3),
    onChange: draw,
    onSend: deliver
  });
  app2.subscribe(({ state, event }) => {
    if (event.type === "signs") review.signing(event.text);
    if (event.type === "reconnecting" && review.phase === "signing") review.done("");
    if (event.type === "translated") review.done(event.text, event.live);
    if (!isSigningOn(state)) review.hold();
  });
  const NOTES = {
    countdown: (left) => `${action()} in ${left}. Sign again to add more.`,
    paused: () => "Paused. Continue when you are ready.",
    sent: () => `${action()}...`
  };
  function draw() {
    const { phase, text, live, left, seconds } = review;
    const shown = [text, live].filter(Boolean).join(" ");
    if ($("text").value !== shown) $("text").value = shown;
    $("text").readOnly = phase === "signing";
    $("review").hidden = !(phase in NOTES);
    $("cancel").disabled = $("send").disabled = phase === "sent";
    $("bar").value = phase === "countdown" ? left / seconds : 0;
    $("other").hidden = !describeOther || !review.other || phase === "signing";
    $("other").textContent = describeOther?.(review.other) ?? "";
    const note = NOTES[phase]?.(Math.ceil(left)) ?? "";
    if ($("countdown").textContent !== note) $("countdown").textContent = note;
  }
  async function deliver(text, other) {
    say2(`${action()}...`);
    try {
      await send(text, other);
    } catch (error) {
      review.edit([text, review.text].filter(Boolean).join(" "));
      say2(error.message);
    }
  }
  $("text").onfocus = () => {
    if (review.phase === "countdown") review.hold();
  };
  $("text").oninput = () => review.edit($("text").value);
  for (const button of [$("cancel"), $("send")]) {
    button.onpointerdown = () => review.hold();
    button.onkeydown = (e) => {
      if (e.key === " ") review.hold();
    };
  }
  $("cancel").onclick = () => {
    review.cancel();
    say2("Message canceled.");
  };
  $("send").onclick = () => review.send();
  $("review-setting").hidden = false;
  $("seconds").value = String(review.seconds);
  $("seconds").onchange = () => {
    review.seconds = Number($("seconds").value);
    localStorage.setItem("seconds", $("seconds").value);
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("review").hidden) $("cancel").click();
  });
}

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

// src/common/camera.js
var OPEN_MS = 8e3;
var VIDEO = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
var stop = (stream) => stream?.getTracks().forEach((track) => track.stop());
async function openCamera() {
  const opening = navigator.mediaDevices.getUserMedia({ video: VIDEO });
  const permission2 = await navigator.permissions?.query({ name: "camera" }).catch(() => null);
  if (permission2?.state !== "granted") return opening;
  let timer;
  const tooLong = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(), { name: "camera_timeout" })), OPEN_MS);
  });
  try {
    return await Promise.race([opening, tooLong]);
  } catch (error) {
    opening.then(stop, () => {
    });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
var Camera = class {
  /** Resolves to the stream, or null if the camera was refused or turned off. */
  ready = Promise.resolve(null);
  #app;
  #video;
  #isWanted = false;
  #turn = null;
  #stream = null;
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
    const turn = this.#turn = {};
    const isCurrent = () => this.#turn === turn;
    try {
      const stream = await openCamera();
      if (!isCurrent()) {
        stop(stream);
        return null;
      }
      stream.getVideoTracks()[0].onended = () => {
        if (isCurrent()) this.#app.dispatch("cameraLost", { reason: "camera_lost" });
      };
      this.#video.srcObject = this.#stream = stream;
      return stream;
    } catch (error) {
      if (isCurrent()) this.#app.dispatch("cameraLost", { reason: error.name });
      return null;
    }
  }
  #close() {
    this.#turn = null;
    this.#video.srcObject = null;
    stop(this.#stream);
    this.#stream = null;
  }
};

// src/common/session-config.js
var API = "https://api.sign-speak.com/v1";
var FPS = 30;
var MODELS = [
  { id: "iris.5.glimpse", name: "Glimpse", note: "live text only", isDisabled: true },
  { id: "iris.5.glance", name: "Glance", note: "default, fastest" },
  { id: "iris.5.view", name: "View", note: "a little slower" },
  { id: "iris.5.gaze", name: "Gaze", note: "slowest, best for long messages" }
];
var DEFAULT_MODEL = "iris.5.glance";
var isUsableModel = (id) => MODELS.some((model) => model.id === id && !model.isDisabled);

// src/common/mint.js
var isTemporary = (error) => ["network_failed", "sign_speak_timeout"].includes(error.message);

// src/common/signspeak.js
var SignSpeak = class {
  #pc = null;
  #events = null;
  #callUrl = null;
  #secret = null;
  #candidates = [];
  #trickling = Promise.resolve();
  #isClosed = false;
  constructor({ stream, onEvent, onClose, log = () => {
  } }) {
    Object.assign(this, { stream, onEvent, onClose, log });
  }
  async open({ client_secret, ice_servers }) {
    this.#secret = client_secret.value;
    const pc = this.#pc = new RTCPeerConnection({ iceServers: ice_servers ?? [] });
    this.#events = pc.createDataChannel("sign-speak-events");
    this.#events.onmessage = (e) => this.#receive(e.data);
    this.#events.onclose = () => this.close("connection_lost");
    pc.onconnectionstatechange = () => {
      this.log({ type: "connection", state: pc.connectionState });
      if (pc.connectionState === "failed") this.close("connection_lost");
    };
    pc.onicecandidate = ({ candidate }) => {
      this.#candidates.push(candidate);
      this.#trickle();
    };
    pc.addTransceiver("audio");
    pc.addTrack(this.stream.getVideoTracks()[0], this.stream);
    await pc.setLocalDescription(await pc.createOffer());
    const response = await fetch(`${API}/realtime/calls`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.#secret}`, "Content-Type": "application/sdp" },
      body: pc.localDescription.sdp
    });
    this.log({ type: "call", status: response.status });
    if (response.status !== 201) {
      const { error } = await response.json().catch(() => ({}));
      throw new Error(error?.code ?? `call_failed_${response.status}`);
    }
    this.#callUrl = new URL(response.headers.get("Location"), API);
    const answer = await response.text();
    if (this.#isClosed) return this.#hangUp();
    await pc.setRemoteDescription({ type: "answer", sdp: answer });
    this.#trickle();
  }
  #receive(data) {
    const event = JSON.parse(data);
    this.onEvent(event);
    if (event.type === "error" && event.fatal) this.close(event.error?.code ?? "session_ended");
    if (event.type === "session.ended") this.close(event.reason);
  }
  // Sends new network candidates as an SDP fragment (RFC 8840).
  #trickle() {
    if (!this.#callUrl || !this.#candidates.length) return;
    const byMid = /* @__PURE__ */ new Map();
    let isLast = false;
    for (const c of this.#candidates.splice(0)) {
      if (!c?.candidate) isLast = true;
      else byMid.set(c.sdpMid, [...byMid.get(c.sdpMid) ?? [], `a=${c.candidate}`]);
    }
    const lines = [];
    for (const [mid, candidates] of byMid) {
      const kind = this.#pc.getTransceivers().find((t) => t.mid === mid)?.receiver.track.kind ?? "audio";
      lines.push(`m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...candidates);
    }
    if (isLast) lines.push("a=end-of-candidates");
    const body = lines.join("\r\n") + "\r\n";
    this.#trickling = this.#trickling.then(() => this.#sendCandidates(body));
  }
  async #sendCandidates(body, isRetry = false) {
    if (this.#isClosed) return;
    const response = await fetch(this.#callUrl, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${this.#secret}`,
        "Content-Type": "application/trickle-ice-sdpfrag"
      },
      body,
      signal: AbortSignal.timeout(5e3)
    }).catch(() => null);
    if (response?.ok || this.#isClosed) return;
    this.log({ type: "candidates_refused", status: response?.status ?? 0 });
    if (!isRetry) await this.#sendCandidates(body, true);
  }
  /** How many video frames have gone out, or null if that isn't known. */
  async framesSent() {
    const stats = await this.#pc?.getStats?.().catch(() => null);
    for (const item of stats?.values() ?? []) {
      if (item.type === "outbound-rtp" && item.kind === "video") return item.framesSent ?? null;
    }
    return null;
  }
  send(type, fields = {}) {
    if (this.#events?.readyState !== "open") return;
    this.#events.send(JSON.stringify({ ...fields, type, event_id: crypto.randomUUID() }));
  }
  #hangUp() {
    if (!this.#callUrl) return;
    fetch(this.#callUrl, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${this.#secret}` },
      keepalive: true
    }).catch(() => {
    });
  }
  close(reason = "closed") {
    if (this.#isClosed) return;
    this.#isClosed = true;
    this.#hangUp();
    this.#pc?.close();
    this.onClose(reason);
  }
};

// src/common/session.js
var QUEUE_NOTICE_MS = 8e3;
var NO_RESULT_MS = 1e4;
var IDLE_MS = 5 * 6e4;
var CONNECT_MS = 8e3;
var ADMIT_MS = 15e3;
var MAX_TRIES = 3;
var VIDEO_CHECK_MS = 2e3;
var MAX_STILL_CHECKS = 3;
var PREROLL_MS = 2500;
var FALSE_START = /^\s*captioned by(\s+asl\S*)?\W*$/i;
var clean = (text) => FALSE_START.test(text) ? "" : text;
var Session = class {
  #app;
  #camera;
  #mint;
  #log;
  #pauseMs;
  #connect;
  #run = null;
  constructor(app2, { camera, mint, log, pauseMs, connect = (options) => new SignSpeak(options) }) {
    this.#app = app2;
    this.#camera = camera;
    this.#mint = mint;
    this.#log = log;
    this.#pauseMs = pauseMs;
    this.#connect = connect;
    app2.subscribe(({ state }) => {
      if (isSigningOn(state) && !this.#run) void this.#start();
      if (!isSigningOn(state) && this.#run) this.#stop();
    });
  }
  async #start() {
    const run = this.#run = { timers: {}, attempt: 1, triesLeft: MAX_TRIES, stream: null, connection: null };
    this.#app.dispatch("step", { step: "camera" });
    run.stream = await this.#camera.ready;
    if (run.stream && this.#run === run) await this.#open(run);
  }
  async #open(run) {
    const { attempt, stream } = run;
    const isCurrent = () => this.#run === run && run.attempt === attempt;
    run.triesLeft -= 1;
    Object.assign(run, { isReady: false, isOpen: false, hasPreroll: true, stoppedAt: 0, live: "", frames: 0, stillChecks: 0 });
    try {
      this.#app.dispatch("step", { step: "secret" });
      const secret = await this.#mint();
      if (!isCurrent()) return;
      this.#app.dispatch("step", { step: "connect" });
      this.#timer(run, "connect", CONNECT_MS, () => this.#retry(run, "no_answer"));
      run.connection = this.#connect({
        stream,
        log: (detail) => this.#log({ ...detail, attempt }, "connection"),
        onEvent: (event) => {
          if (isCurrent()) this.#receive(run, event);
        },
        onClose: (reason) => {
          if (!isCurrent()) return;
          if (reason === "connection_lost" && !run.isReady) return this.#retry(run, reason);
          this.#app.dispatch("sessionLost", { reason });
        }
      });
      await run.connection.open(secret);
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof TypeError || isTemporary(error)) return this.#retry(run, error.message);
      this.#app.dispatch("sessionLost", { reason: error.message });
    }
  }
  /** Drops this connection and opens a new one, a few times at most. */
  #retry(run, reason) {
    this.#log({ type: "retry", reason, attempt: run.attempt }, "connection");
    if (!run.triesLeft) return this.#app.dispatch("sessionLost", { reason: "connect_timeout" });
    const old = run.connection;
    this.#clear(run);
    run.connection = null;
    run.attempt += 1;
    old?.close();
    this.#app.dispatch("reconnecting");
    if (this.#run === run) void this.#open(run);
  }
  /** Sometimes a connection is ready but carries no video, so nothing is read. */
  #watchVideo(run, connection) {
    this.#timer(run, "video", VIDEO_CHECK_MS, async () => {
      const frames = await connection.framesSent();
      if (this.#run !== run || run.connection !== connection) return;
      if (frames !== null && frames <= run.frames) {
        run.stillChecks += 1;
        const isMuted = !!run.stream.getVideoTracks()[0]?.muted;
        this.#log({ type: "no_new_frames", frames, state: isMuted ? "camera_muted" : "camera_ok" }, "connection");
        if (run.stillChecks >= MAX_STILL_CHECKS) {
          return isMuted ? this.#app.dispatch("cameraLost", { reason: "camera_timeout" }) : this.#retry(run, "no_video");
        }
      } else if (frames !== null) {
        if (!run.frames) this.#log({ type: "video_flowing", frames }, "connection");
        Object.assign(run, { frames, stillChecks: 0, triesLeft: MAX_TRIES });
      }
      this.#watchVideo(run, connection);
    });
  }
  #clear(run) {
    Object.values(run.timers).forEach(clearTimeout);
    run.timers = {};
  }
  #stop() {
    const run = this.#run;
    this.#run = null;
    this.#clear(run);
    run.connection?.close();
  }
  #timer(run, name, ms, action) {
    clearTimeout(run.timers[name]);
    run.timers[name] = setTimeout(action, ms);
  }
  // Activity detection is billed for every connected minute.
  #rest(run) {
    this.#timer(run, "idle", IDLE_MS, () => this.#app.dispatch("sessionLost", { reason: "idle" }));
  }
  #receive(run, event) {
    this.#log(event);
    switch (event.type) {
      case "session.created":
        return this.#timer(run, "connect", ADMIT_MS, () => this.#retry(run, "not_admitted"));
      case "session.waiting":
        clearTimeout(run.timers.connect);
        if (!run.timers.queue) {
          this.#timer(run, "queue", QUEUE_NOTICE_MS, () => this.#app.dispatch("queued"));
        }
        return;
      case "session.admitted":
        clearTimeout(run.timers.queue);
        clearTimeout(run.timers.connect);
        run.isReady = true;
        run.stoppedAt = performance.now();
        this.#watchVideo(run, run.connection);
        return this.#app.dispatch("ready");
      case "error":
        if (event.error?.code === "invalid_parameter" && run.isOpen && run.hasPreroll) {
          run.hasPreroll = false;
          this.#send(run, "slr.start");
        }
        return;
      case "sign_activity_detection.activity":
        return event.state === "signing" ? this.#begin(run) : this.#pause(run);
      case "slr.transcript.delta":
        run.live = clean(event.text);
        return this.#signs(run, run.live);
      case "slr.transcript.done":
        clearTimeout(run.timers.result);
        this.#rest(run);
        this.#app.dispatch("translated", { text: clean(event.text), live: run.live });
        run.live = "";
        if (run.isOpen) this.#app.dispatch("signs");
    }
  }
  #send(run, type, fields) {
    this.#log({ type, ...fields }, "sent");
    run.connection.send(type, fields);
  }
  #begin(run) {
    clearTimeout(run.timers.pause);
    if (!run.isOpen) {
      run.isOpen = true;
      const ms = Math.min(PREROLL_MS, performance.now() - run.stoppedAt);
      const preroll_frames = Math.round(ms * FPS / 1e3);
      this.#send(run, "slr.start", run.hasPreroll ? { preroll_frames } : {});
    }
    this.#signs(run);
  }
  /** Hands stopped. Keep reading for a moment, in case it's only a pause. */
  #pause(run) {
    if (!run.isOpen) return;
    this.#timer(run, "pause", this.#pauseMs(), () => {
      run.isOpen = false;
      run.stoppedAt = performance.now();
      this.#send(run, "slr.stop");
      this.#awaitResult(run);
    });
  }
  #signs(run, text = "") {
    clearTimeout(run.timers.result);
    this.#rest(run);
    this.#app.dispatch("signs", { text });
  }
  // Some movement isn't signing, and gets no translation.
  #awaitResult(run) {
    if (this.#app.state !== "reading") return;
    this.#timer(run, "result", NO_RESULT_MS, () => this.#app.dispatch("translated", { text: "" }));
  }
};

// src/common/studio.js
var $2 = (id) => document.getElementById(id);
var LABELS = {
  off: "Camera is off",
  preview: "Signing is off",
  starting: "Getting ready...",
  waiting: "Waiting for a free slot...",
  listening: "Ready for signing",
  reading: "Reading your signing..."
};
var STEPS = {
  camera: "Starting the camera...",
  secret: "Contacting the server...",
  connect: "Connecting to Sign-Speak..."
};
var SLOW_MS = 5e3;
var SLOW_SERVER = "The Handshell server may be waking up. This can take a minute.";
var SLOW_SIGN_SPEAK = "Sign-Speak is taking longer than usual to answer.";
function remember(select, name, fallback) {
  select.value = localStorage.getItem(name) ?? fallback;
  if (!select.value) select.value = fallback;
  select.addEventListener("change", () => localStorage.setItem(name, select.value));
}
function startStudio({ mint, usesKey: usesKey2, onAccessProblem, explainFirst = () => void 0 }) {
  const app2 = new App();
  const say2 = (text) => {
    $2("message").textContent = text;
  };
  app2.subscribe(({ state, previous, event }) => {
    record("app", { event: event.type, state: `${previous} > ${state}`, step: event.step, reason: event.reason });
  });
  for (const { id, name, note, isDisabled } of MODELS) {
    const option = new Option(`${name} (${note})`, id);
    option.disabled = !!isDisabled;
    $2("model").append(option);
  }
  remember($2("model"), "model", DEFAULT_MODEL);
  if (!isUsableModel($2("model").value)) $2("model").value = DEFAULT_MODEL;
  $2("model").addEventListener("change", () => {
    if (isSigningOn(app2.state)) say2("Turn signing off and on to use the new model.");
  });
  remember($2("pause"), "pause", "1000");
  const camera = new Camera(app2, $2("video"));
  new Session(app2, {
    camera,
    mint: () => {
      record("app", { model: $2("model").value });
      return mint($2("model").value);
    },
    log: recordSignSpeak,
    pauseMs: () => Number($2("pause").value)
  });
  $2("controls").append(
    toggleButton(app2, { id: "camera-button", icon: "camera", name: "Camera", press: "camera", isOn: isCameraOn }),
    toggleButton(app2, { id: "hand-button", icon: "hand", name: "Signing", press: "hand", isOn: isSigningOn })
  );
  let slow;
  let isNoticeShown = false;
  const notice = (text) => {
    isNoticeShown = true;
    say2(text);
  };
  app2.subscribe(({ state, event }) => {
    clearTimeout(slow);
    const isOurServer = event.step === "secret" && !usesKey2();
    const step = event.step === "secret" && !isOurServer ? "connect" : event.step;
    $2("status").textContent = event.type === "step" && STEPS[step] || LABELS[state];
    if (event.type === "reconnecting") notice("That took too long. Trying again...");
    if (event.step === "connect" && $2("message").textContent === SLOW_SERVER) say2("");
    if (event.type === "ready" && isNoticeShown) {
      isNoticeShown = false;
      say2("");
    }
    if (event.step === "secret" || event.step === "connect") {
      slow = setTimeout(() => notice(isOurServer ? SLOW_SERVER : SLOW_SIGN_SPEAK), SLOW_MS);
    }
  });
  app2.subscribe(({ state }) => {
    $2("camera").dataset.state = state;
    $2("text").classList.toggle("off", !isSigningOn(state));
    document.title = `${isConnected(state) ? "Signing ON" : "Signing off"} - Handshell`;
  });
  app2.subscribe(({ state, previous, event }) => {
    if (event.reason) {
      say2(explainFirst(event, previous) ?? explain(event.reason));
      if (isAccessProblem(event.reason)) onAccessProblem(event.reason);
    } else if (previous === "reading" && !isSigningOn(state)) {
      say2("Signing turned off. Unfinished signing was dropped.");
    } else if (event.type === "hand" || event.type === "camera") {
      say2("");
    }
  });
  $2("save-log").onclick = saveLog;
  document.addEventListener("keydown", (e) => {
    if (e.key !== " " || e.repeat || $2("studio").hidden) return;
    if (e.target.closest("input, select, button, summary, textarea:not([readonly])")) return;
    e.preventDefault();
    app2.dispatch("hand");
  });
  const turnOff2 = () => {
    if (isCameraOn(app2.state)) app2.dispatch("camera");
  };
  window.addEventListener("pagehide", turnOff2);
  return { app: app2, say: say2, turnOff: turnOff2 };
}
function startSetup({ useInvite, useKey, forget, turnOff: turnOff2 }) {
  const show = (hasAccess, message = "") => {
    $2("setup").hidden = hasAccess;
    $2("studio").hidden = !hasAccess;
    $2("setup-message").textContent = message;
  };
  const onSubmit = (form, input, use, slowNotice) => {
    $2(form).onsubmit = async (e) => {
      e.preventDefault();
      const value = $2(input).value.trim();
      if (!value) return;
      const buttons = $2("setup").querySelectorAll("button");
      const slow = setTimeout(() => show(false, `Still checking. ${slowNotice}`), SLOW_MS);
      show(false, "Checking...");
      for (const button of buttons) button.disabled = true;
      try {
        await use(value);
        $2(input).value = "";
        show(true);
      } catch (error) {
        show(false, explain(error.message, "Try again."));
        $2(input).focus();
      } finally {
        clearTimeout(slow);
        for (const button of buttons) button.disabled = false;
      }
    };
  };
  onSubmit("invite-form", "invite", useInvite, SLOW_SERVER);
  onSubmit("key-form", "key", useKey, SLOW_SIGN_SPEAK);
  const reset = async (message = "") => {
    turnOff2();
    await forget();
    show(false, message);
  };
  $2("forget").onclick = () => reset();
  return { show, reset };
}

// src/chrome-extension/introduced.js
var NAME = "introduced";
var MAX_CHATS = 300;
function chatId(url) {
  const { origin, pathname } = new URL(url);
  return /\/[0-9a-f-]{12,}\/?$/i.test(pathname) ? origin + pathname.replace(/\/$/, "") : null;
}
var Introduced = class {
  #storage;
  #chats;
  #last = null;
  #isNewChatDone = false;
  constructor(storage = localStorage) {
    this.#storage = storage;
    this.#chats = new Set(JSON.parse(storage.getItem(NAME) ?? "[]"));
  }
  /** Call when the tab's address may have changed. */
  follow(url) {
    if (url === this.#last) return;
    const isFromNewChat = this.#last && !chatId(this.#last);
    this.#last = url;
    if (isFromNewChat && this.#isNewChatDone && chatId(url)) this.add();
    this.#isNewChatDone = false;
  }
  has() {
    return chatId(this.#last) ? this.#chats.has(chatId(this.#last)) : this.#isNewChatDone;
  }
  add() {
    const id = chatId(this.#last);
    if (!id) {
      this.#isNewChatDone = true;
      return;
    }
    this.#chats.delete(id);
    this.#chats.add(id);
    this.#storage.setItem(NAME, JSON.stringify([...this.#chats].slice(-MAX_CHATS)));
  }
};

// src/chrome-extension/sites.js
var ANY_TEXTBOX = '[contenteditable="true"][role="textbox"]';
var SITES = [
  { name: "Claude", origin: "https://claude.ai", inputs: ['.ProseMirror[contenteditable="true"]', ANY_TEXTBOX] },
  { name: "ChatGPT", origin: "https://chatgpt.com", inputs: ["#prompt-textarea", "#mobile-composer-prompt", '.ProseMirror[contenteditable="true"]', ANY_TEXTBOX, 'textarea[name="prompt"]'] },
  { name: "Gemini", origin: "https://gemini.google.com", inputs: ['rich-textarea .ql-editor[contenteditable="true"]', ANY_TEXTBOX] }
];
function siteFor(url) {
  const origin = URL.canParse(url) ? new URL(url).origin : "";
  return SITES.find((site) => site.origin === origin) ?? null;
}

// src/chrome-extension/panel.js
var $3 = (id) => document.getElementById(id);
var tabId = Number(new URLSearchParams(location.search).get("tab"));
async function ask(type, data = {}) {
  const { error, ...result } = await chrome.runtime.sendMessage({ ...data, type, tabId });
  if (error) throw new Error(error);
  return result;
}
var permission = await navigator.permissions.query({ name: "camera" });
var resume = null;
function explainCamera(event, previous) {
  if (event.reason !== "NotAllowedError") return void 0;
  if (permission.state === "denied") {
    return `Camera access is blocked. Right-click the Handshell icon in Chrome's toolbar, choose "View web permissions", and allow the camera.`;
  }
  resume = isSigningOn(previous) ? "hand" : "camera";
  void chrome.tabs.create({ url: "permission.html", openerTabId: tabId });
  return "Allow the camera in the new tab.";
}
var usesKey = false;
var { app, say, turnOff } = startStudio({
  usesKey: () => usesKey,
  mint: async (model) => (await ask("mint", { model })).secret,
  onAccessProblem: (reason) => setup.reset(explain(reason)),
  explainFirst: explainCamera
});
var setup = startSetup({
  async useInvite(value) {
    await ask("useInvite", { value });
    usesKey = false;
  },
  async useKey(value) {
    await ask("useKey", { value });
    usesKey = true;
  },
  forget: () => ask("forget"),
  turnOff
});
var access = await ask("hasAccess");
usesKey = access.usesKey;
setup.show(access.hasAccess);
function followVisibility() {
  if (document.hidden) return turnOff();
  if (!resume || permission.state !== "granted") return;
  if (!isCameraOn(app.state)) app.dispatch(resume);
  resume = null;
}
document.addEventListener("visibilitychange", followVisibility);
permission.addEventListener("change", followVisibility);
var PAGE_ERRORS = {
  unsupported_page: "This page isn't a supported chat.",
  reload_page: "Reload the chat page, then try again.",
  no_chat_box: "Handshell couldn't find the chat box on this page.",
  not_inserted: "The text may not have gone in correctly. Check the chat box."
};
var askPage = (type, data) => ask(type, data).catch((error) => {
  throw new Error(PAGE_ERRORS[error.message] ?? "Something went wrong. Try again.");
});
var introduced = new Introduced();
var lastButton;
var isSending = () => $3("auto-send").checked;
$3("auto-send").checked = localStorage.getItem("auto-send") === "yes";
function showAutoSend() {
  $3("send").textContent = isSending() ? "Send now" : "Add now";
  $3("add-intro").textContent = isSending() ? "Send to chat" : "Put in chat";
}
$3("auto-send").onchange = () => {
  localStorage.setItem("auto-send", isSending() ? "yes" : "no");
  showAutoSend();
};
showAutoSend();
var NOT_SENT = {
  busy: "The assistant is still answering. Press Send in the chat when it is done.",
  had_text: "The chat box already had text, so nothing was sent. Check it, then press Send there.",
  not_sent: "Handshell couldn't press Send. Press it in the chat."
};
async function putInChat(type, name, data = {}) {
  await refresh();
  const { isSent, notSent } = await askPage(type, { ...data, withIntro: !introduced.has(), isSending: isSending() });
  record("chat", { type, state: isSent ? "sent" : notSent ?? "added" });
  say(isSent ? `${name} was sent.` : NOT_SENT[notSent] ?? `${name} is in the chat box. Press Send there when you are ready.`);
  void refresh();
}
startReviewBox({
  app,
  say,
  action: () => isSending() ? "Sending" : "Adding to the chat",
  send: (text) => putInChat("addSigned", "Your message", { text })
});
$3("intro").value = INTRO_LINE;
$3("close-intro").onclick = () => {
  introduced.add();
  $3("intro-card").hidden = true;
};
$3("add-intro").onclick = () => putInChat("addIntro", "The introduction").catch((error) => say(error.message));
async function refresh() {
  const url = (await chrome.tabs.get(tabId).catch(() => null))?.url;
  const site = siteFor(url);
  if (!site) return;
  introduced.follow(url);
  $3("site").textContent = `Sending to: ${site.name}`;
  document.querySelectorAll(".agent").forEach((e) => {
    e.textContent = site.name;
  });
  const page = await ask("look").catch(() => ({}));
  if (page.isIntroduced && (!page.isWaiting || !chatId(url))) introduced.add();
  $3("intro-card").hidden = !!page.isIntroduced || introduced.has();
  if (page.button !== lastButton) record("chat", { site: site.name, button: page.button });
  lastButton = page.button;
}
var later;
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id !== tabId || !(change.url || change.status === "complete")) return;
  void refresh();
  clearTimeout(later);
  later = setTimeout(refresh, 2e3);
});
await refresh();
