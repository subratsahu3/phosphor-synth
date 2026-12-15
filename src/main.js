import {
  generateDnaHelix,
  generateDrawnPath,
  generateRoseStar,
  generateSpirograph,
  generateTesseract4D,
  generateTextVector,
  generateTorusKnot,
} from './dsp/generators.js';
import { SynthKernel } from './dsp/synthKernel.js';
import { AudioEngine } from './audio/audioEngine.js';
import { PhosphorCrtRenderer } from './render/crtRenderer.js';
import { DrawPad } from './ui/drawPad.js';
import { PRESETS } from './ui/presets.js';

const GEN_CONFIGS = {
  tesseract: { label: '4D TESSERACT', params: [] },
  torus: {
    label: 'TORUS KNOT',
    params: [
      { key: 'p', label: 'P Lobes', min: 1, max: 9, step: 1, val: 3 },
      { key: 'q', label: 'Q Twists', min: 2, max: 13, step: 1, val: 7 },
    ],
  },
  lorenz: {
    label: 'LORENZ CHAOS',
    params: [
      { key: 'lorenzRho', label: 'Chaos Rho', min: 14, max: 42, step: 0.2, val: 28 },
    ],
  },
  spiro: {
    label: 'SPIROGRAPH',
    params: [
      { key: 'R', label: 'Outer R', min: 3, max: 11, step: 1, val: 7 },
      { key: 'r', label: 'Inner r', min: 1, max: 9, step: 1, val: 4 },
      { key: 'd', label: 'Pen Offset', min: 1, max: 8, step: 0.2, val: 5 },
    ],
  },
  rose: {
    label: 'HARMONIC ROSE',
    params: [
      { key: 'petals', label: 'Petals', min: 2, max: 12, step: 1, val: 6 },
      { key: 'harmonic', label: 'Harmonic', min: 0, max: 8, step: 1, val: 3 },
    ],
  },
  dna: {
    label: 'DNA HELIX',
    params: [
      { key: 'twists', label: 'Twists', min: 1, max: 5, step: 0.5, val: 2 },
      { key: 'rungs', label: 'Base Rungs', min: 4, max: 16, step: 1, val: 9 },
    ],
  },
  text: { label: 'VECTOR TEXT', params: [] },
  draw: { label: 'FREEHAND PATH', params: [] },
};

const KEYBOARD_MAP = [
  { key: 'a', note: 'C', semi: 0, sharp: false },
  { key: 'w', note: 'C#', semi: 1, sharp: true },
  { key: 's', note: 'D', semi: 2, sharp: false },
  { key: 'e', note: 'D#', semi: 3, sharp: true },
  { key: 'd', note: 'E', semi: 4, sharp: false },
  { key: 'f', note: 'F', semi: 5, sharp: false },
  { key: 't', note: 'F#', semi: 6, sharp: true },
  { key: 'g', note: 'G', semi: 7, sharp: false },
  { key: 'y', note: 'G#', semi: 8, sharp: true },
  { key: 'h', note: 'A', semi: 9, sharp: false },
  { key: 'u', note: 'A#', semi: 10, sharp: true },
  { key: 'j', note: 'B', semi: 11, sharp: false },
  { key: 'k', note: 'C+', semi: 12, sharp: false },
];

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function freqToNoteLabel(freq) {
  const midi = Math.round(69 + 12 * Math.log2(freq / 440));
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const oct = Math.floor(midi / 12) - 1;
  return `${names[((midi % 12) + 12) % 12]}${oct}`;
}

