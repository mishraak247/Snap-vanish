/**
 * Thanos Snap – Disappear on Calls
 * Offscreen Engine (offscreen/offscreen.js)
 *
 * Everything runs 100% locally in the browser — zero network upload of video/audio:
 * 1. Hand Tracking (MediaPipe Tasks Vision HandLandmarker, 2 hands):
 *    Detects fast thumb-tip (4) to middle-finger-tip (12) pinch-then-rebound gesture.
 * 2. Audio Onset (AudioWorklet spectral-flux transient detector):
 *    Confirms the finger snap click within a strict 120 ms fusion window.
 * 3. Background Separation (MediaPipe ImageSegmenter - selfie_segmenter.tflite):
 *    Produces a per-pixel person mask for Clean Plate or local ONNX LaMa AI Inpainting.
 * 4. Canvas Disintegration Engine (5 styles: Dust, Vaporise, Pixel-scatter,
 *    Hologram-glitch, Fade-to-black + Half-snap + Reverse reappear + Dramatic return).
 * 5. Local Thanos Snap Sound playback (Web Audio synthesized snap).
 *
 * BUILD NOTE (vs. reference): MediaPipe JS + WASM are vendored locally in libs/
 * (vision_bundle.mjs + vision_wasm_*.js/.wasm sit flat in libs/), so the
 * FilesetResolver WASM root points at chrome.runtime.getURL('libs') and no
 * remote code is ever loaded — MV3 forbids remotely-hosted code anyway.
 */

const FUSION_WINDOW_MS = 120;
const SNAP_COOLDOWN_MS = 650;
const DOUBLE_SNAP_WINDOW_MS = 350;

const workCanvas = document.getElementById('work-canvas');
const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
const maskCanvas = document.getElementById('mask-canvas');
const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });

const engine = {
  settings: {
    enabled: true,
    sensitivity: 0.6,
    dustDuration: 1.6,
    dustDirection: 'Wind',
    effectStyle: 'Dust',
    halfSnap: false,
    aiInpainting: false,
    silenceAutoSnap: false,
    silenceMinutes: 3,
    multiHandSnap: true
  },

  // Model instances (all local WASM/WebGL)
  handLandmarker: null,
  imageSegmenter: null,
  inpaintSession: null,
  ortModule: null,
  modelsReady: false,

  // Audio pipeline
  audioCtx: null,
  workletNode: null,
  micStream: null,
  lastAudioTransientMs: 0,
  lastSpeechTimestampMs: performance.now(),

  // Dual-hand snap gesture tracker (landmark 4 <-> landmark 12 pinch-release)
  hands: [
    { pinched: false, pinchTimeMs: 0, minDist: 1, lastReboundMs: 0 },
    { pinched: false, pinchTimeMs: 0, minDist: 1, lastReboundMs: 0 }
  ],
  lastSnapFiredMs: 0,
  lastSingleHandSnapMs: 0,

  // Visual state & clean plate
  phase: 'live', // 'live' | 'vanishing' | 'vanished' | 'reappearing'
  phaseStartMs: 0,
  shakeUntilMs: 0,
  doubleEffectActive: false,
  cleanPlateImg: null,
  latestRawFrameCanvas: document.createElement('canvas'),
  latestMaskData: null,
  inpaintedRoomCanvas: document.createElement('canvas'),
  hasInpaintedRoom: false,

  // Particle buffers
  particles: [],
  burstParticles: [],
  frozenPersonCanvas: document.createElement('canvas')
};

// ---------------------------------------------------------------------------
// 1. Initialize local MediaPipe models + optional ONNX LaMa inpainting model
// ---------------------------------------------------------------------------

async function initModels() {
  if (engine.modelsReady) return;
  try {
    // Vendored locally in libs/vision_bundle.mjs (no remote code in MV3).
    const visionMod = await import(chrome.runtime.getURL('libs/vision_bundle.mjs'));

    const { FilesetResolver, HandLandmarker, ImageSegmenter } = visionMod;
    // WASM binaries sit flat in libs/ alongside the bundle.
    const wasmRoot = chrome.runtime.getURL('libs');
    const vision = await FilesetResolver.forVisionTasks(wasmRoot);

    engine.handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: chrome.runtime.getURL('libs/hand_landmarker.task'),
        delegate: 'GPU'
      },
      runningMode: 'IMAGE',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55
    });

    engine.imageSegmenter = await ImageSegmenter.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: chrome.runtime.getURL('libs/selfie_segmenter.tflite'),
        delegate: 'GPU'
      },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true
    });

    engine.modelsReady = true;
  } catch (err) {
    console.warn('[ThanosSnap] MediaPipe init warning (check libs/ models):', err);
  }
}

