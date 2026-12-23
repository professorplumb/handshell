/**
 * Decides where the extension is available, passes requests between the panel
 * and chat pages, and gets session secrets. It holds no state, because Chrome
 * stops it when it is idle.
 */
import { forget, hasAccess, mint, useInvite, useKey } from './access.js'
import { siteFor } from './sites.js'

const panelPath = tabId => `panel.html?tab=${tabId}`

async function updateTab(tabId, url) {
  const isSupported = !!siteFor(url)
  const current = await chrome.sidePanel.getOptions({ tabId })
  const path = panelPath(tabId)
  // Setting the same options again could reload a panel that is in use.
  if (isSupported && !(current.enabled && current.path?.endsWith(path))) {
    await chrome.sidePanel.setOptions({ tabId, path, enabled: true })
  } else if (!isSupported) {
    await chrome.sidePanel.setOptions({ tabId, enabled: false })
  }
  await (isSupported ? chrome.action.enable(tabId) : chrome.action.disable(tabId))
}

async function setUp() {
  await chrome.sidePanel.setOptions({ enabled: false })
  await chrome.action.disable()
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  for (const { id, url } of await chrome.tabs.query({})) await updateTab(id, url).catch(ignoreClosed)
}

// A tab can close while we are updating it.
const ignoreClosed = () => {}

/** Chats that are already open work without a reload. */
async function addToOpenChats() {
  for (const { id, url } of await chrome.tabs.query({})) {
    if (siteFor(url)) await chrome.scripting.executeScript({ target: { tabId: id }, files: ['content.js'] }).catch(ignoreClosed)
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await setUp()
  await addToOpenChats()
})
chrome.runtime.onStartup.addListener(setUp)
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === 'loading' || change.url) updateTab(tabId, tab.url).catch(ignoreClosed)
})

async function askPage({ tabId, ...message }) {
  const tab = await chrome.tabs.get(tabId).catch(() => null)
  if (!siteFor(tab?.url)) return { error: 'unsupported_page' }
  try {
    return await chrome.tabs.sendMessage(tabId, message, { frameId: 0 })
  } catch {
    return { error: 'reload_page' } // Our script isn't running there.
  }
}

/** What our own pages may ask for. */
const REQUESTS = {
  addSigned: askPage,
  addIntro: askPage,
  isIntroduced: askPage,
  hasAccess: async () => ({ hasAccess: await hasAccess() }),
  useInvite: ({ value }) => useInvite(value),
  useKey: ({ value }) => useKey(value),
  forget,
  mint: async ({ model }) => ({ secret: await mint(model) }),
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // The one thing a chat page may ask for. Chrome allows it only during a click,
  // so nothing can come before it.
  if (message?.type === 'openPanel' && sender.tab && siteFor(sender.url)) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(ignoreClosed)
    return
  }
  const isOurs = sender.url?.startsWith(chrome.runtime.getURL(''))
  if (!isOurs || !Object.hasOwn(REQUESTS, message?.type)) return
  REQUESTS[message.type](message).then(
    result => reply(result ?? {}),
    error => reply({ error: error instanceof TypeError ? 'server_unreachable' : error.message }),
  )
  return true
})
