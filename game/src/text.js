// render_game_to_text: a compact JSON description of the live state, with axes and units.
import { HZ } from './config.js';

const r2 = (v) => Math.round(v * 100) / 100;

export function describeGame(app) {
  const base = { screen: app.screen, coords: 'x east, z north in metres; heading radians counter-clockwise from +x; speed m/s; time ticks at 120 Hz' };
  if (!app.race) {
    return JSON.stringify({ ...base, setup: app.garage.setup, rows: ['track', 'cls', 'item', 'mode', 'crew'], row: app.garage.row });
  }
  const race = app.race;
  const course = race.course;
  const me = race.karts[0];
  const ch = course.chord;
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const threats = race.attacks.map((a) => ({ type: a.type, owner: a.owner, age: race.tick - a.t0 }));
  const info = {
    ...base,
    phase: race.phase, tick: race.tick, seed: race.seed, setup: race.config, laps: race.laps,
    you: {
      x: r2(me.x), z: r2(me.z), heading: r2(me.h), speed: r2(Math.hypot(me.vx, me.vz)), steer: r2(me.steer),
      place: race.order.indexOf(0) + 1, lap: Math.min(race.laps, me.lapsDone + 1), nextGate: me.nextGate,
      branch: me.hint.edge === 'cut' ? 'sluice' : 'main', s: r2(me.loc.s), offset: r2(me.loc.offset),
      driftTier: me.slide.on ? me.slide.tier : 0, driftTicks: me.slide.valid, thrustTicks: me.boost,
      permitTicks: Math.max(0, me.permit - race.tick), item: me.item, shielded: race.tick < me.shield,
      distanceToFork: r2(((ch.sa - me.loc.s) + course.length) % course.length), wrongWay: me.wrongWay > 96,
    },
    karts: race.karts.slice(1).map((k) => ({ id: k.id, name: k.name, x: r2(k.x), z: r2(k.z), speed: r2(Math.hypot(k.vx, k.vz)), place: race.order.indexOf(k.id) + 1, dist: r2(d(k, me)), lap: Math.min(race.laps, k.lapsDone + 1), out: k.out })),
    order: race.order, threats,
    pickups: race.pickups.filter((p) => race.tick >= p.until).length,
    fork: { entryS: r2(ch.sa), mergeS: r2(ch.sb), saves: r2(ch.saving) },
    results: race.results ? race.results.map((r) => ({ place: r.place, name: r.name, time: r.time == null ? null : r2(r.time) })) : null,
    seconds: r2(race.tick / HZ),
  };
  if (app.champ && app.champ.tracks.length > 1) info.cup = { round: app.champ.round, tracks: app.champ.tracks, totals: app.champ.totals };
  if (app.replay) info.replay = { id: app.replay.id, ok: app.replay.ok, holdTick: app.replay.holdTick };
  return JSON.stringify(info);
}
