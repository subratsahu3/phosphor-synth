export const SCALES = {
  minorPent: [0, 3, 5, 7, 10, 12, 15, 17, 19],
  dorian: [0, 2, 3, 5, 7, 9, 10, 12, 14],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11, 12, 14],
  phrygian: [0, 1, 3, 5, 7, 8, 10, 12, 13],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8],
};

export function degreeToFrequency(degree, scaleName = 'minorPent', baseOctave = 2) {
  const scale = SCALES[scaleName] || SCALES.minorPent;
  const idx = Math.max(0, Math.min(scale.length - 1, Math.round(degree)));
  const semitone = scale[idx];
  const midi = (baseOctave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class StepSequencer {
  constructor(onStep) {
    this.onStep = onStep;
    this.bpm = 124;
    this.scale = 'minorPent';
    this.arpMode = 'seq';
    this.baseOctave = 2;
    this.playing = false;
    this.currentStep = 0;
    this.pingDir = 1;
    this._timer = null;

    this.steps = [
      { active: true, degree: 0 },
      { active: false, degree: 2 },
      { active: true, degree: 3 },
      { active: true, degree: 5 },
      { active: true, degree: 0 },
      { active: false, degree: 4 },
      { active: true, degree: 6 },
      { active: true, degree: 4 },
      { active: true, degree: 0 },
      { active: true, degree: 2 },
      { active: false, degree: 3 },
      { active: true, degree: 5 },
      { active: true, degree: 7 },
      { active: false, degree: 5 },
      { active: true, degree: 4 },
      { active: true, degree: 2 },
    ];
  }

  getStepIntervalMs() {
    // 16th-note steps: 4 steps per beat
    return (60000 / Math.max(40, Math.min(240, this.bpm))) / 4;
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.currentStep = 0;
    this._scheduleNext();
  }

  stop() {
    this.playing = false;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
  }

  setBpm(bpm) {
    this.bpm = Math.max(50, Math.min(220, Number(bpm) || 120));
  }

  randomize() {
    for (let i = 0; i < this.steps.length; i++) {
      this.steps[i].active = i % 4 === 0 ? true : Math.random() > 0.3;
      this.steps[i].degree = Math.floor(Math.random() * 8);
    }
  }

  _pickStepIndex() {
    const n = this.steps.length;
    if (this.arpMode === 'up') {
      const idx = this.currentStep;
      this.currentStep = (this.currentStep + 1) % n;
      return idx;
    }
    if (this.arpMode === 'down') {
      const idx = (n - 1 - this.currentStep + n) % n;
      this.currentStep = (this.currentStep + 1) % n;
      return idx;
    }
    if (this.arpMode === 'pingpong') {
      const idx = this.currentStep;
      this.currentStep += this.pingDir;
      if (this.currentStep >= n - 1) {
        this.currentStep = n - 1;
        this.pingDir = -1;
      } else if (this.currentStep <= 0) {
        this.currentStep = 0;
        this.pingDir = 1;
      }
      return idx;
    }
    if (this.arpMode === 'random') {
      return Math.floor(Math.random() * n);
    }
    // 'seq'
    const idx = this.currentStep;
    this.currentStep = (this.currentStep + 1) % n;
    return idx;
  }

  _scheduleNext() {
    if (!this.playing) return;
    const idx = this._pickStepIndex();
    const step = this.steps[idx];
    const freq = degreeToFrequency(step.degree, this.scale, this.baseOctave);
    if (this.onStep) {
      this.onStep(idx, freq, step.active);
    }
    this._timer = setTimeout(() => this._scheduleNext(), this.getStepIntervalMs());
  }
}
