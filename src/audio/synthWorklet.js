import { SynthKernel } from '../dsp/synthKernel.js';

class PhosphorWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.kernel = new SynthKernel(sampleRate);
    this.recording = false;
    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      switch (msg.type) {
        case 'wavetable':
          this.kernel.setWavetable(msg.buffer);
          this.kernel.mode = msg.mode || 'wavetable';
          break;
        case 'mode':
          this.kernel.mode = msg.mode;
          break;
        case 'chord':
          this.kernel.setChordMode(msg.chordMode);
          break;
        case 'params':
          this.kernel.setParams(msg.params);
          break;
        case 'note':
          if (Number.isFinite(msg.freq)) this.kernel.targetFreq = msg.freq;
          if (typeof msg.gate === 'boolean') this.kernel.gate = msg.gate;
          break;
        case 'drone':
          this.kernel.drone = Boolean(msg.enabled);
          break;
        case 'resetAngles':
          this.kernel.resetAngles();
          break;
        case 'rec':
          this.recording = Boolean(msg.active);
          break;
        default:
          break;
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length < 2) return true;
    const outL = output[0];
    const outR = output[1];
    this.kernel.renderBlock(outL, outR, outL.length);

    if (this.recording) {
      this.port.postMessage({
        type: 'recChunk',
        left: new Float32Array(outL),
        right: new Float32Array(outR),
      });
    }
    return true;
  }
}

registerProcessor('phosphor-worklet', PhosphorWorkletProcessor);
