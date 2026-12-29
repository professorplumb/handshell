import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HandReader } from '../src/common/hand-reader.js'

const hand = (shape, { tip = { x: 0.5, y: 0.4 }, y = 0.5, score = 0.9 } = {}) => ({ shape, score, tip, palm: { x: 0.5, y } })
const leftCorner = hand('None', { tip: { x: 0.05, y: 0.08 } })
const corner = hand('None', { tip: { x: 0.95, y: 0.08 } })

function setup(isReviewing = true) {
  const commands = []
  const raised = []
  const reader = new HandReader({ onCommand: c => commands.push(c), onRaised: r => raised.push(r) })
  let now = 0
  const see = (ms, ...hands) => { for (let i = 0; i < ms; i += 50) reader.see((now += 50), hands, isReviewing) }
  see(100)
  return { commands, raised, reader, see, review: is => { isReviewing = is } }
}

test('a held handshape counts once, when it is let go', () => {
  for (const [shape, command] of [['Thumb_Up', 'send'], ['Thumb_Down', 'cancel'], ['Pointing_Up', 'edit']]) {
    const { commands, see } = setup()
    see(2000, hand(shape))
    assert.deepEqual(commands, [])
    see(500)
    assert.deepEqual(commands, [command])
  }
})

test('a short, uncertain or unknown handshape does nothing', () => {
  const { commands, see } = setup()
  see(400, hand('Thumb_Up'))
  see(500)
  see(2000, hand('Thumb_Up', { score: 0.4, y: 0.9 }))
  see(2000, hand('Victory', { y: 0.9 }))
  see(500)
  assert.deepEqual(commands, [])
})

test('losing the hand for a moment does not start over', () => {
  const { commands, see } = setup()
  see(300, hand('Thumb_Up'))
  see(100)
  see(300, hand('Thumb_Up'))
  see(500)
  assert.deepEqual(commands, ['send'])
})

test('handshapes are ignored outside the review', () => {
  const { commands, see } = setup(false)
  see(3000, hand('Thumb_Up'))
  see(500)
  assert.deepEqual(commands, [])
})

test('the last sign of a phrase is not a command until it is made again', () => {
  const { commands, see, review } = setup(false)
  see(500, hand('Thumb_Up'))
  review(true)
  see(3000, hand('Thumb_Up'))
  see(500)
  assert.deepEqual(commands, [])
  see(1000, hand('Thumb_Up'))
  see(500)
  assert.deepEqual(commands, ['send'])
})

test('the corner works in every mode, at once, and only once until the finger leaves', () => {
  for (const mode of [true, false]) {
    const { commands, see, review } = setup(mode)
    see(600, corner)
    assert.deepEqual(commands, [])
    see(200, corner)
    assert.deepEqual(commands, ['hand'])
    review(!mode)
    see(5000, corner)
    assert.deepEqual(commands, ['hand'])
    see(500)
    see(800, corner)
    assert.deepEqual(commands, ['hand', 'hand'])
    see(500)
    see(800, leftCorner)
    assert.deepEqual(commands, ['hand', 'hand', 'hand'])
  }
})

test('raised hands are noticed during the review only, and resting hands are not raised', () => {
  const { raised, see, review } = setup()
  see(500, hand('None', { y: 0.9 }))
  assert.deepEqual(raised, [])
  see(500, hand('None'))
  see(100)
  assert.deepEqual(raised, [true])
  see(500)
  assert.deepEqual(raised, [true, false])
  review(false)
  see(500, hand('None'))
  assert.equal(raised.length, 2)
  // Hands still up from the last phrase stop the clock too.
  review(true)
  see(50, hand('None'))
  assert.deepEqual(raised, [true, false, true])
})

test('raised hands ask to add more, once they are lowered', () => {
  const { commands, see } = setup()
  see(500)
  see(3000, hand('None'))
  assert.deepEqual(commands, [])
  see(500, hand('None', { y: 0.9 }))
  assert.deepEqual(commands, ['add'])
})

test('hands still up from the phrase must come down before they can add', () => {
  const { commands, see, review } = setup(false)
  see(500, hand('None'))
  review(true)
  see(3000, hand('None'))
  see(500)
  assert.deepEqual(commands, [])
  see(1000, hand('None'))
  see(500)
  assert.deepEqual(commands, ['add'])
})

test('a raised hand on its way to or from a handshape means the handshape', () => {
  const { commands, see } = setup()
  see(500)
  see(1000, hand('None'))
  see(1000, hand('Thumb_Up'))
  see(200, hand('None'))
  see(500)
  assert.deepEqual(commands, ['send'])
})

test('a command stops the clock however low the hand is', () => {
  const { raised, see } = setup()
  see(500)
  see(200, hand('Thumb_Up', { y: 0.9 }))
  assert.deepEqual(raised, [true])
})
