// Used by the server (invite codes) and by the page (people with their own key).
export const API = 'https://api.sign-speak.com/v1'

export const MINT_HEADERS = {
  'Content-Type': 'application/json',
  'Sign-Speak-Beta': 'sign-activity-detection',
}

export const MINT_BODY = {
  session: {
    modalities: ['slr'],
    slr: {
      model: 'iris.5.glance',
      fps: 30,
      interim: { model: 'iris.5.glimpse', rate_hz: 3 },
      // We start and stop recognition ourselves, to allow for pauses.
      sign_activity_detection: { enabled: true, autotrigger: false },
    },
  },
}
