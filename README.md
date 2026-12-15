# PHOSPHOR // XY Vector Audio Synthesizer

[![CI](https://github.com/subratsahu3/phosphor-synth/actions/workflows/ci.yml/badge.svg)](https://github.com/subratsahu3/phosphor-synth/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/subratsahu3/phosphor-synth/actions/workflows/pages.yml/badge.svg)](https://github.com/subratsahu3/phosphor-synth/actions/workflows/pages.yml)
[![Latest Release](https://img.shields.io/github/v/release/subratsahu3/phosphor-synth)](https://github.com/subratsahu3/phosphor-synth/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live 24/7 Web App:** https://subratsahu3.github.io/phosphor-synth/

Real-time **XY Oscilloscope Music Synthesizer** & **WebGL2 Phosphor CRT Simulator**.

Every audio sample sent to the stereo channels directly drives the electron beam (`Left = X`, `Right = Y`). Rotating 3D/4D objects, folding waveforms, or adding stereo delay simultaneously transforms both the sound timbre and the live phosphor geometry.

## Features

- **8 Vector & Chaos Audio Sources**:
  - **4D Tesseract** — Exact Eulerian circuit across all 32 edges rotated in 4D `(XW, YW, ZW)` space and projected to stereo audio.
  - **3D `(p, q)` Torus Knot**
  - **Lorenz Strange Attractor** — Real-time RK4 differential equation solver scaled by musical pitch.
  - **Spirograph / Harmonograph**
  - **Harmonic Polar Rose**
  - **3D Double Helix**
  - **Vector Text Compiler** — Compiles typed text into continuous stereo audio strokes.
  - **Freehand XY Sketchpad** — Draw any shape and immediately play it on the keyboard.
- **Geometry-Warping DSP Chain**:
  - 3D/4D rotational kinematics
  - Trigonometric Wavefolder
  - Phase & Radial FM Warp
  - Spatial Bit Quantizer
  - Cross-Feedback Stereo Echo
- **WebGL2 Phosphor CRT Engine**:
  - Velocity-attenuated electron beam capsules (slower beam dwell burns brighter)
  - Ping-pong FBO phosphor persistence decay
  - 9-tap radial bloom, calibrated graticule, and 5 phosphor profiles (`P11 Cyan`, `P31 Green`, `Amber`, `UV`, `Laser`)
- **Playable Keyboard & Real `.WAV` Export**:
  - Playable QWERTY (`A-K`, `W E T Y U`, `Z/X` octave shift) & mouse piano
  - Offline 16-bit 48kHz stereo RIFF/WAVE `.wav` export compatible with hardware oscilloscopes

## Local Quick Start

```bash
git clone https://github.com/subratsahu3/phosphor-synth.git
cd phosphor-synth
npm start
```

Open `http://127.0.0.1:4173` in a modern browser and click **IGNITE AUDIO** (or press `A`–`K` on your keyboard).

## Verification

```bash
npm run check
```
