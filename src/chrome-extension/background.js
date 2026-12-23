/**
 * Decides where the extension is available, and passes requests between the
 * panel and chat pages. Calls to our server belong here too. It holds no
 * state, because Chrome stops it when it is idle.
 */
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

chrome.runtime.onInstalled.addListener(setUp)
chrome.runtime.onStartup.addListener(setUp)
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === 'loading' || change.url) updateTab(tabId, tab.url).catch(ignoreClosed)
})

const REQUESTS = {
  async insert({ tabId, text }) {
    const tab = await chrome.tabs.get(tabId).catch(() => null)
    if (!siteFor(tab?.url)) return { error: 'unsupported_page' }
    try {
      return await chrome.tabs.sendMessage(tabId, { type: 'insert', text }, { frameId: 0 })
    } catch {
      // The page was open before the extension was installed or updated.
      return { error: 'reload_page' }
    }
  },
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  // Only our own pages may ask, not the scripts inside chat pages.
  const isOurs = sender.url?.startsWith(chrome.runtime.getURL(''))
  if (!isOurs || !Object.hasOwn(REQUESTS, message?.type)) return
  REQUESTS[message.type](message).then(reply, () => reply({ error: 'failed' }))
  return true
})
