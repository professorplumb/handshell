/** Shows what hands can do now, on top of the camera picture. */
import { icon } from './button.js'
import { isCameraOn, isSigningOn } from './state.js'

const SHAPES = [['send', '👍', 'Send'], ['cancel', '👎', 'Cancel'], ['edit', '☝️', 'Edit']]

/** Each target fills up while it is held. The buttons do the same things. */
export function showHands(app, camera) {
  const corner = document.createElement('div')
  corner.className = 'corner'
  corner.title = 'Hold a fingertip here to turn signing on or off'
  corner.innerHTML = icon('hand')
  const shapes = document.createElement('p')
  shapes.className = 'shapes'
  shapes.innerHTML = SHAPES.map(([, sign, name]) => `<span><b>${sign} ${name}</b></span>`).join('')
  camera.append(corner, shapes)

  const targets = { hand: corner }
  const labels = {}
  SHAPES.forEach(([name], i) => {
    targets[name] = shapes.children[i]
    labels[name] = shapes.children[i].textContent
  })

  let hands = { isWorking: false, commands: {} }
  function draw() {
    corner.hidden = !hands.isWorking || !isCameraOn(app.state)
    corner.dataset.on = isSigningOn(app.state)
    // In a chat box, "send" may only mean "add", as on the button.
    labels.send = shapes.children[0].firstElementChild.textContent = `👍 ${document.getElementById('send').textContent}`
    // Practice mode has nothing to send.
    shapes.hidden = !hands.isWorking || app.state !== 'reviewing' || !hands.commands.send
  }
  app.subscribe(draw)
  return {
    show(working) { hands = working; draw() },
    hold(held) {
      for (const [name, element] of Object.entries(targets)) {
        const progress = held?.target === name ? held.progress : 0
        element.style.setProperty('--hold', progress)
        // Handshapes count when they are let go.
        const text = labels[name] && (progress === 1 ? 'Lower your hand' : labels[name])
        if (text && element.textContent !== text) element.firstElementChild.textContent = text
      }
    },
  }
}
