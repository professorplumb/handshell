import { isSigningOn } from './state.js'
import { SignSpeak } from './signspeak.js'

const QUEUE_NOTICE_MS = 8000
const NO_RESULT_MS = 10_000
const NO_WORDS_MS = 3000
const IDLE_MS = 5 * 60_000

/**
 * Connects to Sign-Speak while signing is on, and turns its events into ours.
 *
 * Every time signing turns on, this opens a new connection. Holding one open
 * without video looked faster, but recognition did not resume afterwards.
 */
export class Session {
  #app
  #camera
  #mint
  #log
  #run = null

  constructor(app, { camera, mint, log }) {
    this.#app = app
    this.#camera = camera
    this.#mint = mint
    this.#log = log
    app.subscribe(({ state }) => {
      if (isSigningOn(state) && !this.#run) void this.#start()
      if (!isSigningOn(state) && this.#run) this.#stop()
    })
  }

  async #start() {
    const run = (this.#run = { timers: {}, isSigning: false, hasWords: false, connection: null })
    const isCurrent = () => this.#run === run
    try {
      const stream = await this.#camera.ready
      if (!stream || !isCurrent()) return
      const secret = await this.#mint()
      if (!isCurrent()) return
      run.connection = new SignSpeak({
        stream,
        onEvent: event => { if (isCurrent()) this.#receive(run, event) },
        onClose: reason => { if (isCurrent()) this.#app.dispatch('sessionLost', { reason }) },
      })
      this.#rest(run)
      await run.connection.open(secret)
    } catch (error) {
      if (isCurrent()) this.#app.dispatch('sessionLost', { reason: error.message })
    }
  }

  #stop() {
    const run = this.#run
    this.#run = null
    Object.values(run.timers).forEach(clearTimeout)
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
      case 'session.waiting':
        if (!run.timers.queue) {
          this.#timer(run, 'queue', QUEUE_NOTICE_MS, () => this.#app.dispatch('queued'))
        }
        return
      case 'session.admitted':
        clearTimeout(run.timers.queue)
        return this.#app.dispatch('ready')
      case 'slr.started':
        return this.#signs(run)
      case 'sign_activity_detection.activity':
        run.isSigning = event.state === 'signing'
        if (run.isSigning) return this.#signs(run)
        return this.#awaitResult(run)
      case 'slr.stopped':
        return this.#awaitResult(run)
      case 'slr.transcript.delta':
        return this.#signs(run, event.text)
      case 'slr.transcript.done':
        clearTimeout(run.timers.result)
        run.hasWords = false
        this.#rest(run)
        this.#app.dispatch('translated', { text: event.text })
        // The next phrase can start before the last one's translation arrives.
        if (run.isSigning) this.#app.dispatch('signs')
    }
  }

  #signs(run, text = '') {
    clearTimeout(run.timers.result)
    run.hasWords ||= !!text
    this.#rest(run)
    this.#app.dispatch('signs', { text })
  }

  // Some movement isn't signing, and gets no translation.
  #awaitResult(run) {
    if (this.#app.state !== 'reading') return
    const wait = run.hasWords ? NO_RESULT_MS : NO_WORDS_MS
    this.#timer(run, 'result', wait, () => this.#app.dispatch('translated', { text: '' }))
  }
}
