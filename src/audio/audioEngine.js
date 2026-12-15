import { SynthKernel } from '../dsp/synthKernel.js';
import { encodeStereoWav } from '../dsp/wavEncoder.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.workletNode = null;
    this.fallbackNode = null;
    this.fallbackKernel = null;
    this.analyserL = null;
    this.analyserR = null;
    this.masterGain = null;
    this.isRunning = false;
    this.isMuted = false;

    this.state = {
      mode: 'wavetable',
      wavetable: null,
      freq: 110,
      gate: false,
      drone: true,
      params: {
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
      },
    };

    this.bufL = new Float32Array(2048);
    this.bufR = new Float32Array(2048);
  }

  async start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.isRunning = true;
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });

    const splitter = this.ctx.createChannelSplitter(2);
    this.analyserL = this.ctx.createAnalyser();
    this.analyserR = this.ctx.createAnalyser();
    this.analyserL.fftSize = 2048;
    this.analyserR.fftSize = 2048;
    this.analyserL.smoothingTimeConstant = 0;
    this.analyserR.smoothingTimeConstant = 0;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : 0.85;

    let sourceNode = null;
    try {
      await this.ctx.audioWorklet.addModule('./src/audio/synthWorklet.js');
      this.workletNode = new AudioWorkletNode(this.ctx, 'phosphor-worklet', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      sourceNode = this.workletNode;
    } catch (err) {
      console.warn('AudioWorklet fallback active:', err);
      this.fallbackKernel = new SynthKernel(this.ctx.sampleRate);
      const proc = this.ctx.createScriptProcessor(1024, 0, 2);
      proc.onaudioprocess = (e) => {
        const l = e.outputBuffer.getChannelData(0);
        const r = e.outputBuffer.getChannelData(1);
        this.fallbackKernel.renderBlock(l, r, l.length);
      };
      this.fallbackNode = proc;
      sourceNode = proc;
    }

    sourceNode.connect(splitter);
    splitter.connect(this.analyserL, 0);
    splitter.connect(this.analyserR, 1);

    sourceNode.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.syncAllState();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.isRunning = true;
  }

  setMuted(muted) {
    this.isMuted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
  }

  _post(msg) {
    if (this.workletNode) {
      // Clone float buffers cleanly rather than transferring so state retains a copy
      this.workletNode.port.postMessage(msg);
    } else if (this.fallbackKernel) {
      const k = this.fallbackKernel;
      if (msg.type === 'wavetable') {
        k.setWavetable(msg.buffer);
        k.mode = msg.mode || 'wavetable';
      } else if (msg.type === 'mode') {
        k.mode = msg.mode;
      } else if (msg.type === 'params') {
        k.setParams(msg.params);
      } else if (msg.type === 'note') {
        if (Number.isFinite(msg.freq)) k.targetFreq = msg.freq;
        if (typeof msg.gate === 'boolean') k.gate = msg.gate;
      } else if (msg.type === 'drone') {
        k.drone = Boolean(msg.enabled);
      } else if (msg.type === 'resetAngles') {
        k.resetAngles();
      }
    }
  }

  syncAllState() {
    if (this.state.wavetable) {
      this._post({ type: 'wavetable', buffer: this.state.wavetable, mode: this.state.mode });
    } else {
      this._post({ type: 'mode', mode: this.state.mode });
    }
    this._post({ type: 'params', params: this.state.params });
    this._post({ type: 'note', freq: this.state.freq, gate: this.state.gate });
    this._post({ type: 'drone', enabled: this.state.drone });
  }

  setWavetable(buffer, mode = 'wavetable') {
    this.state.wavetable = buffer;
    this.state.mode = mode;
    this._post({ type: 'wavetable', buffer, mode });
  }

  setMode(mode) {
    this.state.mode = mode;
    this._post({ type: 'mode', mode });
  }

  setParams(partial) {
    Object.assign(this.state.params, partial);
    this._post({ type: 'params', params: partial });
  }

  setNote(freq, gate = true) {
    if (Number.isFinite(freq)) this.state.freq = freq;
    if (typeof gate === 'boolean') this.state.gate = gate;
    this._post({ type: 'note', freq: this.state.freq, gate: this.state.gate });
  }

  releaseNote() {
    this.state.gate = false;
    this._post({ type: 'note', gate: false });
  }

  setDrone(enabled) {
    this.state.drone = Boolean(enabled);
    this._post({ type: 'drone', enabled: this.state.drone });
  }

  resetAngles() {
    this._post({ type: 'resetAngles' });
  }

  /**
   * Read the true live stereo audio buffers for the CRT oscilloscope.
   */
  readStereoSamples() {
    if (this.analyserL && this.analyserR && this.isRunning) {
      this.analyserL.getFloatTimeDomainData(this.bufL);
      this.analyserR.getFloatTimeDomainData(this.bufR);
      return { left: this.bufL, right: this.bufR, live: true };
    }
    return { left: null, right: null, live: false };
  }

  /**
   * Offline render `durationSeconds` of the exact current patch to a RIFF/WAVE Uint8Array.
   */
  exportWav(durationSeconds = 4, sampleRate = 48000) {
    const totalSamples = Math.floor(durationSeconds * sampleRate);
    const kernel = new SynthKernel(sampleRate);
    if (this.state.wavetable) {
      kernel.setWavetable(this.state.wavetable);
    }
    kernel.mode = this.state.mode;
    kernel.targetFreq = this.state.freq;
    kernel.currentFreq = this.state.freq;
    kernel.drone = true;
    kernel.envLevel = 1.0;
    kernel.setParams(this.state.params);

    const outL = new Float32Array(totalSamples);
    const outR = new Float32Array(totalSamples);
    kernel.renderBlock(outL, outR, totalSamples);
    return encodeStereoWav(outL, outR, sampleRate);
  }
}
