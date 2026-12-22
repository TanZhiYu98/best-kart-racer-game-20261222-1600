// Minimal Chrome DevTools Protocol helper (Node 22 stdlib only): launch headless Chrome, open a page,
// evaluate scripts, send keys and mouse, capture JPEGs. Used by browser.mjs; never ships in game/.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CHROME = process.env.CHROME_BIN || '/opt/meta-chromium/chrome';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(port = 9333, width = 1200, height = 750) {
  const dir = mkdtempSync(join(tmpdir(), 'kart-chrome-'));
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=1', `--user-data-dir=${dir}`, `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });
  let info = null;
  for (let i = 0; i < 80 && !info; i++) {
    await sleep(150);
    try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { /* retry */ }
  }
  if (!info) { proc.kill('SIGKILL'); throw new Error('chrome did not start'); }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } else events.push(msg);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const myId = ++id;
    waiting.set(myId, (msg) => (msg.error ? rej(new Error(method + ': ' + msg.error.message)) : res(msg.result)));
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const api = {
    proc, send, events,
    async goto(url) { await send('Page.navigate', { url }); for (let i = 0; i < 100; i++) { await sleep(100); if (await api.eval('window.__ready === true')) return; } throw new Error('page not ready: ' + url); },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
      return r.result.value;
    },
    async key(code, key, down) {
      await send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
    },
    async mouse(type, x, y, button = 'none', buttons = 0) {
      await send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    },
    async jpeg(quality = 88) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality, clip: { x: 0, y: 0, width, height, scale: 1 } });
      return Buffer.from(r.data, 'base64');
    },
    consoleErrors() {
      return events.filter((e) => (e.method === 'Runtime.exceptionThrown') || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error'));
    },
    requests() {
      return events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
    },
    async close() { try { ws.close(); } catch { /* ignore */ } proc.kill('SIGKILL'); await sleep(100); try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } },
  };
  return api;
}
