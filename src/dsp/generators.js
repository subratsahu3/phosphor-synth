import { normalizeBuffer4D, resamplePath4D } from './math3d.js';

const TAU = Math.PI * 2;

/**
 * 3D (p, q) Torus Knot
 */
export function generateTorusKnot(p = 3, q = 5, samples = 1024) {
  const buf = new Float32Array(samples * 4);
  const P = Math.max(1, Math.round(p));
  const Q = Math.max(1, Math.round(q));

  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * TAU;
    const r = 0.55 + 0.28 * Math.cos(Q * t);
    buf[i * 4] = r * Math.cos(P * t);
    buf[i * 4 + 1] = r * Math.sin(P * t);
    buf[i * 4 + 2] = 0.36 * Math.sin(Q * t);
    buf[i * 4 + 3] = 0;
  }
  return normalizeBuffer4D(buf, 0.88);
}

/**
 * 4D Hypercube (Tesseract) traversed via an exact Eulerian circuit
 * across all 32 edges (every vertex in Q4 has degree 4).
 */
export function generateTesseract4D(samples = 2048) {
  // Build adjacency list for 16 vertices (4-bit Gray/binary hypercube)
  const adj = Array.from({ length: 16 }, () => []);
  for (let v = 0; v < 16; v++) {
    for (let bit = 0; bit < 4; bit++) {
      adj[v].push(v ^ (1 << bit));
    }
  }

  // Track undirected edges used
  const used = new Set();
  const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

  // Hierholzer's algorithm for Eulerian circuit
  const stack = [0];
  const circuit = [];
  while (stack.length > 0) {
    const u = stack[stack.length - 1];
    let pushed = false;
    for (const v of adj[u]) {
      const k = edgeKey(u, v);
      if (!used.has(k)) {
        used.add(k);
        stack.push(v);
        pushed = true;
        break;
      }
    }
    if (!pushed) {
      circuit.push(stack.pop());
    }
  }

  const pts = circuit.map((idx) => [
    idx & 1 ? 0.5 : -0.5,
    idx & 2 ? 0.5 : -0.5,
    idx & 4 ? 0.5 : -0.5,
    idx & 8 ? 0.5 : -0.5,
  ]);

  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.92);
}

/**
 * Spirograph / Epicycloid Harmonograph
 */
export function generateSpirograph(R = 5, r = 3, d = 4.2, samples = 1536) {
  const buf = new Float32Array(samples * 4);
  const intR = Math.max(1, Math.round(R));
  const intr = Math.max(1, Math.round(r));
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const turns = intr / gcd(intR, intr);
  const maxT = TAU * turns;

  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * maxT;
    const ratio = (intR - intr) / intr;
    const x = (intR - intr) * Math.cos(t) + d * Math.cos(ratio * t);
    const y = (intR - intr) * Math.sin(t) - d * Math.sin(ratio * t);
    const z = 0.45 * Math.sin(ratio * t * 0.5);
    buf[i * 4] = x;
    buf[i * 4 + 1] = y;
    buf[i * 4 + 2] = z;
    buf[i * 4 + 3] = 0;
  }
  return normalizeBuffer4D(buf, 0.85);
}

/**
 * Polar Rose + Harmonic Star modulator
 */
export function generateRoseStar(petals = 5, harmonic = 2, samples = 1024) {
  const buf = new Float32Array(samples * 4);
  const k = Math.max(1, Math.round(petals));
  const h = Math.max(0, harmonic);
  const turns = k % 2 === 0 ? 1 : 2;

  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * TAU * turns;
    const r = 0.65 * Math.cos(k * t) + 0.28 * Math.sin(h * t);
    buf[i * 4] = r * Math.cos(t);
    buf[i * 4 + 1] = r * Math.sin(t);
    buf[i * 4 + 2] = 0.35 * Math.sin(k * t);
    buf[i * 4 + 3] = 0;
  }
  return normalizeBuffer4D(buf, 0.85);
}

/**
 * 3D Double Helix with base-pair rungs traced continuously
 */
