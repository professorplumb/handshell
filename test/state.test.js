import assert from 'node:assert/strict'
import { test } from 'node:test'
import { App, TRANSITIONS, isCameraOn, isSigningOn } from '../src/common/state.js'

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

test('the review has one way in, and named ways out', () => {
  const into = state => Object.entries(TRANSITIONS).flatMap(([from, events]) =>
    (from === state ? [] : Object.entries(events).filter(([, to]) => to === state).map(([event]) => event)))
  assert.deepEqual([...new Set(into('reviewing'))], ['translated'])
  const reviewing = ['hand', 'ready', 'signs', 'translated']
  assert.equal(run(...reviewing), 'reviewing')
  for (const [event, next] of [['reviewed', 'listening'], ['edit', 'listening'], ['resume', 'reading'], ['hand', 'preview'], ['raised', 'reviewing']]) {
    assert.equal(run(...reviewing, event), next, event)
  }
  // Commands mean nothing anywhere else.
  for (const [state, events] of Object.entries(TRANSITIONS)) {
    if (state !== 'reviewing') assert.ok(!['reviewed', 'edit', 'resume', 'raised', 'lowered'].some(event => event in events), state)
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
