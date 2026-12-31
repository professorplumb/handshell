(() => {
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
  var squash = (text) => text.replace(/\s+/g, " ");
  var hasIntro = (text) => [OPENING, NOTE_TITLE].some((start) => squash(text).includes(start));
  var isMarked = (text) => squash(text).replace(squash(INTRO_NOTE), "").includes("[Signed in ASL");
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
    return SITES.find((site) => site.origin === origin) ?? null;
  }

  // src/chrome-extension/chat-box.js
  var isVisible = (element) => element.getClientRects().length > 0;
  function findInput() {
    for (const selector of siteFor(location.href)?.inputs ?? []) {
      const input = [...document.querySelectorAll(selector)].find(isVisible);
      if (input) return input;
    }
    return null;
  }
  var squash2 = (text) => text.replace(/\s+/g, " ").trim();
  var isPlain = (input) => input instanceof HTMLTextAreaElement;
  var read = (input) => squash2(isPlain(input) ? input.value : input.innerText);
  function moveCursorToEnd(input) {
    input.focus();
    if (isPlain(input)) return input.setSelectionRange(input.value.length, input.value.length);
    const selection = getSelection();
    selection.selectAllChildren(input);
    selection.collapseToEnd();
  }
  var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function waitFor(find, ms) {
    for (const end = Date.now() + ms; Date.now() < end; await wait(50)) {
      const found = find();
      if (found) return found;
    }
    return null;
  }
  var describe = (button) => [button.id, button.getAttribute("data-testid"), button.getAttribute("aria-label")].join(" ");
  function findButtons(input) {
    for (let box = input.parentElement, i = 0; box && box !== document.body && i < 14; box = box.parentElement, i++) {
      const buttons = [...box.querySelectorAll('button, [role="button"]')].filter(isVisible);
      const stop = buttons.find((button) => /\bstop\b/i.test(describe(button)));
      const send2 = buttons.find((button) => /\b(send|submit)\b/i.test(describe(button)) && !/feedback/i.test(describe(button))) ?? buttons.find((button) => button !== stop && button.matches('form [type="submit"]'));
      if (send2 || stop) return { send: send2, stop };
    }
    return {};
  }
  var isEnabled = (button) => !button.disabled && button.getAttribute("aria-disabled") !== "true";
  async function send(input) {
    const button = await waitFor(() => {
      const { send: send2 } = findButtons(input);
      return send2 && isEnabled(send2) ? send2 : null;
    }, 1500);
    if (!button && findButtons(input).stop) return { ok: true, notSent: "busy" };
    if (button) button.click();
    else input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }));
    const isSent = await waitFor(() => !input.isConnected || !read(input), 2500);
    return isSent ? { ok: true, isSent: true } : { ok: true, notSent: "not_sent" };
  }
  function insert(input, text) {
    if (text.includes("\n") && !isPlain(input)) {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      if (!input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }))) return;
      text = text.replace(/\s*\n\s*/g, " ");
    }
    document.execCommand("insertText", false, text);
  }
  async function add(compose2, isSending) {
    const input = findInput();
    if (!input) return { error: "no_chat_box" };
    const before = read(input);
    const text = compose2(before);
    if (!text) return { ok: true };
    moveCursorToEnd(input);
    insert(input, !before || text.startsWith("\n") ? text : ` ${text}`);
    if (!await waitFor(() => read(input) === squash2(`${before} ${text}`), 600)) return { error: "not_inserted" };
    if (!isSending) return { ok: true };
    return before ? { ok: true, notSent: "had_text" } : send(input);
  }
  function findIntro() {
    const input = findInput();
    const isWaiting = !!input && hasIntro(read(input));
    return { isWaiting, isIntroduced: isWaiting || hasIntro(squash2(document.body.innerText)) };
  }
  function compose(before, signed, needsIntro) {
    const text = squash2(signed);
    if (hasIntro(before)) return `

${mark({ text })}`;
    const message = isMarked(before) ? text : mark({ text });
    return needsIntro ? `${message}

${INTRO_NOTE}` : message;
  }
  var addSigned = (signed, { withIntro, isSending }) => add((before) => compose(before, signed, withIntro && !findIntro().isIntroduced), isSending);

  // src/common/icons.js
  var HANDSHELL_ICON = '<path d="M9.60 2.16 L12.48 7.20 C13.82 9.98 12 12.91 8.64 12.91 L3.17 13.15 A0.77 0.77 0 0 1 2.93 11.62 L5.95 10.75 L1.58 8.54 A0.77 0.77 0 0 1 2.06 7.10 L5.66 8.26 L2.35 5.33 A0.77 0.77 0 0 1 3.36 4.13 L7.20 6.67 L4.94 3.12 A0.77 0.77 0 0 1 6.29 2.30 L9.17 5.71 L8.02 2.59 A0.82 0.82 0 0 1 9.60 2.16 Z"/><path d="M10.03 14.78 L10.85 18.48 C11.42 21.02 13.44 22.13 15.60 22.13 C17.04 22.13 18 21.50 18.82 20.69 L22.75 16.85 A0.77 0.77 0 0 0 21.89 15.60 L19.20 16.94 L22.18 13.30 A0.82 0.82 0 0 0 20.88 12.24 L17.86 15.36 L19.97 11.33 A0.82 0.82 0 0 0 18.53 10.51 L15.79 14.40 L16.66 10.94 A0.82 0.82 0 0 0 15.07 10.51 L12.72 15.89 L11.52 14.35 A0.82 0.82 0 0 0 10.03 14.78 Z"/><path d="M13.44 3.41 Q18.82 3.98 20.21 8.64M14.02 5.66 Q17.14 6.29 18.10 8.78M2.02 15.02 Q3.26 19.68 7.92 20.40M4.08 15.02 Q5.18 17.76 8.26 18.29"/>';

  // src/chrome-extension/open-button.js
  var TAG = "handshell-button";
  var CHECK_MS = 400;
  var RETRY_MS = 5e3;
  var STYLE = `
  button {
    all: unset; box-sizing: border-box; display: grid; place-items: center;
    width: 100%; height: 100%; border-radius: inherit; cursor: pointer;
  }
  button:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
  svg { fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
`;
  function create(onPress) {
    const host = document.createElement(TAG);
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    const button = document.createElement("button");
    button.type = "button";
    button.title = "Sign with Handshell ASL";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${HANDSHELL_ICON}</svg>`;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.isTrusted) onPress();
    });
    root.append(button);
    return { host, svg: button.firstElementChild };
  }
  var isClear = (color) => color === "transparent" || /[,/]\s*0\)$/.test(color);
  function isSquare(button) {
    const { width, height } = button.getBoundingClientRect();
    return width >= 24 && width <= 56 && Math.abs(width - height) <= 4;
  }
  var isIconButton = (button) => isSquare(button) && isClear(getComputedStyle(button).backgroundColor);
  var NEAR_PX = 80;
  function isNear(button, input) {
    const [a, b] = [button, input].map((e) => e.getBoundingClientRect());
    return a.bottom > b.top - NEAR_PX && a.top < b.bottom + NEAR_PX && a.right > b.left - NEAR_PX * 2 && a.left < b.right + NEAR_PX * 3;
  }
  var findNeighbors = (input) => findGroup(input, isIconButton) ?? findGroup(input, isSquare) ?? { box: input, neighbors: [{ button: input, where: "above" }] };
  function findGroup(input, isWanted) {
    for (let box = input.parentElement, i = 0; box && box !== document.body && i < 14; box = box.parentElement, i++) {
      const buttons = [...box.querySelectorAll('button, [role="button"]')].filter((button) => isWanted(button) && isNear(button, input));
      if (!buttons.length) continue;
      const { left, width } = box.getBoundingClientRect();
      const isRight = (button) => button.getBoundingClientRect().left > left + width / 2;
      const right = buttons.filter(isRight);
      const others = buttons.filter((button) => !isRight(button)).reverse();
      return { box, neighbors: [...right.map((button) => ({ button, where: "before" })), ...others.map((button) => ({ button, where: "after" }))] };
    }
    return null;
  }
  var canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  function rgba(color) {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = "transparent";
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  }
  var brightness = ([r, g, b]) => (r * 299 + g * 587 + b * 114) / 1e3;
  function backgroundOf(element) {
    for (let e = element; e; e = e.parentElement) {
      const color = rgba(getComputedStyle(e).backgroundColor);
      if (color[3] > 128) return color;
    }
    return matchMedia("(prefers-color-scheme: dark)").matches ? [0, 0, 0, 255] : [255, 255, 255, 255];
  }
  function iconColor(icon, neighbor) {
    const shape = icon.querySelector?.("path, circle, rect, use") ?? icon;
    const { fill, stroke } = getComputedStyle(shape);
    const behind = brightness(backgroundOf(neighbor.parentElement));
    const isSeen = (color) => {
      const painted = rgba(color);
      return painted[3] > 100 && Math.abs(brightness(painted) - behind) > 60;
    };
    const colors = [getComputedStyle(icon).color, stroke, fill, getComputedStyle(neighbor).color];
    return colors.find((color) => color && color !== "none" && isSeen(color)) ?? (behind > 128 ? "#333" : "#eee");
  }
  function copyLook({ host, svg }, neighbor) {
    const rect = neighbor.getBoundingClientRect();
    const { width, height } = isSquare(neighbor) ? rect : { width: 32, height: 32 };
    const icon = neighbor.querySelector("svg, mat-icon, i") ?? neighbor;
    const size = icon === neighbor ? 20 : Math.min(24, Math.max(16, icon.getBoundingClientRect().width));
    Object.assign(host.style, {
      all: "initial",
      display: "inline-block",
      flex: "none",
      verticalAlign: "middle",
      width: `${width}px`,
      height: `${height}px`,
      borderRadius: isSquare(neighbor) ? getComputedStyle(neighbor).borderRadius : "8px",
      color: iconColor(icon, neighbor)
    });
    svg.style.width = svg.style.height = `${size + 4}px`;
  }
  var fits = (inner, outer) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
  var overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  function place(made, { box, neighbors }, input) {
    const height = box.getBoundingClientRect().height;
    for (const { button, where } of neighbors) {
      for (let node = button, i = 0; node !== box && i < 5; node = node.parentElement, i++) {
        const { display, flexDirection } = getComputedStyle(node.parentElement);
        if (!display.includes("flex") || flexDirection.startsWith("column")) continue;
        copyLook(made, button);
        node[where](made.host);
        const [ours, theirs, group, outer] = [made.host, button, made.host.parentElement, box].map((e) => e.getBoundingClientRect());
        const isRightPlace = Math.abs(ours.top + ours.height / 2 - theirs.top - theirs.height / 2) <= 3 && [group, outer].every((around) => [ours, theirs].every((inner) => fits(inner, around))) && !neighbors.some((other) => overlaps(ours, other.button.getBoundingClientRect())) && !overlaps(ours, input.getBoundingClientRect()) && Math.abs(box.getBoundingClientRect().height - height) <= 1;
        if (isRightPlace) return button;
        made.host.remove();
      }
    }
    return null;
  }
  var GAP_PX = 4;
  function float({ host }, { box, neighbors: [{ button, where }] }, input) {
    if (getComputedStyle(box).position === "static") box.style.position = "relative";
    const outer = box.getBoundingClientRect();
    const beside = button.getBoundingClientRect();
    const { borderLeftWidth, borderRightWidth, borderBottomWidth } = getComputedStyle(box);
    Object.assign(host.style, {
      position: "absolute",
      zIndex: "1",
      bottom: `${outer.bottom - beside.bottom - parseFloat(borderBottomWidth)}px`,
      // Measured from the button's own side, so it stays put when the box is resized.
      ...where === "before" ? { right: `${outer.right - beside.left + GAP_PX - parseFloat(borderRightWidth)}px` } : { left: `${beside.right - outer.left + GAP_PX - parseFloat(borderLeftWidth)}px` }
    });
    if (host.parentElement !== box) box.append(host);
    const [ours, text] = [host, input].map((e) => e.getBoundingClientRect());
    if (!overlaps(ours, text)) return;
    const [side, room] = where === "before" ? ["paddingRight", text.right - ours.left] : ["paddingLeft", ours.right - text.left];
    if (parseFloat(getComputedStyle(input)[side]) < room) input.style[side] = `${room + GAP_PX}px`;
  }
  function floatOverPage({ host }, { neighbors: [{ button, where }] }) {
    if (host.parentElement !== document.body) document.body.append(host);
    const beside = button.getBoundingClientRect();
    const { width, height } = host.getBoundingClientRect();
    const left = { before: beside.left - width - GAP_PX, after: beside.right + GAP_PX, above: beside.right - width }[where];
    const top = where === "above" ? beside.top - height - GAP_PX * 3 : beside.top;
    Object.assign(host.style, { position: "fixed", zIndex: "10", left: `${left}px`, top: `${top}px` });
  }
  var centerOf = (element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return document.elementFromPoint(left + width / 2, top + height / 2);
  };
  var isOnTop = (element) => {
    const top = centerOf(element);
    return !!top && (element === top || element.contains(top));
  };
  var canBeSeen = (host, neighbor) => isOnTop(host) || !isOnTop(neighbor);
  var LAYERS = [float, floatOverPage];
  var describe2 = () => "not placed";
  var describePlacement = () => describe2();
  function keepOpenButton(onPress) {
    const made = create(onPress);
    const { host } = made;
    let found = null;
    let neighbor = null;
    let layer = null;
    let timer = null;
    let retryAt = 0;
    let isStopped = false;
    describe2 = () => {
      if (!neighbor || !host.isConnected) return "not placed";
      const { left, top, width, height } = host.getBoundingClientRect();
      const over = isOnTop(host) ? "visible" : `covered by ${centerOf(host)?.tagName ?? "nothing"}`;
      return `${layer?.name ?? "inLine"} ${[left, top, width, height].map(Math.round)} ${over} color ${host.style.color} on ${backgroundOf(neighbor.parentElement).slice(0, 3)}`;
    };
    const stop = () => {
      isStopped = true;
      observer.disconnect();
      themeObserver.disconnect();
      clearInterval(follower);
      host.remove();
    };
    function settle(input) {
      host.remove();
      layer = null;
      found = findNeighbors(input);
      const isBoxOnly = found.box === input;
      neighbor = isBoxOnly ? null : place(made, found, input);
      if (neighbor && canBeSeen(host, neighbor)) return;
      neighbor = found.neighbors[0].button;
      for (layer of isBoxOnly ? [floatOverPage] : LAYERS) {
        host.remove();
        copyLook(made, neighbor);
        layer(made, found, input);
        if (canBeSeen(host, neighbor)) return;
      }
    }
    const check = () => {
      timer = null;
      if (isStopped) return;
      if (!chrome.runtime?.id) return stop();
      for (const other of document.querySelectorAll(TAG)) if (other !== host) other.remove();
      const input = findInput();
      const isInPlace = input && host.isConnected && neighbor?.isConnected && neighbor.getClientRects().length && host.getClientRects().length && isNear(neighbor, input);
      if (isInPlace) {
        copyLook(made, neighbor);
        layer?.(made, found, input);
        if (overlaps(host.getBoundingClientRect(), neighbor.getBoundingClientRect()) || !canBeSeen(host, neighbor)) retry(input);
      } else if (input) retry(input);
      else host.remove();
      observer.takeRecords();
    };
    function retry(input) {
      if (Date.now() < retryAt) return;
      settle(input);
      if (neighbor && canBeSeen(host, neighbor)) return;
      retryAt = Date.now() + RETRY_MS;
      setTimeout(schedule, RETRY_MS);
    }
    const schedule = () => {
      timer ??= setTimeout(check, CHECK_MS);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    const themeObserver = new MutationObserver(schedule);
    themeObserver.observe(document.documentElement, { attributes: true });
    const follower = setInterval(() => {
      if (layer === floatOverPage && !document.hidden) check();
    }, 500);
    schedule();
    return stop;
  }

  // src/chrome-extension/content.js
  var REQUESTS = {
    addSigned: ({ text, ...options }) => addSigned(text, options),
    look: async () => ({ ...findIntro(), button: describePlacement() })
  };
  globalThis.stopHandshell?.();
  function answer(message, sender, reply) {
    if (sender.id !== chrome.runtime.id || !Object.hasOwn(REQUESTS, message?.type)) return;
    REQUESTS[message.type](message).then(reply, () => reply({ error: "failed" }));
    return true;
  }
  chrome.runtime.onMessage.addListener(answer);
  var removeButton = keepOpenButton(() => void chrome.runtime.sendMessage({ type: "openPanel" }));
  globalThis.stopHandshell = () => {
    chrome.runtime?.onMessage?.removeListener(answer);
    removeButton();
  };
})();
