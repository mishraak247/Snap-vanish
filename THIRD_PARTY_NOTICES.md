# Third-Party Notices

The code in this repository is MIT-licensed (see LICENSE). The following
third-party components are **not committed to this repo**; they are downloaded
at setup time by `scripts/fetch-models.mjs` from official sources and remain
under their own licences.

## MediaPipe Tasks Vision (JS + WASM runtime)

- Files: `libs/vision_bundle.mjs`, `libs/vision_wasm_internal.js/.wasm`,
  `libs/vision_wasm_nosimd_internal.js/.wasm`
- Source: npm package `@mediapipe/tasks-vision@0.10.14` (Google),
  served via jsDelivr: https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/
- Licence: Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0

## MediaPipe models

- `libs/hand_landmarker.task` — HandLandmarker model
  Source: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task
- `libs/selfie_segmenter.tflite` — Selfie Segmenter model
  Source: https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite
- Licence: Apache License 2.0 (Google MediaPipe model licence)

SHA-256 checksums for every fetched file are pinned in
`scripts/fetch-models.mjs` and verified on download.

## Removed from the original prototype

- `assets/snap.mp3` — a bundled snap sound of unknown provenance/licence.
  **Not redistributed.** The public build synthesizes the snap with Web Audio.
- onnxruntime-web (CDN) + optional LaMa ONNX inpainting — removed/disabled:
  MV3 forbids remotely-hosted code, and the model licence/provenance was
  not established. Clean-plate mode replaces it.

## Trademark

"Thanos" is a trademark of Marvel. This project is an unofficial fan-made
experiment, not affiliated with or endorsed by Marvel or Disney. Google Meet,
Microsoft Teams, Zoom, and WhatsApp are trademarks of their respective owners;
this project is not affiliated with them.
