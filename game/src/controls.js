// Controls: keyboard and mouse become one intent per tick. Mouse X steers, left throttles, right drifts,
// middle fires, the bottom strip brakes. Pointer coordinates are mapped back into 1200x750 canvas space.

export function createControls(canvas, W, H) {
  const keys = new Set();
  const mouse = { x: W / 2, y: H / 2, left: false, right: false, middle: false, inside: false, used: false };
  const pressed = new Set(); // one-shot key presses consumed by menus
  const clicks = [];

  function map(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H };
  }
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', ' '].includes(e.key) || e.code === 'Space') e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = mouse.middle = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousemove', (e) => { const p = map(e); mouse.x = p.x; mouse.y = p.y; mouse.inside = true; mouse.used = true; });
  canvas.addEventListener('mouseleave', () => { mouse.inside = false; mouse.left = mouse.right = mouse.middle = false; });
  canvas.addEventListener('mousedown', (e) => {
    const p = map(e); mouse.x = p.x; mouse.y = p.y; mouse.inside = true; mouse.used = true;
    if (e.button === 0) { mouse.left = true; clicks.push({ x: p.x, y: p.y, button: 0 }); }
    if (e.button === 2) mouse.right = true;
    if (e.button === 1) { mouse.middle = true; e.preventDefault(); }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.left = false;
    if (e.button === 2) mouse.right = false;
    if (e.button === 1) mouse.middle = false;
  });

  let lastFire = false;
  return {
    keys, mouse,
    takePressed(code) { const had = pressed.has(code); pressed.delete(code); return had; },
    takeClicks() { return clicks.splice(0, clicks.length); },
    clearPressed() { pressed.clear(); },
    // One drive intent. Keyboard wins when any drive key is held; the mouse fills in otherwise.
    readIntent() {
      const k = keys;
      let steer = 0, throttle = 0, brake = 0, drift = false, fire = false;
      const left = k.has('KeyA') || k.has('ArrowLeft'), right = k.has('KeyD') || k.has('ArrowRight');
      const up = k.has('KeyW') || k.has('ArrowUp'), down = k.has('KeyS') || k.has('ArrowDown');
      if (left) steer += 1;
      if (right) steer -= 1;
      if (up) throttle = 1;
      if (down) brake = 1;
      if (k.has('Space')) drift = true;
      const keyFire = k.has('KeyE');
      const mouseDrive = mouse.inside && mouse.used && !left && !right && !up && !down;
      if (mouseDrive) {
        const dx = (mouse.x - W / 2) / (W * 0.25);
        steer = -Math.max(-1, Math.min(1, Math.abs(dx) < 0.06 ? 0 : dx));
        if (mouse.left) throttle = 1;
        if (mouse.right) drift = true;
        if (mouse.y > H * 0.9) brake = 1;
      }
      const wantFire = keyFire || mouse.middle;
      fire = wantFire && !lastFire;
      lastFire = wantFire;
      return { steer, throttle, brake, drift, fire, reset: k.has('KeyR') };
    },
  };
}
