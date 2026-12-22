import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clean } from '../src/common/session.js'

test('hides caption credits, and nothing else', () => {
  for (const text of ['Captioned by aslcaptions.com', 'Captioned by aslcaptions.', 'Captioned by aslcaptions', 'Captioned by']) {
    assert.equal(clean(text), '')
  }
  for (const text of ['I must wash the dishes.', 'The video is captioned by aslcaptions.com', 'Captioned by my sister.']) {
    assert.equal(clean(text), text)
  }
})
