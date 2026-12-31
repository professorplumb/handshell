import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Review } from '../src/common/review.js'
import { App } from '../src/common/state.js'

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const sent = []
  const others = []
  const app = new App()
  const review = new Review({ app, seconds: 3, onSend: (text, other) => { sent.push(text); others.push(other) } })
  const sign = (text, live = '') => {
    app.dispatch('signs', { text: live })
    app.dispatch('translated', { text, live })
  }
  app.dispatch('hand')
  app.dispatch('ready')
  return { app, review, sent, others, sign, tick: ms => { for (let i = 0; i < ms; i += 100) t.mock.timers.tick(100) } }
}

test('sends after three seconds, once, and signing goes on', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('Fix the bug.', 'Fix the')
  assert.equal(review.phase, 'countdown')
  tick(2900)
  assert.deepEqual(sent, [])
  assert.ok(review.left > 0 && review.left <= 0.1)
  tick(100)
  assert.deepEqual(sent, ['Fix the bug.'])
  assert.equal(app.state, 'listening')
  assert.equal(review.phase, 'sent')
  review.send()
  tick(5000)
  assert.equal(review.phase, 'idle')
  assert.equal(sent.length, 1)
})

test('raised hands stop the clock, and lowering them restarts it in full', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('Fix the bug.')
  tick(2500)
  app.dispatch('raised')
  tick(20_000)
  assert.equal(review.phase, 'raised')
  app.dispatch('lowered')
  tick(2900)
  assert.deepEqual(sent, [])
  tick(100)
  assert.deepEqual(sent, ['Fix the bug.'])
})

test('raised hands add to the message', t => {
  const { app, sent, sign, tick } = setup(t)
  sign('Fix the bug.')
  tick(2000)
  app.dispatch('raised')
  app.dispatch('add')
  tick(8000)
  assert.deepEqual(sent, [])
  app.dispatch('translated', { text: 'Run the tests.' })
  tick(3000)
  assert.deepEqual(sent, ['Fix the bug. Run the tests.'])
  sign('Two.')
  tick(3000)
  assert.equal(sent[1], 'Two.')
})

test('an edit gets a line of its own, and only the next phrase is marked', t => {
  const { app, review, sent, others, sign, tick } = setup(t)
  sign('Where is the service menu?', 'Where is the servant menu?')
  app.dispatch('edit')
  assert.equal(review.phase, 'editing')
  assert.equal(review.shown, 'Where is the service menu?\n[Edit] ')
  tick(20_000)
  assert.deepEqual(sent, [])
  app.dispatch('signs', { text: 'Settings' })
  assert.equal(review.shown, 'Where is the service menu?\n[Edit] Settings')
  app.dispatch('translated', { text: 'Settings, not service.' })
  app.dispatch('add')
  app.dispatch('translated', { text: 'Thanks.' })
  tick(3000)
  assert.deepEqual(sent, ['Where is the service menu?\n[Edit] Settings, not service. Thanks.'])
  assert.deepEqual(others, ['Where is the servant menu?\n[Edit] Settings, not service. Thanks.'])
})

test('an edit with no words goes on waiting for the correction', t => {
  const { app, review, sign } = setup(t)
  sign('Fix it.')
  app.dispatch('edit')
  sign('')
  assert.equal(app.state, 'listening')
  assert.equal(review.phase, 'editing')
  assert.equal(review.text, 'Fix it.')
})

test('movement with no translation sends nothing', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('  ')
  assert.equal(app.state, 'listening')
  tick(5000)
  assert.deepEqual(sent, [])
  assert.equal(review.phase, 'idle')
})

test('cancel clears everything', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('Delete it.')
  review.cancel()
  assert.equal(app.state, 'listening')
  tick(5000)
  assert.deepEqual(sent, [])
  assert.equal(review.shown, '')
})

test('the mouse or keyboard stops the clock until the person sends', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('Open use off.', 'Open use of')
  tick(2900)
  review.hold()
  assert.equal(review.other, 'Open use of')
  review.edit('Open useAuth.')
  assert.equal(review.other, '')
  app.dispatch('raised')
  app.dispatch('lowered')
  tick(20_000)
  assert.deepEqual(sent, [])
  review.send()
  assert.deepEqual(sent, ['Open useAuth.'])
})

test('a new countdown length counts at once, from the start', t => {
  const { review, sent, sign, tick } = setup(t)
  sign('Fix the bug.')
  tick(2900)
  review.setSeconds(5)
  tick(4900)
  assert.deepEqual(sent, [])
  tick(100)
  assert.deepEqual(sent, ['Fix the bug.'])
})

test('choosing to sign more lets the clock run again after typing', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('Fix the bug.')
  review.edit('Fix the bugs.')
  app.dispatch('add')
  app.dispatch('translated', { text: 'Then test.' })
  tick(3000)
  assert.deepEqual(sent, ['Fix the bugs. Then test.'])
})

test('turning signing off keeps the message and drops unfinished signing', t => {
  const { app, review, sent, sign, tick } = setup(t)
  sign('Fix the bug.')
  app.dispatch('add')
  app.dispatch('signs', { text: 'Also run' })
  app.dispatch('hand')
  tick(20_000)
  assert.deepEqual(sent, [])
  assert.equal(review.shown, 'Fix the bug.')
  assert.equal(review.phase, 'waiting')
  // Signing on again: the next phrase brings the countdown back.
  app.dispatch('hand')
  app.dispatch('ready')
  sign('Run the tests.')
  tick(3000)
  assert.deepEqual(sent, ['Fix the bug. Run the tests.'])
})

test('a phrase that arrives while the next is signed waits for it', t => {
  const { app, review, sent, tick } = setup(t)
  app.dispatch('signs', { text: 'One' })
  app.dispatch('phrase', { text: 'One.', live: 'One' })
  app.dispatch('signs', { text: 'Two' })
  assert.equal(review.shown, 'One. Two')
  tick(5000)
  assert.deepEqual(sent, [])
  app.dispatch('translated', { text: 'Two.' })
  tick(3000)
  assert.deepEqual(sent, ['One. Two.'])
})

test('the live version goes along only when it says something different', t => {
  const { others, sign, tick } = setup(t)
  sign('How many files?', 'how many files')
  tick(3000)
  sign('How many files do you have?', 'How many folders are there?')
  tick(3000)
  assert.deepEqual(others, ['', 'How many folders are there?'])
})

test('hidden live text is not shown, but still goes along with the message', t => {
  const { app, review, sent, others, sign, tick } = setup(t)
  review.isLiveShown = false
  sign('Fix the bug.', 'Fix the')
  app.dispatch('add')
  app.dispatch('signs', { text: 'Then run' })
  assert.equal(review.shown, 'Fix the bug.')
  assert.equal(review.isTranslating, true)
  app.dispatch('translated', { text: 'Then run the tests.', live: 'Then run' })
  assert.equal(review.isTranslating, false)
  assert.equal(review.shown, 'Fix the bug. Then run the tests.')
  tick(3000)
  assert.deepEqual(sent, ['Fix the bug. Then run the tests.'])
  assert.deepEqual(others, ['Fix the Then run'])
})
