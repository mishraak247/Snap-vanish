# Contributing

This is an experimental project that is **not verified working** — the most
valuable contribution right now is a reliable reproduction report or a fix
for the snap trigger.

## Snap Vanish builds

For the extension in `snap-vanish/`, open the extracted `SETUP.html` in
desktop Chrome or run `node scripts/fetch-models.mjs --snap-vanish`. Load
the inner folder with Developer mode enabled. Disable the original build
before testing. Run `node --test tests/gesture.test.mjs` with Node 22.7+
to check the detector against synthetic signals. Test room capture, both
transitions and outgoing audio in a call as well.

Both setup paths use `scripts/snap-vanish-assets.js`. Update the source URL
and expected digest there when changing an asset. Keep the runtime, models
and font out of Git.

## Original build setup

```bash
node scripts/fetch-models.mjs   # fetch MediaPipe runtime + models into libs/
```

Load unpacked at `chrome://extensions` (Developer mode). Zero build step.

## Before opening a PR

- Syntax-check: `for f in background.js content/*.js offscreen/*.js popup/*.js scripts/*.mjs; do node --check "$f"; done`
- Test on at least one real call site (Meet / Teams web / Zoom web / WhatsApp Web)
  and say which, with Chrome version and OS
- Keep it 100% local: no network requests, no remotely-hosted code (MV3 forbids
  it), no analytics
- Don't commit binaries (models/WASM/audio) — extend `scripts/fetch-models.mjs`
  with official URLs + SHA-256 checksums instead
- New dependencies must be free open-source with a permissive licence,
  recorded in THIRD_PARTY_NOTICES.md

## Bug reports

Include: call site, Chrome version, OS, camera/mic, what you did
(snap / button / shortcut), what happened, and any `[ThanosSnap]` console
messages from the extension's offscreen document / service worker.
