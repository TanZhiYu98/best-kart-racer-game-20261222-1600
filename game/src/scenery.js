// Trackside scenery and pickups as depth-keyed sprites: claw pylons marked II, striped sweeper posts,
// exit posts, windsock, parallax boats and the luminous pickup buoys.
import { ITEMS } from './config.js';
import { fillPoly, proj, toCam, mix } from './chase.js';

function post(ctx, cam, x, z, hgt, w, colA, colB, bands = 1) {
  for (let i = 0; i < bands; i++) {
    const y0 = (hgt / bands) * i, y1 = (hgt / bands) * (i + 1);
    const col = i % 2 ? colB : colA;
    fillPoly(ctx, cam, [[x - w, y0, z - w], [x + w, y0, z - w], [x + w, y1, z - w], [x - w, y1, z - w]], col);
    fillPoly(ctx, cam, [[x - w, y0, z + w], [x + w, y0, z + w], [x + w, y1, z + w], [x - w, y1, z + w]], mix(col, '#0b1a33', 0.25));
    fillPoly(ctx, cam, [[x + w, y0, z - w], [x + w, y0, z + w], [x + w, y1, z + w], [x + w, y1, z - w]], mix(col, '#0b1a33', 0.4));
  }
}

function label(ctx, cam, x, y, z, text, color, size) {
  const p = proj(cam, x, y, z);
  if (!p) return;
  ctx.font = `bold ${Math.max(8, size * p.sc)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = Math.max(2, 0.12 * p.sc); ctx.strokeStyle = '#2a1608'; ctx.strokeText(text, p.x, p.y);
  ctx.fillStyle = color; ctx.fillText(text, p.x, p.y);
}

export function collectScenery(ctx, cam, race, items) {
  const course = race.course;
  for (const pr of course.props) {
    const zc = toCam(cam, pr.x, 0, pr.z).zc;
    if (zc < 0.5 || zc > 260) continue;
    const key = zc - 1;
    if (pr.kind === 'pylon') {
      items.push({ z: key, fn: () => {
        post(ctx, cam, pr.x, pr.z, 4.2, 0.35, '#ffb300', '#8a4a00', 3);
        // claw: two angled tines toward the chord
        fillPoly(ctx, cam, [[pr.x - 0.3, 4.2, pr.z], [pr.x + 0.3, 4.2, pr.z], [pr.x + 0.9, 5.3, pr.z], [pr.x + 0.3, 5.3, pr.z]], '#ffcf33');
        fillPoly(ctx, cam, [[pr.x - 0.3, 4.2, pr.z], [pr.x + 0.3, 4.2, pr.z], [pr.x - 0.3, 5.3, pr.z], [pr.x - 0.9, 5.3, pr.z]], '#ffb300');
        label(ctx, cam, pr.x, 3.2, pr.z, pr.label, '#fff2b0', 0.95);
        const arrowSide = Math.sign(course.chord.side || 1);
        label(ctx, cam, pr.x, 2.2, pr.z, arrowSide > 0 ? '◀' : '▶', '#ffd75a', 0.8);
      } });
    } else if (pr.kind === 'sweeper') {
      items.push({ z: key, fn: () => {
        post(ctx, cam, pr.x, pr.z, 2.6, 0.28, '#f7f2ea', '#e24a3a', 4);
        const p = proj(cam, pr.x, 3.0, pr.z);
        if (p) {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, Math.max(6, 0.9 * p.sc));
          g.addColorStop(0, 'rgba(255,255,230,0.95)'); g.addColorStop(1, 'rgba(255,255,230,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(6, 0.9 * p.sc), 0, 7); ctx.fill();
        }
      } });
    } else if (pr.kind === 'post') {
      items.push({ z: key, fn: () => post(ctx, cam, pr.x, pr.z, 1.5, 0.22, '#e8d9b8', '#6b5033', 2) });
    } else if (pr.kind === 'exitpost') {
      items.push({ z: key, fn: () => post(ctx, cam, pr.x, pr.z, 3.4, 0.3, '#f7f2ea', '#e24a3a', 5) });
    } else if (pr.kind === 'sock') {
      items.push({ z: key + 30, fn: () => {
        post(ctx, cam, pr.x, pr.z, 9, 0.18, '#d9d4c8', '#d9d4c8', 1);
        const a = proj(cam, pr.x, 9, pr.z);
        if (!a) return;
        const wob = Math.sin(race.tick / 14) * 0.3;
        for (let i = 0; i < 5; i++) {
          const x0 = a.x + i * 0.9 * a.sc * 0.5, w0 = (1.2 - i * 0.18) * a.sc * 0.5;
          ctx.fillStyle = i % 2 ? '#fff4e0' : '#ff6a3d';
          ctx.fillRect(x0, a.y - w0 / 2 + wob * a.sc * 0.2 * i, a.sc * 0.5 * 0.9 + 1, w0);
        }
        ctx.fillStyle = '#ff6a3d';
        ctx.beginPath(); ctx.arc(a.x + 5 * 0.9 * a.sc * 0.5 + 4, a.y, Math.max(2, 0.18 * a.sc), 0, 7); ctx.fill();
      } });
    } else if (pr.kind === 'boat') {
      items.push({ z: key + 80, fn: () => {
        const p = proj(cam, pr.x, 0, pr.z);
        if (!p) return;
        const w = 4.2 * p.sc, h = 1.1 * p.sc;
        const bob = Math.sin(race.tick / 40 + pr.x) * 0.1 * p.sc;
        ctx.fillStyle = ['#e24a3a', '#f7f2ea', '#3f6fb3'][pr.tone];
        ctx.beginPath(); ctx.moveTo(p.x - w, p.y + bob - h * 0.2); ctx.lineTo(p.x + w, p.y + bob - h * 0.2); ctx.lineTo(p.x + w * 0.7, p.y + bob + h * 0.5); ctx.lineTo(p.x - w * 0.8, p.y + bob + h * 0.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fdf6e3'; ctx.fillRect(p.x - w * 0.2, p.y + bob - h * 1.1, w * 0.7, h * 0.9);
        ctx.fillStyle = '#2a1608'; ctx.fillRect(p.x + w * 0.05, p.y + bob - h * 2.1, w * 0.06, h * 1.0);
      } });
    }
  }
  // pickups
  for (const pk of race.pickups) {
    if (race.tick < pk.until) continue;
    const zc = toCam(cam, pk.x, 0, pk.z).zc;
    if (zc < 0.8 || zc > 150) continue;
    items.push({ z: zc - 1.5, fn: () => {
      const p = proj(cam, pk.x, 0.9 + Math.sin(race.tick / 20 + pk.x) * 0.12, pk.z);
      if (!p) return;
      const r = Math.max(4, 0.62 * p.sc);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
      g.addColorStop(0, 'rgba(210,255,255,0.9)'); g.addColorStop(0.4, 'rgba(120,230,255,0.45)'); g.addColorStop(1, 'rgba(120,230,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#f2ffff'; ctx.strokeStyle = '#1b6f8e'; ctx.lineWidth = Math.max(1.5, r * 0.14);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff6a3d';
      ctx.fillRect(p.x - r, p.y - r * 0.14, r * 2, r * 0.28);
      const q = proj(cam, pk.x, 0, pk.z);
      if (q) { ctx.fillStyle = 'rgba(5,20,40,0.35)'; ctx.beginPath(); ctx.ellipse(q.x, q.y, r * 0.9, r * 0.3, 0, 0, 7); ctx.fill(); }
    } });
  }
}

export function itemColor(id) {
  const it = ITEMS.find((i) => i.id === id);
  return it ? it.color : '#ffffff';
}
