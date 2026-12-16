import { normalizeBuffer4D, resamplePath4D } from './math3d.js';

/**
 * Lightweight dependency-free SVG path & shape parser.
 * Extracts geometry from <path d="...">, <polyline>, <polygon>, <rect>, <circle>, <line>
 * and compiles it into a uniform arc-length 4D wavetable.
 */

function tokenizePath(d) {
  const tokens = [];
  const re = /([a-zA-Z])|([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)/g;
  let m;
  while ((m = re.exec(d)) !== null) {
    if (m[1]) tokens.push({ type: 'cmd', value: m[1] });
    else tokens.push({ type: 'num', value: parseFloat(m[2]) });
  }
  return tokens;
}

function sampleCubic(p0, p1, p2, p3, steps = 10) {
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    pts.push([x, y]);
  }
  return pts;
}

function sampleQuadratic(p0, p1, p2, steps = 8) {
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
    const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
    pts.push([x, y]);
  }
  return pts;
}

export function parseSvgPathData(d) {
  const tokens = tokenizePath(d || '');
  const points = [];
  let idx = 0;
  let cmd = '';
  let cx = 0, cy = 0;
  let sx = 0, sy = 0;
  let lastCtrl = null;

  const nextNum = () => (idx < tokens.length && tokens[idx].type === 'num' ? tokens[idx++].value : null);

  while (idx < tokens.length) {
    if (tokens[idx].type === 'cmd') {
      cmd = tokens[idx++].value;
    }

    if (cmd === 'Z' || cmd === 'z') {
      points.push([sx, sy]);
      cx = sx;
      cy = sy;
      lastCtrl = null;
      cmd = '';
      continue;
    }

    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();

    if (C === 'M') {
      const x = nextNum();
      const y = nextNum();
      if (x === null || y === null) break;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      sx = cx;
      sy = cy;
      points.push([cx, cy]);
      lastCtrl = null;
      // Subsequent pairs after M act as L
      cmd = rel ? 'l' : 'L';
    } else if (C === 'L') {
      const x = nextNum();
      const y = nextNum();
      if (x === null || y === null) break;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      points.push([cx, cy]);
      lastCtrl = null;
    } else if (C === 'H') {
      const x = nextNum();
      if (x === null) break;
      cx = rel ? cx + x : x;
      points.push([cx, cy]);
      lastCtrl = null;
    } else if (C === 'V') {
      const y = nextNum();
      if (y === null) break;
      cy = rel ? cy + y : y;
      points.push([cx, cy]);
      lastCtrl = null;
    } else if (C === 'C') {
      const x1 = nextNum(), y1 = nextNum();
      const x2 = nextNum(), y2 = nextNum();
      const x = nextNum(), y = nextNum();
      if (x === null || y === null) break;
      const p1 = [rel ? cx + x1 : x1, rel ? cy + y1 : y1];
      const p2 = [rel ? cx + x2 : x2, rel ? cy + y2 : y2];
      const p3 = [rel ? cx + x : x, rel ? cy + y : y];
      points.push(...sampleCubic([cx, cy], p1, p2, p3));
      lastCtrl = p2;
      cx = p3[0];
      cy = p3[1];
    } else if (C === 'S') {
      const x2 = nextNum(), y2 = nextNum();
      const x = nextNum(), y = nextNum();
      if (x === null || y === null) break;
      const p1 = lastCtrl ? [2 * cx - lastCtrl[0], 2 * cy - lastCtrl[1]] : [cx, cy];
      const p2 = [rel ? cx + x2 : x2, rel ? cy + y2 : y2];
      const p3 = [rel ? cx + x : x, rel ? cy + y : y];
      points.push(...sampleCubic([cx, cy], p1, p2, p3));
      lastCtrl = p2;
      cx = p3[0];
      cy = p3[1];
    } else if (C === 'Q') {
      const x1 = nextNum(), y1 = nextNum();
      const x = nextNum(), y = nextNum();
      if (x === null || y === null) break;
      const p1 = [rel ? cx + x1 : x1, rel ? cy + y1 : y1];
      const p2 = [rel ? cx + x : x, rel ? cy + y : y];
      points.push(...sampleQuadratic([cx, cy], p1, p2));
      lastCtrl = p1;
      cx = p2[0];
      cy = p2[1];
    } else {
      // Skip unsupported command argument cleanly
      if (nextNum() === null) idx++;
    }
  }

  return points;
}

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i');
  const m = re.exec(tag);
  return m ? m[1] : null;
}

export function extractPointsFromSvg(svgText) {
  const allPts = [];

  // <path d="...">
  const pathTags = svgText.match(/<path\b[^>]*>/gi) || [];
  for (const tag of pathTags) {
    const d = getAttr(tag, 'd');
    if (d) allPts.push(...parseSvgPathData(d));
  }

  // <polyline> and <polygon>
  const polyTags = svgText.match(/<(?:polyline|polygon)\b[^>]*>/gi) || [];
  for (const tag of polyTags) {
    const ptsAttr = getAttr(tag, 'points');
    if (!ptsAttr) continue;
    const nums = (ptsAttr.match(/[-+]?(?:\d*\.\d+|\d+\.?)/g) || []).map(Number);
    const startIdx = allPts.length;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      allPts.push([nums[i], nums[i + 1]]);
    }
    if (/^<polygon/i.test(tag) && allPts.length > startIdx) {
      allPts.push(allPts[startIdx]);
    }
  }

  // <rect>
  const rectTags = svgText.match(/<rect\b[^>]*>/gi) || [];
  for (const tag of rectTags) {
    const x = parseFloat(getAttr(tag, 'x') || '0');
    const y = parseFloat(getAttr(tag, 'y') || '0');
    const w = parseFloat(getAttr(tag, 'width') || '0');
    const h = parseFloat(getAttr(tag, 'height') || '0');
    if (w > 0 && h > 0) {
      allPts.push([x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]);
    }
  }

  // <circle>
  const circleTags = svgText.match(/<circle\b[^>]*>/gi) || [];
  for (const tag of circleTags) {
    const cx = parseFloat(getAttr(tag, 'cx') || '0');
    const cy = parseFloat(getAttr(tag, 'cy') || '0');
    const r = parseFloat(getAttr(tag, 'r') || '0');
    if (r > 0) {
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        allPts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
  }

  // <line>
  const lineTags = svgText.match(/<line\b[^>]*>/gi) || [];
  for (const tag of lineTags) {
    const x1 = parseFloat(getAttr(tag, 'x1') || '0');
    const y1 = parseFloat(getAttr(tag, 'y1') || '0');
    const x2 = parseFloat(getAttr(tag, 'x2') || '0');
    const y2 = parseFloat(getAttr(tag, 'y2') || '0');
    allPts.push([x1, y1], [x2, y2]);
  }

  // Flip SVG Y-down coordinates to Cartesian Y-up for CRT
  return allPts.map(([x, y], idx) => [
    x,
    -y,
    0.15 * Math.sin((idx / Math.max(1, allPts.length)) * Math.PI * 2),
    0,
  ]);
}

export function compileSvgToWavetable(svgText, samples = 2048) {
  const pts = extractPointsFromSvg(svgText || '');
  if (pts.length < 2) {
    return null;
  }
  const buf = resamplePath4D(pts, samples, false);
  return normalizeBuffer4D(buf, 0.88);
}
