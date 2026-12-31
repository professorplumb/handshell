/** The message, the countdown in the strip, and what can be done with the message. */
import { Review } from './review.js'

const $ = id => document.getElementById(id)
const DONE_MS = 1500
const DEFAULT_SECONDS = 10
const TRANSLATING = 'Translating...'

/**
 * @param action returns what the countdown leads to, such as "Sending"
 * @param describeOther words for the live version, or nothing to leave it out
 * @param send delivers a message and returns a word or two on how it went.
 *   It throws an error for the person if it can't.
 */
export function startReviewBox({ app, hands, say, action, describeOther, send }) {
  let done = '' // How the last message went, for a moment.
  let doneTimer

  /** The gesture being held, or why the clock has stopped. */
  function holding() {
    const { target } = hands.held ?? {}
    if (!target || target === 'hand') return 'Paused while your hand is up'
    return `Hold to ${$(target).textContent.trim().toLowerCase()}`
  }
  // What the strip says in each phase. In the others, it gives the app's state.
  const NOTES = {
    countdown: left => `${action()} in ${left}`,
    raised: holding,
    editing: () => (app.state === 'listening' ? 'Sign your correction' : ''),
    waiting: () => ({ reviewing: 'Paused. Choose what to do.', listening: 'Ready. Sign more.' })[app.state] ?? '',
    sent: () => `${action()}...`,
  }

  /**
   * The row under the picture depends on the app's state and on whether there is
   * a message, and on nothing else. Gestures work in `reviewing` only, all four
   * of them. In other states, a message waits, and only buttons can act on it.
   */
  function rowFor(state, hasMessage) {
    if (state === 'reviewing') return 'review'
    return hasMessage && state !== 'reading' ? 'waiting' : 'tip'
  }

  // Passed in, because the first call comes while `review` is still being made.
  function draw(review) {
    const { phase, shown, left, seconds, isTranslating } = review
    const isNewlyTranslating = isTranslating && $('translating').hidden
    $('translating').hidden = !isTranslating
    if ($('text').value !== shown || isNewlyTranslating) {
      $('text').value = shown
      $('text').scrollTop = $('text').scrollHeight // The newest words.
    }
    $('text').readOnly = phase === 'reading'
    const row = rowFor(app.state, !!review.text)
    for (const id of ['review', 'waiting', 'tip']) $(id).hidden = id !== row
    // Paused keeps a full bar: the countdown starts over.
    $('strip').style.setProperty('--left', phase === 'countdown' ? left / seconds : 1)
    $('other').hidden = !describeOther || !review.other || phase === 'reading'
    $('other').textContent = describeOther?.(review.other) ?? ''
    const note = NOTES[phase]?.(Math.ceil(left)) ?? (phase === 'idle' ? done : '')
    if ($('countdown').textContent !== note) $('countdown').textContent = note
  }

  // Each letter lights up a little after the one before it.
  $('translating').append(...[...TRANSLATING].map((letter, i) => {
    const span = document.createElement('span')
    span.textContent = letter
    span.style.setProperty('--i', i)
    return span
  }))

  const review = new Review({
    app,
    seconds: Number(localStorage.getItem('seconds') ?? DEFAULT_SECONDS),
    onChange: draw,
    onSend: deliver,
  })
  hands.onHeld = () => { if (review.phase === 'raised') draw(review) }

  async function deliver(text, other) {
    say('')
    try {
      done = `\u2713 ${await send(text, other)}`
      clearTimeout(doneTimer)
      doneTimer = setTimeout(() => { done = ''; draw(review) }, DONE_MS)
      draw(review)
    } catch (error) {
      // Keep the message, so nobody has to sign it twice.
      review.edit([text, review.text].filter(Boolean).join(' '))
      say(error.message)
    }
  }

  $('text').onfocus = () => { if (app.state === 'reviewing') review.hold() }
  $('text').oninput = () => review.edit($('text').value)
  // A click counts only on release, so stop the clock as soon as a button is pressed.
  for (const button of document.querySelectorAll('#review button, #waiting button')) {
    button.onpointerdown = () => review.hold()
    button.onkeydown = e => { if (e.key === ' ') review.hold() }
  }
  const cancel = () => { review.cancel(); say('Message canceled.') }
  const sendNow = () => review.send()
  $('cancel').onclick = $('waiting-cancel').onclick = cancel
  $('send').onclick = $('waiting-send').onclick = sendNow
  $('edit').onclick = () => app.dispatch('edit')
  $('add').onclick = () => app.dispatch('add')
  Object.assign(hands.commands, { cancel, send: sendNow })
  $('review-setting').hidden = false
  const showSeconds = () => {
    const { min, max } = $('seconds')
    $('seconds').style.setProperty('--at', (review.seconds - min) / (max - min))
    $('seconds-value').textContent = `${review.seconds} seconds`
  }
  $('seconds').value = String(review.seconds)
  $('seconds').oninput = () => {
    review.setSeconds(Number($('seconds').value))
    localStorage.setItem('seconds', $('seconds').value)
    showSeconds()
  }
  showSeconds()
  // Live text is on unless it was turned off on this computer.
  $('show-live').hidden = $('show-live-label').hidden = false
  $('show-live').checked = localStorage.getItem('show-live') !== 'no'
  const showLive = () => { review.isLiveShown = $('show-live').checked; draw(review) }
  $('show-live').onchange = () => {
    localStorage.setItem('show-live', $('show-live').checked ? 'yes' : 'no')
    showLive()
  }
  showLive()
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && rowFor(app.state, !!review.text) !== 'tip') cancel()
  })
}
