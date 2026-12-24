(() => {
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
  var INTRO_ONLY = "For now, just say that you are ready.";
  var hasIntro = (text) => text.includes(OPENING);
  var isMarked = (text) => text.replace(INTRO_LINE, "").includes("[Signed in ASL");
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
  var squash = (text) => text.replace(/\s+/g, " ").trim();
  var isPlain = (input) => input instanceof HTMLTextAreaElement;
  var read = (input) => squash(isPlain(input) ? input.value : input.innerText);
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
  async function add(compose, isSending) {
    const input = findInput();
    if (!input) return { error: "no_chat_box" };
    const before = read(input);
    const text = compose(before);
    if (!text) return { ok: true };
    moveCursorToEnd(input);
    document.execCommand("insertText", false, before ? ` ${text}` : text);
    await wait(50);
    if (read(input) !== squash(`${before} ${text}`)) return { error: "not_inserted" };
    if (!isSending) return { ok: true };
    return before ? { ok: true, notSent: "had_text" } : send(input);
  }
  function isIntroduced() {
    const input = findInput();
    return hasIntro(squash(document.body.innerText)) || !!input && hasIntro(read(input));
  }
  var addIntro = (isSending) => add(() => isIntroduced() ? "" : `${INTRO_LINE} ${INTRO_ONLY}`, isSending);
  var addSigned = (signed, isSending) => add((before) => [
    !isIntroduced() && INTRO_LINE,
    isMarked(before) ? signed : mark({ text: signed })
  ].filter(Boolean).join(" "), isSending);

  // src/common/icons.js
  var HANDSHELL_ICON = '<circle cx="7" cy="14" r="4"/><path d="M10 11 9.5 4.5a1.5 1.5 0 0 1 3-.3L13.2 10l1.3-6.200a1.5 1.5 0 0 1 3 .6L16.200 11l1.900-3.700a1.5 1.5 0 0 1 2.700 1.300L18 15c-.8 3-2.500 6-6 6-2.300 0-3.500-1-4.500-3"/>';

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
  svg { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
`;
  function create(onPress) {
    const host = document.createElement(TAG);
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    const button = document.createElement("button");
    button.type = "button";
    button.title = "Sign with Handshell";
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
  function isIconButton(button) {
    const { width, height } = button.getBoundingClientRect();
    return width >= 24 && width <= 56 && Math.abs(width - height) <= 4 && isClear(getComputedStyle(button).backgroundColor);
  }
  function findNeighbors(input) {
    for (let box = input.parentElement, i = 0; box && box !== document.body && i < 14; box = box.parentElement, i++) {
      const buttons = [...box.querySelectorAll('button, [role="button"]')].filter(isIconButton);
      if (!buttons.length) continue;
      const { left, width } = box.getBoundingClientRect();
      const isRight = (button) => button.getBoundingClientRect().left > left + width / 2;
      const right = buttons.filter(isRight);
      const others = buttons.filter((button) => !isRight(button)).reverse();
      return { box, neighbors: [...right.map((button) => ({ button, where: "before" })), ...others.map((button) => ({ button, where: "after" }))] };
    }
    return null;
  }
  function copyLook({ host, svg }, neighbor) {
    const { width, height } = neighbor.getBoundingClientRect();
    const icon = neighbor.querySelector("svg, mat-icon, i") ?? neighbor;
    const size = icon === neighbor ? 20 : Math.min(24, Math.max(16, icon.getBoundingClientRect().width));
    Object.assign(host.style, {
      all: "initial",
      display: "inline-block",
      flex: "none",
      verticalAlign: "middle",
      width: `${width}px`,
      height: `${height}px`,
      borderRadius: getComputedStyle(neighbor).borderRadius,
      color: getComputedStyle(icon).color
    });
    svg.style.width = svg.style.height = `${size}px`;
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
  var placement = "not placed";
  function keepOpenButton(onPress) {
    const made = create(onPress);
    let neighbor = null;
    let floating = null;
    let timer = null;
    let retryAt = 0;
    let isStopped = false;
    const stop = () => {
      isStopped = true;
      observer.disconnect();
      themeObserver.disconnect();
      made.host.remove();
    };
    const check = () => {
      timer = null;
      if (isStopped) return;
      if (!chrome.runtime?.id) return stop();
      for (const other of document.querySelectorAll(TAG)) if (other !== made.host) other.remove();
      const input = findInput();
      const { width } = made.host.getBoundingClientRect();
      const isInPlace = made.host.isConnected && width && input && neighbor?.isConnected && neighbor.getClientRects().length && !overlaps(made.host.getBoundingClientRect(), neighbor.getBoundingClientRect());
      if (isInPlace) {
        copyLook(made, neighbor);
        if (floating) float(made, floating, input);
      } else if (input && Date.now() >= retryAt) {
        made.host.remove();
        const found = findNeighbors(input);
        floating = null;
        neighbor = found && place(made, found, input);
        if (found && !neighbor) {
          floating = found;
          neighbor = found.neighbors[0].button;
          copyLook(made, neighbor);
          float(made, found, input);
        }
        placement = !found ? "no neighbor" : floating ? "floating" : "in line";
        if (!neighbor) {
          retryAt = Date.now() + RETRY_MS;
          setTimeout(schedule, RETRY_MS);
        }
      }
      observer.takeRecords();
    };
    const schedule = () => {
      timer ??= setTimeout(check, CHECK_MS);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    const themeObserver = new MutationObserver(schedule);
    themeObserver.observe(document.documentElement, { attributes: true });
    schedule();
    return stop;
  }

  // src/chrome-extension/content.js
  var REQUESTS = {
    addSigned: ({ text, isSending }) => addSigned(text, isSending),
    addIntro: ({ isSending }) => addIntro(isSending),
    isIntroduced: async () => ({ ok: true, isIntroduced: isIntroduced(), button: placement })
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
