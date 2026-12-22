// Replay: input tapes are run-length lists of the player's legal intents. playTo rebuilds the race from the
// seed and setup, feeds the inputs and checks recorded state hashes on the way. No pose or inventory injection.
import { COUNTDOWN_TICKS } from './config.js';
import { createRace, hashRace, stepRace } from './race.js';
import { planLine } from './rivals.js';

const q = (v) => Math.round(v * 100) / 100;

export function quantize(it) {
  return { steer: q(it.steer), throttle: it.throttle > 0 ? 1 : 0, brake: it.brake > 0 ? 1 : 0, drift: !!it.drift, fire: !!it.fire, reset: false };
}

function sameRun(a, b) {
  return a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5];
}

// Expands runs [n, steer, throttle, brake, drift, fire] into a per-tick lookup.
export function inputReader(runs) {
  let ri = 0, left = runs.length ? runs[0][0] : 0;
  const cache = runs.map((r) => ({ steer: r[1], throttle: r[2], brake: r[3], drift: !!r[4], fire: !!r[5], reset: false }));
  return function next() {
    while (ri < runs.length && left === 0) { ri++; left = ri < runs.length ? runs[ri][0] : 0; }
    if (ri >= runs.length) return null;
    left--;
    return cache[ri];
  };
}

// Plays the tape up to (not including) tick. Returns { race, ok, hashes }.
export function playTo(tape, tick, onStep) {
  const race = createRace(tape.setup, tape.seed);
  const read = inputReader(tape.runs);
  const hashes = {};
  let ok = true;
  const marks = tape.hashes || {};
  while (race.tick < tick && race.phase !== 'done') {
    let it = null;
    if (race.tick >= COUNTDOWN_TICKS) it = read();
    stepRace(race, it ? { 0: it } : null);
    if (marks[race.tick] !== undefined) {
      const h = hashRace(race);
      hashes[race.tick] = h;
      if (h !== marks[race.tick]) ok = false;
    }
    if (onStep) onStep(race);
  }
  return { race, ok, hashes };
}

// Records a tape by driving kart 0 with the reference line planner (legal inputs only).
export function recordTape(setup, seed, opts = {}) {
  const race = createRace(setup, seed);
  if (opts.holdItems) race.profiles[0].holdItems = true;
  if (opts.noCut) race.profiles[0].reference = false;
  const runs = [];
  const maxTicks = opts.maxTicks || 40000;
  while (race.phase !== 'done' && race.tick < maxTicks) {
    let it = null;
    if (race.tick >= COUNTDOWN_TICKS && !race.karts[0].finished) {
      const planned = planLine(race, race.karts[0], race.profiles[0]);
      it = opts.mutate ? opts.mutate(race, quantize(planned)) : quantize(planned);
      const rec = [1, it.steer, it.throttle, it.brake, it.drift ? 1 : 0, it.fire ? 1 : 0];
      const last = runs[runs.length - 1];
      if (last && sameRun(last, rec)) last[0]++; else runs.push(rec);
    }
    stepRace(race, it ? { 0: it } : null);
    if (opts.onTick) opts.onTick(race);
  }
  return { setup, seed, runs, finalTick: race.tick, race };
}

export function addHashes(tape, every = 600) {
  const race = createRace(tape.setup, tape.seed);
  const read = inputReader(tape.runs);
  const hashes = {};
  while (race.phase !== 'done' && race.tick < tape.finalTick) {
    const it = race.tick >= COUNTDOWN_TICKS ? read() : null;
    stepRace(race, it ? { 0: it } : null);
    if (race.tick % every === 0) hashes[race.tick] = hashRace(race);
  }
  hashes[race.tick] = hashRace(race);
  tape.hashes = hashes;
  return tape;
}
