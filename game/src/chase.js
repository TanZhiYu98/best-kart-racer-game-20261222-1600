// Chase camera and track renderer. A true pinhole projection behind the player's kart, far-first painting,
// horizon at 16% of the frame, navy shadows, cream rim light, coral and white kerbs, foam and parallax boats.
import { COUNTDOWN_TICKS, wrapAngle, clamp } from './config.js';

export const W = 1200;
export const H = 750;
const NEAR = 0.6;

export function makeView() {
  return { yaw: 0, ready: false, trails: [[], [], [], [], [], []], sparks: [], tick: -1 };
}

// Ease the travel-facing yaw once per sim tick so replays and live play share the same camera.
export function updateView(view, race) {
  const k = race.karts[0];
  const speed = Math.hypot(k.vx, k.vz);
  const target = speed > 4 ? Math.atan2(k.vz, k.vx) : k.h;
  if (!view.ready) { view.yaw = k.h; view.ready = true; }
  view.yaw = wrapAngle(view.yaw + wrapAngle(target - view.yaw) * 0.045);
  view.tick = race.tick;
  // tyre trails from the rear axle while sliding or spinning
  for (const o of race.karts) {
    const tr = view.trails[o.id];
    const marking = o.slide.on || o.spin > 0;
    if (marking) {
      const bx = -Math.cos(o.h) * 0.95, bz = -Math.sin(o.h) * 0.95;
      const lx = -Math.sin(o.h) * 0.62, lz = Math.cos(o.h) * 0.62;
      tr.push({ t: race.tick, ax: o.x + bx + lx, az: o.z + bz + lz, bx: o.x + bx - lx, bz: o.z + bz - lz, tier: o.slide.tier, gap: false });
    } else if (tr.length && !tr[tr.length - 1].gap) tr[tr.length - 1].gap = true;
    while (tr.length && race.tick - tr[0].t > 200) tr.shift();
  }
}

export function makeCamera(view, race) {
  const k = race.karts[0];
  const t = race.tick;
  const e = t < COUNTDOWN_TICKS - 60 ? 1 : clamp(1 - (t - (COUNTDOWN_TICKS - 60)) / 150, 0, 1);
  const ease = e * e * (3 - 2 * e);
  const yaw = view.yaw;
  const back = 7.4 + ease * 6, height = 4.4 + ease * 5.5;
  const cam = {
    yaw, c: Math.cos(yaw), s: Math.sin(yaw), h: height, f: 720,
    x: k.x - Math.cos(yaw) * back, z: k.z - Math.sin(yaw) * back,
    cx: W * 0.49, hy: H * (0.16 + ease * 0.12), tick: t,
  };
  return cam;
}

export function toCam(cam, x, y, z) {
  const rx = x - cam.x, rz = z - cam.z;
  return { xr: rx * cam.s - rz * cam.c, yc: cam.h - y, zc: rx * cam.c + rz * cam.s };
}

export function proj(cam, x, y, z) {
  const p = toCam(cam, x, y, z);
  if (p.zc < NEAR) return null;
  const sc = cam.f / p.zc;
  return { x: cam.cx + p.xr * sc, y: cam.hy + p.yc * sc, sc, zc: p.zc };
}

// Fill a 3D polygon [[x,y,z]...] clipped to the near plane.
export function fillPoly(ctx, cam, pts, fill, stroke, lw = 1) {
  const c = pts.map((p) => toCam(cam, p[0], p[1], p[2]));
  const out = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    const ain = a.zc >= NEAR, bin = b.zc >= NEAR;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (NEAR - a.zc) / (b.zc - a.zc);
      out.push({ xr: a.xr + (b.xr - a.xr) * t, yc: a.yc + (b.yc - a.yc) * t, zc: NEAR });
    }
  }
  if (out.length < 3) return false;
  ctx.beginPath();
  for (let i = 0; i < out.length; i++) {
    const sc = cam.f / out[i].zc;
    const X = cam.cx + out[i].xr * sc, Y = cam.hy + out[i].yc * sc;
    if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  return true;
}

