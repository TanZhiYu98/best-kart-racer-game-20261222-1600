// Garage: choose track, class, starter item, mode and crew by click or arrows, then start or quick start.
import { CLASSES, CREWS, ITEMS, MODES, TRACK_IDS, TRACK_NAMES, defaultConfig } from './config.js';
import { buildCourse } from './courses.js';
import { FONT, drawItemIcon, pill, text } from './hud.js';

export const ROWS = [
  { key: 'track', label: 'TRACK', options: TRACK_IDS.map((id) => ({ id, name: TRACK_NAMES[id] })) },
  { key: 'cls', label: 'CLASS', options: CLASSES.map((c) => ({ id: c.id, name: c.name })) },
  { key: 'item', label: 'STARTER', options: ITEMS.map((i) => ({ id: i.id, name: i.name })) },
  { key: 'mode', label: 'MODE', options: MODES.map((m) => ({ id: m.id, name: m.name })) },
  { key: 'crew', label: 'CREW', options: CREWS.map((c) => ({ id: c.id, name: c.name })) },
];

const ROW_Y = 150, ROW_H = 74, X0 = 200, X1 = 1150;

export function createGarage() {
  return { setup: defaultConfig(), row: 0, buttons: [] };
}

function change(g, row, dir) {
  const r = ROWS[row];
  const i = r.options.findIndex((o) => o.id === g.setup[r.key]);
  g.setup[r.key] = r.options[(i + dir + r.options.length) % r.options.length].id;
}

export function garageKey(g, code) {
  if (code === 'ArrowUp') g.row = (g.row + ROWS.length - 1) % ROWS.length;
  else if (code === 'ArrowDown') g.row = (g.row + 1) % ROWS.length;
  else if (code === 'ArrowLeft') change(g, g.row, -1);
  else if (code === 'ArrowRight') change(g, g.row, 1);
  else if (code === 'Enter' || code === 'Space') return 'start';
  else if (code === 'KeyQ') return 'quick';
  return null;
}

export function garageClick(g, x, y) {
  for (const b of g.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.action === 'chip') { g.row = b.row; g.setup[ROWS[b.row].key] = b.id; return null; }
      return b.action;
    }
  }
  return null;
}

export function drawGarage(ctx, g, tick) {
  const grad = ctx.createLinearGradient(0, 0, 0, 750);
  grad.addColorStop(0, '#ffcf9a'); grad.addColorStop(0.45, '#ff8a6e'); grad.addColorStop(0.46, '#1d6f8e'); grad.addColorStop(1, '#0b2740');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1200, 750);
  ctx.fillStyle = 'rgba(8,16,32,0.55)'; ctx.fillRect(0, 0, 1200, 750);
  text(ctx, 'CLAWLINE KARTS', 60, 74, 56, '#fff1cf');
  text(ctx, 'Hermit crabs, enamel hot rods, fishing piers. Drift to unlock the tide gates.', 62, 108, 22, '#cfe3f5');
  g.buttons = [];
  ROWS.forEach((r, ri) => {
    const y = ROW_Y + ri * ROW_H;
    text(ctx, r.label, 60, y + 40, 22, ri === g.row ? '#ffcf33' : '#9fb6cc');
    const n = r.options.length, gap = 8;
    const w = (X1 - X0 - gap * (n - 1)) / n;
    r.options.forEach((o, oi) => {
      const x = X0 + oi * (w + gap);
      const sel = g.setup[r.key] === o.id;
      pill(ctx, x, y, w, 56, 12, sel ? '#ffb300' : 'rgba(255,255,255,0.1)', ri === g.row ? '#ffe9a8' : 'rgba(255,255,255,0.2)');
      if (r.key === 'item') drawItemIcon(ctx, o.id, x + 24, y + 28, 28);
      text(ctx, o.name, x + w / 2 + (r.key === 'item' ? 12 : 0), y + 36, w > 150 ? 22 : 19, sel ? '#2a1608' : '#e8f0fa', 'center');
      g.buttons.push({ x, y, w, h: 56, action: 'chip', row: ri, id: o.id });
    });
  });
  // detail panel
  const s = g.setup;
  const cls = CLASSES.find((c) => c.id === s.cls);
  const item = ITEMS.find((i) => i.id === s.item);
  const mode = MODES.find((m) => m.id === s.mode);
  const crew = CREWS.find((c) => c.id === s.crew);
  const course = buildCourse(s.track);
  pill(ctx, 60, 536, 1090, 150, 16, 'rgba(8,16,32,0.7)', 'rgba(255,240,205,0.25)');
  text(ctx, `${cls.name.toUpperCase()}  ${cls.blurb}`, 84, 572, 22, '#ffe9a8');
  const stats = [['SPEED', cls.maxSpeed / 36], ['ACCEL', cls.accel / 17], ['TURN', cls.yaw / 116], ['GRIP', cls.grip / 11]];
  stats.forEach(([label, v], i) => {
    text(ctx, label, 84, 604 + i * 20, 14, '#9fb6cc');
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(150, 592 + i * 20, 130, 10);
    ctx.fillStyle = '#ff8a4d'; ctx.fillRect(150, 592 + i * 20, 130 * v, 10);
  });
  text(ctx, `${course.name}: ${Math.round(course.length)} m, sluice saves ${course.chord.saving.toFixed(0)} m (release drift tier II)`, 320, 572, 20, '#e8f0fa');
  text(ctx, `${item.name}: ${item.blurb}`, 320, 604, 18, item.color);
  text(ctx, `${mode.name}: ${mode.blurb}`, 320, 634, 18, '#e8f0fa');
  text(ctx, `${crew.name}: ${crew.blurb}`, 320, 664, 18, '#e8f0fa');
  // buttons
  pill(ctx, 800, 574, 170, 54, 14, '#2fbf71', '#d8ffe8');
  text(ctx, 'START', 885, 610, 28, '#05301a', 'center');
  g.buttons.push({ x: 800, y: 574, w: 170, h: 54, action: 'start' });
  pill(ctx, 984, 574, 150, 54, 14, 'rgba(255,255,255,0.14)', '#ffe9a8');
  text(ctx, 'QUICK (Q)', 1059, 609, 22, '#fff1cf', 'center');
  g.buttons.push({ x: 984, y: 574, w: 150, h: 54, action: 'quick' });
  text(ctx, 'Arrows pick · Enter starts · Drive: WASD/arrows, Space drift, E item, R reset, Esc pause · Mouse: X steer, L throttle, R drift, MID item', 600, 722, 17, '#cfe3f5', 'center');
  void FONT; void tick;
}
