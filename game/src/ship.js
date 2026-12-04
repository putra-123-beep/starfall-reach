// STARFALL REACH — the ship: thrust, turn, brake, drift, and the
// asteroid belt. One job: how the SS Kestrel moves and what hurts it.

import { WORLD, SHIP, HAZARDS } from './config.js';
import { damageHull } from './world.js';

// `controls` is a plain object: { thrust, left, right, brake } booleans.
// Kept plain so the autopilot and the self-test can drive the same code
// the keyboard does.
export function stepShip(state, controls, dt) {
  const ship = state.ship;
  if (state.screen !== 'play') return;
  if (ship.docked) {
    // A touch of thrust undocks; the station lets go and you drift clear.
    if (controls.thrust) {
      ship.docked = false;
      ship.dockCooldownUntil = state.time + 2;
      ship.vx = Math.cos(ship.angle) * 40;
      ship.vy = Math.sin(ship.angle) * 40;
    }
    return;
  }

  ship.thrusting = false;
  if (controls.left) ship.angle -= SHIP.turnRate * dt;
  if (controls.right) ship.angle += SHIP.turnRate * dt;

  if (controls.thrust && ship.fuel > 0) {
    ship.vx += Math.cos(ship.angle) * SHIP.thrustAccel * dt;
    ship.vy += Math.sin(ship.angle) * SHIP.thrustAccel * dt;
    ship.fuel = Math.max(0, ship.fuel - SHIP.thrustBurn * dt);
    ship.thrusting = true;
    if (ship.fuel <= 0 && !ship.reserveUsed) {
      ship.reserveUsed = true;
      ship.fuel = SHIP.reserveFuel;
      state.log.push({ t: state.time, text: 'Emergency reserve tank opened (+20 fuel).' });
    }
  }

  if (controls.brake) {
    const damp = Math.exp(-SHIP.brakeDamp * dt);
    ship.vx *= damp;
    ship.vy *= damp;
  }

  // Gentle drag, then a hard speed cap so the ship stays steerable.
  const drag = Math.exp(-SHIP.driftDamp * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }

  const prevX = ship.x;
  const prevY = ship.y;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  state.stats.distance += Math.hypot(ship.x - prevX, ship.y - prevY);

  // The Reach has edges: bounce softly off them, never leave the map.
  const margin = 30;
  if (ship.x < margin) { ship.x = margin; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > WORLD.width - margin) { ship.x = WORLD.width - margin; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < margin) { ship.y = margin; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > WORLD.height - margin) { ship.y = WORLD.height - margin; ship.vy = -Math.abs(ship.vy) * 0.5; }

  stepRocks(state, dt);
  checkRockHits(state);
}

export function stepRocks(state, dt) {
  for (const rock of state.rocks) {
    rock.angle += (rock.speed / rock.orbit) * dt;
    rock.x = state.star.x + Math.cos(rock.angle) * rock.orbit;
    rock.y = state.star.y + Math.sin(rock.angle) * rock.orbit;
  }
}

export function checkRockHits(state) {
  const ship = state.ship;
  if (ship.docked || state.time < ship.invulnerableUntil) return;
  for (const rock of state.rocks) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const hitDist = rock.radius + SHIP.radius;
    if (dx * dx + dy * dy < hitDist * hitDist) {
      // Shove the ship away from the rock and sting the hull. Damage
      // first: damageHull itself honours the invulnerability window,
      // so the window must be set only after the damage lands.
      const d = Math.max(1, Math.hypot(dx, dy));
      const push = 190;
      ship.vx += (dx / d) * push;
      ship.vy += (dy / d) * push;
      damageHull(state, HAZARDS.rockDamage, 'rock');
      ship.invulnerableUntil = state.time + 1.0;
      state.stats.hits += 1;
      state.shake = 1;
      state.log.push({ t: state.time, text: 'Asteroid strike! Hull −8.' });
      return;
    }
  }
}
