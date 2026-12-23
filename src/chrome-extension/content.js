/** Runs inside a chat page. Its only job is to put text in the chat box. */
import { isMarked, mark } from '../common/prompt.js'
import { siteFor } from './sites.js'

const isVisible = element => element.getClientRects().length > 0

function findInput() {
  for (const selector of siteFor(location.href)?.inputs ?? []) {
    const input = [...document.querySelectorAll(selector)].find(isVisible)
    if (input) return input
  }
  return null
}

const squash = text => text.replace(/\s+/g, ' ').trim()
const isPlain = input => input instanceof HTMLTextAreaElement
const read = input => squash(isPlain(input) ? input.value : input.innerText)

function moveCursorToEnd(input) {
  input.focus()
  if (isPlain(input)) return input.setSelectionRange(input.value.length, input.value.length)
  const selection = getSelection()
  selection.selectAllChildren(input)
  selection.collapseToEnd()
}

/** Adds to whatever is in the box, so nothing the person typed is lost. */
async function insert(signed) {
  const input = findInput()
  if (!input) return { error: 'no_chat_box' }
  const before = read(input)
  // One mark covers everything signed into the same message.
  const text = isMarked(before) ? signed : mark({ text: signed })
  moveCursorToEnd(input)
  // Deprecated, but it is the one way that sites treat as typing.
  // Changing the page directly shows the text, but the site doesn't see it.
  document.execCommand('insertText', false, before ? ` ${text}` : text)
  await new Promise(resolve => setTimeout(resolve, 50))
  return read(input) === squash(`${before} ${text}`) ? { ok: true } : { error: 'not_inserted' }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'insert') return
  insert(message.text).then(reply, () => reply({ error: 'failed' }))
  return true
})
