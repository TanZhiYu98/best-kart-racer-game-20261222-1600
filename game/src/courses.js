// Eight closed pier circuits built from parametric loops, resampled by arc length.
// Each one carries a sluice chord (the shortcut), ordered gates, surfaces, pickups and scenery.
import { clamp } from './config.js';

const TAU = Math.PI * 2;

// shape: superellipse half-axes a,b and exponent n; harm: radial wobble [k, amp, phase].
// dir: +1 counter-clockwise (left turns), -1 clockwise. wet/salt: fractions of lap length.
// The half-axes below are the final scaled sizes (retyped by hand; the values are unchanged so replays and screenshots stay valid).
const SPECS = {
  sunhook: { name: 'Sunhook', a: 170, b: 78, n: 3.4, harm: [[2, 0.03, 0.4], [3, 0.03, 1.2]], dir: 1, width: 16, wet: [0.22, 0.58], salt: [[0.74, 12, 0]], theme: { sky: '#ffcf9a', sky2: '#ff8a6e', sea: '#1d6f8e', plank: '#c9a06c' } },
  netrun: { name: 'Net Run', a: 150, b: 90, n: 3.1, harm: [[3, 0.05, 0.2], [5, 0.02, 2.1]], dir: -1, width: 15, wet: [0.31, 0.66, 0.8], salt: [], theme: { sky: '#bfe3ff', sky2: '#6fb4e8', sea: '#14607a', plank: '#b99a78' } },
  brine: { name: 'Brine', a: 152, b: 82, n: 3.4, harm: [[2, 0.06, 2.0], [4, 0.04, 0.3]], dir: 1, width: 17, wet: [0.4], salt: [[0.2, 14, 0], [0.62, 14, 0], [0.85, 10, 0]], theme: { sky: '#fff1c9', sky2: '#f2b46b', sea: '#2a7f88', plank: '#d6c3a0' } },
  windmill: { name: 'Windmill', a: 140, b: 100, n: 3.2, harm: [[3, 0.07, 0.9], [6, 0.015, 0.5]], dir: -1, width: 16, wet: [0.15, 0.47, 0.77], salt: [[0.57, 12, 0]], theme: { sky: '#cfe9d8', sky2: '#7fc2a0', sea: '#1c6a6a', plank: '#bfa27a' } },
  ember: { name: 'Ember', a: 160, b: 72, n: 3.2, harm: [[2, 0.07, 1.4], [3, 0.05, 0.1]], dir: 1, width: 14, wet: [0.28, 0.5, 0.88], salt: [[0.68, 12, 0]], theme: { sky: '#ffb199', sky2: '#d6455a', sea: '#2b4a76', plank: '#a8794e' } },
  rivet: { name: 'Rivet', a: 148, b: 86, n: 3.1, harm: [[4, 0.06, 0.8], [2, 0.035, 2.4]], dir: -1, width: 15, wet: [0.12, 0.36, 0.6], salt: [[0.82, 14, 0]], theme: { sky: '#d9d1c4', sky2: '#9aa6b0', sea: '#31596a', plank: '#9d8a74' } },
  kite: { name: 'Kite', a: 156, b: 80, n: 2.8, harm: [[2, 0.09, 0.0], [3, 0.03, 1.9]], dir: 1, width: 16, wet: [0.33, 0.7], salt: [[0.5, 12, 0]], theme: { sky: '#e5d1ff', sky2: '#9a7be0', sea: '#2a4f9a', plank: '#c4a98f' } },
  moonpool: { name: 'Moonpool', a: 146, b: 94, n: 3.3, harm: [[3, 0.06, 2.6], [5, 0.02, 1.0]], dir: -1, width: 18, wet: [0.24, 0.52, 0.9], salt: [[0.38, 12, 0]], theme: { sky: '#c9d4ff', sky2: '#5b6fd6', sea: '#1b2e63', plank: '#b8a6c9' } },
};

const cache = new Map();

function loopPoint(spec, th) {
  const c = Math.cos(th), s = Math.sin(th);
  const e = 2 / spec.n;
  let rad = 1;
  for (const [k, amp, ph] of spec.harm) rad += amp * Math.cos(k * th + ph);
  return [spec.a * Math.sign(c) * Math.abs(c) ** e * rad, spec.dir * spec.b * Math.sign(s) * Math.abs(s) ** e * rad];
}

