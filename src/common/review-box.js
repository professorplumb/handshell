/** The translation box, with its countdown, Cancel and Send buttons. */
import { Review } from './review.js'
import { isConnected } from './state.js'

const $ = id => document.getElementById(id)

/**
 * @param action returns what the countdown leads to, such as "Sending"
 * @param describeOther words for the live version, or nothing to leave it out
 * @param send delivers a message. It throws an error for the person if it can't.
 */
export function startReviewBox({ app, hands, say, action, describeOther, send }) {
  // The review controls show in these phases only.
  const NOTES = {
    countdown: left => `${action()} in ${left}. ${hands.isWorking ? 'Raise a hand' : 'Sign again'} to add more.`,
    raised: () => 'Paused. Lower your hands to continue.',
    editing: () => 'Sign your correction.',
    waiting: () => (isConnected(app.state) ? 'Paused. Send it, or sign to add more.' : 'Paused. Continue when you are ready.'),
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
    $('cancel').disabled = $('send').disabled = phase === 'sent'
    $('bar').value = phase === 'countdown' ? left / seconds : 0
    $('other').hidden = !describeOther || !review.other || phase === 'reading'
    $('other').textContent = describeOther?.(review.other) ?? ''
    const note = NOTES[phase]?.(Math.ceil(left)) ?? ''
    if ($('countdown').textContent !== note) $('countdown').textContent = note
  }

  const review = new Review({
    app,
    seconds: Number(localStorage.getItem('seconds') ?? 3),
    onChange: draw,
    onSend: deliver,
  })

  async function deliver(text, other) {
    say(`${action()}...`)
    try {
      await send(text, other)
    } catch (error) {
      // Keep the message, so nobody has to sign it twice.
      review.edit([text, review.text].filter(Boolean).join(' '))
      say(error.message)
    }
  }

  $('text').onfocus = () => { if (app.state === 'reviewing') review.hold() }
  $('text').oninput = () => review.edit($('text').value)
  // A click counts only on release, so stop the clock as soon as a button is pressed.
  for (const button of [$('cancel'), $('send')]) {
    button.onpointerdown = () => review.hold()
    button.onkeydown = e => { if (e.key === ' ') review.hold() }
  }
  const cancel = () => { review.cancel(); say('Message canceled.') }
  const sendNow = () => review.send()
  $('cancel').onclick = cancel
  $('send').onclick = sendNow
  Object.assign(hands.commands, { cancel, send: sendNow })
  $('review-setting').hidden = false
  $('seconds').value = String(review.seconds)
  $('seconds').onchange = () => {
    review.seconds = Number($('seconds').value)
    localStorage.setItem('seconds', $('seconds').value)
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('review').hidden) $('cancel').click()
  })
}
