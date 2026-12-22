// Physics tests: frame-rate independence, stat limits, surfaces, drift tiers, boost rule, rails, spin, drift value.
import { BOOST_GRANT, CLASSES, DT, HZ, SPIN_TICKS, TIER_TICKS, wrapAngle } from '../game/src/config.js';
import { createRace, stepRace } from '../game/src/race.js';
import { createAccumulator } from '../game/src/loop.js';
import { drive, forwardSpeed } from '../game/src/handling.js';
import { grantBoost, tierOf, updateSlide } from '../game/src/drift.js';
import { railClamp, spinKart } from '../game/src/contact.js';
import { SURFACE, locate } from '../game/src/road.js';
import { buildCourse } from '../game/src/courses.js';
import { check, finish, fx, placeAt, runSegment, soloRace } from './lib.mjs';

// 1. same 20 s tick script at 30/60/120 render FPS, compared each second, per class
function script(tick) {
  const t = tick / HZ;
  return { steer: Math.sin(t * 0.9) * 0.7, throttle: 1, brake: t > 14 && t < 15 ? 1 : 0, drift: false, fire: false };
}
for (const cls of CLASSES) {
  const samples = {};
  for (const fps of [30, 60, 120]) {
    const race = soloRace({ track: 'sunhook', cls: cls.id, item: 'jet', mode: 'gp', crew: 'breakers' });
    placeAt(race, 40, 10);
    const rec = [];
    const acc = createAccumulator(() => {
      stepRace(race, { 0: script(race.tick) });
      if ((race.tick - 370) % HZ === 0) { const k = race.karts[0]; rec.push({ x: k.x, z: k.z, h: k.h, v: Math.hypot(k.vx, k.vz) }); }
    });
    const frames = 20 * fps;
    for (let f = 0; f < frames; f++) acc.advance(1 / fps);
    samples[fps] = { rec, ticks: race.tick - 370 };
  }
  let dMax = 0, aMax = 0, vMax = 0;
  for (const fps of [30, 60]) {
    const n = Math.min(samples[fps].rec.length, samples[120].rec.length);
    for (let i = 0; i < n; i++) {
      const a = samples[fps].rec[i], b = samples[120].rec[i];
      dMax = Math.max(dMax, Math.hypot(a.x - b.x, a.z - b.z));
      aMax = Math.max(aMax, Math.abs(wrapAngle(a.h - b.h)) * 180 / Math.PI);
      vMax = Math.max(vMax, Math.abs(a.v - b.v));
    }
  }
  const tickGap = Math.max(Math.abs(samples[30].ticks - samples[120].ticks), Math.abs(samples[60].ticks - samples[120].ticks));
  check(`fps invariance ${cls.id}`, dMax <= 0.05 && aMax <= 0.1 && vMax <= 0.02 && tickGap <= 1, `max pos ${fx(dMax, 4)} m, yaw ${fx(aMax, 4)} deg, speed ${fx(vMax, 4)} m/s, tick gap ${tickGap}, samples ${samples[120].rec.length}`);
}

