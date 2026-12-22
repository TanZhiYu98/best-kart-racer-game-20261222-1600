// Drift state machine: lock a side into a curve, bank valid ticks into tiers, grant boost on release.
import { BOOST_GRANT, BOOST_MAX, PERMIT_TICKS, TIER_TICKS } from './config.js';
import { forwardSpeed } from './handling.js';

export function tierOf(valid) {
  return valid >= TIER_TICKS[2] ? 3 : valid >= TIER_TICKS[1] ? 2 : valid >= TIER_TICKS[0] ? 1 : 0;
}

export function grantBoost(k, ticks) {
  k.boost = Math.min(BOOST_MAX, Math.max(k.boost, ticks));
}

function endSlide(k) {
  const s = k.slide;
  s.on = false; s.sign = 0; s.valid = 0; s.invalid = 0; s.tier = 0;
}

// Returns an event name when something notable happened: 'start' | 'release' | 'cancel' | 'straight'.
export function updateSlide(k, it, loc, tick, surf) {
  const s = k.slide;
  const speed = forwardSpeed(k);
  if (k.spin > 0 || k.lock > 0) {
    if (s.on) endSlide(k);
    return null;
  }
  if (!s.on) {
    const curve = loc.k;
    if (it.drift && speed >= 16 && Math.abs(it.steer) >= 0.45 && Math.abs(curve) >= 0.011 && it.steer * curve > 0) {
      s.on = true; s.sign = Math.sign(it.steer); s.valid = 0; s.invalid = 0; s.tier = 0;
      return 'start';
    }
    return null;
  }
  if (!it.drift) {
    const tier = s.tier;
    const grant = BOOST_GRANT[tier];
    if (grant > 0) grantBoost(k, grant);
    if (tier >= 2) k.permit = tick + PERMIT_TICKS;
    endSlide(k);
    return 'release:' + tier;
  }
  if (it.steer * s.sign < -0.45) {
    endSlide(k);
    return 'cancel';
  }
  const valid = speed >= 16 && Math.abs(loc.k) >= 0.011 && loc.k * s.sign > 0;
  if (valid) {
    s.invalid = 0;
    if (surf && surf.loseCharge) { s.valid = 0; s.tier = 0; } else { s.valid++; s.tier = tierOf(s.valid); }
  } else {
    s.invalid++;
    if (s.invalid > 14) {
      // holding on a straight costs 12% speed and banks nothing
      k.vx *= 0.88; k.vz *= 0.88;
      endSlide(k);
      return 'straight';
    }
  }
  return null;
}
