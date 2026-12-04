// STARFALL REACH — autopilot and staged scenes.
// One job: fly the ship by itself, so screenshots are real gameplay
// and the self-test can prove a full expedition is winnable. Pure
// logic — no DOM, no canvas — so Node can run it headlessly.
//
// The autopilot steers toward a goal with a proportional controller:
// desired speed grows with distance, thrust fires only while the nose
// points at the acceleration the ship needs, and the brake catches it
// near the target. It refuels at Harbor before running dry, scans
// every site it reaches, and steers around the star's corona.

import { SHIP, HAZARDS } from './config.js';
import { createWorld, stepWorld, sitesSurveyed, nearestUnsurveyedSite, distanceToHarbor } from './world.js';
import { stepShip } from './ship.js';
import { startScan, stepScan, nearestScannableSite } from './scan.js';

const SIM_DT = 1 / 30;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// If the straight line from the ship to the goal passes too close to
// the star, route around it: a waypoint on a wide circle around the
// star, stepping from the ship's bearing toward the goal's bearing.
function avoidStar(state, goal) {
  const ship = state.ship;
  const star = state.star;
  const gx = goal.x - ship.x;
  const gy = goal.y - ship.y;
  const len2 = gx * gx + gy * gy;
  if (len2 < 1) return goal;
  let t = ((star.x - ship.x) * gx + (star.y - ship.y) * gy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ship.x + gx * t;
  const cy = ship.y + gy * t;
  const clearance = Math.hypot(star.x - cx, star.y - cy);
  if (clearance > HAZARDS.coronaRadius + 130) return goal;
  const shipAngle = Math.atan2(ship.y - star.y, ship.x - star.x);
  const goalAngle = Math.atan2(goal.y - star.y, goal.x - star.x);
  let side = angleDiff(goalAngle, shipAngle);
  side = side === 0 ? 1 : Math.sign(side);
  const wayAngle = shipAngle + side * 1.5;
  return {
    x: star.x + Math.cos(wayAngle) * (HAZARDS.coronaRadius + 210),
    y: star.y + Math.sin(wayAngle) * (HAZARDS.coronaRadius + 210),
    label: 'Waypoint',
  };
}

export function createAutopilot(state) {
  return {
    state,
    targetSite: null,
    headingToHarbor: false,
    waypoint: null,
  };
}

function pickGoal(ap) {
  const state = ap.state;
  const ship = state.ship;
  const site = ap.targetSite && !ap.targetSite.surveyed ? ap.targetSite : nearestUnsurveyedSite(state);
  ap.targetSite = site;
  const distToSite = site ? Math.hypot(site.x - ship.x, site.y - ship.y) : Infinity;
  // Refuel early: a long leg costs ~50 fuel, and an empty tank strands
  // the ship mid-Reach. A flare warning is a shelter order too.
  const thirsty = ship.fuel < 55 || (ship.fuel < 80 && distToSite > 1800);
  const sheltering = state.flare.active || state.flare.warned;
  if (ship.docked) {
    // Leave only on a full tank; the bank already happened on docking.
    if (ship.fuel >= SHIP.fuelMax - 1) {
      ap.headingToHarbor = false;
      return site ? { x: site.x, y: site.y, label: site.name } : null;
    }
    return null; // stay docked, keep refuelling
  }
  if (thirsty || sheltering || ap.headingToHarbor) {
    ap.headingToHarbor = true;
    return { x: state.harbor.x, y: state.harbor.y, label: 'Harbor Station' };
  }
  if (!site) {
    // Every site surveyed: go home and dock to finish.
    ap.headingToHarbor = true;
    return { x: state.harbor.x, y: state.harbor.y, label: 'Harbor Station' };
  }
  return { x: site.x, y: site.y, label: site.name };
}

export function autopilotControls(ap) {
  const state = ap.state;
  const ship = state.ship;
  const idle = { thrust: false, left: false, right: false, brake: false };
  if (state.screen !== 'play') return idle;

  // While a scan channel runs, hold still so the channel is not broken.
  if (ship.scanSite) return { thrust: false, left: false, right: false, brake: true };

  // Scan when a site is in range and a discovery is still waiting.
  const scannable = nearestScannableSite(state);
  if (scannable && ship.fuel >= SHIP.scanCost) {
    startScan(state, scannable);
    return { thrust: false, left: false, right: false, brake: true };
  }

  const goal = pickGoal(ap);
  if (!goal) return idle; // docked and refuelling
  if (ship.docked) return { thrust: true, left: false, right: false, brake: false };

  // Too close to the star: back out radially first. A detour waypoint
  // on the far side of the star is useless if the path to it crosses
  // the corona — radial flight out never does.
  const starDist = Math.hypot(ship.x - state.star.x, ship.y - state.star.y);
  if (starDist < 700) {
    const away = Math.atan2(ship.y - state.star.y, ship.x - state.star.x);
    const ox = state.star.x + Math.cos(away) * 780;
    const oy = state.star.y + Math.sin(away) * 780;
    state.beacon = { x: ox, y: oy, label: 'Clear of the star' };
    ap.waypoint = null;
    return steerToward(state, ox, oy);
  }

  // Overheating near the star: drop everything and fly straight out.
  if (state.heat > 55) {
    const away = Math.atan2(ship.y - state.star.y, ship.x - state.star.x);
    state.beacon = { x: ship.x + Math.cos(away) * 600, y: ship.y + Math.sin(away) * 600, label: 'Clear of the star' };
    return steerToward(state, state.beacon.x, state.beacon.y);
  }

  state.beacon = { x: goal.x, y: goal.y, label: goal.label };
  // A waypoint, once chosen, is kept until the ship reaches it — a
  // fresh detour every frame would drag the ship across the star.
  if (ap.waypoint) {
    if (Math.hypot(ap.waypoint.x - ship.x, ap.waypoint.y - ship.y) < 150) ap.waypoint = null;
    else return steerToward(state, ap.waypoint.x, ap.waypoint.y);
  }
  const routed = avoidStar(state, goal);
  if (routed !== goal) {
    ap.waypoint = routed;
    return steerToward(state, routed.x, routed.y);
  }
  return steerToward(state, goal.x, goal.y);
}

// Proportional steering toward a point: desired speed grows with
// distance, thrust fires only while the nose points at the
// acceleration the ship needs, brake catches it near the target.
function steerToward(state, tx, ty) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 30) return { thrust: false, left: false, right: false, brake: true };

  const desiredSpeed = Math.max(30, Math.min(360, dist * 0.45));
  const wantVx = (dx / dist) * desiredSpeed;
  const wantVy = (dy / dist) * desiredSpeed;
  const ax = wantVx - ship.vx;
  const ay = wantVy - ship.vy;
  const accelNeeded = Math.hypot(ax, ay);
  if (accelNeeded < 10) {
    const speed = Math.hypot(ship.vx, ship.vy);
    return { thrust: false, left: false, right: false, brake: speed > desiredSpeed * 1.05 };
  }
  const wantAngle = Math.atan2(ay, ax);
  const diff = angleDiff(wantAngle, ship.angle);
  const controls = { thrust: false, left: false, right: false, brake: false };
  if (diff > 0.08) controls.right = true;
  else if (diff < -0.08) controls.left = true;
  if (Math.abs(diff) < 0.7) controls.thrust = true;
  return controls;
}

