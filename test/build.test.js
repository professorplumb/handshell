import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { build } from '../scripts/build.js'
import { Introduced } from '../src/chrome-extension/introduced.js'
import { SITES, siteFor } from '../src/chrome-extension/sites.js'
import { INTRO_LINE, hasIntro, isMarked, mark } from '../src/common/prompt.js'

// People install straight from dist/, so it has to be committed and current.
test('dist is up to date (if this fails, run pnpm build)', async t => {
  const fresh = await mkdtemp(join(tmpdir(), 'handshell-'))
  t.after(() => rm(fresh, { recursive: true }))
  await build({ outDir: fresh })
  const files = (await readdir(fresh, { recursive: true, withFileTypes: true })).filter(f => f.isFile())
  assert.ok(files.length >= 7)
  for (const file of files) {
    const path = join(file.parentPath, file.name).slice(fresh.length + 1)
    const committed = await readFile(fileURLToPath(new URL(`../dist/${path}`, import.meta.url)), 'utf8')
    assert.equal(committed, await readFile(join(fresh, path), 'utf8'), path)
  }
})

test('messages are marked as signed, with a second reading when there is one', () => {
  assert.equal(mark({ text: 'Fix it.' }), '[Signed in ASL] Fix it.')
  assert.equal(mark({ text: 'Fix it.', other: 'Fix\n"that".' }), `[Signed in ASL. Could also be: "Fix 'that'."] Fix it.`)
})

test('the introduction does not count as a signed message', () => {
  assert.ok(!INTRO_LINE.includes('\n'))
  assert.ok(hasIntro(INTRO_LINE) && !isMarked(INTRO_LINE))
  assert.ok(isMarked(`${INTRO_LINE} ${mark({ text: 'Fix it.' })}`))
})

test('a tab without an address has no chat to introduce', () => {
  assert.equal(new Introduced({ getItem: () => null, setItem() {} }).has(), false)
})

test('chats that were introduced, or closed, stay that way', () => {
  const store = new Map()
  const storage = { getItem: name => store.get(name) ?? null, setItem: (name, value) => store.set(name, value) }
  const [a, b] = ['https://gemini.google.com/app/0123456789abcdef', 'https://gemini.google.com/app/fedcba9876543210']
  const chats = new Introduced(storage)
  chats.follow(a)
  assert.ok(!chats.has())
  chats.add()
  chats.follow(b)
  assert.ok(!chats.has())
  // A new chat keeps its answer once it gets an address. The next new chat starts over.
  chats.follow('https://claude.ai/new')
  chats.add()
  chats.follow('https://claude.ai/chat/0b0e8f8a-1111-4222-8333-444455556666')
  assert.ok(chats.has())
  chats.follow('https://claude.ai/new')
  assert.ok(!chats.has())
  const later = new Introduced(storage)
  later.follow(a)
  assert.ok(later.has())
})

test('the extension runs only on supported chat sites', async () => {
  const manifest = JSON.parse(await readFile(new URL('../src/chrome-extension/manifest.json', import.meta.url), 'utf8'))
  const addresses = SITES.map(site => `${site.origin}/*`)
  assert.deepEqual(manifest.host_permissions, [...addresses, 'https://handshell.onrender.com/*'])
  assert.deepEqual(manifest.content_scripts.flatMap(script => script.matches), addresses)
  assert.equal(siteFor('https://claude.ai/new').name, 'Claude')
  for (const url of [undefined, '', 'chrome://extensions', 'https://claude.ai.example.com/', 'http://claude.ai/', 'https://example.com/?https://claude.ai']) {
    assert.equal(siteFor(url), null, url)
  }
})
