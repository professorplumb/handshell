import { api, forgetAccess, hasAccess, isPractice, mint, useInvite, useKey } from './access.js'
import { toggleButton } from '../common/button.js'
import { Camera } from '../common/camera.js'
import { record, recordSignSpeak, saveLog } from '../common/log.js'
import { Phrases } from './phrases.js'
import { Review } from '../common/review.js'
import { Session } from '../common/session.js'
import { App, isCameraOn, isConnected, isSigningOn } from '../common/state.js'

const $ = id => document.getElementById(id)

const BUSY = 'Sign-Speak is busy. Try again in a few minutes.'
const REASONS = {
  invalid_invite: 'That invite code is not right. Check it and try again.',
  invites_unavailable: 'Invite codes are not set up on this server yet.',
  too_many_attempts: 'Too many sessions started. Wait a while, then try again.',
  invalid_api_key: 'Sign-Speak did not accept that key.',
  wrong_key_type: 'That is not the right kind of key. Use one that starts with s8k_sk_.',
  insufficient_credits: 'The Sign-Speak account is out of credits.',
  quota_exceeded: 'The Sign-Speak account has reached its limit.',
  too_many_waiting: BUSY,
  waiting_timeout: BUSY,
  overloaded: BUSY,
  connection_lost: 'The connection to Sign-Speak was lost. Turn signing on to reconnect.',
  idle: 'Signing turned off after 5 minutes without any signing.',
  camera_lost: 'The camera was disconnected.',
  NotAllowedError: 'Camera access is blocked. Allow it in your browser settings, then try again.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
}
const ACCESS_REASONS = ['invalid_invite', 'invalid_api_key', 'wrong_key_type']

const app = new App()
const say = text => { $('message').textContent = text }

app.subscribe(({ state, previous, event }) => {
  record('app', { event: event.type, state: `${previous} > ${state}` })
})

// ---- Camera and connection ----

$('pause').value = localStorage.getItem('pause') ?? '1000'
$('pause').onchange = () => localStorage.setItem('pause', $('pause').value)

const camera = new Camera(app, $('video'))
new Session(app, { camera, mint, log: recordSignSpeak, pauseMs: () => Number($('pause').value) })

// ---- Components ----

$('controls').append(
  toggleButton(app, { id: 'camera-button', icon: 'camera', name: 'Camera', press: 'camera', isOn: isCameraOn }),
  toggleButton(app, { id: 'hand-button', icon: 'hand', name: 'Signing', press: 'hand', isOn: isSigningOn }),
)

const LABELS = {
  off: 'Camera is off',
  preview: 'Signing is off',
  starting: 'Getting ready...',
  waiting: 'Waiting for a free slot...',
  listening: 'Ready for signing',
  reading: 'Reading your signing...',
}

app.subscribe(({ state }) => {
  $('camera').dataset.state = state
  $('status').textContent = LABELS[state]
  $('text').classList.toggle('off', !isSigningOn(state))
  document.title = `${isConnected(state) ? 'Signing ON' : 'Signing off'} - Handshell`
})

app.subscribe(({ state, previous, event }) => {
  if (event.reason) {
    say(REASONS[event.reason] ?? `Something went wrong (${event.reason}). Turn signing on to try again.`)
    if (ACCESS_REASONS.includes(event.reason)) forget(REASONS[event.reason])
  } else if (previous === 'reading' && !isSigningOn(state)) {
    say('Signing turned off. Unfinished signing was dropped.')
  } else if (event.type === 'hand' || event.type === 'camera') {
    say('')
  }
})

// ---- Translations ----

if (isPractice) practice()
else sendToAgent()

/** The box keeps the last phrase until new words arrive. The list keeps them all. */
function practice() {
  const phrases = new Phrases()
  let last = ''
  $('text').readOnly = true
  app.subscribe(({ state, event }) => {
    if (event.type === 'translated' && event.text.trim()) {
      last = event.text.trim()
      phrases.add(last, event.live)
    }
    if (state === 'reading' && event.text) $('text').value = event.text
    else if (state !== 'reading') $('text').value = last
  })
}

