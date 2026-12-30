import { isSigningOn } from './state.js'
import { isTemporary } from './mint.js'
import { FPS } from './session-config.js'
import { SignSpeak } from './signspeak.js'

const QUEUE_NOTICE_MS = 8000
const NO_RESULT_MS = 10_000
const IDLE_MS = 5 * 60_000
// Connecting usually takes about 2 seconds. Sometimes it never finishes.
const CONNECT_MS = 8000
const ADMIT_MS = 15_000
const MAX_TRIES = 3
// While connected, make sure that video is really going out.
const VIDEO_CHECK_MS = 2000
const MAX_STILL_CHECKS = 3
// Video from just before signing was noticed, so the first sign isn't lost.
// Sign-Speak's own automatic start appeared to use about this much.
const PREROLL_MS = 2500
// After a gesture is over, Sign-Speak goes on seeing the hand's way down as signing
// for about a second. Signing that lasts longer than this is real.
const SETTLE_MS = 1500
// The hand detector looks more often than this.
const GESTURE_GAP_MS = 400

// Before it has seen enough signing, the model sometimes gives a caption credit.
const FALSE_START = /^\s*captioned by(\s+asl\S*)?\W*$/i
export const clean = text => (FALSE_START.test(text) ? '' : text)

/**
 * Connects to Sign-Speak while signing is on, and turns its events into ours.
 * Sign-Speak says when hands start and stop; we decide when a phrase ends.
 *
 * Every time signing turns on, this opens a new connection. Holding one open
 * without video looked faster, but recognition did not resume afterwards.
 */
export class Session {
  #app
  #camera
  #mint
  #log
  #pauseMs
  #connect
  #hands
  #run = null

  /** `hands` reads gestures. Without it, any signing adds to the message at once. */
  constructor(app, { camera, mint, log, pauseMs, hands = { isWorking: false, gestureSeen: -Infinity }, connect = options => new SignSpeak(options) }) {
    this.#app = app
    this.#camera = camera
    this.#mint = mint
    this.#log = log
    this.#pauseMs = pauseMs
    this.#connect = connect
    this.#hands = hands
    app.subscribe(({ state, previous, event }) => {
      if (isSigningOn(state) && !this.#run) void this.#start()
      if (!isSigningOn(state) && this.#run) this.#stop()
      if (this.#run && event.type === 'raised') this.#run.loweredAt = Infinity
      if (this.#run && event.type === 'lowered') this.#run.loweredAt = performance.now()
      if (this.#run && state !== previous) this.#follow(this.#run, state, previous)
    })
  }

  async #start() {
    // `attempt` names a connection, so late news from an old one is ignored.
    const run = (this.#run = { timers: {}, attempt: 1, triesLeft: MAX_TRIES, stream: null, connection: null })
    this.#app.dispatch('step', { step: 'camera' })
    run.stream = await this.#camera.ready
    // Without a stream, the camera has already said why.
    if (run.stream && this.#run === run) await this.#open(run)
  }

  async #open(run) {
    const { attempt, stream } = run
    const isCurrent = () => this.#run === run && run.attempt === attempt
    run.triesLeft -= 1
    Object.assign(run, { isReady: false, isOpen: false, preroll: 0, stoppedAt: 0, isSigning: false, isSettling: false, loweredAt: -Infinity, live: '', frames: 0, stillChecks: 0 })
    try {
      this.#app.dispatch('step', { step: 'secret' })
      const secret = await this.#mint()
      if (!isCurrent()) return
      this.#app.dispatch('step', { step: 'connect' })
      this.#timer(run, 'connect', CONNECT_MS, () => this.#retry(run, 'no_answer'))
      run.connection = this.#connect({
        stream,
        log: detail => this.#log({ ...detail, attempt }, 'connection'),
        onEvent: event => { if (isCurrent()) this.#receive(run, event) },
        onClose: reason => {
          if (!isCurrent()) return
          if (reason === 'connection_lost' && !run.isReady) return this.#retry(run, reason)
          this.#app.dispatch('sessionLost', { reason })
        },
      })
      await run.connection.open(secret)
    } catch (error) {
      if (!isCurrent()) return
      // A network failure is worth another try. A refusal isn't.
      if (error instanceof TypeError || isTemporary(error)) return this.#retry(run, error.message)
      this.#app.dispatch('sessionLost', { reason: error.message })
    }
  }

  /** Drops this connection and opens a new one, a few times at most. */
  #retry(run, reason) {
    this.#log({ type: 'retry', reason, attempt: run.attempt }, 'connection')
    if (!run.triesLeft) return this.#app.dispatch('sessionLost', { reason: 'connect_timeout' })
    const old = run.connection
    this.#clear(run)
    run.connection = null
    run.attempt += 1
    old?.close()
    this.#app.dispatch('reconnecting')
    if (this.#run === run) void this.#open(run)
  }

  /** Sometimes a connection is ready but carries no video, so nothing is read. */
  #watchVideo(run, connection) {
    this.#timer(run, 'video', VIDEO_CHECK_MS, async () => {
      const frames = await connection.framesSent()
      if (this.#run !== run || run.connection !== connection) return
      if (frames !== null && frames <= run.frames) {
        run.stillChecks += 1
        const isMuted = !!run.stream.getVideoTracks()[0]?.muted
        this.#log({ type: 'no_new_frames', frames, state: isMuted ? 'camera_muted' : 'camera_ok' }, 'connection')
        if (run.stillChecks >= MAX_STILL_CHECKS) {
          return isMuted ? this.#app.dispatch('cameraLost', { reason: 'camera_timeout' }) : this.#retry(run, 'no_video')
        }
      } else if (frames !== null) {
        if (!run.frames) this.#log({ type: 'video_flowing', frames }, 'connection')
        Object.assign(run, { frames, stillChecks: 0, triesLeft: MAX_TRIES }) // It works.
      }
      this.#watchVideo(run, connection)
    })
  }

  #clear(run) {
    Object.values(run.timers).forEach(clearTimeout)
    run.timers = {}
  }

  #stop() {
    const run = this.#run
    this.#run = null
    this.#clear(run)
    run.connection?.close()
  }

