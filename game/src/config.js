// Public declarations shared by every module: tick rate, kart classes, items, modes, crews, rivals.
// All numbers here are named constants so tests can state them as invariants.

export const HZ = 120;
export const DT = 1 / HZ;
export const RADIUS = 0.575; // kart disc radius in metres (1.15 m diameter)

// Stats in plan order: max m/s, acceleration m/s^2, yaw limit deg/s, lateral grip response 1/s.
export const CLASSES = [
  { id: 'skiff', name: 'Skiff', maxSpeed: 32, accel: 13, yaw: 96, grip: 8, blurb: 'Balanced all-rounder' },
  { id: 'needle', name: 'Needle', maxSpeed: 36, accel: 10, yaw: 81, grip: 6, blurb: 'Fast, wide turner' },
  { id: 'tug', name: 'Tug', maxSpeed: 30, accel: 17, yaw: 88, grip: 11, blurb: 'Quick off corners, grippy' },
  { id: 'fiddler', name: 'Fiddler', maxSpeed: 31, accel: 12, yaw: 116, grip: 7, blurb: 'Tight turner, loose tail' },
  { id: 'manta', name: 'Manta', maxSpeed: 34, accel: 11, yaw: 101, grip: 5, blurb: 'Slides far, fast exits' },
];

export const TRACK_IDS = ['sunhook', 'netrun', 'brine', 'windmill', 'ember', 'rivet', 'kite', 'moonpool'];
export const TRACK_NAMES = {
  sunhook: 'Sunhook', netrun: 'Net Run', brine: 'Brine', windmill: 'Windmill',
  ember: 'Ember', rivet: 'Rivet', kite: 'Kite', moonpool: 'Moonpool',
};

export const ITEMS = [
  { id: 'jet', name: 'Jet', color: '#ff8a1f', blurb: 'Orange: 1.1 s thrust, best on a straight' },
  { id: 'bubble', name: 'Bubble', color: '#3d8bff', blurb: 'Blue: blocks one hit within 3 s' },
  { id: 'pulse', name: 'Pulse', color: '#ffc82e', blurb: 'Gold: warns 0.35 s, spins all within 9 m' },
  { id: 'dart', name: 'Dart', color: '#ff3b3b', blurb: 'Red: telegraphed ray, then 48 m/s' },
  { id: 'snare', name: 'Snare', color: '#a45cff', blurb: 'Purple: trap arms 0.6 s, lasts 6 s' },
  { id: 'siphon', name: 'Siphon', color: '#37d67a', blurb: 'Green: tether nearest ahead, steal pace' },
];

export const MODES = [
  { id: 'gp', name: 'Grand Prix', laps: 3, blurb: 'Three laps, first across wins' },
  { id: 'knockout', name: 'Knockout', laps: 5, blurb: 'Last kart each lap is dropped' },
  { id: 'cup', name: 'Cup', laps: 2, blurb: 'Three tracks, two laps each, points' },
];

export const CREWS = [
  { id: 'breakers', name: 'Breakers', blurb: 'Cut the sluice 85% of the time', cut: 0.85, outside: 0.0, aggressive: false },
  { id: 'traders', name: 'Traders', blurb: 'Prefer the outside buoy line 85%', cut: 0.15, outside: 0.85, aggressive: false },
  { id: 'stingers', name: 'Stingers', blurb: 'Close in and fire at once', cut: 0.4, outside: 0.2, aggressive: true },
];

// Rival personalities. pace is the fractional speed-limit bias (-0.01 = 1% slower than reference).
export const RIVALS = [
  { id: 1, name: 'Pip', pace: -0.01, trait: 'lateBrake', color: '#3ec6c6' },
  { id: 2, name: 'Nori', pace: 0.01, trait: 'buoyHunter', color: '#8a3ec6' },
  { id: 3, name: 'Tuck', pace: 0.0, trait: 'driftChain', color: '#e8c33a' },
  { id: 4, name: 'Vela', pace: -0.005, trait: 'gateSeeker', color: '#4cae4c' },
  { id: 5, name: 'Brim', pace: 0.005, trait: 'earlyShield', color: '#e8e8d8' },
];

export const PLAYER = { id: 0, name: 'You', color: '#f4eadb' };

// Drift constants (plan: valid seconds I/II/III, release grants by tier).
export const TIER_TICKS = [39, 87, 140]; // ceil(0.32*120), ceil(0.72*120), ceil(1.16*120)
export const BOOST_GRANT = [0, 48, 102, 162]; // 0, .40, .85, 1.35 s
export const BOOST_MAX = 162;
export const PERMIT_TICKS = 90; // 0.75 s
export const EXIT_JET_TICKS = 54; // 0.45 s
export const SPIN_TICKS = 66;
export const IMMUNE_TICKS = 156;
export const COUNTDOWN_TICKS = 360;
export const GRID_SLOTS = 6;
export const POINTS = [10, 7, 5, 3, 2, 1];
export const TIER_COLORS = ['#cfd8dc', '#7ff0ff', '#ffb300', '#ff3df0'];
export const TIER_LABELS = ['', 'I', 'II', 'III'];

export function classById(id) { return CLASSES.find((c) => c.id === id) || CLASSES[0]; }
export function modeById(id) { return MODES.find((m) => m.id === id) || MODES[0]; }
export function crewById(id) { return CREWS.find((c) => c.id === id) || CREWS[0]; }
export function itemById(id) { return ITEMS.find((i) => i.id === id) || ITEMS[0]; }

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

// Default setup used by quick start and by tests.
export function defaultConfig() {
  return { track: 'sunhook', cls: 'skiff', item: 'bubble', mode: 'gp', crew: 'breakers' };
}

// One derived-parameter record per setup. Every axis value changes at least one number the sim reads.
export function allConfigs() {
  const out = [];
  for (const track of TRACK_IDS) for (const cls of CLASSES) for (const item of ITEMS)
    for (const mode of MODES) for (const crew of CREWS) {
      out.push({ track, cls: cls.id, item: item.id, mode: mode.id, crew: crew.id });
    }
  return out;
}