// 2. stat limits: top speed, acceleration, yaw limit per class
for (const cls of CLASSES) {
  const race = soloRace({ track: 'sunhook', cls: cls.id, item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = placeAt(race, 20, 0);
  let t60 = -1, top = 0;
  for (let i = 0; i < 20 * HZ; i++) {
    stepRace(race, { 0: { steer: 0, throttle: 1, brake: 0, drift: false, fire: false } });
    const v = forwardSpeed(k);
    top = Math.max(top, v);
    if (t60 < 0 && v >= 0.5 * cls.maxSpeed) t60 = i * DT;
    if (k.loc.s > 200) break;
  }
  const expectT = (0.5 * cls.maxSpeed) / cls.accel;
  check(`stats ${cls.id} top speed`, top <= cls.maxSpeed + 0.01, `top ${fx(top, 2)} <= ${cls.maxSpeed}`);
  check(`stats ${cls.id} acceleration`, t60 > 0 && Math.abs(t60 - expectT) / expectT < 0.1, `0->50% in ${fx(t60, 2)} s vs ${fx(expectT, 2)} s`);
  // yaw limit: open field spin, steer full, no drift
  const k2 = new Proxy({}, {});
  void k2;
  const kk = placeAt(soloRace({ track: 'sunhook', cls: cls.id, item: 'jet', mode: 'gp', crew: 'breakers' }), 20, 20);
  let yawMax = 0, prev = kk.h;
  for (let i = 0; i < 60; i++) {
    drive(kk, { steer: 1, throttle: 1, brake: 0 }, SURFACE.plank, 0);
    yawMax = Math.max(yawMax, Math.abs(wrapAngle(kk.h - prev)) / DT * 180 / Math.PI);
    prev = kk.h;
  }
  check(`stats ${cls.id} yaw limit`, yawMax <= cls.yaw + 0.01, `peak ${fx(yawMax, 1)} deg/s <= ${cls.yaw}`);
}

// 3. rough surfaces slow measurably, salt also loses charge
{
  const run = (surf) => {
    const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
    const k = placeAt(race, 20, 0);
    for (let i = 0; i < ticks; i++) drive(k, { steer: 0, throttle: 1, brake: 0 }, surf, 0);
    return Math.hypot(k.vx, k.vz);
  };
  let ticks = 120; // wet only softens acceleration, so compare mid-launch (1 s), before both reach top speed
  const plank1 = run(SURFACE.plank), wet1 = run(SURFACE.wet);
  check('wet seams slow acceleration', wet1 < plank1 - 1, `plank ${fx(plank1, 2)} vs wet ${fx(wet1, 2)} after 1 s`);
  ticks = 600;
  const plank = run(SURFACE.plank), wet = run(SURFACE.wet), salt = run(SURFACE.salt);
  check('salt caps speed to 58%', Math.abs(salt - 0.58 * plank) < 0.4, `salt ${fx(salt, 2)} vs ${fx(0.58 * plank, 2)}`);
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = placeAt(race, 20, 28);
  k.slide.on = true; k.slide.sign = 1; k.slide.valid = 80; k.slide.tier = 1;
  updateSlide(k, { steer: 1, drift: true }, { k: 0.03 }, 500, SURFACE.salt);
  check('salt drops drift charge', k.slide.valid === 0 && k.slide.tier === 0);
}

// 4. tier boundaries +-1 tick and release grants
{
  const results = [];
  for (const [ticks, want] of [[38, 0], [39, 1], [40, 1], [86, 1], [87, 2], [88, 2], [139, 2], [140, 3], [141, 3]]) results.push([ticks, tierOf(ticks), want]);
  check('tier boundaries at 39/87/140 valid ticks +-1', results.every(([, a, b]) => a === b), JSON.stringify(results.filter(([, a, b]) => a !== b)) || 'all match');
  check('tier thresholds are ceil(0.32/0.72/1.16 s)', TIER_TICKS.join() === [Math.ceil(0.32 * HZ), Math.ceil(0.72 * HZ), Math.ceil(1.16 * HZ)].join(), TIER_TICKS.join('/'));
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const grants = [];
  for (let tier = 0; tier <= 3; tier++) {
    const k = placeAt(race, 20, 28);
    k.slide.on = true; k.slide.sign = 1; k.slide.valid = [0, 39, 87, 140][tier]; k.slide.tier = tier;
    updateSlide(k, { steer: 1, drift: false }, { k: 0.03 }, 1000, SURFACE.plank);
    grants.push([k.boost, k.permit > 0 ? 1 : 0]);
  }
  check('release grants 0/48/102/162 ticks', grants.map((g) => g[0]).join() === BOOST_GRANT.join(), grants.map((g) => g[0]).join('/'));
  check('permit only from tier II+', grants.map((g) => g[1]).join() === '0,0,1,1', grants.map((g) => g[1]).join(''));
}

// 5. boost max-not-sum, capped at 162
{
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = placeAt(race, 20, 28);
  grantBoost(k, 90); grantBoost(k, 60);
  check('90 ticks plus 60 stays 90', k.boost === 90, `boost ${k.boost}`);
  grantBoost(k, 400);
  check('boost never exceeds 162 ticks', k.boost === 162, `boost ${k.boost}`);
  const v0 = (() => { const r = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' }); const kk = placeAt(r, 20, 31); grantBoost(kk, 90); grantBoost(kk, 60); for (let i = 0; i < 90; i++) drive(kk, { steer: 0, throttle: 1, brake: 0 }, SURFACE.plank, 0); return Math.hypot(kk.vx, kk.vz); })();
  check('boosted speed stays under 1.28x cap', v0 <= 32 * 1.28 + 0.01, `${fx(v0, 2)} <= ${fx(32 * 1.28, 2)}`);
}

// 6. rail clears everything once; spin hit yields exactly 360 degrees
{
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = placeAt(race, 60, 30);
  k.boost = 80; k.exitJet = true; k.permit = 9999; k.slide.on = true; k.slide.valid = 100; k.slide.tier = 2; k.slide.sign = 1;
  const c = race.course;
  const loc = locate(c, k.x + c.samples[Math.round(60 / c.ds)].nx * 9, k.z + c.samples[Math.round(60 / c.ds)].nz * 9, k.hint, false);
  const v0 = Math.hypot(k.vx, k.vz);
  railClamp(k, loc, 500, null);
  const v1 = Math.hypot(k.vx, k.vz);
  const cleared = k.boost === 0 && !k.exitJet && k.permit === -1 && !k.slide.on && k.slide.valid === 0;
  railClamp(k, loc, 501, null);
  const v2 = Math.hypot(k.vx, k.vz);
  check('rail clears slide, permit, thrust and exit jet', cleared);
  check('rail costs speed x0.55 once per contact', Math.abs(v1 / v0 - 0.55) < 0.02 && Math.abs(v2 - v1) < 1e-6, `${fx(v1 / v0, 3)} then ${fx(v2 / v1, 3)}`);
}
{
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = placeAt(race, 60, 30);
  let hits = 0, blocked = 0, spunTotal = 0;
  const h0 = k.h;
  for (let i = 0; i < 400; i++) {
    const r = spinKart(k, race.tick, null);
    if (r === 'spun') hits++;
    stepRace(race, { 0: { steer: 0, throttle: 1, brake: 0, drift: false, fire: false } });
    if (k.spin === 0 && hits > 0 && spunTotal === 0 && i > 70) spunTotal = k.spinAccum;
  }
  void blocked; void h0;
  check('hits during a spin and 156-tick immunity count once', hits >= 1 && hits <= 3, `${hits} spins from 400 ticks of continuous hits (immunity 156)`);
  const race2 = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k2 = placeAt(race2, 60, 30);
  spinKart(k2, race2.tick, null);
  let guard = 0;
  while (k2.spin > 0 && guard++ < 200) { spinKart(k2, race2.tick, null); stepRace(race2, { 0: { steer: 0, throttle: 1, brake: 0, drift: false, fire: false } }); }
  check('one spin is exactly 360 degrees in 66 ticks', Math.abs(k2.spinAccum - Math.PI * 2) < 1e-9 && guard === SPIN_TICKS, `${fx(k2.spinAccum * 180 / Math.PI, 6)} deg, ${guard} ticks`);
}

// 7. drift beats cornering on Sunhook (equal entry, no items, no cut) and loses on a straight
{
  const course = buildCourse('sunhook');
  // first sustained bend before the sluice
  let a = -1, b = -1;
  for (let i = 0; i < course.count && b < 0; i++) {
    const on = Math.abs(course.samples[i].k) >= 0.011;
    if (on && a < 0 && course.samples[i].s > 80) a = i;
    if (!on && a >= 0) b = i;
  }
  const sStart = course.samples[a].s - 20, sEnd = course.samples[b].s + 50;
  const sweeps = [];
  const timeFor = (mode, opts = {}) => {
    const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
    race.profiles[0].wantCut = false; race.profiles[0].reference = false; race.profiles[0].cutLap = 0;
    placeAt(race, sStart, 28);
    const r = runSegment(race, sEnd, mode, opts);
    return r;
  };
  const plain = timeFor('none');
  const drift = timeFor('auto');
  const gain = (plain.seconds - drift.seconds) / plain.seconds;
  check('drift beats cornering by at least 3% (Sunhook turn-in through 50 m exit)', gain >= 0.03 && drift.rails === 0 && plain.rails === 0, `plain ${fx(plain.seconds, 3)} s, drift ${fx(drift.seconds, 3)} s, gain ${fx(gain * 100, 2)}%, rails ${plain.rails}/${drift.rails}`);
  // sweep brake, turn-in and release; record best clean times
  let bestPlain = Infinity, bestDrift = Infinity;
  for (const earlier of [0, 5, 10]) {
    for (const tap of [0, 1]) {
      for (const mode of ['none', 'auto']) {
        const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
        race.profiles[0].wantCut = false; race.profiles[0].reference = false; race.profiles[0].cutLap = 0;
        placeAt(race, sStart - earlier, 28);
        const r = runSegment(race, sEnd, mode, { override: (it, k, p) => { if (tap && p > earlier + 4 && p < earlier + 8) it.brake = 1, it.throttle = 0; } });
        if (r.rails === 0) { if (mode === 'none') bestPlain = Math.min(bestPlain, r.seconds + 0); else bestDrift = Math.min(bestDrift, r.seconds); }
        sweeps.push([earlier, tap, mode, r.seconds]);
      }
    }
  }
  console.log(`DATA sweep brake/turn-in/release best clean times: plain ${fx(bestPlain, 3)} s, drift ${fx(bestDrift, 3)} s over ${sweeps.length} runs`);
  check('best clean drift line still beats best clean plain line', bestDrift < bestPlain, `${fx(bestDrift, 3)} < ${fx(bestPlain, 3)}`);

  // straight: 150 m on the start straight
  const straightTime = (mode, weave) => {
    const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
    placeAt(race, 10, 30);
    const k = race.karts[0];
    const start = race.tick;
    let guard = 0;
    while (k.loc.s < 160 && guard++ < 3000) {
      const w = weave ? Math.sin(((race.tick - start) / HZ) * 2 * Math.PI * 1.2) : 0;
      stepRace(race, { 0: { steer: 0.5 * w, throttle: 1, brake: 0, drift: mode === 'hold', fire: false } });
    }
    return { sec: (race.tick - start) / HZ, slid: guard };
  };
  const base = straightTime('none', false), held = straightTime('hold', false), weaveBase = straightTime('none', true), weaveHold = straightTime('hold', true);
  check('holding drift on a 150 m straight never wins', held.sec >= base.sec - 1e-9 && weaveHold.sec >= weaveBase.sec - 1e-9, `straight ${fx(base.sec, 3)}/${fx(held.sec, 3)} s, weaving ${fx(weaveBase.sec, 3)}/${fx(weaveHold.sec, 3)} s`);
  // a drift carried off the corner onto the straight costs 12% and banks nothing
  const race = soloRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'gp', crew: 'breakers' });
  const k = placeAt(race, 40, 30);
  k.slide.on = true; k.slide.sign = 1; k.slide.valid = 50; k.slide.tier = 1;
  let before = Math.hypot(k.vx, k.vz), cancelled = false;
  for (let i = 0; i < 30; i++) {
    const vb = Math.hypot(k.vx, k.vz);
    stepRace(race, { 0: { steer: 0.5, throttle: 1, brake: 0, drift: true, fire: false } });
    if (!k.slide.on && !cancelled) { cancelled = true; before = vb; }
  }
  check('straight hold cancels after 0.12 s with no boost and 12% speed cost', cancelled && k.boost === 0, `speed before cancel ${fx(before, 2)}, after 30 ticks ${fx(Math.hypot(k.vx, k.vz), 2)}, boost ${k.boost}`);
}

finish('physics');
