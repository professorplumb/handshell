/** The panel beside the chat: everything the person sees and controls. */
import { toggleButton } from '../common/button.js'
import { Camera } from '../common/camera.js'
import { mark } from '../common/prompt.js'
import { App, isCameraOn } from '../common/state.js'
import { siteFor } from './sites.js'

const $ = id => document.getElementById(id)
const say = text => { $('message').textContent = text }

// Chrome keeps one panel for each tab, so a message can't go to the wrong chat.
const tabId = Number(new URLSearchParams(location.search).get('tab'))
const site = siteFor((await chrome.tabs.get(tabId)).url)
$('site').textContent = `Sending to: ${site?.name ?? 'nothing'}`

// ---- Camera ----

const app = new App()
new Camera(app, $('video'))
$('controls').append(
  toggleButton(app, { id: 'camera-button', icon: 'camera', name: 'Camera', press: 'camera', isOn: isCameraOn }),
)
app.subscribe(({ state }) => {
  $('camera').dataset.state = state
  $('status').textContent = isCameraOn(state) ? 'Camera is on' : 'Camera is off'
})

const CAMERA_ERRORS = {
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
  camera_lost: 'The camera was disconnected.',
}
const permission = await navigator.permissions.query({ name: 'camera' })
let isAsking = false

app.subscribe(({ event }) => {
  if (event.type === 'camera') say('')
  if (event.type !== 'cameraLost') return
  if (event.reason !== 'NotAllowedError') return say(CAMERA_ERRORS[event.reason] ?? `Camera problem: ${event.reason}`)
  if (permission.state === 'denied') {
    return say('Camera access is blocked. Right-click the Handshell icon, choose "View web permissions", and allow the camera.')
  }
  // Chrome can't ask for the camera in a side panel, so ask once in a tab.
  isAsking = true
  say('Allow the camera in the new tab.')
  void chrome.tabs.create({ url: 'permission.html', openerTabId: tabId })
})

/** Never leave the camera on when the panel can't be seen. */
function followVisibility() {
  if (document.hidden) {
    if (isCameraOn(app.state)) app.dispatch('camera')
  } else if (isAsking && permission.state === 'granted') {
    isAsking = false
    if (!isCameraOn(app.state)) app.dispatch('camera')
  }
}
document.addEventListener('visibilitychange', followVisibility)
permission.addEventListener('change', followVisibility)

// ---- Chat ----

const INSERT_ERRORS = {
  unsupported_page: "This page isn't a supported chat.",
  reload_page: 'Reload the chat page, then try again.',
  no_chat_box: "Handshell couldn't find the chat box on this page.",
  not_inserted: "The text may not have gone in correctly. Check the chat box.",
}

$('message-form').onsubmit = async e => {
  e.preventDefault()
  const text = mark({ text: $('text').value.trim() })
  const { ok, error } = await chrome.runtime.sendMessage({ type: 'insert', tabId, text })
  say(ok ? 'Added to the chat box. Press Send there when you are ready.' : INSERT_ERRORS[error] ?? 'Something went wrong. Try again.')
}
