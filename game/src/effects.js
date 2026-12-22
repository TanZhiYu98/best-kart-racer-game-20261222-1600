// Effects: actual tyre paths, drift sparks by tier, warning rings and rays, trap and tether visuals, hit flashes.
import { TIER_COLORS, itemById } from './config.js';
import { fillPoly, line3, proj, toCam } from './chase.js';

function ring(ctx, cam, x, z, r, color, width, steps = 28) {
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const cur = [x + Math.cos(a) * r, 0.12, z + Math.sin(a) * r];
    if (prev) line3(ctx, cam, prev, cur, color, width);
    prev = cur;
  }
}

export function collectEffects(ctx, cam, race, view, items) {
  const t = race.tick;
  // tyre trails
  for (const k of race.karts) {
    const tr = view.trails[k.id];
    if (tr.length < 2) continue;
    for (let i = 0; i < tr.length - 1; i += 6) {
      const slice = tr.slice(i, Math.min(i + 7, tr.length));
      const mid = slice[slice.length >> 1];
      const zc = toCam(cam, mid.ax, 0, mid.az).zc;
      if (zc < 0.7 || zc > 160) continue;
      items.push({ z: zc + 1.8, fn: () => {
        for (let j = 0; j < slice.length - 1; j++) {
          const a = slice[j], b = slice[j + 1];
          if (a.gap) continue;
          const age = (t - a.t) / 200;
          const alpha = Math.max(0, 0.75 - age * 0.7);
          const col = `rgba(14,16,22,${alpha.toFixed(3)})`;
          line3(ctx, cam, [a.ax, 0.09, a.az], [b.ax, 0.09, b.az], col, 3.2);
          line3(ctx, cam, [a.bx, 0.09, a.bz], [b.bx, 0.09, b.bz], col, 3.2);
        }
      } });
    }
  }
  // sparks and exhaust streaks
  for (const k of race.karts) {
    const zc = toCam(cam, k.x, 0, k.z).zc;
    if (zc < 0.8 || zc > 120) continue;
    if (!k.slide.on && k.boost <= 0) continue;
    items.push({ z: zc - 2.8, fn: () => {
      const c = Math.cos(k.h), s = Math.sin(k.h);
      if (k.slide.on) {
        const col = TIER_COLORS[Math.min(3, k.slide.tier)];
        for (let j = 0; j < 9; j++) {
          const ph = ((t * 5 + j * 37) % 24) / 24;
          const side = j % 2 ? 1 : -1;
          const back = 1.1 + ph * 1.8, lat = side * (0.7 + ((j * 13) % 7) * 0.09 + ph * 0.8);
          const lift = 0.25 + Math.sin(ph * 3.14) * 0.9;
          const x = k.x - c * back - s * lat, z = k.z - s * back + c * lat;
          const p = proj(cam, x, lift, z);
          if (!p) continue;
          const r = Math.max(1.5, (0.16 - ph * 0.09) * p.sc);
          ctx.fillStyle = col; ctx.globalAlpha = 1 - ph * 0.7;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      if (k.boost > 0) {
        for (let j = 0; j < 5; j++) {
          const ph = ((t * 3 + j * 11) % 16) / 16;
          const x = k.x - c * (1.6 + ph * 3.4), z = k.z - s * (1.6 + ph * 3.4);
          line3(ctx, cam, [x, 1.4, z], [x - c * 1.4, 1.4, z - s * 1.4], `rgba(255,${170 + j * 12},60,${(0.8 - ph * 0.7).toFixed(2)})`, 3);
        }
      }
    } });
  }
  // attacks
  for (const a of race.attacks) {
    const owner = race.karts[a.owner];
    if (a.type === 'pulse') {
      const f = Math.min(1, (t - a.t0) / 42);
      items.push({ z: toCam(cam, owner.x, 0, owner.z).zc + 1.5, fn: () => {
        ring(ctx, cam, owner.x, owner.z, 9, `rgba(255,200,46,${0.35 + 0.35 * (t % 8 < 4 ? 1 : 0.4)})`, 2.5);
        ring(ctx, cam, owner.x, owner.z, 9 * f, 'rgba(255,230,120,0.95)', 4);
      } });
    } else if (a.type === 'dart') {
      const age = t - a.t0;
      if (age < 36) {
        // sorted at the dart's own depth so the warning line lies on the road, not beneath it
        items.push({ z: toCam(cam, a.x, 0, a.z).zc + 2, fn: () => {
          const alpha = 0.35 + 0.5 * Math.abs(Math.sin(age / 4));
          line3(ctx, cam, [a.x, 0.5, a.z], [a.x + a.dx * 70, 0.5, a.z + a.dz * 70], `rgba(255,60,60,${alpha.toFixed(2)})`, 4);
        } });
      } else {
        const zc = toCam(cam, a.x, 0, a.z).zc;
        items.push({ z: zc - 1, fn: () => {
          line3(ctx, cam, [a.x - a.dx * 3, 0.9, a.z - a.dz * 3], [a.x, 0.9, a.z], 'rgba(255,90,60,0.8)', 6);
          line3(ctx, cam, [a.x - a.dx * 0.8, 0.9, a.z - a.dz * 0.8], [a.x + a.dx * 0.8, 0.9, a.z + a.dz * 0.8], '#fff0e0', 5);
        } });
      }
    } else if (a.type === 'snare') {
      const armed = t - a.t0 >= 72;
      const zc = toCam(cam, a.x, 0, a.z).zc;
      items.push({ z: zc + 1, fn: () => {
        const col = armed ? '#c27bff' : 'rgba(180,130,255,0.45)';
        ring(ctx, cam, a.x, a.z, 1.5, col, 3, 12);
        for (let i = 0; i < 6; i++) {
          const an = (i / 6) * Math.PI * 2;
          line3(ctx, cam, [a.x + Math.cos(an) * 0.5, 0.12, a.z + Math.sin(an) * 0.5], [a.x + Math.cos(an) * 1.6, 0.6, a.z + Math.sin(an) * 1.6], col, 3);
        }
      } });
    } else if (a.type === 'siphon') {
      const tg = race.karts[a.target];
      items.push({ z: -5, fn: () => {
        const ph = (t % 12) / 12;
        line3(ctx, cam, [owner.x, 1.4, owner.z], [tg.x, 1.4, tg.z], 'rgba(60,230,130,0.85)', 4);
        const mx = owner.x + (tg.x - owner.x) * ph, mz = owner.z + (tg.z - owner.z) * ph;
        const p = proj(cam, mx, 1.4, mz);
        if (p) { ctx.fillStyle = '#d6ffe6'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, 0.2 * p.sc), 0, 7); ctx.fill(); }
      } });
    }
  }
  // event flashes
  for (const e of race.events) {
    const age = t - e.t;
    if (age < 0 || age > 30) continue;
    const zc = toCam(cam, e.x, 0, e.z).zc;
    if (e.type === 'spin' || e.type === 'block' || e.type === 'rail') {
      items.push({ z: zc - 3, fn: () => {
        const p = proj(cam, e.x, 1.3, e.z);
        if (!p) return;
        const r = (0.6 + age * 0.1) * p.sc;
        ctx.globalAlpha = 1 - age / 30;
        ctx.strokeStyle = e.type === 'block' ? '#7fb7ff' : e.type === 'rail' ? '#ffe9a8' : '#fff7d0';
        ctx.lineWidth = Math.max(2, 0.25 * p.sc * (1 - age / 40));
        for (let i = 0; i < 8; i++) {
          const an = (i / 8) * Math.PI * 2 + (e.type === 'spin' ? 0.3 : 0);
          ctx.beginPath(); ctx.moveTo(p.x + Math.cos(an) * r * 0.6, p.y + Math.sin(an) * r * 0.6);
          ctx.lineTo(p.x + Math.cos(an) * r * 1.3, p.y + Math.sin(an) * r * 1.3); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } });
    } else if (e.type === 'pickup' && age < 26) {
      items.push({ z: zc - 3, fn: () => {
        const p = proj(cam, e.x, 1.6 + age * 0.06, e.z);
        if (!p) return;
        const col = itemById(e.item).color;
        ctx.globalAlpha = 1 - age / 26;
        ctx.strokeStyle = col; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, (0.5 + age * 0.12) * p.sc, 0, 7); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, 0.35 * p.sc, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      } });
    }
  }
}
