import {
  generateBlackHole,
  generateDnaHelix,
  generateDrawnPath,
  generateFractalCurve,
  generateRoseStar,
  generateSpirograph,
  generateTesseract4D,
  generateTextVector,
  generateTorusKnot,
} from './dsp/generators.js';
import { compileSvgToWavetable } from './dsp/svgParser.js';
import { SynthKernel } from './dsp/synthKernel.js';
import { AudioEngine } from './audio/audioEngine.js';
import { StepSequencer } from './audio/sequencer.js';
import { MidiInputManager } from './audio/midiInput.js';
import { PhosphorCrtRenderer } from './render/crtRenderer.js';
import { MiniScopeRenderer } from './render/miniScope.js';
import { DrawPad } from './ui/drawPad.js';
import { decodePatchFromHash, encodePatchToHash } from './ui/patchShare.js';
import { EDITIONS, resolveInitialEdition } from './ui/editionConfig.js';
import { PRESETS } from './ui/presets.js';
import {
  createBuiltinComplex,
  mutateResidue,
  parsePdb,
  structureToWavetable,
  summarizeStructure,
} from './bio/pdbParser.js';
import {
  autoDockPose,
  createDockingScene,
  dockingSceneToWavetable,
  scoreDockingPose,
} from './bio/dockingEngine.js';
import {
  analyzeSmiles,
  SAMPLE_MOLECULES,
  smilesToWavetable,
} from './bio/cheminformatics.js';
import { generateCryoEmMap } from './bio/cryoEm.js';

