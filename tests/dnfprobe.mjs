// debug helper: list races where a rival fails to finish and show where it ended up
import { ITEMS, TRACK_IDS, COUNTDOWN_TICKS } from '../game/src/config.js';
import { createRace, stepRace, finishAI } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';
import { quantize } from '../game/src/replay.js';

const crew = process.argv[2] || 'traders';
const id = Number(process.argv[3] || 2);
for (let i = 0; i < 40; i++) {
  const track = TRACK_IDS[(i + (crew.length % 3)) % TRACK_IDS.length];
  const race = createRace({ track, cls: 'skiff', item: ITEMS[i % ITEMS.length].id, mode: 'gp', crew }, 1000 + i * 7);
  let guard = 0;
  while (race.phase !== 'finished' && race.phase !== 'done' && guard++ < 60000) {
    let it = null;
    if (race.tick >= COUNTDOWN_TICKS && !race.karts[0].finished) it = quantize(planLine(race, race.karts[0], race.profiles[0]));
    stepRace(race, it ? { 0: it } : null);
  }
  finishAI(race);
  const k = race.karts[id];
  if (!k.finished) {
    const l = k.loc;
    console.log('DNF race', i, track, 'lapsDone', k.lapsDone, 'nextGate', k.nextGate, 's', l.s.toFixed(1), 'edge', l.edge, 'off', l.offset.toFixed(2), 'v', Math.hypot(k.vx, k.vz).toFixed(1), 'stuck', k.stuck, 'spin', k.spin, 'out', k.out, 'surface', l.surface, 'legalS', k.legalS.toFixed(1), 'rails', race.stats.rails);
  }
}
