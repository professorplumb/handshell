/**
 * Adds a button to the page's chat box that opens the panel. It copies the look
 * of a button that is already there, so it needs no knowledge of each site's
 * design. It tries to sit in line with that button, then to float beside it in
 * the chat box, then to float above the whole page. Each time it checks that the
 * person can really see it.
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
  svg { fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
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
  button.title = 'Sign with Handshell ASL'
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

function isSquare(button) {
  const { width, height } = button.getBoundingClientRect()
  return width >= 24 && width <= 56 && Math.abs(width - height) <= 4
}
/** Small, square, see-through buttons with an icon: attach, dictate and so on. */
const isIconButton = button => isSquare(button) && isClear(getComputedStyle(button).backgroundColor)

const NEAR_PX = 80

/** Part of the chat box, and not of a menu or header elsewhere on the page. */
function isNear(button, input) {
  const [a, b] = [button, input].map(e => e.getBoundingClientRect())
  return a.bottom > b.top - NEAR_PX && a.top < b.bottom + NEAR_PX && a.right > b.left - NEAR_PX * 2 && a.left < b.right + NEAR_PX * 3
}

/** The buttons to sit beside, best first. With none, the chat box itself. */
const findNeighbors = input => findGroup(input, isIconButton) ?? findGroup(input, isSquare)
  ?? { box: input, neighbors: [{ button: input, where: 'above' }] }

