// STARFALL REACH — the loop: boot, screens, and the frame.
// One job: glue input, physics, scanning, world and rendering together,
// and nothing else. The game runs at a fixed logical size of 1280x720.

import { createWorld, stepWorld, restartWorld, nearestUnsurveyedSite, logEntry } from './world.js';
import { stepShip } from './ship.js';
import { startScan, stepScan, nearestScannableSite } from './scan.js';
import { createInput } from './input.js';
import { SoundBank } from './audio.js';
import { draw } from './render.js';
import { stageScene } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = 1280;
canvas.height = 720;

const params = new URLSearchParams(window.location.search);
const seedText = params.get('seed') || 'kestrel-1';
let seed = 1;
for (let i = 0; i < seedText.length; i++) seed = (Math.imul(seed, 31) + seedText.charCodeAt(i)) >>> 0;

const sounds = new SoundBank();
let state;
let frozen = false; // staged screenshots: keep rendering, stop simulating
let shotName = params.get('shot');
let shotReport = null;

if (shotName) {
  const staged = stageScene(shotName, seed);
  state = staged.state;
  shotReport = { scene: shotName, simSeconds: staged.simSeconds, note: staged.note };
  frozen = true;
} else {
  state = createWorld(seed);
  state.screen = 'title';
}

const input = createInput(canvas, {
  onKey: () => sounds.resume(),
});
canvas.addEventListener('mousedown', () => sounds.resume());

// Test and tooling hook: the play-test and the screenshot tool read the
// live state through this and nothing else.
window.__starfall = {
  get state() { return state; },
  get shot() { return shotReport; },
  get frozen() { return frozen; },
  restart() { restartWorld(state); },
};

let lastScanCount = 0;
let lastSurveyedCount = 0;
let lastDocked = false;
let lastFlare = false;
let lastTime = performance.now();

function worldFromClick(click) {
  // Convert a canvas click into world coordinates through the camera.
  const ship = state.ship;
  const camX = Math.max(0, Math.min(5200 - 1280, ship.x - 640));
  const camY = Math.max(0, Math.min(3600 - 720, ship.y - 360));
  return { x: click.x + camX, y: click.y + camY };
}

function handleClick(click) {
  if (state.screen === 'title') {
    state.screen = 'play';
    sounds.click();
    logEntry(state, 'Expedition launched. Survey the Reach — and come home.');
    return;
  }
  if (state.screen !== 'play') return;
  const world = worldFromClick(click);
  // A click on a site scans it; anywhere else sets the nav beacon.
  const site = state.sites.find(
    (s) => !s.surveyed && Math.hypot(s.x - world.x, s.y - world.y) < s.radius + 40,
  );
  if (site) {
    if (startScan(state, site)) sounds.scanStart();
    return;
  }
  state.beacon = { x: world.x, y: world.y, label: 'Beacon' };
  sounds.click();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const actions = input.actions;
  if (actions.restart) {
    actions.restart = false;
    restartWorld(state);
    frozen = false;
    sounds.click();
  }
  if (actions.launch && state.screen === 'title') {
    actions.launch = false;
    state.screen = 'play';
    sounds.resume();
    logEntry(state, 'Expedition launched. Survey the Reach — and come home.');
  }
  if (actions.pause) {
    actions.pause = false;
    if (state.screen === 'play') state.screen = 'paused';
    else if (state.screen === 'paused') state.screen = 'play';
    sounds.click();
  }
  if (actions.beaconSite && state.screen === 'play') {
    actions.beaconSite = false;
    const site = nearestUnsurveyedSite(state);
    if (site) {
      state.beacon = { x: site.x, y: site.y, label: site.name };
      sounds.click();
    }
  }
  const click = input.consumeClick();
  if (click) handleClick(click);

  if (state.screen === 'play' && !frozen) {
    if (actions.scan) {
      const site = nearestScannableSite(state);
      if (site && startScan(state, site)) sounds.scanStart();
    }
    stepShip(state, input.held, dt);
    stepScan(state, dt);
    stepWorld(state, dt);
    sounds.setThrust(state.ship.thrusting && !state.ship.docked);
  }
  actions.scan = false;

  // Sound cues on state changes the loop can hear.
  if (state.stats.scans !== lastScanCount) {
    lastScanCount = state.stats.scans;
    sounds.discovery();
  }
  const surveyedNow = state.sites.filter((s) => s.surveyed).length;
  if (surveyedNow !== lastSurveyedCount) {
    lastSurveyedCount = surveyedNow;
    sounds.siteComplete();
  }
  if (state.ship.docked && !lastDocked) sounds.dock();
  lastDocked = state.ship.docked;
  if (state.flare.active && !lastFlare) sounds.alarm();
  lastFlare = state.flare.active;

  draw(state, ctx);
}

requestAnimationFrame(frame);
