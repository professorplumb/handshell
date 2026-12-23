/**
 * Adds a button to the page's chat box that opens the panel. It copies the look
 * of a button that is already there, so it needs no knowledge of each site's
 * design. If no place looks right, it adds nothing: the toolbar icon still works.
 */
import { HANDSHELL_ICON } from '../common/icons.js'
import { findInput } from './chat-box.js'

const TAG = 'handshell-button'
const CHECK_MS = 400
const RETRY_MS = 5000

const STYLE = `
  button {
    all: unset; box-sizing: border-box; display: grid; place-items: center;
    width: 100%; height: 100%; border-radius: inherit; cursor: pointer;
  }
  button:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
  svg { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
`

function create(onPress) {
  const host = document.createElement(TAG)
  // A shadow root keeps the page's styles out of ours, and ours out of the page.
  const root = host.attachShadow({ mode: 'closed' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(STYLE)
  root.adoptedStyleSheets = [sheet]
  const button = document.createElement('button')
  button.type = 'button'
  button.title = 'Sign with Handshell'
  button.setAttribute('aria-label', button.title)
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${HANDSHELL_ICON}</svg>`
  button.addEventListener('click', event => {
    event.preventDefault()
    event.stopPropagation()
    // The page can't press it for the person.
    if (event.isTrusted) onPress()
  })
  root.append(button)
  return { host, svg: button.firstElementChild }
}

const isClear = color => color === 'transparent' || /[,/]\s*0\)$/.test(color)

/** Small, square, see-through buttons with an icon: attach, dictate and so on. */
function isIconButton(button) {
  const { width, height } = button.getBoundingClientRect()
  return width >= 24 && width <= 48 && Math.abs(width - height) <= 4
    && !button.innerText.trim().includes(' ') && isClear(getComputedStyle(button).backgroundColor)
}

function findNeighbors(input) {
  for (let box = input.parentElement, i = 0; box && box !== document.body && i < 14; box = box.parentElement, i++) {
    const buttons = [...box.querySelectorAll('button')].filter(isIconButton)
    if (!buttons.length) continue
    const { left, width } = box.getBoundingClientRect()
    const isRight = button => button.getBoundingClientRect().left > left + width / 2
    // Prefer the group on the right. In either group, take the one nearest the middle.
    const right = buttons.filter(isRight)
    const others = buttons.filter(button => !isRight(button)).reverse()
    return { box, neighbors: [...right.map(button => ({ button, where: 'before' })), ...others.map(button => ({ button, where: 'after' }))] }
  }
  return null
}

function copyLook({ host, svg }, neighbor) {
  const { width, height } = neighbor.getBoundingClientRect()
  const icon = neighbor.querySelector('svg, mat-icon, i') ?? neighbor
  const size = icon === neighbor ? 20 : Math.min(24, Math.max(16, icon.getBoundingClientRect().width))
  Object.assign(host.style, {
    all: 'initial', display: 'inline-block', flex: 'none', verticalAlign: 'middle',
    width: `${width}px`, height: `${height}px`,
    borderRadius: getComputedStyle(neighbor).borderRadius,
    color: getComputedStyle(icon).color,
  })
  svg.style.width = svg.style.height = `${size}px`
}

const fits = (inner, outer) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1
const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1

/** Puts the button beside its neighbor, and takes it out again if that disturbs the page. */
function place(made, { box, neighbors }, input) {
  const height = box.getBoundingClientRect().height
  for (const { button, where } of neighbors) {
    for (let node = button, i = 0; node !== box && i < 5; node = node.parentElement, i++) {
      const { display, flexDirection } = getComputedStyle(node.parentElement)
      if (!display.includes('flex') || flexDirection.startsWith('column')) continue
      copyLook(made, button)
      node[where](made.host)
      const [ours, theirs, group, outer] = [made.host, button, made.host.parentElement, box].map(e => e.getBoundingClientRect())
      const isRightPlace = Math.abs(ours.top + ours.height / 2 - theirs.top - theirs.height / 2) <= 3
        && [group, outer].every(around => [ours, theirs].every(inner => fits(inner, around)))
        && !neighbors.some(other => overlaps(ours, other.button.getBoundingClientRect()))
        && !overlaps(ours, input.getBoundingClientRect())
        && Math.abs(box.getBoundingClientRect().height - height) <= 1
      if (isRightPlace) return button
      made.host.remove()
    }
  }
  return null
}

/** Returns a function that takes the button away for good. */
export function keepOpenButton(onPress) {
  const made = create(onPress)
  let neighbor = null
  let timer = null
  let retryAt = 0

  let isStopped = false
  const stop = () => {
    isStopped = true
    observer.disconnect()
    themeObserver.disconnect()
    made.host.remove()
  }

  const check = () => {
    timer = null
    if (isStopped) return
    if (!chrome.runtime?.id) return stop() // The extension was updated or removed.
    // Left by an older version of the extension, or copied by the page.
    for (const other of document.querySelectorAll(TAG)) if (other !== made.host) other.remove()
    const input = findInput()
    const { width } = made.host.getBoundingClientRect()
    if (made.host.isConnected && width && input) {
      // Follow the site when it switches between light and dark.
      if (neighbor?.isConnected && neighbor.getClientRects().length) copyLook(made, neighbor)
    } else if (input && Date.now() >= retryAt) {
      const found = findNeighbors(input)
      neighbor = found && place(made, found, input)
      if (!neighbor) {
        retryAt = Date.now() + RETRY_MS
        setTimeout(schedule, RETRY_MS)
      }
    }
    observer.takeRecords() // Our own changes don't need another check.
  }
  const schedule = () => { timer ??= setTimeout(check, CHECK_MS) }
  // Sites rebuild the chat box often, for example when a new chat opens.
  const observer = new MutationObserver(schedule)
  observer.observe(document.documentElement, { childList: true, subtree: true })
  // Separate, because a second observe() on one element replaces the first.
  const themeObserver = new MutationObserver(schedule)
  themeObserver.observe(document.documentElement, { attributes: true })
  schedule()
  return stop
}
