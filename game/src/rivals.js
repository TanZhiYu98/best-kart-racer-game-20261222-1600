// Rival and reference driver: planLine(race, kart) turns the same inputs a player has into an intent.
// Seeded line errors only; no rubber band. Personalities and crews bias lines, drifts and item use.
import { clamp, wrapAngle } from './config.js';

const NO_INPUT = { steer: 0, throttle: 0, brake: 0, drift: false, fire: false };
export { NO_INPUT };

function pointAhead(course, k, dist, lateral) {
  const loc = k.loc;
  if (loc.edge === 'cut') {
    const ch = course.chord;
    const f = loc.f + dist / ch.len;
    if (f < 1) {
      const A = ch.strip[0];
      return { x: A.x + ch.tx * f * ch.len + -ch.tz * lateral * 0.3, z: A.z + ch.tz * f * ch.len + ch.tx * lateral * 0.3, k: 0 };
    }
    const over = (f - 1) * ch.len;
    const i = (Math.round(ch.sb / course.ds) + Math.round(over / course.ds)) % course.count;
    const p = course.samples[i];
    return { x: p.x + p.nx * lateral, z: p.z + p.nz * lateral, k: p.k };
  }
  const i = (loc.mi + Math.max(1, Math.round(dist / course.ds))) % course.count;
  const p = course.samples[i];
  return { x: p.x + p.nx * lateral, z: p.z + p.nz * lateral, k: p.k };
}

function curveAhead(course, k, dist) {
  const n = course.count;
  const base = k.loc.mi;
  let worst = 0, signed = 0;
  const steps = Math.round(dist / course.ds);
  for (let j = 1; j <= steps; j += 2) {
    const kk = course.samples[(base + j) % n].k;
    if (Math.abs(kk) > worst) { worst = Math.abs(kk); signed = kk; }
  }
  return { worst, signed };
}

export function newProfile(race, k, rival, crew, reference) {
  return {
    reference: !!reference,
    rival: rival || null,
    crew,
    wantCut: true,
    cutLap: -1,
    huntId: -1, huntStart: 0, huntSkipId: -1, huntSkipUntil: 0,
    sidestepUntil: -1,
    sidestepDir: 1,
    holdItems: false,
    seedBias: (race.rngAi.next() - 0.5) * 1.2,
  };
}

function rollCut(race, k, prof) {
  if (prof.cutLap === k.lapsDone) return;
  prof.cutLap = k.lapsDone;
  if (prof.reference) { prof.wantCut = true; return; }
  prof.wantCut = race.rngAi.next() < prof.crew.cut;
}

function itemIntent(race, k, prof, curveWorst) {
  if (!k.item || prof.holdItems) return false;
  const st = prof.crew && prof.crew.aggressive;
  const rival = prof.rival;
  const fx = Math.cos(k.h), fz = Math.sin(k.h);
  let ahead = null, ad = 1e9, behind = null, bd = 1e9, near = 1e9;
  for (const o of race.karts) {
    if (o === k || o.out) continue;
    const dx = o.x - k.x, dz = o.z - k.z;
    const d = Math.hypot(dx, dz);
    const along = dx * fx + dz * fz;
    if (d < near) near = d;
    if (along > 0 && d < ad) { ad = d; ahead = { o, d, along, side: Math.abs(dx * -fz + dz * fx) }; }
    if (along < 0 && d < bd) { bd = d; behind = { o, d }; }
  }
  switch (k.item) {
    case 'jet': return curveWorst < 0.004 && (st || k.boost < 30);
    case 'bubble': return (rival && rival.trait === 'earlyShield') || race.tick < k.attackWarn;
    case 'pulse': return near <= (st ? 11 : 8);
    case 'dart': return !!ahead && ahead.d < 44 && ahead.d > 5 && ahead.side < (st ? 2.6 : 1.6);
    case 'snare': return !!behind && behind.d < 20 && behind.d > 3 && (st || behind.d < 12);
    case 'siphon': return !!ahead && ahead.d <= 20;
    default: return false;
  }
}

