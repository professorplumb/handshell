import { execFile } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { mark } from '../../common/prompt.js'
import { isOpen } from './terminal.js'

const CHECK_MS = 1000
const POLL_TIMEOUT_MS = 30_000

/** Queues a message. Codex runs it now, or after the current turn. */
const queueInCodex = (codex, session, text) =>
  promisify(execFile)(codex, ['queue', `--thread=${session}`, `--message=${text}`], { timeout: 20_000 })

export class Bridge {
  #link
  #isOpen
  #queue
  #checkMs
  #over = new AbortController()
  #lastId = 0
  /** Messages Codex has, but hasn't begun: `{ id, prompt, shown }`. */
  #waiting = []

  constructor({ isWindowOpen = isOpen, queue = queueInCodex, checkMs = CHECK_MS, ...link }) {
    this.#link = link
    this.#isOpen = isWindowOpen
    this.#queue = queue
    this.#checkMs = checkMs
  }

  async run() {
    const watching = this.#watch()
    while (!this.#over.signal.aborted) await this.#collect()
    await watching
    await this.#post('/api/end', {}).catch(() => {}) // The page closes itself.
  }

  /** Our run, or null once the hook replaced it, removed it, or the window closed. */
  #current() {
    const { runs, session, id } = this.#link
    const run = runs.get(session)
    if (run?.id !== id) return null
    if (this.#isOpen(run.window)) return run
    runs.remove(session)
    return null
  }

  async #watch() {
    for (let run; (run = this.#current()); await sleep(this.#checkMs)) this.#report(run)
    this.#over.abort()
  }

  #report({ begun, isStopped }) {
    for (const message of this.#waiting) {
      const state = begun.includes(message.prompt) ? 'started' : isStopped ? 'blocked' : ''
      if (!state || state === message.shown) continue
      message.shown = state
      void this.#post('/api/state', { id: message.id, state }).catch(() => {})
    }
    this.#waiting = this.#waiting.filter(message => message.shown !== 'started')
  }

  async #collect() {
    const { server, token } = this.#link
    try {
      const response = await fetch(`${server}/api/messages?after=${this.#lastId}`, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.any([this.#over.signal, AbortSignal.timeout(POLL_TIMEOUT_MS)]),
      })
      if (!response.ok) throw new Error(`status ${response.status}`)
      const { messages } = await response.json()
      for (const message of messages) {
        if (message.id <= this.#lastId) continue
        this.#lastId = message.id
        await this.#deliver(message)
      }
    } catch {
      if (!this.#over.signal.aborted) await sleep(this.#checkMs)
    }
  }

  async #deliver(message) {
    // Checked again here, because Codex would run this even with its window closed.
    if (!this.#current()) return this.#over.abort()
    const { runs, session, codex } = this.#link
    const prompt = mark(message)
    // So that the same words signed again aren't taken for the earlier ones.
    runs.update(session, run => ({ begun: run.begun.filter(text => text !== prompt) }))
    try {
      this.#waiting.push({ id: message.id, prompt, shown: '' })
      await this.#queue(codex, session, prompt)
    } catch {
      this.#waiting = this.#waiting.filter(waiting => waiting.id !== message.id)
      await this.#post('/api/state', { id: message.id, state: 'failed' }).catch(() => {})
    }
  }

  async #post(path, body) {
    const { server, token } = this.#link
    await fetch(server + path, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
  }
}
