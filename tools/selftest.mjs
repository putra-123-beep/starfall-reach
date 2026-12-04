// STARFALL REACH — self-test. Runs the game's own logic in plain Node
// (no browser, no canvas): world gen, physics, scanning, docking,
// hazards, the mission clock, and the four staged scenes including a
// full 8/8 survey banked by the autopilot. Usage: node tools/selftest.mjs

import { makeRng, hashSeed } from '../game/src/random.js';
import { WORLD, SHIP, SCAN, HAZARDS, SITES, DISCOVERY_TOTAL, CREDITS_TOTAL } from '../game/src/config.js';
import {
  createWorld, stepWorld, sitesSurveyed, discoveriesFound, clockLeft,
  damageHull, restartWorld,
} from '../game/src/world.js';
import { stepShip, checkRockHits } from '../game/src/ship.js';
import { startScan, stepScan, siteInScanRange } from '../game/src/scan.js';
import { stageScene } from '../game/src/shots.js';

let passed = 0;
let failed = 0;
const failures = [];

function check(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`  PASS ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function playWorld(seed = 7) {
  const state = createWorld(seed);
  state.screen = 'play';
  return state;
}

function parkAt(state, x, y) {
  state.ship.x = x;
  state.ship.y = y;
  state.ship.vx = 0;
  state.ship.vy = 0;
}

function step(state, seconds, controls = {}) {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    stepShip(state, controls, dt);
    stepScan(state, dt);
    stepWorld(state, dt);
  }
}

console.log('STARFALL REACH self-test');

// --- seeded RNG ---
{
  const a = makeRng(42);
  const b = makeRng(42);
  const seqA = [a(), a(), a()];
  const seqB = [b(), b(), b()];
  check('rng deterministic: same seed, same sequence', seqA.every((v, i) => v === seqB[i]));
  const c = makeRng(43);
  check('rng: different seed differs', c() !== seqA[0]);
  check('rng values in [0,1)', seqA.every((v) => v >= 0 && v < 1));
  check('hashSeed stable', hashSeed('kestrel') === hashSeed('kestrel') && hashSeed('kestrel') !== hashSeed('other'));
}

// --- world generation ---
{
  const w1 = createWorld(1);
  const w2 = createWorld(1);
  const w3 = createWorld(2);
  check('world: 8 sites', w1.sites.length === 8);
  check('world: 24 discoveries', DISCOVERY_TOTAL === 24);
  check('world: every site has 3 finds', w1.sites.every((s) => s.finds.length === 3));
  check('world: 44 belt rocks', w1.rocks.length === HAZARDS.rockCount);
  check('world: deterministic sites', JSON.stringify(w1.sites.map((s) => [s.x, s.y])) === JSON.stringify(w2.sites.map((s) => [s.x, s.y])));
  check('world: seed changes layout', JSON.stringify(w1.sites.map((s) => [s.x, s.y])) !== JSON.stringify(w3.sites.map((s) => [s.x, s.y])));
  check('world: sites inside the map', w1.sites.every((s) => s.x > 100 && s.x < WORLD.width - 100 && s.y > 100 && s.y < WORLD.height - 100));
  check('world: manifest totals sane', CREDITS_TOTAL > 900 && CREDITS_TOTAL < 2000, `total ${CREDITS_TOTAL}`);
  check('world: mission clock 720s', WORLD.missionSeconds === 720);
}

// --- ship physics ---
{
  const state = playWorld();
  const startX = state.ship.x;
  const startY = state.ship.y;
  step(state, 1, { thrust: true });
  check('physics: thrust accelerates', state.ship.vx > 50 || state.ship.vy !== 0, `vx=${state.ship.vx.toFixed(1)}`);
  check('physics: thrust moves the ship', Math.hypot(state.ship.x - startX, state.ship.y - startY) > 10);
  const speedAfterThrust = Math.hypot(state.ship.vx, state.ship.vy);
  step(state, 1, { brake: true });
  const speedAfterBrake = Math.hypot(state.ship.vx, state.ship.vy);
  check('physics: brake slows the ship', speedAfterBrake < speedAfterThrust * 0.5, `${speedAfterThrust.toFixed(0)} -> ${speedAfterBrake.toFixed(0)}`);
  step(state, 5, { thrust: true });
  const topSpeed = Math.hypot(state.ship.vx, state.ship.vy);
  check('physics: speed capped', topSpeed <= SHIP.maxSpeed + 1, `top ${topSpeed.toFixed(0)}`);
  const fuelBefore = state.ship.fuel;
  step(state, 2, { thrust: true });
  check('physics: thrust burns fuel', state.ship.fuel < fuelBefore, `${fuelBefore.toFixed(1)} -> ${state.ship.fuel.toFixed(1)}`);
}

// --- fuel reserve ---
{
  const state = playWorld();
  state.ship.fuel = 0.5;
  step(state, 1, { thrust: true });
  check('fuel: reserve tank opens once at zero', state.ship.reserveUsed && state.ship.fuel > 0, `fuel=${state.ship.fuel.toFixed(1)}`);
  const fuelNow = state.ship.fuel;
  state.ship.fuel = 0.5;
  step(state, 1, { thrust: true });
  check('fuel: reserve opens only once', state.ship.fuel <= 0.5 && state.ship.fuel < fuelNow, `fuel=${state.ship.fuel.toFixed(1)}`);
  const dead = playWorld();
  dead.ship.fuel = 0;
  dead.ship.reserveUsed = true;
  const vxBefore = dead.ship.vx;
  step(dead, 0.5, { thrust: true });
  check('fuel: no thrust on empty tanks', dead.ship.vx === vxBefore);
}

// --- scanning ---
{
  const state = playWorld();
  const site = state.sites[0];
  parkAt(state, site.x, site.y);
  check('scan: in range at site centre', siteInScanRange(state, site));
  const fuelBefore = state.ship.fuel;
  const started = startScan(state, site);
  check('scan: starts in range', started);
  check('scan: costs fuel on start', state.ship.fuel === fuelBefore - SHIP.scanCost);
  step(state, SCAN.channelSeconds + 0.2);
  check('scan: reveals one discovery', site.found === 1 && site.finds[0].found, `found=${site.found}`);
  check('scan: credits aboard', state.ship.carried === site.finds[0].credits, `carried=${state.ship.carried}`);
  check('scan: log entry written', state.log.length >= 1);
  // Scan cancelled by leaving range.
  const state2 = playWorld();
  const site2 = state2.sites[1];
  parkAt(state2, site2.x, site2.y);
  startScan(state2, site2);
  stepScan(state2, 0.5);
  parkAt(state2, site2.x + 3000, site2.y);
  stepScan(state2, 0.1);
  check('scan: cancelled when out of range', state2.ship.scanSite === null && site2.found === 0);
  // Full site: three scans, bonus, surveyed flag.
  const state3 = playWorld();
  const site3 = state3.sites[2];
  parkAt(state3, site3.x, site3.y);
  for (let i = 0; i < 3; i++) {
    startScan(state3, site3);
    step(state3, SCAN.channelSeconds + 0.2);
  }
  const expected = site3.finds.reduce((s, f) => s + f.credits, 0) + SCAN.siteBonus;
  check('scan: site completes after 3 scans', site3.surveyed && site3.found === 3);
  check('scan: site bonus paid', state3.ship.carried === expected, `carried=${state3.carried} expected=${expected}`);
  check('scan: surveyed site refuses a new scan', startScan(state3, site3) === false);
}

// --- docking ---
{
  const state = playWorld();
  state.ship.fuel = 40;
  state.ship.carried = 120;
  state.ship.hull = 60;
  parkAt(state, state.harbor.x + 50, state.harbor.y);
  step(state, 0.5);
  check('dock: docks when close and slow', state.ship.docked);
  check('dock: banks carried credits', state.ship.banked === 120 && state.ship.carried === 0);
  const fuelBefore = state.ship.fuel;
  step(state, 2);
  check('dock: refuels while docked', state.ship.fuel > fuelBefore, `${fuelBefore.toFixed(1)} -> ${state.ship.fuel.toFixed(1)}`);
  check('dock: repairs hull while docked', state.ship.hull > 60);
  step(state, 0.5, { thrust: true });
  check('dock: thrust undocks', !state.ship.docked);
  // Too fast to dock.
  const fast = playWorld();
  fast.ship.x = fast.harbor.x + 50;
  fast.ship.y = fast.harbor.y;
  fast.ship.vx = 300;
  fast.ship.vy = 0;
  step(fast, 0.5);
  check('dock: refuses docking at speed', !fast.ship.docked);
}

// --- solar flare ---
{
  const state = playWorld();
  parkAt(state, 2000, 2000); // far from Harbor's shield
  state.time = HAZARDS.firstFlareAt - HAZARDS.flareWarnSeconds - 0.1;
  step(state, 0.2);
  check('flare: warning fires before the flare', state.flare.warned);
  step(state, HAZARDS.flareWarnSeconds + 0.2);
  check('flare: flare goes active on schedule', state.flare.active);
  const hullBefore = state.ship.hull;
  step(state, 2);
  check('flare: damages hull in the open', state.ship.hull < hullBefore, `${hullBefore.toFixed(1)} -> ${state.ship.hull.toFixed(1)}`);
  // Docked during a flare: safe.
  const safe = playWorld();
  safe.time = HAZARDS.firstFlareAt - 0.05;
  parkAt(safe, safe.harbor.x + 40, safe.harbor.y);
  step(safe, 1); // docks, flare starts
  const hullSafe = safe.ship.hull;
  step(safe, 3);
  check('flare: docked ship takes no flare damage', safe.ship.hull >= hullSafe - 0.01);
  step(state, HAZARDS.flareSeconds + 1);
  check('flare: flare ends and reschedules', !state.flare.active && state.flare.nextAt > state.time);
}

// --- star corona heat ---
{
  const state = playWorld();
  parkAt(state, state.star.x + 150, state.star.y); // deep inside the corona
  step(state, 3);
  check('heat: builds inside the corona', state.heat > 40, `heat=${state.heat.toFixed(0)}`);
  const hullBefore = state.ship.hull;
  step(state, 2);
  check('heat: overheating damages the hull', state.ship.hull < hullBefore);
  parkAt(state, 600, 600);
  step(state, 5);
  check('heat: cools outside the corona', state.heat < 10, `heat=${state.heat.toFixed(0)}`);
}

// --- asteroid hit ---
{
  const state = playWorld();
  const rock = state.rocks[0];
  parkAt(state, rock.x, rock.y);
  const hullBefore = state.ship.hull;
  checkRockHits(state);
  check('rock: collision damages hull', state.ship.hull === hullBefore - HAZARDS.rockDamage, `${hullBefore} -> ${state.ship.hull}`);
  check('rock: one-second invulnerability after a hit', state.ship.invulnerableUntil > state.time);
  checkRockHits(state);
  check('rock: invulnerable window blocks a second hit', state.ship.hull === hullBefore - HAZARDS.rockDamage);
}

// --- mission clock and endings ---
{
  const state = playWorld();
  state.time = 719.5;
  stepWorld(state, 1);
  check('clock: timeout ends the run', state.screen === 'over' && state.overReason === 'time');
  check('clock: clockLeft never negative', clockLeft(state) === 0);
  const wreck = playWorld();
  damageHull(wreck, 200, 'rock');
  check('hull: zero hull ends the run', wreck.screen === 'over' && wreck.overReason === 'wrecked');
  const again = playWorld();
  again.time = 300;
  again.ship.fuel = 10;
  restartWorld(again);
  check('restart: fresh state, clock reset', again.screen === 'play' && again.time === 0 && again.ship.fuel === SHIP.fuelMax);
}

// --- staged scenes (autopilot) ---
{
  const started = stageScene('start', 1);
  check('scene start: fresh, beacon on Thalassa', started.state.screen === 'play' && started.state.beacon?.label === 'Thalassa');
  const t0 = Date.now();
  const survey = stageScene('survey', 1);
  check(
    'scene survey: 2 sites, credits banked, en route',
    sitesSurveyed(survey.state) >= 2 && survey.state.ship.banked > 0 && !survey.state.ship.docked,
    `${sitesSurveyed(survey.state)}/8, banked ${survey.state.ship.banked}`,
  );
  check('scene survey: log holds discoveries', survey.state.log.length >= 3, `${survey.state.log.length} entries`);
  const flareScene = stageScene('flare', 1);
  check('scene flare: flare active with a site surveyed', flareScene.state.flare.active && sitesSurveyed(flareScene.state) >= 1);
  const done = stageScene('complete', 1);
  check('scene complete: 8/8 surveyed and docked home', done.state.screen === 'complete' && sitesSurveyed(done.state) === 8);
  check('scene complete: credits banked', done.state.ship.banked > 0, `${done.state.ship.banked} cr`);
  check('scene complete: all 24 discoveries found', discoveriesFound(done.state) === 24, `${discoveriesFound(done.state)}/24`);
  check('scene complete: finished inside the clock', done.state.time < WORLD.missionSeconds, `${done.state.time.toFixed(0)}s used`);
  console.log(`  (staging took ${((Date.now() - t0) / 1000).toFixed(1)}s wall for survey+flare+complete)`);
}

console.log(`\nself-test: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log(`failed: ${failures.join(', ')}`);
  process.exit(1);
}
