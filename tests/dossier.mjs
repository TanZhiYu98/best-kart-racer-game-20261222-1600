// Runs main.ts twice into fresh directories and requires byte-identical output, within the time and size caps.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { check, finish, fx } from './lib.mjs';

const root = new URL('../', import.meta.url).pathname;

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
function run() {
  const dir = mkdtempSync(join(tmpdir(), 'kart-dossier-'));
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['main.ts'], { cwd: root, env: { ...process.env, MAKEFUN_OUTPUT_DIR: dir }, encoding: 'utf8' });
  const secs = (Date.now() - t0) / 1000;
  const files = walk(dir);
  const h = createHash('sha256');
  for (const f of files) { h.update(relative(dir, f)); h.update(readFileSync(f)); }
  const dossier = files.find((f) => f.endsWith('dossier.json'));
  const info = { dir, status: r.status, secs, hash: h.digest('hex'), count: files.length, dossierBytes: dossier ? statSync(dossier).size : -1, stderr: r.stderr };
  const index = files.find((f) => f.endsWith(join('game', 'index.html')));
  info.indexBytes = index ? statSync(index).size : -1;
  return info;
}
const a = run(), b = run();
check('main.ts exits 0 twice', a.status === 0 && b.status === 0, `${a.status}/${b.status} ${a.stderr.split('\n').filter((l) => !/Warn|trace/.test(l)).join(' ').slice(0, 160)}`);
check('both runs finish within 10 s', a.secs <= 10 && b.secs <= 10, `${fx(a.secs, 2)} s and ${fx(b.secs, 2)} s`);
check('output is byte-identical across the two runs', a.hash === b.hash && a.count === b.count, `${a.count} files, sha256 ${a.hash.slice(0, 16)}`);
check('dossier.json is at most 1.5 MiB', a.dossierBytes > 0 && a.dossierBytes <= 1.5 * 1048576, `${a.dossierBytes} bytes`);
check('game/index.html is at most 1 MiB', a.indexBytes > 0 && a.indexBytes <= 1048576, `${a.indexBytes} bytes`);
rmSync(a.dir, { recursive: true, force: true }); rmSync(b.dir, { recursive: true, force: true });
finish('dossier');