async function ensureOnnxInpainter() {
  // Public build: optional ONNX LaMa inpainting is DISABLED. The original
  // prototype loaded onnxruntime-web from a CDN, which MV3 forbids
  // (remotely-hosted code) and which broke the 100%-local promise.
  // Clean-plate mode is the supported path; see README "Known issues".
  return null;
}

// ---------------------------------------------------------------------------
// 2. Initialize local Microphone AudioWorklet for snap transient + silence timer
// ---------------------------------------------------------------------------

async function initAudioWorklet() {
  if (engine.audioCtx) return;
  try {
    engine.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      },
      video: false
    });

    engine.audioCtx = new AudioContext();
    await engine.audioCtx.audioWorklet.addModule(
      chrome.runtime.getURL('offscreen/audio-worklet.js')
    );

    const source = engine.audioCtx.createMediaStreamSource(engine.micStream);
    engine.workletNode = new AudioWorkletNode(engine.audioCtx, 'snap-onset-processor');
    engine.workletNode.port.postMessage({
      type: 'SET_SENSITIVITY',
      sensitivity: engine.settings.sensitivity
    });

    engine.workletNode.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'SNAP_TRANSIENT') {
        engine.lastAudioTransientMs = performance.now();
        evaluateDualFactorSnap();
      } else if (msg.type === 'AUDIO_ACTIVITY') {
        if (msg.isSpeaking) {
          engine.lastSpeechTimestampMs = performance.now();
        }
        checkSilenceAutoSnap();
      }
    };

    // Connect mic -> worklet (do NOT connect to destination so user never hears mic echo)
    source.connect(engine.workletNode);
  } catch (err) {
    console.warn('[ThanosSnap] Offscreen mic worklet unavailable:', err);
  }
}

/**
 * Scheduled / Silence Auto-Snap:
 * If enabled and no speech is detected for `silenceMinutes`, auto-trigger vanish.
 * Speaking again NEVER auto-returns — user must snap or press shortcut to return.
 */
