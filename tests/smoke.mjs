// Quick manual smoke: one reference-driven race, prints per-kart state periodically.
import { createRace, stepRace, hashRace } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';

const track = process.argv[2] || 'sunhook';
const race = createRace({ track, cls: 'skiff', item: 'bubble', mode: 'gp', crew: 'breakers' }, 7);
const t0 = Date.now();
let guard = 0;
while (race.phase !== 'done' && guard++ < 30000) {
  const p = race.karts[0];
  const it = race.tick >= 360 && !p.finished ? planLine(race, p, race.profiles[0]) : null;
  stepRace(race, it ? { 0: it } : null);
  if (race.tick % 1200 === 0) {
    console.log(race.tick, race.order.join(''), race.karts.map((k) => `${k.lapsDone}.${k.nextGate}:${Math.round(Math.hypot(k.vx, k.vz))}${k.hint.edge === 'cut' ? 'c' : ''}`).join(' '));
  }
}
console.log('phase', race.phase, 'tick', race.tick, 'ms', Date.now() - t0, 'hash', hashRace(race));
console.log(JSON.stringify(race.results), JSON.stringify(race.stats));
