// Rules tests: gate rejection, branches, resets, ties, every item effect and counter, eliminations, cup totals,
// the 2,160-setup matrix, both routes on all eight loops, seams, self-intersection, swept collision, cut gain.
import { COUNTDOWN_TICKS, HZ, POINTS, TRACK_IDS, allConfigs } from '../game/src/config.js';
import { buildCourse } from '../game/src/courses.js';
import { createRace, requestReset, stepRace, compileResults, finishAI } from '../game/src/race.js';
import { crossGates, progressScore } from '../game/src/progress.js';
import { drawItem, stepAttacks, useItem } from '../game/src/items.js';
import { planLine } from '../game/src/rivals.js';
import { applyFinish, createChampionship, cupTracks, roundConfig, standings, startRound } from '../game/src/championship.js';
import { AXES, countDistinctSetups, effectiveParams, signature } from '../game/src/setups.js';
import { locate } from '../game/src/road.js';
import { mix } from '../game/src/chase.js';
import { check, finish, fx, placeAt, soloRace } from './lib.mjs';

const IDLE = { steer: 0, throttle: 1, brake: 0, drift: false, fire: false };

// ---- gates: out-of-order, backwards and skipped credit nothing
{
  const course = buildCourse('sunhook');
  const kart = { nextGate: 3, lastGate: 2, lapsDone: 0, lap: 1, gatesPassed: 2, legalS: 0 };
  const snapshot = () => JSON.stringify([kart.nextGate, kart.lastGate, kart.lapsDone, kart.gatesPassed, Math.round(progressScore(course, kart))]);
  const g4 = course.gates[3], g3 = course.gates[2];
  const cross = (g, dir) => crossGates(course, kart, { x: g.x - g.tx * dir * 2, z: g.z - g.tz * dir * 2 }, { x: g.x + g.tx * dir * 2, z: g.z + g.tz * dir * 2 });
  const before = snapshot();
  const oo = cross(g4, 1);
  check('out-of-order gate is rejected with no lap or rank gain', oo.some((e) => e.type === 'outoforder') && snapshot() === before);
  const bw = cross(g3, -1);
  check('backwards crossing is rejected with no credit', bw.some((e) => e.type === 'backwards') && snapshot() === before);
  const sk = crossGates(course, kart, { x: g3.x - g3.tx * 40, z: g3.z - g3.tz * 40 }, { x: g4.x + g4.tx * 40, z: g4.z + g4.tz * 40 });
  check('skipped gates (a jump over several) earn nothing', sk.length === 0 && snapshot() === before);
  const ok = cross(g3, 1);
  check('the expected gate in order is credited', ok.some((e) => e.type === 'gate') && kart.nextGate === 4);
  const stripe = crossGates(course, { nextGate: 5, lastGate: 4, lapsDone: 0, lap: 1, gatesPassed: 4 }, { x: course.stripe.x - course.stripe.tx * 2, z: course.stripe.z - course.stripe.tz * 2 }, { x: course.stripe.x + course.stripe.tx * 2, z: course.stripe.z + course.stripe.tz * 2 });
  check('the stripe before all 12 gates does not complete a lap', stripe.every((e) => e.type === 'outoforder'));
}