function checkSilenceAutoSnap() {
  if (!engine.settings.enabled || !engine.settings.silenceAutoSnap) return;
  if (engine.phase !== 'live') return;

  const limitMs = Math.max(0.25, Number(engine.settings.silenceMinutes) || 3) * 60 * 1000;
  if (performance.now() - engine.lastSpeechTimestampMs >= limitMs) {
    engine.lastSpeechTimestampMs = performance.now();
    chrome.runtime.sendMessage({
      target: 'background',
      type: 'OFFSCREEN_SNAP_DETECTED',
      source: 'silence',
      doubleEffect: false
    }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// 3. Dual-Factor Snap Detection (HandLandmarker Pinch-Rebound + Audio Transient)
// ---------------------------------------------------------------------------

/**
 * Analyze up to 2 detected hands for a fast thumb-tip (4) to middle-finger-tip (12)
 * pinch-and-rebound motion. Rejects slow pinches, static closed fingers, and typing.
 */
function analyzeHandLandmarks(landmarksList, nowMs) {
  if (!landmarksList || landmarksList.length === 0) return;

  // Sensitivity scales distance threshold: 0.032 (strict) -> 0.072 (sensitive), default ~0.05
  const s = Math.max(0.1, Math.min(1.0, Number(engine.settings.sensitivity) || 0.6));
  const pinchThreshold = 0.028 + s * 0.042;
  const reboundThreshold = pinchThreshold * 1.8;
  const maxHandsToCheck = engine.settings.multiHandSnap ? Math.min(2, landmarksList.length) : 1;

  for (let i = 0; i < maxHandsToCheck; i++) {
    const lm = landmarksList[i];
    const thumbTip = lm[4];
    const middleTip = lm[12];
    const wrist = lm[0];
    const middleMcp = lm[9];
    if (!thumbTip || !middleTip || !wrist || !middleMcp) continue;

    // Normalize tip distance by hand scale (wrist -> middle MCP) for camera-distance invariance
    const handScale = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y) || 0.18;
    const rawDist = Math.hypot(thumbTip.x - middleTip.x, thumbTip.y - middleTip.y);
    const normDist = (rawDist / handScale) * 0.18;

    const tracker = engine.hands[i];

    if (normDist < pinchThreshold) {
      if (!tracker.pinched) {
        tracker.pinched = true;
        tracker.pinchTimeMs = nowMs;
        tracker.minDist = normDist;
      } else {
        tracker.minDist = Math.min(tracker.minDist, normDist);
        // Reject static/held pinches longer than 450 ms (e.g. holding a pen or resting fingers)
        if (nowMs - tracker.pinchTimeMs > 450) {
          tracker.pinched = false;
        }
      }
    } else if (tracker.pinched) {
      const elapsed = nowMs - tracker.pinchTimeMs;
      // Fast release: distance rebounds above 1.8x pinchThreshold within 180 ms
      if (normDist >= reboundThreshold && elapsed <= 180) {
        tracker.pinched = false;
        tracker.lastReboundMs = nowMs;
        evaluateDualFactorSnap();
      } else if (elapsed > 220) {
        // Slow release — reject typing/casual hand opening
        tracker.pinched = false;
      }
    }
  }
}

/**
 * Fusion Gate: A snap fires ONLY when BOTH a fast finger pinch-rebound AND an
 * AudioWorklet impulsive click occur within FUSION_WINDOW_MS (120 ms).
 */
function evaluateDualFactorSnap() {
  if (!engine.settings.enabled) return;
  const nowMs = performance.now();
  if (nowMs - engine.lastSnapFiredMs < SNAP_COOLDOWN_MS) return;

  const recentRebounds = engine.hands.filter(
    (h) => h.lastReboundMs > 0 && Math.abs(h.lastReboundMs - engine.lastAudioTransientMs) <= FUSION_WINDOW_MS
      && nowMs - h.lastReboundMs <= FUSION_WINDOW_MS + 40
  );

  if (recentRebounds.length === 0) return;

  // Check for double-hand simultaneous snap for double-effect
  const bothHandsSnapped =
    engine.settings.multiHandSnap &&
    engine.hands[0].lastReboundMs > 0 &&
    engine.hands[1].lastReboundMs > 0 &&
    Math.abs(engine.hands[0].lastReboundMs - engine.hands[1].lastReboundMs) <= DOUBLE_SNAP_WINDOW_MS;

  engine.lastSnapFiredMs = nowMs;
  engine.hands[0].lastReboundMs = 0;
  engine.hands[1].lastReboundMs = 0;
  engine.lastAudioTransientMs = 0;

  chrome.runtime.sendMessage({
    target: 'background',
    type: 'OFFSCREEN_SNAP_DETECTED',
    source: bothHandsSnapped ? 'multi-hand-snap' : 'gesture+audio',
    doubleEffect: bothHandsSnapped
  }).catch(() => {});
}

// ---------------------------------------------------------------------------
// 4. Local snap sound (Web Audio synthesized)
// ---------------------------------------------------------------------------

function playLocalSnapSound(isReappear) {
  // Public build: synthesized Web Audio snap only. The prototype's bundled
  // snap.mp3 had unknown provenance/licence, so it is not redistributed.
  synthesizeFallbackSnapSound(isReappear);
}

function synthesizeFallbackSnapSound(isReappear) {
  try {
    const ctx = engine.audioCtx || new AudioContext();
    const now = ctx.currentTime;

    // Crisp finger-snap noise burst bandpass-filtered around 2.6 kHz
    const bufferSize = Math.floor(ctx.sampleRate * 0.06);
    const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      out[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.008));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isReappear ? 3100 : 2500;
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.85, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Subtle cinematic sub-bass thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isReappear ? 90 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(isReappear ? 150 : 38, now + 0.18);
    oscGain.gain.setValueAtTime(0.28, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    // Audio playback blocked before user gesture
  }
}

// ---------------------------------------------------------------------------
// 5. Local AI Inpainting (ONNX LaMa tiny) with Clean Plate Fallback
// ---------------------------------------------------------------------------

async function runLocalInpainting(frameCanvas, maskFloatArray, width, height) {
  const session = await ensureOnnxInpainter();
  if (!session || !engine.ortModule) {
    engine.hasInpaintedRoom = false;
    return false;
  }

  try {
    // Resize frame + binary person mask to 512x512 NCHW tensors for LaMa tiny ONNX
    const SIZE = 512;
    const tmp = document.createElement('canvas');
    tmp.width = SIZE;
    tmp.height = SIZE;
    const tCtx = tmp.getContext('2d');
    tCtx.drawImage(frameCanvas, 0, 0, SIZE, SIZE);
    const imgData = tCtx.getImageData(0, 0, SIZE, SIZE).data;

    const imageTensorData = new Float32Array(3 * SIZE * SIZE);
    const maskTensorData = new Float32Array(1 * SIZE * SIZE);

    for (let y = 0; y < SIZE; y++) {
      const sy = Math.floor((y / SIZE) * height);
      for (let x = 0; x < SIZE; x++) {
        const sx = Math.floor((x / SIZE) * width);
        const idx = y * SIZE + x;
        const pIdx = idx * 4;
        const mVal = maskFloatArray[sy * width + sx] > 0.45 ? 1.0 : 0.0;

        imageTensorData[idx] = imgData[pIdx] / 255.0;
        imageTensorData[SIZE * SIZE + idx] = imgData[pIdx + 1] / 255.0;
        imageTensorData[2 * SIZE * SIZE + idx] = imgData[pIdx + 2] / 255.0;
        maskTensorData[idx] = mVal;
      }
    }

    const ort = engine.ortModule;
    const feeds = {
      image: new ort.Tensor('float32', imageTensorData, [1, 3, SIZE, SIZE]),
      mask: new ort.Tensor('float32', maskTensorData, [1, 1, SIZE, SIZE])
    };

    const outputMap = await session.run(feeds);
    const firstKey = Object.keys(outputMap)[0];
    const outData = outputMap[firstKey].data;

    const outImg = tCtx.createImageData(SIZE, SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) {
      outImg.data[i * 4] = Math.max(0, Math.min(255, Math.round(outData[i] * 255)));
      outImg.data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(outData[SIZE * SIZE + i] * 255)));
      outImg.data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(outData[2 * SIZE * SIZE + i] * 255)));
      outImg.data[i * 4 + 3] = 255;
    }
    tCtx.putImageData(outImg, 0, 0);

    engine.inpaintedRoomCanvas.width = width;
    engine.inpaintedRoomCanvas.height = height;
    const inCtx = engine.inpaintedRoomCanvas.getContext('2d');
    inCtx.drawImage(tmp, 0, 0, width, height);
    engine.hasInpaintedRoom = true;
    return true;
  } catch (err) {
    console.warn('[ThanosSnap] ONNX inpainting inference failed; using clean plate fallback:', err);
    engine.hasInpaintedRoom = false;
    return false;
  }
}

