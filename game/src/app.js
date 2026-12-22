// Application shell: screens (garage, race, pause, results), championship flow, replay hold and test hooks.
import { COUNTDOWN_TICKS, HZ, defaultConfig } from './config.js';
import { H, W, collectRoad, collectStartLine, drawBackdrop, makeCamera, makeView, updateView } from './chase.js';
import { collectScenery } from './scenery.js';
import { collectEffects } from './effects.js';
import { collectKarts } from './karts.js';
import { drawRaceHud } from './hud.js';
import { createControls } from './controls.js';
import { createLoop } from './loop.js';
import { createGarage, drawGarage, garageClick, garageKey } from './garage.js';
import { drawPause, drawResults } from './screens.js';
import { stepRace, finishAI } from './race.js';
import { applyFinish, createChampionship, playerWon, startRound } from './championship.js';
import { inputReader, playTo } from './replay.js';
import { describeGame } from './text.js';

export function renderWorld(ctx, race, view, ui) {
  const cam = makeCamera(view, race);
  drawBackdrop(ctx, cam, race);
  const items = [];
  collectRoad(ctx, cam, race, items);
  collectStartLine(ctx, cam, race, items);
  collectScenery(ctx, cam, race, items);
  collectEffects(ctx, cam, race, view, items);
  collectKarts(ctx, cam, race, items);
  items.sort((a, b) => b.z - a.z);
  for (const it of items) it.fn();
  drawRaceHud(ctx, race, cam, ui);
  return cam;
}

