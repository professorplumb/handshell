// src/common/prompt.js
var isMarked = (text) => text.includes("[Signed in ASL");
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

// src/chrome-extension/content.js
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
async function insert(signed) {
  const input = findInput();
  if (!input) return { error: "no_chat_box" };
  const before = read(input);
  const text = isMarked(before) ? signed : mark({ text: signed });
  moveCursorToEnd(input);
  document.execCommand("insertText", false, before ? ` ${text}` : text);
  await new Promise((resolve) => setTimeout(resolve, 50));
  return read(input) === squash(`${before} ${text}`) ? { ok: true } : { error: "not_inserted" };
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== "insert") return;
  insert(message.text).then(reply, () => reply({ error: "failed" }));
  return true;
});
