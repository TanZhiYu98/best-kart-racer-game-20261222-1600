// Fixed-step loop: whole 120 Hz steps from an accumulator, remainder retained, paused on hide.
// advanceTime(ms) drives the same accumulator by hand with the animation frame stopped.
import { DT } from './config.js';

export function createAccumulator(step) {
  let acc = 0;
  return {
    get remainder() { return acc; },
    // Adds elapsed seconds, runs whole steps, returns the number run.
    advance(seconds, maxSteps = 24) {
      acc += Math.min(seconds, maxSteps * DT);
      let n = 0;
      while (acc >= DT - 1e-9 && n < maxSteps) {
        step();
        acc -= DT;
        n++;
      }
      if (acc < 0) acc = 0;
      return n;
    },
    reset() { acc = 0; },
  };
}

export function createLoop({ step, render }) {
  const acc = createAccumulator(step);
  let raf = 0, last = 0, running = false, manual = false;
  function frame(now) {
    if (!running) return;
    if (last) acc.advance((now - last) / 1000);
    last = now;
    render(acc.remainder / DT);
    raf = requestAnimationFrame(frame);
  }
  return {
    start() {
      if (running) return;
      running = true; last = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() { running = false; cancelAnimationFrame(raf); last = 0; },
    // Manual stepping: stops the animation frame so tests own the clock.
    advanceTime(ms) {
      if (running) { running = false; cancelAnimationFrame(raf); }
      manual = true;
      const n = acc.advance(ms / 1000, 100000);
      render(acc.remainder / DT);
      return n;
    },
    get manual() { return manual; },
    accumulator: acc,
  };
}
