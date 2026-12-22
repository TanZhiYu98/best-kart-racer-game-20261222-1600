// Kart renderer: each kart is a small set of lit boxes projected through the chase camera. Chunky exposed
// tyres, axle, exhaust pipes, eye stalks and a shell helmet; six paints and five class silhouettes.
import { fillPoly, mix, proj, toCam } from './chase.js';

const PAINT = [
  { body: '#f4eadb', accent: '#e8452c', trim: '#2b2f3a' }, // player: ivory and vermilion
  { body: '#2bb5b5', accent: '#f7f2ea', trim: '#12363d' }, // Pip turquoise
  { body: '#8a3ec6', accent: '#ffd75a', trim: '#2a1245' }, // Nori purple
  { body: '#e8b92f', accent: '#2b2f3a', trim: '#4a3510' }, // Tuck amber
  { body: '#3fae5a', accent: '#f7f2ea', trim: '#123a1d' }, // Vela green
  { body: '#e5e5d6', accent: '#3d6fd0', trim: '#2b2f3a' }, // Brim cream
];

const SHAPE = {
  skiff: { len: 1, wid: 1, nose: 1, wing: 0, spoiler: 0.3 },
  needle: { len: 1.22, wid: 0.84, nose: 1.7, wing: 0, spoiler: 0.2 },
  tug: { len: 0.9, wid: 1.16, nose: 0.6, wing: 0, spoiler: 0.1, bumper: 1 },
  fiddler: { len: 0.88, wid: 0.92, nose: 0.8, wing: 0, spoiler: 1 },
  manta: { len: 1.05, wid: 1.12, nose: 1.2, wing: 1, spoiler: 0.4 },
};

const LIGHT = [-0.35, 0.82, -0.45];

export function paintFor(id) { return PAINT[id % PAINT.length]; }

function boxFaces(k, cx, cy, cz, sx, sy, sz, color, out, cam, tilt = 0) {
  const c = Math.cos(k.h), s = Math.sin(k.h);
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const V = [];
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
    const f = cx + dx * hx, u = cy + dy * hy, l = cz + dz * hz;
    V.push([k.x + c * f - s * l, u + tilt * l, k.z + s * f + c * l]);
  }
  // V index = (dx<0?0:4) + (dy<0?0:2) + (dz<0?0:1)
  const faces = [
    { v: [4, 5, 7, 6], n: [c, 0, s] }, // front (+f)
    { v: [0, 2, 3, 1], n: [-c, 0, -s] }, // back
    { v: [2, 6, 7, 3], n: [0, 1, 0] }, // top
    { v: [0, 1, 5, 4], n: [0, -1, 0] }, // bottom
    { v: [1, 3, 7, 5], n: [-s, 0, c] }, // left (+l)
    { v: [0, 4, 6, 2], n: [s, 0, -c] }, // right
  ];
  for (const f of faces) {
    const mid = [0, 1, 2].map((i) => (V[f.v[0]][i] + V[f.v[2]][i]) / 2);
    const view = [mid[0] - cam.x, mid[1] - cam.h, mid[2] - cam.z];
    if (view[0] * f.n[0] + view[1] * f.n[1] + view[2] * f.n[2] >= 0) continue;
    const lit = Math.max(0, f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1] + f.n[2] * LIGHT[2]);
    const shade = mix(color, '#0a1426', 0.5 - 0.5 * lit);
    const rim = f.n[1] > 0.5 ? mix(shade, '#fff1cf', 0.18) : shade;
    out.push({ pts: f.v.map((i) => V[i]), color: rim, z: toCam(cam, mid[0], mid[1], mid[2]).zc });
  }
}

