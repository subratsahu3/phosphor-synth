import { rotate4DAndProject, sampleWavetable4D } from './math3d.js';
import { generateTorusKnot, LorenzAttractor } from './generators.js';
import { applyQuantize, applyWavefold, softClip, StereoDelayLine } from './effects.js';

const TAU = Math.PI * 2;

export class SynthKernel {
  constructor(sampleRate = 48000) {
    this.sampleRate = sampleRate;
    this.mode = 'wavetable';
    this.wavetable = generateTorusKnot(3, 5, 1024);
    this.lorenz = new LorenzAttractor();
    this.delay = new StereoDelayLine(Math.max(48000, Math.floor(sampleRate * 1.5)));

    this.phase = 0;
    this.fmPhase = 0;
    this.currentFreq = 110;
    this.targetFreq = 110;
    this.gate = false;
    this.drone = true;
    this.envLevel = 0;

    this.angles = { rx: 0, ry: 0, rz: 0, xw: 0, yw: 0, zw: 0 };
    this.params = {
      spinX: 0.35,
      spinY: 0.65,
      spinZ: 0.15,
      spinW: 0.45,
      fmRatio: 2.0,
      fmDepth: 0.0,
      wavefold: 0.0,
      quantize: 0.0,
      delayMs: 140,
      delayFeedback: 0.42,
      delayMix: 0.18,
      glide: 0.08,
      gain: 0.55,
      lorenzRho: 28,
    };

    this._pt = new Float32Array(4);
  }

  setWavetable(buf) {
    if (buf && buf.length >= 4) {
      this.wavetable = buf;
    }
  }

  setParams(partial) {
    if (!partial) return;
    for (const [k, v] of Object.entries(partial)) {
      if (k in this.params && Number.isFinite(v)) {
        this.params[k] = v;
      }
    }
    this.lorenz.rho = this.params.lorenzRho;
  }

  resetAngles() {
    this.angles = { rx: 0, ry: 0, rz: 0, xw: 0, yw: 0, zw: 0 };
  }

  renderBlock(outL, outR, numSamples = outL.length) {
    const sr = this.sampleRate;
    const invSr = 1 / sr;
    const p = this.params;
    const glideCoeff = Math.exp(-invSr / Math.max(0.002, p.glide * 0.25));
    const activeTarget = this.gate || this.drone ? 1.0 : 0.0;
    const envCoeff = activeTarget > this.envLevel
      ? Math.exp(-invSr / 0.015)
      : Math.exp(-invSr / 0.12);

    const delaySamples = (p.delayMs * 0.001) * sr;

    for (let i = 0; i < numSamples; i++) {
      this.currentFreq = this.targetFreq + (this.currentFreq - this.targetFreq) * glideCoeff;
      this.envLevel = activeTarget + (this.envLevel - activeTarget) * envCoeff;

      // Advance 3D & 4D rotation angles smoothly
      this.angles.rx += p.spinX * invSr;
      this.angles.ry += p.spinY * invSr;
      this.angles.rz += p.spinZ * invSr;
      this.angles.xw += p.spinW * invSr;
      this.angles.yw += p.spinW * 0.71 * invSr;

      // Oscillator & FM phase step
      const phaseInc = this.currentFreq * invSr;
      this.phase += phaseInc;
      if (this.phase >= 1) this.phase -= Math.floor(this.phase);

      this.fmPhase += phaseInc * p.fmRatio;
      if (this.fmPhase >= 1) this.fmPhase -= Math.floor(this.fmPhase);

      let rawX, rawY, rawZ, rawW;
      if (this.mode === 'lorenz') {
        // Scale integration step by played pitch so Lorenz sings melodically
        const dt = Math.min(0.014, (this.currentFreq / 110) * 0.0028);
        const lpt = this.lorenz.step(dt);
        rawX = lpt[0];
        rawY = lpt[1];
        rawZ = lpt[2];
        rawW = lpt[3];
      } else {
        const modOffset = p.fmDepth > 0.001
          ? p.fmDepth * 0.12 * Math.sin(this.fmPhase * TAU)
          : 0;
        sampleWavetable4D(this.wavetable, this.phase + modOffset, this._pt);
        rawX = this._pt[0];
        rawY = this._pt[1];
        rawZ = this._pt[2];
        rawW = this._pt[3];
      }

      if (p.fmDepth > 0.001) {
        const radialMod = 1 + p.fmDepth * 0.28 * Math.sin(this.fmPhase * TAU);
        rawX *= radialMod;
        rawY *= radialMod;
      }

      // 4D -> 3D -> 2D projection into Stereo L/R
      let [l, r] = rotate4DAndProject(rawX, rawY, rawZ, rawW, this.angles);

      // Apply geometry-warping DSP chain
      if (p.wavefold > 0.001) {
        [l, r] = applyWavefold(l, r, p.wavefold);
      }
      if (p.quantize > 0.001) {
        [l, r] = applyQuantize(l, r, p.quantize);
      }

      l *= this.envLevel;
      r *= this.envLevel;

      [l, r] = this.delay.processSample(l, r, delaySamples, p.delayFeedback, p.delayMix);
      [l, r] = softClip(l * p.gain * 1.35, r * p.gain * 1.35);

      outL[i] = l;
      outR[i] = r;
    }
  }
}
