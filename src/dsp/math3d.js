/**
 * 3D / 4D vector math, rotation, perspective projection, and polyline resampling.
 */

export function rotate4DAndProject(x, y, z, w, angles, cameraDist = 2.6, wDist = 2.4) {
  const { rx = 0, ry = 0, rz = 0, xw = 0, yw = 0, zw = 0 } = angles;

  // 4D plane rotations (XW, YW, ZW)
  if (xw !== 0) {
    const c = Math.cos(xw);
    const s = Math.sin(xw);
    const nx = x * c - w * s;
    const nw = x * s + w * c;
    x = nx;
    w = nw;
  }
  if (yw !== 0) {
    const c = Math.cos(yw);
    const s = Math.sin(yw);
    const ny = y * c - w * s;
    const nw = y * s + w * c;
    y = ny;
    w = nw;
  }
  if (zw !== 0) {
    const c = Math.cos(zw);
    const s = Math.sin(zw);
    const nz = z * c - w * s;
    const nw = z * s + w * c;
    z = nz;
    w = nw;
  }

  // 4D -> 3D perspective projection
  if (w !== 0 || xw !== 0 || yw !== 0 || zw !== 0) {
    const wFactor = wDist / Math.max(0.45, wDist - w);
    x *= wFactor;
    y *= wFactor;
    z *= wFactor;
  }

  // 3D rotations (X, Y, Z)
  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }

  // 3D -> 2D perspective projection
  const zFactor = cameraDist / Math.max(0.55, cameraDist - z);
  return [x * zFactor * 0.68, y * zFactor * 0.68];
}

/**
 * Uniform arc-length resampling of a 2D/3D/4D point sequence into
 * packed Float32Array [x0,y0,z0,w0, x1,y1,z1,w1, ...] of `targetSamples`.
 */
export function resamplePath4D(points, targetSamples = 1024, closed = true) {
  const out = new Float32Array(targetSamples * 4);
  if (!points || points.length === 0) return out;
  if (points.length === 1) {
    const p = points[0];
    for (let i = 0; i < targetSamples; i++) {
      out[i * 4] = p[0] || 0;
      out[i * 4 + 1] = p[1] || 0;
      out[i * 4 + 2] = p[2] || 0;
      out[i * 4 + 3] = p[3] || 0;
    }
    return out;
  }

  const pts = closed ? [...points, points[0]] : points;
  const segCount = pts.length - 1;
  const cumLen = new Float64Array(pts.length);
  let totalLen = 0;

  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = (b[0] || 0) - (a[0] || 0);
    const dy = (b[1] || 0) - (a[1] || 0);
    const dz = (b[2] || 0) - (a[2] || 0);
    const dw = (b[3] || 0) - (a[3] || 0);
    const dist = Math.hypot(dx, dy, dz, dw);
    totalLen += dist;
    cumLen[i + 1] = totalLen;
  }

  if (totalLen < 1e-9) {
    const p = pts[0];
    for (let i = 0; i < targetSamples; i++) {
      out[i * 4] = p[0] || 0;
      out[i * 4 + 1] = p[1] || 0;
      out[i * 4 + 2] = p[2] || 0;
      out[i * 4 + 3] = p[3] || 0;
    }
    return out;
  }

  let segIdx = 0;
  for (let i = 0; i < targetSamples; i++) {
    const targetDist = (i / targetSamples) * totalLen;
    while (segIdx < segCount - 1 && cumLen[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const span = segEnd - segStart;
    const t = span > 1e-12 ? (targetDist - segStart) / span : 0;
    const a = pts[segIdx];
    const b = pts[segIdx + 1];

    out[i * 4] = (a[0] || 0) + ((b[0] || 0) - (a[0] || 0)) * t;
    out[i * 4 + 1] = (a[1] || 0) + ((b[1] || 0) - (a[1] || 0)) * t;
    out[i * 4 + 2] = (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * t;
    out[i * 4 + 3] = (a[3] || 0) + ((b[3] || 0) - (a[3] || 0)) * t;
  }

  return out;
}

/**
 * Normalize a packed 4D buffer in-place so max spatial radius <= targetRadius.
 */
export function normalizeBuffer4D(buf, targetRadius = 0.85) {
  const count = buf.length / 4;
  if (count === 0) return buf;

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let minW = Infinity, maxW = -Infinity;

  for (let i = 0; i < count; i++) {
    const x = buf[i * 4];
    const y = buf[i * 4 + 1];
    const z = buf[i * 4 + 2];
    const w = buf[i * 4 + 3];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    if (w < minW) minW = w; if (w > maxW) maxW = w;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const cw = (minW + maxW) * 0.5;

  let maxR = 1e-6;
  for (let i = 0; i < count; i++) {
    const dx = buf[i * 4] - cx;
    const dy = buf[i * 4 + 1] - cy;
    const dz = buf[i * 4 + 2] - cz;
    const dw = buf[i * 4 + 3] - cw;
    const r = Math.hypot(dx, dy, dz, dw);
    if (r > maxR) maxR = r;
  }

  const scale = targetRadius / maxR;
  for (let i = 0; i < count; i++) {
    buf[i * 4] = (buf[i * 4] - cx) * scale;
    buf[i * 4 + 1] = (buf[i * 4 + 1] - cy) * scale;
    buf[i * 4 + 2] = (buf[i * 4 + 2] - cz) * scale;
    buf[i * 4 + 3] = (buf[i * 4 + 3] - cw) * scale;
  }

  return buf;
}

/**
 * Linearly sample a packed 4D cyclic wavetable at normalized phase [0, 1).
 */
export function sampleWavetable4D(buf, phase, out) {
  const count = buf.length >> 2;
  if (count === 0) {
    out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
    return out;
  }
  const wrapped = phase - Math.floor(phase);
  const pos = wrapped * count;
  const i0 = Math.floor(pos) % count;
  const i1 = (i0 + 1) % count;
  const frac = pos - Math.floor(pos);

  const b0 = i0 << 2;
  const b1 = i1 << 2;
  out[0] = buf[b0] + (buf[b1] - buf[b0]) * frac;
  out[1] = buf[b0 + 1] + (buf[b1 + 1] - buf[b0 + 1]) * frac;
  out[2] = buf[b0 + 2] + (buf[b1 + 2] - buf[b0 + 2]) * frac;
  out[3] = buf[b0 + 3] + (buf[b1 + 3] - buf[b0 + 3]) * frac;
  return out;
}