// ---------------------------------------------------------------------------
// 6. Thanos Dust Particle Builder & 5 Canvas Disappear Styles
// ---------------------------------------------------------------------------

/**
 * Sample person pixels (stride = 4px) from the frozen frame using the segmentation mask
 * and create particles preserving their original RGB colors.
 */
function buildParticlesFromFrozenFrame(width, height) {
  const rawCtx = engine.latestRawFrameCanvas.getContext('2d', { willReadFrequently: true });
  const img = rawCtx.getImageData(0, 0, width, height);
  const data = img.data;
  const mask = engine.latestMaskData;

  const stride = engine.settings.effectStyle === 'Pixel-scatter' ? 6 : 4;
  const maxY = engine.settings.halfSnap ? Math.floor(height * 0.58) : height;
  const dir = engine.settings.dustDirection || 'Wind';
  const boost = engine.doubleEffectActive ? 1.55 : 1.0;

  const particles = [];

  for (let y = 0; y < maxY; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const mIndex = y * width + x;
      const confidence = mask ? mask[mIndex] : estimateFallbackPersonMask(x, y, width, height);
      if (confidence < 0.45) continue;

      const pIdx = mIndex * 4;
      const r = data[pIdx];
      const g = data[pIdx + 1];
      const b = data[pIdx + 2];

      // Compute directional velocity vector per configured Dust Direction
      let vx = 0;
      let vy = 0;
      const rand1 = Math.random();
      const rand2 = Math.random();

      if (dir === 'Up') {
        vx = (rand1 - 0.5) * 90;
        vy = -(130 + rand2 * 180);
      } else if (dir === 'Left') {
        vx = -(150 + rand1 * 210);
        vy = (rand2 - 0.55) * 110;
      } else if (dir === 'Right') {
        vx = 150 + rand1 * 210;
        vy = (rand2 - 0.55) * 110;
      } else if (dir === 'Scatter') {
        const angle = Math.atan2(y - height * 0.5, x - width * 0.5) + (rand1 - 0.5) * 1.1;
        const speed = 130 + rand2 * 220;
        vx = Math.cos(angle) * speed;
        vy = Math.sin(angle) * speed;
      } else {
        // Default "Wind" — classic Avengers Endgame upper-right curling drift
        vx = 140 + rand1 * 230;
        vy = -(45 + rand2 * 135);
      }

      // Stagger release wave diagonally from right/top edge so person erodes organically
      const waveCoord =
        dir === 'Left'
          ? x / width
          : dir === 'Up'
            ? 1 - y / Math.max(1, maxY)
            : (1 - x / width) * 0.65 + (y / Math.max(1, maxY)) * 0.35;
      const delay = Math.max(0, Math.min(0.45, waveCoord * 0.38 + Math.random() * 0.1));

      particles.push({
        ox: x,
        oy: y,
        r,
        g,
        b,
        vx: vx * boost,
        vy: vy * boost,
        delay,
        size: stride * (0.75 + Math.random() * 0.65),
        spin: (Math.random() - 0.5) * 8,
        curlPhase: Math.random() * Math.PI * 2
      });
    }
  }

  engine.particles = particles;

  // Snapshot the frozen person layer for Vaporise / Hologram-glitch / Fade-to-black styles
  engine.frozenPersonCanvas.width = width;
  engine.frozenPersonCanvas.height = height;
  const fCtx = engine.frozenPersonCanvas.getContext('2d');
  fCtx.clearRect(0, 0, width, height);
  const personImg = fCtx.createImageData(width, height);
  for (let y = 0; y < maxY; y++) {
    for (let x = 0; x < width; x++) {
      const mIndex = y * width + x;
      const conf = mask ? mask[mIndex] : estimateFallbackPersonMask(x, y, width, height);
      if (conf >= 0.45) {
        const p = mIndex * 4;
        personImg.data[p] = data[p];
        personImg.data[p + 1] = data[p + 1];
        personImg.data[p + 2] = data[p + 2];
        personImg.data[p + 3] = Math.min(255, Math.round(conf * 255));
      }
    }
  }
  fCtx.putImageData(personImg, 0, 0);
}

