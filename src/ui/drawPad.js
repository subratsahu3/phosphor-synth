export class DrawPad {
  constructor(canvas, onStrokeComplete) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onStrokeComplete = onStrokeComplete;
    this.points = [];
    this.drawing = false;

    this._bindEvents();
    this.clear();
  }

  _getNormalizedPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    return {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
  }

  _bindEvents() {
    const start = (e) => {
      e.preventDefault();
      this.drawing = true;
      this.points = [this._getNormalizedPoint(e)];
      this.redraw();
    };

    const move = (e) => {
      if (!this.drawing) return;
      e.preventDefault();
      const pt = this._getNormalizedPoint(e);
      const last = this.points[this.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.025) {
        this.points.push(pt);
        this.redraw();
        if (this.points.length >= 4 && this.onStrokeComplete) {
          this.onStrokeComplete(this.points, false);
        }
      }
    };

    const end = () => {
      if (!this.drawing) return;
      this.drawing = false;
      if (this.points.length >= 3 && this.onStrokeComplete) {
        this.onStrokeComplete(this.points, true);
      }
    };

    this.canvas.addEventListener('pointerdown', start);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  }

  clear() {
    this.points = [];
    this.redraw();
  }

  redraw() {
    const { width: w, height: h } = this.canvas;
    const ctx = this.ctx;
    ctx.fillStyle = '#070c10';
    ctx.fillRect(0, 0, w, h);

    // Subtle crosshair
    ctx.strokeStyle = 'rgba(70, 220, 140, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (this.points.length < 2) {
      ctx.fillStyle = 'rgba(150, 190, 175, 0.45)';
      ctx.font = '12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('DRAW ANY SHAPE TO SONIFY', w / 2, h / 2 - 8);
      return;
    }

    ctx.strokeStyle = '#47ff9c';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < this.points.length; i++) {
      const px = (this.points[i].x * 0.5 + 0.5) * w;
      const py = (-this.points[i].y * 0.5 + 0.5) * h;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}
