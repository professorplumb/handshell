import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { Bridge } from '../src/codex-plugin/hooks/bridge-loop.js'
import { Runs } from '../src/codex-plugin/hooks/runs.js'
import { isOpen, parseWindows, startOf } from '../src/codex-plugin/hooks/terminal.js'
import { createApp } from '../src/server/app.js'
import { Relay } from '../src/server/relay.js'

const TOKEN = 'c'.repeat(64)

async function connect(t, { queue } = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'handshell-'))
  const relay = new Relay({ waitMs: 50 })
  const app = createApp({ relay }).listen(0, '127.0.0.1')
  await new Promise(resolve => app.once('listening', resolve))
  t.after(async () => { app.closeAllConnections(); app.close(); await rm(folder, { recursive: true }) })
  const runs = new Runs(folder)
  const window = { pid: 1, started: 'now', isOpen: true }
  const sent = []
  runs.set('s1', { id: 'run', window, isStopped: false, begun: [] })
  const over = new Bridge({
    server: `http://127.0.0.1:${app.address().port}`, token: TOKEN, session: 's1', id: 'run', codex: 'codex', runs,
    isWindowOpen: () => window.isOpen, checkMs: 10,
    queue: queue ?? (async (codex, session, text) => { sent.push([session, text]) }),
  }).run()
  while (!relay.isOnline(TOKEN)) await sleep(5)
  return { relay, runs, window, sent, over }
}

test('a signed message is queued in its own conversation, and its progress is reported', async t => {
  const { relay, runs, sent, over } = await connect(t)
  const { id } = relay.send(TOKEN, 'Fix it.', 'Fix that.')
  await sleep(60)
  const prompt = '[Signed in ASL. Could also be: "Fix that."] Fix it.'
  assert.deepEqual(sent, [['s1', prompt]])
  assert.equal(relay.stateOf(TOKEN, id), 'sent')
  runs.update('s1', () => ({ isStopped: true }))
  await sleep(60)
  assert.equal(relay.stateOf(TOKEN, id), 'blocked')
  runs.update('s1', () => ({ isStopped: false, begun: [prompt] }))
  await sleep(60)
  assert.equal(relay.stateOf(TOKEN, id), 'started')
  runs.remove('s1')
  await over
  assert.ok(relay.isEnded(TOKEN))
})

test('nothing is delivered once the Codex window is closed', async t => {
  const { relay, runs, window, sent, over } = await connect(t)
  window.isOpen = false
  relay.send(TOKEN, 'Delete everything.')
  await over
  assert.deepEqual(sent, [])
  assert.equal(runs.get('s1'), null)
  assert.ok(relay.isEnded(TOKEN))
})

test('starting again in the same conversation replaces the first connection', async t => {
  const { relay, runs, window, over } = await connect(t)
  runs.set('s1', { id: 'second', window, isStopped: false, begun: [] })
  await over
  assert.ok(relay.isEnded(TOKEN))
  assert.equal(runs.get('s1').id, 'second')
})

test('a message Codex refuses is reported as failed', async t => {
  const { relay, runs, over } = await connect(t, { queue: async () => { throw new Error('no') } })
  const { id } = relay.send(TOKEN, 'Fix it.')
  await sleep(60)
  assert.equal(relay.stateOf(TOKEN, id), 'failed')
  runs.remove('s1')
  await over
})

test('only Codex processes in a terminal count as windows', () => {
  assert.deepEqual(parseWindows(`
   12 ttys001  codex
   13 ttys001  node
   14 ??       /opt/x/bin/codex
  15 ttys002  /opt/my tools/bin/codex
  16 ?        codex
  17 pts/0    codex-helper`), [{ pid: 12, tty: 'ttys001' }, { pid: 15, tty: 'ttys002' }])
})

test('a process that has exited is not open, even while it is still listed', async t => {
  // The shell becomes `sleep 20`, which never collects its finished child.
  const parent = spawn('sh', ['-c', 'sleep 0.2 & echo $!; exec sleep 20'], { stdio: ['ignore', 'pipe', 'ignore'] })
  t.after(() => parent.kill())
  const pid = Number(await new Promise(resolve => parent.stdout.once('data', resolve)))
  const window = { pid, started: startOf(pid) }
  assert.ok(isOpen(window))
  await sleep(500)
  assert.match(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout, /^Z/)
  assert.ok(!isOpen(window))
})

test('the hook ignores ordinary prompts, and stops on request', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'handshell-'))
  t.after(() => rm(folder, { recursive: true }))
  const runs = new Runs(folder)
  const hook = (prompt, event = 'UserPromptSubmit') => {
    const { status, stdout } = spawnSync(process.execPath, [fileURLToPath(new URL('../dist/codex-plugin/hooks/hook.js', import.meta.url))], {
      input: JSON.stringify({ hook_event_name: event, session_id: 's1', prompt }),
      env: { ...process.env, PLUGIN_DATA: folder }, encoding: 'utf8',
    })
    assert.equal(status, 0)
    return stdout && JSON.parse(stdout)
  }
  const connected = () => runs.set('s1', { id: 'a', window: { pid: 1 }, isStopped: false, begun: [] })
  assert.equal(hook('What does $handshell do?'), '')
  connected()
  hook('', 'Interrupt')
  assert.ok(runs.get('s1').isStopped)
  hook('[Signed in ASL] Hi.')
  assert.deepEqual([runs.get('s1').isStopped, runs.get('s1').begun], [false, ['[Signed in ASL] Hi.']])
  assert.equal(hook('$handshell stop').decision, 'block')
  assert.equal(runs.get('s1'), null)
  connected()
  hook('', 'SessionEnd')
  assert.equal(runs.get('s1'), null)
})
