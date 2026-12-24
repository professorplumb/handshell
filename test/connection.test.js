import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Session } from '../src/common/session.js'
import { App } from '../src/common/state.js'

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

/** `behave(connection, n)` plays the part of Sign-Speak for the nth connection. */
function setUp(t, { behave = () => {}, mint = async () => ({}), muted = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = new App()
  const connections = []
  const lost = []
  app.subscribe(({ event }) => { if (event.reason) lost.push(event.reason) })
  const camera = { ready: Promise.resolve({ getVideoTracks: () => [{ muted }] }) }
  new Session(app, {
    camera, mint, log: () => {}, pauseMs: () => 1000,
    connect: options => {
      const connection = {
        ...options, frames: 0, isClosed: false,
        open: async () => behave(connection, connections.length),
        framesSent: async () => connection.frames,
        send: () => {},
        close: () => { connection.isClosed = true; options.onClose('closed') },
      }
      connections.push(connection)
      return connection
    },
  })
  const wait = async ms => {
    for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await settle() }
  }
  return { app, connections, lost, wait }
}
const admit = connection => connection.onEvent({ type: 'session.admitted' })

test('a connection that never answers is replaced, and signing still starts', async t => {
  const { app, connections, wait } = setUp(t, { behave: (c, n) => { if (n === 2) admit(c) } })
  app.dispatch('hand')
  await wait(7000)
  assert.equal(app.state, 'starting')
  await wait(2000)
  assert.equal(app.state, 'listening')
  assert.equal(connections.length, 2)
  assert.ok(connections[0].isClosed && !connections[1].isClosed)
})

test('it never stays in "starting": after three tries it says why', async t => {
  const { app, connections, lost, wait } = setUp(t)
  app.dispatch('hand')
  await wait(26_000)
  assert.equal(app.state, 'preview')
  assert.deepEqual(lost, ['connect_timeout'])
  assert.ok(connections.length === 3 && connections.every(c => c.isClosed))
})

test('a refusal is reported at once, but a network failure is tried again', async t => {
  let count = 0
  const refused = setUp(t, { mint: async () => { throw new Error('invalid_invite') } })
  refused.app.dispatch('hand')
  await settle()
  assert.deepEqual(refused.lost, ['invalid_invite'])
  t.mock.timers.reset()
  const flaky = setUp(t, { behave: admit, mint: async () => { if (!count++) throw new Error('network_failed') } })
  flaky.app.dispatch('hand')
  await settle()
  assert.equal(flaky.app.state, 'listening')
})

test('waiting in line has no time limit', async t => {
  const { app, connections, wait } = setUp(t, { behave: c => { c.onEvent({ type: 'session.created' }); c.onEvent({ type: 'session.waiting' }) } })
  app.dispatch('hand')
  await wait(60_000)
  assert.equal(app.state, 'waiting')
  assert.equal(connections.length, 1)
})

test('a connection that carries no video is replaced', async t => {
  const { app, connections, wait } = setUp(t, { behave: admit })
  app.dispatch('hand')
  await settle()
  for (let i = 0; i < 10; i++) { connections[0].frames += 60; await wait(2000) }
  assert.equal(connections.length, 1)
  await wait(6500)
  assert.equal(connections.length, 2)
  assert.equal(app.state, 'listening')
})

test('turning signing off and on while connecting leaves one live connection', async t => {
  const { app, connections, wait } = setUp(t)
  for (const press of ['hand', 'hand', 'hand', 'camera', 'hand']) { app.dispatch(press); await settle() }
  assert.equal(connections.filter(c => !c.isClosed).length, 1)
  admit(connections.at(-1))
  await wait(1000)
  assert.equal(app.state, 'listening')
})
