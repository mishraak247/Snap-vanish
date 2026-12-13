/**
 * Thanos Snap – Disappear on Calls
 * AudioWorkletProcessor: High-Frequency Transient (Finger Snap) & Silence Detector
 *
 * Runs on the dedicated Web Audio rendering thread for sub-5ms latency.
 *
 * Detection method:
 * 1. Two-stage first-order high-pass filter (~1.8 kHz) isolates the sharp percussive
 *    click of a real finger snap while rejecting speech fundamentals and desk thuds.
 * 2. Fast vs. slow envelope follower + positive spectral-flux proxy (frame-to-frame
 *    high-frequency energy jump & crest ratio) detects impulsive snap clicks.
 * 3. Simultaneously measures broadband RMS speech energy to drive the optional
 *    "Silence auto-snap" timer.
 */

class SnapOnsetProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    // Filter state (cascaded 1st-order high-pass filters)
    this.hp1PrevIn = 0;
    this.hp1PrevOut = 0;
    this.hp2PrevIn = 0;
    this.hp2PrevOut = 0;

    // Envelope & spectral-flux trackers
    this.prevBlockEnergy = 0;
    this.slowEnvelope = 0.002;
    this.lastTransientTime = 0;

    // Tunable parameters updated from offscreen.js based on Sensitivity slider
    this.energyThreshold = 0.035;
    this.fluxMultiplier = 4.2;
    this.speechRmsThreshold = 0.014;
    this.lastSpeechReportMs = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (msg && msg.type === 'SET_SENSITIVITY') {
        // Sensitivity in [0.1, 1.0]: higher sensitivity lowers required snap energy & ratio
        const s = Math.max(0.1, Math.min(1.0, Number(msg.sensitivity) || 0.6));
        this.energyThreshold = 0.065 - s * 0.045; // 0.060 (strict) -> 0.020 (sensitive)
        this.fluxMultiplier = 5.8 - s * 2.6;      // 5.5x -> 3.2x above ambient floor
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const samples = input[0];
    const n = samples.length;
    const alpha = 0.78; // High-pass coefficient (~1.8 kHz corner at 48 kHz sample rate)

    let hpEnergySum = 0;
    let hpPeak = 0;
    let broadbandSum = 0;

    for (let i = 0; i < n; i++) {
      const x = samples[i];
      broadbandSum += x * x;

      // Stage 1 high-pass
      const y1 = alpha * (this.hp1PrevOut + x - this.hp1PrevIn);
      this.hp1PrevIn = x;
      this.hp1PrevOut = y1;

      // Stage 2 high-pass (sharper rejection of voice & keyboard rumble)
      const y2 = alpha * (this.hp2PrevOut + y1 - this.hp2PrevIn);
      this.hp2PrevIn = y1;
      this.hp2PrevOut = y2;

      const absY = Math.abs(y2);
      if (absY > hpPeak) hpPeak = absY;
      hpEnergySum += y2 * y2;
    }

    const hpRms = Math.sqrt(hpEnergySum / n);
    const broadbandRms = Math.sqrt(broadbandSum / n);

    // Positive high-frequency flux (sharp upward onset only)
    const positiveFlux = Math.max(0, hpRms - this.prevBlockEnergy);
    this.prevBlockEnergy = hpRms;

    // Crest factor: real finger snaps are intensely impulsive (high peak-to-RMS ratio)
    const crestFactor = hpRms > 1e-5 ? hpPeak / hpRms : 0;

    // Update slow ambient noise floor
    this.slowEnvelope = this.slowEnvelope * 0.96 + hpRms * 0.04;
    const nowMs = currentTime * 1000;

    // Fire transient event only on sharp high-frequency impulses with strong crest ratio
    const isSharpTransient =
      hpRms > this.energyThreshold &&
      positiveFlux > this.energyThreshold * 0.55 &&
      hpRms > Math.max(0.004, this.slowEnvelope) * this.fluxMultiplier &&
      crestFactor >= 2.2;

    if (isSharpTransient && nowMs - this.lastTransientTime > 160) {
      this.lastTransientTime = nowMs;
      this.port.postMessage({
        type: 'SNAP_TRANSIENT',
        energy: hpRms,
        flux: positiveFlux,
        crestFactor,
        timestamp: nowMs
      });
    }

    // Report speech activity roughly every 500 ms for the Silence Auto-Snap timer
    if (nowMs - this.lastSpeechReportMs >= 500) {
      this.lastSpeechReportMs = nowMs;
      this.port.postMessage({
        type: 'AUDIO_ACTIVITY',
        rms: broadbandRms,
        isSpeaking: broadbandRms > this.speechRmsThreshold,
        timestamp: nowMs
      });
    }

    return true;
  }
}

registerProcessor('snap-onset-processor', SnapOnsetProcessor);
