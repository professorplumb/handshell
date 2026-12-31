import { createHash } from 'node:crypto'

const MAX_SESSIONS = 500
const MAX_QUEUE = 20
const MESSAGE_TTL = 10 * 60_000
const SESSION_TTL = 60 * 60_000
const ONLINE_WINDOW = 30_000

export const MAX_TEXT = 4000

/** Holds signed messages in memory until the paired plugin collects them. */
export class Relay {
  #sessions = new Map()
  #watchers = new Set() // Pages waiting to hear that a session is over: { key, tell }.
  #now
  #waitMs

  constructor({ now = Date.now, waitMs = 20_000 } = {}) {
    this.#now = now
    this.#waitMs = waitMs
  }

  // Tokens are stored hashed, so a memory dump or log can't reveal one.
  #key(token) {
    return createHash('sha256').update(token).digest('hex')
  }

  #get(token) {
    return this.#sessions.get(this.#key(token))
  }

  #expire(session) {
    const oldest = this.#now() - MESSAGE_TTL
    session.queue = session.queue.filter(m => m.at > oldest)
  }

  sweep() {
    for (const [key, session] of this.#sessions) {
      this.#expire(session)
      if (this.#now() - session.seen > SESSION_TTL) this.#sessions.delete(key)
    }
  }

  /** The plugin's long poll. `after` acknowledges everything up to that id. */
  async collect(token, after, signal) {
    let session = this.#get(token)
    if (!session) {
      this.sweep()
      if (this.#sessions.size >= MAX_SESSIONS) return { status: 503 }
      // Ids keep rising after a server restart, so a new message is never
      // mistaken for one the plugin already has.
      session = { queue: [], nextId: after + 1, seen: 0, states: new Map(), wake: null }
      this.#sessions.set(this.#key(token), session)
    }
    if (session.isEnded) return { status: 410, error: 'ended' }
    session.seen = this.#now()
    session.queue = session.queue.filter(m => m.id > after)
    this.#expire(session)
    if (!session.queue.length) await this.#wait(session, signal)
    session.seen = this.#now()
    return { status: 200, messages: session.queue.map(({ id, text, other }) => ({ id, text, other })) }
  }

  #wait(session, signal) {
    session.wake?.()
    return new Promise(resolve => {
      const done = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', done)
        if (session.wake === done) session.wake = null
        resolve()
      }
      const timer = setTimeout(done, this.#waitMs)
      session.wake = done
      signal?.addEventListener('abort', done)
    })
  }

  /** The agent's session is over. Kept until swept, so the page can find out. */
  end(token) {
    const session = this.#get(token)
    if (!session) return
    session.isEnded = true
    session.queue = []
    session.wake?.()
    for (const { key, tell } of this.#watchers) if (key === this.#key(token)) tell()
  }

  /** Answers as soon as the session is over, or after a while if it isn't. */
  async waitForEnd(token, signal) {
    if (!this.isEnded(token)) {
      await new Promise(resolve => {
        const tell = () => {
          clearTimeout(timer)
          this.#watchers.delete(watcher)
          resolve()
        }
        const watcher = { key: this.#key(token), tell }
        const timer = setTimeout(tell, this.#waitMs)
        this.#watchers.add(watcher)
        signal?.addEventListener('abort', tell)
      })
    }
    return this.isEnded(token)
  }

  isEnded(token) {
    return !!this.#get(token)?.isEnded
  }

  isOnline(token) {
    const session = this.#get(token)
    return !!session && !session.isEnded && this.#now() - session.seen < ONLINE_WINDOW
  }

  /** `other` is a second reading of the same signing, if there was one. */
  send(token, text, other = '') {
    if (!this.isOnline(token)) return { status: 409, error: 'not_connected' }
    const session = this.#get(token)
    this.#expire(session)
    if (session.queue.length >= MAX_QUEUE) return { status: 429, error: 'queue_full' }
    const id = session.nextId++
    session.queue.push({ id, text, other, at: this.#now() })
    session.states.set(id, 'sent')
    if (session.states.size > 50) session.states.delete(session.states.keys().next().value)
    session.wake?.()
    return { status: 201, id }
  }

  setState(token, id, state) {
    const states = this.#get(token)?.states
    if (!states?.has(id)) return false
    states.set(id, state)
    return true
  }

  stateOf(token, id) {
    return this.#get(token)?.states.get(id) ?? null
  }
}
