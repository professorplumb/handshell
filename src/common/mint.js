/** Gets a short-lived secret for one Sign-Speak session. */
import { API, MINT_HEADERS, mintBody } from './session-config.js'

// Sign-Speak normally answers in under a second, but now and then never does.
const KEY_TIMEOUT_MS = 8000
// Our server asks Sign-Speak twice if it has to, so give it longer.
const INVITE_TIMEOUT_MS = 18_000

/** `silence` is the reason to give when there is no answer, though the computer is online. */
async function post(url, headers, body, timeout, silence) {
  const response = await fetch(url, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  }).catch(() => { throw new Error(globalThis.navigator?.onLine === false ? 'network_failed' : silence) })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error?.code ?? data.error ?? 'server_error')
  return data
}

/** A person's own key goes straight to Sign-Speak, never to our server. */
export async function mintWithKey(key, model) {
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error('invalid_api_key') // Can't even be sent.
  return post(`${API}/realtime/client_secrets`, { ...MINT_HEADERS, Authorization: `Bearer ${key}` }, mintBody(model), KEY_TIMEOUT_MS, 'sign_speak_timeout')
}

/** Our server checks the invite code, and uses its own key. */
export const mintWithInvite = (server, invite, model) =>
  post(`${server}/api/secret`, { 'Content-Type': 'application/json' }, { invite, model }, INVITE_TIMEOUT_MS, 'network_failed')

/** Failures that are worth another try, unlike a refusal. */
export const isTemporary = error => ['network_failed', 'sign_speak_timeout'].includes(error.message)

/**
 * Checks a code or key before it is accepted, by making the same request that
 * signing makes. So it also finds an account with no credits. Nothing connects,
 * and the secret is thrown away.
 */
export async function check(mint) {
  try {
    await mint()
  } catch (error) {
    if (!isTemporary(error)) throw error
    await mint()
  }
}
