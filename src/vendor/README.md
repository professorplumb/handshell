Google's MediaPipe hand detector, used to read gestures on the person's own computer.

- `vision_bundle.mjs`, `vision_wasm_internal.js` and `vision_wasm_internal.wasm`: `@mediapipe/tasks-vision` 0.10.21 from npm, with only the source map line removed.
- `gesture_recognizer.task`: Google's ready-made model (float16, version 1).
- License: Apache 2.0, in `LICENSE`.

**Don't update without checking.** Version 1.5.0 sends usage data to Google every minute. 0.10.21 contains no web addresses. Search any new version for them first.

`atkinson.woff2` is the font: Atkinson Hyperlegible Next, Latin letters only, from `@fontsource-variable/atkinson-hyperlegible-next` on npm. Its license is the SIL Open Font License, in `atkinson-LICENSE.txt`.
