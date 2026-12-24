/** Gets a short-lived secret for one Sign-Speak session. */
import { API, MINT_HEADERS, mintBody } from './session-config.js'

const TIMEOUT_MS = 20_000

async function post(url, headers, body) {
  const response = await fetch(url, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => { throw new Error('network_failed') })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error?.code ?? data.error ?? 'server_error')
  return data
}

/** A person's own key goes straight to Sign-Speak, never to our server. */
export const mintWithKey = (key, model) =>
  post(`${API}/realtime/client_secrets`, { ...MINT_HEADERS, Authorization: `Bearer ${key}` }, mintBody(model))

/** Our server checks the invite code, and uses its own key. */
export const mintWithInvite = (server, invite, model) =>
  post(`${server}/api/secret`, { 'Content-Type': 'application/json' }, { invite, model })
