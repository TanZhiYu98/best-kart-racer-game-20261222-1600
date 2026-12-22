// Completion witness. For each mode a legal winning run is recorded as an input tape (run-length intents only),
// then replayed from tick zero twice: same finish tick, same gate-crossing ticks, same state hashes.
// A perturbed run (the same bot forced to brake for 120 moving ticks) must change the hashes and finish no earlier.
// No pose, inventory or result injection is used anywhere: playTo rebuilds the race from the seed and setup.
import { COUNTDOWN_TICKS, HZ } from '../game/src/config.js';
import { hashRace } from '../game/src/race.js';
import { addHashes, playTo, recordTape } from '../game/src/replay.js';
import { applyFinish, createChampionship, playerWon, roundConfig } from '../game/src/championship.js';
import { createRace } from '../game/src/race.js';
import { check, finish, fx } from './lib.mjs';

const BASE = { track: 'sunhook', cls: 'skiff', item: 'bubble', crew: 'breakers' };

function gateTicks(tape, until) {
  const out = [];
  let last = -1;
  playTo(tape, until, (race) => {
    const k = race.karts[0];
    const g = k.lapsDone * 100 + k.nextGate;
    if (g !== last) { last = g; out.push(race.tick); }
  });
  return out;
}

function winner(results) { return results[0].id === 0; }

function findWin(mode, tracks) {
  for (let seed = 1; seed <= 80; seed++) {
    const setup = { ...BASE, mode, track: tracks[seed % tracks.length] };
    const tape = recordTape(setup, seed);
    if (tape.race.phase === 'done' && winner(tape.race.results) && tape.race.karts[0].finished) return { tape, setup, seed };
  }
  return null;
}

for (const mode of ['gp', 'knockout']) {
  const found = findWin(mode, ['sunhook', 'brine', 'ember', 'kite']);
  check(`${mode}: a legal bot run wins the race`, !!found, found ? `seed ${found.seed}, ${found.setup.track}` : 'no winning seed in 80');
  if (!found) continue;
  const tape = addHashes(found.tape);
  const finalTick = tape.finalTick;
  const marks = Object.keys(tape.hashes).length;
  const r1 = playTo(tape, finalTick), r2 = playTo(tape, finalTick);
  const f1 = r1.race.karts[0].finishTick, f2 = r2.race.karts[0].finishTick;
  check(`${mode}: replay from zero reproduces ${marks} recorded state hashes (twice)`, r1.ok && r2.ok, `final hash ${hashRace(r1.race)}`);
  check(`${mode}: both replays finish on the same tick and place`, f1 === f2 && f1 > 0 && r1.race.results[0].id === 0 && r2.race.results[0].id === 0, `finish tick ${f1} (${fx((f1 - COUNTDOWN_TICKS) / HZ, 2)} s race time)`);
  const g1 = gateTicks(tape, finalTick), g2 = gateTicks(tape, finalTick);
  check(`${mode}: gate-crossing ticks identical across replays`, JSON.stringify(g1) === JSON.stringify(g2) && g1.length > 12, `${g1.length} gate/lap transitions`);
  // perturbation: brake for 120 ticks once the kart is moving, otherwise the same bot
  const brakeFrom = COUNTDOWN_TICKS + 1500;
  const pert = recordTape(found.setup, found.seed, {
    mutate: (race, it) => (race.tick >= brakeFrom && race.tick < brakeFrom + 120 ? { ...it, throttle: 0, brake: 1, drift: false } : it),
  });
  const pf = pert.race.karts[0].finishTick;
  const moved = hashRace(pert.race) !== hashRace(r1.race);
  check(`${mode}: perturbed run (120-tick brake) changes the state hash`, moved, `final tick ${pert.finalTick} vs ${finalTick}`);
  check(`${mode}: perturbed run does not finish earlier (delayed or loses the win)`, !(pf > 0 && pf < f1) && (pf > f1 || !winner(pert.race.results) || pf < 0), `finish ${pf} vs ${f1}`);
}

// Cup: three two-lap rounds, scored; the player must top the table on a legal bot run
{
  let won = null;
  for (let seed = 1; seed <= 80 && !won; seed++) {
    const champ = createChampionship({ ...BASE, mode: 'cup', track: ['sunhook', 'brine', 'ember', 'kite'][seed % 4] }, seed);
    const tapes = [];
    while (!champ.over) {
      const cfg = roundConfig(champ);
      const tape = recordTape(cfg, champ.seed + champ.round * 7919);
      tapes.push(tape);
      applyFinish(champ, tape.race);
    }
    if (playerWon(champ)) won = { champ, tapes, seed };
  }
  check('cup: a legal bot run wins the three-round cup on points', !!won, won ? `seed ${won.seed}, totals ${won.champ.totals.join('/')}` : 'no winning seed in 80');
  if (won) {
    // replay each round from its tape and rebuild the standings from the replayed results
    const champ2 = createChampionship(won.champ.config, won.seed);
    let allOk = true;
    for (let r = 0; r < won.tapes.length; r++) {
      const t = addHashes(won.tapes[r]);
      const rp = playTo(t, t.finalTick);
      allOk = allOk && rp.ok && rp.race.phase === 'done';
      applyFinish(champ2, rp.race);
    }
    check('cup: replayed rounds reproduce the standings exactly', allOk && JSON.stringify(champ2.totals) === JSON.stringify(won.champ.totals) && playerWon(champ2), `replayed totals ${champ2.totals.join('/')}`);
  }
}
finish('witness');
