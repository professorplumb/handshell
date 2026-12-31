import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pageUrl } from '../src/common/link.js'
import { beside, parsePlace } from '../src/common/place.js'

const screen = { x: 0, y: 25, width: 1800, height: 1000 }
const place = (x, width, y = 100, height = 500) => beside({ x, y, width, height }, screen, 440, 860)

test('the window goes beside the terminal, and stays on the screen', () => {
  assert.equal(place(0, 900), '900,100,440,860')
  assert.equal(place(600, 1200), '160,100,440,860', 'no room on the right')
  assert.equal(place(500, 900), '60,100,440,860', 'more room on the left')
  assert.equal(place(100, 1600), '1360,100,440,860', 'no room on either side')
  assert.equal(place(0, 1800, 25, 1000), '1360,25,440,1000', 'as tall as the terminal')
  assert.equal(place(0, 900, 600), '900,165,440,860', 'a low terminal')
  assert.equal(beside({ x: -1500, y: 0, width: 800, height: 900 }, { x: -1600, y: 0, width: 1600, height: 900 }, 440, 860), '-700,0,440,900')
})

test('only four whole numbers go in the address', () => {
  assert.deepEqual(parsePlace('900,-100,440,860\n'), [900, -100, 440, 860])
  for (const bad of [undefined, '', 'error', '1,2,3', '1,2,3,x', '1,2,3,4&invite=x']) assert.equal(parsePlace(bad), null)
  assert.equal(pageUrl('https://a.b', 't', 'claude', '1,2,3,4\n'), 'https://a.b/#pair=t&agent=claude&at=1,2,3,4')
  assert.equal(pageUrl('https://a.b', 't', 'claude', ''), 'https://a.b/#pair=t&agent=claude')
})
