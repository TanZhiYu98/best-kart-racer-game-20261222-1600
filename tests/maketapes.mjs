// Generates the replay tapes the screenshots are replayed from. Every tape is a legal input record (reference
// bot intents), found by searching seeds for a run that contains the wanted moment and still wins. Output:
// game/replays/<id>.tape (JSON) and a printed table of the ticks for shots.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { COUNTDOWN_TICKS, HZ } from '../game/src/config.js';
import { addHashes, playTo, recordTape } from '../game/src/replay.js';

const OUT = new URL('../game/replays/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const toSa = (race) => {
  const k = race.karts[0], c = race.course.chord;
  return (c.sa - k.loc.s + race.course.length) % race.course.length;
};

// scene finders: return the tick of the wanted moment in a finished tape, or -1
function sceneFork(tape) {
  let best = null;
  playTo(tape, tape.finalTick, (race) => {
    const k = race.karts[0];
    if (race.tick < COUNTDOWN_TICKS || k.lapsDone !== 1 || k.loc.edge !== 'main') return;
    if (!k.slide.on || k.item !== 'bubble') return;
    const d = toSa(race);
    if (d < 5 || d > 45) return;
    const place = race.order.indexOf(0) + 1;
    const score = Math.abs(d - 15) * 0.5 + Math.abs(k.slide.valid - 103) * 0.1 + (place === 3 ? 0 : 6 * Math.abs(place - 3));
    if (!best || score < best.score) best = { tick: race.tick, score, info: { place, toFork: Number(d.toFixed(1)), driftTicks: k.slide.valid, tier: k.slide.tier } };
  });
  return best;
}
function sceneMerge(tape) {
  // fifth place passing a rival near the merge with a Pulse in hand
  let best = -1;
  playTo(tape, tape.finalTick, (race) => {
    const k = race.karts[0];
    if (best >= 0 || race.tick < COUNTDOWN_TICKS) return;
    const place = race.order.indexOf(0) + 1;
    const c = race.course.chord;
    if (place >= 4 && k.item === 'pulse' && k.loc.edge === 'main' && Math.abs(k.loc.s - c.sb) < 14 && k.lapsDone >= 1) best = race.tick;
  });
  return best;
}

const wantWin = (tape) => tape.race.phase === 'done' && tape.race.results[0].id === 0 && tape.race.karts[0].finished;

function search(label, setup, finder, maxSeed = 240, needWin = true) {
  for (let seed = 1; seed <= maxSeed; seed++) {
    const tape = recordTape(setup, seed);
    if (needWin && !wantWin(tape)) continue;
    if (!needWin && tape.race.phase !== 'done') continue;
    const tick = finder(tape);
    if (tick >= 0) return { seed, tape, tick };
  }
  console.log(`MISS ${label}: no seed up to ${maxSeed}`);
  return null;
}

function save(id, found, extra = {}) {
  const tape = addHashes(found.tape);
  const body = { setup: tape.setup, seed: tape.seed, runs: tape.runs, finalTick: tape.finalTick, hashes: tape.hashes };
  writeFileSync(new URL(`${id}.tape`, OUT), JSON.stringify(body));
  console.log(`TAPE ${id} seed ${found.seed} tick ${found.tick} (${((found.tick - COUNTDOWN_TICKS) / HZ).toFixed(2)} s into the race) finalTick ${tape.finalTick} runs ${tape.runs.length}`, JSON.stringify(extra));
}

// 1. fork: sunhook GP skiff breakers bubble, mid-drift, lap 2, third, holding the bubble, wins the race.
// The bot lets go of tier II+ drifts early to arm the permit, so exact matches are rare: score every winning
// candidate and keep the closest legal moment (what it really shows is printed with the tape).
{
  const setup = { track: 'sunhook', cls: 'skiff', item: 'bubble', mode: 'gp', crew: 'breakers' };
  let best = null;
  for (let seed = 1; seed <= 160; seed++) {
    const tape = recordTape(setup, seed);
    if (!wantWin(tape)) continue;
    const m = sceneFork(tape);
    if (m && (!best || m.score < best.score)) best = { seed, tape, tick: m.tick, score: m.score, info: m.info };
  }
  if (best) save('fork', best, best.info); else console.log('MISS fork: no winning seed with a drift before the fork');
}
// 2. grid: brine countdown (tick 200 of 360, rivals on the grid), no win needed
{
  const tape = recordTape({ track: 'brine', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'traders' }, 3);
  save('grid', { seed: 3, tape, tick: 250 });
}
// 3. break: ember, 5th passing near the merge with a pulse
{
  const f = search('break', { track: 'ember', cls: 'skiff', item: 'pulse', mode: 'gp', crew: 'stingers' }, sceneMerge, 240, false);
  if (f) save('break', f);
}
// 4. first: any sunhook-like win, shot at the finish moment
{
  const f = search('first', { track: 'kite', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' }, (tape) => {
    const k = tape.race.karts[0];
    return k.finishTick > 0 ? k.finishTick + 40 : -1;
  });
  if (f) save('first', f);
}