export function generateDnaHelix(twists = 2, rungs = 8, samples = 1536) {
  const pts = [];
  const N = Math.max(4, Math.round(rungs));
  const T = Math.max(1, twists);

  // Strand A up, alternating across rungs, then strand B down
  for (let i = 0; i <= N; i++) {
    const frac = i / N;
    const y = -0.85 + frac * 1.7;
    const angle = frac * T * TAU;
    const ax = 0.48 * Math.cos(angle);
    const az = 0.48 * Math.sin(angle);
    pts.push([ax, y, az, 0]);
    if (i > 0 && i < N) {
      // Cross rung and back
      pts.push([-ax, y, -az, 0]);
      pts.push([ax, y, az, 0]);
    }
  }
  for (let i = N; i >= 0; i--) {
    const frac = i / N;
    const y = -0.85 + frac * 1.7;
    const angle = frac * T * TAU + Math.PI;
    pts.push([0.48 * Math.cos(angle), y, 0.48 * Math.sin(angle), 0]);
  }

  const buf = resamplePath4D(pts, samples, true);
  return normalizeBuffer4D(buf, 0.88);
}

/**
 * Real-time RK4 Lorenz Strange Attractor Integrator
 */
export class LorenzAttractor {
  constructor(sigma = 10, rho = 28, beta = 8 / 3) {
    this.sigma = sigma;
    this.rho = rho;
    this.beta = beta;
    this.x = 0.1;
    this.y = 0.2;
    this.z = 0.5;
    // Warm up onto the attractor manifold
    for (let i = 0; i < 800; i++) {
      this.step(0.005);
    }
  }

  deriv(x, y, z) {
    return [
      this.sigma * (y - x),
      x * (this.rho - z) - y,
      x * y - this.beta * z,
    ];
  }

