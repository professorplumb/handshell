/** What the Claude Code and Codex plugins share: the page's address, and how to open it. */
import { HEIGHT, WIDTH, parsePlace } from './place.js'

export const SERVER = 'https://handshell.onrender.com'

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

/** The token is in the fragment, which browsers never send to a server. */
export const pageUrl = (server, token, agent, place = '') =>
  `${server}/#pair=${token}&agent=${agent}${parsePlace(place) ? `&at=${place.trim()}` : ''}`

/**
 * Commands that open the page, best first. If Chrome is already running, it ignores
 * the size and uses the last one. So the page also puts its own window in place.
 */
export const openCommands = url => [
  // A small Chrome window with no tabs, beside the terminal.
  ['open', '-na', 'Google Chrome', '--args', `--app=${url}`, `--window-size=${WIDTH},${HEIGHT}`],
  ['open', url],
  ['xdg-open', url],
]
