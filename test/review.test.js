import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Review } from '../src/common/review.js'

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const sent = []
  const review = new Review({ onSend: text => sent.push(text) })
  return { review, sent, tick: ms => { for (let i = 0; i < ms; i += 100) t.mock.timers.tick(100) } }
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

test('the countdown runs down to zero, then shows as sent for a moment', t => {
  const { review, sent, tick } = setup(t)
  review.done('Fix the bug.')
  tick(2900)
  assert.ok(review.left > 0 && review.left <= 0.1)
  assert.deepEqual(sent, [])
  tick(100)
  assert.deepEqual(sent, ['Fix the bug.'])
  assert.equal(review.phase, 'sent')
  review.send()
  tick(600)
  assert.equal(review.phase, 'idle')
  assert.equal(sent.length, 1)
})

test('pressing a button in the last moment stops the clock', t => {
  const { review, sent, tick } = setup(t)
  review.done('Delete it.')
  tick(2900)
  review.hold()
  tick(5000)
  assert.deepEqual(sent, [])
  review.cancel()
  assert.equal(review.phase, 'idle')
})

test('signing right after sending starts a new message', t => {
  const { review, sent, tick } = setup(t)
  review.done('One.')
  tick(3000)
  review.signing('Two')
  tick(1000)
  assert.equal(review.phase, 'signing')
  review.done('Two.')
  tick(3000)
  assert.deepEqual(sent, ['One.', 'Two.'])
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

test('the live version goes along only when it says something different', t => {
  const { tick } = setup(t)
  const sent = []
  const review = new Review({ onSend: (text, other) => sent.push([text, other]) })
  review.done('How many files?', 'how many files')
  tick(4000)
  review.done('How many files do you have?', 'How many folders are there?')
  tick(4000)
  review.done('Fix the bug.')
  review.done('Run the tests.', 'Run the test')
  tick(4000)
  assert.deepEqual(sent, [
    ['How many files?', ''],
    ['How many files do you have?', 'How many folders are there?'],
    ['Fix the bug. Run the tests.', 'Fix the bug. Run the test'],
  ])
})

test('pausing keeps the live version, and editing the text drops it', t => {
  setup(t)
  const review = new Review()
  review.done('Open use off.', 'Open use of')
  review.hold()
  assert.equal(review.other, 'Open use of')
  review.edit('Open useAuth.')
  assert.equal(review.other, '')
})
