/** Reads hands from the camera on this computer. Nothing here leaves it. */
import { HandReader, isPointing } from './hand-reader.js'
import { isCameraOn } from './state.js'

// Beside the page, on the website and in the extension.
const FILES = 'vendor/'
// One look takes 40 to 70 ms on the processor of the Mac we tested. Using the graphics card
// is faster, but its first use can freeze the page for seconds.
const REST_MS = 50
// Lower than the usual 0.5, to notice hands sooner near the edge of the picture.
const MIN_HAND = 0.3
const INDEX_TIP = 8
const PALM = 9

async function loadDetector() {
  const { GestureRecognizer } = await import('../vendor/vision_bundle.mjs')
  return GestureRecognizer.createFromOptions(
    { wasmLoaderPath: `${FILES}vision_wasm_internal.js`, wasmBinaryPath: `${FILES}vision_wasm_internal.wasm` },
    { baseOptions: { modelAssetPath: `${FILES}gesture_recognizer.task` }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: MIN_HAND },
  )
}

/** The detector sees the camera's picture, but the person sees it mirrored. */
const mirror = ({ x, y }) => ({ x: 1 - x, y })
const describe = ({ landmarks, gestures }, aspect) => landmarks.map((points, i) => ({
  isPointing: isPointing(points, aspect),
  shape: gestures[i]?.[0]?.categoryName,
  score: gestures[i]?.[0]?.score ?? 0,
  tip: mirror(points[INDEX_TIP]),
  palm: mirror(points[PALM]),
}))

export class Hands {
  /** False until the detector has loaded, and for good if it can't. */
  isWorking = false
  /** The gesture being held: { target, side, progress }. */
  held = null
  /** What to do for 'send' and 'cancel'. Whoever shows the message sets this. */
  commands = {}
  /** Called whenever `held` may have changed. */
  onHeld = () => {}
  #app
  #video
  #log
  #load
  #reader
  #loading = null
  #timer = null

  constructor(app, video, { log, onHold, onWorking, onCommand = () => {}, load = loadDetector }) {
    this.#app = app
    this.#video = video
    this.#log = log
    this.#load = load
    this.onWorking = onWorking
    this.#reader = new HandReader({
      onHold: (hold, near) => {
        // For the log: when a slow gesture was first seen, and whether it was lost.
        if (hold?.target !== this.held?.target) log({ type: 'holding', state: hold?.target ?? 'nothing' })
        this.held = hold
        onHold(hold, near)
        this.onHeld()
      },
      onRaised: isRaised => app.dispatch(isRaised ? 'raised' : 'lowered'),
      onCommand: command => {
        log({ type: 'gesture', state: command })
        onCommand(command)
        if (this.commands[command]) this.commands[command]()
        else app.dispatch(command)
      },
    })
    app.subscribe(({ state }) => {
      if (isCameraOn(state) === !!this.#timer) return
      if (isCameraOn(state)) return this.#schedule(0)
      clearTimeout(this.#timer)
      this.#timer = null
      this.#reader.reset()
    })
  }

  /** See HandReader. */
  get gestureSeen() {
    return this.#reader.gestureSeen
  }

  #schedule(ms) {
    const timer = (this.#timer = setTimeout(async () => {
      try {
        const detector = await (this.#loading ??= this.#load())
        if (!this.isWorking) {
          this.isWorking = true
          this.#log({ type: 'gestures_ready' })
          this.onWorking()
        }
        if (this.#timer !== timer) return
        const started = performance.now()
        if (this.#video.readyState >= 2 && this.#video.videoWidth) {
          const { videoWidth, videoHeight } = this.#video
          const seen = describe(detector.recognizeForVideo(this.#video, started), videoWidth / videoHeight)
          this.#reader.see(started, seen, this.#app.state === 'reviewing')
        }
        // A slow computer gets at least as much rest as work.
        if (this.#timer === timer) this.#schedule(Math.max(REST_MS, performance.now() - started))
      } catch (error) {
        // Everything else still works, with the buttons.
        this.isWorking = false
        this.#log({ type: 'gestures_failed', reason: String(error?.message ?? error).slice(0, 200) })
        this.#reader.reset()
        this.onWorking()
      }
    }, ms))
  }
}