export function drawKart(ctx, cam, k, race) {
  const paint = paintFor(k.id);
  const cls = k.cls.id;
  const sh = SHAPE[cls] || SHAPE.skiff;
  const L = sh.len, Wd = sh.wid;
  const faces = [];
  const add = (cx, cy, cz, sx, sy, sz, color, tilt) => boxFaces(k, cx, cy, cz, sx, sy, sz, color, faces, cam, tilt);
  const tyre = '#15181f';
  for (const fx of [-0.95 * L, 1.0 * L]) {
    for (const sg of [-1, 1]) {
      add(fx, 0.36, sg * 0.92 * Wd, 0.95, 0.72, 0.5, tyre);
      add(fx, 0.38, sg * (0.92 * Wd + 0.27), 0.38, 0.38, 0.06, '#c9c3b2');
    }
  }
  add(1.0 * L, 0.36, 0, 0.14, 0.14, 1.9 * Wd, '#555b66');
  add(-0.95 * L, 0.36, 0, 0.14, 0.14, 1.9 * Wd, '#555b66');
  add(0, 0.78, 0, 2.3 * L, 0.5, 1.05 * Wd, paint.body);
  add(1.45 * L * sh.nose ** 0.5, 0.68, 0, 0.9 * sh.nose, 0.34, 0.7 * Wd, paint.accent);
  add(-1.0 * L, 1.1, 0, 0.75, 0.6, 0.95 * Wd, paint.trim);
  for (const sg of [-1, 1]) add(-1.35 * L, 1.45, sg * 0.4 * Wd, 0.2, 0.75, 0.2, '#b9c3cc');
  add(0.0, 1.12, 0, 0.55, 0.12, 0.92 * Wd, paint.accent);
  // shell helmet and crab driver
  add(-0.15, 1.5, 0, 0.9, 0.62, 0.95 * Wd, paint.accent);
  add(0.18, 1.55, 0, 0.3, 0.3, 0.8 * Wd, '#1b2230');
  for (const sg of [-1, 1]) {
    add(0.2, 2.0, sg * 0.28, 0.1, 0.55, 0.1, paint.trim);
    add(0.2, 2.35, sg * 0.28, 0.2, 0.2, 0.2, '#fdfdf5');
    add(0.2, 1.2, sg * (0.62 * Wd + 0.25), 0.34, 0.26, 0.34, '#ff7a59');
  }
  if (sh.spoiler > 0.25) add(-1.55 * L, 1.55 * sh.spoiler + 0.9, 0, 0.18, 0.1, 1.5 * Wd, paint.accent);
  if (sh.bumper) add(1.9 * L, 0.55, 0, 0.22, 0.3, 1.5 * Wd, '#9aa4ae');
  if (sh.wing) for (const sg of [-1, 1]) add(-0.2, 0.9, sg * 1.35 * Wd, 1.3, 0.08, 0.7, paint.accent);

  faces.sort((a, b) => b.z - a.z);
  // contact shadow
  const c = Math.cos(k.h), s = Math.sin(k.h);
  const sx = (f, l) => [k.x + c * f - s * l, 0.03, k.z + s * f + c * l];
  fillPoly(ctx, cam, [sx(2.3, -1.4), sx(2.3, 1.4), sx(-2.2, 1.4), sx(-2.2, -1.4)], 'rgba(6,20,40,0.45)');
  // boost flame
  if (k.boost > 0) {
    const len = 1.2 + Math.min(k.boost, 60) / 60 * 1.6;
    for (const sg of [-1, 1]) {
      const px = -1.35 * L, py = 1.5;
      const P = (f, u, l) => [k.x + c * (px - f) - s * (sg * 0.4 * Wd + l), u, k.z + s * (px - f) + c * (sg * 0.4 * Wd + l)];
      fillPoly(ctx, cam, [P(0, py + 0.2, -0.18), P(0, py + 0.2, 0.18), P(len, py - 0.1, 0.05)], '#ffb020');
      fillPoly(ctx, cam, [P(0, py + 0.15, -0.09), P(0, py + 0.15, 0.09), P(len * 0.6, py, 0)], '#fff3b0');
    }
  }
  for (const f of faces) fillPoly(ctx, cam, f.pts, f.color, 'rgba(8,14,26,0.75)', 1.2);
  // shield bubble
  if (race.tick < k.shield) {
    const p = proj(cam, k.x, 1.2, k.z);
    if (p) {
      const r = 2.5 * p.sc;
      const g = ctx.createRadialGradient(p.x, p.y, r * 0.5, p.x, p.y, r);
      g.addColorStop(0, 'rgba(80,150,255,0.05)'); g.addColorStop(1, 'rgba(110,180,255,0.55)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(190,225,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}

export function collectKarts(ctx, cam, race, items) {
  for (const k of race.karts) {
    const zc = toCam(cam, k.x, 0, k.z).zc;
    if (zc < 0.8 || zc > 260) continue;
    items.push({ z: zc - 2.6, fn: () => drawKart(ctx, cam, k, race) });
  }
}
