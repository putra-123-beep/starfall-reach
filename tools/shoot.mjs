// STARFALL REACH — screenshot tool: opens each scene from shots.json
// in real headless Chrome and saves a 1280x720 JPEG per scene into
// screenshots/. Usage: node tools/shoot.mjs

import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, statSync } from 'node:fs';
import { startServer, startChrome, connectPage, waitForHttp } from './cdp.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const shots = JSON.parse(readFileSync(join(repoRoot, 'shots.json'), 'utf8'));

async function main() {
  const server = startServer(repoRoot);
  const chrome = startChrome();
  try {
    await waitForHttp('http://127.0.0.1:8080/');
    const page = await connectPage();
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    for (const shot of shots) {
      await page.navigate(`http://127.0.0.1:8080/${shot.query}`);
      await sleep(1200); // let a few frames render so twinkle/shake settle
      const report = await page.evaluate(`window.__starfall.shot`);
      const outPath = join(repoRoot, 'screenshots', shot.name);
      await page.screenshot(outPath);
      const bytes = statSync(outPath).size;
      const state = await page.evaluate(`(() => { const st = window.__starfall.state; return { screen: st.screen, surveyed: st.sites.filter(s => s.surveyed).length, found: st.sites.reduce((n, s) => n + s.found, 0), banked: st.ship.banked, fuel: Math.round(st.ship.fuel) }; })()`);
      console.log(`${shot.name}: ${bytes} bytes (${(bytes / 1024).toFixed(0)} KB), ${shot.note}`);
      console.log(`  staged: ${report?.note ?? '?'} — screen=${state.screen}, surveyed=${state.surveyed}/8, found=${state.found}/24, banked=${state.banked} cr, fuel=${state.fuel}%`);
      if (bytes > 262144) throw new Error(`${shot.name} is over the 256 KB cap`);
    }
    page.close();
  } finally {
    chrome.kill();
    server.kill();
  }
  console.log('shoot: done');
}

main().catch((err) => {
  console.error('shoot crashed:', err);
  process.exit(1);
});