export function line3(ctx, cam, a, b, color, width) {
  const ca = toCam(cam, a[0], a[1], a[2]), cb = toCam(cam, b[0], b[1], b[2]);
  let pa = ca, pb = cb;
  if (pa.zc < NEAR && pb.zc < NEAR) return;
  if (pa.zc < NEAR) { const t = (NEAR - pa.zc) / (pb.zc - pa.zc); pa = { xr: pa.xr + (pb.xr - pa.xr) * t, yc: pa.yc + (pb.yc - pa.yc) * t, zc: NEAR }; }
  if (pb.zc < NEAR) { const t = (NEAR - pb.zc) / (pa.zc - pb.zc); pb = { xr: pb.xr + (pa.xr - pb.xr) * t, yc: pb.yc + (pa.yc - pb.yc) * t, zc: NEAR }; }
  ctx.beginPath();
  ctx.moveTo(cam.cx + pa.xr * cam.f / pa.zc, cam.hy + pa.yc * cam.f / pa.zc);
  ctx.lineTo(cam.cx + pb.xr * cam.f / pb.zc, cam.hy + pb.yc * cam.f / pb.zc);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

// Accepts '#rrggbb' and the 'rgb(r,g,b)' strings mix() itself returns, so mixes can be nested.
function hex(c) {
  if (c.charCodeAt(0) !== 35) {
    const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(c);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(a, b, t) {
  const A = Array.isArray(a) ? a : hex(a), B = Array.isArray(b) ? b : hex(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
}

function drawSky(ctx, cam, theme, tick) {
  const hy = cam.hy;
  const g = ctx.createLinearGradient(0, 0, 0, hy);
  g.addColorStop(0, theme.sky2); g.addColorStop(1, theme.sky);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, hy + 2);
  // sun and distant islands slide with the yaw for parallax
  const shift = -cam.yaw * 520;
  ctx.fillStyle = 'rgba(255,244,214,0.85)';
  ctx.beginPath(); ctx.arc(((shift + 760) % 1800 + 1800) % 1800 - 300, hy - 62, 38, 0, 7); ctx.fill();
  ctx.fillStyle = mix(theme.sea, theme.sky, 0.45);
  for (let i = 0; i < 6; i++) {
    const bx = ((shift * 0.6 + i * 330) % 1980 + 1980) % 1980 - 390;
    ctx.beginPath(); ctx.moveTo(bx - 140, hy + 1); ctx.quadraticCurveTo(bx, hy - 26 - (i % 3) * 14, bx + 150, hy + 1); ctx.fill();
  }
}

function drawSea(ctx, cam, theme, tick) {
  const hy = cam.hy;
  const g = ctx.createLinearGradient(0, hy, 0, H);
  g.addColorStop(0, mix(theme.sea, theme.sky, 0.35)); g.addColorStop(0.35, theme.sea); g.addColorStop(1, mix(theme.sea, '#06182a', 0.55));
  ctx.fillStyle = g; ctx.fillRect(0, hy, W, H - hy);
  // anchored foam flecks give a sense of speed over the water
  const gx = Math.floor(cam.x / 22) * 22, gz = Math.floor(cam.z / 22) * 22;
  ctx.fillStyle = 'rgba(235,250,255,0.28)';
  for (let i = -9; i <= 9; i++) {
    for (let j = -9; j <= 9; j++) {
      const wx = gx + i * 22 + ((i * 7 + j * 13) % 11), wz = gz + j * 22 + ((i * 5 + j * 3) % 9);
      const p = proj(cam, wx, 0, wz);
      if (!p || p.zc > 190) continue;
      const w = Math.min(46, 14 * p.sc), h = Math.max(1, w * 0.12);
      ctx.fillRect(p.x - w / 2, p.y, w, h);
    }
  }
}

function seg(ctx, cam, a, b, half, fill, y = 0) {
  return fillPoly(ctx, cam, [[a.x + a.nx * half, y, a.z + a.nz * half], [b.x + b.nx * half, y, b.z + b.nz * half], [b.x - b.nx * half, y, b.z - b.nz * half], [a.x - a.nx * half, y, a.z - a.nz * half]], fill);
}

function band(ctx, cam, a, b, o0, o1, fill, y = 0.02) {
  return fillPoly(ctx, cam, [[a.x + a.nx * o1, y, a.z + a.nz * o1], [b.x + b.nx * o1, y, b.z + b.nz * o1], [b.x + b.nx * o0, y, b.z + b.nz * o0], [a.x + a.nx * o0, y, a.z + a.nz * o0]], fill);
}

// Collects depth-keyed draw closures for the road, then props; the caller sorts and paints them.
export function collectRoad(ctx, cam, race, items) {
  const course = race.course, theme = course.theme;
  const S = course.samples, n = course.count;
  const k0 = race.karts[0];
  const mi = k0.loc.mi;
  const plank = theme.plank, plank2 = mix(theme.plank, '#2a1d12', 0.16);
  const fog = hex(theme.sky);
  const half = course.half;
  const behind = 5, ahead = Math.round(190 / course.ds);
  for (let j = -behind; j < ahead; j += 2) {
    const a = S[(mi + j + n) % n], b = S[(mi + j + 2 + n) % n];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const zc = toCam(cam, mx, 0, mz).zc;
    if (zc < -4 || zc > 230) continue;
    const f = clamp((zc - 40) / 170, 0, 0.85);
    const par = ((mi + j + n * 4) >> 1) % 4;
    const idx = (mi + j + n) % n;
    items.push({ z: zc + 2.6, fn: () => {
      // pier shadow and side faces
      fillPoly(ctx, cam, [[a.x + a.nx * half, 0, a.z + a.nz * half], [b.x + b.nx * half, 0, b.z + b.nz * half], [b.x + b.nx * half, -1.8, b.z + b.nz * half], [a.x + a.nx * half, -1.8, a.z + a.nz * half]], mix('#0b1a33', fog, f));
      fillPoly(ctx, cam, [[a.x - a.nx * half, 0, a.z - a.nz * half], [b.x - b.nx * half, 0, b.z - b.nz * half], [b.x - b.nx * half, -1.8, b.z - b.nz * half], [a.x - a.nx * half, -1.8, a.z - a.nz * half]], mix('#0b1a33', fog, f));
      seg(ctx, cam, a, b, half + 2.2, mix('#0a1830', mix(theme.sea, '#06182a', 0.5), 0.5), -0.05);
      seg(ctx, cam, a, b, half, mix(par % 2 ? plank : plank2, fog, f));
      // plank seams
      band(ctx, cam, a, b, -half, half, null);
      // surfaces
      const sa = a.s, sb2 = b.s;
      for (const z of course.surfaces) {
        if (sb2 >= z.s0 && sa <= z.s1) {
          if (z.kind === 'wet') band(ctx, cam, a, b, -half, half, mix('#2a5a86', fog, f * 0.7), 0.03);
          else band(ctx, cam, a, b, -z.lat, z.lat, mix('#f4f1e6', fog, f * 0.6), 0.03);
        }
      }
      // coral and white kerbs
      const kc = ((idx >> 1) % 2) ? '#ff6a4d' : '#f7f2ea';
      band(ctx, cam, a, b, half - 1.1, half, mix(kc, fog, f), 0.05);
      band(ctx, cam, a, b, -half, -half + 1.1, mix(kc, fog, f), 0.05);
      // cream rim light along the kerb edge
      line3(ctx, cam, [a.x + a.nx * half, 0.06, a.z + a.nz * half], [b.x + b.nx * half, 0.06, b.z + b.nz * half], 'rgba(255,240,205,0.6)', 1.2);
      line3(ctx, cam, [a.x - a.nx * half, 0.06, a.z - a.nz * half], [b.x - b.nx * half, 0.06, b.z - b.nz * half], 'rgba(255,240,205,0.6)', 1.2);
      // lane centre dashes
      if (par === 0) band(ctx, cam, a, b, -0.18, 0.18, mix('#fff3d4', fog, f + 0.2), 0.04);
    } });
  }
  // sluice chord
  const ch = course.chord;
  const P = ch.strip;
  for (let i = 0; i + 1 < P.length; i += 2) {
    const a = P[i], b = P[Math.min(i + 2, P.length - 1)];
    if (a === b) continue;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const zc = toCam(cam, mx, 0, mz).zc;
    if (zc < -4 || zc > 230) continue;
    const f = clamp((zc - 40) / 170, 0, 0.85);
    items.push({ z: zc + 2.7, fn: () => {
      seg(ctx, cam, a, b, ch.half + 0.7, mix('#0a1830', mix(theme.sea, '#06182a', 0.5), 0.5), -0.02);
      seg(ctx, cam, a, b, ch.half, mix((i >> 1) % 2 ? '#f0c15a' : '#e2b04a', fog, f), 0.07);
      band(ctx, cam, a, b, ch.half - 0.5, ch.half, mix('#ff9a1f', fog, f), 0.09);
      band(ctx, cam, a, b, -ch.half, -ch.half + 0.5, mix('#ff9a1f', fog, f), 0.09);
      // arrow chevrons mark the fork
      if (i < 14 && (i >> 1) % 2 === 0) {
        fillPoly(ctx, cam, [[a.x + a.nx * 0.2, 0.1, a.z + a.nz * 0.2], [a.x + a.tx * 1.8 + a.nx * 1.6, 0.1, a.z + a.tz * 1.8 + a.nz * 1.6], [a.x + a.tx * 1.0, 0.1, a.z + a.tz * 1.0], [a.x + a.tx * 1.8 - a.nx * 1.6, 0.1, a.z + a.tz * 1.8 - a.nz * 1.6]], mix('#3a2410', fog, f));
      }
    } });
  }
}

export function collectStartLine(ctx, cam, race, items) {
  const course = race.course, st = course.stripe, half = course.half;
  const p = toCam(cam, st.x, 0, st.z);
  if (p.zc < -20 || p.zc > 230) return;
  items.push({ z: p.zc + 4, fn: () => {
    // checker stripe: 12 cells across, two rows
    const cells = 12;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cells; c++) {
        const o0 = -half + (c / cells) * half * 2, o1 = -half + ((c + 1) / cells) * half * 2;
        const d0 = -0.8 + r * 0.8, d1 = d0 + 0.8;
        const col = (c + r) % 2 ? '#101820' : '#f7f4ec';
        fillPoly(ctx, cam, [[st.x + st.nx * o1 + st.tx * d1, 0.08, st.z + st.nz * o1 + st.tz * d1], [st.x + st.nx * o0 + st.tx * d1, 0.08, st.z + st.nz * o0 + st.tz * d1], [st.x + st.nx * o0 + st.tx * d0, 0.08, st.z + st.nz * o0 + st.tz * d0], [st.x + st.nx * o1 + st.tx * d0, 0.08, st.z + st.nz * o1 + st.tz * d0]], col);
      }
    }
    // painted grid boxes
    for (const g of course.grid) {
      const c = Math.cos(g.h), s = Math.sin(g.h);
      const corners = [[-1.3, -1.2], [-1.3, 1.2], [1.3, 1.2], [1.3, -1.2]].map(([u, v]) => [g.x + c * u - s * v, 0.07, g.z + s * u + c * v]);
      fillPoly(ctx, cam, corners, null, 'rgba(250,246,236,0.9)', 2);
    }
  } });
  // gantry: two posts and a beam with start lights or FINISH banner
  items.push({ z: p.zc + 1, fn: () => {
    const hgt = 6.4;
    for (const sg of [-1, 1]) {
      const bx = st.x + st.nx * sg * (half + 0.9), bz = st.z + st.nz * sg * (half + 0.9);
      fillPoly(ctx, cam, [[bx - 0.35, 0, bz - 0.35], [bx + 0.35, 0, bz - 0.35], [bx + 0.35, hgt, bz - 0.35], [bx - 0.35, hgt, bz - 0.35]], '#26344d');
      fillPoly(ctx, cam, [[bx - 0.35, 0, bz + 0.35], [bx + 0.35, 0, bz + 0.35], [bx + 0.35, hgt, bz + 0.35], [bx - 0.35, hgt, bz + 0.35]], '#33466b');
    }
    const a = [st.x + st.nx * (half + 0.9), hgt, st.z + st.nz * (half + 0.9)], b = [st.x - st.nx * (half + 0.9), hgt, st.z - st.nz * (half + 0.9)];
    fillPoly(ctx, cam, [a, b, [b[0], hgt - 1.7, b[2]], [a[0], hgt - 1.7, a[2]]], '#f2ece0', '#26344d', 2);
    const mid = proj(cam, st.x, hgt - 0.85, st.z);
    if (mid) {
      const t = race.tick;
      const final = race.karts[0].lapsDone >= race.laps - 1;
      const label = t < COUNTDOWN_TICKS ? '' : final || race.karts[0].finished ? 'FINISH' : 'LAP';
      if (t < COUNTDOWN_TICKS) {
        const lit = Math.floor((t) / 120);
        for (let i = 0; i < 3; i++) {
          const q = proj(cam, st.x + st.nx * (i - 1) * 3.2, hgt - 0.85, st.z + st.nz * (i - 1) * 3.2);
          if (!q) continue;
          ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(3, 0.8 * q.sc), 0, 7);
          ctx.fillStyle = i <= lit ? '#ff2a2a' : '#4a1a1a'; ctx.fill();
          ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke();
        }
      } else if (t < COUNTDOWN_TICKS + 90) {
        ctx.fillStyle = '#22c55e'; ctx.font = `bold ${Math.max(10, 1.1 * mid.sc)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.fillText('GO', mid.x, mid.y + 0.4 * mid.sc);
      } else if (label) {
        ctx.fillStyle = '#c1121f'; ctx.font = `bold ${Math.max(9, 0.95 * mid.sc)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.fillText(label, mid.x, mid.y + 0.34 * mid.sc);
      }
    }
  } });
}

export function drawBackdrop(ctx, cam, race) {
  const theme = race.course.theme;
  drawSky(ctx, cam, theme, race.tick);
  drawSea(ctx, cam, theme, race.tick);
}
