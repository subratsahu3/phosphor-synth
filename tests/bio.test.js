import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createBuiltinComplex,
  mutateResidue,
  parsePdb,
  structureToWavetable,
  summarizeStructure,
} from '../src/bio/pdbParser.js';
import {
  autoDockPose,
  createDockingScene,
  dockingSceneToWavetable,
  scoreDockingPose,
} from '../src/bio/dockingEngine.js';
import {
  analyzeSmiles,
  SAMPLE_MOLECULES,
  smilesToWavetable,
} from '../src/bio/cheminformatics.js';
import { generateCryoEmMap } from '../src/bio/cryoEm.js';
import { resolveInitialEdition } from '../src/ui/editionConfig.js';

function assertValidWavetable(buf) {
  assert.ok(buf instanceof Float32Array);
  assert.ok(buf.length >= 4);
  for (let i = 0; i < buf.length; i++) {
    assert.ok(Number.isFinite(buf[i]), `Non-finite at ${i}`);
    assert.ok(Math.abs(buf[i]) <= 1.0, `Out of bounds at ${i}`);
  }
}

test('PDB parser handles builtin complexes, summaries, mutations, and wavetables', () => {
  for (const kind of ['helix', 'antibody', 'kinase']) {
    const pdb = createBuiltinComplex(kind);
    const atoms = parsePdb(pdb);
    assert.ok(atoms.length >= 25, `Expected atoms for ${kind}`);

    const summary = summarizeStructure(atoms);
    assert.ok(summary.residueCount >= 20);
    assert.ok(summary.massKda > 1.0);

    const firstKey = summary.residues[0].key;
    const mutated = mutateResidue(atoms, firstKey, 'TRP');
    assert.equal(mutated[0].resName, 'TRP');

    const wt = structureToWavetable(mutated, 1024);
    assertValidWavetable(wt);
    assert.equal(wt.length, 1024 * 4);
  }

  assert.deepEqual(parsePdb('INVALID TEXT'), []);
  assert.equal(structureToWavetable([], 512), null);
});

test('Docking engine scores poses and finds lower-energy auto-docked pose', () => {
  const { pocket, ligand } = createDockingScene();
  const base = scoreDockingPose(pocket, ligand, { dx: 0.45, dy: 0.45, dz: 0, rot: 0 });
  const auto = autoDockPose(pocket, ligand);

  assert.ok(Number.isFinite(base.affinityKcal));
  assert.ok(auto.result.affinityKcal <= base.affinityKcal);
  assert.ok(auto.result.hbonds >= 0);

  const wt = dockingSceneToWavetable(pocket, auto.result.movedLigand, 1024);
  assertValidWavetable(wt);
});

test('Cheminformatics calculates descriptors, Lipinski Ro5, and wavetables safely', () => {
  const aspirin = analyzeSmiles(SAMPLE_MOLECULES.aspirin.smiles);
  assert.ok(aspirin.mw > 150 && aspirin.mw < 210);
  assert.equal(aspirin.ro5Pass, true);
  assert.ok(aspirin.tpsa > 40);

  const wt = smilesToWavetable(SAMPLE_MOLECULES.caffeine.smiles, 512);
  assertValidWavetable(wt);

  const empty = analyzeSmiles('');
  assert.equal(empty.heavyAtoms, 0);
  assert.equal(smilesToWavetable('C', 512), null);
});

test('Cryo-EM map generator supports multiple symmetries and resolutions', () => {
  for (const symmetry of ['C1', 'C6', 'D7', 'Icosahedral']) {
    const wt = generateCryoEmMap({ resolutionAngstrom: 2.4, isoThreshold: 1.5, symmetry, samples: 1024 });
    assertValidWavetable(wt);
    assert.equal(wt.length, 1024 * 4);
  }
});

test('Edition resolver picks normal or pro cleanly', () => {
  assert.equal(resolveInitialEdition('?edition=pro', ''), 'pro');
  assert.equal(resolveInitialEdition('?edition=normal', ''), 'normal');
  assert.equal(resolveInitialEdition('', '#pro'), 'pro');
  assert.equal(resolveInitialEdition('', ''), 'normal');
});