function findGroup(input, isWanted) {
  for (let box = input.parentElement, i = 0; box && box !== document.body && i < 14; box = box.parentElement, i++) {
    const buttons = [...box.querySelectorAll('button, [role="button"]')].filter(button => isWanted(button) && isNear(button, input))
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

/** Any CSS color as [red, green, blue, alpha], by painting one pixel with it. */
const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
function rgba(color) {
  canvas.clearRect(0, 0, 1, 1)
  canvas.fillStyle = 'transparent'
  canvas.fillStyle = color
  canvas.fillRect(0, 0, 1, 1)
  return [...canvas.getImageData(0, 0, 1, 1).data]
}
const brightness = ([r, g, b]) => (r * 299 + g * 587 + b * 114) / 1000

function backgroundOf(element) {
  for (let e = element; e; e = e.parentElement) {
    const color = rgba(getComputedStyle(e).backgroundColor)
    if (color[3] > 128) return color
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? [0, 0, 0, 255] : [255, 255, 255, 255]
}

/** Icons are painted in several ways, so take the first color that can be seen. */
function iconColor(icon, neighbor) {
  const shape = icon.querySelector?.('path, circle, rect, use') ?? icon
  const { fill, stroke } = getComputedStyle(shape)
  const behind = brightness(backgroundOf(neighbor.parentElement))
  const isSeen = color => {
    const painted = rgba(color)
    return painted[3] > 100 && Math.abs(brightness(painted) - behind) > 60
  }
  const colors = [getComputedStyle(icon).color, stroke, fill, getComputedStyle(neighbor).color]
  return colors.find(color => color && color !== 'none' && isSeen(color)) ?? (behind > 128 ? '#333' : '#eee')
}

function copyLook({ host, svg }, neighbor) {
  const rect = neighbor.getBoundingClientRect()
  const { width, height } = isSquare(neighbor) ? rect : { width: 32, height: 32 }
  const icon = neighbor.querySelector('svg, mat-icon, i') ?? neighbor
  const size = icon === neighbor ? 20 : Math.min(24, Math.max(16, icon.getBoundingClientRect().width))
  Object.assign(host.style, {
    all: 'initial', display: 'inline-block', flex: 'none', verticalAlign: 'middle',
    width: `${width}px`, height: `${height}px`,
    borderRadius: isSquare(neighbor) ? getComputedStyle(neighbor).borderRadius : '8px',
    color: iconColor(icon, neighbor),
  })
  // Two hands need a little more room than most icons.
  svg.style.width = svg.style.height = `${size + 4}px`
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

const GAP_PX = 4

/** Floats over the chat box, beside its neighbor, and keeps the text clear of it. */
function float({ host }, { box, neighbors: [{ button, where }] }, input) {
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative'
  const outer = box.getBoundingClientRect()
  const beside = button.getBoundingClientRect()
  const { borderLeftWidth, borderRightWidth, borderBottomWidth } = getComputedStyle(box)
  Object.assign(host.style, {
    position: 'absolute', zIndex: '1',
    bottom: `${outer.bottom - beside.bottom - parseFloat(borderBottomWidth)}px`,
    // Measured from the button's own side, so it stays put when the box is resized.
    ...(where === 'before'
      ? { right: `${outer.right - beside.left + GAP_PX - parseFloat(borderRightWidth)}px` }
      : { left: `${beside.right - outer.left + GAP_PX - parseFloat(borderLeftWidth)}px` }),
  })
  if (host.parentElement !== box) box.append(host)
  const [ours, text] = [host, input].map(e => e.getBoundingClientRect())
  if (!overlaps(ours, text)) return
  const [side, room] = where === 'before' ? ['paddingRight', text.right - ours.left] : ['paddingLeft', ours.right - text.left]
  if (parseFloat(getComputedStyle(input)[side]) < room) input.style[side] = `${room + GAP_PX}px`
}

/** Floats above the page itself, for chat boxes that hide anything added to them. */
function floatOverPage({ host }, { neighbors: [{ button, where }] }) {
  if (host.parentElement !== document.body) document.body.append(host)
  const beside = button.getBoundingClientRect()
  const { width, height } = host.getBoundingClientRect()
  const left = { before: beside.left - width - GAP_PX, after: beside.right + GAP_PX, above: beside.right - width }[where]
  const top = where === 'above' ? beside.top - height - GAP_PX * 3 : beside.top
  Object.assign(host.style, { position: 'fixed', zIndex: '10', left: `${left}px`, top: `${top}px` })
}

const centerOf = element => {
  const { left, top, width, height } = element.getBoundingClientRect()
  return document.elementFromPoint(left + width / 2, top + height / 2)
}
const isOnTop = element => {
  const top = centerOf(element)
  return !!top && (element === top || element.contains(top))
}
/** If its neighbor is covered too, such as by a dialog, that isn't our problem. */
const canBeSeen = (host, neighbor) => isOnTop(host) || !isOnTop(neighbor)

const LAYERS = [float, floatOverPage]
let describe = () => 'not placed'
/** How and where the button was placed, for the log. Has no text from the page. */
export const describePlacement = () => describe()

/** Returns a function that takes the button away for good. */
export function keepOpenButton(onPress) {
  const made = create(onPress)
  const { host } = made
  let found = null
  let neighbor = null
  let layer = null // The function that keeps it in place, or null when in line.
  let timer = null
  let retryAt = 0
  let isStopped = false

  describe = () => {
    if (!neighbor || !host.isConnected) return 'not placed'
    const { left, top, width, height } = host.getBoundingClientRect()
    const over = isOnTop(host) ? 'visible' : `covered by ${centerOf(host)?.tagName ?? 'nothing'}`
    return `${layer?.name ?? 'inLine'} ${[left, top, width, height].map(Math.round)} ${over} color ${host.style.color} on ${backgroundOf(neighbor.parentElement).slice(0, 3)}`
  }

  const stop = () => {
    isStopped = true
    observer.disconnect()
    themeObserver.disconnect()
    clearInterval(follower)
    host.remove()
  }

  function settle(input) {
    host.remove()
    layer = null
    found = findNeighbors(input)
    const isBoxOnly = found.box === input
    neighbor = isBoxOnly ? null : place(made, found, input)
    if (neighbor && canBeSeen(host, neighbor)) return
    neighbor = found.neighbors[0].button
    for (layer of isBoxOnly ? [floatOverPage] : LAYERS) {
      host.remove()
      copyLook(made, neighbor)
      layer(made, found, input)
      if (canBeSeen(host, neighbor)) return
    }
  }

  const check = () => {
    timer = null
    if (isStopped) return
    if (!chrome.runtime?.id) return stop() // The extension was updated or removed.
    // Left by an older version of the extension, or copied by the page.
    for (const other of document.querySelectorAll(TAG)) if (other !== host) other.remove()
    const input = findInput()
    const isInPlace = input && host.isConnected && neighbor?.isConnected && neighbor.getClientRects().length
      && host.getClientRects().length && isNear(neighbor, input)
    if (isInPlace) {
      copyLook(made, neighbor) // Follows the site between light and dark.
      layer?.(made, found, input)
      if (overlaps(host.getBoundingClientRect(), neighbor.getBoundingClientRect()) || !canBeSeen(host, neighbor)) retry(input)
    } else if (input) retry(input)
    else host.remove()
    observer.takeRecords() // Our own changes don't need another check.
  }

  function retry(input) {
    if (Date.now() < retryAt) return
    settle(input)
    if (neighbor && canBeSeen(host, neighbor)) return
    retryAt = Date.now() + RETRY_MS
    setTimeout(schedule, RETRY_MS)
  }

  const schedule = () => { timer ??= setTimeout(check, CHECK_MS) }
  // Sites rebuild the chat box often, for example when a new chat opens.
  const observer = new MutationObserver(schedule)
  observer.observe(document.documentElement, { childList: true, subtree: true })
  // Separate, because a second observe() on one element replaces the first.
  const themeObserver = new MutationObserver(schedule)
  themeObserver.observe(document.documentElement, { attributes: true })
  // Above the page, it doesn't move by itself when the chat box moves.
  const follower = setInterval(() => { if (layer === floatOverPage && !document.hidden) check() }, 500)
  schedule()
  return stop
}
