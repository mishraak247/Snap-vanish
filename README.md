# Thanos Snap – Disappear on Calls

> 🫰 **Experimental, author-tested working (13 Dec 2026).** The author tested
> the snap-to-disappear effect and confirmed it works. It is still a work in
> progress — reliability will vary with lighting, camera, and call site, so
> expect bugs. Issue reports with your setup are very welcome.

Snap your fingers on a browser video call (**Google Meet**, **Microsoft Teams web**,
**Zoom web**, **WhatsApp Web**) and dissolve into blowing dust
particles, reveal your empty room behind you, and auto-mute your mic. Snap again
to re-materialise and unmute.

**100% local:** all hand tracking, segmentation, and particle rendering run in
your browser (MediaPipe Tasks Vision WASM/WebGL in an MV3 offscreen document).
No video, audio, or clean-plate image is uploaded anywhere. The only network
requests are the one-time model download in the setup step below.

> **Trademark note:** "Thanos" is a trademark of Marvel. This is an unofficial
> fan-made experiment, not affiliated with or endorsed by Marvel or Disney.

---

## Install (Load unpacked)

The MediaPipe models + WASM runtime (~27 MB, Apache-2.0) are **not committed to
git** — fetch them once from official Google sources with checksum verification:

```bash
git clone <this-repo>
cd <this-repo>
node scripts/fetch-models.mjs   # Node 18+, downloads into libs/, verifies SHA-256
```

Then in Chrome (or Edge):

1. Open `chrome://extensions` (Edge: `edge://extensions`)
2. Enable **Developer mode**
3. Click **Load unpacked** and select this folder (the one containing `manifest.json`)
4. Open a call, step out of frame, and click **Capture clean plate** in the popup
   to save your empty room
5. Snap your fingers on camera, press **Ctrl+Shift+S** (⌘+Shift+S on Mac), or use
   the popup button

## How it works

- **`content/inject.js`** — injected at `document_start` in the MAIN world; wraps
  `navigator.mediaDevices.getUserMedia` so the call app receives a processed
  canvas stream instead of the raw webcam, while the real audio track is guarded
  so the mic stays muted while vanished. An isolated-world relay (injected by
  `background.js`) exchanges frames/commands with the extension.
- **`background.js`** — MV3 service worker; owns the offscreen document, relays
  frames between tabs and the engine, handles the keyboard shortcut and stealth mode.
- **`offscreen/offscreen.js`** — the engine:
  - MediaPipe **HandLandmarker** tracks thumb tip (landmark 4) and middle-finger
    tip (landmark 12) for a pinch-then-rebound snap gesture
  - An **AudioWorklet** transient detector listens for the snap click
  - **Fusion gate:** both gesture and click must land within 120 ms to trigger
    (prevents false triggers from typing/talking)
  - MediaPipe **Selfie Segmenter** isolates your silhouette over your saved
    clean plate; person pixels become coloured particles (Dust, Vaporise,
    Pixel-scatter, Hologram-glitch, Fade-to-black). Snapping again reverses it.
  - Snap sound is synthesized with Web Audio (no audio file bundled)
- **`popup/`** — settings UI (sensitivity, effect style, clean-plate capture, …)

## Permissions — why so broad?

| Permission | Why |
|---|---|
| `host_permissions: <all_urls>` + MAIN-world content script | The `getUserMedia` wrapper must be installed before the call page grabs the camera, on any call site. This is the invasive part — audit `content/inject.js` before trusting it. |
| `offscreen` | MV3 offscreen document hosts the MediaPipe engine |
| `scripting`, `activeTab` | Injecting the isolated-world relay into the call tab |
| `storage` | Settings + clean-plate image, stored locally only |

## Known issues / status

- **Author-tested working (13 Dec 2026)**, after an earlier build where the
  snap did not reliably trigger. Reliability still depends on lighting,
  gesture thresholds, and meeting-site differences; frame transport
  (page → service worker → offscreen as JPEG data URLs, ~20 fps at 640 px)
  is the main latency bottleneck.
- **AI inpainting mode is disabled** in this public build. The prototype loaded
  onnxruntime-web from a CDN, which MV3 forbids (remotely-hosted code) — clean-plate
  mode is the supported path.
- Clean-plate seams appear if lighting or camera angle changes after capture;
  re-capture when lighting shifts.
- Low light softens hand-landmark accuracy; front-facing light works best.
- HandLandmarker + segmenter + particles is GPU-hungry; 720p camera helps on
  older laptops.

## Development

Zero build step, plain ES modules. After `node scripts/fetch-models.mjs`,
edit and reload the extension card at `chrome://extensions`.

Syntax-check everything:

```bash
for f in background.js content/*.js offscreen/*.js popup/*.js scripts/*.mjs; do node --check "$f"; done
```

## Licence

MIT for the code in this repo — see [LICENSE](LICENSE).
MediaPipe runtime and models are Apache-2.0 (Google) and fetched, not vendored —
see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
