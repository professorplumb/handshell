import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HandReader, isPointing } from '../src/common/hand-reader.js'

const hand = (shape, { tip = { x: 0.5, y: 0.4 }, y = 0.5, score = 0.9 } = {}) => ({ shape, score, tip, palm: { x: 0.5, y } })
const leftCorner = { ...hand('None', { tip: { x: 0.05, y: 0.08 } }), isPointing: true }
const corner = { ...hand('None', { tip: { x: 0.95, y: 0.08 } }), isPointing: true }

function setup(isReviewing = true) {
  const commands = []
  const raised = []
  const reader = new HandReader({ onCommand: c => commands.push(c), onRaised: r => raised.push(r) })
  let now = 0
  const see = (ms, ...hands) => { for (let i = 0; i < ms; i += 50) reader.see((now += 50), hands, isReviewing) }
  see(100)
  return { commands, raised, reader, see, review: is => { isReviewing = is } }
}

test('a held handshape counts once, while it is still up', () => {
  for (const [shape, command] of [['Thumb_Up', 'send'], ['Thumb_Down', 'cancel'], ['Pointing_Up', 'edit']]) {
    const { commands, reader, see, review } = setup()
    see(900, hand(shape))
    assert.deepEqual(commands, [])
    see(200, hand(shape))
    assert.deepEqual(commands, [command])
    // It stays up after the review, and doesn't count again until it's made again.
    review(false)
    see(3000, hand(shape))
    assert.equal(reader.gestureSeen, 4200)
    review(true)
    see(3000, hand(shape))
    assert.deepEqual(commands, [command])
    see(500)
    see(1100, hand(shape))
    assert.deepEqual(commands, [command, command])
  }
})

test('a short, uncertain or unknown handshape does nothing', () => {
  const { commands, see } = setup()
  see(900, hand('Thumb_Up'))
  see(500)
  see(2000, hand('Thumb_Up', { score: 0.4, y: 0.9 }))
  see(2000, hand('Victory', { y: 0.9 }))
  see(500)
  assert.deepEqual(commands, [])
})

test('losing the hand for a moment does not start over', () => {
  const { commands, see } = setup()
  see(500, hand('Thumb_Up'))
  see(100)
  see(500, hand('Thumb_Up'))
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
  see(1100, hand('Thumb_Up'))
  assert.deepEqual(commands, ['send'])
})

test('the corner works in every mode, at once, and only once until the finger leaves', () => {
  for (const mode of [true, false]) {
    const { commands, see, review } = setup(mode)
    see(900, corner)
    assert.deepEqual(commands, [])
    see(200, corner)
    assert.deepEqual(commands, ['hand'])
    review(!mode)
    see(5000, corner)
    assert.deepEqual(commands, ['hand'])
    see(500)
    see(1100, corner)
    assert.deepEqual(commands, ['hand', 'hand'])
    see(500)
    see(1100, leftCorner)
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

test('raised hands ask to add more', () => {
  const { commands, see } = setup()
  see(500)
  see(900, hand('None'))
  assert.deepEqual(commands, [])
  see(200, hand('None'))
  assert.deepEqual(commands, ['add'])
})

test('hands still up from the phrase must come down before they can add', () => {
  const { commands, see, review } = setup(false)
  see(500, hand('None'))
  review(true)
  see(3000, hand('None'))
  see(500)
  assert.deepEqual(commands, [])
  see(1100, hand('None'))
  assert.deepEqual(commands, ['add'])
})

test('a raised hand on its way to a handshape means the handshape', () => {
  const { commands, see } = setup()
  see(500)
  see(600, hand('None'))
  see(1100, hand('Thumb_Up'))
  assert.deepEqual(commands, ['send'])
})

test('a command stops the clock however low the hand is', () => {
  const { raised, see } = setup()
  see(500)
  see(200, hand('Thumb_Up', { y: 0.9 }))
  assert.deepEqual(raised, [true])
})

test('only a pointing finger works in the corner', () => {
  const { commands, see } = setup(false)
  see(5000, { ...corner, isPointing: false })
  assert.deepEqual(commands, [])
})

test('a finger passing through the corner shows nothing', () => {
  const shown = []
  const reader = new HandReader({ onCommand() {}, onRaised() {}, onHold: hold => shown.push(hold?.progress ?? 0) })
  for (let now = 0; now <= 1000; now += 50) reader.see(now, [corner], false)
  assert.ok(shown.slice(0, 7).every(progress => progress === 0))
  assert.ok(shown[10] > 0 && shown[10] < 0.5)
})

test('pointing means the index finger alone, at any angle', () => {
  // Wrist at the origin. Fingers are out (2) or folded (0.8); middle joints are at 1.2.
  const points = (out, angle) => Array.from({ length: 21 }, (_, i) => {
    const finger = Math.floor((i - 1) / 4) // 1 is the index finger
    const length = i === 0 ? 0 : i % 4 === 2 ? 1.2 : i % 4 === 0 ? (out.includes(finger) ? 2 : 0.8) : 1
    return { x: (length * Math.cos(angle)) / (4 / 3), y: length * Math.sin(angle) }
  })
  for (const angle of [0, 1, 2, 4]) {
    assert.ok(isPointing(points([1], angle), 4 / 3))
    for (const other of [[], [1, 2], [1, 2, 3, 4], [4]]) assert.ok(!isPointing(points(other, angle), 4 / 3), String(other))
  }
})
