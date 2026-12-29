/** Finds the page's chat box and types into it. */
import { INTRO_LINE, INTRO_ONLY, hasIntro, isMarked, mark } from '../common/prompt.js'
import { siteFor } from './sites.js'

const isVisible = element => element.getClientRects().length > 0

export function findInput() {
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

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(find, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) {
    const found = find()
    if (found) return found
  }
  return null
}

const describe = button => [button.id, button.getAttribute('data-testid'), button.getAttribute('aria-label')].join(' ')

/** The chat box's buttons: the first group around the input that has any. */
function findButtons(input) {
  for (let box = input.parentElement, i = 0; box && box !== document.body && i < 14; box = box.parentElement, i++) {
    const buttons = [...box.querySelectorAll('button, [role="button"]')].filter(isVisible)
    const stop = buttons.find(button => /\bstop\b/i.test(describe(button)))
    const send = buttons.find(button => /\b(send|submit)\b/i.test(describe(button)) && !/feedback/i.test(describe(button)))
      ?? buttons.find(button => button !== stop && button.matches('form [type="submit"]'))
    if (send || stop) return { send, stop }
  }
  return {}
}
const isEnabled = button => !button.disabled && button.getAttribute('aria-disabled') !== 'true'

/** Presses the site's own Send button once. Never twice: that could send twice. */
async function send(input) {
  const button = await waitFor(() => {
    const { send } = findButtons(input)
    return send && isEnabled(send) ? send : null
  }, 1500)
  if (!button && findButtons(input).stop) return { ok: true, notSent: 'busy' }
  if (button) button.click()
  // Some layouts give the button no name. Enter sends in all of them.
  else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }))
  const isSent = await waitFor(() => !input.isConnected || !read(input), 2500)
  return isSent ? { ok: true, isSent: true } : { ok: true, notSent: 'not_sent' }
}

/**
 * Adds to whatever is in the box, so nothing the person typed is lost.
 * Text that was already there is theirs to send, so then we never send for them.
 */
async function add(compose, isSending) {
  const input = findInput()
  if (!input) return { error: 'no_chat_box' }
  const before = read(input)
  const text = compose(before)
  if (!text) return { ok: true }
  moveCursorToEnd(input)
  // Deprecated, but it is the one way that sites treat as typing.
  // Changing the page directly shows the text, but the site doesn't see it.
  document.execCommand('insertText', false, before ? ` ${text}` : text)
  await wait(50)
  if (read(input) !== squash(`${before} ${text}`)) return { error: 'not_inserted' }
  if (!isSending) return { ok: true }
  return before ? { ok: true, notSent: 'had_text' } : send(input)
}

/** Is the introduction in this chat? `isWaiting` means it is in the box, unsent. */
export function findIntro() {
  const input = findInput()
  const isWaiting = !!input && hasIntro(read(input))
  return { isWaiting, isIntroduced: isWaiting || hasIntro(squash(document.body.innerText)) }
}

export const addIntro = isSending => add(() => (findIntro().isIntroduced ? '' : `${INTRO_LINE} ${INTRO_ONLY}`), isSending)

/** One mark covers everything signed into the same message. Edits go on the same line. */
export const addSigned = (signed, { withIntro, isSending }) => add(before => [
  withIntro && !findIntro().isIntroduced && INTRO_LINE,
  isMarked(before) ? squash(signed) : mark({ text: squash(signed) }),
].filter(Boolean).join(' '), isSending)
