import { normalizeBuffer4D, resamplePath4D } from '../dsp/math3d.js';

/**
 * Cryo-EM Density Map Iso-Contour & Macromolecular Symmetry Generator.
 */

const SYMMETRY_FOLDS = {
  C1: 1,
  C6: 6,
  D7: 7,
  Icosahedral: 12,
};

export function generateCryoEmMap({
  resolutionAngstrom = 2.8,
  isoThreshold = 1.6,
  symmetry = 'C6',
  samples = 2048,
} = {}) {
  const res = Math.max(1.2, Math.min(10.0, Number(resolutionAngstrom) || 2.8));
  const iso = Math.max(0.4, Math.min(4.0, Number(isoThreshold) || 1.6));
  const folds = SYMMETRY_FOLDS[symmetry] || 6;

  // Higher resolution (smaller Angstrom) -> sharper high-frequency contour harmonics
  const detailFreq = Math.round(14 - res * 1.1);
  const shellCount = symmetry === 'Icosahedral' ? 4 : 3;
  const pts = [];

  for (let s = 0; s < shellCount; s++) {
    const baseR = (0.95 - s * 0.22) / (0.65 + iso * 0.25);
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const densityMod =
        0.14 * Math.cos(folds * t) +
        (0.08 / (res * 0.45)) * Math.sin(detailFreq * t + s);
      const r = baseR + densityMod;
      const z = 0.32 * Math.sin(folds * t * 0.5 + s * 1.2);
      pts.push([r * Math.cos(t), r * Math.sin(t), z, 0]);
    }
  }

  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.9);
}
