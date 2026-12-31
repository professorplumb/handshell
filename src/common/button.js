import { GESTURE_ICONS, HANDSHELL_ICON } from './icons.js'

const ICONS = {
  camera: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  handshell: HANDSHELL_ICON,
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
