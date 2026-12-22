// Per-rival balance probe. A reference Skiff driver (the shared line planner with the cut enabled) races
// 40 seeded GP races per crew, cycling tracks and starter items. For each rival we report the finish-place
// distribution, the median paired time delta against the reference in the same race, DNFs and head-to-head wins.
// Target band 25-75% head-to-head; 0% or 100% is a failure.
import { CREWS, ITEMS, RIVALS, TRACK_IDS, COUNTDOWN_TICKS, HZ } from '../game/src/config.js';
import { createRace, stepRace, finishAI } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';
import { quantize } from '../game/src/replay.js';
import { check, finish, fx } from './lib.mjs';

const N = Number(process.argv[2] || 40);

function runOne(crew, i) {
  const track = TRACK_IDS[(i + (crew.length % 3)) % TRACK_IDS.length];
  const item = ITEMS[i % ITEMS.length].id;
  const race = createRace({ track, cls: 'skiff', item, mode: 'gp', crew }, 1000 + i * 7);
  let guard = 0;
  while (race.phase !== 'finished' && race.phase !== 'done' && guard++ < 60000) {
    let it = null;
    if (race.tick >= COUNTDOWN_TICKS && !race.karts[0].finished) it = quantize(planLine(race, race.karts[0], race.profiles[0]));
    stepRace(race, it ? { 0: it } : null);
  }
  const results = finishAI(race);
  return results;
}

const pct = (arr, p) => {
  if (!arr.length) return NaN;
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))];
};

const t0 = Date.now();
for (const crewDef of CREWS) {
  const crew = crewDef.id;
  const per = RIVALS.map(() => ({ places: [], deltas: [], dnf: 0, wins: 0, n: 0 }));
  const refPlaces = [];
  for (let i = 0; i < N; i++) {
    const rows = runOne(crew, i);
    const ref = rows.find((r) => r.id === 0);
    refPlaces.push(ref.place);
    RIVALS.forEach((rv, j) => {
      const r = rows.find((x) => x.id === j + 1);
      const p = per[j];
      p.n++;
      p.places.push(r.place);
      if (!r.finished) p.dnf++;
      if (r.finished && ref.finished) p.deltas.push(r.time - ref.time);
      if (r.finished && (!ref.finished || r.time < ref.time)) p.wins++;
    });
  }
  console.log(`DATA crew ${crew}: reference places p10/50/90 ${pct(refPlaces, 0.1)}/${pct(refPlaces, 0.5)}/${pct(refPlaces, 0.9)}`);
  RIVALS.forEach((rv, j) => {
    const p = per[j];
    const h2h = p.wins / p.n;
    console.log(`DATA ${crew} ${rv.name}: place p10/50/90 ${pct(p.places, 0.1)}/${pct(p.places, 0.5)}/${pct(p.places, 0.9)}, median delta ${fx(pct(p.deltas, 0.5), 2)} s, DNF ${p.dnf}/${p.n}, beats reference ${p.wins}/${p.n} (${fx(h2h * 100, 0)}%)`);
    check(`${crew}/${rv.name}: head-to-head wins 25-75% (never 0 or 100), no DNF streak`, h2h >= 0.25 && h2h <= 0.75 && p.dnf <= Math.ceil(p.n * 0.1), `${fx(h2h * 100, 0)}% wins, ${p.dnf} DNF`);
  });
}
console.log(`DATA balance wall time ${fx((Date.now() - t0) / 1000, 1)} s for ${N * CREWS.length} races`);
finish('balance');
