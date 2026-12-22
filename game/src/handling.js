// Kart handling: stats, steering smoothing, throttle, grip and the per-tick velocity/pose update.
import { DT, clamp, wrapAngle } from './config.js';
import { newHint } from './road.js';

export function createKart(id, cls, grid, pace = 0) {
  return {
    id, cls, pace,
    x: grid.x, z: grid.z, h: grid.h, vx: 0, vz: 0, steer: 0,
    slide: { on: false, sign: 0, valid: 0, invalid: 0, tier: 0 },
    boost: 0, exitJet: false, permit: -1, spin: 0, spinAccum: 0, immune: -1, shield: -1,
    item: null, hint: newHint(), loc: null, railTouch: false, lock: 0, stuck: 0, wrongWay: 0,
    siphon: null, slowUntil: -1, spinCount: 0,
    lap: 0, nextGate: 0, lapsDone: 0, gatesPassed: 0, lastGate: 0, legalS: 0, legalTotal: 0, lastLegalS: 0,
    finished: false, finishTick: -1, out: false, outTick: -1, lastX: grid.x, lastZ: grid.z,
    speedKmh: 0, attackWarn: 0, onCutTicks: 0, usedCut: 0,
  };
}

export function forwardSpeed(k) {
  return k.vx * Math.cos(k.h) + k.vz * Math.sin(k.h);
}

export function speedOf(k) {
  return Math.hypot(k.vx, k.vz);
}

// Applies one DT step. surf is a SURFACE entry; tick is the current tick for slow timers.
export function drive(k, it, surf, tick) {
  const cls = k.cls;
  const sl = k.slide;
  const target = clamp(it.steer, -1, 1);
  const rate = DT / 0.16;
  k.steer += clamp(target - k.steer, -rate, rate);

  let fx = Math.cos(k.h), fz = Math.sin(k.h);
  let lx = -fz, lz = fx;
  let fwd = k.vx * fx + k.vz * fz;
  let lat = k.vx * lx + k.vz * lz;

  const boosted = k.boost > 0;
  const slowMul = tick < k.slowUntil ? 0.88 : 1;
  let cap = cls.maxSpeed * (1 + k.pace) * surf.cap * slowMul;
  if (sl.on && !boosted) cap *= 0.96;
  if (boosted) cap *= 1.28;
  const acc = cls.accel * surf.accel * (boosted ? 2.2 : 1);

  if (it.brake > 0) {
    if (fwd > 0) fwd = Math.max(0, fwd - 22 * DT * it.brake);
    else fwd = Math.max(-8, fwd - cls.accel * 0.6 * DT);
  } else if (it.throttle > 0 || boosted) {
    const thr = boosted ? 1 : it.throttle;
    if (fwd < cap) fwd = Math.min(cap, fwd + acc * thr * DT);
    else fwd = Math.max(cap, fwd - 10 * DT);
  } else {
    fwd = fwd > 0 ? Math.max(0, fwd - 3 * DT) : Math.min(0, fwd + 3 * DT);
  }
  // hard steering scrubs speed toward 79% of the cap unless drifting or boosted
  if (Math.abs(k.steer) > 0.55 && !sl.on && !boosted && fwd > cap * 0.79) {
    fwd = Math.max(cap * 0.79, fwd - 9 * DT);
  }

  // yaw
  let steerEff = k.steer;
  let yawMul = 1;
  if (sl.on) {
    steerEff = sl.sign * clamp(k.steer * sl.sign + 0.04, 0.2, 1);
    yawMul = 1.18;
  }
  const damp = clamp(Math.abs(fwd) / 8, 0, 1);
  const dir = fwd >= 0 ? 1 : -1;
  const yawRate = steerEff * (cls.yaw * Math.PI / 180) * yawMul * damp * dir;
  k.h = wrapAngle(k.h + yawRate * DT);

  // ease lateral velocity toward the heading by grip
  const grip = cls.grip * surf.grip * (sl.on ? 0.52 : 1);
  const nfx = Math.cos(k.h), nfz = Math.sin(k.h);
  const nlx = -nfz, nlz = nfx;
  // carry world velocity through the heading change
  const wvx = fx * fwd + lx * lat, wvz = fz * fwd + lz * lat;
  let nf = wvx * nfx + wvz * nfz;
  let nl = wvx * nlx + wvz * nlz;
  // speed along the old direction stays; only the split changes with the rotation
  nl *=Math.exp(-grip * DT);
  if (sl.on) {
    const maxLat = Math.abs(nf) * Math.tan(28 * Math.PI / 180);
    nl = clamp(nl, -maxLat, maxLat);
  }
  // keep the magnitude set by the throttle model (rotation alone does not change speed)
  const mag = Math.hypot(nf, nl);
  const want = Math.hypot(fwd, lat * Math.exp(-grip * DT));
  if (mag > 1e-6 && Math.abs(fwd) > 0.01) {
    const sc = Math.min(1.5, want / mag);
    nf *= sc; nl *= sc;
  }
  k.vx = nfx * nf + nlx * nl;
  k.vz = nfz * nf + nlz * nl;
  k.x += k.vx * DT;
  k.z += k.vz * DT;
  k.speedKmh = Math.hypot(k.vx, k.vz) * 3.6;
  if (k.boost > 0) k.boost--;
}

// A spinning kart ignores input, loses speed on its first tick and turns exactly one revolution in n ticks.
export function driveSpin(k, n) {
  const step = (Math.PI * 2) / n;
  k.h = wrapAngle(k.h + step);
  k.spinAccum += step;
  k.spin--;
  const f = 1 - 0.8 * DT * 4;
  k.vx *= f; k.vz *= f;
  k.x += k.vx * DT;
  k.z += k.vz * DT;
  k.speedKmh = Math.hypot(k.vx, k.vz) * 3.6;
  if (k.boost > 0) k.boost--;
}
