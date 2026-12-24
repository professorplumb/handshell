/**
 * Event timings for troubleshooting. Kept in memory until the window or panel
 * closes, however often signing or the camera is turned off and on. When full
 * (about 2 MB, many hours of use), the oldest entries go first.
 */
const MAX_ENTRIES = 20_000
const entries = []

export function record(source, detail) {
  entries.push({ ms: Math.round(performance.now()), source, ...detail })
  if (entries.length > MAX_ENTRIES) entries.shift()
}

export function recordSignSpeak({ type, item_id, text, state, reason, queue_position, confidence, usage, error, preroll_frames, status, frames, attempt }, source = 'sign-speak') {
  record(source, {
    type, item_id, text, state, reason, queue_position, confidence, usage, preroll_frames, status, frames, attempt,
    error: error && { code: error.code, message: error.message },
  })
}

export function save(name, text) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export const saveLog = () =>
  save('handshell-log.txt', entries.map(entry => JSON.stringify(entry)).join('\n') + '\n')