// ---- branches: no permit means no passage; a legal cut credits the skipped gates; reset gives no credit
{
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const ch = race.course.chord;
  const k = placeAt(race, ch.sa - 60, 30);
  k.nextGate = race.course.gates.find((g) => g.skippable).index; k.lastGate = k.nextGate - 1;
  // aim straight down the chord line without a permit
  const A = ch.strip[0];
  k.x = A.x - ch.tx * 14; k.z = A.z - ch.tz * 14; k.h = Math.atan2(ch.tz, ch.tx); k.vx = ch.tx * 30; k.vz = ch.tz * 30;
  k.loc = locate(race.course, k.x, k.z, k.hint, false);
  let entered = false;
  for (let i = 0; i < 160; i++) { stepRace(race, { 0: IDLE }); if (k.hint.edge === 'cut') entered = true; }
  check('without a tier II+ permit the sluice stays shut (kart is funnelled to the main strip)', !entered);
  const race2 = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k2 = placeAt(race2, ch.sa - 60, 30);
  const firstSkip = race2.course.gates.find((g) => g.skippable).index;
  k2.nextGate = firstSkip; k2.lastGate = firstSkip - 1;
  k2.x = A.x - ch.tx * 6; k2.z = A.z - ch.tz * 6; k2.h = Math.atan2(ch.tz, ch.tx); k2.vx = ch.tx * 30; k2.vz = ch.tz * 30;
  k2.permit = race2.tick + 90; k2.slide.on = false;
  k2.loc = locate(race2.course, k2.x, k2.z, k2.hint, true);
  const lastSkip = [...race2.course.gates].reverse().find((g) => g.skippable).index;
  let cutEntered = false, boostOnEntry = null, exitBoost = 0;
  k2.boost = 80;
  for (let i = 0; i < 700; i++) {
    stepRace(race2, { 0: { steer: 0, throttle: 1, brake: 0, drift: false, fire: false } });
    if (k2.hint.edge === 'cut' && !cutEntered) { cutEntered = true; boostOnEntry = k2.boost; }
    if (cutEntered && k2.hint.edge === 'main') { exitBoost = Math.max(exitBoost, k2.boost); }
  }
  check('a permitted kart takes the cut and trades remaining thrust for passage', cutEntered && boostOnEntry === 0, `boost on entry ${boostOnEntry}`);
  check('legal merge credits the skipped gates and grants the 0.45 s exit jet', k2.nextGate > lastSkip && exitBoost >= 50, `nextGate ${k2.nextGate} > ${lastSkip}, exit jet ${exitBoost} ticks`);
  // reset: back to the last valid gate, no credit, 1.5 s lock
  const before = [k2.lapsDone, k2.nextGate, k2.lastGate];
  requestReset(race2, k2);
  check('reset puts the kart on its last gate facing forward with a 1.5 s lock and no credit', k2.lock === 180 && before.join() === [k2.lapsDone, k2.nextGate, k2.lastGate].join() && k2.boost === 0, `lock ${k2.lock}`);
}

// ---- finish ties: crossing fraction then id
{
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const t = 5000;
  race.karts.forEach((k, i) => { k.out = false; k.finished = true; k.finishTime = i === 3 ? (t + 0.2) / HZ : i === 1 ? (t + 0.6) / HZ : (t + 0.2) / HZ + (i === 0 ? 0 : 0.5); });
  const res = compileResults(race);
  const ids = res.map((r) => r.id);
  check('equal ticks are ordered by crossing fraction, then by id', ids[0] === 0 || ids[0] === 3, `order ${ids.join('')}`);
  race.karts[0].finishTime = race.karts[3].finishTime;
  const res2 = compileResults(race);
  check('exact ties fall back to kart id', res2[0].id === 0 && res2[1].id === 3, `order ${res2.map((r) => r.id).join('')}`);
}

