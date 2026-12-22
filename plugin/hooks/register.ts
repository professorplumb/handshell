import type { EngineInterface, Register } from 'claude-code'

type Message = { id: number; text: string }
type Link = { server: string; token: string; lastId: number; isPolling: boolean; failures: number }

const STOPPED = 'the session was stopped and nobody has sent input since'
const DROPPED = 'was removed from the queue before it ran'

const INTRO =
  'Handshell is connected. The user will sign in ASL, and their messages will arrive marked ' +
  '"[Signed in ASL]". They are machine-translated, so expect mistakes, especially in ' +
  'fingerspelled names. Match unclear file and symbol names against the project. If a request ' +
  'is ambiguous, or could destroy something, ask before acting. Reply in clear, plain English.'

let link: Link | null = null
let held: Message[] = []

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

async function report($: EngineInterface, to: Link, id: number, state: string) {
  try {
    await $.http.fetch(`${to.server}/api/state`, {
      method: 'POST',
      headers: { authorization: `Bearer ${to.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ id, state }),
    })
  } catch {
    // The page only loses a status line.
  }
}

async function deliver($: EngineInterface, to: Link, message: Message) {
  let reason = ''
  try {
    // Resolves when the turn starts, which can be long after this call.
    const result = await $.prompt.submit({ text: `[Signed in ASL] ${message.text}`, asUser: true })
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
    if (link === current && current.failures === 3) $.ui.status('reconnecting to Handshell...')
  } finally {
    current.isPolling = false
  }
}

async function openPage($: EngineInterface, url: string): Promise<boolean> {
  const attempts = [
    // A small Chrome window with no tabs, beside the terminal.
    ['open', '-na', 'Google Chrome', '--args', `--app=${url}`, '--window-size=440,820'],
    ['open', url],
    ['xdg-open', url],
  ]
  for (const argv of attempts) {
    try {
      if ((await $.process.run(argv, { timeoutMs: 10_000 })).exitCode === 0) return true
    } catch {
      // Not on this system: try the next one.
    }
  }
  return false
}

export const register: Register = (on, options) => {
  const server = String(options.server || 'https://handshell.onrender.com').replace(/\/+$/, '')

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
    held = []
    if (e.args.trim() === 'stop') {
      link = null
      $.ui.status(undefined)
      return { text: 'Handshell is disconnected.' }
    }
    link = { server, token: newToken(), lastId: 0, isPolling: false, failures: 0 }
    // The token is in the fragment, which browsers never send to a server.
    const url = `${server}/#pair=${link.token}`
    const isOpen = await openPage($, url)
    $.ui.status('ready for signing')
    if (!isOpen) $.ui.log(`Open this private link in Chrome: ${url}`)
    return { text: INTRO }
  })

  // After Esc, submissions are refused until the person's next input.
  on('turn.complete', async ($, e, next) => {
    const waiting = held
    held = []
    if (link) for (const message of waiting) void deliver($, link, message)
    return next(e)
  })
}
