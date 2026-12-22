// Seeded random streams and state hashing. The simulation never touches Math.random or a clock.

export function createRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    get state() { return s; },
    set state(v) { s = v >>> 0; },
  };
}

export function deriveSeed(seed, salt) {
  let h = (seed ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// FNV-1a over a list of numbers, each quantised to 1e-4 so hashes ignore float noise below that.
export function hashNumbers(list, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < list.length; i++) {
    const q = Math.round(list[i] * 10000) | 0;
    for (let b = 0; b < 4; b++) {
      h ^= (q >>> (b * 8)) & 255;
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}