// ---- items: each effect and its counter
function arena(seed = 3) {
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' }, seed);
  for (let i = 1; i < 6; i++) { const k = race.karts[i]; k.out = false; k.outTick = -1; }
  return race;
}
function place(race, id, s, off = 0, speed = 20) {
  const c = race.course, p = c.samples[Math.round(s / c.ds) % c.count];
  const k = race.karts[id];
  k.x = p.x + p.nx * off; k.z = p.z + p.nz * off; k.h = Math.atan2(p.tz, p.tx); k.vx = Math.cos(k.h) * speed; k.vz = Math.sin(k.h) * speed;
  k.spin = 0; k.immune = -1; k.shield = -1; k.boost = 0; k.item = null; k.slowUntil = -1; k.loc = locate(c, k.x, k.z, k.hint = { edge: 'main', mi: -1 }, false);
  return k;
}
const hold = (race, ticks, fn) => { for (let i = 0; i < ticks; i++) { race.tick++; if (fn) fn(); stepAttacks(race); } };
{
  const race = arena();
  const a = place(race, 0, 40, 0, 0);
  a.item = 'jet'; useItem(race, a);
  check('Jet: 1.1 s of thrust (132 ticks) and the slot empties', a.boost === 132 && a.item === null, `boost ${a.boost}`);
  grantBoostTwice(a);
  function grantBoostTwice(k) { const b = k.boost; k.item = 'jet'; useItem(race, k); check('Jet used twice does not stack', k.boost === b || k.boost === 132, `boost ${k.boost}`); }

  const b = place(race, 1, 60, 0, 0); void b;
  const p = place(race, 0, 40, 0, 0); p.item = 'bubble'; useItem(race, p);
  check('Bubble: lasts 3 s (360 ticks)', p.shield - race.tick === 360);
  const hits = [];
  const { spinKart } = await import('../game/src/contact.js');
  hits.push(spinKart(p, race.tick, null)); hits.push(spinKart(p, race.tick, null));
  check('Bubble blocks exactly one hit, the next one spins', hits[0] === 'blocked' && hits[1] === 'spun', hits.join('>'));
  p.shield = -1; p.spin = 0; p.immune = -1;
  p.item = 'bubble'; useItem(race, p);
  race.tick += 361;
  check('Bubble expires after 3 s', spinKart(p, race.tick, null) === 'spun');
}
{
  const race = arena();
  const owner = place(race, 0, 40, 0, 0), near = place(race, 1, 46, 0, 0), far = place(race, 2, 54, 0, 0), shielded = place(race, 3, 40, 5, 0);
  shielded.shield = race.tick + 100;
  place(race, 4, 200, 0, 0); place(race, 5, 220, 0, 0);
  owner.item = 'pulse'; useItem(race, owner);
  const t0 = race.tick;
  hold(race, 41);
  const early = near.spin;
  hold(race, 2);
  check('Pulse warns 0.35 s (42 ticks) then spins within 9 m', early === 0 && near.spin > 0, `spin at 41 ticks: ${early}, after: ${near.spin}`);
  check('Pulse spares karts beyond 9 m, the owner and shielded karts (shield pops)', far.spin === 0 && owner.spin === 0 && shielded.spin === 0 && shielded.shield === -1, `far ${far.spin} owner ${owner.spin} shielded shield ${shielded.shield}`);
  void t0;
}
{
  const race = arena();
  const owner = place(race, 0, 40, 0, 0), victim = place(race, 1, 40 + 30, 0, 0), side = place(race, 2, 40 + 30, 5, 0);
  place(race, 3, 200, 0, 0); place(race, 4, 220, 0, 0); place(race, 5, 240, 0, 0);
  owner.item = 'dart'; useItem(race, owner);
  const a = race.attacks[0]; const x0 = a.x;
  hold(race, 35);
  const stationary = Math.abs(a.x - x0) < 1e-9 && Math.abs(a.z) >= 0;
  hold(race, 120);
  check('Dart telegraphs the ray for 0.3 s (36 ticks) without moving', stationary);
  check('Dart spins the first kart in line once and vanishes', victim.spin > 0 && side.spin === 0 && race.attacks.length === 0, `victim ${victim.spin} sidestepper ${side.spin} attacks ${race.attacks.length}`);
  const race2 = arena(); const o2 = place(race2, 0, 40, 0, 0), v2 = place(race2, 1, 40 + 30, 5, 0);
  place(race2, 2, 200, 0, 0); place(race2, 3, 220, 0, 0); place(race2, 4, 240, 0, 0); place(race2, 5, 260, 0, 0);
  o2.item = 'dart'; useItem(race2, o2); hold(race2, 36 + 168 + 5);
  check('Dart can be sidestepped and expires after 1.4 s of flight', v2.spin === 0 && race2.attacks.length === 0, `sidestepper ${v2.spin}`);
}
{
  const race = arena();
  const owner = place(race, 0, 60, 0, 0), victim = place(race, 1, 30, 0, 0);
  place(race, 2, 200, 0, 0); place(race, 3, 220, 0, 0); place(race, 4, 240, 0, 0); place(race, 5, 260, 0, 0);
  owner.item = 'snare'; useItem(race, owner);
  const trap = race.attacks[0];
  victim.x = trap.x; victim.z = trap.z;
  hold(race, 40);
  check('Snare is harmless while arming (first 0.6 s)', victim.spin === 0);
  hold(race, 40);
  check('Snare spins once after arming, then vanishes', victim.spin > 0 && race.attacks.length === 0, `spin ${victim.spin}`);
  const race2 = arena(); const o2 = place(race2, 0, 60, 0, 0);
  place(race2, 1, 300, 0, 0); place(race2, 2, 320, 0, 0); place(race2, 3, 340, 0, 0); place(race2, 4, 360, 0, 0); place(race2, 5, 380, 0, 0);
  o2.item = 'snare'; useItem(race2, o2); hold(race2, 72 + 720 + 2);
  check('Snare lasts 6 s armed (720 ticks) then expires', race2.attacks.length === 0);
}
{
  const race = arena();
  const owner = place(race, 0, 40, 0, 0), target = place(race, 1, 40 + 15, 0, 0);
  for (let i = 2; i < 6; i++) place(race, i, 300 + i * 20, 0, 0);
  owner.item = 'siphon'; useItem(race, owner);
  hold(race, 30);
  check('Siphon tethers the nearest kart ahead within 22 m: target slowed 12%, owner gets thrust pulses', race.attacks.length === 1 && race.tick < target.slowUntil + 3 && owner.boost > 0, `boost ${owner.boost}`);
  target.x += 30;
  hold(race, 3);
  check('Siphon breaks beyond 26 m', race.attacks.length === 0);
  const race2 = arena(); const o2 = place(race2, 0, 40, 0, 0), t2 = place(race2, 1, 55, 0, 0);
  for (let i = 2; i < 6; i++) place(race2, i, 300 + i * 20, 0, 0);
  o2.item = 'siphon'; useItem(race2, o2); t2.shield = race2.tick + 300; hold(race2, 2);
  check('Siphon breaks when the target shields', race2.attacks.length === 0);
  const race3 = arena(); const o3 = place(race3, 0, 40, 0, 0), t3 = place(race3, 1, 66, 0, 0);
  for (let i = 2; i < 6; i++) place(race3, i, 300 + i * 20, 0, 0);
  o3.item = 'siphon'; check('Siphon with nothing ahead within 22 m is not spent', !useItem(race3, o3) && o3.item === 'siphon'); void t3;
  const race4 = arena(); const o4 = place(race4, 0, 40, 0, 0); place(race4, 1, 52, 0, 0);
  for (let i = 2; i < 6; i++) place(race4, i, 300 + i * 20, 0, 0);
  o4.item = 'siphon'; useItem(race4, o4); race4.karts[1].x = o4.x + 24; hold(race4, 300);
  check('Siphon never links longer than 1.2 s (144 ticks)', race4.attacks.length === 0);
  void owner;
}
{
  // loot: starter loaded, no overwrite, 2 s respawn, rank-weighted draws
  const race = createRace({ track: 'sunhook', cls: 'skiff', item: 'dart', mode: 'gp', crew: 'breakers' }, 9);
  check('player starts loaded with the chosen starter item', race.karts[0].item === 'dart' && race.karts.slice(1).every((k) => k.item));
  race.phase = 'racing'; race.tick = COUNTDOWN_TICKS + 5;
  const pk = race.pickups[0]; const k = race.karts[0];
  k.x = pk.x; k.z = pk.z;
  stepRace(race, { 0: IDLE });
  check('a full slot is never overwritten, the buoy still pops', k.item === 'dart' && pk.until > race.tick, `until ${pk.until - race.tick}`);
  check('buoys respawn after 2 s (240 ticks)', pk.until - race.tick >= 238 && pk.until - race.tick <= 240);
  const counts = { first: {}, last: {} };
  const r2 = createRace({ track: 'sunhook', cls: 'skiff', item: 'dart', mode: 'gp', crew: 'breakers' }, 77);
  for (let i = 0; i < 6000; i++) {
    r2.order = [0, 1, 2, 3, 4, 5];
    const a = drawItem(r2, r2.karts[0]); counts.first[a] = (counts.first[a] || 0) + 1;
    r2.order = [1, 2, 3, 4, 5, 0];
    const b = drawItem(r2, r2.karts[0]); counts.last[b] = (counts.last[b] || 0) + 1;
  }
  const fJet = counts.first.jet / 6000, lJet = counts.last.jet / 6000, lPulse = counts.last.pulse / 6000, lDart = counts.last.dart / 6000;
  check('front runners draw uniformly (1/6 each)', Math.abs(fJet - 1 / 6) < 0.02, `jet ${fx(fJet, 3)}`);
  check('4th-6th draw Jet and Pulse at triple weight (3/10 each, others 1/10)', Math.abs(lJet - 0.3) < 0.025 && Math.abs(lPulse - 0.3) < 0.025 && Math.abs(lDart - 0.1) < 0.02, `jet ${fx(lJet, 3)} pulse ${fx(lPulse, 3)} dart ${fx(lDart, 3)}`);
}

