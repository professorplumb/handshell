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

/** Adds to whatever is in the box, so nothing the person typed is lost. */
async function add(compose) {
  const input = findInput()
  if (!input) return { error: 'no_chat_box' }
  const before = read(input)
  const text = compose(before)
  if (!text) return { ok: true }
  moveCursorToEnd(input)
  // Deprecated, but it is the one way that sites treat as typing.
  // Changing the page directly shows the text, but the site doesn't see it.
  document.execCommand('insertText', false, before ? ` ${text}` : text)
  await new Promise(resolve => setTimeout(resolve, 50))
  return read(input) === squash(`${before} ${text}`) ? { ok: true } : { error: 'not_inserted' }
}

/** Is the introduction in this chat, or waiting in its chat box? */
export function isIntroduced() {
  const input = findInput()
  return hasIntro(squash(document.body.innerText)) || (!!input && hasIntro(read(input)))
}

export const addIntro = () => add(() => (isIntroduced() ? '' : `${INTRO_LINE} ${INTRO_ONLY}`))

/** One mark covers everything signed into the same message. */
export const addSigned = signed => add(before => [
  !isIntroduced() && INTRO_LINE,
  isMarked(before) ? signed : mark({ text: signed }),
].filter(Boolean).join(' '))
