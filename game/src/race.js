// The race simulation: createRace builds the grid, stepRace advances exactly one fixed 120 Hz tick.
// Order per tick: countdown -> intents -> drive -> contacts -> items -> swept gates -> rank -> finish.
import {
  COUNTDOWN_TICKS, DT, EXIT_JET_TICKS, HZ, PLAYER, RIVALS, classById, crewById, itemById, modeById, clamp, wrapAngle,
} from './config.js';
import { createRng, deriveSeed, hashNumbers } from './rng.js';
import { buildCourse } from './courses.js';
import { SURFACE, locate } from './road.js';
import { createKart, drive, driveSpin } from './handling.js';
import { grantBoost, updateSlide } from './drift.js';
import { railClamp, resolveContacts } from './contact.js';
import { creditMerge, crossGates, progressScore, updateLegal } from './progress.js';
import { collectPickups, drawItem, stepAttacks, useItem } from './items.js';
import { NO_INPUT, newProfile, planLine } from './rivals.js';

const DNF_TIMEOUT = 20 * HZ;

export function createRace(config, seed) {
  const course = buildCourse(config.track);
  const mode = modeById(config.mode);
  const cls = classById(config.cls);
  const crew = crewById(config.crew);
  const laps = config.laps || mode.laps;
  const race = {
    config: { ...config }, seed, course, mode, laps, crew,
    phase: 'countdown', tick: 0, karts: [], pickups: [], attacks: [], events: [], order: [],
    rngAi: createRng(deriveSeed(seed, 11)), rngLoot: createRng(deriveSeed(seed, 23)),
    profiles: [], elimRound: 0, elimOrder: [], finishOrder: [], results: null, doneTick: -1,
    playerFinishTick: -1, stats: { cuts: 0, outOfOrder: 0, backwards: 0, rails: 0, spins: 0 },
  };
  const names = [PLAYER].concat(RIVALS);
  // gridOrder[slot] = kart id; the default puts the player in slot 3 (fourth of six)
  const gridOrder = config.gridOrder || [1, 2, 3, 0, 4, 5];
  const slotOf = {};
  gridOrder.forEach((id, slot) => { slotOf[id] = slot; });
  for (let id = 0; id < 6; id++) {
    const rival = id === 0 ? null : RIVALS[id - 1];
    const k = createKart(id, cls, course.grid[slotOf[id]], rival ? rival.pace : 0);
    k.name = names[id].name; k.color = names[id].color;
    k.lastX = k.x; k.lastZ = k.z;
    k.legalS = ((course.grid[slotOf[id]].s) + course.length) % course.length;
    k.loc = locate(course, k.x, k.z, k.hint, false);
    race.karts.push(k);
    race.profiles.push(newProfile(race, k, rival, crew, id === 0));
  }
  for (const p of course.pickups) race.pickups.push({ x: p.x, z: p.z, until: 0, row: p.row });
  race.order = race.karts.map((k) => k.id);
  race.karts[0].item = config.item;
  for (let id = 1; id < 6; id++) race.karts[id].item = drawItem(race, race.karts[id]);
  race.slotOf = slotOf;
  return race;
}

function intentFor(race, k, inputs) {
  const t = race.tick;
  if (race.phase === 'countdown' || t < COUNTDOWN_TICKS) return NO_INPUT;
  if (k.out) return { steer: 0, throttle: 0, brake: 1, drift: false, fire: false };
  if (k.id === 0 && !k.finished) {
    const it = inputs && inputs[0];
    if (it) return it;
    return NO_INPUT;
  }
  return planLine(race, k, race.profiles[k.id]);
}

function rankOrder(race) {
  const course = race.course;
  const scores = race.karts.map((k) => {
    let s;
    if (k.finished) s = 1e9 - k.finishTime * 1000;
    else if (k.out) s = -1e8 + k.outTick;
    else s = progressScore(course, k);
    return { id: k.id, s };
  });
  scores.sort((a, b) => (b.s - a.s) || (a.id - b.id));
  race.order = scores.map((e) => e.id);
}

function resetKart(race, k) {
  const course = race.course;
  const g = k.lastGate === 0 ? course.stripe : course.gates[k.lastGate - 1];
  const h = Math.atan2(g.tz, g.tx);
  // an unarmed kart (start line not yet crossed) goes 6 m behind the stripe, so its first forward crossing arms the lap
  const back = k.nextGate === 0 ? 6 : 0;
  k.x = g.x - g.tx * back; k.z = g.z - g.tz * back; k.h = h; k.vx = 0; k.vz = 0; k.steer = 0;
  k.slide.on = false; k.slide.sign = 0; k.slide.valid = 0; k.slide.invalid = 0; k.slide.tier = 0;
  k.boost = 0; k.exitJet = false; k.permit = -1; k.spin = 0; k.lock = 180; k.stuck = 0;
  k.hint.edge = 'main'; k.hint.mi = -1; k.railTouch = false;
  k.loc = locate(course, k.x, k.z, k.hint, false);
  k.legalS = back ? (g.s - back + course.length) % course.length : g.s;
  race.events.push({ t: race.tick, type: 'reset', id: k.id, x: k.x, z: k.z });
}

