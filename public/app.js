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
  connection_lost: 'The connection to Sign-Speak was lost. Turn the camera on to reconnect.',
  idle: 'Camera turned off after 5 minutes without signing.',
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

let stream = null
let session = null
let state = 'off'
let isManual = false
let lastActive = 0

const LABELS = { connecting: 'Connecting...', waiting: 'Waiting for a free slot...', ready: 'Ready. Start signing.' }

function drawCamera() {
  const isLive = !!stream
  const isReady = state === 'ready'
  const phase = isReady && review.phase === 'signing' ? 'signing'
    : isReady && review.phase === 'countdown' ? 'countdown' : state
  $('camera').dataset.state = phase
  $('camera-off').hidden = isLive
  $('status').textContent = phase === 'signing' ? 'Signing...'
    : phase === 'countdown' ? 'Check your message' : LABELS[state] ?? ''
  $('toggle').textContent = isLive ? 'Turn off camera' : 'Turn on camera'
  $('manual').disabled = !isReady
  $('manual').textContent = isManual ? 'Stop signing' : 'Start signing'
}

function setState(next) {
  state = next
  drawCamera()
}

function turnOff(reason) {
  const closing = session
  session = null
  closing?.close()
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  $('video').srcObject = null
  isManual = false
  if (review.phase === 'signing') review.done('')
  setState('off')
  if (reason) say(ERRORS[reason] ?? `Something went wrong (${reason}). Turn the camera on to try again.`)
}

async function turnOn() {
  say('')
  $('toggle').disabled = true
  try {
    // Sign-Speak recommends this size: much faster, with little lost accuracy.
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    })
    $('video').srcObject = stream
    setState('connecting')
    const opened = new SignSpeak({
      stream,
      onEvent: event => { if (session === opened) handle(event) },
      onClose: reason => { if (session === opened) turnOff(reason) },
    })
    session = opened
    lastActive = Date.now()
    await opened.open(await mint())
  } catch (error) {
    const code = error.name in ERRORS ? error.name : error.message
    turnOff(code)
    if (ACCESS_ERRORS.includes(code)) forget(ERRORS[code])
  } finally {
    $('toggle').disabled = false
  }
}

function handle(event) {
  switch (event.type) {
    case 'session.waiting':
      return setState('waiting')
    case 'session.admitted':
      lastActive = Date.now()
      return setState('ready')
    case 'slr.started':
      lastActive = Date.now()
      return beginSigning()
    case 'sign_activity_detection.activity':
      lastActive = Date.now()
      return event.state === 'signing' ? beginSigning() : review.stopped()
    case 'slr.stopped':
      return review.stopped()
    case 'slr.transcript.delta':
      lastActive = Date.now()
      return review.delta(event.text)
    case 'slr.transcript.done':
      lastActive = Date.now()
      isManual = false
      return finish(event.text)
    case 'error':
      console.warn('Sign-Speak error', event.error?.code)
  }
}

function beginSigning() {
  if (review.phase === 'signing') return
  hidePractice()
  review.signing()
}

function toggleManual() {
  if (state !== 'ready') return
  isManual = !isManual
  session.send(isManual ? 'slr.start' : 'slr.stop')
  drawCamera()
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

function forget(message = '') {
  turnOff()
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
$('toggle').onclick = () => (stream ? turnOff() : turnOn())
$('manual').onclick = toggleManual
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
  toggleManual()
})
window.addEventListener('pagehide', () => turnOff())

// Activity detection is billed for every connected minute.
setInterval(() => { if (session && Date.now() - lastActive > IDLE_MS) turnOff('idle') }, 10_000)
setInterval(checkLink, 5000)

showScreen()
draw()
drawResults()
void checkLink()
