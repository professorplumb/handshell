/**
 * Runs inside a chat page. It types into the chat box and adds the button that
 * opens the panel. It never sees the camera, codes or keys.
 */
import { addIntro, addSigned, isIntroduced } from './chat-box.js'
import { keepOpenButton, placement } from './open-button.js'

const REQUESTS = {
  addSigned: ({ text, isSending }) => addSigned(text, isSending),
  addIntro: ({ isSending }) => addIntro(isSending),
  isIntroduced: async () => ({ ok: true, isIntroduced: isIntroduced(), button: placement }),
}

// Chrome can run this twice in a page that is open during an install. The newest
// copy takes over, so nothing is added twice.
globalThis.stopHandshell?.()

function answer(message, sender, reply) {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(REQUESTS, message?.type)) return
  REQUESTS[message.type](message).then(reply, () => reply({ error: 'failed' }))
  return true
}

chrome.runtime.onMessage.addListener(answer)
const removeButton = keepOpenButton(() => void chrome.runtime.sendMessage({ type: 'openPanel' }))
globalThis.stopHandshell = () => {
  chrome.runtime?.onMessage?.removeListener(answer)
  removeButton()
}
