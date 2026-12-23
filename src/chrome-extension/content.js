/** Runs inside a chat page. Its only job is to put text in the chat box. */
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
const read = input => squash(input.innerText)

async function insert(text) {
  const input = findInput()
  if (!input) return { error: 'no_chat_box' }
  const before = read(input)
  input.focus()
  const selection = getSelection()
  selection.selectAllChildren(input)
  selection.collapseToEnd()
  // Deprecated, but it is the one way that rich text editors treat as typing.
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
