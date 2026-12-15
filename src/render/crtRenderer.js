/**
 * Real-Time WebGL2 Phosphor CRT Vector Renderer
 * Simulates electron-beam dwell intensity, ping-pong phosphor decay,
 * additive beam bloom, and CRT phosphor color profiles.
 */

export const PHOSPHOR_THEMES = {
  p31: { name: 'P31 Green', core: [0.65, 1.0, 0.72], glow: [0.08, 0.92, 0.36] },
  p11: { name: 'P11 Cyan', core: [0.75, 0.96, 1.0], glow: [0.08, 0.72, 1.0] },
  amber: { name: 'P3 Amber', core: [1.0, 0.9, 0.55], glow: [1.0, 0.5, 0.05] },
  uv: { name: 'Ultraviolet', core: [0.95, 0.75, 1.0], glow: [0.62, 0.16, 1.0] },
  crimson: { name: 'Laser Red', core: [1.0, 0.72, 0.72], glow: [1.0, 0.12, 0.22] },
};

const QUAD_VS = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const DECAY_FS = `#version 300 es
precision highp float;
uniform sampler2D u_prev;
uniform float u_decay;
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_prev, v_uv);
  fragColor = c * u_decay;
}`;

// Instanced capsule segment vertex shader
const BEAM_VS = `#version 300 es
precision highp float;
in vec2 a_corner;   // (-1..1, 0..1) unit quad
in vec2 a_p0;       // segment start [-1..1]
in vec2 a_p1;       // segment end [-1..1]

uniform float u_thickness;
uniform float u_brightness;
uniform float u_aspect;

out vec2 v_local;
out float v_segLen;
out float v_intensity;

void main() {
  vec2 d = a_p1 - a_p0;
  float len = length(d);
  vec2 dir = len > 1e-6 ? d / len : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);

  float pad = u_thickness * 1.4;
  vec2 along = mix(-pad, len + pad, a_corner.y) * dir;
  vec2 across = a_corner.x * pad * perp;

  vec2 pos = a_p0 + along + across;
  pos.x /= u_aspect;

  v_local = vec2(a_corner.x * pad, mix(-pad, len + pad, a_corner.y));
  v_segLen = len;
  // Electron beam dwell: slower beam = brighter phosphor excitation
  v_intensity = u_brightness / (0.025 + len * 16.0);

  gl_Position = vec4(pos, 0.0, 1.0);
}`;

const BEAM_FS = `#version 300 es
precision highp float;
uniform float u_thickness;
in vec2 v_local;
in float v_segLen;
in float v_intensity;
out vec4 fragColor;

void main() {
  float clampedY = clamp(v_local.y, 0.0, v_segLen);
  float dist = length(vec2(v_local.x, v_local.y - clampedY));
  float norm = dist / max(1e-5, u_thickness);
  float core = exp(-norm * norm * 3.8);
  float halo = exp(-norm * 1.35) * 0.35;
  float energy = (core + halo) * v_intensity;
  fragColor = vec4(energy, energy * 0.55, 0.0, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform vec3 u_coreColor;
uniform vec3 u_glowColor;
uniform float u_bloom;
uniform float u_graticule;
uniform float u_aspect;
in vec2 v_uv;
out vec4 fragColor;

void main() {
  // Subtle CRT barrel warp
  vec2 centered = v_uv * 2.0 - 1.0;
  float r2 = dot(centered, centered);
  vec2 uv = v_uv + centered * (r2 * 0.022);

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.01, 0.015, 0.02, 1.0);
    return;
  }

  float raw = texture(u_tex, uv).r;

  // 9-tap radial bloom
  float blur = 0.0;
  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      vec2 off = vec2(float(x), float(y)) * u_texel * 3.2;
      blur += texture(u_tex, clamp(uv + off, 0.0, 1.0)).r;
    }
  }
  blur /= 25.0;

  vec3 col = u_glowColor * (raw * 1.15 + blur * u_bloom * 1.85);
  col += u_coreColor * smoothstep(0.35, 1.5, raw) * 0.95;

  // Calibrated CRT graticule
  if (u_graticule > 0.01) {
    vec2 g = vec2(centered.x * u_aspect, centered.y);
    float gridX = smoothstep(0.008, 0.0, abs(fract(g.x * 4.0 + 0.5) - 0.5) / 4.0);
    float gridY = smoothstep(0.008, 0.0, abs(fract(g.y * 4.0 + 0.5) - 0.5) / 4.0);
    float axis = max(smoothstep(0.004, 0.0, abs(g.x)), smoothstep(0.004, 0.0, abs(g.y)));
    float ring = smoothstep(0.004, 0.0, abs(length(g) - 0.85));
    float grat = max(max(gridX, gridY) * 0.35, max(axis * 0.65, ring * 0.45));
    col += u_glowColor * grat * 0.16 * u_graticule;
  }

  // Scanlines + vignette
  float scan = 0.94 + 0.06 * sin(uv.y * 620.0);
  float vig = 1.0 - r2 * 0.24;
  col = (col + vec3(0.008, 0.014, 0.018)) * scan * vig;

  // Tone-map
  col = 1.0 - exp(-col * 1.35);
  fragColor = vec4(col, 1.0);
}`;

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${info}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

