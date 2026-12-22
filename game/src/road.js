// Road lookup: which connected strip a point is on, arc length s, lateral offset, curvature, surface.
// The sluice chord is a second strip that only opens to a kart holding a fresh tier II+ release permit.
import { surfaceAt } from './courses.js';

export const SURFACE = {
  plank: { grip: 1, cap: 1, accel: 1, loseCharge: false },
  wet: { grip: 0.76, cap: 1, accel: 0.76, loseCharge: false },
  salt: { grip: 1, cap: 0.58, accel: 1, loseCharge: true },
};

export function newHint() {
  return { edge: 'main', mi: -1 };
}

function nearestMain(course, x, z, hintIndex) {
  const n = course.count, S = course.samples;
  let best = 0, bd = Infinity;
  if (hintIndex < 0) {
    for (let i = 0; i < n; i++) {
      const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  } else {
    for (let o = -60; o <= 60; o++) {
      const i = (hintIndex + o + n) % n;
      const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  }
  return best;
}

// hint is mutated: hint.edge and hint.mi persist between ticks.
function wrapAngleRoad(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// vHeading (optional) is the kart's direction of travel, used to decide whether it is aimed down the chord.
export function locate(course, x, z, hint, permitActive, vHeading) {
  const S = course.samples, n = course.count, ch = course.chord;
  const A = ch.strip[0];
  const mi = nearestMain(course, x, z, hint.mi);
  const m = S[mi];
  const ex = x - m.x, ez = z - m.z;
  const mainOffset = ex * m.nx + ez * m.nz;
  let mainS = m.s + ex * m.tx + ez * m.tz;
  if (mainS < 0) mainS += course.length;
  if (mainS >= course.length) mainS -= course.length;

  const cdx = x - A.x, cdz = z - A.z;
  const f = (cdx * ch.tx + cdz * ch.tz) / ch.len;
  const co = cdx * -ch.tz + cdz * ch.tx;
  let edge = hint.edge, entered = false, exited = false, creditMerge = false;

  if (edge === 'cut') {
    const insideChord = Math.abs(co) <= ch.half;
    if (f >= 0.97) {
      edge = 'main';
      exited = true;
      creditMerge = Math.abs(mainS - ch.sb) <= 14 && Math.abs(mainOffset) <= course.half;
    } else if (!insideChord && Math.abs(mainOffset) <= course.half && f < 0.97) {
      edge = 'main';
      exited = true;
      creditMerge = f > 0.8 && Math.abs(mainS - ch.sb) <= 14;
    }
  } else if (permitActive && f >= -0.05 && f <= 0.6 && Math.abs(co) < 2.8 && mainOffset * ch.side >= 1.0) {
    // commit only when aimed down the chord, so driving past the mouth never trades thrust by accident
    const aligned = vHeading === undefined || Math.abs(wrapAngleRoad(vHeading - Math.atan2(ch.tz, ch.tx))) < 0.9;
    if (aligned) { edge = 'cut'; entered = true; }
  }
  hint.edge = edge;
  const loc = { edge, entered, exited, creditMerge, mainOffset, mainS, mi, f };
  if (edge === 'cut') {
    const fc = Math.min(Math.max(f, 0), 1);
    loc.offset = co;
    loc.half = ch.half;
    loc.s = ch.sa + fc * (ch.sb - ch.sa);
    loc.tx = ch.tx; loc.tz = ch.tz;
    loc.nx = -ch.tz; loc.nz = ch.tx;
    loc.k = 0;
    loc.surface = 'plank';
    hint.mi = Math.round(loc.s / course.ds) % n;
    loc.cx = A.x + ch.tx * fc * ch.len;
    loc.cz = A.z + ch.tz * fc * ch.len;
  } else {
    loc.offset = mainOffset;
    loc.half = course.half;
    loc.s = mainS;
    loc.tx = m.tx; loc.tz = m.tz; loc.nx = m.nx; loc.nz = m.nz;
    loc.k = m.k;
    loc.surface = surfaceAt(course, mainS, mainOffset);
    hint.mi = mi;
    loc.cx = m.x; loc.cz = m.z;
  }
  loc.inside = Math.abs(loc.offset) <= loc.half;
  return loc;
}

export function wrapDelta(d, length) {
  if (d > length / 2) return d - length;
  if (d < -length / 2) return d + length;
  return d;
}