/**
 * Fallback oval-torso mask used only if selfie_segmenter.tflite has not been placed yet.
 */
function estimateFallbackPersonMask(x, y, width, height) {
  const nx = (x - width * 0.5) / (width * 0.24);
  const headY = (y - height * 0.36) / (height * 0.22);
  const torsoY = (y - height * 0.85) / (height * 0.45);
  const inHead = nx * nx + headY * headY <= 1.0;
  const inTorso = (nx * 0.65) * (nx * 0.65) + torsoY * torsoY <= 1.0;
  return inHead || inTorso ? 0.95 : 0.0;
}

/**
 * Spawn Dramatic Return particle burst around center when user finishes reassembling.
 */
function spawnDramaticReturnBurst(width, height) {
  engine.burstParticles = [];
  const count = engine.doubleEffectActive ? 90 : 52;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const speed = 90 + Math.random() * 210;
    engine.burstParticles.push({
      x: width * 0.5 + (Math.random() - 0.5) * width * 0.22,
      y: height * 0.48 + (Math.random() - 0.5) * height * 0.28,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      size: 2 + Math.random() * 3.5,
      life: 1.0,
      color: Math.random() > 0.45 ? '#F59E0B' : '#E2E8F0'
    });
  }
  engine.shakeUntilMs = performance.now() + 200; // Subtle 200 ms dramatic return canvas shake
}

/**
 * Draw the empty room background (AI Inpainted canvas if available, else Clean Plate).
 */
