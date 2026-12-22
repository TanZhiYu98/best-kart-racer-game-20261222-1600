// Runs every suite in order and prints one line per suite. Exit code 1 if a suite failed; the browser suite exits 2
// when Chrome is unavailable, which is reported as SKIPPED rather than passed.
import { spawnSync } from 'node:child_process';

const suites = ['render-smoke', 'physics', 'rules', 'balance', 'witness', 'dossier', 'browser'];
let failed = 0;
for (const name of suites) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [`tests/${name}.mjs`], { cwd: new URL('../', import.meta.url).pathname, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = (r.stdout || '').split('\n');
  const last = lines.filter((l) => /checks passed|render-smoke ok|SKIPPED/.test(l)).pop() || '(no summary line)';
  const state = r.status === 0 ? 'ok' : r.status === 2 ? 'SKIPPED' : 'FAILED';
  if (state === 'FAILED') failed++;
  console.log(`${state.padEnd(8)} ${name.padEnd(13)} ${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${last}`);
}
process.exitCode = failed ? 1 : 0;
