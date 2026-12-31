import { GESTURE_ICONS } from './icons.js'

const ICONS = {
  camera: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
}

export const icon = (name, icons = ICONS) => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`

/** Draws the gestures wherever the page names one. */
export function drawGestures() {
  for (const place of document.querySelectorAll('[data-gesture]')) place.innerHTML = icon(place.dataset.gesture, GESTURE_ICONS)
}

/** An on/off button. It follows the app's state through `isOn`. */
export function toggleButton(app, { id, icon: picture, name, press, isOn }) {
  const button = document.createElement('button')
  button.id = id
  button.className = 'toggle'
  button.innerHTML = `${icon(picture)}<span></span>`
  button.onclick = () => app.dispatch(press)
  app.subscribe(({ state }) => {
    button.setAttribute('aria-pressed', isOn(state))
    button.querySelector('span').textContent = `${name} ${isOn(state) ? 'on' : 'off'}`
  })
  return button
}
