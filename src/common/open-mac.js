import { HEIGHT, WIDTH, beside } from './place.js'

/**
 * Opens the page on a Mac, in a Chrome window without tabs. Runs in macOS's own
 * script runner. Reading where windows are needs no permission.
 *
 * Chrome does the opening, and if it's already running, it ignores the size and place
 * and may leave the window behind the terminal. So the page moves itself to `at`,
 * and this waits for the window and brings it to the front.
 */
const SCRIPT = `
ObjC.import('AppKit')
ObjC.import('CoreGraphics')
ObjC.bindFunction('CFMakeCollectable', ['id', ['void *']])
const beside = ${beside}
const CHROME = 'com.google.Chrome'
const frontPid = () => $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier
// Lets this script hear about changes to other apps, too.
const rest = seconds => $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(seconds))
// Front to back. Full-screen apps have a second, short window for the title bar.
const windowsOf = pids => ObjC.deepUnwrap($.CFMakeCollectable($.CGWindowListCopyWindowInfo(17, 0)))
  .filter(w => pids.includes(w.kCGWindowOwnerPID) && w.kCGWindowLayer === 0 && w.kCGWindowBounds.Height > 100)
const chromeWindows = () => windowsOf($.NSRunningApplication.runningApplicationsWithBundleIdentifier(CHROME).js.map(app => app.processIdentifier))

/** The person has just pressed Enter in the terminal, so it is the app in front. */
function findPlace() {
  const [terminal] = windowsOf([frontPid()])
  if (!terminal) return null
  const { X: x, Y: y, Width: width, Height: height } = terminal.kCGWindowBounds
  const all = $.NSScreen.screens.js
  const bottom = all[0].frame.size.height // Screens are measured from the bottom of the first one.
  const screens = all.map(({ visibleFrame: { origin, size } }) => (
    { x: origin.x, y: bottom - origin.y - size.height, width: size.width, height: size.height }))
  const overlap = s => Math.max(0, Math.min(x + width, s.x + s.width) - Math.max(x, s.x))
    * Math.max(0, Math.min(y + height, s.y + s.height) - Math.max(y, s.y))
  return beside({ x, y, width, height }, screens.sort((a, b) => overlap(b) - overlap(a))[0], ${WIDTH}, ${HEIGHT})
}

function run([url]) {
  const place = findPlace()
  const known = chromeWindows().map(w => w.kCGWindowNumber)
  const [left, top, width, height] = place || [0, 0, ${WIDTH}, ${HEIGHT}]
  const task = $.NSTask.launchedTaskWithLaunchPathArguments('/usr/bin/env', ['open', '-na', 'Google Chrome', '--args',
    '--app=' + url + (place ? '&at=' + place : ''), '--window-size=' + width + ',' + height,
    ...(place ? ['--window-position=' + left + ',' + top] : [])])
  task.waitUntilExit
  if (task.terminationStatus) throw new Error('Chrome did not open')
  let opened
  for (let i = 0; i < 60 && !opened; i++) {
    rest(0.1)
    opened = chromeWindows().find(w => !known.includes(w.kCGWindowNumber))
  }
  if (!opened) return 'not seen'
  const pid = opened.kCGWindowOwnerPID
  // Until it has stayed in front for half a second.
  for (let i = 0, steady = 0; i < 20 && steady < 5; i++) {
    if (frontPid() === pid) steady++
    else {
      steady = 0
      $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid).activateWithOptions(2)
    }
    rest(0.1)
  }
  return frontPid() === pid ? 'in front' : 'behind'
}
`
export const openOnMac = url => ['osascript', '-l', 'JavaScript', '-e', SCRIPT, url]
