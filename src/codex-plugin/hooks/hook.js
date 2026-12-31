/** Codex runs this for each prompt, for each Esc, and when a conversation ends. */
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { SERVER, newToken, openCommands, pageUrl } from '../../common/link.js'
import { placeCommand } from '../../common/place.js'
import { INTRO, INTRO_ONLY, isMarked } from '../../common/prompt.js'
import { Runs } from './runs.js'
import { currentWindow } from './terminal.js'

const COMMAND = /^\s*\$handshell(?::handshell)?(?:\s+(stop))?\s*$/

const input = JSON.parse(readFileSync(0, 'utf8'))
const session = input.session_id
const runs = new Runs(process.env.PLUGIN_DATA)
const reply = value => console.log(JSON.stringify(value))
const refuse = reason => reply({ decision: 'block', reason })

function openPage(url) {
  return openCommands(url).some(([command, ...args]) => {
    try {
      execFileSync(command, args, { stdio: 'ignore', timeout: 5000 })
      return true
    } catch {
      return false
    }
  })
}

/** Where the window should go, or nothing if this system can't tell. */
function findPlace() {
  const [command, ...args] = placeCommand
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 })
  } catch {
    return ''
  }
}

// Codex itself started this, so its path is the parent's. Any other `codex` might be another version.
function codexPath() {
  try {
    const parent = execFileSync('ps', ['-o', 'comm=', '-p', String(process.ppid)], { encoding: 'utf8' }).trim()
    if (parent.startsWith('/') && basename(parent) === 'codex') return parent
  } catch {}
  return 'codex'
}

function start() {
  const window = currentWindow()
  if (!window) return refuse('Handshell ASL works with Codex in a terminal. It could not find one.')
  const server = (process.env.HANDSHELL_SERVER || SERVER).replace(/\/+$/, '')
  const token = newToken()
  const id = randomUUID()
  runs.set(session, { id, window, isStopped: false, begun: [] })
  // The token goes in the environment, because other users can see arguments.
  spawn(process.execPath, [join(import.meta.dirname, 'bridge.js')], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, HANDSHELL_LINK: JSON.stringify({ server, token, session, id, codex: codexPath() }) },
  }).unref()
  const url = pageUrl(server, token, 'codex', findPlace())
  reply({
    systemMessage: openPage(url) ? 'Handshell ASL is open. Sign in its window.' : `Open this private link in Chrome: ${url}`,
    hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: `${INTRO}\n\n${INTRO_ONLY}` },
  })
}

/** After /new, the window shows another conversation. Signing must not go to the hidden one. */
function leaveOthers() {
  const others = runs.sessions().filter(other => other !== session)
  if (!others.length) return
  const window = currentWindow()
  const left = others.filter(other => window && runs.get(other)?.window.pid === window.pid)
  for (const other of left) runs.remove(other)
  if (left.length) reply({ systemMessage: 'Handshell ASL was connected to your last conversation, and is now closed. Type $handshell to use it here.' })
}

function prompt() {
  const command = COMMAND.exec(input.prompt)
  if (command?.[1]) {
    runs.remove(session)
    return refuse('Handshell ASL is disconnected.')
  }
  if (isMarked(input.prompt)) {
    // This one came from the bridge, not from the keyboard.
    return runs.update(session, run => ({ isStopped: false, begun: [...run.begun, input.prompt].slice(-20) }))
  }
  leaveOthers()
  if (command) return start()
  runs.update(session, () => ({ isStopped: false }))
}

if (input.hook_event_name === 'UserPromptSubmit') prompt()
// After Esc, Codex holds queued messages until the person types something.
if (input.hook_event_name === 'Interrupt') runs.update(session, () => ({ isStopped: true }))
if (input.hook_event_name === 'SessionEnd') runs.remove(session)
