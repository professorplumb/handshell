import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createApp } from '../src/server/app.js'
import { Relay } from '../src/server/relay.js'

const TOKEN = 'a'.repeat(64)
const OTHER = 'b'.repeat(64)
const KEY = 's8k_sk_private'
const minted = []
let server, base

before(async () => {
  server = createApp({
    apiKey: KEY, inviteCode: 'let-me-in', mintsPerHour: 4,
    relay: new Relay({ waitMs: 100 }),
    fetchImpl: async (url, options) => {
      minted.push({ url, options })
      return Response.json({ client_secret: { value: 's8k_cs_x' }, ice_servers: [] }, { status: 201 })
    },
  }).listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => server.close())

const call = (path, { token = TOKEN, body, ...options } = {}) => fetch(base + path, {
  method: body ? 'POST' : 'GET',
  headers: { authorization: `Bearer ${token}` },
  body: body && JSON.stringify(body),
  ...options,
})

test('a message reaches only its own session, and is dropped once acknowledged', async () => {
  assert.equal((await call('/api/messages', { body: { text: 'early' } })).status, 409)
  await call('/api/messages?after=0')
  await call('/api/messages?after=0', { token: OTHER })

  const waiting = call('/api/messages?after=0').then(r => r.json())
  const { id } = await (await call('/api/messages', { body: { text: ' Fix the bug. ', other: 'Fix the bugs.' } })).json()
  assert.deepEqual(await waiting, { messages: [{ id, text: 'Fix the bug.', other: 'Fix the bugs.' }] })

  assert.deepEqual(await (await call('/api/messages?after=0', { token: OTHER })).json(), { messages: [] })
  assert.equal((await (await call('/api/messages?after=0')).json()).messages.length, 1)
  assert.deepEqual(await (await call(`/api/messages?after=${id}`)).json(), { messages: [] })

  await call('/api/state', { body: { id, state: 'started' } })
  assert.deepEqual(await (await call(`/api/status?id=${id}`)).json(), { online: true, ended: false, state: 'started' })
})

test('when a session ends, its page finds out and its messages are dropped', async () => {
  const token = 'e'.repeat(64)
  const body = { text: 'Too late.' }
  await call('/api/messages?after=0', { token })
  assert.equal((await call('/api/messages', { token, body })).status, 201)
  assert.equal((await call('/api/end', { token, body: {} })).status, 200)
  assert.deepEqual(await (await call('/api/status', { token })).json(), { online: false, ended: true, state: null })
  assert.equal((await call('/api/messages?after=0', { token })).status, 410)
  assert.equal((await call('/api/messages', { token, body })).status, 409)
})

test('ids keep rising after a server restart', async () => {
  const relay = new Relay({ waitMs: 1 })
  await relay.collect(TOKEN, 7)
  assert.equal(relay.send(TOKEN, 'hello').id, 8)
})

test('bad input is refused', async () => {
  assert.equal((await call('/api/status', { token: 'short' })).status, 401)
  assert.equal((await call('/api/messages?after=-1')).status, 400)
  assert.equal((await call('/api/messages', { body: { text: '' } })).status, 400)
  assert.equal((await call('/api/messages', { body: { text: 'x'.repeat(5000) } })).status, 400)
  assert.equal((await call('/api/messages', { body: { text: 'x'.repeat(50_000) } })).status, 413)
  assert.equal((await call('/api/messages', { body: { text: 'ok', other: 5 } })).status, 400)
  assert.equal((await call('/api/state', { body: { id: 1, state: 'other' } })).status, 400)
})

test('only the right invite gets a session, never the key, and attempts are limited', async () => {
  assert.equal((await call('/api/secret', { body: { invite: 'wrong' } })).status, 403)
  assert.equal(minted.length, 0)
  const response = await call('/api/secret', { body: { invite: 'let-me-in' } })
  const text = await response.text()
  assert.equal(response.status, 201)
  assert.ok(text.includes('s8k_cs_x') && !text.includes(KEY))
  assert.equal(minted[0].options.headers.Authorization, `Bearer ${KEY}`)
  assert.equal(JSON.parse(minted[0].options.body).session.slr.model, 'iris.5.glance')
  await call('/api/secret', { body: { invite: 'wrong' } })
  await call('/api/secret', { body: { invite: 'wrong' } })
  assert.equal((await call('/api/secret', { body: { invite: 'let-me-in' } })).status, 429)
})

test('an invite can choose a model, but only one that works', async t => {
  const own = createApp({ apiKey: KEY, inviteCode: 'x', fetchImpl: async (url, { body }) => Response.json({ client_secret: JSON.parse(body).session.slr.model }) }).listen(0, '127.0.0.1')
  t.after(() => own.close())
  await new Promise(resolve => own.once('listening', resolve))
  const ask = model => fetch(`http://127.0.0.1:${own.address().port}/api/secret`, { method: 'POST', body: JSON.stringify({ invite: 'x', model }) })
  assert.equal((await (await ask('iris.5.gaze')).json()).client_secret, 'iris.5.gaze')
  for (const model of ['iris.5.glimpse', 'other', 5, null]) assert.equal((await ask(model)).status, 400)
})

test('if Sign-Speak does not answer, it is asked once more', async t => {
  for (const [failures, status] of [[1, 200], [9, 504]]) {
    let calls = 0
    const own = createApp({
      apiKey: KEY, inviteCode: 'x', signSpeakTimeoutMs: 30,
      fetchImpl: async (url, { signal }) => {
        if (++calls > failures) return Response.json({ client_secret: {} })
        // Keeps the process awake, as a real request would.
        await new Promise((_, reject) => { const wait = setTimeout(() => {}, 5000); signal.onabort = () => { clearTimeout(wait); reject(signal.reason) } })
      },
    }).listen(0, '127.0.0.1')
    t.after(() => own.close())
    await new Promise(resolve => own.once('listening', resolve))
    const response = await fetch(`http://127.0.0.1:${own.address().port}/api/secret`, { method: 'POST', body: JSON.stringify({ invite: 'x' }) })
    assert.deepEqual([calls, response.status === 504 ? 504 : 200], [2, status])
  }
})

test('serves the page but no other files', async () => {
  const page = await fetch(base + '/')
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/)
  assert.equal((await fetch(base + '/healthz')).status, 200)
  const video = await fetch(base + '/video', { redirect: 'manual' })
  assert.equal(video.status, 302)
  assert.match(video.headers.get('location'), /^https:\/\/youtu\.be\//)
  for (const path of ['/package.json', '/.env', '/..%2fpackage.json', '/server/app.js', '/common', '/common/../server/app.js', '/common/%2e%2e/server/app.js']) {
    assert.equal((await fetch(base + path)).status, 404)
  }
})

test('the page can load everything it imports', async () => {
  const seen = new Set()
  async function load(path) {
    if (seen.has(path)) return
    seen.add(path)
    const response = await fetch(base + path)
    assert.equal(response.status, 200, path)
    const code = await response.text()
    for (const [, name] of code.matchAll(/^import .* from '(\..+)'$/gm)) {
      await load(new URL(name, base + path).pathname)
    }
  }
  await load('/common/style.css')
  await load('/app.js')
  assert.ok(seen.has('/common/state.js'))
})

test('a page that waits for the end hears of it at once, and only for its own session', async () => {
  const [mine, other] = ['1', '2'].map(digit => ({ Authorization: `Bearer ${digit.repeat(64)}` }))
  for (const headers of [mine, other]) await fetch(base + '/api/messages', { headers })
  const wait = headers => fetch(base + '/api/ended', { headers }).then(r => r.json())
  assert.deepEqual(await wait(mine), { ended: false }, 'nothing happened for a while')
  const both = Promise.all([wait(mine), wait(other)])
  await fetch(base + '/api/end', { method: 'POST', headers: mine, body: '{}' })
  assert.deepEqual(await both, [{ ended: true }, { ended: false }])
  assert.deepEqual(await wait(mine), { ended: true }, 'also when asked later')
})
