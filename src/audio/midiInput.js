export class MidiInputManager {
  constructor({ onNoteOn, onNoteOff, onControlChange, onStatusChange }) {
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;
    this.onControlChange = onControlChange;
    this.onStatusChange = onStatusChange;
    this.access = null;
    this.activeNotes = new Set();
  }

  async init() {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      this._report('MIDI: N/A');
      return false;
    }
    try {
      this.access = await navigator.requestMIDIAccess();
      this._bindInputs();
      this.access.onstatechange = () => this._bindInputs();
      return true;
    } catch {
      this._report('MIDI: BLOCKED');
      return false;
    }
  }

  _bindInputs() {
    if (!this.access) return;
    let count = 0;
    for (const input of this.access.inputs.values()) {
      input.onmidimessage = (e) => this._handleMessage(e.data);
      count++;
    }
    this._report(count > 0 ? `MIDI: ${count} DEV` : 'MIDI: READY');
  }

  _report(text) {
    if (this.onStatusChange) this.onStatusChange(text);
  }

  _handleMessage(data) {
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const d1 = data[1];
    const d2 = data.length > 2 ? data[2] : 0;

    if (status === 0x90 && d2 > 0) {
      this.activeNotes.add(d1);
      const freq = 440 * Math.pow(2, (d1 - 69) / 12);
      if (this.onNoteOn) this.onNoteOn(freq, d1);
    } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
      this.activeNotes.delete(d1);
      if (this.onNoteOff) this.onNoteOff(d1, this.activeNotes.size);
    } else if (status === 0xb0) {
      const norm = d2 / 127;
      if (this.onControlChange) this.onControlChange(d1, norm);
    }
  }
}