function resample(pts, ds) {
  const n = pts.length;
  const cum = [0];
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n], q = pts[i - 1];
    cum.push(cum[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  const total = cum[n];
  const count = Math.round(total / ds);
  const out = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = (i / count) * total;
    while (cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j]);
    const p = pts[j % n], q = pts[(j + 1) % n];
    out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
  }
  return out;
}

function smooth(pts, passes) {
  let cur = pts;
  const n = pts.length;
  for (let k = 0; k < passes; k++) {
    cur = cur.map((p, i) => {
      const a = cur[(i + n - 1) % n], b = cur[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return cur;
}

// Build samples {x,z,tx,tz,nx,nz,s,k}; n points left of travel, k signed curvature (+ = left).
function describe(raw, ds) {
  const n = raw.length;
  const samples = raw.map((p, i) => ({ x: p[0], z: p[1], s: i * ds, tx: 0, tz: 0, nx: 0, nz: 0, k: 0 }));
  for (let i = 0; i < n; i++) {
    const a = samples[(i + n - 1) % n], b = samples[(i + 1) % n];
    const dx = b.x - a.x, dz = b.z - a.z;
    const l = Math.hypot(dx, dz);
    samples[i].tx = dx / l; samples[i].tz = dz / l;
    samples[i].nx = -samples[i].tz; samples[i].nz = samples[i].tx;
  }
  const span = 3;
  for (let i = 0; i < n; i++) {
    const a = samples[(i + n - span) % n], b = samples[(i + span) % n];
    const cross = a.tx * b.tz - a.tz * b.tx;
    const dot = a.tx * b.tx + a.tz * b.tz;
    samples[i].k = Math.atan2(cross, dot) / (2 * span * ds);
  }
  return samples;
}

function rotateTo(samples, start, ds) {
  const n = samples.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = samples[(start + i) % n];
    out.push({ ...p, s: i * ds });
  }
  return out;
}

function longestStraightMid(samples) {
  const n = samples.length;
  let best = 0, bestStart = 0, run = 0, runStart = 0;
  for (let i = 0; i < 2 * n; i++) {
    if (Math.abs(samples[i % n].k) < 0.004) {
      if (run === 0) runStart = i;
      run++;
      if (run > best && run <= n) { best = run; bestStart = runStart; }
    } else run = 0;
  }
  return { len: best, start: bestStart };
}

function cornerRuns(samples, dir) {
  const n = samples.length;
  const runs = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && Math.abs(samples[i].k) >= 0.011 && samples[i].k * dir > 0;
    if (on && start < 0) start = i;
    if (!on && start >= 0) { runs.push([start, i - 1]); start = -1; }
  }
  const merged = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && r[0] - last[1] <= 6) last[1] = r[1]; else merged.push([r[0], r[1]]);
  }
  return merged;
}

function buildChord(samples, ds, width, dir, minSaving, maxSaving, startFrac, maxDev = 0.8) {
  const n = samples.length;
  const L = n * ds;
  const runs = cornerRuns(samples, dir).filter((r) => (r[1] - r[0]) * ds >= 34);
  const half = width / 2;
  for (const r of runs) {
    const ia = r[1];
    if (ia * ds < L * startFrac || ia * ds > L * 0.7) continue;
    // the sluice mouth opens in the inner wall a few metres before the bend ends, where a drifting kart already is
    const ia0 = ia - 4;
    const A0 = samples[ia0];
    const A = { x: A0.x + A0.nx * dir * (half - 1.4), z: A0.z + A0.nz * dir * (half - 1.4), tx: A0.tx, tz: A0.tz, nx: A0.nx, nz: A0.nz };
    for (let len = 34; len <= 114; len++) {
      const ib = ia0 + len;
      if (ib * ds > L - 70) break;
      const B = samples[ib];
      const chordLen = Math.hypot(B.x - A.x, B.z - A.z);
      const saving = len * ds - chordLen;
      if (saving < minSaving || saving > maxSaving) continue;
      const dx = (B.x - A.x) / chordLen, dz = (B.z - A.z) / chordLen;
      const dev = Math.acos(clamp(dx * A.tx + dz * A.tz, -1, 1));
      if (dev > maxDev) continue;
      let clear = Infinity;
      for (let q = 0.4; q <= 0.6; q += 0.05) {
        const px = A.x + dx * chordLen * q, pz = A.z + dz * chordLen * q;
        for (let i = 0; i < n; i++) {
          const d = Math.hypot(samples[i].x - px, samples[i].z - pz);
          if (d < clear) clear = d;
        }
      }
      if (clear < half + 3.5 + 1.5) continue;
      return { ia: ia0, ib, ax: A.x, az: A.z, chordLen, saving, dx, dz, side: Math.sign(dx * A.nx + dz * A.nz) };
    }
  }
  return null;
}