// One simulation step under autopilot control.
export function autopilotStep(ap, dt = SIM_DT) {
  const state = ap.state;
  if (state.screen !== 'play') return;
  const controls = autopilotControls(ap);
  stepShip(state, controls, dt);
  stepScan(state, dt);
  stepWorld(state, dt);
}

// Run the autopilot until `done(state)` is true, or the sim budget
// runs out (then throw, with the state attached for diagnosis).
function runUntil(state, done, maxSeconds, label) {
  const ap = createAutopilot(state);
  let steps = 0;
  const maxSteps = Math.floor(maxSeconds / SIM_DT);
  while (!done(state) && steps < maxSteps && state.screen === 'play') {
    autopilotStep(ap, SIM_DT);
    steps += 1;
  }
  const simSeconds = steps * SIM_DT;
  if (state.screen === 'over') {
    throw new Error(`scene ${label}: run ended (${state.overReason}) after ${simSeconds.toFixed(1)}s`);
  }
  if (!done(state)) {
    throw new Error(
      `scene ${label}: not reached in ${maxSeconds}s ` +
      `(surveyed ${sitesSurveyed(state)}/8, fuel ${state.ship.fuel.toFixed(0)}, ` +
      `clock ${Math.max(0, 720 - state.time).toFixed(0)}s left)`,
    );
  }
  return { simSeconds, steps };
}

// Stage one named scene from a fresh world. Returns the staged state
// plus a short report of what the autopilot did to get there.
export function stageScene(name, seed = 1) {
  const state = createWorld(seed);
  state.screen = 'play';
  if (name === 'start') {
    state.beacon = { x: 1450, y: 880, label: 'Thalassa' };
    return { state, simSeconds: 0, note: 'fresh expedition, beacon set on Thalassa' };
  }
  if (name === 'survey') {
    // Capture mid-scan: the ship holds station at a planet with the
    // scan ring up, so the cover shows a site, the ship, and the HUD.
    const run = runUntil(
      state,
      (s) => sitesSurveyed(s) >= 2 && s.ship.banked > 0 && s.ship.scanSite !== null,
      600,
      'survey',
    );
    return { state, ...run, note: `${sitesSurveyed(state)}/8 sites, ${state.ship.banked} cr banked, scanning ${state.ship.scanSite}` };
  }
  if (name === 'flare') {
    const run = runUntil(
      state,
      (s) => s.flare.active && sitesSurveyed(s) >= 1,
      600,
      'flare',
    );
    return { state, ...run, note: `solar flare burning, ${sitesSurveyed(state)}/8 sites surveyed` };
  }
  if (name === 'complete') {
    const run = runUntil(state, (s) => s.screen === 'complete', 700, 'complete');
    return { state, ...run, note: `8/8 surveyed, ${state.ship.banked} cr banked, docked home` };
  }
  throw new Error(`unknown scene: ${name}`);
}

export const SCENES = ['start', 'survey', 'flare', 'complete'];
