# Snap Vanish

Snap your fingers on a browser call to dissolve into dust and silence your outgoing audio. Snap again to return. **Snap Vanish** adds three animated avatars, Halo, Shades and Orbit accessories, a private practice room and per-site activation.

## Install Snap Vanish in desktop Chrome

1. **[Download the repository ZIP](https://github.com/mishraak247/Snap-vanish/archive/refs/heads/main.zip)** and extract the entire archive. Keep it in a permanent location.
2. Open **`SETUP.html`** from the extracted folder in desktop Chrome. Click **Choose snap-vanish folder**, select the **inner `snap-vanish` folder** beside that page, and allow Chrome to save files there. Wait for **Ready!**
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select that same **`snap-vanish`** folder.
4. Pin Snap Vanish and open **Practice room**. Start the camera and mic, click **Capture room**, and step out of view for four seconds. Try **Snap now** or **Alt+Shift+V**. Stop the preview before joining a call.

If the folder picker is unavailable, run `node scripts/fetch-models.mjs --snap-vanish` from the repository root with Node 18+ in place of step 2. Both methods download about 21 MB once and verify each file against its pinned SHA-256 checksum. The extension runs locally after setup.

## Use it on a call

- Turn on Snap Vanish for the meeting site **before joining**, grant access, and reload the tab. Turn off the site's own background effects. Capture the empty room again in the call preview. The room image stays in memory for that camera session.
- Face your palm toward the camera, touch your middle finger to your thumb briefly, then snap audibly. The detector checks for both motion and a click. If the meeting site stops the mic, use the shortcut or popup button.
- Choose **Ember**, **Pixel** or **Nova** for an animated character. Select **You** to return to your live camera.
- The extension silences the audio it sends to the meeting. The meeting's mute icon may stay unchanged. Local sensing continues so you can snap again. Turning the extension off restores live video and audio, subject to the app's own mute.

This build targets compatible web calls. Real snap reliability and meeting-site compatibility vary. Test it before relying on it. The extension does its own processing locally, and your meeting service transmits the processed call. See the [full guide](snap-vanish/README.txt) and [dependency notices](THIRD_PARTY_NOTICES.md).

## Which folder should I load?

| Build | Folder | Setup | Shortcut |
| --- | --- | --- | --- |
| Snap Vanish | [`snap-vanish/`](snap-vanish/) | `SETUP.html` or Node with `--snap-vanish` | Alt+Shift+V |
| Original experiment | Repository root | `node scripts/fetch-models.mjs` | Ctrl+Shift+S or ⌘+Shift+S |

Enable only one build at a time. Both process camera requests. The instructions below describe the original experiment.

---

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
git clone https://github.com/mishraak247/Snap-vanish.git
cd Snap-vanish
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