function buildStrip(a, b, ds) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const count = Math.max(2, Math.round(len / ds) + 1);
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  const pts = [];
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1);
    pts.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, tx: dx, tz: dz, nx: -dz, nz: dx, f, k: 0 });
  }
  return { pts, len, tx: dx, tz: dz };
}

export function buildCourse(id) {
  if (cache.has(id)) return cache.get(id);
  const spec = SPECS[id];
  if (!spec) throw new Error('unknown track ' + id);
  const dense = [];
  for (let i = 0; i < 4096; i++) dense.push(loopPoint(spec, (i / 4096) * TAU));
  const rough = resample(dense, 2);
  const smoothed = smooth(rough, 6);
  const approxLen = smoothed.length * 2;
  const count = Math.round(approxLen / 2);
  const even = resample(smoothed, approxLen / count);
  const ds = approxLen / count;
  let samples = describe(even, ds);
  const st = longestStraightMid(samples);
  const startIdx = (st.start + Math.floor(st.len * 0.62)) % samples.length;
  samples = rotateTo(samples, startIdx, ds);
  samples = describe(samples.map((p) => [p.x, p.z]), ds);
  const n = samples.length;
  const length = n * ds;
  const half = spec.width / 2;

  let chord = buildChord(samples, ds, spec.width, spec.dir, 20, 26, 0.12);
  if (!chord) chord = buildChord(samples, ds, spec.width, spec.dir, 18, 28, 0.08);
  if (!chord) chord = buildChord(samples, ds, spec.width, spec.dir, 15, 28, 0.06);
  if (!chord) chord = buildChord(samples, ds, spec.width, spec.dir, 20, 26, 0.1, 0.45);
  if (!chord) chord = buildChord(samples, ds, spec.width, spec.dir, 15, 28, 0.06, 0.6);
  if (!chord) throw new Error('no sluice chord for ' + id);
  const A = samples[chord.ia], B = samples[chord.ib];
  const strip = buildStrip({ x: chord.ax, z: chord.az }, B, ds);
  const chordHalf = 3.5;
  const sa = A.s, sb = B.s;

  // ordered gates 1..12 across the track, then the stripe (index 13 = s 0)
  const gates = [];
  for (let g = 1; g <= 12; g++) {
    const gs = (g / 13) * length;
    const i = Math.round(gs / ds) % n;
    const p = samples[i];
    gates.push({ index: g, s: p.s, x: p.x, z: p.z, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz, half: half + 1, skippable: p.s > sa + 1 && p.s < sb - 1 });
  }
  const p0 = samples[0];
  const stripe = { index: 13, s: 0, x: p0.x, z: p0.z, tx: p0.tx, tz: p0.tz, nx: p0.nx, nz: p0.nz, half: half + 1, skippable: false };

  // surfaces: wet seams across the width, salt ribbons down the middle; never on the dry approach or the chord window
  const surfaces = [];
  const dry = (s0, s1) => !(s1 > sa - 60 && s0 < sb + 20) && !(s0 < 60 || s1 > length - 40);
  for (const f of spec.wet) {
    const s0 = f * length;
    if (dry(s0, s0 + 12)) surfaces.push({ kind: 'wet', s0, s1: s0 + 12, lat: 99 });
  }
  for (const [f, len] of spec.salt) {
    const s0 = f * length;
    if (dry(s0, s0 + len * 2)) surfaces.push({ kind: 'salt', s0, s1: s0 + len * 2, lat: 3.5 });
  }

  // grid: staggered 2x3 behind the stripe, 7 m rows, 3.4 m lanes
  const grid = [];
  for (let slot = 0; slot < 6; slot++) {
    const row = Math.floor(slot / 2);
    const lane = slot % 2 === 0 ? 1 : -1;
    const back = 5 + row * 7 + (lane < 0 ? 3.5 : 0);
    const si = (n - Math.round(back / ds)) % n;
    const p = samples[si];
    grid.push({ x: p.x + p.nx * lane * 3.2, z: p.z + p.nz * lane * 3.2, h: Math.atan2(p.tz, p.tx), s: p.s });
  }

  // pickup rows: straight, outside line beside the sluice, merge
  const pickups = [];
  const rows = [
    { s: 62, label: 'straight' },
    { s: sb - 26, label: 'outside' },
    { s: sb + 14, label: 'merge' },
  ];
  for (const row of rows) {
    const i = Math.round(row.s / ds) % n;
    const p = samples[i];
    for (const off of [-4.2, 0, 4.2]) {
      pickups.push({ x: p.x + p.nx * off, z: p.z + p.nz * off, row: row.label, s: p.s });
    }
  }

  // scenery
  const props = [];
  const pylonA = strip.pts[0];
  for (const sgn of [-1, 1]) {
    props.push({ kind: 'pylon', x: pylonA.x + pylonA.nx * sgn * (chordHalf + 0.8), z: pylonA.z + pylonA.nz * sgn * (chordHalf + 0.8), label: 'II' });
  }
  const sweepSide = -chord.side;
  for (let t = 0; t < 3; t++) {
    const p = samples[(chord.ia + 8 + t * 10) % n];
    props.push({ kind: 'sweeper', x: p.x + p.nx * sweepSide * (half + 1.2), z: p.z + p.nz * sweepSide * (half + 1.2), stripe: t });
  }
  const mid = samples[Math.round((chord.ia + chord.ib) / 2) % n];
  props.push({ kind: 'sock', x: mid.x - mid.nx * chord.side * 60, z: mid.z - mid.nz * chord.side * 60 });
  for (let b = 0; b < 7; b++) {
    const i = Math.floor((b / 7) * n + (spec.n * 13) % 17);
    const p = samples[i % n];
    props.push({ kind: 'boat', x: p.x - p.nx * spec.dir * (half + 55 + (b % 3) * 25), z: p.z - p.nz * spec.dir * (half + 55 + (b % 3) * 25), tone: b % 3 });
  }
  for (let b = 0; b < 10; b++) {
    const p = samples[(b * 37 + 5) % n];
    props.push({ kind: 'post', x: p.x + p.nx * (half + 1.6) * (b % 2 ? 1 : -1), z: p.z + p.nz * (half + 1.6) * (b % 2 ? 1 : -1) });
  }
  const exitPost = samples[(chord.ib + 3) % n];
  for (const sgn of [-1, 1]) props.push({ kind: 'exitpost', x: exitPost.x + exitPost.nx * sgn * (chordHalf + 1), z: exitPost.z + exitPost.nz * sgn * (chordHalf + 1) });

  const course = {
    id, name: spec.name, theme: spec.theme, dir: spec.dir,
    samples, ds, length, width: spec.width, half, count: n,
    chord: { ...chord, strip: strip.pts, half: chordHalf, len: strip.len, tx: strip.tx, tz: strip.tz, sa, sb, saving: chord.saving },
    gates, stripe, surfaces, grid, pickups, props,
    straight: st.len * ds,
  };
  cache.set(id, course);
  return course;
}

export function trackStats(id) {
  const c = buildCourse(id);
  let minR = Infinity;
  for (const p of c.samples) if (Math.abs(p.k) > 1e-9) minR = Math.min(minR, 1 / Math.abs(p.k));
  // angle between the chord direction and the road tangent at the chord's entry sample, in radians
  const entry = c.samples[c.chord.ia];
  const dev = Math.acos(clamp(c.chord.dx * entry.tx + c.chord.dz * entry.tz, -1, 1));
  return { id, length: c.length, width: c.width, minRadius: minR, straight: c.straight, saving: c.chord.saving, sa: c.chord.sa, sb: c.chord.sb, dev };
}

export function surfaceAt(course, s, lateral) {
  for (const z of course.surfaces) {
    if (s >= z.s0 && s <= z.s1 && Math.abs(lateral) <= z.lat) return z.kind;
  }
  return 'plank';
}
