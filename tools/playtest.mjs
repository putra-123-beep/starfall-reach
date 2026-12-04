// STARFALL REACH — play-test in real headless Chrome: fly the ship
// with real keyboard events, survey a site, pause, resume, restart,
// and confirm zero console errors. Usage: node tools/playtest.mjs

import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startServer, startChrome, connectPage, waitForHttp } from './cdp.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const GAME_URL = 'http://127.0.0.1:8080/?seed=7';

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`  PASS ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const KEYMAP = {
  KeyW: ['w', 87], KeyA: ['a', 65], KeyS: ['s', 83], KeyD: ['d', 68],
  KeyE: ['e', 69], KeyP: ['p', 80], KeyR: ['r', 82], Enter: ['Enter', 13],
};

async function main() {
  const server = startServer(repoRoot);
  const chrome = startChrome();
  const consoleErrors = [];
  try {
    await waitForHttp('http://127.0.0.1:8080/');
    const page = await connectPage();
    page.onEvent((method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        consoleErrors.push(params.exceptionDetails?.text ?? 'exception');
      }
      if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        consoleErrors.push(params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    await page.navigate(GAME_URL);
    await sleep(800);

    check('boots to the title screen', (await page.evaluate(`window.__starfall.state.screen`)) === 'title');
    await page.tap('Enter', 'Enter', 13);
    await sleep(400);
    check('Enter launches the expedition', (await page.evaluate(`window.__starfall.state.screen`)) === 'play');

    // --- fly to Thalassa with real keys, steering by live state ---
    const held = new Set();
    async function setKey(code, down) {
      if (down && !held.has(code)) {
        held.add(code);
        const [key, vk] = KEYMAP[code];
        await page.key(code, key, vk, 'keyDown');
      } else if (!down && held.has(code)) {
        held.delete(code);
        const [key, vk] = KEYMAP[code];
        await page.key(code, key, vk, 'keyUp');
      }
    }
    const target = await page.evaluate(`(() => { const s = window.__starfall.state.sites.find(s => s.id === 'thalassa'); return { x: s.x, y: s.y, r: s.radius }; })()`);
    let maxSpeed = 0;
    let surveyed = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      const snap = await page.evaluate(`(() => { const st = window.__starfall.state; return { x: st.ship.x, y: st.ship.y, vx: st.ship.vx, vy: st.ship.vy, angle: st.ship.angle, found: st.sites.find(s => s.id === 'thalassa').found, fuel: st.ship.fuel }; })()`);
      maxSpeed = Math.max(maxSpeed, Math.hypot(snap.vx, snap.vy));
      if (snap.found >= 1) { surveyed = true; break; }
      const dx = target.x - snap.x;
      const dy = target.y - snap.y;
      const dist = Math.hypot(dx, dy);
      const speed = Math.hypot(snap.vx, snap.vy);
      if (dist < target.r + 110) {
        // In scan range: brake to a hover so the 1.5 s channel is not
        // broken by drifting out of range, then scan.
        await setKey('KeyW', false);
        await setKey('KeyA', false);
        await setKey('KeyD', false);
        await setKey('KeyS', true);
        await sleep(900);
        await setKey('KeyS', false);
        await page.tap('KeyE', 'e', 69);
        await sleep(2200);
        continue;
      }
      const want = Math.atan2(dy, dx);
      let diff = want - snap.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      await setKey('KeyA', diff < -0.12);
      await setKey('KeyD', diff > 0.12);
      // Ease off near the target so we arrive slow enough to scan.
      const closingFast = dist < 500 && speed > 140;
      await setKey('KeyW', Math.abs(diff) < 0.9 && !closingFast);
      await setKey('KeyS', closingFast);
      await sleep(120);
    }
    await setKey('KeyW', false);
    await setKey('KeyA', false);
    await setKey('KeyD', false);
    await setKey('KeyS', false);
    check('keyboard flight surveys Thalassa', surveyed, `max speed ${maxSpeed.toFixed(0)} px/s`);
    check('ship actually moved fast', maxSpeed > 200, `max ${maxSpeed.toFixed(0)} px/s`);

    // --- pause freezes the mission clock ---
    const t1 = await page.evaluate(`window.__starfall.state.time`);
    await page.tap('KeyP', 'p', 80);
    await sleep(300);
    check('P pauses', (await page.evaluate(`window.__starfall.state.screen`)) === 'paused');
    const frozen1 = await page.evaluate(`window.__starfall.state.time`);
    await sleep(700);
    const frozen2 = await page.evaluate(`window.__starfall.state.time`);
    check('clock frozen while paused', frozen1 === frozen2, `${frozen1} vs ${frozen2}`);
    await page.tap('KeyP', 'p', 80);
    await sleep(300);
    check('P resumes', (await page.evaluate(`window.__starfall.state.screen`)) === 'play');
    await sleep(500);
    const t2 = await page.evaluate(`window.__starfall.state.time`);
    check('clock runs again after resume', t2 > frozen2, `${frozen2} -> ${t2}`);
    void t1;

    // --- restart resets the expedition ---
    await page.tap('KeyR', 'r', 82);
    await sleep(400);
    const afterRestart = await page.evaluate(`(() => { const st = window.__starfall.state; return { time: st.time, screen: st.screen, fuel: st.ship.fuel }; })()`);
    check('R restarts the expedition', afterRestart.screen === 'play' && afterRestart.time < 1 && afterRestart.fuel === 100, JSON.stringify(afterRestart));

    check('zero console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
    page.close();
  } finally {
    chrome.kill();
    server.kill();
  }
  console.log(`\nplay-test: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('play-test crashed:', err);
  process.exit(1);
});
