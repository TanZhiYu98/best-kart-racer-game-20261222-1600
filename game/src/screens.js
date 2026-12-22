// Overlay screens: pause menu and the result panel with standings, splits and retry / next / garage buttons.
import { HZ, COUNTDOWN_TICKS } from './config.js';
import { pill, text } from './hud.js';

function button(ctx, buttons, label, action, x, y, w, h, primary) {
  pill(ctx, x, y, w, h, 12, primary ? '#2fbf71' : 'rgba(255,255,255,0.14)', primary ? '#d8ffe8' : '#ffe9a8');
  text(ctx, label, x + w / 2, y + h * 0.66, 24, primary ? '#05301a' : '#fff1cf', 'center');
  buttons.push({ x, y, w, h, action });
}

export function drawPause(ctx, buttons) {
  ctx.fillStyle = 'rgba(5,12,24,0.66)'; ctx.fillRect(0, 0, 1200, 750);
  text(ctx, 'PAUSED', 600, 250, 64, '#fff1cf', 'center');
  button(ctx, buttons, 'RESUME (Esc)', 'resume', 450, 300, 300, 56, true);
  button(ctx, buttons, 'RETRY', 'retry', 450, 372, 300, 56, false);
  button(ctx, buttons, 'GARAGE', 'garage', 450, 444, 300, 56, false);
}

function fmt(sec) {
  if (sec == null) return 'DNF';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

export function drawResults(ctx, buttons, race, champ, won, lastRow) {
  ctx.fillStyle = 'rgba(5,12,24,0.45)'; ctx.fillRect(0, 0, 1200, 750);
  const pr = race.results ? race.results.find((r) => r.id === 0) : null;
  const place = pr ? pr.place : race.order.indexOf(0) + 1;
  pill(ctx, 300, 210, 600, 400, 20, 'rgba(8,16,32,0.9)', 'rgba(255,240,205,0.4)');
  const title = place === 1 ? 'YOU WIN!' : `FINISHED ${place}${['', 'st', 'nd', 'rd'][place] || 'th'}`;
  text(ctx, title, 600, 270, 52, place === 1 ? '#ffe9a8' : '#ffffff', 'center');
  const rows = race.results || [];
  rows.forEach((r, i) => {
    const y = 316 + i * 30;
    const you = r.id === 0;
    if (you) { ctx.fillStyle = 'rgba(255,179,0,0.25)'; ctx.fillRect(330, y - 22, 540, 28); }
    text(ctx, String(r.place), 350, y, 22, '#ffffff', 'left');
    text(ctx, r.name, 390, y, 22, you ? '#ffe9a8' : '#e8f0fa', 'left');
    text(ctx, r.out ? 'DROPPED' : fmt(r.time), 640, y, 22, '#e8f0fa', 'right');
    if (champ && champ.tracks.length > 1) text(ctx, `${champ.totals[r.id]} pts`, 850, y, 22, '#ffcf33', 'right');
  });
  const splitLine = lastRow ? `Round ${champ.round}/${champ.tracks.length}` : '';
  text(ctx, splitLine, 600, 520, 18, '#9fb6cc', 'center');
  const last = champ && champ.over;
  button(ctx, buttons, 'RETRY', 'retry', 330, 540, 150, 50, false);
  button(ctx, buttons, last ? 'GARAGE' : 'NEXT RACE', last ? 'garage' : 'next', 500, 540, 200, 50, true);
  button(ctx, buttons, 'GARAGE', 'garage', 720, 540, 150, 50, false);
  void won; void HZ; void COUNTDOWN_TICKS;
}
