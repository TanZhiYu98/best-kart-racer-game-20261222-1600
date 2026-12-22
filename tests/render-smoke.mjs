// Render smoke test without a browser: runs every draw path against a recording 2D context stub.
// It proves the renderer does not throw and draws a plausible amount; it does not make images.
import assert from 'node:assert/strict';
import { createRace, stepRace } from '../game/src/race.js';
import { planLine } from '../game/src/rivals.js';
import { makeView, updateView } from '../game/src/chase.js';
import { renderWorld } from '../game/src/app.js';
import { createGarage, drawGarage } from '../game/src/garage.js';
import { drawPause, drawResults } from '../game/src/screens.js';
import { TRACK_IDS } from '../game/src/config.js';
import { createChampionship } from '../game/src/championship.js';

function stubCtx() {
  const stats = { calls: 0, fills: 0, texts: [] };
  const grad = { addColorStop() {} };
  const target = {
    createLinearGradient: () => grad, createRadialGradient: () => grad, measureText: (s) => ({ width: String(s).length * 10 }),
    fillText: (s) => { stats.texts.push(String(s)); stats.calls++; }, strokeText: () => { stats.calls++; },
    fill: () => { stats.fills++; stats.calls++; },
  };
  const ctx = new Proxy(target, {
    get(t, p) { if (p in t) return t[p]; if (p === 'stats') return stats; return () => { stats.calls++; }; },
    set() { return true; },
  });
  return ctx;
}

let drawn = 0;
for (const track of TRACK_IDS) {
  const race = createRace({ track, cls: 'manta', item: 'pulse', mode: 'knockout', crew: 'stingers' }, 5);
  const view = makeView();
  for (let i = 0; i < 2400; i++) {
    const p = race.karts[0];
    stepRace(race, race.tick >= 360 ? { 0: planLine(race, p, race.profiles[0]) } : null);
    updateView(view, race);
    if (i % 400 === 0 || i === 100) {
      const ctx = stubCtx();
      renderWorld(ctx, race, view, { pickupTick: race.tick - 3, lapFlash: race.tick + 10 });
      assert.ok(ctx.stats.fills > 50, `${track} tick ${i}: expected plenty of fills, got ${ctx.stats.fills}`);
      assert.ok(ctx.stats.texts.includes('km/h'), 'speed label drawn');
      drawn++;
    }
  }
}
const g = createGarage();
const ctx = stubCtx();
drawGarage(ctx, g, 0);
assert.ok(g.buttons.length >= 8 + 5 + 3 + 6 + 3 + 2, 'garage exposes one button per option');
const buttons = [];
drawPause(ctx, buttons);
const race = createRace({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'cup', crew: 'traders' }, 3);
race.results = [{ id: 0, name: 'You', place: 1, time: 71.2 }, { id: 1, name: 'Pip', place: 2, time: 72.9 }, { id: 2, name: 'Nori', place: 3, time: null, dnf: true }];
drawResults(ctx, buttons, race, createChampionship({ track: 'sunhook', cls: 'skiff', item: 'jet', mode: 'cup', crew: 'traders' }, 3), true, []);
console.log(`render-smoke ok: ${drawn} world frames across ${TRACK_IDS.length} tracks plus garage, pause, results`);