export function requestReset(race, k) {
  if (!k.finished && !k.out && race.phase === 'racing') resetKart(race, k);
}

function eliminateOne(race, victim) {
  victim.out = true; victim.outTick = race.tick;
  race.elimOrder.push(victim.id);
  race.events.push({ t: race.tick, type: 'drop', id: victim.id, x: victim.x, z: victim.z });
}

function checkKnockout(race) {
  if (race.mode.id !== 'knockout') return;
  for (;;) {
    const alive = race.karts.filter((k) => !k.out && !k.finished);
    if (alive.length < 2) break;
    const m = race.elimRound + 1;
    if (m > 5) break;
    const done = alive.filter((k) => k.lapsDone >= m);
    if (done.length < alive.length - 1) break;
    let victim;
    if (done.length === alive.length) {
      // the last two crossed in the same tick: the later crossing fraction is dropped, an exact tie drops the higher id
      victim = alive.slice().sort((a, b) => ((b.lapCrossAt || 0) - (a.lapCrossAt || 0)) || (b.id - a.id))[0];
    } else victim = alive.find((k) => k.lapsDone < m);
    eliminateOne(race, victim);
    race.elimRound = m;
    const left = race.karts.filter((k) => !k.out && !k.finished);
    if (left.length === 1) {
      const w = left[0];
      w.finished = true; w.finishTick = race.tick; w.finishTime = race.tick / HZ;
      race.finishOrder.push(w.id);
    }
  }
}

function stepKart(race, k, inputs) {
  if (k.parked) return; // a kart lifted off the course (used by single-kart drills)
  const course = race.course;
  const t = race.tick;
  const it = intentFor(race, k, inputs);
  const prevLoc = k.loc;
  if (k.lock > 0) k.lock--;
  const eff = k.lock > 0 || k.spin > 0 ? NO_INPUT : it;
  const surf = SURFACE[prevLoc.surface] || SURFACE.plank;
  const ev = updateSlide(k, eff, prevLoc, t, surf);
  if (ev && ev !== 'cancel') race.events.push({ t, type: 'drift:' + ev, id: k.id, x: k.x, z: k.z });
  if (eff.fire && k.item) { if (useItem(race, k)) { /* used */ } }
  const oldNose = { x: k.x + Math.cos(k.h) * 0.9, z: k.z + Math.sin(k.h) * 0.9 };
  if (k.spin > 0) {
    driveSpin(k, 66);
    if (k.spin === 0) {
      k.h = wrapAngle(Math.atan2(prevLoc.tz, prevLoc.tx));
      race.stats.spins++;
    }
  } else {
    drive(k, eff, surf, t);
  }
  // post-move lookup, transitions and rails
  const permitActive = t <= k.permit && !race.sluiceClosed; // sluiceClosed: drills that need the main route only
  const loc = locate(course, k.x, k.z, k.hint, permitActive, Math.hypot(k.vx, k.vz) > 3 ? Math.atan2(k.vz, k.vx) : k.h);
  let transitioned = false;
  if (loc.entered) {
    k.boost = 0; k.exitJet = true; k.permit = -1; k.usedCut++; race.stats.cuts++;
    transitioned = true;
    race.events.push({ t, type: 'cutEnter', id: k.id, x: k.x, z: k.z });
  }
  if (loc.exited) {
    transitioned = true;
    if (loc.creditMerge) {
      if (k.exitJet) grantBoost(k, EXIT_JET_TICKS);
      creditMerge(course, k);
      race.events.push({ t, type: 'cutExit', id: k.id, x: k.x, z: k.z });
    }
    k.exitJet = false;
  }
  // the sluice current carries a kart down the chord: heading and velocity swing toward the channel at 170 deg/s
  if (loc.edge === 'cut' && loc.f < 0.3) {
    const want = Math.atan2(loc.tz, loc.tx);
    const turn = clamp(wrapAngle(want - k.h), -2.97 * DT, 2.97 * DT);
    k.h = wrapAngle(k.h + turn);
    const c = Math.cos(turn), s = Math.sin(turn);
    const vx = k.vx * c - k.vz * s, vz = k.vx * s + k.vz * c;
    k.vx = vx; k.vz = vz;
    // ...and bleeds the sideways part of the velocity, so the channel centres a kart instead of walling it
    const along = k.vx * loc.tx + k.vz * loc.tz;
    k.vx -= (k.vx - along * loc.tx) * 0.07;
    k.vz -= (k.vz - along * loc.tz) * 0.07;
    // ...and eases the kart's position toward the channel centreline (about 2.4 m of offset per second shed)
    const pull = clamp(loc.offset * 0.02, -0.05, 0.05);
    k.x -= pull * loc.nx; k.z -= pull * loc.nz;
  }
  if (railClamp(k, loc, t, race.events)) race.stats.rails++;
  k.loc = loc;
  const nose = { x: k.x + Math.cos(k.h) * 0.9, z: k.z + Math.sin(k.h) * 0.9 };
  if (!k.finished && !k.out) {
    updateLegal(course, k, loc, transitioned);
    const events = crossGates(course, k, oldNose, nose);
    for (const e of events) {
      if (e.type === 'outoforder') race.stats.outOfOrder++;
      if (e.type === 'backwards') race.stats.backwards++;
      if (e.type === 'lap') {
        race.events.push({ t, type: 'lap', id: k.id, x: k.x, z: k.z });
        k.lapCrossAt = t + e.frac; // sub-tick crossing time, used to split a simultaneous knockout finish
        if (k.lapsDone >= race.laps && race.mode.id !== 'knockout') {
          k.finished = true; k.finishTick = t; k.finishTime = (t + e.frac) / HZ;
          race.finishOrder.push(k.id);
          race.events.push({ t, type: 'finish', id: k.id, x: k.x, z: k.z });
        }
      }
    }
  }
  // wrong way and stuck handling
  const along = Math.cos(k.h) * loc.tx + Math.sin(k.h) * loc.tz;
  if (along < Math.cos(110 * Math.PI / 180) && !k.finished) k.wrongWay++; else k.wrongWay = 0;
  if (Math.hypot(k.vx, k.vz) < 1.5 && race.phase === 'racing' && t >= COUNTDOWN_TICKS && k.lock === 0 && !k.finished && !k.out) k.stuck++;
  else k.stuck = 0;
  if (k.stuck > 3 * HZ && k.id !== 0) resetKart(race, k);
  else if (k.stuck > 3 * HZ && k.id === 0) { k.stuck = 0; resetKart(race, k); }
  if (it.reset && k.id === 0) requestReset(race, k);
  k.shielded = t < k.shield;
}

