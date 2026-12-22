// Manual helper: open a game URL in headless Chrome, advance time, save a JPEG. Usage: node tests/peek.mjs <url> <ms> <out.jpg>
import { writeFileSync } from 'node:fs';
import { launch } from './cdp.mjs';

const [url, ms, out] = process.argv.slice(2);
const c = await launch(9334);
try {
  await c.goto(url);
  if (Number(ms) > 0) await c.eval(`window.advanceTime(${Number(ms)})`);
  await new Promise((r) => setTimeout(r, 250));
  writeFileSync(out, await c.jpeg(88));
  console.log('errors', JSON.stringify(c.consoleErrors().map((e) => e.params).slice(0, 3)).slice(0, 600));
  console.log(await c.eval('window.render_game_to_text()'));
} finally {
  await c.close();
}
