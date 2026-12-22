/**
 * Decides when a translated message is sent. No DOM, so it can be tested.
 *
 * idle -> signing -> countdown -> (send) -> idle
 * Signing again during the countdown pauses it, then adds to the message.
 */
export class Review {
  #timer = null

  constructor({ seconds = 3, onChange = () => {}, onSend = () => {} } = {}) {
    Object.assign(this, { seconds, onChange, onSend })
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

  /** Signing is under way. `live` is the translation so far, if there is one. */
  signing(live = '') {
    this.#stopTimer()
    this.live = live || this.live
    this.#set('signing')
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

  /** Signing was turned off: drop unfinished signing, and wait for the person. */
  hold() {
    if (this.phase === 'signing') this.done('')
    if (this.phase === 'countdown') this.edit(this.text)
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
