/** What the Claude Code and Codex plugins share: the page's address, and how to open it. */
export const SERVER = 'https://handshell.onrender.com'

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

/** The token is in the fragment, which browsers never send to a server. */
export const pageUrl = (server, token, agent) => `${server}/#pair=${token}&agent=${agent}`

/** Commands that open the page, best first. */
export const openCommands = url => [
  // A small Chrome window with no tabs, beside the terminal.
  ['open', '-na', 'Google Chrome', '--args', `--app=${url}`, '--window-size=440,860'],
  ['open', url],
  ['xdg-open', url],
]
