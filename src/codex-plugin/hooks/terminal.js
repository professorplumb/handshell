/**
 * Finds the Codex window the person is using. Codex keeps conversations running
 * in the background after its window closes, and would act on messages nobody
 * can see. So Handshell ASL only delivers while that window is open.
 */
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { basename } from 'node:path'

const ps = (...args) => {
  try {
    return execFileSync('ps', args, { encoding: 'utf8' }).trim()
  } catch {
    return '' // ps fails when the process is gone.
  }
}

/** Codex processes that have a terminal, from `ps` output. */
export const parseWindows = output => output.split('\n').flatMap(line => {
  const [, pid, tty, command] = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line) ?? []
  return pid && !tty.startsWith('?') && basename(command) === 'codex' ? [{ pid: Number(pid), tty }] : []
})

const lastTyped = tty => {
  try {
    return statSync(`/dev/${tty}`).atimeMs
  } catch {
    return 0
  }
}

/**
 * When a process started, or '' if it is over. Numbers are reused, so a process
 * is known by both. One that has exited can stay listed for a while, as a Z.
 */
export function startOf(pid) {
  const [, state, started] = /^(\S+)\s+(.+)$/.exec(ps('-o', 'stat=,lstart=', '-p', String(pid))) ?? []
  return state && !state.startsWith('Z') ? started : ''
}

/** The window typed in last. Call this right after the person presses Enter. */
export function currentWindow() {
  const [latest] = parseWindows(ps('-Ao', 'pid=,tty=,comm='))
    .map(found => ({ ...found, at: lastTyped(found.tty) }))
    .sort((a, b) => b.at - a.at)
  return latest ? { pid: latest.pid, started: startOf(latest.pid) } : null
}

export const isOpen = window => !!window.started && startOf(window.pid) === window.started
