import { isSame } from './compare.js'

export const EDIT = '[Edit]'
const TICK_MS = 100
const SENT_MS = 600

/** Edits go on a line of their own. */
const append = (text, more, isEdit) =>
  (isEdit ? `${text.trim()}\n${EDIT} ${more.trim()}` : [text, more].map(part => part.trim()).filter(Boolean).join(' '))

/**
 * The message being put together, and the clock that sends it. No DOM, so it
 * can be tested. It follows the app's state: the clock runs only in `reviewing`.
 * In every other state, a message just waits.
 */
export class Review {
  text = ''
  live = ''
  reading = '' // The whole message as the live text had it.
  left = 0
  isHeld = false // The person is typing or pressing a button.
  isRaised = false
  isSent = false
  isLiveShown = true
  #isEdit = false // The next phrase is an edit.
  #state = 'off'
  #app
  #timer = null
  #sentTimer = null
  #endsAt = 0

  constructor({ app, seconds = 10, onChange = () => {}, onSend = () => {} }) {
    Object.assign(this, { seconds, onChange, onSend })
    this.#app = app
    app.subscribe(change => this.#follow(change))
  }

  #follow({ state, previous, event }) {
    this.#state = state
    if (event.type === 'signs') this.live = event.text || this.live
    if (event.type === 'phrase' || event.type === 'translated') this.#add(event.text, event.live)
    if (event.type === 'edit') this.#isEdit = true
    // They chose to go on signing, so the clock may run again after that.
    if (event.type === 'edit' || event.type === 'add') this.isHeld = false
    if (state !== 'reading') this.live = '' // Unfinished signing is dropped.
    if (state !== 'reviewing') this.#stop()
    else if (!this.text) return this.#app.dispatch('reviewed')
    // The correction had no words in it, so go on waiting for one.
    else if (this.#isEdit) return this.#app.dispatch('edit')
    else {
      if (event.type === 'raised' || event.type === 'lowered') this.isRaised = event.type === 'raised'
      else if (previous !== 'reviewing') this.isRaised = false
      this.#start()
    }
    this.onChange(this)
  }

  #add(text, live = '') {
    this.live = ''
    if (!text.trim()) return
    this.isSent = false
    this.reading = append(this.reading, live.trim() ? live : text, this.#isEdit)
    this.text = append(this.text, text, this.#isEdit)
    this.#isEdit = false
  }

  /** What the box shows: the message, and what is being signed now. */
  get shown() {
    const live = this.isLiveShown ? this.live : ''
    return live || this.#isEdit ? append(this.text, live, this.#isEdit) : this.text
  }

  /** Something is being signed, and the live version of it is hidden. */
  get isTranslating() {
    return this.#state === 'reading' && !this.isLiveShown
  }

  /** The live version, if it says something different. */
  get other() {
    return isSame(this.text, this.reading) ? '' : this.reading
  }

  /** What to tell the person. */
  get phase() {
    if (this.#state === 'reading') return 'reading'
    if (this.isSent) return 'sent'
    if (!this.text) return 'idle'
    if (this.#isEdit) return 'editing'
    if (this.#state !== 'reviewing' || this.isHeld) return 'waiting'
    return this.isRaised ? 'raised' : 'countdown'
  }

  #stop() {
    clearTimeout(this.#timer)
    this.#timer = null
  }

  /** A new length starts the countdown again. */
  setSeconds(seconds) {
    this.seconds = seconds
    if (this.phase === 'countdown') this.#start()
    this.onChange(this)
  }

  /** Always from the full time. */
  #start() {
    this.#stop()
    this.left = this.seconds
    if (this.isHeld || this.isRaised) return
    this.#endsAt = Date.now() + this.seconds * 1000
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

  /** Someone is using the mouse or keyboard, so nothing may be sent without them. */
  hold() {
    if (!this.text) return
    this.isHeld = true
    this.#stop()
    this.onChange(this)
  }

  /** The person typed. */
  edit(text) {
    // Once someone corrects the text, the live version is out of date.
    if (text !== this.text) this.reading = text
    this.text = text
    this.#isEdit = false
    this.isSent = false
    this.hold()
    this.onChange(this)
  }

  send() {
    const text = this.text.trim()
    if (!text || this.#state === 'reading') return
    const { other } = this
    this.#reset(true)
    this.onSend(text, other)
  }

  cancel() {
    this.#reset(false)
  }

  #reset(isSent) {
    this.#stop()
    clearTimeout(this.#sentTimer)
    Object.assign(this, { text: '', live: '', reading: '', left: 0, isHeld: false, isRaised: false, isSent })
    this.#isEdit = false
    if (isSent) this.#sentTimer = setTimeout(() => { this.isSent = false; this.onChange(this) }, SENT_MS)
    this.#app.dispatch('reviewed')
    this.onChange(this)
  }
}
