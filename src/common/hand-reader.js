/**
 * Turns what the hand detector sees into commands. No camera or DOM, so it can
 * be tested. Positions run from 0 to 1, from the top left of the mirrored
 * picture, as the person sees it.
 *
 * The top corners are on/off buttons that work whenever the camera is on. The
 * gestures work only in `reviewing`, when nothing is being translated: three
 * handshapes, and `add`, which is raised hands in any other shape.
 */
export const SHAPES = { Thumb_Up: 'send', Thumb_Down: 'cancel', Pointing_Up: 'edit' }
/** The two top corners, outside the usual signing space. */
export const CORNER = { width: 0.16, height: 0.2 }

// Signs can pass through a corner, so nothing shows at first.
const QUIET_MS = 300
export const CORNER_MS = 1000
// Nothing is being signed during the review, so this can be shorter.
export const GESTURE_MS = 500
// The detector can lose a hand for a frame or two.
const GONE_MS = 350
const MIN_SCORE = 0.6
// Hands resting lower than this aren't about to sign.
const RAISED_ABOVE = 0.65

/** Which corner a pointing finger is in. `reach` 2 also counts being close to it. */
const sideOf = ({ isPointing, tip }, reach = 1) => {
  if (!isPointing || tip.y >= CORNER.height * reach) return null
  return tip.x < CORNER.width * reach ? 'left' : tip.x > 1 - CORNER.width * reach ? 'right' : null
}

/**
 * Only the index finger is out, at any angle. A V or flat hand is probably a sign.
 * @param points MediaPipe's 21 hand points, starting at the wrist
 * @param aspect the picture's width divided by its height
 */
export function isPointing(points, aspect) {
  const fromWrist = i => Math.hypot((points[i].x - points[0].x) * aspect, points[i].y - points[0].y)
  // Each finger's tip against its middle joint.
  const isOut = tip => fromWrist(tip) > fromWrist(tip - 2) * 1.1
  return isOut(8) && ![12, 16, 20].some(isOut)
}
const needed = target => (target === 'hand' ? CORNER_MS : GESTURE_MS)

export class HandReader {
  #hold = null // { target, since, seen, side }
  #used = null // A target that must go away before it counts: { target, seen }
  #isReviewing = false
  #raisedSeen = -Infinity
  #isRaised = false
  #wasLowered = false // Since the review began.

  /**
   * @param onCommand 'hand' as soon as the corner is held long enough.
   *   'send', 'cancel', 'edit' or 'add' when a held gesture is let go, like a
   *   button. So the gesture is over before anything is translated again.
   */
  constructor({ onCommand, onRaised, onHold = () => {} }) {
    Object.assign(this, { onCommand, onRaised, onHold })
  }

  /** @param hands [{ shape, score, isPointing, tip: { x, y }, palm: { x, y } }] */
  see(now, hands, isReviewing) {
    const isNew = isReviewing !== this.#isReviewing
    this.#isReviewing = isReviewing
    const side = hands.map(hand => sideOf(hand)).find(Boolean)
    let target = side ? 'hand' : null
    if (!target && isReviewing) {
      const hand = hands.find(({ shape, score }) => SHAPES[shape] && score >= MIN_SCORE)
      if (hand) target = SHAPES[hand.shape]
    }
    if (isNew) {
      if (this.#hold && this.#hold.target !== 'hand') this.#hold = null
      this.#isRaised = this.#wasLowered = false
      // The last sign of a phrase can look like a command.
      if (isReviewing && target && target !== 'hand') this.#used = { target, seen: now }
    }
    this.#watchRaised(now, hands, isReviewing && target)
    // Hands that are still up from the phrase aren't asking for anything.
    if (!target && isReviewing && this.#raisedSeen === now && this.#wasLowered) target = 'add'
    if (this.#used) {
      if (target === this.#used.target) {
        this.#used.seen = now
        target = null
      } else if (now - this.#used.seen > GONE_MS) this.#used = null
    }
    this.#follow(now, target, side)
    this.onHold(this.#hold && {
      target: this.#hold.target,
      side: this.#hold.side,
      progress: this.#progress(this.#hold),
    }, hands.map(hand => sideOf(hand, 2)).find(Boolean))
  }

  #progress({ target, since, seen }) {
    const quiet = target === 'hand' ? QUIET_MS : 0
    return Math.min(1, Math.max(0, seen - since - quiet) / (needed(target) - quiet))
  }

  /** A command stops the clock too, however low the hand is. */
  #watchRaised(now, hands, target) {
    if (target || hands.some(({ palm }) => palm.y < RAISED_ABOVE)) this.#raisedSeen = now
    if (!this.#isReviewing) return
    const isRaised = now - this.#raisedSeen <= GONE_MS
    if (!isRaised) this.#wasLowered = true
    if (isRaised === this.#isRaised) return
    this.#isRaised = isRaised
    this.onRaised(isRaised)
  }

  #follow(now, target, side) {
    const hold = this.#hold
    // A handshape on its way down looks like any raised hand.
    if (target === 'add' && hold && hold.target !== 'add') target = null
    if (hold && target === hold.target) hold.seen = now
    else if (hold && (target || now - hold.seen > GONE_MS)) {
      this.#hold = null
      // A raised hand that goes on to make a handshape meant the handshape.
      const isDone = hold.seen - hold.since >= needed(hold.target) && !(hold.target === 'add' && target)
      if (isDone) return this.onCommand(hold.target)
    }
    if (target && !this.#hold) this.#hold = { target, side, since: now, seen: now }
    if (this.#hold?.target === 'hand' && now - this.#hold.since >= CORNER_MS) {
      this.#hold = null
      this.#used = { target: 'hand', seen: now }
      this.onCommand('hand')
    }
  }

  /** The camera went off. */
  reset() {
    this.#hold = this.#used = null
    this.#isReviewing = this.#isRaised = this.#wasLowered = false
    this.#raisedSeen = -Infinity
    this.onHold(null)
  }
}