class PhosphorApp {
  constructor() {
    this.audio = new AudioEngine();
    this.previewKernel = new SynthKernel(48000);
    this.previewL = new Float32Array(2048);
    this.previewR = new Float32Array(2048);
    this.crt = new PhosphorCrtRenderer(document.getElementById('crt-canvas'));

    this.currentGen = 'tesseract';
    this.genState = {
      p: 3, q: 7,
      R: 7, r: 4, d: 5,
      petals: 6, harmonic: 3,
      twists: 2, rungs: 9,
      lorenzRho: 28,
      text: 'PHOSPHOR',
      drawnPoints: null,
    };
    this.octave = 2;
    this.activeKeys = new Set();

    this.drawPad = new DrawPad(document.getElementById('draw-canvas'), (pts, closed) => {
      this.genState.drawnPoints = pts;
      if (this.currentGen === 'draw') {
        const buf = generateDrawnPath(pts, 1024, closed);
        this.pushWavetable(buf, 'wavetable');
      }
    });

    this.initUI();
    this.applyPreset(PRESETS[0]);
    this.startRenderLoop();
  }

  pushWavetable(buf, mode = 'wavetable') {
    this.audio.setWavetable(buf, mode);
    this.previewKernel.setWavetable(buf);
    this.previewKernel.mode = mode;
  }

  rebuildGenerator() {
    const g = this.currentGen;
    const s = this.genState;
    document.getElementById('hud-mode').textContent = `SRC: ${GEN_CONFIGS[g].label}`;
    document.getElementById('text-panel').classList.toggle('hidden', g !== 'text');
    document.getElementById('draw-panel').classList.toggle('hidden', g !== 'draw');

    if (g === 'lorenz') {
      this.audio.setMode('lorenz');
      this.previewKernel.mode = 'lorenz';
      return;
    }

    let buf;
    switch (g) {
      case 'tesseract':
        buf = generateTesseract4D(2048);
        break;
      case 'torus':
        buf = generateTorusKnot(s.p, s.q, 1024);
        break;
      case 'spiro':
        buf = generateSpirograph(s.R, s.r, s.d, 1536);
        break;
      case 'rose':
        buf = generateRoseStar(s.petals, s.harmonic, 1024);
        break;
      case 'dna':
        buf = generateDnaHelix(s.twists, s.rungs, 1536);
        break;
      case 'text':
        buf = generateTextVector(s.text, 2048);
        break;
      case 'draw':
        buf = generateDrawnPath(s.drawnPoints, 1024, true);
        break;
      default:
        buf = generateTesseract4D(2048);
    }
    this.pushWavetable(buf, 'wavetable');
  }

  renderGenParams() {
    const container = document.getElementById('gen-params');
    container.innerHTML = '';
    const cfg = GEN_CONFIGS[this.currentGen];
    for (const p of cfg.params) {
      const val = this.genState[p.key] ?? p.val;
      const row = document.createElement('div');
      row.className = 'slider-row';
      const valSpan = document.createElement('span');
      valSpan.textContent = String(val);

      const label = document.createElement('label');
      label.textContent = p.label + ' ';
      label.appendChild(valSpan);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(p.min);
      input.max = String(p.max);
      input.step = String(p.step);
      input.value = String(val);
      input.addEventListener('input', () => {
        const num = Number(input.value);
        this.genState[p.key] = num;
        valSpan.textContent = String(num);
        if (p.key === 'lorenzRho') {
          this.setDspParams({ lorenzRho: num });
        } else {
          this.rebuildGenerator();
        }
      });

      row.appendChild(label);
      row.appendChild(input);
      container.appendChild(row);
    }
  }

  setDspParams(partial) {
    this.audio.setParams(partial);
    this.previewKernel.setParams(partial);
  }

  setPitch(freq, gate = true) {
    this.audio.setNote(freq, gate);
    this.previewKernel.targetFreq = freq;
    this.previewKernel.gate = gate;
    document.getElementById('hud-pitch').textContent = `${freq.toFixed(1)} Hz (${freqToNoteLabel(freq)})`;
  }

  applyPreset(preset) {
    document.querySelectorAll('.preset-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === preset.id);
    });

