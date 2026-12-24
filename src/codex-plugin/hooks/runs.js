/**
 * How the hook, which runs for a moment, and the bridge, which keeps running,
 * tell each other things: one small file for each conversation.
 */
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NAME = /^[\w-]{1,100}$/

export class Runs {
  #folder

  constructor(folder) {
    this.#folder = join(folder, 'runs')
    mkdirSync(this.#folder, { recursive: true, mode: 0o700 })
  }

  #path(session) {
    if (!NAME.test(session)) throw new Error('bad session id')
    return join(this.#folder, `${session}.json`)
  }

  /** `{ id, window, isStopped, begun }`, or null when not connected. */
  get(session) {
    try {
      return JSON.parse(readFileSync(this.#path(session), 'utf8'))
    } catch {
      return null
    }
  }

  set(session, run) {
    // Renaming means nobody ever reads half a file.
    const path = this.#path(session)
    writeFileSync(`${path}.new`, JSON.stringify(run), { mode: 0o600 })
    renameSync(`${path}.new`, path)
  }

  update(session, change) {
    const run = this.get(session)
    if (run) this.set(session, { ...run, ...change(run) })
  }

  /** The bridge notices that its file is gone, and stops. */
  remove(session) {
    rmSync(this.#path(session), { force: true })
  }

  sessions() {
    return readdirSync(this.#folder).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5))
  }
}
