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
export const HOLD_MS = 1000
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

export class HandReader {
  #hold = null // { target, since, seen, side }
  #used = null // A target that must go away before it counts: { target, seen }
  #isReviewing = false
  #raisedSeen = -Infinity
  #isRaised = false
  #wasLowered = false // Since the review began.
  /** When the last command's handshape was last seen, so it's never translated. */
  gestureSeen = -Infinity

  /**
   * @param onCommand 'hand', 'send', 'cancel', 'edit' or 'add', as soon as it
   *   has been held long enough. The hand may stay up after that: see `gestureSeen`.
   */
  constructor({ onCommand, onRaised, onHold = () => {} }) {
    Object.assign(this, { onCommand, onRaised, onHold })
  }

  /** @param hands [{ shape, score, isPointing, tip: { x, y }, palm: { x, y } }] */
  see(now, hands, isReviewing) {
    const isNew = isReviewing !== this.#isReviewing
    this.#isReviewing = isReviewing
    const side = hands.map(hand => sideOf(hand)).find(Boolean)
    const shape = SHAPES[hands.find(({ shape, score }) => SHAPES[shape] && score >= MIN_SCORE)?.shape]
    let target = side ? 'hand' : (isReviewing && shape) || null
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
      // Outside the review, a handshape that was just used still has to go away.
      if ((target ?? shape) === this.#used.target) {
        this.#used.seen = this.gestureSeen = now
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
    return Math.min(1, Math.max(0, seen - since - quiet) / (HOLD_MS - quiet))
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
    let hold = this.#hold
    // The detector may lose the handshape for a moment, but still see the hand.
    if (target === 'add' && hold && hold.target !== 'add') target = null
    if (hold && target === hold.target) hold.seen = now
    else if (target || (hold && now - hold.seen > GONE_MS)) {
      hold = this.#hold = target && { target, side, since: now, seen: now }
    }
    if (!hold || hold.seen - hold.since < HOLD_MS) return
    this.#hold = null
    this.#used = { target: hold.target, seen: now }
    this.gestureSeen = now
    this.onCommand(hold.target)
  }

  /** The camera went off. */
  reset() {
    this.#hold = this.#used = null
    this.#isReviewing = this.#isRaised = this.#wasLowered = false
    this.#raisedSeen = -Infinity
    this.onHold(null)
  }
}
