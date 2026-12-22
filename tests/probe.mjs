// Manual probe: counts drift events and prints the player's state around the sluice fork.
import { createRace, stepRace } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';

const track = process.argv[2] || 'sunhook';
const race = createRace({ track, cls: 'skiff', item: 'bubble', mode: 'gp', crew: 'breakers' }, 7);
const counts = {};
const ch = race.course.chord;
console.log('chord', ch.sa.toFixed(0), ch.sb.toFixed(0), 'len', ch.len.toFixed(0), 'side', ch.side);
let guard = 0;
while (race.tick < 3600 && guard++ < 5000) {
  const p = race.karts[0];
  const it = race.tick >= 360 && !p.finished ? planLine(race, p, race.profiles[0]) : null;
  stepRace(race, it ? { 0: it } : null);
  for (const e of race.events) if (e.id === 0 && e.t === race.tick - 1) counts[e.type] = (counts[e.type] || 0) + 1;
  const toSa = ch.sa - p.loc.s;
  if (race.tick > 360 && p.loc.s > 110 && p.loc.s < 215 && race.tick % 6 === 0) {
    console.log(race.tick, 's', p.loc.s.toFixed(0), 'k', p.loc.k.toFixed(3), 'off', p.loc.offset.toFixed(1), 'slide', p.slide.on, p.slide.tier, p.slide.valid, 'permit', p.permit, 'edge', p.hint.edge, 'f', p.loc.f.toFixed(2), 'v', Math.hypot(p.vx, p.vz).toFixed(1));
  }
}
console.log(counts);
