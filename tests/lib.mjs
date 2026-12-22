// Shared test helpers: a tiny check collector and single-kart drive harnesses.
import { COUNTDOWN_TICKS, HZ } from '../game/src/config.js';
import { createRace, stepRace } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';
import { locate } from '../game/src/road.js';

let total = 0, failed = 0;
export function check(name, ok, detail = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}
export function finish(label) {
  console.log(`${label}: ${total - failed}/${total} checks passed`);
  if (failed) process.exitCode = 1;
}
export const fx = (v, n = 3) => Number(v).toFixed(n);

// A race with the five rivals parked (out) so one kart can be driven in isolation.
export function soloRace(config, seed = 11) {
  const race = createRace(config, seed);
  for (let i = 1; i < 6; i++) { race.karts[i].out = true; race.karts[i].outTick = 0; race.karts[i].parked = true; race.karts[i].x = 9999 + i * 10; race.karts[i].z = 9999; }
  race.tick = COUNTDOWN_TICKS + 10;
  race.phase = 'racing';
  return race;
}

// Teleport the player onto the centreline at arc length s with heading along the track and a given speed.
export function placeAt(race, s, speed, offset = 0) {
  const c = race.course;
  const i = Math.round(s / c.ds) % c.count;
  const p = c.samples[i];
  const k = race.karts[0];
  k.x = p.x + p.nx * offset; k.z = p.z + p.nz * offset;
  k.h = Math.atan2(p.tz, p.tx);
  k.vx = Math.cos(k.h) * speed; k.vz = Math.sin(k.h) * speed;
  k.steer = 0; k.boost = 0; k.permit = -1; k.spin = 0; k.immune = -1; k.shield = -1;
  k.slide.on = false; k.slide.valid = 0; k.slide.invalid = 0; k.slide.tier = 0; k.slide.sign = 0;
  k.hint.edge = 'main'; k.hint.mi = -1; k.railTouch = false; k.lock = 0; k.stuck = 0;
  k.loc = locate(c, k.x, k.z, k.hint, false);
  k.legalS = s; k.nextGate = 1; k.lastGate = 0; k.lap = 1;
  return k;
}

// Runs the planner for the player until s reaches sEnd (wrapped); returns {ticks, rails, vEnd}.
export function runSegment(race, sEnd, driftMode, opts = {}) {
  const k = race.karts[0];
  const L = race.course.length;
  const start = race.tick;
  const rails0 = race.stats.rails;
  let guard = 0;
  const s0 = k.loc.s;
  const span = ((sEnd - s0) % L + L) % L;
  while (guard++ < 4000) {
    const progressed = ((k.loc.s - s0) % L + L) % L;
    if (progressed >= span && progressed < L / 2) break;
    const it = planLine(race, k, race.profiles[0]);
    if (driftMode === 'none') it.drift = false;
    if (driftMode === 'hold') it.drift = true;
    if (opts.override) opts.override(it, k, progressed);
    stepRace(race, { 0: it });
  }
  return { ticks: race.tick - start, rails: race.stats.rails - rails0, vEnd: Math.hypot(k.vx, k.vz), seconds: (race.tick - start) / HZ };
}
