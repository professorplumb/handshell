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
chrome.runtime.onInstalled.addListener(setUp);
chrome.runtime.onStartup.addListener(setUp);
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === "loading" || change.url) updateTab(tabId, tab.url).catch(ignoreClosed);
});
var REQUESTS = {
  async insert({ tabId, text }) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!siteFor(tab?.url)) return { error: "unsupported_page" };
    try {
      return await chrome.tabs.sendMessage(tabId, { type: "insert", text }, { frameId: 0 });
    } catch {
      return { error: "reload_page" };
    }
  }
};
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const isOurs = sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!isOurs || !Object.hasOwn(REQUESTS, message?.type)) return;
  REQUESTS[message.type](message).then(reply, () => reply({ error: "failed" }));
  return true;
});