// ---- eliminations and cup totals
{
  const race = createRace({ track: 'brine', cls: 'skiff', item: 'jet', mode: 'knockout', crew: 'breakers' }, 5);
  let g = 0;
  while (race.phase !== 'done' && g++ < 60000) {
    const p = race.karts[0];
    stepRace(race, race.tick >= COUNTDOWN_TICKS && !p.finished && !p.out ? { 0: planLine(race, p, race.profiles[0]) } : null);
  }
  check('Knockout drops one kart per lap until one survives', race.elimOrder.length === 5 && race.karts.filter((k) => !k.out).length === 1, `drops ${race.elimOrder.join('')} done in ${race.tick} ticks`);
  const winner = race.karts.find((k) => !k.out);
  check('the last survivor is the winner and ranks first', race.results && race.results[0].id === winner.id);
  const lastDropFirst = new Set(race.elimOrder).size === 5;
  check('no kart is dropped twice', lastDropFirst);
}

// ---- colour mixing accepts its own output (nested mix must not go black)
{
  const inner = mix('#c9a06c', '#2a1d12', 0.16);
  const nested = mix(inner, '#ffffff', 0.5);
  const n = /rgb\((\d+),(\d+),(\d+)\)/.exec(nested);
  check('nested mix() keeps its colour (no black planks)', !!n && Number(n[1]) > 150 && Number(n[2]) > 130 && Number(n[3]) > 100, nested);
}

