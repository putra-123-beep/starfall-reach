// STARFALL REACH — world state: build it, tick the clock, run the
// hazards that are not the ship (flares, star heat, docking).
// One job: the shape of a run. No drawing, no input, no sound here.

import { WORLD, SHIP, HAZARDS, STAR, HARBOR, SITES } from './config.js';
import { makeRng, range, jitter } from './random.js';

export function createWorld(seed) {
  const rng = makeRng(seed);
  const sites = SITES.map((def) => ({
    id: def.id,
    name: def.name,
    kind: def.kind,
    x: def.at[0] + jitter(rng, 55),
    y: def.at[1] + jitter(rng, 55),
    radius: def.radius,
    color: def.color,
    blurb: def.blurb,
    finds: def.finds.map((f) => ({ ...f, found: false })),
    found: 0,
    surveyed: false,
  }));

  // Asteroid belt: a ring around the star, rocks drifting on slow orbits.
  const rocks = [];
  for (let i = 0; i < HAZARDS.rockCount; i++) {
    const angle = rng() * Math.PI * 2;
    const orbit = range(rng, HAZARDS.beltInner, HAZARDS.beltOuter);
    const speed = range(rng, 6, 16) * (rng() < 0.5 ? -1 : 1);
    rocks.push({
      x: STAR.x + Math.cos(angle) * orbit,
      y: STAR.y + Math.sin(angle) * orbit,
      radius: range(rng, 10, 26),
      angle,
      orbit,
      speed,
      spin: range(rng, -0.4, 0.4),
      verts: Array.from({ length: 8 }, () => range(rng, 0.72, 1.15)),
    });
  }

  // Background starfield, three depth layers, fixed in world space.
  const stars = [];
  for (let i = 0; i < 420; i++) {
    stars.push({
      x: rng() * WORLD.width,
      y: rng() * WORLD.height,
      size: range(rng, 0.6, 2.2),
      layer: i % 3,
      twinkle: range(rng, 0, Math.PI * 2),
    });
  }

  return {
    seed,
    time: 0, // mission seconds elapsed
    screen: 'title', // title | play | paused | complete | over
    overReason: '',
    ship: {
      x: HARBOR.x + 150,
      y: HARBOR.y + 40,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      fuel: SHIP.fuelMax,
      hull: SHIP.hullMax,
      carried: 0, // credits on board, unbanked
      banked: 0, // credits safely stored at Harbor
      reserveUsed: false,
      docked: false,
      dockCooldownUntil: 0, // brief no-dock window after undocking
      thrusting: false,
      invulnerableUntil: 0,
      scanSite: null, // site id being scanned, or null
      scanProgress: 0, // 0..1 channel progress
    },
    harbor: { ...HARBOR },
    star: { ...STAR, radius: HAZARDS.starRadius, corona: HAZARDS.coronaRadius },
    sites,
    rocks,
    stars,
    flare: {
      nextAt: HAZARDS.firstFlareAt,
      active: false,
      activeUntil: 0,
      warned: false,
    },
    heat: 0,
    shake: 0,
    log: [], // { t, text } newest last
    beacon: null, // { x, y, label } or null
    stats: { scans: 0, distance: 0, docks: 0, hits: 0 },
    message: '', // one-line banner under the clock
    messageUntil: 0,
  };
}

export function sitesSurveyed(state) {
  return state.sites.filter((s) => s.surveyed).length;
}

export function discoveriesFound(state) {
  return state.sites.reduce((sum, s) => sum + s.found, 0);
}

export function clockLeft(state) {
  return Math.max(0, WORLD.missionSeconds - state.time);
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function logEntry(state, text) {
  state.log.push({ t: state.time, text });
  if (state.log.length > 40) state.log.shift();
}

export function flashMessage(state, text, seconds = 4) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

export function distanceToHarbor(state) {
  const dx = state.ship.x - state.harbor.x;
  const dy = state.ship.y - state.harbor.y;
  return Math.hypot(dx, dy);
}

export function nearestUnsurveyedSite(state) {
  let best = null;
  let bestDist = Infinity;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    const d = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    if (d < bestDist) {
      bestDist = d;
      best = site;
    }
  }
  return best;
}

