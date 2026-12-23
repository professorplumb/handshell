// Used by the server (invite codes) and by people with their own key.
export const API = 'https://api.sign-speak.com/v1'
export const FPS = 30

/**
 * Sign-Speak's recognition models, fastest first. We rely on its sign activity
 * detection, which refuses Glimpse as the main model. Glimpse still does the
 * live text for all of them.
 */
export const MODELS = [
  { id: 'iris.5.glimpse', name: 'Glimpse', note: 'live text only', isDisabled: true },
  { id: 'iris.5.glance', name: 'Glance', note: 'default, fastest' },
  { id: 'iris.5.view', name: 'View', note: 'a little slower' },
  { id: 'iris.5.gaze', name: 'Gaze', note: 'slowest, best for long messages' },
]
export const DEFAULT_MODEL = 'iris.5.glance'
export const isUsableModel = id => MODELS.some(model => model.id === id && !model.isDisabled)

export const MINT_HEADERS = {
  'Content-Type': 'application/json',
  'Sign-Speak-Beta': 'sign-activity-detection',
}

export const mintBody = (model = DEFAULT_MODEL) => ({
  session: {
    modalities: ['slr'],
    slr: {
      model,
      fps: FPS,
      interim: { model: 'iris.5.glimpse', rate_hz: 3 },
      // We start and stop recognition ourselves, to allow for pauses.
      sign_activity_detection: { enabled: true, autotrigger: false },
    },
  },
})