export function planLine(race, k, prof) {
  const course = race.course;
  const loc = k.loc;
  const t = race.tick;
  const speed = Math.hypot(k.vx, k.vz);
  const rival = prof.rival;
  rollCut(race, k, prof);

  const ch0 = course.chord;
  const look = clamp(7 + speed * 0.28, 7, 16);
  const near = curveAhead(course, k, 36);
  const far = curveAhead(course, k, 60);
  // racing line: swing outside on the approach, let the drift carry the kart toward the apex, finish wide
  let lateral = 0;
  if (k.slide.on) lateral = -k.slide.sign * 2.2;
  else if (Math.abs(loc.k) >= 0.011) lateral = clamp(loc.k * 60, -2, 2);
  else if (far.worst >= 0.011) lateral = -Math.sign(far.signed) * 3.6;
  if (rival && rival.trait === 'gateSeeker') lateral *= 0.35;
  lateral += prof.seedBias * 0.5;
  if (prof.crew && prof.crew.outside > 0.5 && loc.edge === 'main') lateral = clamp(lateral - Math.sign(far.signed || 1) * 1.6, -5, 5);
  if (t < prof.sidestepUntil) lateral += prof.sidestepDir * 3.2;
  else if (t < k.attackWarn) {
    prof.sidestepUntil = t + 50;
    // the reference driver never draws from the shared AI stream, so a replayed tape (which has no planner) stays in step
    prof.sidestepDir = (prof.reference ? 0.25 : race.rngAi.next()) < 0.5 ? -1 : 1;
  }
  lateral = clamp(lateral, -course.half + 2.4, course.half - 2.4);
  // hugging a rail: aim back toward the middle so a wall scrape never turns into a pin
  if (Math.abs(loc.offset) > loc.half - 2.2) lateral = loc.offset * 0.1;
  // look 0.8 s ahead along the sideways velocity; if that ends on a rail, aim for the far side of the lane
  const sideVel = k.vx * loc.nx + k.vz * loc.nz;
  const predicted = loc.offset + sideVel * 0.8;
  const nearMouth = prof.wantCut && loc.edge === 'main' && ((ch0.sa - loc.s + course.length) % course.length < 40 || (loc.s - ch0.sa + course.length) % course.length < 30);
  if (Math.abs(predicted) > loc.half - 1.5 && !nearMouth) lateral = -Math.sign(predicted) * 2.2;

  let target = pointAhead(course, k, look, lateral);

  // sluice: aim into the chord with a fresh permit
  const ch = course.chord;
  const sNow = loc.edge === 'main' ? loc.s : ch.sa;
  const toSa = (ch.sa - sNow + course.length) % course.length;
  if (loc.edge === 'main' && prof.wantCut && t <= k.permit && (toSa < 24 || (sNow - ch.sa < 22 && sNow >= ch.sa))) {
    const A = ch.strip[0];
    target = { x: A.x + ch.tx * ch.len * 0.3, z: A.z + ch.tz * ch.len * 0.3, k: 0 };
  }

  // buoy hunters detour to a nearby live pickup
  if (rival && rival.trait === 'buoyHunter' && loc.edge === 'main') {
    for (let pi = 0; pi < race.pickups.length; pi++) {
      const p = race.pickups[pi];
      if (t < p.until || (prof.huntSkipId === pi && t < prof.huntSkipUntil)) continue;
      const dx = p.x - k.x, dz = p.z - k.z;
      const d = Math.hypot(dx, dz);
      const pickupOffset = loc.offset + dx * loc.nx + dz * loc.nz;
      if (d < 30 && d > 4 && Math.abs(pickupOffset) < loc.half - 1.5 && dx * Math.cos(k.h) + dz * Math.sin(k.h) > 0) {
        if (prof.huntId !== pi) { prof.huntId = pi; prof.huntStart = t; }
        // a detour that has not paid off in 1.5 s is dropped for 10 s, so a hunter never crawls after a buoy
        if (t - prof.huntStart > 180) { prof.huntSkipId = pi; prof.huntSkipUntil = t + 1200; prof.huntId = -1; continue; }
        target = { x: p.x, z: p.z, k: 0 };
        break;
      }
    }
  }

  const want = Math.atan2(target.z - k.z, target.x - k.x);
  // steer against the direction of travel, not the nose, so a slipping kart does not over-correct
  const travel = speed > 5 ? Math.atan2(k.vz, k.vx) : k.h;
  const err = wrapAngle(want - travel);
  let steer = clamp(err * 2.0, -1, 1);
  // speed: brake for bends the yaw limit cannot hold
  const omega = k.cls.yaw * Math.PI / 180 * 0.85;
  const margin = rival && rival.trait === 'lateBrake' ? 1.12 : 0.95;
  const vCorner = near.worst > 1e-4 ? (omega / near.worst) * margin : 99;
  let brake = 0, throttle = 1;
  if (speed > vCorner && !k.slide.on) { brake = clamp((speed - vCorner) / 6, 0, 1); throttle = 0; }
  if (Math.abs(err) > 1.3) { throttle = 0.3; if (speed > 10) brake = 0.6; }

  // drift: start into a long enough bend, hold to its exit, release for the boost
  let drift = false;
  const sl = k.slide;
  const bendLen = curveAhead(course, k, 22);
  if (sl.on) {
    drift = true;
    const kSoon = course.samples[(loc.mi + Math.round(9 / course.ds)) % course.count].k;
    const exiting = Math.abs(kSoon) < 0.0125 || kSoon * sl.sign < 0;
    const chain = rival && rival.trait === 'driftChain';
    if ((exiting && sl.tier >= 1) || (chain && sl.tier >= 1 && Math.abs(bendLen.signed) < 0.02) || (exiting && sl.invalid > 3)) drift = false;
    if (sl.tier === 3 && exiting) drift = false;
    // the slide is creeping onto the inner rail: let go before the wall takes the charge
    if (loc.offset * sl.sign > loc.half - 3.4) drift = false;
    // heading for the sluice: let go at tier II so the permit is fresh when the mouth arrives
    if (prof.wantCut && sl.tier >= 2 && toSa < 26 && toSa > -2) drift = false;
  } else if (speed >= 17 && Math.abs(loc.k) >= 0.011 && Math.abs(bendLen.signed) >= 0.011 && loc.edge === 'main' && !(prof.wantCut && t <= k.permit)) {
    if (Math.abs(steer) < 0.5) steer = Math.sign(loc.k) * 0.5;
    // only commit to a slide once the nose is roughly on the line: a drift cannot repair a big heading error
    if (steer * loc.k > 0 && Math.abs(err) < 0.4) drift = true;
  }
  // inside a drift the line is tuned by degree only: never reverse, which would cancel the charge
  if (sl.on) steer = sl.sign * clamp(0.42 + err * sl.sign * 1.5, 0.12, 1);

  const fire = itemIntent(race, k, prof, near.worst);
  return { steer, throttle, brake, drift, fire };
}
