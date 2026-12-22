// Ordered gate progress: swept crossings, lap arming, legal merge credit and rank scores.
import { wrapDelta } from './road.js';

function segmentCross(a, b, g) {
  // kart path a->b against gate segment p +- n*half; returns fraction along a->b or -1
  const px = g.x - g.nx * g.half, pz = g.z - g.nz * g.half;
  const rx = b.x - a.x, rz = b.z - a.z;
  const sx = 2 * g.nx * g.half, sz = 2 * g.nz * g.half;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const qx = px - a.x, qz = pz - a.z;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return -1;
  return t;
}

// Sweeps one tick of nose travel. Returns a list of {type, gate, frac}.
export function crossGates(course, k, oldNose, nose) {
  const out = [];
  if (Math.hypot(nose.x - oldNose.x, nose.z - oldNose.z) > 8) return out; // bounded: teleports earn nothing
  const all = course.gates.concat([course.stripe]);
  for (const g of all) {
    const t = segmentCross(oldNose, nose, g);
    if (t < 0) continue;
    const forward = (nose.x - oldNose.x) * g.tx + (nose.z - oldNose.z) * g.tz > 0;
    if (!forward) { out.push({ type: 'backwards', gate: g.index, frac: t }); continue; }
    if (g.index === 13) {
      if (k.nextGate === 0) {
        k.nextGate = 1; k.lap = 1; k.lastGate = 0;
        out.push({ type: 'arm', gate: 13, frac: t });
      } else if (k.nextGate === 13) {
        k.lapsDone++; k.lap = k.lapsDone + 1; k.nextGate = 1; k.lastGate = 0;
        out.push({ type: 'lap', gate: 13, frac: t });
      } else out.push({ type: 'outoforder', gate: 13, frac: t });
    } else if (g.index === k.nextGate) {
      k.nextGate++; k.gatesPassed++; k.lastGate = g.index;
      out.push({ type: 'gate', gate: g.index, frac: t });
    } else out.push({ type: 'outoforder', gate: g.index, frac: t });
  }
  return out;
}

// A legal merge off the sluice credits the gates the chord skipped, only when the next one expected lay inside it.
export function creditMerge(course, k) {
  const gates = course.gates;
  const inside = gates.filter((g) => g.skippable);
  if (!inside.length) return false;
  const first = inside[0].index, last = inside[inside.length - 1].index;
  if (k.nextGate >= first && k.nextGate <= last) {
    k.gatesPassed += last + 1 - k.nextGate;
    k.nextGate = last + 1;
    k.lastGate = last;
    return true;
  }
  return false;
}

// Tracks legal route distance; a jump over 6 m in one tick freezes credit until the old sample is regained.
export function updateLegal(course, k, loc, transitioned) {
  const L = course.length;
  if (transitioned) { k.legalS = loc.s; return; }
  const d = wrapDelta(loc.s - k.legalS, L);
  if (Math.abs(d) <= 6) k.legalS = (loc.s + L) % L;
}

export function gateS(course, index) {
  if (index <= 0 || index >= 13) return 0;
  return course.gates[index - 1].s;
}

// Higher is further ahead. Finished karts rank above everyone by time (set by the race).
export function progressScore(course, k) {
  const L = course.length;
  if (k.nextGate === 0) return -1000 + wrapDelta(k.legalS, L);
  const gs = gateS(course, k.lastGate);
  const frac = Math.min(Math.max(wrapDelta(k.legalS - gs, L), 0), 400);
  return k.lapsDone * 100000 + k.nextGate * 1000 + frac * 0.9;
}
