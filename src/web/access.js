import { API, MINT_BODY, MINT_HEADERS } from '../common/session-config.js'

// Private values arrive in the fragment, which is never sent to a server.
const hash = new URLSearchParams(location.hash.slice(1))
if (hash.has('pair')) sessionStorage.setItem('pair', hash.get('pair'))
if (hash.has('invite')) localStorage.setItem('invite', hash.get('invite'))
if (location.hash) history.replaceState(null, '', location.pathname)

const pair = sessionStorage.getItem('pair')
export const isPractice = !pair

export const hasAccess = () => !!(sessionStorage.getItem('key') || localStorage.getItem('invite'))
export const useInvite = code => localStorage.setItem('invite', code)
export const useKey = key => sessionStorage.setItem('key', key)
export function forgetAccess() {
  sessionStorage.removeItem('key')
  localStorage.removeItem('invite')
}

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

/** Gets a short-lived secret for one Sign-Speak session. */
export async function mint() {
  const key = sessionStorage.getItem('key')
  const response = key
    ? await fetch(`${API}/realtime/client_secrets`, {
        method: 'POST',
        headers: { ...MINT_HEADERS, Authorization: `Bearer ${key}` },
        body: JSON.stringify(MINT_BODY),
      })
    : await fetch('/api/secret', {
        method: 'POST',
        body: JSON.stringify({ invite: localStorage.getItem('invite') }),
      })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error?.code ?? body.error ?? 'server_error')
  return body
}
