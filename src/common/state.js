/**
 * The app is always in exactly one of these states. Components subscribe and
 * update themselves; nothing else decides whether we are listening.
 *
 *   off        camera off, signing off
 *   preview    camera on,  signing off
 *   starting   signing on, connecting to Sign-Speak
 *   waiting    signing on, in line for a free Sign-Speak slot
 *   listening  signing on, no signing right now
 *   reading    signing on, translating
 *   reviewing  signing on, but hands give commands and aren't translated
 *
 * Each input has one event, whatever sends it:
 *   hand       the Signing button, the spacebar, or a fingertip in the corner
 *   translated a phrase ended. This is the only way into `reviewing`
 *   reviewed   sent or canceled, by gesture, button or clock, or nothing to review
 *   edit       the edit gesture: the next phrase corrects the message
 *   resume     hands went on signing: the next phrase adds to the message
 *
 * Nothing may wait in `starting` for ever: Session gives each step a time limit,
 * then tries again (`reconnecting`) or gives up with a reason (`sessionLost`).
 *
 * Turning signing on also turns the camera on. Turning the camera off also
 * turns signing off. So "camera off, signing on" can't happen.
 */
const whileSigningIsOn = {
  camera: 'off',
  hand: 'preview',
  cameraLost: 'off',
  sessionLost: 'preview',
}

export const TRANSITIONS = {
  off: { camera: 'preview', hand: 'starting' },
  preview: { camera: 'off', hand: 'starting', cameraLost: 'off' },
  starting: { ...whileSigningIsOn, step: 'starting', reconnecting: 'starting', queued: 'waiting', ready: 'listening' },
  waiting: { ...whileSigningIsOn, reconnecting: 'starting', ready: 'listening' },
  listening: { ...whileSigningIsOn, reconnecting: 'starting', signs: 'reading', translated: 'reviewing' },
  // `phrase` is a translation that arrives when the next phrase has already begun.
  reading: { ...whileSigningIsOn, reconnecting: 'starting', signs: 'reading', phrase: 'reading', translated: 'reviewing' },
  // `raised` and `lowered` only stop and restart the clock.
  reviewing: {
    ...whileSigningIsOn, reconnecting: 'starting', translated: 'reviewing', raised: 'reviewing', lowered: 'reviewing',
    reviewed: 'listening', edit: 'listening', resume: 'reading',
  },
}

export const isCameraOn = state => state !== 'off'
export const isSigningOn = state => state !== 'off' && state !== 'preview'
export const isConnected = state => ['listening', 'reading', 'reviewing'].includes(state)

export class App {
  state = 'off'
  #listeners = []
  #queue = []
  #isRunning = false

  /** The listener gets { state, previous, event } after every accepted event. */
  subscribe(listener) {
    this.#listeners.push(listener)
    listener({ state: this.state, previous: this.state, event: { type: 'init' } })
  }

  /** Events that make no sense in the current state are ignored. */
  dispatch(type, data = {}) {
    this.#queue.push({ ...data, type })
    if (this.#isRunning) return
    this.#isRunning = true
    try {
      while (this.#queue.length) {
        const event = this.#queue.shift()
        const next = TRANSITIONS[this.state][event.type]
        if (!next) continue
        const previous = this.state
        this.state = next
        for (const listener of this.#listeners) listener({ state: next, previous, event })
      }
    } finally {
      this.#isRunning = false
    }
  }
}
