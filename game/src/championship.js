// Championship flow: GP and Knockout are single races; Cup is three two-lap races scored 10/7/5/3/2/1.
import { POINTS, TRACK_IDS } from './config.js';
import { createRace, finishAI } from './race.js';

export function cupTracks(opener) {
  const i = Math.max(0, TRACK_IDS.indexOf(opener));
  return [0, 3, 6].map((o) => TRACK_IDS[(i + o) % TRACK_IDS.length]);
}

export function createChampionship(config, seed) {
  const tracks = config.mode === 'cup' ? cupTracks(config.track) : [config.track];
  return {
    config: { ...config }, seed, tracks, round: 0, totals: [0, 0, 0, 0, 0, 0], times: [0, 0, 0, 0, 0, 0],
    history: [], lastOrder: null, over: false,
  };
}

// Config for the current round: same crew/class, current track, inverted previous order on the grid.
export function roundConfig(champ) {
  const cfg = { ...champ.config, track: champ.tracks[champ.round] };
  if (champ.lastOrder) cfg.gridOrder = champ.lastOrder.slice().reverse();
  else if (champ.config.mode === 'cup') cfg.gridOrder = [1, 2, 3, 0, 4, 5];
  return cfg;
}

export function startRound(champ) {
  return createRace(roundConfig(champ), champ.seed + champ.round * 7919);
}

// Fold a race into the standings. Shows the result first then finishes the AI with DNF timeout.
export function applyFinish(champ, race) {
  const results = race.results || finishAI(race);
  const row = [];
  for (const r of results) {
    const pts = POINTS[r.place - 1] || 0;
    champ.totals[r.id] += pts;
    champ.times[r.id] += r.time == null ? 999 : r.time;
    row.push({ id: r.id, place: r.place, points: pts, time: r.time });
  }
  champ.lastOrder = results.map((r) => r.id);
  champ.history.push(row);
  champ.round++;
  champ.over = champ.round >= champ.tracks.length;
  return row;
}

export function standings(champ) {
  const ids = [0, 1, 2, 3, 4, 5];
  ids.sort((a, b) => (champ.totals[b] - champ.totals[a]) || (champ.times[a] - champ.times[b]) || (a - b));
  return ids.map((id, i) => ({ id, rank: i + 1, points: champ.totals[id], time: champ.times[id] }));
}

export function playerWon(champ) {
  return standings(champ)[0].id === 0;
}