// Tick everything that is not the ship's own controls: the clock, the
// flare schedule, star heat, docking effects, and the end conditions.
export function stepWorld(state, dt) {
  if (state.screen !== 'play') return;
  state.time += dt;

  // --- mission clock ---
  if (clockLeft(state) <= 0) {
    endRun(state, 'time');
    return;
  }

  // --- solar flare schedule ---
  const flare = state.flare;
  if (!flare.active && state.time >= flare.nextAt - HAZARDS.flareWarnSeconds && !flare.warned) {
    flare.warned = true;
    flashMessage(state, '⚠ SOLAR FLARE INBOUND — shelter at Harbor!', 6);
  }
  if (!flare.active && state.time >= flare.nextAt) {
    flare.active = true;
    flare.activeUntil = state.time + HAZARDS.flareSeconds;
    logEntry(state, 'Solar flare erupts from the star.');
  }
  if (flare.active && state.time >= flare.activeUntil) {
    flare.active = false;
    flare.nextAt = state.time + HAZARDS.flarePeriod;
    flare.warned = false;
    logEntry(state, 'The flare fades. The Reach is quiet again.');
  }
  if (flare.active && distanceToHarbor(state) > HAZARDS.harborShield && !state.ship.docked) {
    damageHull(state, HAZARDS.flareDamage * dt, 'flare');
  }

  // --- star corona heat ---
  const ship = state.ship;
  const starDist = Math.hypot(ship.x - state.star.x, ship.y - state.star.y);
  if (starDist < state.star.corona) {
    const closeness = 1 - starDist / state.star.corona;
    state.heat = Math.min(100, state.heat + HAZARDS.heatRate * closeness * dt);
  } else {
    state.heat = Math.max(0, state.heat - HAZARDS.heatCool * dt);
  }
  if (state.heat > HAZARDS.heatDamageAt) {
    damageHull(state, HAZARDS.heatDamage * dt, 'heat');
  }

  // --- docking: close to Harbor and slow ---
  const speed = Math.hypot(ship.vx, ship.vy);
  const nearHarbor = distanceToHarbor(state) < state.harbor.radius + SHIP.dockRange;
  if (!ship.docked && nearHarbor && speed < SHIP.dockSpeed && state.time > ship.dockCooldownUntil) {
    ship.docked = true;
    ship.scanSite = null;
    ship.scanProgress = 0;
    state.stats.docks += 1;
    if (ship.carried > 0) {
      ship.banked += ship.carried;
      logEntry(state, `Banked ${ship.carried} credits at Harbor Station.`);
      ship.carried = 0;
    } else {
      logEntry(state, 'Docked at Harbor Station.');
    }
    flashMessage(state, 'DOCKED — refuelling, banking credits, repairs underway', 3);
  }
  if (ship.docked) {
    ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + 30 * dt);
    ship.hull = Math.min(SHIP.hullMax, ship.hull + 4 * dt);
    ship.vx = 0;
    ship.vy = 0;
  }

  // --- survey complete: every site surveyed, then dock home ---
  if (sitesSurveyed(state) === state.sites.length && ship.docked && state.screen === 'play') {
    const bonus = Math.floor(clockLeft(state));
    ship.banked += bonus;
    state.screen = 'complete';
    logEntry(state, `SURVEY COMPLETE — time bonus +${bonus} credits.`);
  }

  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
}

export function damageHull(state, amount, cause) {
  const ship = state.ship;
  if (state.screen !== 'play' || ship.docked) return;
  if (cause === 'rock' && state.time < ship.invulnerableUntil) return;
  ship.hull -= amount;
  if (ship.hull <= 0) {
    ship.hull = 0;
    endRun(state, cause === 'rock' ? 'wrecked' : cause);
  }
}

export function endRun(state, reason) {
  if (state.screen !== 'play') return;
  state.screen = 'over';
  state.overReason = reason;
  state.ship.scanSite = null;
  state.ship.scanProgress = 0;
}

export function restartWorld(state) {
  const fresh = createWorld(state.seed);
  // Keep the seed and the screen flow: a restart drops straight into play.
  Object.keys(state).forEach((key) => delete state[key]);
  Object.assign(state, fresh);
  state.screen = 'play';
}