function drawEmptyRoomBackground(ctx, width, height) {
  if (engine.settings.aiInpainting && engine.hasInpaintedRoom) {
    ctx.drawImage(engine.inpaintedRoomCanvas, 0, 0, width, height);
    return;
  }
  if (engine.cleanPlateImg) {
    ctx.drawImage(engine.cleanPlateImg, 0, 0, width, height);
    return;
  }
  // Soft room gradient fallback before user captures a clean plate
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#1E2430');
  grad.addColorStop(1, '#11151D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Draw lower torso below chest line when Half-Snap Mode is active.
 */
function drawHalfSnapLowerBody(ctx, width, height) {
  if (!engine.settings.halfSnap) return;
  const splitY = Math.floor(height * 0.58);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, splitY, width, height - splitY);
  ctx.clip();
  ctx.drawImage(engine.latestRawFrameCanvas, 0, 0, width, height);
  ctx.restore();
}

/**
 * Render active animation progress t in [0, 1] (0 = fully visible, 1 = fully vanished)
 * for any of the 5 canvas disappear styles.
 */
function renderDisappearEffect(ctx, width, height, progress) {
  const style = engine.settings.effectStyle || 'Dust';
  drawEmptyRoomBackground(ctx, width, height);
  drawHalfSnapLowerBody(ctx, width, height);

  if (style === 'Dust' || style === 'Pixel-scatter') {
    const isPixel = style === 'Pixel-scatter';
    for (let i = 0; i < engine.particles.length; i++) {
      const p = engine.particles[i];
      const localT = Math.max(0, Math.min(1, (progress - p.delay) / Math.max(0.15, 1 - p.delay)));
      if (localT >= 1) continue;

      const eased = localT * localT;
      const curlX = isPixel ? 0 : Math.sin(localT * 6 + p.curlPhase) * 14 * localT;
      const curlY = isPixel ? localT * localT * 95 : Math.cos(localT * 5 + p.curlPhase) * 10 * localT;

      const px = p.ox + p.vx * eased + curlX;
      const py = p.oy + p.vy * eased + curlY;
      const alpha = Math.max(0, 1 - localT * 1.15);

      // Gently desaturate dust into warm grey-ash as particles drift away
      const ashMix = isPixel ? 0 : localT * 0.55;
      const gray = p.r * 0.3 + p.g * 0.59 + p.b * 0.11;
      const rr = Math.round(p.r * (1 - ashMix) + (gray + 18) * ashMix);
      const gg = Math.round(p.g * (1 - ashMix) + (gray + 10) * ashMix);
      const bb = Math.round(p.b * (1 - ashMix) + gray * ashMix);

      ctx.fillStyle = `rgba(${rr},${gg},${bb},${alpha.toFixed(3)})`;
      if (isPixel) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.spin * localT);
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      } else {
        const s = Math.max(1.2, p.size * (1 - localT * 0.45));
        ctx.fillRect(px, py, s, s);
      }
    }
    return;
  }

  if (style === 'Vaporise') {
    const sweepY = Math.floor(height * (1 - progress));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, height - sweepY, width, sweepY);
    ctx.clip();
    ctx.globalAlpha = Math.max(0, 1 - progress * 0.65);
    ctx.drawImage(engine.frozenPersonCanvas, 0, 0, width, height);
    ctx.restore();

    // Glowing thermal vapor edge + rising embers
    const burnY = height - sweepY;
    const glow = ctx.createLinearGradient(0, burnY - 22, 0, burnY + 14);
    glow.addColorStop(0, 'rgba(245,158,11,0)');
    glow.addColorStop(0.5, `rgba(251,146,60,${(1 - progress) * 0.85})`);
    glow.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, burnY - 22, width, 36);

    for (let i = 0; i < engine.particles.length; i += 3) {
      const p = engine.particles[i];
      if (p.oy < burnY) {
        const age = Math.min(1, (burnY - p.oy) / (height * 0.4));
        ctx.fillStyle = `rgba(251,191,36,${Math.max(0, 1 - age).toFixed(2)})`;
        ctx.fillRect(p.ox + Math.sin(age * 9 + p.curlPhase) * 18, p.oy - age * 85, 2.5, 2.5);
      }
    }
    return;
  }

  if (style === 'Hologram-glitch') {
    const slices = 18;
    const sliceH = Math.ceil(height / slices);
    ctx.save();
    for (let s = 0; s < slices; s++) {
      if (Math.random() < progress * 0.85) continue;
      const sy = s * sliceH;
      const jitterX = (Math.random() - 0.5) * 58 * progress;
      ctx.globalAlpha = Math.max(0.08, 1 - progress);
      ctx.drawImage(
        engine.frozenPersonCanvas,
        0, sy, width, sliceH,
        jitterX, sy, width, sliceH
      );
      // Cyan/amber scanline accent
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.22 * (1 - progress)).toFixed(2)})`;
      ctx.fillRect(0, sy, width, 2);
    }
    ctx.restore();
    return;
  }

  // Style 5: Fade-to-black silhouette dissolve
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - progress);
  ctx.filter = `brightness(${Math.max(0.15, 1 - progress * 0.9)})`;
  ctx.drawImage(engine.frozenPersonCanvas, 0, 0, width, height);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 7. Frame Processing Pipeline (runs on each incoming camera frame)
// ---------------------------------------------------------------------------

async function processIncomingFrame(dataUrl, width, height, nowMs) {
  const img = await loadImage(dataUrl);
  if (workCanvas.width !== width || workCanvas.height !== height) {
    workCanvas.width = width;
    workCanvas.height = height;
    maskCanvas.width = width;
    maskCanvas.height = height;
    engine.latestRawFrameCanvas.width = width;
    engine.latestRawFrameCanvas.height = height;
  }

  const rawCtx = engine.latestRawFrameCanvas.getContext('2d', { willReadFrequently: true });
  rawCtx.drawImage(img, 0, 0, width, height);

  // Always run local HandLandmarker so the user can snap to disappear OR reappear
  if (engine.handLandmarker && engine.settings.enabled) {
    const handResult = engine.handLandmarker.detect(engine.latestRawFrameCanvas);
    analyzeHandLandmarks(handResult.landmarks, performance.now());
  }

  // Run Selfie Segmenter while live (or when Half-Snap needs lower torso segmentation)
  if (engine.imageSegmenter && engine.settings.enabled && (engine.phase === 'live' || engine.settings.halfSnap)) {
    const segResult = engine.imageSegmenter.segment(engine.latestRawFrameCanvas);
    if (segResult.confidenceMasks && segResult.confidenceMasks[0]) {
      engine.latestMaskData = segResult.confidenceMasks[0].getAsFloat32Array().slice();
      segResult.confidenceMasks[0].close();
    }
  }

  // Composite output frame according to current animation phase
  workCtx.save();

  // Apply subtle 200 ms Dramatic Return canvas shake
  const now = performance.now();
  if (now < engine.shakeUntilMs) {
    const remain = (engine.shakeUntilMs - now) / 200;
    const dx = (Math.random() - 0.5) * 10 * remain;
    const dy = (Math.random() - 0.5) * 10 * remain;
    workCtx.translate(dx, dy);
  }

  const durationMs = Math.max(500, Math.min(3000, (Number(engine.settings.dustDuration) || 1.6) * 1000));

  if (engine.phase === 'vanishing') {
    const t = Math.min(1, (now - engine.phaseStartMs) / durationMs);
    renderDisappearEffect(workCtx, width, height, t);
    if (t >= 1) {
      engine.phase = 'vanished';
    }
  } else if (engine.phase === 'vanished') {
    drawEmptyRoomBackground(workCtx, width, height);
    drawHalfSnapLowerBody(workCtx, width, height);
  } else if (engine.phase === 'reappearing') {
    // Reverse playback: t runs 1 -> 0 so dust flies back into place
    const elapsedT = Math.min(1, (now - engine.phaseStartMs) / durationMs);
    renderDisappearEffect(workCtx, width, height, 1 - elapsedT);
    if (elapsedT >= 1) {
      engine.phase = 'live';
      spawnDramaticReturnBurst(width, height);
    }
  } else {
    // Live mode: composite segmented person cleanly over clean plate (or raw camera)
    if (engine.cleanPlateImg && engine.latestMaskData) {
      drawEmptyRoomBackground(workCtx, width, height);
      const rawData = rawCtx.getImageData(0, 0, width, height);
      const comp = workCtx.getImageData(0, 0, width, height);
      const m = engine.latestMaskData;
      for (let i = 0; i < width * height; i++) {
        const a = Math.max(0, Math.min(1, m[i]));
        const p = i * 4;
        comp.data[p] = Math.round(rawData.data[p] * a + comp.data[p] * (1 - a));
        comp.data[p + 1] = Math.round(rawData.data[p + 1] * a + comp.data[p + 1] * (1 - a));
        comp.data[p + 2] = Math.round(rawData.data[p + 2] * a + comp.data[p + 2] * (1 - a));
        comp.data[p + 3] = 255;
      }
      workCtx.putImageData(comp, 0, 0);
    } else {
      workCtx.drawImage(engine.latestRawFrameCanvas, 0, 0, width, height);
    }
  }

  // Render Dramatic Return burst particles on top of resumed live video
  if (engine.burstParticles.length > 0) {
    for (let i = engine.burstParticles.length - 1; i >= 0; i--) {
      const bp = engine.burstParticles[i];
      bp.x += bp.vx * 0.04;
      bp.y += bp.vy * 0.04;
      bp.life -= 0.07;
      if (bp.life <= 0) {
        engine.burstParticles.splice(i, 1);
        continue;
      }
      workCtx.globalAlpha = bp.life;
      workCtx.fillStyle = bp.color;
      workCtx.fillRect(bp.x, bp.y, bp.size, bp.size);
    }
    workCtx.globalAlpha = 1;
  }

  workCtx.restore();

  // Send composited output back to the MAIN-world call canvas
  const outUrl = workCanvas.toDataURL('image/jpeg', 0.82);
  chrome.runtime.sendMessage({
    target: 'background',
    type: 'PROCESSED_FRAME_FROM_OFFSCREEN',
    dataUrl: outUrl,
    vanished: engine.phase === 'vanished' || engine.phase === 'vanishing',
    timestamp: nowMs
  }).catch(() => {});
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------------------------------------------------------------------------
// 8. Runtime Message Handlers from background.js
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== 'offscreen') return false;

  (async () => {
    switch (message.type) {
      case 'START_PIPELINE': {
        await initModels();
        await initAudioWorklet();
        sendResponse({ ok: true });
        break;
      }

      case 'SETTINGS_UPDATED': {
        engine.settings = { ...engine.settings, ...(message.settings || {}) };
        if (engine.workletNode) {
          engine.workletNode.port.postMessage({
            type: 'SET_SENSITIVITY',
            sensitivity: engine.settings.sensitivity
          });
        }
        if (message.activePlateDataUrl) {
          try {
            engine.cleanPlateImg = await loadImage(message.activePlateDataUrl);
          } catch {
            engine.cleanPlateImg = null;
          }
        }
        sendResponse({ ok: true });
        break;
      }

      case 'EXECUTE_SNAP': {
        engine.doubleEffectActive = Boolean(message.doubleEffect);
        const w = engine.latestRawFrameCanvas.width || 640;
        const h = engine.latestRawFrameCanvas.height || 360;

        if (message.vanished) {
          // Optional AI Inpainting pass before dissolving
          if (engine.settings.aiInpainting && engine.latestMaskData) {
            await runLocalInpainting(engine.latestRawFrameCanvas, engine.latestMaskData, w, h);
          }
          buildParticlesFromFrozenFrame(w, h);
          engine.phase = 'vanishing';
          engine.phaseStartMs = performance.now();
          playLocalSnapSound(false);
        } else {
          if (engine.particles.length === 0) {
            buildParticlesFromFrozenFrame(w, h);
          }
          engine.phase = 'reappearing';
          engine.phaseStartMs = performance.now();
          playLocalSnapSound(true);
        }
        sendResponse({ ok: true });
        break;
      }

      case 'PROCESS_FRAME': {
        await processIncomingFrame(
          message.dataUrl,
          message.width || 640,
          message.height || 360,
          message.timestamp || performance.now()
        );
        sendResponse({ ok: true });
        break;
      }

      case 'CAPTURE_CLEAN_PLATE_FRAME': {
        if (engine.latestRawFrameCanvas.width > 0) {
          const dataUrl = engine.latestRawFrameCanvas.toDataURL('image/jpeg', 0.88);
          engine.cleanPlateImg = await loadImage(dataUrl);
          sendResponse({ ok: true, dataUrl });
        } else {
          sendResponse({ ok: false });
        }
        break;
      }

      default:
        sendResponse({ ok: false });
    }
  })();

  return true;
});