  step(dt) {
    const h = Math.min(0.015, Math.max(0.0001, dt));
    const { x, y, z } = this;
    const [k1x, k1y, k1z] = this.deriv(x, y, z);
    const [k2x, k2y, k2z] = this.deriv(x + 0.5 * h * k1x, y + 0.5 * h * k1y, z + 0.5 * h * k1z);
    const [k3x, k3y, k3z] = this.deriv(x + 0.5 * h * k2x, y + 0.5 * h * k2y, z + 0.5 * h * k2z);
    const [k4x, k4y, k4z] = this.deriv(x + h * k3x, y + h * k3y, z + h * k3z);

    this.x += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    this.y += (h / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
    this.z += (h / 6) * (k1z + 2 * k2z + 2 * k3z + k4z);

    if (!Number.isFinite(this.x) || !Number.isFinite(this.y) || !Number.isFinite(this.z)) {
      this.x = 0.1; this.y = 0.0; this.z = 0.0;
    }

    // Center & scale roughly to [-0.85, 0.85]
    return [
      this.x / 26,
      this.y / 30,
      (this.z - 25) / 26,
      0,
    ];
  }
}

// Compact vector stroke glyph map on a 0..2 x 0..3 grid
const GLYPHS = {
  A: [[0, 0], [1, 3], [2, 0], [1.5, 1.5], [0.5, 1.5]],
  B: [[0, 0], [0, 3], [1.5, 3], [2, 2.3], [1.5, 1.5], [0, 1.5], [1.6, 1.5], [2, 0.7], [1.5, 0], [0, 0]],
  C: [[2, 2.6], [1.2, 3], [0.4, 2.6], [0, 1.5], [0.4, 0.4], [1.2, 0], [2, 0.4]],
  D: [[0, 0], [0, 3], [1.3, 3], [2, 2], [2, 1], [1.3, 0], [0, 0]],
  E: [[2, 3], [0, 3], [0, 1.5], [1.5, 1.5], [0, 1.5], [0, 0], [2, 0]],
  F: [[2, 3], [0, 3], [0, 1.5], [1.5, 1.5], [0, 1.5], [0, 0]],
  G: [[2, 2.6], [1.2, 3], [0.3, 2.5], [0, 1.5], [0.3, 0.4], [1.3, 0], [2, 0.6], [2, 1.4], [1.1, 1.4]],
  H: [[0, 3], [0, 0], [0, 1.5], [2, 1.5], [2, 3], [2, 0]],
  I: [[0.3, 3], [1.7, 3], [1, 3], [1, 0], [0.3, 0], [1.7, 0]],
  J: [[0.5, 3], [2, 3], [2, 0.6], [1.3, 0], [0.4, 0], [0, 0.7]],
  K: [[0, 3], [0, 0], [0, 1.4], [2, 3], [0.5, 1.6], [2, 0]],
  L: [[0, 3], [0, 0], [2, 0]],
  M: [[0, 0], [0, 3], [1, 1.4], [2, 3], [2, 0]],
  N: [[0, 0], [0, 3], [2, 0], [2, 3]],
  O: [[1, 3], [0.2, 2.4], [0, 1.5], [0.2, 0.6], [1, 0], [1.8, 0.6], [2, 1.5], [1.8, 2.4], [1, 3]],
  P: [[0, 0], [0, 3], [1.5, 3], [2, 2.3], [1.5, 1.5], [0, 1.5]],
  Q: [[1, 3], [0.2, 2.4], [0, 1.5], [0.2, 0.6], [1, 0], [1.8, 0.6], [2, 1.5], [1.8, 2.4], [1, 3], [1.3, 0.8], [2.1, -0.2]],
  R: [[0, 0], [0, 3], [1.5, 3], [2, 2.3], [1.5, 1.5], [0, 1.5], [1, 1.5], [2, 0]],
  S: [[2, 2.6], [1.2, 3], [0.3, 2.7], [0, 2], [0.5, 1.5], [1.5, 1.4], [2, 0.8], [1.6, 0.1], [0.7, 0], [0, 0.4]],
  T: [[0, 3], [2, 3], [1, 3], [1, 0]],
  U: [[0, 3], [0, 0.7], [0.6, 0], [1.4, 0], [2, 0.7], [2, 3]],
  V: [[0, 3], [1, 0], [2, 3]],
  W: [[0, 3], [0.5, 0], [1, 1.8], [1.5, 0], [2, 3]],
  X: [[0, 3], [2, 0], [1, 1.5], [0, 0], [2, 3]],
  Y: [[0, 3], [1, 1.5], [2, 3], [1, 1.5], [1, 0]],
  Z: [[0, 3], [2, 3], [0, 0], [2, 0]],
  '0': [[1, 3], [0.2, 2.4], [0, 1.5], [0.2, 0.6], [1, 0], [1.8, 0.6], [2, 1.5], [1.8, 2.4], [1, 3], [0.3, 0.6], [1.7, 2.4]],
  '1': [[0.4, 2.3], [1, 3], [1, 0], [0.3, 0], [1.7, 0]],
  '2': [[0, 2.3], [0.6, 3], [1.5, 3], [2, 2.3], [1.7, 1.6], [0, 0], [2, 0]],
  '3': [[0, 2.6], [0.8, 3], [1.7, 2.7], [2, 2], [1.3, 1.5], [0.6, 1.5], [1.4, 1.5], [2, 0.9], [1.6, 0.1], [0.7, 0], [0, 0.4]],
  '4': [[1.5, 0], [1.5, 3], [0, 1], [2, 1]],
  '5': [[2, 3], [0.2, 3], [0.1, 1.7], [1.3, 1.8], [2, 1.1], [1.6, 0.2], [0.6, 0], [0, 0.4]],
  '6': [[1.8, 2.7], [1, 3], [0.2, 2.3], [0, 1], [0.4, 0.1], [1.4, 0], [2, 0.7], [1.6, 1.5], [0.4, 1.5], [0, 1]],
  '7': [[0, 3], [2, 3], [0.7, 0]],
  '8': [[1, 1.5], [0.2, 2.1], [0.3, 2.8], [1, 3], [1.7, 2.8], [1.8, 2.1], [1, 1.5], [0.1, 0.9], [0.3, 0.1], [1, 0], [1.7, 0.1], [1.9, 0.9], [1, 1.5]],
  '9': [[2, 1.7], [1.4, 1.4], [0.4, 1.5], [0, 2.2], [0.4, 2.9], [1.4, 3], [2, 2.2], [2, 0.8], [1.3, 0], [0.4, 0.2]],
  '-': [[0.2, 1.5], [1.8, 1.5]],
  '+': [[1, 2.4], [1, 0.6], [1, 1.5], [0.2, 1.5], [1.8, 1.5]],
  '!': [[1, 3], [1, 0.9], [1, 0.2], [1, 0]],
  '.': [[0.9, 0.2], [1.1, 0.2], [1.1, 0], [0.9, 0], [0.9, 0.2]],
  ' ': [[0, 0], [2, 0]],
};

/**
 * Compile any ASCII text into a continuous 3D/4D XY vector audio wavetable.
 */
export function generateTextVector(text = 'PHOSPHOR', samples = 2048) {
  const clean = (text || 'XY').toUpperCase().slice(0, 16);
  const pts = [];
  const spacing = 2.7;
  const totalWidth = Math.max(1, clean.length * spacing - 0.7);
  const offsetX = -totalWidth * 0.5;

  for (let cIdx = 0; cIdx < clean.length; cIdx++) {
    const ch = clean[cIdx];
    const glyph = GLYPHS[ch] || GLYPHS[' '];
    const gx = offsetX + cIdx * spacing;

    for (let pIdx = 0; pIdx < glyph.length; pIdx++) {
      const [px, py] = glyph[pIdx];
      // Slight 3D depth arc across word
      const z = 0.35 * Math.sin(((gx + px) / totalWidth) * Math.PI);
      pts.push([gx + px, py - 1.5, z, 0]);
    }
  }

  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.88);
}

