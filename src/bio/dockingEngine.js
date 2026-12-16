import { normalizeBuffer4D, resamplePath4D } from '../dsp/math3d.js';

/**
 * Ligand-Receptor Molecular Docking Scorer & Pose Optimizer.
 * Evaluates Lennard-Jones van der Waals + H-bond proxy + steric clash penalties.
 */

export function createDockingScene() {
  // Curved kinase-like pocket (receptor residues)
  const pocket = [
    { name: 'LYS72', role: 'donor', x: -0.58, y: 0.34, z: 0.18 },
    { name: 'GLU91', role: 'acceptor', x: -0.42, y: -0.44, z: -0.12 },
    { name: 'MET146', role: 'hydrophobic', x: 0.15, y: 0.56, z: -0.2 },
    { name: 'ASP184', role: 'acceptor', x: 0.54, y: 0.26, z: 0.14 },
    { name: 'PHE185', role: 'hydrophobic', x: 0.48, y: -0.38, z: 0.22 },
    { name: 'VAL57', role: 'hydrophobic', x: 0.0, y: -0.58, z: 0.05 },
  ];

  // Small-molecule aromatic-amide ligand scaffold
  const ligand = [
    { name: 'N1', role: 'donor', x: -0.24, y: 0.08, z: 0.0 },
    { name: 'C2', role: 'hydrophobic', x: -0.06, y: 0.22, z: 0.04 },
    { name: 'O3', role: 'acceptor', x: 0.14, y: 0.18, z: -0.02 },
    { name: 'C4', role: 'hydrophobic', x: 0.24, y: -0.04, z: 0.03 },
    { name: 'C5', role: 'hydrophobic', x: 0.08, y: -0.22, z: -0.03 },
    { name: 'N6', role: 'donor', x: -0.14, y: -0.16, z: 0.02 },
  ];

  return { pocket, ligand };
}

export function transformLigand(ligand, pose = { dx: 0, dy: 0, dz: 0, rot: 0 }) {
  const c = Math.cos(pose.rot || 0);
  const s = Math.sin(pose.rot || 0);
  return ligand.map((atom) => ({
    ...atom,
    x: atom.x * c - atom.y * s + (pose.dx || 0),
    y: atom.x * s + atom.y * c + (pose.dy || 0),
    z: atom.z + (pose.dz || 0),
  }));
}

export function scoreDockingPose(pocket, ligand, pose) {
  const moved = transformLigand(ligand, pose);
  let vdw = 0;
  let hbonds = 0;
  let clashes = 0;
  const optimalDist = 0.42;

  for (const la of moved) {
    for (const ra of pocket) {
      const dist = Math.max(0.08, Math.hypot(la.x - ra.x, la.y - ra.y, la.z - ra.z));
      if (dist < 0.22) {
        clashes++;
        vdw += 3.5 * Math.pow(0.22 / dist, 2);
      } else {
        const ratio = optimalDist / dist;
        const r6 = Math.pow(ratio, 6);
        const r12 = r6 * r6;
        vdw += 0.35 * (r12 - 2 * r6);
      }

      const complementary =
        (la.role === 'donor' && ra.role === 'acceptor') ||
        (la.role === 'acceptor' && ra.role === 'donor');
      if (complementary && dist >= 0.22 && dist <= 0.58) {
        hbonds++;
      }
    }
  }

  const affinityKcal = Number((vdw - hbonds * 1.45 - 2.1).toFixed(2));
  return {
    affinityKcal: Math.max(-14.5, Math.min(25, affinityKcal)),
    hbonds,
    clashes,
    movedLigand: moved,
  };
}

export function autoDockPose(pocket, ligand) {
  let bestPose = { dx: 0, dy: 0, dz: 0, rot: 0 };
  let bestScore = Infinity;

  for (let dx = -0.35; dx <= 0.35; dx += 0.0875) {
    for (let dy = -0.35; dy <= 0.35; dy += 0.0875) {
      for (let rot = 0; rot < Math.PI * 2; rot += Math.PI / 6) {
        const pose = { dx, dy, dz: 0, rot };
        const res = scoreDockingPose(pocket, ligand, pose);
        if (res.affinityKcal < bestScore) {
          bestScore = res.affinityKcal;
          bestPose = pose;
        }
      }
    }
  }

  return {
    pose: {
      dx: Number(bestPose.dx.toFixed(3)),
      dy: Number(bestPose.dy.toFixed(3)),
      dz: 0,
      rot: Number(bestPose.rot.toFixed(3)),
    },
    result: scoreDockingPose(pocket, ligand, bestPose),
  };
}

export function dockingSceneToWavetable(pocket, movedLigand, samples = 2048) {
  const pts = [];
  for (const a of pocket) {
    pts.push([a.x, a.y, a.z, 0]);
  }
  if (pocket.length > 0) pts.push([pocket[0].x, pocket[0].y, pocket[0].z, 0]);

  for (const a of movedLigand) {
    pts.push([a.x, a.y, a.z, 0]);
  }
  if (movedLigand.length > 0) pts.push([movedLigand[0].x, movedLigand[0].y, movedLigand[0].z, 0]);

  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.88);
}
