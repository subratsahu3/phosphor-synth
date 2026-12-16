# Phosphor

[![CI](https://github.com/subratsahu3/phosphor-synth/actions/workflows/ci.yml/badge.svg)](https://github.com/subratsahu3/phosphor-synth/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/subratsahu3/phosphor-synth/actions/workflows/pages.yml/badge.svg)](https://github.com/subratsahu3/phosphor-synth/actions/workflows/pages.yml)
[![Latest Release](https://img.shields.io/github/v/release/subratsahu3/phosphor-synth)](https://github.com/subratsahu3/phosphor-synth/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live Web App:** https://subratsahu3.github.io/phosphor-synth/  
**Direct Pro Workbench:** https://subratsahu3.github.io/phosphor-synth/?edition=pro

Phosphor is a browser-based XY oscilloscope synthesizer and structural biology workbench. Stereo audio samples drive the electron beam directly (`Left = X`, `Right = Y`), so rotating a molecule, docking a ligand, or folding a waveform changes both what you see and what you hear.

---

## Normal Edition

Designed for sound synthesis, procedural geometry, and oscilloscope performance:

- **Procedural & Vector Sources**: 4D Tesseract (Eulerian 32-edge path), 3D Torus Knot, Lorenz Strange Attractor (real-time RK4), Black Hole accretion disk, Koch Fractal curve, Spirograph, Polar Rose, Double Helix, Vector Text compiler, Freehand Sketchpad, and SVG drag-and-drop import.
- **Harmonic & Rhythm Engine**: Mono/5th/Minor/Major/Sus4 chord modes, 16-step pattern sequencer and arpeggiator (`Sequence`, `Up`, `Down`, `Ping-pong`, `Random`), and playable QWERTY/mouse piano.
- **Signal Effects & Optics**: 3D/4D rotational kinematics, wavefolder, FM depth/ratio, bit quantizer, stereo cross-feedback echo, interactive XY scope warp, live dual time/FFT scope, and five phosphor palettes.
- **Export & Hardware**: Real-time lossless stereo WAV recording, 4-second WAV render, WebMIDI input, and URL/JSON patch sharing.

## Pro Edition

Extends the synthesizer with a dedicated structural biology and cheminformatics workbench (switchable anytime via the **Normal / Pro** toggle or `?edition=pro`):

- **Protein Engineering & Biotherapeutics**: Parse `.pdb` files or load built-in alpha-helix, antibody CDR loop, and kinase complexes. Inspect chain counts, atom counts, molecular mass (`kDa`), and mean hydropathy, and apply in-silico residue point mutations.
- **Molecular Docking**: Translate and rotate a ligand inside a kinase binding pocket with live van der Waals, H-bond, and steric clash scoring (`kcal/mol`), plus deterministic auto-docking to snap into the lowest-energy pose.
- **Cheminformatics**: Compile SMILES strings (Aspirin, Caffeine, Ibuprofen, Imatinib core, or custom input) into molecular descriptors (`Formula`, `MW`, `cLogP`, `TPSA`, `HBD/HBA`, Lipinski Rule-of-5) and 3D vector audio.
- **Cryo-EM Density Contours**: Model multi-shell volumetric density contours with adjustable resolution (`1.4–8.0 Å`), iso-threshold (`σ`), and macromolecular symmetry (`C1`, `C6`, `D7`, `Icosahedral`).

---

## Releases (Separate Normal & Pro Packages)

Each tagged release on the [Releases page](https://github.com/subratsahu3/phosphor-synth/releases) ships separate archives for each edition:

| Package | Default Mode | Contents |
| :--- | :--- | :--- |
| `phosphor-synth-normal-v*` | Normal | Core XY vector synthesizer, sequencer, dual scope, SVG/WAV export |
| `phosphor-synth-pro-v*` | Pro | Full Pro Structural Biology, Docking, Cheminformatics, and Cryo-EM workbench + synth |

## Local Quick Start

```bash
git clone https://github.com/subratsahu3/phosphor-synth.git
cd phosphor-synth
npm start
```

Open `http://127.0.0.1:4173` (or `http://127.0.0.1:4173/?edition=pro` for Pro mode).

## Verification

```bash
npm run check
```
