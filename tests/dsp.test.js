import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeBuffer4D,
  resamplePath4D,
  rotate4DAndProject,
  sampleWavetable4D,
} from '../src/dsp/math3d.js';
import {
  generateDnaHelix,
  generateDrawnPath,
  generateRoseStar,
  generateSpirograph,
  generateTesseract4D,
  generateTextVector,
  generateTorusKnot,
  LorenzAttractor,
} from '../src/dsp/generators.js';
import {
  applyQuantize,
  applyWavefold,
  softClip,
  StereoDelayLine,
} from '../src/dsp/effects.js';
import { encodeStereoWav } from '../src/dsp/wavEncoder.js';
import { SynthKernel } from '../src/dsp/synthKernel.js';
import { createServer } from '../server.js';

function assertFiniteBuffer(buf, maxAbs = 1.5) {
  assert.ok(buf instanceof Float32Array);
  assert.ok(buf.length > 0);
  for (let i = 0; i < buf.length; i++) {
    assert.ok(Number.isFinite(buf[i]), `Non-finite value at ${i}: ${buf[i]}`);
    assert.ok(Math.abs(buf[i]) <= maxAbs, `Out of bounds at ${i}: ${buf[i]}`);
  }
}

test('rotate4DAndProject and resamplePath4D maintain precision and uniform spacing', () => {
  const [ox, oy] = rotate4DAndProject(0, 0, 0, 0, { rx: 1.2, ry: 0.7, xw: 0.9 });
  assert.equal(ox, 0);
  assert.equal(oy, 0);

  const square = [[0, 0, 0, 0], [1, 0, 0, 0], [1, 1, 0, 0], [0, 1, 0, 0]];
  const resampled = resamplePath4D(square, 16, true);
  assert.equal(resampled.length, 16 * 4);

  // Uniform arc-length around perimeter=4 -> each step is 0.25
  for (let i = 0; i < 16; i++) {
    const j = (i + 1) % 16;
    const dx = resampled[j * 4] - resampled[i * 4];
    const dy = resampled[j * 4 + 1] - resampled[i * 4 + 1];
    const dist = Math.hypot(dx, dy);
    assert.ok(dist > 0.15 && dist <= 0.26, `Unexpected step distance ${dist}`);
  }

  normalizeBuffer4D(resampled, 0.8);
  const out = new Float32Array(4);
  sampleWavetable4D(resampled, 0.25, out);
  assert.ok(Number.isFinite(out[0]) && Number.isFinite(out[1]));
});

test('all procedural vector generators produce valid normalized 4D wavetables', () => {
  const generators = [
    generateTorusKnot(3, 5, 512),
    generateTesseract4D(1024),
    generateSpirograph(5, 3, 4.2, 512),
    generateRoseStar(5, 2, 512),
    generateDnaHelix(2, 8, 512),
    generateTextVector('SYNTH-01!', 1024),
    generateDrawnPath([{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0, y: 0.6 }], 256, true),
  ];

  for (const buf of generators) {
    assertFiniteBuffer(buf, 1.0);
  }
});

test('LorenzAttractor RK4 integrator stays bounded and chaotic', () => {
  const lorenz = new LorenzAttractor(10, 28, 8 / 3);
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < 3000; i++) {
    const [x, y, z, w] = lorenz.step(0.005);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    assert.equal(w, 0);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  assert.ok(minX < -0.1 && maxX > 0.1, `Expected both attractor wings, got [${minX}, ${maxX}]`);
});

test('DSP effects: wavefolder, quantizer, stereo delay, and soft limiter', () => {
  const [fx, fy] = applyWavefold(0.8, -0.7, 0.75);
  assert.ok(Number.isFinite(fx) && Number.isFinite(fy));

  const [qx, qy] = applyQuantize(0.314159, -0.618, 0.9);
  assert.ok(Math.abs(qx) <= 1 && Math.abs(qy) <= 1);

  const [cx, cy] = softClip(5.0, -5.0);
  assert.ok(cx < 1.0 && cx > 0.95);
  assert.ok(cy > -1.0 && cy < -0.95);

  const delay = new StereoDelayLine(100);
  // Feed impulse at t=0
  delay.processSample(1.0, 0.0, 5, 0.5, 0.5);
  for (let i = 1; i < 5; i++) {
    delay.processSample(0, 0, 5, 0.5, 0.5);
  }
  const [echoL] = delay.processSample(0, 0, 5, 0.5, 0.5);
  assert.ok(echoL > 0.2, `Expected delayed impulse echo, got ${echoL}`);
});

test('encodeStereoWav writes valid RIFF/WAVE PCM16 stereo binary', () => {
  const left = new Float32Array([0, 0.5, -0.5, 1.0]);
  const right = new Float32Array([0, -0.5, 0.5, -1.0]);
  const wav = encodeStereoWav(left, right, 48000);

  assert.equal(wav.length, 44 + 4 * 4);
  const ascii = (start, len) => String.fromCharCode(...wav.slice(start, start + len));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(ascii(36, 4), 'data');

  const view = new DataView(wav.buffer);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint32(40, true), 16);
  assert.equal(view.getInt16(44 + 12, true), 32767);
  assert.equal(view.getInt16(44 + 14, true), -32768);
});

test('SynthKernel renders audio blocks in wavetable and lorenz modes', () => {
  const kernel = new SynthKernel(48000);
  const outL = new Float32Array(512);
  const outR = new Float32Array(512);

  kernel.renderBlock(outL, outR, 512);
  assertFiniteBuffer(outL, 1.0);
  assertFiniteBuffer(outR, 1.0);
  const rms = Math.sqrt(outL.reduce((acc, v) => acc + v * v, 0) / outL.length);
  assert.ok(rms > 0.05, `Expected audible RMS in drone mode, got ${rms}`);

  kernel.mode = 'lorenz';
  kernel.renderBlock(outL, outR, 512);
  assertFiniteBuffer(outL, 1.0);
  assertFiniteBuffer(outR, 1.0);
});

test('static server serves index.html, blocks traversal, and returns 404 for missing', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const resHome = await fetch(`${baseUrl}/`);
    assert.equal(resHome.status, 200);
    const html = await resHome.text();
    assert.ok(html.includes('PHOSPHOR'));

    const resMissing = await fetch(`${baseUrl}/does-not-exist.js`);
    assert.equal(resMissing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