    this.currentGen = preset.generator;
    Object.assign(this.genState, preset.genParams);
    document.querySelectorAll('.gen-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.gen === preset.generator);
    });

    this.renderGenParams();
    this.rebuildGenerator();
    this.setDspParams(preset.dsp);
    this.setPitch(preset.freq, false);

    // Sync DSP sliders
    for (const [key, val] of Object.entries(preset.dsp)) {
      const el = document.getElementById(`ctrl-${key}`);
      const valEl = document.getElementById(`val-${key}`);
      if (el) el.value = String(val);
      if (valEl) valEl.textContent = Number(val).toFixed(key === 'delayMs' ? 0 : 2);
    }

    // Sync CRT settings
    if (preset.theme) {
      this.crt.theme = preset.theme;
      document.querySelectorAll('.theme-pill').forEach((p) => {
        p.classList.toggle('active', p.dataset.theme === preset.theme);
      });
    }
    if (preset.crt) {
      Object.assign(this.crt, preset.crt);
      for (const [k, v] of Object.entries(preset.crt)) {
        const el = document.getElementById(`crt-${k}`);
        const valEl = document.getElementById(`val-${k}`);
        if (el) el.value = String(v);
        if (valEl) valEl.textContent = Number(v).toFixed(k === 'thickness' ? 3 : 2);
      }
    }
  }

  initUI() {
    // Presets
    const presetStrip = document.getElementById('preset-strip');
    PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      btn.dataset.preset = p.id;
      btn.textContent = p.name;
      btn.addEventListener('click', () => this.applyPreset(p));
      presetStrip.appendChild(btn);
    });

    // Generator buttons
    document.querySelectorAll('.gen-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.currentGen = btn.dataset.gen;
        document.querySelectorAll('.gen-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderGenParams();
        this.rebuildGenerator();
      });
    });

    // Text vector input
    document.getElementById('vector-text').addEventListener('input', (e) => {
      this.genState.text = e.target.value;
      if (this.currentGen === 'text') this.rebuildGenerator();
    });

    // Draw pad clear
    document.getElementById('btn-clear-draw').addEventListener('click', () => {
      this.drawPad.clear();
      this.genState.drawnPoints = null;
    });

    // Transport buttons
    const audioBtn = document.getElementById('btn-audio');
    audioBtn.addEventListener('click', async () => {
      await this.audio.start();
      audioBtn.textContent = 'AUDIO LIVE';
      audioBtn.classList.add('live');
      document.getElementById('hud-status').textContent = 'LIVE AUDIO BEAM';
    });

    const droneBtn = document.getElementById('btn-drone');
    droneBtn.addEventListener('click', () => {
      const next = !this.audio.state.drone;
      this.audio.setDrone(next);
      this.previewKernel.drone = next;
      droneBtn.textContent = `DRONE: ${next ? 'ON' : 'OFF'}`;
      droneBtn.classList.toggle('active', next);
    });

    const muteBtn = document.getElementById('btn-mute');
    muteBtn.addEventListener('click', () => {
      const next = !this.audio.isMuted;
      this.audio.setMuted(next);
      muteBtn.textContent = next ? 'MUTED' : 'MUTE';
      muteBtn.classList.toggle('active', next);
    });

    document.getElementById('btn-reset-rot').addEventListener('click', () => {
      this.audio.resetAngles();
      this.previewKernel.resetAngles();
    });

    document.getElementById('btn-export').addEventListener('click', () => {
      const wavBytes = this.audio.exportWav(4.0, 48000);
      const blob = new Blob([wavBytes], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `phosphor-${this.currentGen}.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // DSP sliders
    const dspKeys = [
      'spinX', 'spinY', 'spinZ', 'spinW',
      'wavefold', 'fmDepth', 'fmRatio', 'quantize',
      'delayMs', 'delayFeedback', 'delayMix', 'glide', 'gain',
    ];
    dspKeys.forEach((key) => {
      const el = document.getElementById(`ctrl-${key}`);
      const valEl = document.getElementById(`val-${key}`);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        if (valEl) valEl.textContent = v.toFixed(key === 'delayMs' ? 0 : 2);
        this.setDspParams({ [key]: v });
      });
    });

    // CRT sliders & themes
    ['persistence', 'bloom', 'thickness', 'graticule'].forEach((key) => {
      const el = document.getElementById(`crt-${key}`);
      const valEl = document.getElementById(`val-${key}`);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        this.crt[key] = v;
        if (valEl) valEl.textContent = v.toFixed(key === 'thickness' ? 3 : 2);
      });
    });

    document.querySelectorAll('.theme-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        this.crt.theme = pill.dataset.theme;
        document.querySelectorAll('.theme-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
      });
    });

    // Piano keyboard
    const pianoEl = document.getElementById('piano');
    KEYBOARD_MAP.forEach((item) => {
      const keyEl = document.createElement('button');
      keyEl.className = `piano-key${item.sharp ? ' sharp' : ''}`;
      keyEl.dataset.key = item.key;
      keyEl.innerHTML = `<span>${item.note}</span><small>${item.key.toUpperCase()}</small>`;

      const press = async () => {
        if (!this.audio.isRunning) {
          await this.audio.start();
          document.getElementById('btn-audio').textContent = 'AUDIO LIVE';
          document.getElementById('btn-audio').classList.add('live');
          document.getElementById('hud-status').textContent = 'LIVE AUDIO BEAM';
        }
        const midi = (this.octave + 1) * 12 + item.semi;
        this.setPitch(midiToFreq(midi), true);
        keyEl.classList.add('active');
      };
      const release = () => {
        this.audio.releaseNote();
        this.previewKernel.gate = false;
        keyEl.classList.remove('active');
      };

      keyEl.addEventListener('pointerdown', press);
      keyEl.addEventListener('pointerup', release);
      keyEl.addEventListener('pointerleave', release);
      pianoEl.appendChild(keyEl);
    });

    // QWERTY keyboard listeners
    window.addEventListener('keydown', async (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'z') { this.changeOctave(-1); return; }
      if (k === 'x') { this.changeOctave(1); return; }

      const mapping = KEYBOARD_MAP.find((m) => m.key === k);
      if (!mapping || this.activeKeys.has(k)) return;
      this.activeKeys.add(k);

      if (!this.audio.isRunning) {
        await this.audio.start();
        document.getElementById('btn-audio').textContent = 'AUDIO LIVE';
        document.getElementById('btn-audio').classList.add('live');
        document.getElementById('hud-status').textContent = 'LIVE AUDIO BEAM';
      }

      const midi = (this.octave + 1) * 12 + mapping.semi;
      this.setPitch(midiToFreq(midi), true);
      const el = pianoEl.querySelector(`[data-key="${k}"]`);
      if (el) el.classList.add('active');
    });

    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (!this.activeKeys.has(k)) return;
      this.activeKeys.delete(k);
      const el = pianoEl.querySelector(`[data-key="${k}"]`);
      if (el) el.classList.remove('active');
      if (this.activeKeys.size === 0) {
        this.audio.releaseNote();
        this.previewKernel.gate = false;
      }
    });

    document.getElementById('oct-down').addEventListener('click', () => this.changeOctave(-1));
    document.getElementById('oct-up').addEventListener('click', () => this.changeOctave(1));
  }

  changeOctave(delta) {
    this.octave = Math.max(1, Math.min(5, this.octave + delta));
    document.getElementById('oct-label').textContent = `OCT ${this.octave}`;
  }

  startRenderLoop() {
    let frames = 0;
    let lastFpsTime = performance.now();
    const fpsEl = document.getElementById('hud-fps');

    const tick = (now) => {
      const { left, right, live } = this.audio.readStereoSamples();
      if (live && left && right) {
        this.crt.render(left, right);
      } else {
        this.previewKernel.renderBlock(this.previewL, this.previewR, 1536);
        this.crt.render(this.previewL.subarray(0, 1536), this.previewR.subarray(0, 1536));
      }

      frames++;
      if (now - lastFpsTime >= 500) {
        const fps = Math.round((frames * 1000) / (now - lastFpsTime));
        fpsEl.textContent = `${fps} FPS`;
        frames = 0;
        lastFpsTime = now;
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new PhosphorApp();
});