function sendToAgent() {
  const review = new Review({
    seconds: Number(localStorage.getItem('seconds') ?? 3),
    onChange: draw,
    onSend: send,
  })

  app.subscribe(({ state, event }) => {
    if (event.type === 'signs') review.signing(event.text)
    if (event.type === 'translated') review.done(event.text, event.live)
    if (!isSigningOn(state)) review.hold()
  })

  // The review controls show in these phases only.
  const NOTES = {
    countdown: left => `Sending in ${left}. Sign again to add more.`,
    paused: () => 'Paused. Send it when you are ready.',
    sent: () => 'Sending...',
  }

  function draw() {
    const { phase, text, live, left, seconds } = review
    const shown = [text, live].filter(Boolean).join(' ')
    if ($('text').value !== shown) $('text').value = shown
    $('text').readOnly = phase === 'signing'
    $('review').hidden = !(phase in NOTES)
    $('cancel').disabled = $('send').disabled = phase === 'sent'
    $('bar').value = phase === 'countdown' ? left / seconds : 0
    $('other').hidden = !review.other || phase === 'signing'
    $('other').textContent = `Claude will also see the live version: ${review.other}`
    const note = NOTES[phase]?.(Math.ceil(left)) ?? ''
    if ($('countdown').textContent !== note) $('countdown').textContent = note
  }

  async function send(text, other) {
    say('Sending...')
    try {
      const { id } = await api('/api/messages', { method: 'POST', body: JSON.stringify({ text, other }) })
      say(`Sent: ${text}`)
      void follow(id, text)
    } catch (error) {
      // Keep the message, so nobody has to sign it twice.
      review.edit([text, review.text].filter(Boolean).join(' '))
      say(error.message === 'not_connected'
        ? 'Claude Code is not connected. Type /handshell in Claude Code.'
        : 'The message was not sent. Try again.')
    }
  }

  const PROGRESS = {
    started: text => `Claude is working on: ${text}`,
    blocked: () => 'Claude Code is stopped. Type anything there, and your message will follow.',
    failed: () => 'Claude Code did not accept the message. Try sending it again.',
  }
  let following = 0

  async function follow(id, text) {
    following = id
    let shown = 'sent'
    for (let i = 0; i < 300 && following === id; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000))
      const status = await api(`/api/status?id=${id}`).catch(() => null)
      if (!status?.state || status.state === shown || following !== id) continue
      shown = status.state
      say(PROGRESS[shown]?.(text) ?? '')
      if (shown === 'started' || shown === 'failed') return
    }
  }

  async function checkLink() {
    const status = await api('/api/status').catch(() => null)
    $('link').textContent = status?.online ? 'Connected to Claude Code' : 'Waiting for Claude Code'
    $('link').className = `link ${status?.online ? 'on' : 'off'}`
  }

  $('text').onfocus = () => { if (review.phase === 'countdown') review.hold() }
  $('text').oninput = () => review.edit($('text').value)
  // A click counts only on release, so stop the clock as soon as a button is pressed.
  for (const button of [$('cancel'), $('send')]) {
    button.onpointerdown = () => review.hold()
    button.onkeydown = e => { if (e.key === ' ') review.hold() }
  }
  $('cancel').onclick = () => { review.cancel(); say('Message canceled.') }
  $('send').onclick = () => review.send()
  $('review-setting').hidden = false
  $('seconds').value = String(review.seconds)
  $('seconds').onchange = () => {
    review.seconds = Number($('seconds').value)
    localStorage.setItem('seconds', $('seconds').value)
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('review').hidden) $('cancel').click()
  })
  setInterval(checkLink, 5000)
  void checkLink()
}

// ---- Setup and settings ----

function showScreen() {
  $('setup').hidden = hasAccess()
  $('studio').hidden = !hasAccess()
}

function forget(message = '') {
  if (isCameraOn(app.state)) app.dispatch('camera')
  forgetAccess()
  showScreen()
  $('setup-message').textContent = message
}

$('invite-form').onsubmit = e => {
  e.preventDefault()
  useInvite($('invite').value.trim())
  $('invite').value = ''
  showScreen()
}
$('key-form').onsubmit = e => {
  e.preventDefault()
  useKey($('key').value.trim())
  $('key').value = ''
  showScreen()
}
$('forget').onclick = () => forget()
$('save-log').onclick = saveLog

document.addEventListener('keydown', e => {
  if (e.key !== ' ' || e.repeat || !hasAccess()) return
  if (e.target.closest('input, select, button, summary, textarea:not([readonly])')) return
  e.preventDefault()
  app.dispatch('hand')
})
window.addEventListener('pagehide', () => { if (isCameraOn(app.state)) app.dispatch('camera') })

showScreen()