export class PhosphorCrtRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.theme = 'p31';
    this.persistence = 0.82;
    this.thickness = 0.011;
    this.brightness = 0.38;
    this.bloom = 0.85;
    this.graticule = 1.0;

    this.gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });

    this.maxSegments = 2048;
    this.instancePoints = new Float32Array((this.maxSegments + 1) * 2);

    if (this.gl) {
      this._initGL();
    } else {
      this.ctx2d = canvas.getContext('2d');
    }
  }

  _initGL() {
    const gl = this.gl;
    this.extFloat = gl.getExtension('EXT_color_buffer_float');
    this.extLinear = gl.getExtension('OES_texture_float_linear');

    this.decayProg = createProgram(gl, QUAD_VS, DECAY_FS);
    this.beamProg = createProgram(gl, BEAM_VS, BEAM_FS);
    this.compProg = createProgram(gl, QUAD_VS, COMPOSITE_FS);

    // Fullscreen quad VAO
    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Instanced beam VAO
    this.beamVao = gl.createVertexArray();
    gl.bindVertexArray(this.beamVao);

    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, 0,  1, 0,  -1, 1,
      -1, 1,  1, 0,   1, 1,
    ]), gl.STATIC_DRAW);
    const cornerLoc = gl.getAttribLocation(this.beamProg, 'a_corner');
    gl.enableVertexAttribArray(cornerLoc);
    gl.vertexAttribPointer(cornerLoc, 2, gl.FLOAT, false, 0, 0);

    this.pointsBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointsBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instancePoints.byteLength, gl.DYNAMIC_DRAW);

    const p0Loc = gl.getAttribLocation(this.beamProg, 'a_p0');
    const p1Loc = gl.getAttribLocation(this.beamProg, 'a_p1');
    gl.enableVertexAttribArray(p0Loc);
    gl.vertexAttribPointer(p0Loc, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(p0Loc, 1);

    gl.enableVertexAttribArray(p1Loc);
    gl.vertexAttribPointer(p1Loc, 2, gl.FLOAT, false, 8, 8);
    gl.vertexAttribDivisor(p1Loc, 1);

    gl.bindVertexArray(null);

    this.fbos = [null, null];
    this.fboTex = [null, null];
    this.fboIndex = 0;
    this.fbWidth = 0;
    this.fbHeight = 0;
  }

  _ensureFBOs(width, height) {
    const gl = this.gl;
    if (this.fbWidth === width && this.fbHeight === height) return;
    this.fbWidth = width;
    this.fbHeight = height;

    const internalFmt = this.extFloat ? gl.RGBA16F : gl.RGBA8;
    const type = this.extFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const filter = (!this.extFloat || this.extLinear) ? gl.LINEAR : gl.NEAREST;

    for (let i = 0; i < 2; i++) {
      if (this.fboTex[i]) gl.deleteTexture(this.fboTex[i]);
      if (this.fbos[i]) gl.deleteFramebuffer(this.fbos[i]);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, width, height, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      this.fboTex[i] = tex;
      this.fbos[i] = fbo;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(2, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.gl) {
      this._ensureFBOs(w, h);
    }
  }

  render(leftSamples, rightSamples) {
    this.resize();
    if (!this.gl) {
      this._renderFallback2D(leftSamples, rightSamples);
      return;
    }

    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const aspect = w / Math.max(1, h);

    const prevIdx = this.fboIndex;
    const currIdx = 1 - prevIdx;
    this.fboIndex = currIdx;

    // 1. Decay previous phosphor frame into current FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[currIdx]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(this.decayProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex[prevIdx]);
    gl.uniform1i(gl.getUniformLocation(this.decayProg, 'u_prev'), 0);
    gl.uniform1f(gl.getUniformLocation(this.decayProg, 'u_decay'), this.persistence);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Draw electron beam segments additively
    const count = Math.min(this.maxSegments + 1, leftSamples.length, rightSamples.length);
    if (count >= 2) {
      for (let i = 0; i < count; i++) {
        this.instancePoints[i * 2] = leftSamples[i];
        this.instancePoints[i * 2 + 1] = rightSamples[i];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointsBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instancePoints.subarray(0, count * 2));

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.beamProg);
      gl.uniform1f(gl.getUniformLocation(this.beamProg, 'u_thickness'), this.thickness);
      gl.uniform1f(gl.getUniformLocation(this.beamProg, 'u_brightness'), this.brightness);
      gl.uniform1f(gl.getUniformLocation(this.beamProg, 'u_aspect'), aspect);
      gl.bindVertexArray(this.beamVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count - 1);
    }

    // 3. Composite bloom + graticule + phosphor color to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex[currIdx]);

    const palette = PHOSPHOR_THEMES[this.theme] || PHOSPHOR_THEMES.p31;
    gl.uniform1i(gl.getUniformLocation(this.compProg, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(this.compProg, 'u_texel'), 1 / w, 1 / h);
    gl.uniform3fv(gl.getUniformLocation(this.compProg, 'u_coreColor'), palette.core);
    gl.uniform3fv(gl.getUniformLocation(this.compProg, 'u_glowColor'), palette.glow);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'u_bloom'), this.bloom);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'u_graticule'), this.graticule);
    gl.uniform1f(gl.getUniformLocation(this.compProg, 'u_aspect'), aspect);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  _renderFallback2D(leftSamples, rightSamples) {
    const ctx = this.ctx2d;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.fillStyle = `rgba(4, 8, 10, ${1 - this.persistence * 0.7})`;
    ctx.fillRect(0, 0, w, h);

    const scale = Math.min(w, h) * 0.44;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.strokeStyle = '#3eff88';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    const count = Math.min(leftSamples.length, rightSamples.length);
    for (let i = 0; i < count; i++) {
      const px = cx + leftSamples[i] * scale;
      const py = cy - rightSamples[i] * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}
