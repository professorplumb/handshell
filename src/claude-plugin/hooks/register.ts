import type { EngineInterface, Register } from 'claude-code'
import { newToken, openCommands, pageUrl, SERVER } from '../../common/link.js'
import { placeCommand } from '../../common/place.js'
import { INTRO, mark } from '../../common/prompt.js'

type Message = { id: number; text: string; other?: string }
type Link = { server: string; token: string; lastId: number; isPolling: boolean; failures: number }

const STOPPED = 'the session was stopped and nobody has sent input since'
const DROPPED = 'was removed from the queue before it ran'

let link: Link | null = null
let held: Message[] = []

async function post($: EngineInterface, to: Link, path: string, body: object) {
  try {
    await $.http.fetch(to.server + path, {
      method: 'POST',
      headers: { authorization: `Bearer ${to.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    // The page only loses a status line.
  }
}

// A plain function, because Claude Code's checker follows `$` only into those.
async function report($: EngineInterface, to: Link, id: number, state: string) {
  await post($, to, '/api/state', { id, state })
}

/** Disconnects, and tells the page to close itself. */
async function disconnect($: EngineInterface) {
  const old = link
  link = null
  held = []
  $.ui.status(undefined)
  if (old) await post($, old, '/api/end', {})
}

async function deliver($: EngineInterface, to: Link, message: Message) {
  let reason = ''
  try {
    // Resolves when the turn starts, which can be long after this call.
    const result = await $.prompt.submit({ text: mark(message), asUser: true })
    reason = result.drop ?? ''
  } catch (error) {
    reason = String(error)
  }
  if (link !== to) return
  if (!reason) return report($, to, message.id, 'started')
  if (reason.includes(STOPPED) || reason.includes(DROPPED)) {
    held.push(message)
    $.ui.toast('Signed message is waiting. Type anything to continue.')
    return report($, to, message.id, 'blocked')
  }
  return report($, to, message.id, 'failed')
}

async function poll($: EngineInterface) {
  const current = link
  if (!current || current.isPolling) return
  current.isPolling = true
  try {
    const response = await $.http.fetch(`${current.server}/api/messages?after=${current.lastId}`, {
      headers: { authorization: `Bearer ${current.token}` },
    })
    if (link !== current) return
    if (response.status !== 200) throw new Error(`status ${response.status}`)
    const { messages } = JSON.parse(response.text) as { messages: Message[] }
    if (current.failures >= 3) $.ui.status('ready for signing')
    current.failures = 0
    for (const message of messages) {
      if (message.id <= current.lastId) continue
      current.lastId = message.id
      void deliver($, current, message)
    }
  } catch {
    current.failures += 1
    if (link === current && current.failures === 3) $.ui.status('reconnecting to Handshell ASL...')
  } finally {
    current.isPolling = false
  }
}

/** Where the window should go, or nothing if this system can't tell. */
async function findPlace($: EngineInterface): Promise<string> {
  try {
    return (await $.process.run(placeCommand, { timeoutMs: 3000 })).stdout
  } catch {
    return ''
  }
}

async function openPage($: EngineInterface, url: string): Promise<boolean> {
  for (const argv of openCommands(url)) {
    try {
      if ((await $.process.run(argv, { timeoutMs: 10_000 })).exitCode === 0) return true
    } catch {
      // Not on this system: try the next one.
    }
  }
  return false
}

// A plain function, because Claude Code's checker doesn't accept the bundler's `var`.
export function register(on: Parameters<Register>[0], options: Parameters<Register>[1]) {
  const server = String(options.server || SERVER).replace(/\/+$/, '')

  on('session.start', async ($, e, next) => {
    $.clock.every(1000, () => poll($))
    await $.command.register({
      name: 'handshell',
      description: 'Sign to Claude in ASL',
      argumentHint: '[stop]',
    })
    return next(e)
  })

  on('command.run', { command: 'handshell' }, async ($, e) => {
    await disconnect($)
    if (e.args.trim() === 'stop') {
      return { text: 'Handshell ASL is disconnected.' }
    }
    link = { server, token: newToken(), lastId: 0, isPolling: false, failures: 0 }
    const url = pageUrl(server, link.token, 'claude', await findPlace($))
    const isOpen = await openPage($, url)
    $.ui.status('ready for signing')
    if (!isOpen) $.ui.log(`Open this private link in Chrome: ${url}`)
    return {
      text: isOpen ? 'Handshell ASL is open. Sign in its window.' : 'Open the link above in Chrome to sign.',
      context: [INTRO], // Claude reads this. The person doesn't see it.
    }
  })

  // Also after /clear and /resume, when Claude no longer has the introduction.
  on('session.end', async ($, e, next) => {
    await disconnect($)
    return next(e)
  })

  // After Esc, submissions are refused until the person's next input.
  on('turn.complete', async ($, e, next) => {
    const waiting = held
    held = []
    if (link) for (const message of waiting) void deliver($, link, message)
    return next(e)
  })
}
