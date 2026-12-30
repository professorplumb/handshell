/** The message, the countdown in the strip, and the four buttons that go with it. */
import { Review } from './review.js'

const $ = id => document.getElementById(id)
const DONE_MS = 1500
const DEFAULT_SECONDS = 10

/**
 * @param action returns what the countdown leads to, such as "Sending"
 * @param describeOther words for the live version, or nothing to leave it out
 * @param send delivers a message and returns a word or two on how it went.
 *   It throws an error for the person if it can't.
 */
export function startReviewBox({ app, hands, say, action, describeOther, send }) {
  let done = '' // How the last message went, for a moment.
  let doneTimer

  function lowerHand() {
    if (hands.held?.progress !== 1 || hands.held.target === 'hand') return 'Paused while your hand is up'
    const [picture, name] = $(hands.held.target).children
    return `${picture.textContent} ${name.textContent}: lower your hand`
  }
  // What the strip says. The buttons show in these phases only.
  const NOTES = {
    countdown: left => `${action()} in ${left}`,
    raised: lowerHand,
    editing: () => (app.state === 'listening' ? 'Sign your correction' : ''),
    waiting: () => ({ reviewing: 'Paused. Choose what to do.', listening: 'Ready. Sign more.' })[app.state] ?? '',
    sent: () => `${action()}...`,
  }

  // Passed in, because the first call comes while `review` is still being made.
  function draw(review) {
    const { phase, shown, left, seconds } = review
    if ($('text').value !== shown) {
      $('text').value = shown
      $('text').scrollTop = $('text').scrollHeight // The newest words.
    }
    $('text').readOnly = phase === 'reading'
    $('review').hidden = !(phase in NOTES)
    $('tip').hidden = phase in NOTES
    $('cancel').disabled = $('send').disabled = phase === 'sent'
    $('edit').disabled = $('add').disabled = app.state !== 'reviewing'
    // Paused keeps a full bar: the countdown starts over.
    $('strip').style.setProperty('--left', phase === 'countdown' ? left / seconds : 1)
    $('other').hidden = !describeOther || !review.other || phase === 'reading'
    $('other').textContent = describeOther?.(review.other) ?? ''
    const note = NOTES[phase]?.(Math.ceil(left)) ?? (phase === 'idle' ? done : '')
    if ($('countdown').textContent !== note) $('countdown').textContent = note
  }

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
  for (const button of $('review').children) {
    button.onpointerdown = () => review.hold()
    button.onkeydown = e => { if (e.key === ' ') review.hold() }
  }
  const cancel = () => { review.cancel(); say('Message canceled.') }
  const sendNow = () => review.send()
  $('cancel').onclick = cancel
  $('send').onclick = sendNow
  $('edit').onclick = () => app.dispatch('edit')
  $('add').onclick = () => app.dispatch('add')
  Object.assign(hands.commands, { cancel, send: sendNow })
  $('review-setting').hidden = false
  const showSeconds = () => { $('seconds-value').textContent = `${review.seconds} seconds` }
  $('seconds').value = String(review.seconds)
  $('seconds').oninput = () => {
    review.setSeconds(Number($('seconds').value))
    localStorage.setItem('seconds', $('seconds').value)
    showSeconds()
  }
  showSeconds()
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('review').hidden) $('cancel').click()
  })
}
