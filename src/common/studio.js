/**
 * The camera, signing buttons and settings. The web page and the Chrome
 * extension's panel both use this, with the same element ids.
 */
import { drawGestures, toggleButton } from './button.js'
import { Camera } from './camera.js'
import { record, recordSignSpeak, saveLog } from './log.js'
import { Hands } from './hands.js'
import { showHands } from './hand-guide.js'
import { explain, isAccessProblem } from './reasons.js'
import { DEFAULT_MODEL, MODELS, isUsableModel } from './session-config.js'
import { Session } from './session.js'
import { App, isCameraOn, isConnected, isSigningOn } from './state.js'

const $ = id => document.getElementById(id)

const LABELS = {
  off: 'Camera is off',
  preview: 'Signing is off',
  starting: 'Getting ready...',
  waiting: 'Waiting for a free slot...',
  listening: 'Ready for signing',
  reading: 'Reading your signing...',
  reviewing: 'Check your message',
}

// What `starting` is waiting for, so a slow step can be named.
const STEPS = {
  camera: 'Starting the camera...',
  secret: 'Contacting the server...',
  connect: 'Connecting to Sign-Speak...',
}
const SLOW_MS = 5000
// Only our own server sleeps. With a person's own key, it isn't used at all.
const SLOW_SERVER = 'The Handshell ASL server may be waking up. This can take a minute.'
const SLOW_SIGN_SPEAK = 'Sign-Speak is taking longer than usual to answer.'

/** A setting that is remembered on this computer. */
function remember(select, name, fallback) {
  select.value = localStorage.getItem(name) ?? fallback
  if (!select.value) select.value = fallback
  select.addEventListener('change', () => localStorage.setItem(name, select.value))
}

/**
 * @param mint gets a session secret for a model
 * @param usesKey whether `mint` asks Sign-Speak directly, and not our server
 * @param onAccessProblem called with a reason when a code or key is refused
 * @param explainFirst can replace the usual message for an event, or return nothing
 */
export function startStudio({ mint, usesKey, onAccessProblem, explainFirst = () => undefined }) {
  const app = new App()
  const say = text => { $('message').textContent = text }

  app.subscribe(({ state, previous, event }) => {
    record('app', { event: event.type, state: `${previous} > ${state}`, step: event.step, reason: event.reason })
  })

  for (const { id, name, note, isDisabled } of MODELS) {
    const option = new Option(`${name} (${note})`, id)
    option.disabled = !!isDisabled
    $('model').append(option)
  }
  remember($('model'), 'model', DEFAULT_MODEL)
  if (!isUsableModel($('model').value)) $('model').value = DEFAULT_MODEL
  $('model').addEventListener('change', () => {
    if (isSigningOn(app.state)) say('Turn signing off and on to use the new model.')
  })
  remember($('pause'), 'pause', '1000')

  drawGestures()
  const camera = new Camera(app, $('video'))
  const guide = showHands(app)
  const hands = new Hands(app, $('video'), {
    log: detail => record('hands', detail),
    onHold: guide.hold,
    onWorking: () => guide.show(hands),
    onCommand: guide.used,
  })
  new Session(app, {
    camera,
    hands,
    mint: () => {
      record('app', { model: $('model').value })
      return mint($('model').value)
    },
    log: recordSignSpeak,
    pauseMs: () => Number($('pause').value),
  })

  $('controls').append(
    toggleButton(app, { id: 'camera-button', icon: 'camera', name: 'Camera', press: 'camera', isOn: isCameraOn }),
    toggleButton(app, { id: 'hand-button', icon: 'handshell', name: 'Signing', press: 'hand', isOn: isSigningOn }),
  )

  $('start-camera').onclick = () => app.dispatch('camera')

  let slow
  let isNoticeShown = false
  const notice = text => { isNoticeShown = true; say(text) }
  app.subscribe(({ state, event }) => {
    clearTimeout(slow)
    const isOurServer = event.step === 'secret' && !usesKey()
    const step = event.step === 'secret' && !isOurServer ? 'connect' : event.step
    $('status').textContent = (event.type === 'step' && STEPS[step]) || LABELS[state]
    if (event.type === 'reconnecting') notice('That took too long. Trying again...')
    // Our server has answered, so it's awake.
    if (event.step === 'connect' && $('message').textContent === SLOW_SERVER) say('')
    if (event.type === 'ready' && isNoticeShown) {
      isNoticeShown = false
      say('')
    }
    if (event.step === 'secret' || event.step === 'connect') {
      slow = setTimeout(() => notice(isOurServer ? SLOW_SERVER : SLOW_SIGN_SPEAK), SLOW_MS)
    }
  })

  app.subscribe(({ state }) => {
    $('camera').dataset.state = state
    $('text').classList.toggle('off', !isSigningOn(state))
    document.title = `${isConnected(state) ? 'Signing ON' : 'Signing off'} - Handshell ASL`
  })

  let hasUnfinished = false
  app.subscribe(({ state, previous, event }) => {
    // Reaching for the corner looks like signing too, but has no words.
    const isDropped = hasUnfinished && previous === 'reading' && !isSigningOn(state)
    hasUnfinished = state === 'reading' && event.type !== 'phrase' && (hasUnfinished || !!event.text)
    if (event.reason) {
      say(explainFirst(event, previous) ?? explain(event.reason))
      if (isAccessProblem(event.reason)) onAccessProblem(event.reason)
    } else if (isDropped) {
      say('Signing turned off. Unfinished signing was dropped.')
    } else if (event.type === 'hand' || event.type === 'camera') {
      say('')
    }
  })

  $('save-log').onclick = saveLog
  document.addEventListener('keydown', e => {
    if (e.key !== ' ' || e.repeat || $('studio').hidden) return
    if (e.target.closest('input, select, button, summary, textarea:not([readonly])')) return
    e.preventDefault()
    app.dispatch('hand')
  })

  const turnOff = () => { if (isCameraOn(app.state)) app.dispatch('camera') }
  window.addEventListener('pagehide', turnOff)
  return { app, hands, say, turnOff }
}

/** The first screen: an invite code or an API key. */
export function startSetup({ useInvite, useKey, forget, turnOff }) {
  const show = (hasAccess, message = '') => {
    $('setup').hidden = hasAccess
    $('studio').hidden = !hasAccess
    if (hasAccess && !localStorage.getItem('new-guide-seen')) {
      localStorage.setItem('new-guide-seen', 'yes')
      $('guide').showPopover()
    }
    $('setup-message').textContent = message
  }
  const onSubmit = (form, input, use, slowNotice) => {
    $(form).onsubmit = async e => {
      e.preventDefault()
      const value = $(input).value.trim()
      if (!value) return
      const buttons = $('setup').querySelectorAll('button')
      const slow = setTimeout(() => show(false, `Still checking. ${slowNotice}`), SLOW_MS)
      show(false, 'Checking...')
      for (const button of buttons) button.disabled = true
      try {
        await use(value)
        $(input).value = ''
        show(true)
      } catch (error) {
        // What they typed stays, so a small mistake is easy to fix.
        show(false, explain(error.message, 'Try again.'))
        $(input).focus()
      } finally {
        clearTimeout(slow)
        for (const button of buttons) button.disabled = false
      }
    }
  }
  onSubmit('invite-form', 'invite', useInvite, SLOW_SERVER)
  onSubmit('key-form', 'key', useKey, SLOW_SIGN_SPEAK)

  const reset = async (message = '') => {
    turnOff()
    await forget()
    show(false, message)
  }
  $('forget').onclick = () => reset()
  return { show, reset }
}
