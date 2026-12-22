// Items: buoy pickups, weighted draws, six distinct effects and the live attacks they leave on the track.
import { ITEMS } from './config.js';
import { spinKart } from './contact.js';
import { grantBoost } from './drift.js';

const RESPAWN = 240; // 2 s
const PICK_R = 2.2;

export function drawItem(race, k) {
  const rank = race.order.indexOf(k.id);
  const w = ITEMS.map((it) => ((rank >= 3 && (it.id === 'jet' || it.id === 'pulse')) ? 3 : 1));
  const total = w.reduce((a, b) => a + b, 0);
  let r = race.rngLoot.next() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return ITEMS[i].id;
  }
  return ITEMS[0].id;
}

export function collectPickups(race) {
  const t = race.tick;
  for (const p of race.pickups) {
    if (t < p.until) continue;
    for (const k of race.karts) {
      if (k.out || k.spin > 0) continue;
      if (Math.hypot(k.x - p.x, k.z - p.z) <= PICK_R) {
        p.until = t + RESPAWN;
        if (!k.item) {
          k.item = drawItem(race, k);
          race.events.push({ t, type: 'pickup', id: k.id, x: p.x, z: p.z, item: k.item });
        } else race.events.push({ t, type: 'pickupFull', id: k.id, x: p.x, z: p.z });
        break;
      }
    }
  }
}

function nearestAhead(race, k, maxDist) {
  let best = null, bd = maxDist;
  const fx = Math.cos(k.h), fz = Math.sin(k.h);
  for (const o of race.karts) {
    if (o === k || o.out) continue;
    const dx = o.x - k.x, dz = o.z - k.z;
    const d = Math.hypot(dx, dz);
    if (d < bd && dx * fx + dz * fz > 0) { best = o; bd = d; }
  }
  return best;
}

// Returns true when the item was consumed.
export function useItem(race, k) {
  const t = race.tick;
  const item = k.item;
  if (!item || k.spin > 0 || k.out) return false;
  const fx = Math.cos(k.h), fz = Math.sin(k.h);
  if (item === 'jet') {
    grantBoost(k, 132);
  } else if (item === 'bubble') {
    k.shield = t + 360;
  } else if (item === 'pulse') {
    race.attacks.push({ type: 'pulse', owner: k.id, t0: t, fire: t + 42 });
  } else if (item === 'dart') {
    race.attacks.push({ type: 'dart', owner: k.id, t0: t, x: k.x + fx * 1.8, z: k.z + fz * 1.8, dx: fx, dz: fz, travelled: 0 });
  } else if (item === 'snare') {
    race.attacks.push({ type: 'snare', owner: k.id, t0: t, x: k.x - fx * 2.6, z: k.z - fz * 2.6 });
  } else if (item === 'siphon') {
    const target = nearestAhead(race, k, 22);
    if (!target) return false;
    race.attacks.push({ type: 'siphon', owner: k.id, target: target.id, t0: t });
  }
  k.item = null;
  race.events.push({ t, type: 'use', id: k.id, item, x: k.x, z: k.z });
  return true;
}

function kartById(race, id) { return race.karts[id]; }

export function stepAttacks(race) {
  const t = race.tick;
  const keep = [];
  for (const a of race.attacks) {
    const owner = kartById(race, a.owner);
    let alive = true;
    if (a.type === 'pulse') {
      if (t >= a.fire) {
        for (const o of race.karts) {
          if (o === owner || o.out) continue;
          if (Math.hypot(o.x - owner.x, o.z - owner.z) <= 9) spinKart(o, t, race.events);
        }
        race.events.push({ t, type: 'pulseBurst', id: owner.id, x: owner.x, z: owner.z });
        alive = false;
      } else {
        for (const o of race.karts) {
          if (o !== owner && Math.hypot(o.x - owner.x, o.z - owner.z) <= 11) o.attackWarn = t + 6;
        }
      }
    } else if (a.type === 'dart') {
      const age = t - a.t0;
      if (age >= 36) {
        const step = 48 / 120;
        a.x += a.dx * step; a.z += a.dz * step; a.travelled += step;
        for (const o of race.karts) {
          if (o === owner || o.out) continue;
          if (Math.hypot(o.x - a.x, o.z - a.z) <= 1.4) {
            spinKart(o, t, race.events);
            alive = false;
            break;
          }
        }
        if (age >= 36 + 168) alive = false;
      } else {
        // telegraph: warn anyone standing near the ray
        for (const o of race.karts) {
          if (o === owner) continue;
          const rx = o.x - a.x, rz = o.z - a.z;
          const along = rx * a.dx + rz * a.dz;
          const side = Math.abs(rx * -a.dz + rz * a.dx);
          if (along > 0 && along < 70 && side < 3) o.attackWarn = t + 6;
        }
      }
    } else if (a.type === 'snare') {
      const age = t - a.t0;
      if (age > 72 + 720) alive = false;
      else if (age >= 72) {
        for (const o of race.karts) {
          if (o.out) continue;
          if (Math.hypot(o.x - a.x, o.z - a.z) <= 1.7) {
            const r = spinKart(o, t, race.events);
            if (r !== 'immune') { alive = false; break; }
          }
        }
      }
    } else if (a.type === 'siphon') {
      const target = kartById(race, a.target);
      const d = Math.hypot(target.x - owner.x, target.z - owner.z);
      const age = t - a.t0;
      if (age > 144 || d > 26 || t < target.shield || target.out || owner.spin > 0) {
        alive = false;
      } else {
        target.slowUntil = t + 2;
        if (age % 24 < 12) grantBoost(owner, 12);
      }
    }
    if (alive) keep.push(a);
  }
  race.attacks = keep;
}
