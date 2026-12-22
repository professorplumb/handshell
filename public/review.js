/**
 * Decides when a translated message is sent. No DOM, so it can be tested.
 *
 * idle -> signing -> countdown -> (send) -> idle
 * Signing again during the countdown pauses it, then adds to the message.
 */
export class Review {
  #timer = null

  constructor({ seconds = 3, onChange = () => {}, onSend = () => {}, emptyAfterMs = 10_000 } = {}) {
    Object.assign(this, { seconds, onChange, onSend, emptyAfterMs })
    this.phase = 'idle'
    this.text = ''
    this.live = ''
    this.left = 0
    this.isEditing = false
  }

  #set(phase) {
    this.phase = phase
    this.onChange(this)
  }

  #stopTimer() {
    clearTimeout(this.#timer)
    this.#timer = null
  }

  signing() {
    this.#stopTimer()
    this.live = ''
    this.#set('signing')
  }

  delta(text) {
    if (this.phase !== 'signing') this.signing()
    this.#stopTimer()
    this.live = text
    this.#set('signing')
  }

  /** Signing stopped. If no translation follows, go back to the message. */
  stopped() {
    if (this.phase !== 'signing') return
    this.#stopTimer()
    this.#timer = setTimeout(() => this.done(''), this.emptyAfterMs)
  }

  done(text) {
    this.#stopTimer()
    this.live = ''
    this.text = [this.text.trim(), text.trim()].filter(Boolean).join(' ')
    if (!this.text) return this.#set('idle')
    if (this.isEditing) return this.#set('paused')
    this.left = this.seconds
    this.#set('countdown')
    this.#tick()
  }

  #tick() {
    this.#timer = setTimeout(() => {
      this.left -= 1
      if (this.left <= 0) return this.send()
      this.onChange(this)
      this.#tick()
    }, 1000)
  }

  edit(text) {
    this.#stopTimer()
    this.isEditing = true
    this.text = text
    this.#set('paused')
  }

  send() {
    const text = this.text.trim()
    if (!text || this.phase === 'signing') return
    this.#reset()
    this.onSend(text)
  }

  cancel() {
    this.#reset()
  }

  #reset() {
    this.#stopTimer()
    Object.assign(this, { text: '', live: '', left: 0, isEditing: false })
    this.#set('idle')
  }
}
