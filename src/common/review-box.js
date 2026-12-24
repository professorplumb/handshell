/** The translation box, with its countdown, Cancel and Send buttons. */
import { Review } from './review.js'
import { isSigningOn } from './state.js'

const SLIDE_PX = 40
const $ = id => document.getElementById(id)

/**
 * @param action returns what the countdown leads to, such as "Sending"
 * @param describeOther words for the live version, or nothing to leave it out
 * @param send delivers a message. It throws an error for the person if it can't.
 */
export function startReviewBox({ app, say, action, describeOther, send }) {
  const review = new Review({
    seconds: Number(localStorage.getItem('seconds') ?? 3),
    onChange: draw,
    onSend: deliver,
  })

  app.subscribe(({ state, event }) => {
    if (event.type === 'signs') review.signing(event.text)
    // A new connection can't finish what the old one was reading.
    if (event.type === 'reconnecting' && review.phase === 'signing') review.done('')
    if (event.type === 'translated') review.done(event.text, event.live)
    if (!isSigningOn(state)) review.hold()
  })

  // The review controls show in these phases only.
  const NOTES = {
    countdown: left => `${action()} in ${left}. Sign again to add more.`,
    paused: () => 'Paused. Continue when you are ready.',
    sent: () => `${action()}...`,
  }

  function draw() {
    const { phase, text, live, left, seconds } = review
    const shown = [text, live].filter(Boolean).join(' ')
    if ($('text').value !== shown) $('text').value = shown
    $('text').readOnly = phase === 'signing'
    $('review').hidden = !(phase in NOTES)
    $('cancel').disabled = $('send').disabled = phase === 'sent'
    $('bar').value = phase === 'countdown' ? left / seconds : 0
    $('other').hidden = !describeOther || !review.other || phase === 'signing'
    $('other').textContent = describeOther?.(review.other) ?? ''
    const note = NOTES[phase]?.(Math.ceil(left)) ?? ''
    if ($('countdown').textContent !== note) $('countdown').textContent = note
  }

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

  /**
   * A click counts only on release, so stop the clock as soon as a button is
   * pressed. Capturing the pointer means a small slide off the button still
   * counts. A long one doesn't, so people can change their mind.
   */
  function onPress(button, action) {
    button.onpointerdown = e => {
      button.setPointerCapture(e.pointerId)
      review.hold()
    }
    button.onkeydown = e => { if (e.key === ' ') review.hold() }
    button.onclick = e => {
      const { left, right, top, bottom } = button.getBoundingClientRect()
      const isNear = e.clientX > left - SLIDE_PX && e.clientX < right + SLIDE_PX
        && e.clientY > top - SLIDE_PX && e.clientY < bottom + SLIDE_PX
      if (!e.detail || isNear) action() // Keys and scripts have no position.
    }
  }

  $('text').onfocus = () => { if (review.phase === 'countdown') review.hold() }
  $('text').oninput = () => review.edit($('text').value)
  onPress($('cancel'), () => { review.cancel(); say('Message canceled.') })
  onPress($('send'), () => review.send())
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
