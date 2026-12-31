/** Where the signing window goes: beside the terminal, tall and narrow. */
export const WIDTH = 440
export const HEIGHT = 860

/**
 * On the terminal's right if there is room, or else on the side with more room.
 * If it doesn't fit there, it covers part of the terminal, but stays on the screen.
 * Plain code, because macOS's own script runner uses it too.
 * @param terminal and screen { x, y, width, height }, from the top left
 */
export function beside(terminal, screen, width, height) {
  const right = screen.x + screen.width - (terminal.x + terminal.width)
  const left = terminal.x - screen.x
  const isRight = right >= width || right >= left
  const clamp = (value, low, high) => Math.round(Math.max(low, Math.min(value, high)))
  const tall = Math.min(Math.max(height, terminal.height), screen.height)
  return [
    clamp(isRight ? terminal.x + terminal.width : terminal.x - width, screen.x, screen.x + screen.width - width),
    clamp(terminal.y, screen.y, screen.y + screen.height - tall),
    width,
    Math.round(tall),
  ].join(',')
}

// The person has just pressed Enter there, so the terminal is the app in front.
// Reading where windows are needs no permission. Their contents would.
const SCRIPT = `
ObjC.import('AppKit')
ObjC.import('CoreGraphics')
ObjC.bindFunction('CFMakeCollectable', ['id', ['void *']])
${beside}
const app = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier
const windows = ObjC.deepUnwrap($.CFMakeCollectable($.CGWindowListCopyWindowInfo(17, 0)))
// Full-screen terminals have a second, short window for the title bar.
const { X: x, Y: y, Width: width, Height: height } = windows
  .find(w => w.kCGWindowOwnerPID === app && w.kCGWindowLayer === 0 && w.kCGWindowBounds.Height > 100).kCGWindowBounds
const all = $.NSScreen.screens.js
// Screens are measured from the bottom of the first one.
const bottom = all[0].frame.size.height
const screens = all.map(({ visibleFrame: { origin, size } }) => (
  { x: origin.x, y: bottom - origin.y - size.height, width: size.width, height: size.height }))
const overlap = s => Math.max(0, Math.min(x + width, s.x + s.width) - Math.max(x, s.x))
  * Math.max(0, Math.min(y + height, s.y + s.height) - Math.max(y, s.y))
const screen = screens.sort((a, b) => overlap(b) - overlap(a))[0]
beside({ x, y, width, height }, screen, ${WIDTH}, ${HEIGHT})
`

/** Prints "left,top,width,height" on a Mac. Fails anywhere else. */
export const placeCommand = ['osascript', '-l', 'JavaScript', '-e', SCRIPT]

/** The four numbers, or null if that isn't what this is. */
export function parsePlace(text) {
  const numbers = (text ?? '').trim().split(',').map(Number)
  return numbers.length === 4 && numbers.every(Number.isInteger) ? numbers : null
}
