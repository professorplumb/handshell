import { isCameraOn } from './state.js'

// Long enough for a slow camera. Doesn't count while Chrome is asking.
const OPEN_MS = 8000

/** Sign-Speak recommends this size: much faster, with little lost accuracy. */
const VIDEO = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }

const stop = stream => stream?.getTracks().forEach(track => track.stop())

async function openCamera() {
  const opening = navigator.mediaDevices.getUserMedia({ video: VIDEO })
  const permission = await navigator.permissions?.query({ name: 'camera' }).catch(() => null)
  if (permission?.state !== 'granted') return opening
  let timer
  const tooLong = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(), { name: 'camera_timeout' })), OPEN_MS)
  })
  try {
    return await Promise.race([opening, tooLong])
  } catch (error) {
    opening.then(stop, () => {}) // In case it opens after all.
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/** Turns the camera on and off to match the app's state. */
export class Camera {
  /** Resolves to the stream, or null if the camera was refused or turned off. */
  ready = Promise.resolve(null)
  #app
  #video
  #isWanted = false
  #turn = null
  #stream = null

  constructor(app, video) {
    this.#app = app
    this.#video = video
    app.subscribe(({ state }) => {
      if (isCameraOn(state) === this.#isWanted) return
      this.#isWanted = !this.#isWanted
      if (this.#isWanted) this.ready = this.#open()
      else this.#close()
    })
  }

  async #open() {
    const turn = (this.#turn = {})
    const isCurrent = () => this.#turn === turn
    try {
      const stream = await openCamera()
      if (!isCurrent()) {
        stop(stream)
        return null
      }
      stream.getVideoTracks()[0].onended = () => {
        if (isCurrent()) this.#app.dispatch('cameraLost', { reason: 'camera_lost' })
      }
      this.#video.srcObject = this.#stream = stream
      return stream
    } catch (error) {
      if (isCurrent()) this.#app.dispatch('cameraLost', { reason: error.name })
      return null
    }
  }

  #close() {
    this.#turn = null // A camera that is still opening is stopped when it opens.
    this.#video.srcObject = null
    stop(this.#stream)
    this.#stream = null
  }
}
