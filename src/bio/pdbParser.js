import { normalizeBuffer4D, resamplePath4D } from '../dsp/math3d.js';

/**
 * Protein Data Bank (.pdb) parser, biotherapeutic sequence/mutation analyzer,
 * and 3D backbone-to-wavetable compiler.
 */

const RESIDUE_MASS = {
  ALA: 71.08, ARG: 156.19, ASN: 114.10, ASP: 115.09, CYS: 103.14,
  GLN: 128.13, GLU: 129.12, GLY: 57.05, HIS: 137.14, ILE: 113.16,
  LEU: 113.16, LYS: 128.17, MET: 131.19, PHE: 147.18, PRO: 97.12,
  SER: 87.08, THR: 101.11, TRP: 186.21, TYR: 163.18, VAL: 99.13,
};

const RESIDUE_HYDROPATHY = {
  ILE: 4.5, VAL: 4.2, LEU: 3.8, PHE: 2.8, CYS: 2.5, MET: 1.9, ALA: 1.8,
  GLY: -0.4, THR: -0.7, SER: -0.8, TRP: -0.9, TYR: -1.3, PRO: -1.6,
  HIS: -3.2, GLU: -3.5, GLN: -3.5, ASP: -3.5, ASN: -3.5, LYS: -3.9, ARG: -4.5,
};

export function parsePdb(pdbText) {
  const atoms = [];
  const lines = (pdbText || '').split(/\r?\n/);

  for (const line of lines) {
    const rec = line.slice(0, 6).trim();
    if (rec !== 'ATOM' && rec !== 'HETATM') continue;

    const serial = parseInt(line.slice(6, 11).trim(), 10) || atoms.length + 1;
    const name = line.slice(12, 16).trim() || 'CA';
    const resName = line.slice(17, 20).trim() || 'ALA';
    const chain = line.slice(21, 22).trim() || 'A';
    const resSeq = parseInt(line.slice(22, 26).trim(), 10) || 1;
    const x = parseFloat(line.slice(30, 38).trim());
    const y = parseFloat(line.slice(38, 46).trim());
    const z = parseFloat(line.slice(46, 54).trim());
    const bFactor = parseFloat(line.slice(60, 66).trim()) || 20.0;

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    atoms.push({ rec, serial, name, resName, chain, resSeq, x, y, z, bFactor });
  }

  return atoms;
}

export function summarizeStructure(atoms) {
  const chains = new Set();
  const residues = new Map();
  let massDa = 0;
  let hydroSum = 0;

  for (const a of atoms) {
    chains.add(a.chain);
    if (a.rec === 'ATOM') {
      const key = `${a.chain}:${a.resSeq}`;
      if (!residues.has(key)) {
        residues.set(key, a.resName);
        massDa += RESIDUE_MASS[a.resName] || 110;
        hydroSum += RESIDUE_HYDROPATHY[a.resName] ?? 0;
      }
    }
  }

  const resList = Array.from(residues.entries()).map(([key, resName]) => ({ key, resName }));
  return {
    atomCount: atoms.length,
    chainCount: chains.size,
    residueCount: resList.length,
    massKda: Number((massDa / 1000).toFixed(2)),
    meanHydropathy: resList.length > 0 ? Number((hydroSum / resList.length).toFixed(2)) : 0,
    residues: resList,
  };
}

/**
 * Mutate a residue in-silico and perturb local backbone coordinates by side-chain volume delta.
 */
export function mutateResidue(atoms, targetKey, newResName) {
  const cleanRes = (newResName || 'TRP').toUpperCase().slice(0, 3);
  const oldHydro = RESIDUE_HYDROPATHY[atoms.find((a) => `${a.chain}:${a.resSeq}` === targetKey)?.resName] ?? 0;
  const newHydro = RESIDUE_HYDROPATHY[cleanRes] ?? 0;
  const delta = (newHydro - oldHydro) * 0.14;

  return atoms.map((a) => {
    const key = `${a.chain}:${a.resSeq}`;
    if (key !== targetKey) return a;
    return {
      ...a,
      resName: cleanRes,
      x: a.x + delta,
      y: a.y - delta * 0.6,
      z: a.z + delta * 0.8,
    };
  });
}

export function structureToWavetable(atoms, samples = 2048) {
  if (!atoms || atoms.length < 2) return null;
  const caAtoms = atoms.filter((a) => a.name === 'CA' || a.rec === 'HETATM');
  const source = caAtoms.length >= 4 ? caAtoms : atoms;
  const pts = source.map((a) => [a.x, a.y, a.z, 0]);
  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.88);
}

/**
 * Built-in curated biotherapeutic & structural biology complexes.
 */
export function createBuiltinComplex(kind = 'helix') {
  const lines = [];
  let serial = 1;
  const pushAtom = (rec, name, res, chain, seq, x, y, z, b = 22) => {
    const line =
      rec.padEnd(6, ' ') +
      String(serial++).padStart(5, ' ') +
      ' ' +
      name.padEnd(4, ' ') +
      ' ' +
      res.padEnd(3, ' ') +
      ' ' +
      chain +
      String(seq).padStart(4, ' ') +
      '    ' +
      x.toFixed(3).padStart(8, ' ') +
      y.toFixed(3).padStart(8, ' ') +
      z.toFixed(3).padStart(8, ' ') +
      '  1.00' +
      b.toFixed(2).padStart(6, ' ');
    lines.push(line);
  };

  if (kind === 'antibody') {
    // Antibody Fab CDR-H3 hypervariable loop + beta-sandwich fold
    for (let i = 0; i < 36; i++) {
      const t = (i / 36) * Math.PI * 2;
      const x = 10 * Math.cos(t) + 2.2 * Math.cos(3 * t);
      const y = 8 * Math.sin(t) + 3.5 * Math.sin(2 * t);
      const z = 4.2 * Math.sin(4 * t);
      const res = ['TYR', 'SER', 'GLY', 'TRP', 'ASP', 'ARG'][i % 6];
      pushAtom('ATOM', 'CA', res, i < 18 ? 'H' : 'L', i + 1, x, y, z);
    }
  } else if (kind === 'kinase') {
    // Kinase ATP binding cleft (chain A) + docked inhibitor (HETATM chain B)
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 1.65 - 0.8;
      const r = 9.5 + 1.8 * Math.sin(i * 0.9);
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      const z = 3.2 * Math.cos(i * 0.5);
      const res = ['LYS', 'GLU', 'ASP', 'PHE', 'GLY', 'VAL', 'ALA'][i % 7];
      pushAtom('ATOM', 'CA', res, 'A', i + 1, x, y, z);
    }
    const ligPts = [[-2, -1, 0], [0, -1.8, 0.4], [2.1, -0.8, 0.2], [1.8, 1.4, -0.3], [-0.4, 1.9, -0.2], [-2.2, 0.9, 0.1]];
    ligPts.forEach(([x, y, z], idx) => pushAtom('HETATM', `C${idx + 1}`, 'LIG', 'B', 201, x, y, z, 15));
  } else {
    // Coiled-coil alpha-helix bundle
    for (let i = 0; i < 32; i++) {
      const a = i * 1.74; // ~100 deg per residue (alpha helix)
      const x = 2.3 * Math.cos(a);
      const y = (i - 16) * 1.5;
      const z = 2.3 * Math.sin(a);
      const res = ['ALA', 'LEU', 'GLU', 'LYS', 'ILE', 'GLN'][i % 6];
      pushAtom('ATOM', 'CA', res, 'A', i + 1, x, y, z);
    }
  }

  return lines.join('\n');
}
