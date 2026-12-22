import { isCameraOn } from './state.js'

/** Turns the camera on and off to match the app's state. */
export class Camera {
  /** Resolves to the stream, or null if the camera was refused or turned off. */
  ready = Promise.resolve(null)
  #app
  #video
  #isWanted = false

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
    try {
      // Sign-Speak recommends this size: much faster, with little lost accuracy.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      })
      if (!this.#isWanted) {
        stream.getTracks().forEach(track => track.stop())
        return null
      }
      stream.getVideoTracks()[0].onended = () => this.#app.dispatch('cameraLost', { reason: 'camera_lost' })
      this.#video.srcObject = stream
      return stream
    } catch (error) {
      this.#app.dispatch('cameraLost', { reason: error.name })
      return null
    }
  }

  #close() {
    this.#video.srcObject = null
    void this.ready.then(stream => stream?.getTracks().forEach(track => track.stop()))
  }
}
