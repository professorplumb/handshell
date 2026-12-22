import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Review } from '../public/review.js'

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sent = []
  const review = new Review({ onSend: text => sent.push(text) })
  return { review, sent, tick: ms => { for (let i = 0; i < ms; i += 1000) t.mock.timers.tick(1000) } }
}

test('sends after three seconds, once', t => {
  const { review, sent, tick } = setup(t)
  review.signing()
  review.signing('Fix the')
  review.done('Fix the bug.')
  tick(2000)
  assert.deepEqual(sent, [])
  tick(5000)
  assert.deepEqual(sent, ['Fix the bug.'])
  assert.equal(review.phase, 'idle')
})

test('cancel stops the countdown', t => {
  const { review, sent, tick } = setup(t)
  review.done('Delete it.')
  tick(2000)
  review.cancel()
  tick(5000)
  assert.deepEqual(sent, [])
})

test('signing again pauses, then adds to the message', t => {
  const { review, sent, tick } = setup(t)
  review.done('Fix the bug.')
  tick(2000)
  review.signing()
  tick(8000)
  assert.deepEqual(sent, [])
  review.done('Run the tests.')
  tick(3000)
  assert.deepEqual(sent, ['Fix the bug. Run the tests.'])
})

test('movement with no translation returns to a full countdown', t => {
  const { review, sent, tick } = setup(t)
  review.done('Fix the bug.')
  review.signing()
  tick(5000)
  review.done('')
  assert.equal(review.phase, 'countdown')
  assert.equal(review.left, 3)
  tick(3000)
  assert.deepEqual(sent, ['Fix the bug.'])
})

test('editing waits for the person to send', t => {
  const { review, sent, tick } = setup(t)
  review.done('Open use off.')
  review.edit('Open useAuth.')
  tick(20_000)
  assert.deepEqual(sent, [])
  review.send()
  assert.deepEqual(sent, ['Open useAuth.'])
})

test('an empty translation sends nothing', t => {
  const { review, sent, tick } = setup(t)
  review.signing()
  review.done('  ')
  tick(5000)
  assert.deepEqual(sent, [])
  assert.equal(review.phase, 'idle')
})

test('turning signing off holds a finished message and drops unfinished signing', t => {
  const { review, sent, tick } = setup(t)
  review.done('Fix the bug.')
  review.signing('Also run')
  review.hold()
  tick(20_000)
  assert.deepEqual(sent, [])
  assert.equal(review.text, 'Fix the bug.')
  assert.equal(review.phase, 'paused')
})