export function stepRace(race, inputs) {
  if (race.phase === 'done') return;
  const t = race.tick;
  if (race.phase === 'countdown' && t >= COUNTDOWN_TICKS) race.phase = 'racing';
  for (const k of race.karts) stepKart(race, k, inputs);
  resolveContacts(race.karts, t, race.events);
  collectPickups(race);
  stepAttacks(race);
  checkKnockout(race);
  rankOrder(race);
  race.tick = t + 1;
  if (race.events.length > 80) race.events.splice(0, race.events.length - 80);
  const p = race.karts[0];
  if (race.playerFinishTick < 0 && (p.finished || p.out)) {
    race.playerFinishTick = race.tick;
    if (race.phase === 'racing') race.phase = 'finished';
  }
  if (race.phase === 'finished') {
    const all = race.karts.every((k) => k.finished || k.out);
    const limit = race.mode.id === 'knockout' ? 6 * DNF_TIMEOUT : DNF_TIMEOUT;
    if (all || race.tick - race.playerFinishTick > limit) { race.phase = 'done'; race.doneTick = race.tick; compileResults(race); }
  }
}

export function compileResults(race) {
  const rows = race.karts.map((k) => ({
    id: k.id, name: k.name, finished: k.finished, time: k.finished ? k.finishTime - COUNTDOWN_TICKS / HZ : null,
    out: k.out, dnf: !k.finished && !k.out && true, score: 0,
  }));
  const fin = rows.filter((r) => r.finished).sort((a, b) => (a.time - b.time) || (a.id - b.id));
  const rest = rows.filter((r) => !r.finished);
  rest.sort((a, b) => {
    const ka = race.karts[a.id], kb = race.karts[b.id];
    if (a.out !== b.out) return a.out ? 1 : -1;
    if (a.out && b.out) return race.elimOrder.indexOf(b.id) - race.elimOrder.indexOf(a.id);
    return progressScore(race.course, kb) - progressScore(race.course, ka);
  });
  // a knockout winner has no meaningful time beyond the drop moment, others keep order
  race.results = fin.concat(rest).map((r, i) => ({ ...r, place: i + 1 }));
  return race.results;
}

// Fast-forward remaining AI after the player is finished (DNF timeout applies).
export function finishAI(race) {
  let guard = 0;
  while (race.phase !== 'done' && guard++ < 7 * DNF_TIMEOUT) stepRace(race, null);
  if (!race.results) compileResults(race);
  return race.results;
}

export function playerPlace(race) {
  return race.order.indexOf(0) + 1;
}

export function hashRace(race) {
  const list = [race.tick, race.rngAi.state, race.rngLoot.state, race.attacks.length, race.elimRound];
  for (const k of race.karts) {
    list.push(k.x, k.z, k.h, k.vx, k.vz, k.steer, k.slide.on ? 1 : 0, k.slide.valid, k.slide.sign, k.boost, k.permit, k.spin, k.immune, k.shield,
      k.item ? itemIndex(k.item) + 1 : 0, k.lapsDone, k.nextGate, k.legalS, k.finishTick, k.out ? 1 : 0, k.hint.edge === 'cut' ? 1 : 0);
  }
  for (const p of race.pickups) list.push(p.until);
  return hashNumbers(list);
}

function itemIndex(id) {
  return ['jet', 'bubble', 'pulse', 'dart', 'snare', 'siphon'].indexOf(id);
}

export { clamp, itemById };