  #timer(run, name, ms, action) {
    clearTimeout(run.timers[name])
    run.timers[name] = setTimeout(action, ms)
  }

  // Activity detection is billed for every connected minute.
  #rest(run) {
    this.#timer(run, 'idle', IDLE_MS, () => this.#app.dispatch('sessionLost', { reason: 'idle' }))
  }

  #receive(run, event) {
    this.#log(event)
    switch (event.type) {
      case 'session.created':
        return this.#timer(run, 'connect', ADMIT_MS, () => this.#retry(run, 'not_admitted'))
      case 'session.waiting':
        clearTimeout(run.timers.connect) // In line, which can take minutes.
        if (!run.timers.queue) {
          this.#timer(run, 'queue', QUEUE_NOTICE_MS, () => this.#app.dispatch('queued'))
        }
        return
      case 'session.admitted':
        clearTimeout(run.timers.queue)
        clearTimeout(run.timers.connect)
        run.isReady = true
        run.stoppedAt = performance.now()
        this.#watchVideo(run, run.connection)
        return this.#app.dispatch('ready')
      case 'error':
        // Its limit isn't documented: if ours is refused, start without it.
        if (event.error?.code === 'invalid_parameter' && run.isOpen && run.preroll) {
          run.preroll = 0
          this.#send(run, 'slr.start')
        }
        return
      case 'sign_activity_detection.activity':
        run.isSigning = event.state === 'signing'
        if (this.#app.state === 'reviewing') return this.#addWithoutGestures(run)
        if (run.isSettling) return run.isSigning || this.#isGesturing() || this.#settled(run)
        return run.isSigning ? this.#begin(run) : this.#pause(run)
      case 'slr.transcript.delta':
        run.live = clean(event.text)
        return this.#signs(run, run.live)
      case 'slr.transcript.done':
        clearTimeout(run.timers.result)
        this.#rest(run)
        // The next phrase can start before the last one's translation arrives.
        this.#app.dispatch(run.isOpen ? 'phrase' : 'translated', { text: clean(event.text), live: run.live })
        run.live = ''
    }
  }

  #send(run, type, fields) {
    this.#log({ type, ...fields }, 'sent')
    run.connection.send(type, fields)
  }

  /** What a change of mode means for recognition. */
  #follow(run, state, previous) {
    clearTimeout(run.timers.settle)
    run.isSettling = false
    if (state === 'reviewing') return this.#addWithoutGestures(run)
    if (previous !== 'reviewing' || state !== 'listening') return
    // Sent by the clock or a button, so there is no gesture to keep out.
    const hadGesture = performance.now() - run.loweredAt < SETTLE_MS
    run.loweredAt = -Infinity
    if (!hadGesture) return run.isSigning && this.#begin(run)
    run.stoppedAt = performance.now()
    run.isSettling = true
    const check = () => {
      // The hand can stay up as long as it likes. None of that is translated.
      const seen = this.#hands.gestureSeen
      run.stoppedAt = Math.max(run.stoppedAt, seen)
      const left = seen + SETTLE_MS - performance.now()
      if (left > 0) return this.#timer(run, 'settle', left, check)
      // Sign-Speak won't say again that signing started, if it never stopped.
      if (!run.isSigning) return this.#settled(run)
      run.isSettling = false
      this.#begin(run)
    }
    this.#timer(run, 'settle', SETTLE_MS, check)
  }

  #isGesturing() {
    return performance.now() - this.#hands.gestureSeen < GESTURE_GAP_MS
  }

  /** The hands are down. The next phrase never reaches back into the gesture. */
  #settled(run) {
    clearTimeout(run.timers.settle)
    run.isSettling = false
    run.stoppedAt = performance.now()
  }

  /** During the review only gestures count, unless they can't be read. */
  #addWithoutGestures(run) {
    if (run.isSigning && !this.#hands.isWorking) this.#app.dispatch('add')
  }

  #begin(run) {
    clearTimeout(run.timers.pause)
    if (!run.isOpen) {
      run.isOpen = true
      // Never reach back into the previous phrase.
      const ms = Math.min(PREROLL_MS, performance.now() - run.stoppedAt)
      run.preroll = Math.round((ms * FPS) / 1000)
      this.#send(run, 'slr.start', { preroll_frames: run.preroll })
    }
    this.#signs(run)
  }

  /** Hands stopped. Keep reading for a moment, in case it's only a pause. */
  #pause(run) {
    if (!run.isOpen) return
    this.#timer(run, 'pause', this.#pauseMs(), () => {
      run.isOpen = false
      run.stoppedAt = performance.now()
      this.#send(run, 'slr.stop')
      this.#awaitResult(run)
    })
  }

  #signs(run, text = '') {
    clearTimeout(run.timers.result)
    this.#rest(run)
    this.#app.dispatch('signs', { text })
  }

  // Some movement isn't signing, and gets no translation.
  #awaitResult(run) {
    if (this.#app.state !== 'reading') return
    this.#timer(run, 'result', NO_RESULT_MS, () => this.#app.dispatch('translated', { text: '' }))
  }
}
