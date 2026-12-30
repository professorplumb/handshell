/** The panel beside the chat: everything the person sees and controls. */
import { record } from '../common/log.js'
import { INTRO_LINE } from '../common/prompt.js'
import { explain } from '../common/reasons.js'
import { startReviewBox } from '../common/review-box.js'
import { isCameraOn, isSigningOn } from '../common/state.js'
import { startSetup, startStudio } from '../common/studio.js'
import { Introduced, chatId } from './introduced.js'
import { siteFor } from './sites.js'

const $ = id => document.getElementById(id)

// Chrome keeps one panel for each tab, so a message can't go to the wrong chat.
const tabId = Number(new URLSearchParams(location.search).get('tab'))

/** Asks the background, which makes all calls outside the panel except live video. */
async function ask(type, data = {}) {
  const { error, ...result } = await chrome.runtime.sendMessage({ ...data, type, tabId })
  if (error) throw new Error(error)
  return result
}

// ---- Setup, camera and signing ----

const permission = await navigator.permissions.query({ name: 'camera' })
let resume = null // What to turn on once the camera is allowed.

function explainCamera(event, previous) {
  if (event.reason !== 'NotAllowedError') return undefined
  if (permission.state === 'denied') {
    return 'Camera access is blocked. Right-click the Handshell ASL icon in Chrome\'s toolbar, choose "View web permissions", and allow the camera.'
  }
  // Chrome can't ask for the camera in a side panel, so ask once in a tab.
  resume = isSigningOn(previous) ? 'hand' : 'camera'
  void chrome.tabs.create({ url: 'permission.html', openerTabId: tabId })
  return 'Allow the camera in the new tab.'
}

let usesKey = false
const { app, hands, say, turnOff } = startStudio({
  usesKey: () => usesKey,
  mint: async model => (await ask('mint', { model })).secret,
  onAccessProblem: reason => setup.reset(explain(reason)),
  explainFirst: explainCamera,
})
const setup = startSetup({
  async useInvite(value) {
    await ask('useInvite', { value })
    usesKey = false
  },
  async useKey(value) {
    await ask('useKey', { value })
    usesKey = true
  },
  forget: () => ask('forget'),
  turnOff,
})
const access = await ask('hasAccess')
usesKey = access.usesKey
setup.show(access.hasAccess)

/** Never leave the camera on when the panel can't be seen. */
function followVisibility() {
  if (document.hidden) return turnOff()
  if (!resume || permission.state !== 'granted') return
  if (!isCameraOn(app.state)) app.dispatch(resume)
  resume = null
}
document.addEventListener('visibilitychange', followVisibility)
permission.addEventListener('change', followVisibility)

// ---- Chat ----

const PAGE_ERRORS = {
  unsupported_page: "This page isn't a supported chat.",
  reload_page: 'Reload the chat page, then try again.',
  no_chat_box: "Handshell ASL couldn't find the chat box on this page.",
  not_inserted: 'The text may not have gone in correctly. Check the chat box.',
}
const askPage = (type, data) => ask(type, data).catch(error => {
  throw new Error(PAGE_ERRORS[error.message] ?? 'Something went wrong. Try again.')
})

const introduced = new Introduced()
let lastButton

const isSending = () => $('auto-send').checked
$('auto-send').checked = localStorage.getItem('auto-send') === 'yes'
function showAutoSend() {
  for (const name of [$('send').querySelector('b'), $('waiting-send')]) name.textContent = isSending() ? 'Send' : 'Put in chat'
  $('add-intro').textContent = isSending() ? 'Send to chat' : 'Put in chat'
}
$('auto-send').onchange = () => {
  localStorage.setItem('auto-send', isSending() ? 'yes' : 'no')
  showAutoSend()
}
showAutoSend()

const NOT_SENT = {
  busy: 'The assistant is still answering. Press Send in the chat when it is done.',
  had_text: 'The chat box already had text, so nothing was sent. Check it, then press Send there.',
  not_sent: "Handshell ASL couldn't press Send. Press it in the chat.",
}

/** Puts something in the chat, and sends it if the person chose that. */
async function putInChat(type, name, data = {}) {
  await refresh() // The tab may have moved to another chat.
  const { isSent, notSent } = await askPage(type, { ...data, withIntro: !introduced.has(), isSending: isSending() })
  record('chat', { type, state: isSent ? 'sent' : notSent ?? 'added' })
  say(isSent ? `${name} was sent.` : NOT_SENT[notSent] ?? `${name} is in the chat box. Press Send there when you are ready.`)
  void refresh()
  return isSent ? 'Sent' : notSent ? 'Check the chat' : 'In the chat box'
}

startReviewBox({
  app,
  hands,
  say,
  action: () => (isSending() ? 'Sending' : 'Adding to chat'),
  send: text => putInChat('addSigned', 'Your message', { text }),
})

$('intro').value = INTRO_LINE
$('view-intro').onclick = () => {
  $('intro-more').hidden = !$('intro-more').hidden
  $('view-intro').setAttribute('aria-expanded', !$('intro-more').hidden)
}
$('close-intro').onclick = () => {
  introduced.add()
  $('intro-card').hidden = true
}
$('add-intro').onclick = () => putInChat('addIntro', 'The introduction').catch(error => say(error.message))

/** Follows the tab: which site it is on, and whether this chat needs the introduction. */
async function refresh() {
  const url = (await chrome.tabs.get(tabId).catch(() => null))?.url
  const site = siteFor(url)
  if (!site) return
  introduced.follow(url)
  $('site').textContent = `To: ${site.name}`
  document.querySelectorAll('.agent').forEach(e => { e.textContent = site.name })
  const page = await ask('look').catch(() => ({}))
  // In the box doesn't count for good: the person may still delete it.
  if (page.isIntroduced && (!page.isWaiting || !chatId(url))) introduced.add()
  $('intro-card').hidden = !!page.isIntroduced || introduced.has()
  if (page.button !== lastButton) record('chat', { site: site.name, button: page.button })
  lastButton = page.button
}
let later
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id !== tabId || !(change.url || change.status === 'complete')) return
  void refresh()
  clearTimeout(later)
  later = setTimeout(refresh, 2000) // Messages in the chat can load after the page.
})
await refresh()
