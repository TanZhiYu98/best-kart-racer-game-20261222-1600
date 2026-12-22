// Entry module: builds the app on the canvas, honours ?replay=id&tick=n and ?start=1 queries, starts the loop.
import { createApp } from './app.js';

const canvas = document.getElementById('game');
const shell = createApp(canvas);
const q = new URLSearchParams(location.search);

function fit() {
  const s = Math.min(window.innerWidth / 1200, window.innerHeight / 750);
  canvas.style.width = Math.floor(1200 * s) + 'px';
  canvas.style.height = Math.floor(750 * s) + 'px';
}
window.addEventListener('resize', fit);
fit();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) shell.loop.stop();
  else if (!shell.app.replay) shell.loop.start();
});

(async () => {
  if (q.get('replay')) {
    await shell.loadReplay(q.get('replay'), Number(q.get('tick')) || 0);
  } else {
    if (q.get('start')) shell.startFromQuery(q);
    shell.render();
    shell.loop.start();
  }
  document.title = 'Clawline Karts';
  window.__ready = true;
})();
