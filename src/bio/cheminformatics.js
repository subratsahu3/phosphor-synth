import { normalizeBuffer4D, resamplePath4D } from '../dsp/math3d.js';

/**
 * Cheminformatics SMILES Descriptor Engine & Lipinski Rule-of-5 Evaluator.
 */

export const SAMPLE_MOLECULES = {
  aspirin: { name: 'Aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
  caffeine: { name: 'Caffeine', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C' },
  ibuprofen: { name: 'Ibuprofen', smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1' },
  imatinib_core: { name: 'Imatinib Core', smiles: 'Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1' },
};

const ATOMIC_MASS = {
  C: 12.011, N: 14.007, O: 15.999, S: 32.06, P: 30.974,
  F: 18.998, Cl: 35.45, Br: 79.904, I: 126.90, B: 10.81,
};

const LOGP_CONTRIB = {
  C: 0.42, N: -0.68, O: -0.82, S: 0.55, P: 0.25,
  F: 0.22, Cl: 0.72, Br: 0.94, I: 1.25, B: 0.1,
};

export function analyzeSmiles(smiles) {
  const clean = (smiles || '').trim();
  const counts = { C: 0, N: 0, O: 0, S: 0, P: 0, F: 0, Cl: 0, Br: 0, I: 0, B: 0 };
  const atoms = [];
  let aromaticCount = 0;
  let ringClosures = 0;
  let branches = 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const two = clean.slice(i, i + 2);
    if (two === 'Cl' || two === 'Br') {
      counts[two]++;
      atoms.push(two);
      i++;
      continue;
    }
    const upper = ch.toUpperCase();
    if (upper in counts && /[a-zA-Z]/.test(ch)) {
      counts[upper]++;
      if (ch !== upper) aromaticCount++;
      atoms.push(upper);
    } else if (/[0-9]/.test(ch)) {
      ringClosures++;
    } else if (ch === '(') {
      branches++;
    }
  }

  const heavyAtoms = atoms.length;
  // Estimate implicit hydrogens roughly from valence minus degree/aromaticity
  const estH = Math.max(0, Math.round(counts.C * 1.15 + counts.N * 0.7 + counts.O * 0.5 - aromaticCount * 0.35));
  let mw = estH * 1.008;
  let logP = 0;
  for (const [el, n] of Object.entries(counts)) {
    mw += n * (ATOMIC_MASS[el] || 12);
    logP += n * (LOGP_CONTRIB[el] || 0);
  }
  logP -= aromaticCount * 0.08;

  // Heuristic HBD / HBA / TPSA
  const hba = counts.N + counts.O;
  const hbd = Math.max(0, Math.round(counts.O * 0.45 + counts.N * 0.4));
  const tpsa = Number((counts.N * 12.9 + counts.O * 20.2).toFixed(1));
  const rotatableBonds = Math.max(0, Math.floor((heavyAtoms - aromaticCount) * 0.35 + branches * 0.5));

  const violations = [
    mw > 500,
    logP > 5,
    hbd > 5,
    hba > 10,
  ].filter(Boolean).length;

  const formulaParts = ['C', 'H', 'N', 'O', 'S', 'F', 'Cl', 'Br']
    .map((el) => {
      const n = el === 'H' ? estH : counts[el] || 0;
      if (n <= 0) return '';
      return n === 1 ? el : `${el}${n}`;
    })
    .filter(Boolean)
    .join('');

  return {
    smiles: clean,
    formula: formulaParts || 'N/A',
    heavyAtoms,
    mw: Number(mw.toFixed(2)),
    logP: Number(logP.toFixed(2)),
    hbd,
    hba,
    tpsa,
    rotatableBonds,
    rings: Math.floor(ringClosures / 2),
    ro5Pass: violations <= 1,
    ro5Violations: violations,
    atoms,
  };
}

export function smilesToWavetable(smiles, samples = 1536) {
  const info = analyzeSmiles(smiles);
  if (info.atoms.length < 2) return null;

  const pts = [];
  let x = 0, y = 0, z = 0;
  let angle = 0;
  const step = 0.55;

  for (let i = 0; i < info.atoms.length; i++) {
    const el = info.atoms[i];
    const turn = el === 'O' || el === 'N' ? 1.047 : el === 'C' ? 0.523 : 0.785;
    angle += turn * (i % 2 === 0 ? 1 : -0.65);
    x += Math.cos(angle) * step;
    y += Math.sin(angle) * step;
    z = 0.35 * Math.sin(i * 0.85);
    pts.push([x, y, z, 0]);
  }

  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.86);
}
