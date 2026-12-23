/** A normal tab, because Chrome can't show the camera prompt in a side panel. */
const again = document.getElementById('again')

async function ask() {
  again.hidden = true
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    stream.getTracks().forEach(track => track.stop())
    window.close() // Back to the chat, where the panel turns the camera on.
  } catch (error) {
    document.getElementById('message').textContent = error.name === 'NotFoundError'
      ? 'No camera was found. Connect one, then ask again.'
      : 'The camera is not allowed yet. If Chrome no longer asks, click the icon at the left of the address bar to change it.'
    again.hidden = false
  }
}

again.onclick = ask
void ask()