const GEN_CONFIGS = {
  tesseract: { label: 'Tesseract 4D', params: [] },
  torus: {
    label: 'Torus knot',
    params: [
      { key: 'p', label: 'P lobes', min: 1, max: 9, step: 1, val: 3 },
      { key: 'q', label: 'Q twists', min: 2, max: 13, step: 1, val: 7 },
    ],
  },
  lorenz: {
    label: 'Lorenz chaos',
    params: [
      { key: 'lorenzRho', label: 'Chaos rho', min: 14, max: 42, step: 0.2, val: 28 },
    ],
  },
  blackhole: {
    label: 'Black hole',
    params: [
      { key: 'swirl', label: 'Lensing swirl', min: 1, max: 7, step: 0.5, val: 3 },
      { key: 'rings', label: 'Disk spirals', min: 2, max: 9, step: 1, val: 5 },
    ],
  },
  fractal: {
    label: 'Fractal curve',
    params: [
      { key: 'order', label: 'Recursion depth', min: 1, max: 4, step: 1, val: 3 },
    ],
  },
  spiro: {
    label: 'Spirograph',
    params: [
      { key: 'R', label: 'Outer R', min: 3, max: 11, step: 1, val: 7 },
      { key: 'r', label: 'Inner r', min: 1, max: 9, step: 1, val: 4 },
      { key: 'd', label: 'Pen offset', min: 1, max: 8, step: 0.2, val: 5 },
    ],
  },
  rose: {
    label: 'Polar rose',
    params: [
      { key: 'petals', label: 'Petals', min: 2, max: 12, step: 1, val: 6 },
      { key: 'harmonic', label: 'Harmonic', min: 0, max: 8, step: 1, val: 3 },
    ],
  },
  dna: {
    label: 'Double helix',
    params: [
      { key: 'twists', label: 'Twists', min: 1, max: 5, step: 0.5, val: 2 },
      { key: 'rungs', label: 'Base rungs', min: 4, max: 16, step: 1, val: 9 },
    ],
  },
  text: { label: 'Vector text', params: [] },
  draw: { label: 'Sketchpad', params: [] },
  svg: { label: 'SVG vector', params: [] },
  bio: { label: 'Molecular structure', params: [] },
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
  const safeFreq = Math.max(20, Number(freq) || 110);
  const midi = Math.round(69 + 12 * Math.log2(safeFreq / 440));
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
    this.miniScope = new MiniScopeRenderer(document.getElementById('mini-scope-canvas'));

    this.edition = resolveInitialEdition(window.location.search, window.location.hash);
    this.proModule = 'protein';
    this.xyWarpEnabled = true;
    this.dualScopeEnabled = true;
    this.currentGen = 'tesseract';
    this.genState = {
      p: 3, q: 7,
      R: 7, r: 4, d: 5,
      petals: 6, harmonic: 3,
      twists: 2, rungs: 9,
      swirl: 3, rings: 5,
      order: 3,
      lorenzRho: 28,
      text: 'PHOSPHOR',
      drawnPoints: null,
      svgText: null,
    };

    // Pro structural biology state
    this.pdbAtoms = parsePdb(createBuiltinComplex('helix'));
    this.dockScene = createDockingScene();
    this.dockPose = { dx: 0, dy: 0, dz: 0, rot: 0 };
    this.chemSmiles = SAMPLE_MOLECULES.aspirin.smiles;
    this.cryoParams = { resolutionAngstrom: 2.8, isoThreshold: 1.6, symmetry: 'C6' };

    this.octave = 2;
    this.activeKeys = new Set();

    this.sequencer = new StepSequencer((stepIdx, freq, active) => {
      this.highlightSequencerStep(stepIdx);
      if (active) {
        this.setPitch(freq, true);
      } else {
        this.audio.releaseNote();
        this.previewKernel.gate = false;
      }
    });

    this.midi = new MidiInputManager({
      onNoteOn: async (freq) => {
        await this.ensureAudioStarted();
        this.setPitch(freq, true);
      },
      onNoteOff: (_note, remaining) => {
        if (remaining === 0) {
          this.audio.releaseNote();
          this.previewKernel.gate = false;
        }
      },
      onControlChange: (cc, norm) => {
        if (cc === 1) this.updateDspSlider('fmDepth', norm);
        else if (cc === 74) this.updateDspSlider('wavefold', norm);
      },
      onStatusChange: (text) => {
        const el = document.getElementById('midi-status');
        if (!el) return;
        el.textContent = text;
        el.classList.toggle('connected', text.includes('DEV'));
      },
    });

    this.drawPad = new DrawPad(document.getElementById('draw-canvas'), (pts, closed) => {
      this.genState.drawnPoints = pts;
      if (this.currentGen === 'draw') {
        const buf = generateDrawnPath(pts, 1024, closed);
        this.pushWavetable(buf, 'wavetable');
      }
    });

    this.initUI();
    this.midi.init();

    const shared = decodePatchFromHash(window.location.hash);
    if (shared) {
      this.setEdition(shared.edition || this.edition);
      this.applyPatchObject(shared);
      this.showToast('Loaded shared patch');
    } else {
      this.setEdition(this.edition);
      const initialPreset = this.edition === 'pro'
        ? PRESETS.find((p) => p.edition === 'pro') || PRESETS[0]
        : PRESETS[0];
      this.applyPreset(initialPreset);
    }

    this.startRenderLoop();
  }

  async ensureAudioStarted() {
    if (this.audio.isRunning) return;
    try {
      await this.audio.start();
      const btn = document.getElementById('btn-audio');
      if (btn) {
        btn.textContent = 'Audio live';
        btn.classList.add('live');
      }
      const led = document.getElementById('power-led');
      if (led) led.classList.add('live');
      const status = document.getElementById('hud-status');
      if (status) status.textContent = 'Live audio';
    } catch (err) {
      this.showToast('Audio unavailable in this context');
      console.warn('Audio init warning:', err);
    }
  }

  showToast(msg) {
    const el = document.getElementById('hud-toast');
    if (el) el.textContent = msg;
  }

  pushWavetable(buf, mode = 'wavetable') {
    if (!buf || buf.length < 4) return;
    this.audio.setWavetable(buf, mode);
    this.previewKernel.setWavetable(buf);
    this.previewKernel.mode = mode;
  }

  setEdition(edition) {
    const next = edition === 'pro' ? 'pro' : 'normal';
    this.edition = next;
    const cfg = EDITIONS[next];

    const sub = document.getElementById('edition-subtitle');
    if (sub) sub.textContent = cfg.subtitle;

    document.querySelectorAll('.edition-tab').forEach((tab) => {
      const active = tab.dataset.edition === next;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    const proPanel = document.getElementById('pro-workbench');
    if (proPanel) proPanel.classList.toggle('hidden', !cfg.showProPanel);

    this.renderPresetButtons();
  }

  setProModule(modName) {
    const allowed = ['protein', 'docking', 'cheminf', 'cryoem'];
    this.proModule = allowed.includes(modName) ? modName : 'protein';

    document.querySelectorAll('.pro-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.proTab === this.proModule);
    });
    allowed.forEach((m) => {
      const pane = document.getElementById(`pro-pane-${m}`);
      if (pane) pane.classList.toggle('hidden', m !== this.proModule);
    });

    this.applyActiveProSource();
  }

  applyActiveProSource() {
    this.currentGen = 'bio';
    document.querySelectorAll('.gen-btn').forEach((b) => b.classList.remove('active'));
    document.getElementById('text-panel').classList.add('hidden');
    document.getElementById('draw-panel').classList.add('hidden');
    document.getElementById('gen-params').innerHTML = '';

    if (this.proModule === 'protein') {
      this.updatePdbViewAndSound();
      document.getElementById('hud-mode').textContent = 'Protein structure';
    } else if (this.proModule === 'docking') {
      this.updateDockingViewAndSound();
      document.getElementById('hud-mode').textContent = 'Ligand docking';
    } else if (this.proModule === 'cheminf') {
      this.updateCheminfViewAndSound();
      document.getElementById('hud-mode').textContent = 'Cheminformatics';
    } else if (this.proModule === 'cryoem') {
      this.updateCryoEmViewAndSound();
      document.getElementById('hud-mode').textContent = 'Cryo-EM density';
    }
  }

  updatePdbViewAndSound() {
    const summary = summarizeStructure(this.pdbAtoms);
    const statsEl = document.getElementById('pdb-stats');
    if (statsEl) {
      statsEl.innerHTML =
        `<span>Atoms <strong>${summary.atomCount}</strong></span>` +
        `<span>Chains <strong>${summary.chainCount}</strong></span>` +
        `<span>Mass <strong>${summary.massKda} kDa</strong></span>` +
        `<span>Hydropathy <strong>${summary.meanHydropathy}</strong></span>`;
    }

    const resSelect = document.getElementById('pdb-res-select');
    if (resSelect) {
      resSelect.innerHTML = '';
      summary.residues.slice(0, 48).forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r.key;
        opt.textContent = `${r.key} ${r.resName}`;
        resSelect.appendChild(opt);
      });
    }

    const buf = structureToWavetable(this.pdbAtoms, 2048);
    if (buf) this.pushWavetable(buf, 'wavetable');
  }

  updateDockingViewAndSound() {
    const res = scoreDockingPose(this.dockScene.pocket, this.dockScene.ligand, this.dockPose);
    const statsEl = document.getElementById('dock-stats');
    if (statsEl) {
      statsEl.innerHTML =
        `<span>Affinity <strong>${res.affinityKcal} kcal/mol</strong></span>` +
        `<span>H-bonds <strong>${res.hbonds}</strong></span>` +
        `<span>Clashes <strong>${res.clashes}</strong></span>`;
    }
    const buf = dockingSceneToWavetable(this.dockScene.pocket, res.movedLigand, 2048);
    if (buf) this.pushWavetable(buf, 'wavetable');
  }

  updateCheminfViewAndSound() {
    const info = analyzeSmiles(this.chemSmiles);
    const statsEl = document.getElementById('chem-stats');
    if (statsEl) {
      statsEl.innerHTML =
        `<span>Formula <strong>${info.formula}</strong></span>` +
        `<span>MW <strong>${info.mw}</strong></span>` +
        `<span>cLogP <strong>${info.logP}</strong></span>` +
        `<span>TPSA <strong>${info.tpsa} A²</strong></span>` +
        `<span>Ro5 <strong>${info.ro5Pass ? 'Pass' : `Fail (${info.ro5Violations})`}</strong></span>`;
    }
    const buf = smilesToWavetable(this.chemSmiles, 1536);
    if (buf) {
      this.pushWavetable(buf, 'wavetable');
    } else {
      this.showToast('Enter at least two valid SMILES atoms');
    }
  }

  updateCryoEmViewAndSound() {
    const buf = generateCryoEmMap({ ...this.cryoParams, samples: 2048 });
    this.pushWavetable(buf, 'wavetable');
  }

  rebuildGenerator() {
    if (this.currentGen === 'bio') {
      this.applyActiveProSource();
      return;
    }
    const g = this.currentGen;
    const s = this.genState;
    const cfg = GEN_CONFIGS[g] || GEN_CONFIGS.tesseract;
    document.getElementById('hud-mode').textContent = cfg.label;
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
      case 'blackhole':
        buf = generateBlackHole(s.swirl, s.rings, 2048);
        break;
      case 'fractal':
        buf = generateFractalCurve(s.order, 2048);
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
      case 'svg':
        buf = compileSvgToWavetable(s.svgText, 2048) || generateTesseract4D(2048);
        break;
      default:
        buf = generateTesseract4D(2048);
    }
    this.pushWavetable(buf, 'wavetable');
  }

  renderGenParams() {
    const container = document.getElementById('gen-params');
    container.innerHTML = '';
    const cfg = GEN_CONFIGS[this.currentGen] || { params: [] };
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

  updateDspSlider(key, val) {
    this.setDspParams({ [key]: val });
    const el = document.getElementById(`ctrl-${key}`);
    const valEl = document.getElementById(`val-${key}`);
    if (el) el.value = String(val);
    if (valEl) valEl.textContent = Number(val).toFixed(key === 'delayMs' ? 0 : 2);
  }

  setPitch(freq, gate = true) {
    const safeFreq = Math.max(20, Math.min(4000, Number(freq) || 110));
    this.audio.setNote(safeFreq, gate);
    this.previewKernel.targetFreq = safeFreq;
    this.previewKernel.gate = gate;
    const pitchEl = document.getElementById('hud-pitch');
    if (pitchEl) pitchEl.textContent = `${safeFreq.toFixed(1)} Hz (${freqToNoteLabel(safeFreq)})`;
  }

  setChordMode(chordMode) {
    this.audio.setChordMode(chordMode);
    this.previewKernel.setChordMode(chordMode);
    document.querySelectorAll('.chord-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.chord === chordMode);
    });
  }

  exportPatchObject() {
    return {
      edition: this.edition,
      proModule: this.proModule,
      generator: this.currentGen,
      freq: this.audio.state.freq,
      chordMode: this.audio.state.chordMode,
      theme: this.crt.theme,
      genParams: {
        p: this.genState.p, q: this.genState.q,
        R: this.genState.R, r: this.genState.r, d: this.genState.d,
        petals: this.genState.petals, harmonic: this.genState.harmonic,
        twists: this.genState.twists, rungs: this.genState.rungs,
        swirl: this.genState.swirl, rings: this.genState.rings,
        order: this.genState.order,
        lorenzRho: this.genState.lorenzRho,
        text: this.genState.text,
      },
      proState: {
        dockPose: this.dockPose,
        chemSmiles: this.chemSmiles,
        cryoParams: this.cryoParams,
      },
      dsp: { ...this.audio.state.params },
      crt: {
        persistence: this.crt.persistence,
        bloom: this.crt.bloom,
        thickness: this.crt.thickness,
        graticule: this.crt.graticule,
      },
      seq: {
        bpm: this.sequencer.bpm,
        scale: this.sequencer.scale,
        arpMode: this.sequencer.arpMode,
        steps: this.sequencer.steps,
      },
    };
  }

  applyPatchObject(patch) {
    if (!patch || typeof patch !== 'object') return;
    if (patch.edition === 'pro' || patch.edition === 'normal') {
      this.setEdition(patch.edition);
    }
    if (patch.proState) {
      if (patch.proState.dockPose) Object.assign(this.dockPose, patch.proState.dockPose);
      if (patch.proState.chemSmiles) {
        this.chemSmiles = patch.proState.chemSmiles;
        const smInput = document.getElementById('chem-smiles');
        if (smInput) smInput.value = this.chemSmiles;
      }
      if (patch.proState.cryoParams) Object.assign(this.cryoParams, patch.proState.cryoParams);
    }
    if (patch.proComplex) {
      this.pdbAtoms = parsePdb(createBuiltinComplex(patch.proComplex));
    }
    if (patch.proModule) {
      this.proModule = patch.proModule;
    }

    if (patch.generator && patch.generator in GEN_CONFIGS) {
      this.currentGen = patch.generator;
    }
    if (patch.genParams) {
      Object.assign(this.genState, patch.genParams);
    }
    document.querySelectorAll('.gen-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.gen === this.currentGen);
    });
    if (patch.genParams && patch.genParams.text) {
      document.getElementById('vector-text').value = patch.genParams.text;
    }

    if (this.currentGen === 'bio') {
      this.setProModule(this.proModule);
    } else {
      this.renderGenParams();
      this.rebuildGenerator();
    }

    if (patch.dsp) {
      this.setDspParams(patch.dsp);
      for (const [key, val] of Object.entries(patch.dsp)) {
        const el = document.getElementById(`ctrl-${key}`);
        const valEl = document.getElementById(`val-${key}`);
        if (el) el.value = String(val);
        if (valEl) valEl.textContent = Number(val).toFixed(key === 'delayMs' ? 0 : 2);
      }
    }

    if (patch.chordMode) this.setChordMode(patch.chordMode);
    if (Number.isFinite(patch.freq)) this.setPitch(patch.freq, false);
    if (patch.theme) {
      this.crt.theme = patch.theme;
      document.querySelectorAll('.theme-pill').forEach((p) => {
        p.classList.toggle('active', p.dataset.theme === patch.theme);
      });
    }
    if (patch.crt) {
      Object.assign(this.crt, patch.crt);
      for (const [k, v] of Object.entries(patch.crt)) {
        const el = document.getElementById(`crt-${k}`);
        const valEl = document.getElementById(`val-${k}`);
        if (el) el.value = String(v);
        if (valEl) valEl.textContent = Number(v).toFixed(k === 'thickness' ? 3 : 2);
      }
    }
    if (patch.seq) {
      if (patch.seq.bpm) {
        this.sequencer.setBpm(patch.seq.bpm);
        document.getElementById('ctrl-bpm').value = String(this.sequencer.bpm);
        document.getElementById('val-bpm').textContent = String(this.sequencer.bpm);
      }
      if (patch.seq.scale) {
        this.sequencer.scale = patch.seq.scale;
        document.getElementById('seq-scale').value = patch.seq.scale;
      }
      if (patch.seq.arpMode) {
        this.sequencer.arpMode = patch.seq.arpMode;
        document.getElementById('seq-arp').value = patch.seq.arpMode;
      }
      if (Array.isArray(patch.seq.steps) && patch.seq.steps.length === 16) {
        this.sequencer.steps = patch.seq.steps.map((st) => ({
          active: Boolean(st.active),
          degree: Math.max(0, Math.min(8, Number(st.degree) || 0)),
        }));
        this.renderSequencerSteps();
      }
    }
  }

  applyPreset(preset) {
    if (preset.edition === 'pro' && this.edition !== 'pro') {
      this.setEdition('pro');
    }
    document.querySelectorAll('.preset-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === preset.id);
    });
    this.applyPatchObject(preset);
  }

  renderPresetButtons() {
    const presetStrip = document.getElementById('preset-strip');
    if (!presetStrip) return;
    presetStrip.innerHTML = '';
    const visible = this.edition === 'pro'
      ? PRESETS
      : PRESETS.filter((p) => p.edition !== 'pro');

    visible.forEach((p) => {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      btn.dataset.preset = p.id;
      btn.textContent = p.name;
      btn.addEventListener('click', () => this.applyPreset(p));
      presetStrip.appendChild(btn);
    });
  }

  loadSvgContent(svgText, label = 'SVG') {
    const buf = compileSvgToWavetable(svgText, 2048);
    if (!buf) {
      this.showToast('No vector paths found in SVG');
      return;
    }
    this.genState.svgText = svgText;
    this.currentGen = 'svg';
    document.querySelectorAll('.gen-btn').forEach((b) => b.classList.remove('active'));
    this.renderGenParams();
    this.rebuildGenerator();
    this.showToast(`Loaded ${label}`);
  }

  loadPdbContent(pdbText, label = 'PDB') {
    const atoms = parsePdb(pdbText);
    if (atoms.length < 2) {
      this.showToast('No ATOM or HETATM records found in PDB');
      return;
    }
    this.pdbAtoms = atoms;
    if (this.edition !== 'pro') this.setEdition('pro');
    this.setProModule('protein');
    this.showToast(`Loaded ${label} (${atoms.length} atoms)`);
  }

  renderSequencerSteps() {
    const container = document.getElementById('seq-steps');
    container.innerHTML = '';
    this.sequencer.steps.forEach((step, idx) => {
      const btn = document.createElement('button');
      btn.className = `seq-step${step.active ? ' active' : ''}`;
      btn.dataset.step = String(idx);

      const bar = document.createElement('span');
      bar.className = 'step-bar';
      bar.style.height = `${16 + step.degree * 10}%`;

      const lbl = document.createElement('span');
      lbl.textContent = String(step.degree + 1);

      btn.appendChild(bar);
      btn.appendChild(lbl);

      btn.addEventListener('click', (e) => {
        if (e.shiftKey) step.degree = (step.degree + 1) % 8;
        else step.active = !step.active;
        this.renderSequencerSteps();
      });

      btn.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        step.degree = (step.degree + delta + 8) % 8;
        this.renderSequencerSteps();
      }, { passive: false });

      container.appendChild(btn);
    });
  }

  highlightSequencerStep(activeIdx) {
    document.querySelectorAll('.seq-step').forEach((el, idx) => {
      el.classList.toggle('current', idx === activeIdx);
    });
  }

  toggleSequencer() {
    const btn = document.getElementById('btn-seq-play');
    if (this.sequencer.playing) {
      this.sequencer.stop();
      btn.textContent = 'Play seq';
      btn.classList.remove('active');
      this.highlightSequencerStep(-1);
      this.audio.releaseNote();
      this.previewKernel.gate = false;
    } else {
      this.ensureAudioStarted();
      this.sequencer.start();
      btn.textContent = 'Stop seq';
      btn.classList.add('active');
    }
  }

  initUI() {
    // Edition switcher
    document.querySelectorAll('.edition-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const ed = tab.dataset.edition;
        this.setEdition(ed);
        if (ed === 'pro') {
          this.setProModule(this.proModule);
        } else if (this.currentGen === 'bio') {
          this.currentGen = 'tesseract';
          document.querySelector('[data-gen="tesseract"]')?.classList.add('active');
          this.renderGenParams();
          this.rebuildGenerator();
        }
      });
    });

    // Pro workbench tabs & controls
    document.querySelectorAll('.pro-tab').forEach((tab) => {
      tab.addEventListener('click', () => this.setProModule(tab.dataset.proTab));
    });

    document.querySelectorAll('.pro-complex-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.pro-complex-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.pdbAtoms = parsePdb(createBuiltinComplex(btn.dataset.complex));
        this.setProModule('protein');
      });
    });

    const pdbInput = document.getElementById('file-pdb-input');
    document.getElementById('btn-import-pdb').addEventListener('click', () => pdbInput.click());
    pdbInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.loadPdbContent(await file.text(), file.name);
      pdbInput.value = '';
    });

    document.getElementById('btn-mutate-pdb').addEventListener('click', () => {
      const key = document.getElementById('pdb-res-select').value;
      const targetAa = document.getElementById('pdb-aa-select').value;
      if (!key) return;
      this.pdbAtoms = mutateResidue(this.pdbAtoms, key, targetAa);
      this.updatePdbViewAndSound();
      this.showToast(`Mutated ${key} to ${targetAa}`);
    });

    // Docking sliders & Auto-dock
    ['dockX', 'dockY', 'dockRot'].forEach((id) => {
      const el = document.getElementById(`ctrl-${id}`);
      const valEl = document.getElementById(`val-${id}`);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        if (valEl) valEl.textContent = v.toFixed(2);
        if (id === 'dockX') this.dockPose.dx = v;
        if (id === 'dockY') this.dockPose.dy = v;
        if (id === 'dockRot') this.dockPose.rot = v;
        this.setProModule('docking');
      });
    });

    document.getElementById('btn-autodock').addEventListener('click', () => {
      const { pose, result } = autoDockPose(this.dockScene.pocket, this.dockScene.ligand);
      this.dockPose = pose;
      document.getElementById('ctrl-dockX').value = String(pose.dx);
      document.getElementById('val-dockX').textContent = pose.dx.toFixed(2);
      document.getElementById('ctrl-dockY').value = String(pose.dy);
      document.getElementById('val-dockY').textContent = pose.dy.toFixed(2);
      document.getElementById('ctrl-dockRot').value = String(pose.rot);
      document.getElementById('val-dockRot').textContent = pose.rot.toFixed(2);
      this.setProModule('docking');
      this.showToast(`Docked at ${result.affinityKcal} kcal/mol (${result.hbonds} H-bonds)`);
    });

    // Cheminformatics controls
    document.querySelectorAll('.chem-sample-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.chem-sample-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mol = SAMPLE_MOLECULES[btn.dataset.mol];
        if (!mol) return;
        this.chemSmiles = mol.smiles;
        document.getElementById('chem-smiles').value = mol.smiles;
        this.setProModule('cheminf');
      });
    });

    document.getElementById('btn-apply-smiles').addEventListener('click', () => {
      this.chemSmiles = document.getElementById('chem-smiles').value;
      this.setProModule('cheminf');
    });

    // Cryo-EM controls
    document.getElementById('ctrl-cryoRes').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      this.cryoParams.resolutionAngstrom = v;
      document.getElementById('val-cryoRes').textContent = v.toFixed(1);
      this.setProModule('cryoem');
    });
    document.getElementById('ctrl-cryoIso').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      this.cryoParams.isoThreshold = v;
      document.getElementById('val-cryoIso').textContent = v.toFixed(1);
      this.setProModule('cryoem');
    });
    document.getElementById('ctrl-cryoSym').addEventListener('change', (e) => {
      this.cryoParams.symmetry = e.target.value;
      this.setProModule('cryoem');
    });

    this.renderPresetButtons();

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

    // Chord buttons
    document.querySelectorAll('.chord-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setChordMode(btn.dataset.chord));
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

    // SVG import
    const svgInput = document.getElementById('file-svg-input');
    document.getElementById('btn-import-svg').addEventListener('click', () => svgInput.click());
    svgInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.loadSvgContent(await file.text(), file.name);
      svgInput.value = '';
    });

    // Drag-and-drop (.svg, .pdb, .json) + XY Warp
    const crtZone = document.getElementById('crt-drop-zone');
    crtZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      crtZone.classList.add('drag-over');
    });
    crtZone.addEventListener('dragleave', () => crtZone.classList.remove('drag-over'));
    crtZone.addEventListener('drop', async (e) => {
      e.preventDefault();
      crtZone.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const text = await file.text();
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.svg')) {
        this.loadSvgContent(text, file.name);
      } else if (lower.endsWith('.pdb') || lower.endsWith('.ent')) {
        this.loadPdbContent(text, file.name);
      } else if (lower.endsWith('.json')) {
        try {
          this.applyPatchObject(JSON.parse(text));
          this.showToast(`Loaded patch ${file.name}`);
        } catch {
          this.showToast('Invalid JSON patch');
        }
      } else {
        this.showToast('Unsupported file type');
      }
    });

    let warping = false;
    const applyPointerWarp = (e) => {
      if (!this.xyWarpEnabled) return;
      const rect = crtZone.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
      this.updateDspSlider('wavefold', Number((nx * 0.85).toFixed(2)));
      this.updateDspSlider('fmDepth', Number((ny * 0.85).toFixed(2)));
      this.showToast(`Fold ${(nx * 0.85).toFixed(2)}, FM ${(ny * 0.85).toFixed(2)}`);
    };
    crtZone.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || !this.xyWarpEnabled) return;
      warping = true;
      applyPointerWarp(e);
    });
    window.addEventListener('pointermove', (e) => {
      if (warping) applyPointerWarp(e);
    });
    window.addEventListener('pointerup', () => {
      warping = false;
    });

    // CRT Toolbar toggles
    const xyWarpBtn = document.getElementById('btn-xy-warp');
    xyWarpBtn.addEventListener('click', () => {
      this.xyWarpEnabled = !this.xyWarpEnabled;
      xyWarpBtn.classList.toggle('active', this.xyWarpEnabled);
    });

    const dualBtn = document.getElementById('btn-dual-scope');
    const miniDock = document.getElementById('mini-scope-dock');
    dualBtn.addEventListener('click', () => {
      this.dualScopeEnabled = !this.dualScopeEnabled;
      dualBtn.classList.toggle('active', this.dualScopeEnabled);
      miniDock.classList.toggle('hidden', !this.dualScopeEnabled);
    });

    // Transport buttons
    document.getElementById('btn-audio').addEventListener('click', () => this.ensureAudioStarted());

    const droneBtn = document.getElementById('btn-drone');
    droneBtn.addEventListener('click', () => {
      const next = !this.audio.state.drone;
      this.audio.setDrone(next);
      this.previewKernel.drone = next;
      droneBtn.classList.toggle('active', next);
    });

    const muteBtn = document.getElementById('btn-mute');
    muteBtn.addEventListener('click', () => {
      const next = !this.audio.isMuted;
      this.audio.setMuted(next);
      muteBtn.textContent = next ? 'Muted' : 'Mute';
      muteBtn.classList.toggle('active', next);
    });

    const recBtn = document.getElementById('btn-rec');
    let recInterval = null;
    recBtn.addEventListener('click', async () => {
      if (!this.audio.isRecording) {
        await this.ensureAudioStarted();
        this.audio.startRecording();
        recBtn.classList.add('recording');
        recBtn.textContent = 'Stop 0s';
        recInterval = setInterval(() => {
          recBtn.textContent = `Stop ${this.audio.getRecordingSeconds().toFixed(0)}s`;
        }, 250);
        this.showToast('Recording stereo WAV');
      } else {
        clearInterval(recInterval);
        const wavBytes = this.audio.stopRecording();
        recBtn.classList.remove('recording');
        recBtn.textContent = 'Record';
        if (wavBytes) {
          this.downloadBytes(wavBytes, `phosphor-live-${Date.now()}.wav`, 'audio/wav');
          this.showToast('Saved live stereo WAV');
        }
      }
    });

    document.getElementById('btn-reset-rot').addEventListener('click', () => {
      this.audio.resetAngles();
      this.previewKernel.resetAngles();
    });

    document.getElementById('btn-export').addEventListener('click', () => {
      const wavBytes = this.audio.exportWav(4.0, 48000);
      this.downloadBytes(wavBytes, `phosphor-${this.edition}-${this.currentGen}.wav`, 'audio/wav');
      this.showToast('Exported 4s stereo WAV');
    });

    document.getElementById('btn-share').addEventListener('click', async () => {
      const hash = encodePatchToHash(this.exportPatchObject());
      window.history.replaceState(null, '', hash);
      try {
        await navigator.clipboard.writeText(window.location.href);
        this.showToast('Copied patch URL');
      } catch {
        this.showToast('Patch URL updated in address bar');
      }
    });

    document.getElementById('btn-json-export').addEventListener('click', () => {
      const json = JSON.stringify(this.exportPatchObject(), null, 2);
      this.downloadBytes(new TextEncoder().encode(json), `phosphor-${this.edition}.json`, 'application/json');
      this.showToast('Saved patch JSON');
    });

    const jsonInput = document.getElementById('file-json-input');
    document.getElementById('btn-json-import').addEventListener('click', () => jsonInput.click());
    jsonInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        this.applyPatchObject(JSON.parse(await file.text()));
        this.showToast(`Loaded ${file.name}`);
      } catch {
        this.showToast('Invalid JSON patch');
      }
      jsonInput.value = '';
    });

    // Help Modal
    const modal = document.getElementById('help-modal');
    const toggleModal = (force) => modal.classList.toggle('hidden', force === undefined ? undefined : !force);
    document.getElementById('btn-help').addEventListener('click', () => toggleModal());
    document.getElementById('btn-close-help').addEventListener('click', () => toggleModal(false));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) toggleModal(false);
    });

    // Sequencer UI
    this.renderSequencerSteps();
    document.getElementById('btn-seq-play').addEventListener('click', () => this.toggleSequencer());
    document.getElementById('btn-seq-rand').addEventListener('click', () => {
      this.sequencer.randomize();
      this.renderSequencerSteps();
    });
    document.getElementById('ctrl-bpm').addEventListener('input', (e) => {
      this.sequencer.setBpm(e.target.value);
      document.getElementById('val-bpm').textContent = String(this.sequencer.bpm);
    });
    document.getElementById('seq-scale').addEventListener('change', (e) => {
      this.sequencer.scale = e.target.value;
    });
    document.getElementById('seq-arp').addEventListener('change', (e) => {
      this.sequencer.arpMode = e.target.value;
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
        await this.ensureAudioStarted();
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

    // QWERTY & Global shortcuts
    window.addEventListener('keydown', async (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === '?' || e.key === '/') {
        e.preventDefault();
        toggleModal();
        return;
      }
      if (e.key === 'Escape') {
        toggleModal(false);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        this.toggleSequencer();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'z') { this.changeOctave(-1); return; }
      if (k === 'x') { this.changeOctave(1); return; }
      if (k === 'v') { droneBtn.click(); return; }
      if (k === 'r') {
        this.sequencer.randomize();
        this.renderSequencerSteps();
        return;
      }
      if (k === 'm') { muteBtn.click(); return; }

      const mapping = KEYBOARD_MAP.find((m) => m.key === k);
      if (!mapping || this.activeKeys.has(k)) return;
      this.activeKeys.add(k);

      await this.ensureAudioStarted();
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

  downloadBytes(bytes, filename, mimeType) {
    const blob = new Blob([bytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  changeOctave(delta) {
    this.octave = Math.max(1, Math.min(5, this.octave + delta));
    this.sequencer.baseOctave = this.octave;
    document.getElementById('oct-label').textContent = `Oct ${this.octave}`;
  }

  startRenderLoop() {
    let frames = 0;
    let lastFpsTime = performance.now();
    const fpsEl = document.getElementById('hud-fps');

    const tick = (now) => {
      const { left, right, live } = this.audio.readStereoSamples();
      let drawL, drawR;
      if (live && left && right) {
        drawL = left;
        drawR = right;
      } else {
        this.previewKernel.renderBlock(this.previewL, this.previewR, 1536);
        drawL = this.previewL.subarray(0, 1536);
        drawR = this.previewR.subarray(0, 1536);
      }

      this.crt.render(drawL, drawR);
      if (this.dualScopeEnabled) {
        const spec = live ? this.audio.readSpectrum() : null;
        this.miniScope.render(drawL, drawR, spec, this.crt.theme);
      }

      frames++;
      if (now - lastFpsTime >= 500) {
        const fps = Math.round((frames * 1000) / (now - lastFpsTime));
        if (fpsEl) fpsEl.textContent = `${fps} fps`;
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
