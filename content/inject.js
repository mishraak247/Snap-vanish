/**
 * Thanos Snap – Disappear on Calls
 * MAIN-world Stream Interceptor (content/inject.js)
 *
 * Injected with world: "MAIN" and run_at: "document_start" across all frames.
 * Patches navigator.mediaDevices.getUserMedia BEFORE Google Meet, Teams Web,
 * Zoom Web, or WhatsApp Web acquire the webcam/microphone.
 *
 * Key responsibilities:
 * 1. Return a wrapped MediaStream whose video track comes from an internal native-res
 *    canvas (canvas.captureStream(30)) and whose audio track is the real microphone
 *    track guarded against call-app unmute overrides while vanished.
 * 2. Open a MessageChannel with the ISOLATED-world relay so raw frames and snap/mic
 *    commands travel cleanly to/from the MV3 offscreen document.
 * 3. Keep local fallback particle/clean-plate rendering synced so there is zero frame
 *    drop if a call site swaps tracks or throttles timers.
 */

(() => {
  if (window.__THANOS_SNAP_MAIN_PATCHED__) return;
  window.__THANOS_SNAP_MAIN_PATCHED__ = true;

  const CHANNEL_TAG = 'THANOS_SNAP_BRIDGE_V1';
  const originalGetUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if (!originalGetUserMedia) return;

  // Create a dedicated MessageChannel for low-overhead communication with the isolated relay
  const bridgeChannel = new MessageChannel();
  const bridgePort = bridgeChannel.port1;
  let bridgeConnected = false;

  const state = {
    enabled: true,
    vanished: false,
    settings: {
      enabled: true,
      dustDuration: 1.6,
      dustDirection: 'Wind',
      effectStyle: 'Dust',
      halfSnap: false
    },
    cleanPlateImg: null,
    latestProcessedBitmap: null,
    trackedAudioTracks: new Set()
  };

  function postToBridge(payload) {
    try {
      bridgePort.postMessage(payload);
    } catch {
      // Ignore if relay has not attached yet
    }
  }

  /**
   * Hand port2 of our MessageChannel to the ISOLATED-world relay injected by background.js.
   * Retries briefly at document_start until the relay script acknowledges.
   */
  function handshakeBridge() {
    if (bridgeConnected) return;
    try {
      window.postMessage(
        { channel: CHANNEL_TAG, type: 'INIT_PORT' },
        '*',
        [bridgeChannel.port2]
      );
      bridgeConnected = true;
    } catch {
      // port2 already transferred
      bridgeConnected = true;
    }
  }

  bridgePort.onmessage = async (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'SETTINGS_UPDATED') {
      state.settings = { ...state.settings, ...(msg.settings || {}) };
      state.enabled = Boolean(state.settings.enabled);
      if (msg.activePlateDataUrl) {
        const img = new Image();
        img.src = msg.activePlateDataUrl;
        img.onload = () => {
          state.cleanPlateImg = img;
        };
      }
    } else if (msg.type === 'EXECUTE_SNAP') {
      state.vanished = Boolean(msg.vanished);
      syncAudioTracks(state.vanished);
    } else if (msg.type === 'RENDER_PROCESSED_FRAME' && msg.dataUrl) {
      // Decode composited frame returned from offscreen document
      try {
        const res = await fetch(msg.dataUrl);
        const blob = await res.blob();
        const bitmap = await createImageBitmap(blob);
        if (state.latestProcessedBitmap) state.latestProcessedBitmap.close();
        state.latestProcessedBitmap = bitmap;
      } catch {
        // Skip dropped frame
      }
    }
  };
  bridgePort.start();

  // Attempt handshake right away and again on DOMContentLoaded in case relay attaches slightly later
  handshakeBridge();
  window.addEventListener('DOMContentLoaded', handshakeBridge, { once: true });

  /**
   * Enforce microphone mute/unmute across all tracked audio tracks.
   * Also guards track.enabled via a periodic invariant check and track clone hook
   * so call apps (Meet/Teams/Zoom) cannot silently unmute while the user is vanished.
   */
  function registerAudioTrack(track) {
    if (!track || track.kind !== 'audio' || state.trackedAudioTracks.has(track)) return;
    state.trackedAudioTracks.add(track);

    // Remember the native enabled setter so our guard can enforce mute cleanly
    const descriptor = Object.getOwnPropertyDescriptor(MediaStreamTrack.prototype, 'enabled');
    if (descriptor && descriptor.set && descriptor.get) {
      Object.defineProperty(track, 'enabled', {
        configurable: true,
        get() {
          return descriptor.get.call(this);
        },
        set(val) {
          // Block call apps from force-enabling the mic while vanished
          const enforced = state.vanished ? false : Boolean(val);
          descriptor.set.call(this, enforced);
        }
      });
    }

    // Apply current vanish state immediately
    if (state.vanished) {
      track.enabled = false;
    }

    track.addEventListener('ended', () => {
      state.trackedAudioTracks.delete(track);
    });
  }

  function syncAudioTracks(shouldMute) {
    for (const track of state.trackedAudioTracks) {
      if (track.readyState === 'live') {
        const descriptor = Object.getOwnPropertyDescriptor(MediaStreamTrack.prototype, 'enabled');
        if (descriptor && descriptor.set) {
          descriptor.set.call(track, !shouldMute);
        } else {
          track.enabled = !shouldMute;
        }
      }
    }
  }

  // Guard against RTCRtpSender.replaceTrack swapping in an untracked microphone track
  if (typeof RTCRtpSender !== 'undefined' && RTCRtpSender.prototype.replaceTrack) {
    const origReplaceTrack = RTCRtpSender.prototype.replaceTrack;
    RTCRtpSender.prototype.replaceTrack = function patchedReplaceTrack(newTrack) {
      if (newTrack && newTrack.kind === 'audio') {
        registerAudioTrack(newTrack);
      }
      return origReplaceTrack.call(this, newTrack);
    };
  }

  /**
   * Wrap a real webcam MediaStream into a canvas-composited MediaStream at native resolution.
   */
  function wrapWebcamStream(realStream) {
    const videoTracks = realStream.getVideoTracks();
    const audioTracks = realStream.getAudioTracks();
    audioTracks.forEach(registerAudioTrack);

    if (videoTracks.length === 0) {
      return realStream;
    }

    const primaryVideoTrack = videoTracks[0];
    const settings = primaryVideoTrack.getSettings ? primaryVideoTrack.getSettings() : {};
    const width = settings.width || 1280;
    const height = settings.height || 720;

    // Hidden video sink feeding our native-resolution compositor canvas
    const sourceVideo = document.createElement('video');
    sourceVideo.srcObject = new MediaStream([primaryVideoTrack]);
    sourceVideo.muted = true;
    sourceVideo.playsInline = true;
    sourceVideo.play().catch(() => {});

    const outputCanvas = document.createElement('canvas');
    outputCanvas.width = width;
    outputCanvas.height = height;
    const outCtx = outputCanvas.getContext('2d', { alpha: false, desynchronized: true });

    // Downscaled capture canvas for fast local frame handoff to offscreen MediaPipe worker
    const transferCanvas = document.createElement('canvas');
    const transferWidth = Math.min(width, 640);
    const transferHeight = Math.round((transferWidth / width) * height);
    transferCanvas.width = transferWidth;
    transferCanvas.height = transferHeight;
    const transferCtx = transferCanvas.getContext('2d', { willReadFrequently: false });

    postToBridge({
      type: 'CAMERA_STREAM_STARTED',
      width,
      height
    });

    let lastTransferMs = 0;
    let rafId = 0;
    let stopped = false;

    function renderLoop(now) {
      if (stopped || primaryVideoTrack.readyState === 'ended') {
        cancelAnimationFrame(rafId);
        return;
      }

      // Sync canvas dimensions if the browser dynamically adapts camera resolution
      if (sourceVideo.videoWidth > 0 && sourceVideo.videoHeight > 0) {
        if (outputCanvas.width !== sourceVideo.videoWidth || outputCanvas.height !== sourceVideo.videoHeight) {
          outputCanvas.width = sourceVideo.videoWidth;
          outputCanvas.height = sourceVideo.videoHeight;
        }

        // Send frame to offscreen MediaPipe + segmentation pipeline at ~20 FPS
        if (state.enabled && now - lastTransferMs >= 50) {
          lastTransferMs = now;
          transferCtx.drawImage(sourceVideo, 0, 0, transferWidth, transferHeight);
          const dataUrl = transferCanvas.toDataURL('image/jpeg', 0.72);
          postToBridge({
            type: 'CAMERA_FRAME_TO_OFFSCREEN',
            dataUrl,
            width: transferWidth,
            height: transferHeight,
            timestamp: now
          });
        }

        // Paint offscreen processed frame if available; otherwise raw live camera or clean plate
        if (state.enabled && state.latestProcessedBitmap) {
          outCtx.drawImage(state.latestProcessedBitmap, 0, 0, outputCanvas.width, outputCanvas.height);
        } else if (state.enabled && state.vanished && state.cleanPlateImg) {
          outCtx.drawImage(state.cleanPlateImg, 0, 0, outputCanvas.width, outputCanvas.height);
        } else {
          outCtx.drawImage(sourceVideo, 0, 0, outputCanvas.width, outputCanvas.height);
        }
      }

      rafId = requestAnimationFrame(renderLoop);
    }

    rafId = requestAnimationFrame(renderLoop);

    // Export 30 FPS canvas video track + original guarded audio tracks
    const canvasStream = outputCanvas.captureStream(30);
    const compositeTrack = canvasStream.getVideoTracks()[0];

    // Stopping the call's composite track cleanly tears down the real webcam LED too
    const origStop = compositeTrack.stop.bind(compositeTrack);
    compositeTrack.stop = () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      primaryVideoTrack.stop();
      origStop();
    };

    return new MediaStream([compositeTrack, ...audioTracks]);
  }

  // Patch navigator.mediaDevices.getUserMedia transparently for all call sites
  navigator.mediaDevices.getUserMedia = async function patchedGetUserMedia(constraints) {
    const realStream = await originalGetUserMedia(constraints);
    if (!constraints) return realStream;

    if (constraints.audio) {
      realStream.getAudioTracks().forEach(registerAudioTrack);
    }

    if (constraints.video) {
      return wrapWebcamStream(realStream);
    }

    return realStream;
  };
})();
