/** Shows what hands can do now, on top of the camera picture. */
import { isCameraOn, isSigningOn } from './state.js'

const SHAPES = [['send', '👍', 'Send'], ['cancel', '👎', 'Cancel'], ['edit', '☝️', 'Edit'], ['add', '✋', 'Add more']]
// Half a target, hanging from the top edge.
const TARGET = '<svg viewBox="0 0 48 24" aria-hidden="true"><circle cx="24" r="15"/><circle cx="24" r="6"/></svg>'

/** Each target fills up while it is held. The buttons do the same things. */
export function showHands(app, camera) {
  const corners = ['left', 'right'].map(side => {
    const corner = document.createElement('div')
    corner.className = `corner ${side}`
    corner.title = 'Hold a fingertip here to turn signing on or off'
    corner.innerHTML = TARGET
    return corner
  })
  const shapes = document.createElement('p')
  shapes.className = 'shapes'
  shapes.innerHTML = SHAPES.map(([, sign, name]) => `<span><b>${sign} ${name}</b></span>`).join('')
  camera.append(...corners, shapes)

  const targets = {}
  const labels = {}
  SHAPES.forEach(([name], i) => {
    targets[name] = shapes.children[i]
    labels[name] = shapes.children[i].textContent
  })

  let hands = { isWorking: false, commands: {} }
  function draw() {
    for (const corner of corners) {
      corner.hidden = !hands.isWorking || !isCameraOn(app.state)
      corner.dataset.on = isSigningOn(app.state)
    }
    // In a chat box, "send" may only mean "add", as on the button.
    labels.send = shapes.children[0].firstElementChild.textContent = `👍 ${document.getElementById('send').textContent}`
    // Practice mode has nothing to send.
    shapes.hidden = !hands.isWorking || app.state !== 'reviewing' || !hands.commands.send
  }
  app.subscribe(draw)
  return {
    show(working) { hands = working; draw() },
    hold(held) {
      for (const corner of corners) {
        corner.style.setProperty('--hold', corner.classList.contains(held?.side) ? held.progress : 0)
      }
      for (const [name, element] of Object.entries(targets)) {
        const progress = held?.target === name ? held.progress : 0
        element.style.setProperty('--hold', progress)
        // Gestures count when they are let go.
        const text = progress === 1 ? 'Lower your hand' : labels[name]
        if (element.textContent !== text) element.firstElementChild.textContent = text
      }
    },
  }
}
