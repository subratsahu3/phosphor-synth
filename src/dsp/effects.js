/**
 * Real-time Stereo Geometry-Warping DSP Effects
 * Every effect transforms (L, R) audio samples identically for sound & CRT display.
 */

export class StereoDelayLine {
  constructor(maxSamples = 48000) {
    this.maxSamples = maxSamples;
    this.bufL = new Float32Array(maxSamples);
    this.bufR = new Float32Array(maxSamples);
    this.writeIdx = 0;
  }

  processSample(inL, inR, delaySamples, feedback, mix) {
    if (mix <= 0.001 || delaySamples < 1) {
      return [inL, inR];
    }
    const d = Math.min(this.maxSamples - 1, Math.max(1, Math.floor(delaySamples)));
    let readIdx = this.writeIdx - d;
    if (readIdx < 0) readIdx += this.maxSamples;

    const delL = this.bufL[readIdx];
    const delR = this.bufR[readIdx];

    // Ping-pong cross-feedback subtly rotates echoes in XY plane
    const fb = Math.min(0.88, Math.max(0, feedback));
    this.bufL[this.writeIdx] = Math.tanh(inL + delR * fb);
    this.bufR[this.writeIdx] = Math.tanh(inR + delL * fb);

    this.writeIdx++;
    if (this.writeIdx >= this.maxSamples) this.writeIdx = 0;

    return [
      inL * (1 - mix * 0.4) + delL * mix,
      inR * (1 - mix * 0.4) + delR * mix,
    ];
  }

  clear() {
    this.bufL.fill(0);
    this.bufR.fill(0);
  }
}

/**
 * Smooth trigonometric wavefolder: folds geometry inward when drive > 1.
 */
export function applyWavefold(x, y, foldAmount) {
  if (foldAmount <= 0.001) return [x, y];
  const drive = 1 + foldAmount * 4.2;
  const fx = Math.sin(x * drive) / Math.sin(Math.min(1.5, drive * 0.65));
  const fy = Math.sin(y * drive) / Math.sin(Math.min(1.5, drive * 0.65));
  const blend = Math.min(1, foldAmount);
  return [
    x * (1 - blend) + fx * blend,
    y * (1 - blend) + fy * blend,
  ];
}

/**
 * Bitcrusher / Spatial Quantizer: stair-steps waveform & turns curves into grids.
 */
export function applyQuantize(x, y, quantizeAmount) {
  if (quantizeAmount <= 0.001) return [x, y];
  // Map 0..1 -> 64 levels down to 3 levels
  const levels = Math.max(3, Math.round(64 * Math.pow(1 - quantizeAmount * 0.92, 2.2)));
  const qx = Math.round(x * levels) / levels;
  const qy = Math.round(y * levels) / levels;
  return [qx, qy];
}

/**
 * Soft safety limiter keeping speakers & CRT inside [-0.98, 0.98].
 */
export function softClip(x, y) {
  return [
    Math.tanh(x * 0.95),
    Math.tanh(y * 0.95),
  ];
}
