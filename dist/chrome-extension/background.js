// src/common/session-config.js
var API = "https://api.sign-speak.com/v1";
var FPS = 30;
var DEFAULT_MODEL = "iris.5.glance";
var MINT_HEADERS = {
  "Content-Type": "application/json",
  "Sign-Speak-Beta": "sign-activity-detection"
};
var mintBody = (model = DEFAULT_MODEL) => ({
  session: {
    modalities: ["slr"],
    slr: {
      model,
      fps: FPS,
      interim: { model: "iris.5.glimpse", rate_hz: 3 },
      // We start and stop recognition ourselves, to allow for pauses.
      sign_activity_detection: { enabled: true, autotrigger: false }
    }
  }
});

// src/common/mint.js
var KEY_TIMEOUT_MS = 8e3;
var INVITE_TIMEOUT_MS = 18e3;
async function post(url, headers, body, timeout, silence) {
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout)
  }).catch(() => {
    throw new Error(globalThis.navigator?.onLine === false ? "network_failed" : silence);
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.code ?? data.error ?? "server_error");
  return data;
}
async function mintWithKey(key, model) {
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error("invalid_api_key");
  return post(`${API}/realtime/client_secrets`, { ...MINT_HEADERS, Authorization: `Bearer ${key}` }, mintBody(model), KEY_TIMEOUT_MS, "sign_speak_timeout");
}
var mintWithInvite = (server, invite, model) => post(`${server}/api/secret`, { "Content-Type": "application/json" }, { invite, model }, INVITE_TIMEOUT_MS, "network_failed");
var isTemporary = (error) => ["network_failed", "sign_speak_timeout"].includes(error.message);
async function check(mint2) {
  try {
    await mint2();
  } catch (error) {
    if (!isTemporary(error)) throw error;
    await mint2();
  }
}

// src/chrome-extension/access.js
var SERVER = "https://handshell.onrender.com";
var WAKE_TRIES = 5;
var WAKE_TIMEOUT_MS = 2e4;
var read = async () => {
  const [{ key }, { invite }] = await Promise.all([chrome.storage.session.get("key"), chrome.storage.local.get("invite")]);
  return { key, invite };
};
async function useKey(key) {
  await check(() => mintWithKey(key));
  await chrome.storage.session.set({ key });
}
async function useInvite(invite) {
  await wake();
  await check(() => mintWithInvite(SERVER, invite));
  await chrome.storage.local.set({ invite });
}
async function forget() {
  await Promise.all([chrome.storage.session.remove("key"), chrome.storage.local.remove("invite")]);
}
async function hasAccess() {
  const { key, invite } = await read();
  if (!key && invite) void wake().catch(() => {
  });
  return !!(key || invite);
}
async function wake() {
  for (let i = 0; i < WAKE_TRIES; i++) {
    const response = await fetch(`${SERVER}/healthz`, { signal: AbortSignal.timeout(WAKE_TIMEOUT_MS) }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 1e3));
  }
  throw new Error("server_unreachable");
}
async function mint(model) {
  const { key, invite } = await read();
  if (key) return mintWithKey(key, model);
  if (!invite) throw new Error("no_access");
  await wake();
  return mintWithInvite(SERVER, invite, model);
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

// src/chrome-extension/background.js
var panelPath = (tabId) => `panel.html?tab=${tabId}`;
async function updateTab(tabId, url) {
  const isSupported = !!siteFor(url);
  const current = await chrome.sidePanel.getOptions({ tabId });
  const path = panelPath(tabId);
  if (isSupported && !(current.enabled && current.path?.endsWith(path))) {
    await chrome.sidePanel.setOptions({ tabId, path, enabled: true });
  } else if (!isSupported) {
    await chrome.sidePanel.setOptions({ tabId, enabled: false });
  }
  await (isSupported ? chrome.action.enable(tabId) : chrome.action.disable(tabId));
}
async function setUp() {
  await chrome.sidePanel.setOptions({ enabled: false });
  await chrome.action.disable();
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  for (const { id, url } of await chrome.tabs.query({})) await updateTab(id, url).catch(ignoreClosed);
}
var ignoreClosed = () => {
};
async function addToOpenChats() {
  for (const { id, url } of await chrome.tabs.query({})) {
    if (siteFor(url)) await chrome.scripting.executeScript({ target: { tabId: id }, files: ["content.js"] }).catch(ignoreClosed);
  }
}
chrome.runtime.onInstalled.addListener(async () => {
  await setUp();
  await addToOpenChats();
});
chrome.runtime.onStartup.addListener(setUp);
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === "loading" || change.url) updateTab(tabId, tab.url).catch(ignoreClosed);
});
async function askPage({ tabId, ...message }) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!siteFor(tab?.url)) return { error: "unsupported_page" };
  try {
    return await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
  } catch {
    return { error: "reload_page" };
  }
}
var REQUESTS = {
  addSigned: askPage,
  addIntro: askPage,
  look: askPage,
  hasAccess: async () => ({ hasAccess: await hasAccess() }),
  useInvite: ({ value }) => useInvite(value),
  useKey: ({ value }) => useKey(value),
  forget,
  mint: async ({ model }) => ({ secret: await mint(model) })
};
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type === "openPanel" && sender.tab && siteFor(sender.url)) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(ignoreClosed);
    return;
  }
  const isOurs = sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!isOurs || !Object.hasOwn(REQUESTS, message?.type)) return;
  REQUESTS[message.type](message).then(
    (result) => reply(result ?? {}),
    (error) => reply({ error: error.message })
  );
  return true;
});
