/** Shows what hands can do now: corner targets on the camera picture, and gestures on the buttons. */
import { isCameraOn, isConnected } from './state.js'

const $ = id => document.getElementById(id)
const GESTURES = ['cancel', 'edit', 'add', 'send'] // Also the ids of the buttons that do the same.
// Half a target, hanging from the top edge.
const TARGET = '<svg viewBox="0 0 48 24" aria-hidden="true"><circle cx="24" r="15"/><circle cx="24" r="6"/></svg>'

/** Each target and button fills up while its gesture is held. */
export function showHands(app) {
  const corners = ['left', 'right'].map(side => {
    const corner = document.createElement('div')
    corner.className = `corner ${side}`
    corner.innerHTML = TARGET
    return corner
  })
  $('picture').append(...corners)

  let isWorking = false
  /** How to turn signing on by hand, until the person has done it. */
  function tip() {
    if (app.state === 'off') return 'The spacebar turns signing on, too.'
    if (!isWorking || localStorage.getItem('corner-used')) return ''
    return `Point at a top corner to turn signing ${isConnected(app.state) ? 'off' : 'on'}.`
  }

  function draw() {
    for (const corner of corners) {
      corner.hidden = !isWorking || !isCameraOn(app.state)
      // Faint while signing, when they're only in the way.
      corner.classList.toggle('faint', isConnected(app.state))
    }
    $('review').classList.toggle('no-gestures', !isWorking)
    $('tip').textContent = tip()
  }
  app.subscribe(({ state, previous }) => { if (state !== previous || state === 'off') draw() })
  return {
    used(command) {
      if (command === 'hand') localStorage.setItem('corner-used', 'yes')
    },
    show(working) { isWorking = working; draw() },
    hold(held, near) {
      for (const corner of corners) {
        const isHere = name => corner.classList.contains(name)
        corner.style.setProperty('--hold', isHere(held?.side) ? held.progress : 0)
        corner.classList.toggle('near', isHere(near))
      }
      for (const id of GESTURES) {
        const progress = held?.target === id ? held.progress : 0
        $(id).style.setProperty('--hold', progress)
      }
    },
  }
}