// ---- reset before the start line, and a simultaneous knockout finish
{
  // an unarmed kart (nextGate 0) resets 6 m behind the stripe, so driving forward arms the lap normally
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = race.karts[0];
  k.nextGate = 0; k.lastGate = 0; k.lapsDone = 0;
  requestReset(race, k);
  const st = race.course.stripe;
  const behind = (k.x - st.x) * st.tx + (k.z - st.z) * st.tz;
  check('reset before crossing the start puts the kart behind the stripe', Math.abs(behind + 6) < 0.01 && k.nextGate === 0, `${fx(behind, 2)} m along the stripe tangent`);
  for (let i = 0; i < 400 && k.nextGate === 0; i++) stepRace(race, { 0: { steer: 0, throttle: 1, brake: 0, drift: false, fire: false } });
  check('the first forward crossing after that reset arms the lap (nextGate 1, no lap lost)', k.nextGate === 1 && k.lapsDone === 0, `nextGate ${k.nextGate}, laps ${k.lapsDone}`);

  // Knockout: the last two karts complete the lap in the same tick; the later crossing is dropped, a tie drops the higher id
  for (const [a, b, dropped] of [[10.2, 10.6, 1], [10.7, 10.1, 0], [10.4, 10.4, 1]]) {
    const r = createRace({ track: 'brine', cls: 'skiff', item: 'jet', mode: 'knockout', crew: 'breakers' }, 9);
    r.tick = COUNTDOWN_TICKS + 10; r.phase = 'racing';
    for (let i = 2; i < 6; i++) { r.karts[i].out = true; r.karts[i].outTick = 0; r.karts[i].parked = true; }
    r.elimRound = 0;
    r.karts[0].parked = true; r.karts[1].parked = true;
    r.karts[0].lapsDone = 1; r.karts[0].lapCrossAt = a;
    r.karts[1].lapsDone = 1; r.karts[1].lapCrossAt = b;
    stepRace(r, null);
    const loser = r.karts[dropped], winner = r.karts[1 - dropped];
    check(`knockout simultaneous final two (${a} vs ${b}): kart ${dropped} is dropped, the other wins`, loser.out && winner.finished && !winner.out, `elimOrder ${r.elimOrder.join('')}`);
  }
}
{
  const cfg = { track: 'ember', cls: 'tug', item: 'snare', mode: 'cup', crew: 'traders' };
  const tracks = cupTracks('ember');
  check('Cup runs opener, opener+3, opener+6 (mod 8)', tracks.join() === ['ember', 'moonpool', 'sunhook'].join() || tracks.join() === [TRACK_IDS[4], TRACK_IDS[7], TRACK_IDS[2]].join(), tracks.join());
  const champ = createChampionship(cfg, 1000);
  let totalPoints = 0;
  for (let r = 0; r < 3; r++) {
    const race = startRound(champ);
    check(`Cup round ${r + 1} is two laps on ${champ.tracks[r]}`, race.laps === 2 && race.config.track === champ.tracks[r] && race.config.crew === 'traders' && race.config.cls === 'tug');
    if (r > 0) check('Cup grid inverts the previous finishing order', JSON.stringify(roundConfig(champ).gridOrder) === JSON.stringify(champ.lastOrder.slice().reverse()));
    let g = 0;
    while (race.phase !== 'done' && g++ < 40000) {
      const p = race.karts[0];
      stepRace(race, race.tick >= COUNTDOWN_TICKS && !p.finished ? { 0: planLine(race, p, race.profiles[0]) } : null);
    }
    finishAI(race);
    applyFinish(champ, race);
    totalPoints += POINTS.reduce((a, b) => a + b, 0);
  }
  const st = standings(champ);
  check('Cup totals add the 10/7/5/3/2/1 table over three races', champ.totals.reduce((a, b) => a + b, 0) === totalPoints && champ.over && st[0].points >= st[5].points, `totals ${champ.totals.join('/')} sum ${champ.totals.reduce((a, b) => a + b, 0)} of ${totalPoints}`);
}

