// Real-browser checks and the screenshot shoot. Starts serve.ts in the background, drives headless Chrome over CDP,
// verifies hooks, replay hashes, same-origin requests and console cleanliness, then captures shots.json to screenshots/.
// If Chrome cannot start (it refuses without a domain policy on this host) the run prints SKIPPED and exits 2;
// it never writes placeholder images.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { launch } from './cdp.mjs';
import { check, finish } from './lib.mjs';

const PORT = 8123;
const root = new URL('../', import.meta.url);
const shots = JSON.parse(readFileSync(new URL('shots.json', root), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['serve.ts', '--port', String(PORT)], { cwd: root.pathname, stdio: 'ignore' });
console.log(`DATA preview server pid ${server.pid} on port ${PORT}`);
let chrome = null;
try {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    await sleep(150);
    try { up = (await fetch(`http://127.0.0.1:${PORT}/index.html`)).ok; } catch { /* retry */ }
  }
  check('preview server answers on localhost', up);
  if (!up) throw new Error('server did not start');

  try { chrome = await launch(9333, 1200, 750); } catch (e) {
    console.log(`SKIPPED browser checks and screenshots: ${e.message}`);
    process.exitCode = 2;
  }
  if (chrome) {
    const base = `http://127.0.0.1:${PORT}/index.html`;
    await chrome.goto(base);
    check('hooks exist', await chrome.eval('typeof window.render_game_to_text === "function" && typeof window.advanceTime === "function"'));
    const txt = JSON.parse(await chrome.eval('window.render_game_to_text()'));
    check('render_game_to_text returns JSON with a mode', !!txt && typeof txt === 'object', Object.keys(txt).slice(0, 6).join(','));
    await chrome.goto(`${base}?start=1&track=sunhook`);
    await chrome.eval('window.advanceTime(8000)');
    const race = JSON.parse(await chrome.eval('window.render_game_to_text()'));
    check('a started race advances past the countdown', JSON.stringify(race).includes('racing'));
    mkdirSync(new URL('screenshots/', root), { recursive: true });
    for (const s of shots.shots) {
      await chrome.goto(`${base}${s.query}`);
      const ok = await chrome.eval('window.__game && window.__game.replay ? window.__game.replay.ok : null');
      check(`${s.file}: replay hashes verified in the browser`, ok === true);
      const jpg = await chrome.jpeg(shots.quality);
      writeFileSync(new URL(`screenshots/${s.file}`, root), jpg);
      const size = statSync(new URL(`screenshots/${s.file}`, root)).size;
      check(`${s.file}: JPEG within ${shots.max_bytes} bytes`, size <= shots.max_bytes && jpg[0] === 0xff && jpg[1] === 0xd8, `${size} bytes`);
    }
    const errs = chrome.consoleErrors();
    check('no console errors or exceptions', errs.length === 0, errs.length ? JSON.stringify(errs[0]).slice(0, 200) : '');
    const external = chrome.requests().filter((u) => !u.startsWith(`http://127.0.0.1:${PORT}/`) && !u.startsWith('data:'));
    check('no external network requests', external.length === 0, external.slice(0, 3).join(' '));
  }
} finally {
  if (chrome) await chrome.close();
  server.kill('SIGTERM');
  console.log(`DATA preview server pid ${server.pid} stopped`);
}
finish('browser');
