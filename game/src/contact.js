// Contacts: kart-vs-kart separation, rail clamp with a one-time speed cost, and the one-revolution spin hit.
import { IMMUNE_TICKS, RADIUS, SPIN_TICKS } from './config.js';

// Returns 'spun' | 'blocked' | 'immune'. A spin clears charge, scrubs speed once and grants immunity.
export function spinKart(k, tick, events) {
  if (tick < k.immune || k.spin > 0 || k.finished) return 'immune';
  if (tick < k.shield) {
    k.shield = -1;
    if (events) events.push({ t: tick, type: 'block', id: k.id, x: k.x, z: k.z });
    return 'blocked';
  }
  k.spin = SPIN_TICKS;
  k.spinAccum = 0;
  k.immune = tick + IMMUNE_TICKS;
  k.slide.on = false; k.slide.sign = 0; k.slide.valid = 0; k.slide.invalid = 0; k.slide.tier = 0;
  k.boost = 0; k.exitJet = false; k.permit = -1;
  k.vx *= 0.45; k.vz *= 0.45;
  k.spinCount++;
  if (events) events.push({ t: tick, type: 'spin', id: k.id, x: k.x, z: k.z });
  return 'spun';
}

// Equal separation of overlapping 1.15 m discs.
export function resolveContacts(karts, tick, events) {
  const min = RADIUS * 2;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-6;
      const nx = d2 > 1e-10 ? dx / d : 1, nz = d2 > 1e-10 ? dz / d : 0;
      const push = (min - d) / 2;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      // exchange the closing velocity along the normal (soft, no spin)
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) {
        a.vx += nx * rel * 0.5; a.vz += nz * rel * 0.5;
        b.vx -= nx * rel * 0.5; b.vz -= nz * rel * 0.5;
        if (events && tick % 12 === 0) events.push({ t: tick, type: 'bump', id: a.id, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      }
    }
  }
}

// Clamp a kart that left its strip. Costs speed x0.55 once per contact and wipes slide, permit and thrust.
export function railClamp(k, loc, tick, events) {
  if (loc.inside) {
    if (Math.abs(loc.offset) < loc.half - 0.6) k.railTouch = false;
    return false;
  }
  let contact = false;
  const side = Math.sign(loc.offset);
  const lim = loc.half - RADIUS;
  k.x = loc.cx + loc.nx * side * lim;
  k.z = loc.cz + loc.nz * side * lim;
  const vn = k.vx * loc.nx * side + k.vz * loc.nz * side;
  if (vn > 0) {
    k.vx -= loc.nx * side * vn;
    k.vz -= loc.nz * side * vn;
  }
  if (!k.railTouch) {
    k.railTouch = true;
    contact = true;
    k.vx *= 0.55; k.vz *= 0.55;
    k.slide.on = false; k.slide.sign = 0; k.slide.valid = 0; k.slide.invalid = 0; k.slide.tier = 0;
    k.boost = 0; k.exitJet = false; k.permit = -1;
    if (events) events.push({ t: tick, type: 'rail', id: k.id, x: k.x, z: k.z });
  }
  return contact;
}
