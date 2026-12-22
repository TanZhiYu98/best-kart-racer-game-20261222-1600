// HUD on 1200x750: place 76 px over lap 44 at top left, item 86 px at right, speed 64 px with km/h at bottom
// right, route inset bottom left and the drift gauge under the kart. The central 60% x 50% stays panel-free.
import { COUNTDOWN_TICKS, HZ, ITEMS, TIER_COLORS, TIER_LABELS, TIER_TICKS, itemById } from './config.js';
import { proj } from './chase.js';

export const FONT = 'system-ui, "Segoe UI", "DejaVu Sans", Arial, sans-serif';
const INK = 'rgba(8,16,32,0.72)';

export function pill(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

export function text(ctx, s, x, y, size, color = '#fff', align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}

export function drawItemIcon(ctx, id, cx, cy, s) {
  const col = itemById(id).color;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(2, s * 0.07); ctx.strokeStyle = '#0a1426'; ctx.fillStyle = col;
  if (id === 'jet') {
    ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.quadraticCurveTo(s * 0.5, -s * 0.05, s * 0.2, s * 0.4); ctx.quadraticCurveTo(0, s * 0.55, -s * 0.2, s * 0.4); ctx.quadraticCurveTo(-s * 0.5, -s * 0.05, 0, -s * 0.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.moveTo(0, -s * 0.1); ctx.quadraticCurveTo(s * 0.2, s * 0.15, 0, s * 0.35); ctx.quadraticCurveTo(-s * 0.2, s * 0.15, 0, -s * 0.1); ctx.fill();
  } else if (id === 'bubble') {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, 7); ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    ctx.strokeStyle = '#e3f0ff'; ctx.beginPath(); ctx.arc(-s * 0.1, -s * 0.1, s * 0.25, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
  } else if (id === 'pulse') {
    for (let i = 3; i >= 1; i--) { ctx.beginPath(); ctx.arc(0, 0, s * 0.15 * i + s * 0.05, 0, 7); ctx.fillStyle = i % 2 ? col : '#fff0b0'; ctx.fill(); ctx.stroke(); }
  } else if (id === 'dart') {
    ctx.beginPath(); ctx.moveTo(s * 0.5, 0); ctx.lineTo(-s * 0.1, -s * 0.3); ctx.lineTo(-s * 0.1, -s * 0.1); ctx.lineTo(-s * 0.5, -s * 0.1); ctx.lineTo(-s * 0.5, s * 0.1); ctx.lineTo(-s * 0.1, s * 0.1); ctx.lineTo(-s * 0.1, s * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (id === 'snare') {
    ctx.beginPath();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = i % 2 ? s * 0.22 : s * 0.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(-s * 0.28, 0, s * 0.17, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(s * 0.28, 0, s * 0.17, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-s * 0.15, 0); ctx.bezierCurveTo(-s * 0.05, -s * 0.3, s * 0.05, s * 0.3, s * 0.15, 0); ctx.stroke();
  }
  ctx.restore();
}

function drawRouteInset(ctx, race, x, y, w, h) {
  const course = race.course;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of course.samples) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const sc = Math.min((w - 20) / (maxX - minX), (h - 20) / (maxZ - minZ));
  const ox = x + w / 2 - ((minX + maxX) / 2) * sc, oz = y + h / 2 + ((minZ + maxZ) / 2) * sc;
  const P = (px, pz) => [ox + px * sc, oz - pz * sc];
  pill(ctx, x, y, w, h, 12, INK, 'rgba(255,240,205,0.35)');
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  course.samples.forEach((p, i) => { const [a, b] = P(p.x, p.z); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
  ctx.closePath(); ctx.strokeStyle = '#f3e7cf'; ctx.lineWidth = 6; ctx.stroke();
  const ch = course.chord;
  ctx.beginPath(); const s0 = P(ch.strip[0].x, ch.strip[0].z), s1 = P(ch.strip[ch.strip.length - 1].x, ch.strip[ch.strip.length - 1].z);
  ctx.moveTo(s0[0], s0[1]); ctx.lineTo(s1[0], s1[1]); ctx.strokeStyle = '#ffb300'; ctx.lineWidth = 5; ctx.stroke();
  const st = P(course.stripe.x, course.stripe.z);
  ctx.fillStyle = '#fff'; ctx.fillRect(st[0] - 4, st[1] - 4, 8, 8);
  for (const k of race.karts.slice().reverse()) {
    const [a, b] = P(k.x, k.z);
    ctx.beginPath(); ctx.arc(a, b, k.id === 0 ? 6 : 4.5, 0, 7);
    ctx.fillStyle = k.id === 0 ? '#ff5a36' : k.color; ctx.fill();
    ctx.strokeStyle = k.id === 0 ? '#fff' : '#0a1426'; ctx.lineWidth = 2; ctx.stroke();
  }
  text(ctx, 'II', s0[0] + 8, s0[1] - 6, 15, '#ffcf33');
}

export function nearFork(race) {
  const k = race.karts[0];
  const ch = race.course.chord;
  if (k.loc.edge !== 'main') return null;
  const d = (ch.sa - k.loc.s + race.course.length) % race.course.length;
  return d < 70 ? d : null;
}

export function drawRaceHud(ctx, race, cam, ui) {
  const k = race.karts[0];
  const total = race.laps;
  const place = race.order.indexOf(0) + 1;
  const t = race.tick;
  const lap = Math.min(total, Math.max(1, k.lapsDone + 1));
  const finishedOrOut = k.finished || k.out;
  // place and lap, top left
  pill(ctx, 22, 20, 236, 142, 16, INK, 'rgba(255,240,205,0.3)');
  text(ctx, String(place), 46, 108, 76, '#ffffff');
  const pw = ctx.measureText(String(place)).width;
  text(ctx, '/6', 46 + pw + 6, 108, 30, '#c9d6e8');
  text(ctx, race.mode.id === 'knockout' ? `LAP ${lap}/${total}` : `LAP ${lap}/${total}`, 38, 152, 44, '#ffe9a8');
  // header
  text(ctx, `${race.course.name.toUpperCase()}  ·  ${race.mode.name.toUpperCase()}`, 600, 34, 22, 'rgba(255,255,255,0.92)', 'center');
  const secs = Math.max(0, (t - COUNTDOWN_TICKS) / HZ);
  const mm = Math.floor(secs / 60), ss = secs - mm * 60;
  text(ctx, `${mm}:${ss < 10 ? '0' : ''}${ss.toFixed(1)}`, 600, 66, 30, '#ffffff', 'center');
  if (race.mode.id === 'knockout') {
    const alive = race.karts.filter((o) => !o.out).length;
    text(ctx, `SURVIVORS ${alive}`, 600, 96, 20, '#ffb3a3', 'center');
  }
  if (k.wrongWay > 96) text(ctx, '↺ U-TURN: WRONG WAY', 600, 130, 32, '#ff6a4d', 'center');
  // item slot, right
  const ix = 1200 - 22 - 86, iy = 20;
  const pop = ui.pickupTick >= 0 ? Math.max(0, 1 - (t - ui.pickupTick) / 24) : 0;
  const sz = 86 + pop * 18;
  pill(ctx, ix - pop * 9, iy - pop * 9, sz, sz, 16, INK, k.item ? itemById(k.item).color : 'rgba(255,240,205,0.3)');
  if (k.item) {
    drawItemIcon(ctx, k.item, ix + 43, iy + 43, 62 + pop * 14);
    text(ctx, itemById(k.item).name.toUpperCase(), ix + 43, iy + 114, 20, itemById(k.item).color, 'center');
    text(ctx, 'E / MID CLICK', ix + 43, iy + 136, 15, '#d8e4f5', 'center');
  } else {
    text(ctx, 'EMPTY', ix + 43, iy + 52, 18, 'rgba(255,255,255,0.55)', 'center');
    text(ctx, 'grab a buoy', ix + 43, iy + 114, 15, 'rgba(255,255,255,0.6)', 'center');
  }
  // speed, bottom right
  const kmh = Math.round(Math.hypot(k.vx, k.vz) * 3.6);
  pill(ctx, 1200 - 22 - 236, 750 - 20 - 106, 236, 106, 16, INK, 'rgba(255,240,205,0.3)');
  text(ctx, String(kmh), 1200 - 160, 750 - 40, 64, k.boost > 0 ? '#ffcf5a' : '#ffffff', 'right');
  text(ctx, 'km/h', 1200 - 150, 750 - 42, 24, '#c9d6e8');
  if (k.boost > 0) {
    ctx.fillStyle = '#ffb300'; ctx.fillRect(1200 - 22 - 220, 750 - 20 - 20, 204 * Math.min(1, k.boost / 162), 6);
  }
  // route inset, bottom left
  drawRouteInset(ctx, race, 22, 750 - 20 - 156, 230, 156);
  // drift gauge under the kart
  const kp = proj(cam, k.x, 0, k.z);
  if (kp && !finishedOrOut) {
    const gx = kp.x, gy = Math.min(H_MAX, kp.y + 54);
    const sl = k.slide;
    const frac = sl.on ? sl.valid / TIER_TICKS[2] : 0;
    pill(ctx, gx - 112, gy - 14, 224, 28, 14, 'rgba(8,16,32,0.8)');
    const segs = [TIER_TICKS[0], TIER_TICKS[1] - TIER_TICKS[0], TIER_TICKS[2] - TIER_TICKS[1]];
    let x0 = gx - 106;
    const wTot = 212;
    let acc = 0;
    for (let i = 0; i < 3; i++) {
      const sw = (segs[i] / TIER_TICKS[2]) * wTot;
      const filled = Math.max(0, Math.min(1, (sl.valid - acc) / segs[i]));
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x0, gy - 8, sw - 3, 16);
      if (sl.on) { ctx.fillStyle = TIER_COLORS[i + 1]; ctx.fillRect(x0, gy - 8, (sw - 3) * filled, 16); }
      x0 += sw; acc += segs[i];
    }
    void frac;
    if (sl.on) text(ctx, TIER_LABELS[sl.tier] || '0', gx - 128, gy + 8, 28, TIER_COLORS[sl.tier], 'right');
    const fork = nearFork(race);
    if (sl.on && sl.tier >= 2 && fork !== null && fork < 45) {
      pill(ctx, gx - 120, gy + 22, 240, 40, 12, 'rgba(255,179,0,0.95)');
      text(ctx, 'RELEASE', gx - 24, gy + 50, 26, '#2a1608', 'center');
      pill(ctx, gx + 30, gy + 27, 80, 30, 7, '#fff7e0', '#2a1608');
      text(ctx, 'SPACE', gx + 70, gy + 49, 18, '#2a1608', 'center');
    } else if (t <= k.permit) {
      pill(ctx, gx - 100, gy + 22, 200, 34, 12, 'rgba(255,179,0,0.95)');
      text(ctx, 'SLUICE OPEN', gx, gy + 46, 21, '#2a1608', 'center');
    }
  }
  // countdown
  if (t < COUNTDOWN_TICKS) {
    const n = Math.ceil((COUNTDOWN_TICKS - t) / HZ);
    text(ctx, String(n), 600, 190, 120, '#ffffff', 'center');
  } else if (t < COUNTDOWN_TICKS + 80) text(ctx, 'GO!', 600, 190, 120, '#7dff9a', 'center');
  // lap flash
  if (ui.lapFlash > t) text(ctx, lap > total ? 'FINAL' : `LAP ${lap}`, 600, 200, 60, '#ffe9a8', 'center');
}

const H_MAX = 690;

export function itemList() { return ITEMS; }
