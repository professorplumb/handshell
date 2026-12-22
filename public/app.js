import { Review } from './review.js'
import { API, MINT_BODY, MINT_HEADERS } from './session-config.js'
import { SignSpeak } from './signspeak.js'

const $ = id => document.getElementById(id)
const IDLE_MS = 5 * 60_000

const ERRORS = {
  invalid_invite: 'That invite code is not right. Check it and try again.',
  invites_unavailable: 'Invite codes are not set up on this server yet.',
  too_many_attempts: 'Too many sessions started. Wait a while, then try again.',
  invalid_api_key: 'Sign-Speak did not accept that key.',
  wrong_key_type: 'That is not the right kind of key. Use one that starts with s8k_sk_.',
  insufficient_credits: 'The Sign-Speak account is out of credits.',
  quota_exceeded: 'The Sign-Speak account has reached its limit.',
  too_many_waiting: 'Sign-Speak is busy. Try again in a few minutes.',
  waiting_timeout: 'Sign-Speak is busy. Try again in a few minutes.',
  overloaded: 'Sign-Speak is busy. Try again in a few minutes.',
  connection_lost: 'The connection to Sign-Speak was lost. Turn signing on to reconnect.',
  idle: 'Signing turned off after 5 minutes without any signing.',
  NotAllowedError: 'Camera access is blocked. Allow it in your browser settings, then try again.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
}
const ACCESS_ERRORS = ['invalid_invite', 'invalid_api_key', 'wrong_key_type']

// ---- Links and saved values ----

// Private values arrive in the fragment, which is never sent to a server.
const hash = new URLSearchParams(location.hash.slice(1))
if (hash.has('pair')) sessionStorage.setItem('pair', hash.get('pair'))
if (hash.has('invite')) localStorage.setItem('invite', hash.get('invite'))
if (location.hash) history.replaceState(null, '', location.pathname)

const pair = sessionStorage.getItem('pair')
const isPractice = !pair
let results = JSON.parse(localStorage.getItem('results') ?? '[]')

const say = text => { $('message').textContent = text }
const hasAccess = () => !!(sessionStorage.getItem('key') || localStorage.getItem('invite'))

