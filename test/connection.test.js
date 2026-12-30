import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Session } from '../src/common/session.js'
import { App } from '../src/common/state.js'

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

/** `behave(connection, n)` plays the part of Sign-Speak for the nth connection. */
function setUp(t, { behave = () => {}, mint = async () => ({}), muted = false, hands } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = new App()
  const connections = []
  const lost = []
  app.subscribe(({ event }) => { if (event.reason) lost.push(event.reason) })
  const camera = { ready: Promise.resolve({ getVideoTracks: () => [{ muted }] }) }
  new Session(app, {
    camera, mint, hands, log: () => {}, pauseMs: () => 1000,
    connect: options => {
      const connection = {
        ...options, frames: 0, isClosed: false,
        open: async () => behave(connection, connections.length),
        framesSent: async () => connection.frames,
        sent: [],
        send: type => { connection.sent.push(type) },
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

/** Signs one phrase, up to the review. */
async function reachReview(t, hands) {
  const all = setUp(t, { behave: admit, hands })
  all.app.dispatch('hand')
  await settle()
  const [connection] = all.connections
  const hear = event => connection.onEvent(event)
  const activity = state => hear({ type: 'sign_activity_detection.activity', state })
  const keepAlive = async ms => { for (let i = 0; i < ms; i += 500) { connection.frames += 15; await all.wait(500) } }
  activity('signing')
  activity('idle')
  await keepAlive(1000)
  hear({ type: 'slr.transcript.done', text: 'Fix it.' })
  assert.equal(all.app.state, 'reviewing')
  assert.deepEqual(connection.sent, ['slr.start', 'slr.stop'])
  return { ...all, connection, hear, activity, wait: keepAlive }
}

test('hands during the review, and on their way down after it, are never translated', async t => {
  for (const command of ['add', 'edit', 'reviewed']) {
    const { app, connection, activity, wait } = await reachReview(t, { isWorking: true, gestureSeen: -Infinity })
    activity('signing')
    app.dispatch('raised')
    await wait(5000)
    assert.equal(app.state, 'reviewing')
    app.dispatch('lowered')
    app.dispatch(command)
    await wait(1000)
    activity('idle')
    await wait(3000)
    assert.equal(connection.sent.length, 2, command)
    activity('signing')
    assert.deepEqual(connection.sent.slice(2), ['slr.start'])
    t.mock.timers.reset()
  }
})

test('a hand that only moves on its way down is not translated either', async t => {
  const { app, connection, activity, wait } = await reachReview(t, { isWorking: true, gestureSeen: -Infinity })
  app.dispatch('raised')
  app.dispatch('add')
  activity('signing')
  await wait(1000)
  activity('idle')
  await wait(3000)
  assert.equal(connection.sent.length, 2)
})

test('without a gesture, the next phrase is read at once', async t => {
  const { app, connection, activity } = await reachReview(t, { isWorking: true, gestureSeen: -Infinity })
  app.dispatch('reviewed')
  activity('signing')
  assert.equal(app.state, 'reading')
  assert.deepEqual(connection.sent.slice(2), ['slr.start'])
})

test('a hand that stays up after its command is not translated, however long', async t => {
  let now = 1000
  t.mock.method(performance, 'now', () => now)
  const hands = { isWorking: true, gestureSeen: -Infinity }
  const { app, connection, activity, wait } = await reachReview(t, hands)
  const pass = async (ms, isUp) => {
    for (let i = 0; i < ms; i += 500) {
      now += 500
      if (isUp) hands.gestureSeen = now
      await wait(500)
    }
  }
  app.dispatch('raised')
  app.dispatch('reviewed')
  activity('signing')
  await pass(5000, true)
  activity('idle') // A still hand.
  activity('signing') // It comes down.
  await pass(1000, false)
  activity('idle')
  await pass(3000, false)
  assert.equal(connection.sent.length, 2)
  activity('signing')
  assert.deepEqual(connection.sent.slice(2), ['slr.start'])
})

test('signing that starts right after a gesture is read after a moment', async t => {
  const { app, connection, activity, wait } = await reachReview(t, { isWorking: true, gestureSeen: -Infinity })
  app.dispatch('raised')
  activity('signing')
  app.dispatch('edit')
  await wait(1000)
  assert.equal(connection.sent.length, 2)
  await wait(500)
  assert.equal(app.state, 'reading')
  assert.deepEqual(connection.sent.slice(2), ['slr.start'])
})

test('without the hand detector, signing during the review adds at once', async t => {
  const { app, connection, activity } = await reachReview(t, undefined)
  activity('signing')
  assert.equal(app.state, 'reading')
  assert.equal(connection.sent.length, 3)
})