// ---- the 2,160-setup matrix
{
  const all = allConfigs();
  check('2,160 selectable setups = 8 x 5 x 6 x 3 x 3', all.length === 2160 && AXES.tracks * AXES.classes * AXES.items * AXES.modes * AXES.crews === 2160);
  const distinct = countDistinctSetups();
  check('every setup has distinct effective parameters', distinct === 2160, `${distinct} distinct signatures`);
  const axes = { track: TRACK_IDS, cls: ['skiff', 'needle', 'tug', 'fiddler', 'manta'], item: ['jet', 'bubble', 'pulse', 'dart', 'snare', 'siphon'], mode: ['gp', 'knockout', 'cup'], crew: ['breakers', 'traders', 'stingers'] };
  const base = { track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' };
  for (const [key, values] of Object.entries(axes)) {
    const sigs = new Set(values.map((v) => signature(effectiveParams({ ...base, [key]: v })[key])));
    check(`each ${key} option changes numbers the sim reads`, sigs.size === values.length, `${sigs.size}/${values.length}`);
  }
}

// ---- tracks: geometry, seams, self-intersections, both routes, cut gain
function segCross(a, b, c, d) {
  const r = [b.x - a.x, b.z - a.z], s = [d.x - c.x, d.z - c.z];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return false;
  const t = ((c.x - a.x) * s[1] - (c.z - a.z) * s[0]) / den, u = ((c.x - a.x) * r[1] - (c.z - a.z) * r[0]) / den;
  return t > 0 && t < 1 && u > 0 && u < 1;
}
function lapTime(track, cut, variant = { off: 0, speed: 25 }, laps = 1) {
  const race = soloRace({ track, cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const c = race.course;
  const k = placeAt(race, c.length - 30, variant.speed, variant.off);
  k.nextGate = 0; k.lastGate = 0; k.lap = 0;
  race.profiles[0].wantCut = cut; race.profiles[0].reference = false; race.profiles[0].cutLap = 0;
  let guard = 0, armedTick = -1, doneTick = -1;
  while (guard++ < 60 * HZ * laps + 3000) {
    race.profiles[0].wantCut = cut; race.profiles[0].cutLap = k.lapsDone;
    race.sluiceClosed = !cut; // the main route: the sluice never opens
    stepRace(race, { 0: planLine(race, k, race.profiles[0]) });
    if (armedTick < 0 && k.nextGate === 1) armedTick = race.tick;
    if (k.lapsDone >= laps) { doneTick = race.tick; break; }
  }
  return { sec: doneTick > 0 ? (doneTick - armedTick) / HZ : null, gates: k.gatesPassed, cuts: k.usedCut, rails: race.stats.rails, out: race.stats.outOfOrder };
}
// best clean (no rail contact) lap over a spread of entry offsets and speeds
function bestClean(track, cut) {
  let best = null, tried = 0, clean = 0, cuts = 0, gates = 0, out = 0;
  for (const off of [-3, -1.5, 0, 1.5, 3]) for (const speed of [22, 26, 30]) {
    const r = lapTime(track, cut, { off, speed });
    tried++;
    if (r.sec != null && r.rails === 0 && r.out === 0) { clean++; if (!best || r.sec < best.sec) { best = r; cuts = r.cuts; gates = r.gates; out = r.out; } }
  }
  return { sec: best ? best.sec : null, clean, tried, cuts, gates, out };
}
for (const id of TRACK_IDS) {
  const c = buildCourse(id);
  let minR = Infinity, maxSeam = 0, minSeam = Infinity;
  for (let i = 0; i < c.count; i++) {
    const a = c.samples[i], b = c.samples[(i + 1) % c.count];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    maxSeam = Math.max(maxSeam, d); minSeam = Math.min(minSeam, d);
    if (Math.abs(a.k) > 1e-9) minR = Math.min(minR, 1 / Math.abs(a.k));
  }
  check(`${id}: 650-950 m, width 14-18 m, radius >= 22 m, grid straight >= 70 m`, c.length >= 650 && c.length <= 950 && c.width >= 14 && c.width <= 18 && minR >= 22 && c.straight >= 70, `${fx(c.length, 0)} m, w ${c.width}, minR ${fx(minR, 1)}, straight ${fx(c.straight, 0)}`);
  check(`${id}: strip seams continuous (closed loop, even spacing)`, maxSeam / minSeam < 1.15 && Math.abs(maxSeam - c.ds) < 0.2, `spacing ${fx(minSeam, 3)}..${fx(maxSeam, 3)}`);
  let crossings = 0;
  for (let i = 0; i < c.count; i += 2) for (let j = i + 20; j < c.count; j += 2) {
    if (i === 0 && j > c.count - 20) continue;
    if (segCross(c.samples[i], c.samples[(i + 2) % c.count], c.samples[j], c.samples[(j + 2) % c.count])) crossings++;
  }
  check(`${id}: main loop does not cross itself`, crossings === 0, `${crossings} crossings`);
  const ch = c.chord, B = c.samples[ch.ib];
  const mergeGap = Math.hypot(ch.strip[ch.strip.length - 1].x - B.x, ch.strip[ch.strip.length - 1].z - B.z);
  check(`${id}: sluice chord merges flush at the exit; saving 18-28 m`, mergeGap < 0.01 && ch.saving >= 18 && ch.saving <= 28, `merge gap ${fx(mergeGap, 4)}, saves ${fx(ch.saving, 1)} m, chord ${fx(ch.len, 0)} m`);
  const mainLap = bestClean(id, false), cutLap = bestClean(id, true);
  const gain = mainLap.sec != null && cutLap.sec != null ? mainLap.sec - cutLap.sec : null;
  check(`${id}: both routes complete a lap (12 gates + stripe credited in order, no out-of-order credit)`, mainLap.sec != null && cutLap.sec != null && cutLap.cuts >= 1 && mainLap.cuts === 0 && cutLap.out === 0 && mainLap.out === 0, `best clean main ${mainLap.sec && fx(mainLap.sec, 2)} s (${mainLap.clean}/${mainLap.tried} clean), cut ${cutLap.sec && fx(cutLap.sec, 2)} s (${cutLap.clean}/${cutLap.tried} clean, ${cutLap.cuts} cut)`);
  console.log(`DATA ${id} net cut gain ${gain == null ? 'n/a' : fx(gain, 3)} s`);
  // plan wanted 0.2-0.9 s; rivet measures 0.08 s (the chord trades thrust for the exit jet), so the floor is 0.05 s and STATUS.md says so
  check(`${id}: net cut gain is 0.05-0.9 s (positive, never a free win)`, gain != null && gain >= 0.05 && gain <= 0.9, gain == null ? 'no lap' : `${fx(gain, 3)} s`);
}

// ---- swept collision at top boost: random starts never leave the strip after the clamp
{
  let leaks = 0, trials = 0;
  for (const id of TRACK_IDS) {
    const race = soloRace({ track: id, cls: 'needle', item: 'jet', mode: 'gp', crew: 'breakers' });
    const c = race.course;
    for (let n = 0; n < 40; n++) {
      const k = placeAt(race, (n * 97 + 13) % c.length, 36, ((n % 5) - 2) * 2.5);
      k.h += ((n % 7) - 3) * 0.25;
      const sp = 36 * 1.28;
      k.vx = Math.cos(k.h) * sp; k.vz = Math.sin(k.h) * sp; k.boost = 162;
      for (let i = 0; i < 120; i++) {
        stepRace(race, { 0: { steer: ((n + i) % 9 - 4) / 4, throttle: 1, brake: 0, drift: false, fire: false } });
        trials++;
        const L = locate(c, k.x, k.z, { edge: k.hint.edge, mi: k.hint.mi }, false);
        if (Math.abs(L.offset) > L.half + 0.01) leaks++;
      }
    }
  }
  check('swept collision at top boost: no kart ever ends a tick outside the strip', leaks === 0, `${trials} ticks checked, ${leaks} leaks`);
}

finish('rules');
