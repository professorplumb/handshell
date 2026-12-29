/**
 * Turns what the hand detector sees into commands. No camera or DOM, so it can
 * be tested. Positions run from 0 to 1, from the top left of the mirrored
 * picture, as the person sees it.
 *
 * The corner is an on/off button that works whenever the camera is on. The
 * handshapes work only in `reviewing`, when nothing is being translated.
 */
export const SHAPES = { Thumb_Up: 'send', Thumb_Down: 'cancel', Pointing_Up: 'edit' }
/** The top right corner, outside the usual signing space. */
export const CORNER = { left: 0.84, bottom: 0.2 }

export const HOLD_MS = 700
// The detector can lose a hand for a frame or two.
const GONE_MS = 350
const MIN_SCORE = 0.6
// Hands resting lower than this aren't about to sign.
const RAISED_ABOVE = 0.65

const isInCorner = ({ tip }) => tip.x > CORNER.left && tip.y < CORNER.bottom

export class HandReader {
  #hold = null // { target, since, seen }
  #used = null // A target that must go away before it counts: { target, seen }
  #isReviewing = false
  #raisedSeen = -Infinity
  #isRaised = false

  /**
   * @param onCommand 'hand' as soon as the corner is held long enough.
   *   'send', 'cancel' or 'edit' when a held handshape is let go, like a button.
   *   So the handshape is over before anything is translated again.
   */
  constructor({ onCommand, onRaised, onHold = () => {} }) {
    Object.assign(this, { onCommand, onRaised, onHold })
  }

  /** Is the person part way through a command? */
  get isBusy() {
    return !!this.#hold
  }

  /** @param hands [{ shape, score, tip: { x, y }, palm: { x, y } }] */
  see(now, hands, isReviewing) {
    const isNew = isReviewing !== this.#isReviewing
    this.#isReviewing = isReviewing
    let target = hands.some(isInCorner) ? 'hand' : null
    if (!target && isReviewing) {
      const hand = hands.find(({ shape, score }) => SHAPES[shape] && score >= MIN_SCORE)
      if (hand) target = SHAPES[hand.shape]
    }
    if (isNew) {
      if (this.#hold && this.#hold.target !== 'hand') this.#hold = null
      this.#isRaised = false
      // The last sign of a phrase can look like a command.
      if (isReviewing && target && target !== 'hand') this.#used = { target, seen: now }
    }
    if (isReviewing) this.#watchRaised(now, hands)
    if (this.#used) {
      if (target === this.#used.target) {
        this.#used.seen = now
        target = null
      } else if (now - this.#used.seen > GONE_MS) this.#used = null
    }
    this.#follow(now, target)
    this.onHold(this.#hold && {
      target: this.#hold.target,
      progress: Math.min(1, (this.#hold.seen - this.#hold.since) / HOLD_MS),
    })
  }

  #watchRaised(now, hands) {
    if (hands.some(({ palm }) => palm.y < RAISED_ABOVE)) this.#raisedSeen = now
    const isRaised = now - this.#raisedSeen <= GONE_MS
    if (isRaised === this.#isRaised) return
    this.#isRaised = isRaised
    this.onRaised(isRaised)
  }

  #follow(now, target) {
    const hold = this.#hold
    if (hold && target === hold.target) hold.seen = now
    else if (hold && (target || now - hold.seen > GONE_MS)) {
      this.#hold = null
      if (hold.seen - hold.since >= HOLD_MS) return this.onCommand(hold.target)
    }
    if (target && !this.#hold) this.#hold = { target, since: now, seen: now }
    if (this.#hold?.target === 'hand' && now - this.#hold.since >= HOLD_MS) {
      this.#hold = null
      this.#used = { target: 'hand', seen: now }
      this.onCommand('hand')
    }
  }

  /** The camera went off. */
  reset() {
    this.#hold = this.#used = null
    this.#isReviewing = this.#isRaised = false
    this.#raisedSeen = -Infinity
    this.onHold(null)
  }
}
