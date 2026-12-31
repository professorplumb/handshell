/** The signing window's size, and its place beside the terminal. */
export const WIDTH = 440
export const HEIGHT = 860

/**
 * On the terminal's right if there is room, or else on the side with more room.
 * If it doesn't fit there, it covers part of the terminal, but stays on the screen.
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
  ]
}

/** The four numbers, or null if that isn't what this is. */
export function parsePlace(text) {
  const numbers = (text ?? '').split(',').map(Number)
  return numbers.length === 4 && numbers.every(Number.isInteger) ? numbers : null
}