export function createApp(canvas) {
  const ctx = canvas.getContext('2d');
  const controls = createControls(canvas, W, H);
  const app = {
    screen: 'garage', garage: createGarage(), race: null, champ: null, view: makeView(), seed: 20261222,
    ui: { pickupTick: -1, lapFlash: -1 }, buttons: [], replay: null, paused: false, lastRow: null, resultsDone: false,
  };

  function newChampionship() {
    app.champ = createChampionship(app.garage.setup, app.seed);
    beginRound();
  }
  function beginRound() {
    app.race = startRound(app.champ);
    app.view = makeView();
    updateView(app.view, app.race);
    app.ui = { pickupTick: -1, lapFlash: -1 };
    app.screen = 'race';
    app.paused = false;
    app.resultsDone = false;
    app.replay = null;
    loop.accumulator.reset();
  }

  function onAction(action) {
    if (action === 'start') { app.seed = 20261222; newChampionship(); }
    else if (action === 'quick') { app.garage.setup = defaultConfig(); app.seed = 20261222; newChampionship(); }
    else if (action === 'resume') app.paused = false;
    else if (action === 'retry') {
      if (app.champ) { if (app.champ.history.length && app.resultsDone) { app.champ.round = Math.max(0, app.champ.round - 1); app.champ.history.pop(); } beginRound(); }
    } else if (action === 'next') {
      app.seed += 1;
      if (app.champ.over) goGarage(); else beginRound();
    } else if (action === 'garage') goGarage();
  }
  function goGarage() {
    app.screen = 'garage'; app.race = null; app.champ = null; app.paused = false; app.replay = null;
  }

  function step() {
    const race = app.race;
    if (!race || app.screen !== 'race' || app.paused) return;
    if (app.replay) {
      if (!app.replay.playing) return;
      const it = race.tick >= COUNTDOWN_TICKS ? app.replay.next() : null;
      stepRace(race, it ? { 0: it } : null);
    } else if (race.phase !== 'done') {
      const it = controls.readIntent();
      const before = race.karts[0].item;
      stepRace(race, { 0: it });
      if (!before && race.karts[0].item) app.ui.pickupTick = race.tick;
    }
    updateView(app.view, race);
    for (const e of race.events) if (e.t === race.tick - 1 && e.id === 0 && e.type === 'lap') app.ui.lapFlash = race.tick + 90;
    if ((race.phase === 'finished' || race.phase === 'done') && !app.resultsDone && race.karts[0]) {
      if (race.phase === 'finished' && race.tick - race.playerFinishTick > 150) finishRound();
      else if (race.phase === 'done') finishRound();
    }
  }
  function finishRound() {
    if (app.resultsDone) return;
    if (!app.replay) {
      finishAI(app.race);
      app.lastRow = applyFinish(app.champ, app.race);
    }
    app.resultsDone = true;
    controls.clearPressed();
  }

  function handleInput() {
    const clicks = controls.takeClicks();
    for (const c of clicks) {
      let act = null;
      if (app.screen === 'garage') act = garageClick(app.garage, c.x, c.y);
      else for (const b of app.buttons) if (c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) act = b.action;
      if (act) onAction(act);
    }
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Space', 'KeyQ']) {
      if (!controls.takePressed(code)) continue;
      if (app.screen === 'garage') {
        const r = garageKey(app.garage, code);
        if (r) onAction(r);
      } else if (code === 'Enter' && app.screen === 'race' && app.resultsDone && !app.replay) {
        // an actual Enter keydown edge on the results screen; presses made during the race were cleared when it ended
        onAction(app.champ && app.champ.over ? 'garage' : 'next');
      }
    }
    if (controls.takePressed('Escape')) {
      if (app.screen === 'race' && !app.resultsDone) app.paused = !app.paused;
      else if (app.replay) goGarage();
    }
    if (controls.takePressed('KeyR') && app.screen === 'race' && app.replay) app.replay.playing = !app.replay.playing;
  }

  function render() {
    handleInput();
    app.buttons = [];
    if (app.screen === 'garage' || !app.race) {
      drawGarage(ctx, app.garage, 0);
      return;
    }
    renderWorld(ctx, app.race, app.view, app.ui);
    if (app.replay) {
      ctx.fillStyle = 'rgba(8,16,32,0.7)'; ctx.fillRect(430, 722, 340, 24);
      ctx.fillStyle = app.replay.ok ? '#9fffbf' : '#ff9f9f'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`REPLAY ${app.replay.id} tick ${app.race.tick} ${app.replay.ok ? 'hashes verified' : 'HASH MISMATCH'} (R play/pause, Esc exit)`, 600, 739);
    }
    if (app.resultsDone && !app.replay) drawResults(ctx, app.buttons, app.race, app.champ, playerWon(app.champ), app.lastRow);
    else if (app.paused) drawPause(ctx, app.buttons);
  }

  const loop = createLoop({ step, render });

  async function loadReplay(id, tick) {
    const res = await fetch(`./replays/${id}.tape`);
    const tape = await res.json();
    const view = makeView();
    const result = playTo(tape, tick, (race) => updateView(view, race));
    app.race = result.race; app.view = view;
    app.champ = createChampionship(tape.setup, tape.seed);
    app.screen = 'race'; app.paused = false; app.resultsDone = false;
    app.ui = { pickupTick: -1, lapFlash: -1 };
    for (const e of result.race.events) if (e.type === 'pickup' && e.id === 0 && result.race.tick - e.t < 24) app.ui.pickupTick = e.t;
    const reader = inputReader(tape.runs);
    for (let i = COUNTDOWN_TICKS; i < result.race.tick; i++) reader();
    app.replay = { id, ok: result.ok, holdTick: tick, playing: false, next: reader };
    loop.stop();
    loop.advanceTime(0);
    return result.ok;
  }

  function startFromQuery(q) {
    const setup = { ...defaultConfig() };
    for (const key of ['track', 'cls', 'item', 'mode', 'crew']) if (q.get(key)) setup[key] = q.get(key);
    app.garage.setup = setup;
    app.seed = Number(q.get('seed')) || 20261222;
    newChampionship();
  }

  window.render_game_to_text = () => describeGame(app);
  window.advanceTime = (ms) => loop.advanceTime(ms);
  window.__game = app;
  return { app, loop, loadReplay, startFromQuery, controls, render, HZ };
}
