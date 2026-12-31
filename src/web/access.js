import { HEIGHT, WIDTH, parsePlace } from '../common/place.js'
import { check, mintWithInvite, mintWithKey } from '../common/mint.js'

// Private values arrive in the fragment, which is never sent to a server.
const hash = new URLSearchParams(location.hash.slice(1))
if (hash.has('pair')) sessionStorage.setItem('pair', hash.get('pair'))
if (hash.has('agent')) sessionStorage.setItem('agent', hash.get('agent'))
if (hash.has('pair')) {
  // Chrome allows this only in a window without tabs, and otherwise ignores it.
  const [left, top, width, height] = parsePlace(hash.get('at')) ?? [screenX, screenY, WIDTH, HEIGHT]
  window.resizeTo(width, height)
  window.moveTo(left, top)
}
if (hash.has('invite')) localStorage.setItem('invite', hash.get('invite'))
if (location.hash) history.replaceState(null, '', location.pathname)

const pair = sessionStorage.getItem('pair')
export const isPractice = !pair

const AGENTS = {
  claude: { name: 'Claude Code', model: 'Claude', command: '/handshell' },
  codex: { name: 'Codex', model: 'Codex', command: '$handshell' },
}
const named = sessionStorage.getItem('agent')
export const agent = Object.hasOwn(AGENTS, named) ? AGENTS[named] : AGENTS.claude

// Only ever in memory, so it is gone when this window closes or reloads.
let key = ''

export const access = {
  usesKey: () => !!key,
  has: () => !!(key || localStorage.getItem('invite')),
  // Both are checked first, and kept only if they work.
  async useInvite(code) {
    await check(() => mintWithInvite('', code))
    localStorage.setItem('invite', code)
  },
  async useKey(value) {
    await check(() => mintWithKey(value))
    key = value
  },
  forget() {
    key = ''
    localStorage.removeItem('invite')
  },
}

export const mint = model =>
  key ? mintWithKey(key, model) : mintWithInvite('', localStorage.getItem('invite'), model)

/** Calls the relay for the paired Claude Code session. */
export async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${pair}`, 'Content-Type': 'application/json' },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? 'server_error')
  return body
}
