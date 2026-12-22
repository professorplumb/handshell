import { isSame } from './compare.js'

const join = (...parts) => parts.map(part => part.trim()).filter(Boolean).join(' ')

/**
 * Decides when a translated message is sent. No DOM, so it can be tested.
 *
 * idle -> signing -> countdown -> sent -> idle
 * Signing again during the countdown pauses it, then adds to the message.
 */
const TICK_MS = 100
const SENT_MS = 600

export class Review {
  #timer = null
  #endsAt = 0

  constructor({ seconds = 3, onChange = () => {}, onSend = () => {} } = {}) {
    Object.assign(this, { seconds, onChange, onSend })
    this.phase = 'idle'
    this.text = ''
    this.live = ''
    this.reading = '' // The whole message as the live text had it.
    this.left = 0
    this.isEditing = false
  }

  /** The live version, if it says something different. */
  get other() {
    return isSame(this.text, this.reading) ? '' : this.reading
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

  done(text, live = '') {
    this.#stopTimer()
    this.live = ''
    if (text.trim()) this.reading = join(this.reading, live.trim() ? live : text)
    this.text = join(this.text, text)
    if (!this.text) return this.#set('idle')
    if (this.isEditing) return this.#set('paused')
    this.left = this.seconds
    this.#endsAt = Date.now() + this.seconds * 1000
    this.#set('countdown')
    this.#tick()
  }

  // Reads the clock, because browsers slow down timers in covered windows.
  #tick() {
    this.#timer = setTimeout(() => {
      this.left = Math.max(0, (this.#endsAt - Date.now()) / 1000)
      if (!this.left) return this.send()
      this.onChange(this)
      this.#tick()
    }, TICK_MS)
  }

  /** Signing was turned off: drop unfinished signing, and wait for the person. */
  hold() {
    if (this.phase === 'signing') this.done('')
    if (this.phase === 'countdown') this.edit(this.text)
  }

  edit(text) {
    this.#stopTimer()
    this.isEditing = true
    // Once someone corrects the text, the live version is out of date.
    if (text !== this.text) this.reading = text
    this.text = text
    this.#set('paused')
  }

  send() {
    const text = this.text.trim()
    if (!text || this.phase === 'signing') return
    const { other } = this
    this.#reset('sent')
    this.#timer = setTimeout(() => this.#set('idle'), SENT_MS)
    this.onSend(text, other)
  }

  cancel() {
    this.#reset()
  }

  #reset(phase = 'idle') {
    this.#stopTimer()
    Object.assign(this, { text: '', live: '', reading: '', left: 0, isEditing: false })
    this.#set(phase)
  }
}