/**
 * Convert user-drawn 2D points [{x, y}] in [-1, 1] into a packed 4D wavetable.
 */
export function generateDrawnPath(points2d, samples = 1024, closed = true) {
  if (!points2d || points2d.length < 2) {
    return generateRoseStar(4, 1, samples);
  }
  const pts = points2d.map((p) => [p.x, p.y, 0, 0]);
  const buf = resamplePath4D(pts, samples, closed);
  return normalizeBuffer4D(buf, 0.85);
}

/**
 * Relativistic Black Hole Accretion Disk + Gravitational Lensing Photon Ring
 */
export function generateBlackHole(swirl = 3, rings = 5, samples = 2048) {
  const pts = [];
  const RINGS = Math.max(2, Math.round(rings));
  const SWIRL = Math.max(1, swirl);

  // Photon sphere & warped lensing halo
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * TAU;
    const warp = a < Math.PI ? 0.38 + 0.14 * Math.sin(a) : 0.34;
    pts.push([0.36 * Math.cos(a), warp * Math.sin(a), 0.12 * Math.sin(a * 2), 0]);
  }

  // Accretion disk spiral bands
  const spiralSteps = 280;
  for (let i = 0; i <= spiralSteps; i++) {
    const frac = i / spiralSteps;
    const angle = frac * TAU * RINGS;
    const radius = 0.38 + 0.56 * Math.pow(frac, 0.85);
    const tilt = 0.22 * Math.sin(angle * SWIRL * 0.25);
    pts.push([
      radius * Math.cos(angle),
      radius * 0.32 * Math.sin(angle) + tilt * 0.25,
      radius * Math.sin(angle),
      0,
    ]);
  }

  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.9);
}

/**
 * Koch Snowflake / 3D Crystalline Fractal Curve
 */
export function generateFractalCurve(order = 3, samples = 2048) {
  const depth = Math.max(1, Math.min(4, Math.round(order)));
  let pts = [
    [0, 0.85],
    [0.736, -0.425],
    [-0.736, -0.425],
    [0, 0.85],
  ];

  for (let d = 0; d < depth; d++) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const dx = (bx - ax) / 3;
      const dy = (by - ay) / 3;
      const p1 = [ax + dx, ay + dy];
      const p3 = [ax + 2 * dx, ay + 2 * dy];
      // Equilateral outward peak rotated -60 deg
      const cos60 = 0.5;
      const sin60 = Math.sqrt(3) / 2;
      const p2 = [
        p1[0] + dx * cos60 - dy * sin60,
        p1[1] + dx * sin60 + dy * cos60,
      ];
      next.push([ax, ay], p1, p2, p3);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }

  const pts4d = pts.map(([x, y], idx) => [
    x,
    y,
    0.26 * Math.sin((idx / pts.length) * TAU * 3),
    0,
  ]);
  const buf = resamplePath4D(pts4d, samples, false);
  return normalizeBuffer4D(buf, 0.88);
}
