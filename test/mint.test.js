import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check, mintWithKey } from '../src/common/mint.js'

test('when Sign-Speak does not answer, only an offline computer is told to check its connection', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new TypeError('Failed to fetch') })
  let onLine = true
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return onLine } } })
  await assert.rejects(check(() => mintWithKey('s8k_sk_x')), { message: 'sign_speak_timeout' })
  assert.equal(calls, 2) // Tried once more before giving up.
  onLine = false
  await assert.rejects(check(() => mintWithKey('s8k_sk_x')), { message: 'network_failed' })
})