function showScreen() {
  $('setup').hidden = hasAccess()
  $('studio').hidden = !hasAccess()
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${pair}`, 'Content-Type': 'application/json' },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? 'server_error')
  return body
}

async function mint() {
  const key = sessionStorage.getItem('key')
  const response = key
    ? await fetch(`${API}/realtime/client_secrets`, {
        method: 'POST',
        headers: { ...MINT_HEADERS, Authorization: `Bearer ${key}` },
        body: JSON.stringify(MINT_BODY),
      })
    : await fetch('/api/secret', {
        method: 'POST',
        body: JSON.stringify({ invite: localStorage.getItem('invite') }),
      })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error?.code ?? body.error ?? 'server_error')
  return body
}

// ---- Reviewing and sending ----

const review = new Review({
  seconds: Number(localStorage.getItem('seconds') ?? 3),
  onChange: draw,
  onSend: send,
})
let practiceText = ''

function draw() {
  const { phase, text, live, left, seconds } = review
  if (phase !== 'paused') $('text').value = [text, live].filter(Boolean).join(' ')
  $('text').readOnly = isPractice || phase === 'signing'
  $('review').hidden = !['countdown', 'paused'].includes(phase)
  $('bar').value = phase === 'countdown' ? left / seconds : 0
  $('countdown').textContent = phase === 'countdown'
    ? `Sending in ${left}. Sign again to add more.`
    : 'Paused. Send it when you are ready.'
  drawCamera()
}

async function send(text) {
  say('Sending...')
  try {
    const { id } = await api('/api/messages', { method: 'POST', body: JSON.stringify({ text }) })
    say(`Sent: ${text}`)
    void follow(id, text)
  } catch (error) {
    // Keep the message, so nobody has to sign it twice.
    review.edit(text)
    $('text').value = text
    say(error.message === 'not_connected'
      ? 'Claude Code is not connected. Type /handshell in Claude Code.'
      : 'The message was not sent. Try again.')
  }
}

const STATES = {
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
    say(STATES[shown]?.(text) ?? '')
    if (shown === 'started' || shown === 'failed') return
  }
}

async function checkLink() {
  if (isPractice) {
    $('link').textContent = 'Practice mode'
    return
  }
  const status = await api('/api/status').catch(() => null)
  $('link').textContent = status?.online ? 'Connected to Claude Code' : 'Waiting for Claude Code'
  $('link').className = `link ${status?.online ? 'on' : 'off'}`
}

// ---- Camera and recognition ----

const PAUSE_MS = 30_000

let stream = null
let session = null
let isOn = false // the hand button: is signing being sent and read?
let link = 'none' // none, connecting, waiting, ready
let isFresh = false // has new signing started since the hand was turned on?
let lastItem = null
let lastActive = 0
let pauseTimer = null

const LABELS = {
  connecting: 'Connecting...',
  waiting: 'Waiting for a free slot...',
  ready: 'Signing is on',
  signing: 'Reading your signing...',
  countdown: 'Check your message',
}

function drawCamera() {
  const isReady = isOn && link === 'ready'
  const phase = !isOn ? 'off'
    : isReady && ['signing', 'countdown'].includes(review.phase) ? review.phase : link
  $('camera').dataset.state = phase
  $('camera').classList.toggle('on', isReady)
  $('off-sign').hidden = isOn
  $('off-text').textContent = stream ? 'Signing is off' : 'Camera and signing are off'
  $('status').textContent = LABELS[phase] ?? ''
  $('toggle').setAttribute('aria-pressed', !!stream)
  $('toggle-label').textContent = stream ? 'Camera on' : 'Camera off'
  $('hand').setAttribute('aria-pressed', isOn)
  $('hand-label').textContent = isOn ? 'Signing on' : 'Signing off'
  $('text').classList.toggle('off', !isOn && review.phase === 'idle')
  document.title = isReady ? 'Signing ON - Handshell' : 'Signing off - Handshell'
}

function disconnect() {
  clearTimeout(pauseTimer)
  const closing = session
  session = null
  link = 'none'
  closing?.close()
}

const explain = code =>
  ERRORS[code] ?? `Something went wrong (${code}). Turn signing on to try again.`

async function cameraOn() {
  if (stream) return
  // Sign-Speak recommends this size: much faster, with little lost accuracy.
  stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  })
  stream.getVideoTracks()[0].onended = () => cameraOff()
  $('video').srcObject = stream
}

function cameraOff() {
  signingOff()
  disconnect()
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  $('video').srcObject = null
  drawCamera()
}

function signingOff(reason) {
  const wasSigning = isOn && review.phase === 'signing'
  isOn = false
  // Drop unfinished signing, and hold a finished message until it is sent by hand.
  if (wasSigning) review.done('')
  if (review.phase === 'countdown') review.edit(review.text)
  if (link === 'ready') {
    void session.setSending(false)
    // Stay connected briefly, so turning signing back on is instant.
    clearTimeout(pauseTimer)
    pauseTimer = setTimeout(disconnect, PAUSE_MS)
  } else {
    disconnect()
  }
  drawCamera()
  if (reason) say(explain(reason))
  else if (wasSigning) say('Signing turned off. Unfinished signing was dropped.')
}

async function signingOn() {
  isOn = true
  isFresh = false
  lastActive = Date.now()
  say('')
  clearTimeout(pauseTimer)
  if (session) {
    drawCamera()
    await session.setSending(true)
    return
  }
  link = 'connecting'
  drawCamera()
  let opened = null
  try {
    await cameraOn()
    drawCamera()
    if (!isOn) return
    opened = new SignSpeak({
      stream,
      onEvent: event => { if (session === opened) handle(event) },
      onClose: reason => {
        if (session !== opened) return
        disconnect()
        if (isOn) signingOff(reason)
      },
    })
    session = opened
    const secret = await mint()
    if (session === opened) await opened.open(secret)
  } catch (error) {
    // Signing was turned off, or restarted, while this was connecting.
    if (!isOn || session !== opened) return
    const code = error.name in ERRORS ? error.name : error.message
    disconnect()
    signingOff(code)
    if (ACCESS_ERRORS.includes(code)) forget(ERRORS[code])
  }
}

function handle(event) {
  if (event.type === 'session.waiting' || event.type === 'session.admitted') {
    link = event.type === 'session.admitted' ? 'ready' : 'waiting'
    lastActive = Date.now()
    return drawCamera()
  }
  if (event.type === 'error') return console.warn('Sign-Speak error', event.error?.code)
  if (!isOn) {
    lastItem = event.item_id ?? lastItem
    return
  }
  const isTranscript = event.type.startsWith('slr.transcript.')
  // A late result from before signing was turned off must not appear now.
  if (isTranscript && !isFresh && (event.item_id === lastItem || event.type.endsWith('.done'))) return
  if (isTranscript) lastItem = event.item_id
  lastActive = Date.now()
  switch (event.type) {
    case 'slr.started':
      return beginSigning()
    case 'sign_activity_detection.activity':
      return event.state === 'signing' ? beginSigning() : review.stopped()
    case 'slr.stopped':
      return review.stopped()
    case 'slr.transcript.delta':
      isFresh = true
      return review.delta(event.text)
    case 'slr.transcript.done':
      return finish(event.text)
  }
}

function beginSigning() {
  isFresh = true
  if (review.phase === 'signing') return
  hidePractice()
  review.signing()
}

function finish(text) {
  if (!isPractice) return review.done(text)
  review.cancel()
  $('text').value = text
  practiceText = text.trim()
  $('practice').hidden = !practiceText
}

// ---- Practice mode ----

function hidePractice() {
  $('practice').hidden = true
  $('meant-form').hidden = true
  $('meant').value = ''
}

function record(isRight, meant = '') {
  results.push({ translation: practiceText, isRight, meant, at: new Date().toISOString() })
  localStorage.setItem('results', JSON.stringify(results))
  hidePractice()
  $('text').value = ''
  drawResults()
}

const describe = r => r.isRight
  ? `RIGHT: ${r.translation}`
  : `WRONG: ${r.translation}${r.meant ? ` (signed: ${r.meant})` : ''}`

function drawResults() {
  $('results').hidden = !isPractice || !results.length
  $('score').textContent = `(${results.filter(r => r.isRight).length} of ${results.length} right)`
  $('list').replaceChildren(...results.map(r => {
    const item = document.createElement('li')
    item.textContent = describe(r)
    return item
  }))
}

function download() {
  const lines = results.map(r => `${r.at}  ${describe(r)}`)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }))
  link.download = 'handshell-results.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

// ---- Controls ----

const toggleSigning = () => (isOn ? signingOff() : void signingOn())

function forget(message = '') {
  cameraOff()
  sessionStorage.removeItem('key')
  localStorage.removeItem('invite')
  showScreen()
  if (message) alert(message)
}

$('invite-form').onsubmit = e => {
  e.preventDefault()
  localStorage.setItem('invite', $('invite').value.trim())
  $('invite').value = ''
  showScreen()
}
$('key-form').onsubmit = e => {
  e.preventDefault()
  sessionStorage.setItem('key', $('key').value.trim())
  $('key').value = ''
  showScreen()
}
$('toggle').onclick = async () => {
  if (stream) return cameraOff()
  say('')
  await cameraOn().catch(error => say(explain(error.name)))
  drawCamera()
}
$('hand').onclick = toggleSigning
$('text').onfocus = () => {
  if (!isPractice && review.phase === 'countdown') review.edit($('text').value)
}
$('text').oninput = () => review.edit($('text').value)
$('cancel').onclick = () => { review.cancel(); say('Message canceled.') }
$('send').onclick = () => review.send()
$('right').onclick = () => record(true)
$('wrong').onclick = () => { $('meant-form').hidden = false; $('meant').focus() }
$('meant-form').onsubmit = e => { e.preventDefault(); record(false, $('meant').value.trim()) }
$('export').onclick = download
$('clear').onclick = () => {
  if (!confirm('Delete all results on this computer?')) return
  results = []
  localStorage.removeItem('results')
  drawResults()
}
$('forget').onclick = () => forget()
$('seconds').value = String(review.seconds)
$('seconds').onchange = () => {
  review.seconds = Number($('seconds').value)
  localStorage.setItem('seconds', $('seconds').value)
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ['countdown', 'paused'].includes(review.phase)) return $('cancel').click()
  if (e.key !== ' ' || e.repeat || e.target.closest('input, textarea, select, button, summary')) return
  e.preventDefault()
  toggleSigning()
})
window.addEventListener('pagehide', () => cameraOff())

// Activity detection is billed for every connected minute.
setInterval(() => { if (isOn && Date.now() - lastActive > IDLE_MS) signingOff('idle') }, 10_000)
setInterval(checkLink, 5000)

showScreen()
draw()
drawResults()
void checkLink()
