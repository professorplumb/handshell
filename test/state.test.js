import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { createApp } from '../server/app.js'
import { App, TRANSITIONS, isCameraOn, isSigningOn } from '../public/state.js'

const run = (...events) => {
  const app = new App()
  events.forEach(event => app.dispatch(event))
  return app.state
}

test('the two buttons lead to the right state', () => {
  assert.equal(run('camera'), 'preview')
  assert.equal(run('camera', 'camera'), 'off')
  assert.equal(run('hand'), 'starting')
  assert.equal(run('hand', 'hand'), 'preview')
  assert.equal(run('hand', 'ready'), 'listening')
  assert.equal(run('hand', 'ready', 'signs', 'hand'), 'preview')
  assert.equal(run('hand', 'ready', 'signs', 'hand', 'hand', 'ready', 'signs'), 'reading')
})

test('either button works from every state', () => {
  for (const [state, events] of Object.entries(TRANSITIONS)) {
    assert.equal(isCameraOn(events.camera), !isCameraOn(state), state)
    assert.equal(isSigningOn(events.hand), !isSigningOn(state), state)
    for (const next of Object.values(events)) assert.ok(next in TRANSITIONS)
  }
})

test('results are ignored unless signing is on', () => {
  for (const state of ['off', 'preview', 'starting', 'waiting']) {
    assert.equal(TRANSITIONS[state].signs, undefined)
    assert.equal(TRANSITIONS[state].translated, undefined)
  }
})

test('events sent by a listener run in order, after the current one', () => {
  const app = new App()
  const seen = []
  app.subscribe(({ state }) => { if (state === 'starting') app.dispatch('ready') })
  app.subscribe(({ state }) => seen.push(state))
  app.dispatch('hand')
  assert.deepEqual(seen, ['off', 'starting', 'listening'])
})

test('the server serves every page file', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  for (const name of await readdir(new URL('../public/', import.meta.url))) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/${name}`)
    assert.equal(response.status, 200, name)
    await response.text()
  }
  server.close()
})
