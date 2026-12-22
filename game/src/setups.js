// Setup catalogue: the numbers each selectable axis value feeds the simulation, so the 2,160 combinations
// can be enumerated and shown to be mechanically distinct (not paint, seeds, drops or legs).
import { CLASSES, CREWS, ITEMS, MODES, TRACK_IDS, allConfigs, classById, crewById, modeById } from './config.js';
import { buildCourse } from './courses.js';

// Effect constants each item applies, in ticks, metres or fractions (see items.js).
const ITEM_EFFECT = {
  jet: { thrustTicks: 132 },
  bubble: { shieldTicks: 360, blocks: 1 },
  pulse: { warnTicks: 42, radius: 9 },
  dart: { telegraphTicks: 36, speed: 48, lifeTicks: 168 },
  snare: { armTicks: 72, lifeTicks: 720 },
  siphon: { reach: 22, slow: 0.12, linkTicks: 144, breakAt: 26 },
};

export function trackParams(id) {
  const c = buildCourse(id);
  return {
    length: Math.round(c.length * 10), width: c.width, cutEntry: Math.round(c.chord.sa), cutSaving: Math.round(c.chord.saving * 10),
    wet: c.surfaces.filter((s) => s.kind === 'wet').length, salt: c.surfaces.filter((s) => s.kind === 'salt').length,
    pickupRows: c.pickups.length,
  };
}

export function effectiveParams(config) {
  const cls = classById(config.cls);
  const mode = modeById(config.mode);
  const crew = crewById(config.crew);
  return {
    track: trackParams(config.track),
    cls: { max: cls.maxSpeed, accel: cls.accel, yaw: cls.yaw, grip: cls.grip },
    item: { id: config.item, ...ITEM_EFFECT[config.item] },
    mode: { laps: mode.laps, knockout: mode.id === 'knockout', cup: mode.id === 'cup' },
    crew: { cut: crew.cut, outside: crew.outside, aggressive: crew.aggressive },
  };
}

export function signature(params) {
  return JSON.stringify(params);
}

export function countDistinctSetups() {
  const seen = new Set();
  for (const cfg of allConfigs()) seen.add(signature(effectiveParams(cfg)));
  return seen.size;
}

export const AXES = { tracks: TRACK_IDS.length, classes: CLASSES.length, items: ITEMS.length, modes: MODES.length, crews: CREWS.length };
