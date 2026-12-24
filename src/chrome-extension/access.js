/**
 * The invite code or API key, and the calls that use them. Background only.
 * A key is kept in memory (storage.session), never on disk, and Chrome clears
 * it on exit. A plain variable would be lost whenever Chrome stops the background.
 */
import { check, mintWithInvite, mintWithKey } from '../common/mint.js'

const SERVER = 'https://handshell.onrender.com'
const WAKE_TRIES = 5
// Chrome stops the background if one request takes 30 seconds.
const WAKE_TIMEOUT_MS = 20_000

const read = async () => {
  const [{ key }, { invite }] = await Promise.all([chrome.storage.session.get('key'), chrome.storage.local.get('invite')])
  return { key, invite }
}

/** Both are checked first, and kept only if they work. */
export async function useKey(key) {
  await check(() => mintWithKey(key))
  await chrome.storage.session.set({ key })
}
export async function useInvite(invite) {
  await wake()
  await check(() => mintWithInvite(SERVER, invite))
  await chrome.storage.local.set({ invite })
}
export async function forget() {
  await Promise.all([chrome.storage.session.remove('key'), chrome.storage.local.remove('invite')])
}

export async function hasAccess() {
  const { key, invite } = await read()
  if (!key && invite) void wake().catch(() => {}) // Have it ready before it's needed.
  return { hasAccess: !!(key || invite), usesKey: !!key }
}

/** Our test server sleeps when idle, and can take a minute to start. */
async function wake() {
  for (let i = 0; i < WAKE_TRIES; i++) {
    const response = await fetch(`${SERVER}/healthz`, { signal: AbortSignal.timeout(WAKE_TIMEOUT_MS) }).catch(() => null)
    if (response?.ok) return
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  throw new Error('server_unreachable')
}

export async function mint(model) {
  const { key, invite } = await read()
  if (key) return mintWithKey(key, model)
  if (!invite) throw new Error('no_access')
  await wake()
  return mintWithInvite(SERVER, invite, model)
}
