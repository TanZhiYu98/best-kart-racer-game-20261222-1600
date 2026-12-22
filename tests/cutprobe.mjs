// debug helper: trace a solo cut lap near the sluice mouth
import { soloRace, placeAt } from './lib.mjs';
import { stepRace } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';
import { HZ } from '../game/src/config.js';

const track = process.argv[2] || 'netrun';
const off = Number(process.argv[3] || 0), speed = Number(process.argv[4] || 26);
const race = soloRace({ track, cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
const c = race.course, ch = c.chord;
const k = placeAt(race, c.length - 30, speed, off);
k.nextGate = 0; k.lastGate = 0; k.lap = 0;
const prof = race.profiles[0];
const CUT = process.argv[5] !== 'main';
prof.wantCut = CUT; race.sluiceClosed = !CUT; prof.reference = false; prof.cutLap = 0;
console.log('chord sa', ch.sa.toFixed(1), 'sb', ch.sb.toFixed(1), 'ia', ch.ia, 'side', ch.side, 'len', c.length.toFixed(0));
for (let i = 0; i < 40 * HZ; i++) {
  prof.wantCut = CUT; prof.cutLap = k.lapsDone;
  const r0 = race.stats.rails;
  const inp = planLine(race, k, prof);
  stepRace(race, { 0: inp });
  const loc = k.loc;
  if (process.argv[6] && i / HZ > Number(process.argv[6]) && i / HZ < Number(process.argv[6]) + 1 && i % 6 === 0) console.log('w', (i / HZ).toFixed(2), 's', loc.s.toFixed(1), 'off', loc.offset.toFixed(2), 'h', k.h.toFixed(2), 'v', Math.hypot(k.vx, k.vz).toFixed(1), 'slide', !!k.slide.on, 'spin', !!k.spin, 'surf', loc.surface, 'k', loc.k.toFixed(4), 'steer', inp.steer.toFixed(2), 'thr', inp.throttle, 'drift', inp.drift, JSON.stringify(prof.dbg, (kk, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v));
  if (race.stats.rails > r0) console.log('RAIL at', (i / HZ).toFixed(2), 's', loc.s.toFixed(1), 'off', loc.offset.toFixed(2), 'k', loc.k.toFixed(4), 'v', Math.hypot(k.vx, k.vz).toFixed(1), 'drift', !!k.slide.on, 'surf', loc.surface);
  if (i % 12 === 0 && loc && ((loc.s - ch.sa + c.length) % c.length < 70 || loc.edge === 'cut') && (loc.s - ch.sa + c.length) % c.length > c.length - 90 + 0 === false) {
    const d = (loc.s - ch.sa + c.length) % c.length;
    if (d < 70 || d > c.length - 60) console.log((i / HZ).toFixed(2), 'edge', loc.edge, 's', loc.s.toFixed(1), 'toSa', (-(d > c.length / 2 ? d - c.length : d)).toFixed(1), 'off', (loc.offset ?? 0).toFixed(2), 'f', (loc.f ?? 0).toFixed(2), 'v', Math.hypot(k.vx, k.vz).toFixed(1), 'permit', Math.max(0, k.permit - race.tick), 'drift', k.drift ? k.drift.tier ?? 1 : 0, 'rails', race.stats.rails);
  }
  if (k.lapsDone >= 1) break;
}
console.log('cuts', k.usedCut, 'rails', race.stats.rails);
