# libs/ — fetched, not committed

This folder holds the MediaPipe Tasks Vision runtime and models
(~27 MB of Apache-2.0 binaries from Google). They are intentionally
**not committed to git**.

After cloning, run:

```bash
node scripts/fetch-models.mjs
```

That downloads, with SHA-256 verification:

- `vision_bundle.mjs`, `vision_wasm_internal.js/.wasm`,
  `vision_wasm_nosimd_internal.js/.wasm`
  — from npm `@mediapipe/tasks-vision@0.10.14` (official Google package)
- `hand_landmarker.task`, `selfie_segmenter.tflite`
  — from official Google MediaPipe model storage

See ../THIRD_PARTY_NOTICES.md for licences and exact URLs.
