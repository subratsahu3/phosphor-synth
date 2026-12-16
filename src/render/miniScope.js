import { PHOSPHOR_THEMES } from './crtRenderer.js';

export class MiniScopeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  render(leftSamples, rightSamples, spectrumBins, theme = 'p11') {
    const canvas = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(200, Math.floor(canvas.clientWidth * dpr));
    const targetH = Math.max(70, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = this.ctx;
    const w = canvas.width;
    const h = canvas.height;
    const half = Math.floor(w * 0.5);
    const palette = PHOSPHOR_THEMES[theme] || PHOSPHOR_THEMES.p11;
    const [gr, gg, gb] = palette.glow.map((c) => Math.round(c * 255));

    ctx.fillStyle = '#05090d';
    ctx.fillRect(0, 0, w, h);

    // Center divider & midlines
    ctx.strokeStyle = 'rgba(130, 175, 200, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, h);
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(half, h * 0.5);
    ctx.stroke();

    // 1. Left/Right Time-Domain Traces
    if (leftSamples && rightSamples) {
      const count = Math.min(512, leftSamples.length);
      const drawTrace = (buf, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const x = (i / (count - 1)) * (half - 4) + 2;
          const y = h * 0.5 - buf[i] * (h * 0.42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawTrace(leftSamples, `rgba(${gr}, ${gg}, ${gb}, 0.92)`);
      drawTrace(rightSamples, 'rgba(255, 190, 90, 0.68)');
    }

    // 2. Right-half FFT Spectrum Bars
    const specX = half + 6;
    const specW = w - specX - 4;
    const barCount = 48;
    const barW = specW / barCount;

    if (spectrumBins && spectrumBins.length > 0) {
      for (let i = 0; i < barCount; i++) {
        // Log-ish bin spacing up to ~10kHz
        const binIdx = Math.min(
          spectrumBins.length - 1,
          Math.floor(Math.pow(i / barCount, 1.55) * (spectrumBins.length * 0.42))
        );
        const val = spectrumBins[binIdx] / 255;
        const barH = val * (h - 16);
        ctx.fillStyle = `rgba(${gr}, ${gg}, ${gb}, ${0.32 + val * 0.68})`;
        ctx.fillRect(specX + i * barW, h - 4 - barH, Math.max(1, barW - 1.5), barH);
      }
    } else if (leftSamples) {
      // Fallback energy bars when previewing before audio ignition
      for (let i = 0; i < barCount; i++) {
        const s = Math.abs(leftSamples[(i * 19) % leftSamples.length]);
        const barH = Math.min(1, s) * (h - 22) * 0.65;
        ctx.fillStyle = `rgba(${gr}, ${gg}, ${gb}, 0.35)`;
        ctx.fillRect(specX + i * barW, h - 4 - barH, Math.max(1, barW - 1.5), barH);
      }
    }

    // Labels
    ctx.fillStyle = 'rgba(175, 210, 220, 0.65)';
    ctx.font = `${Math.max(10, Math.round(10 * dpr))}px monospace`;
    ctx.fillText('L/R TIME', 8, 13 * dpr * 0.75);
    ctx.fillText('FFT SPECTRUM', specX + 2, 13 * dpr * 0.75);
  }
}
