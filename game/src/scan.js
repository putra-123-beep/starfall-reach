// STARFALL REACH — scanning and discoveries.
// One job: turn a survey site into credits and log entries. A scan is a
// channel: hold position in range for 1.5 seconds and one discovery
// surfaces. Three discoveries complete a site, with a bonus.

import { SHIP, SCAN } from './config.js';
import { logEntry, flashMessage } from './world.js';

export function siteInScanRange(state, site) {
  const dx = state.ship.x - site.x;
  const dy = state.ship.y - site.y;
  return Math.hypot(dx, dy) < site.radius + SCAN.rangePad;
}

export function nearestScannableSite(state) {
  let best = null;
  let bestDist = Infinity;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    const d = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    if (d < site.radius + SCAN.rangePad && d < bestDist) {
      bestDist = d;
      best = site;
    }
  }
  return best;
}

// Begin a scan. Returns true when a scan actually starts.
export function startScan(state, site) {
  const ship = state.ship;
  if (state.screen !== 'play' || ship.docked || ship.scanSite) return false;
  if (!site || site.surveyed) return false;
  if (!siteInScanRange(state, site)) return false;
  if (ship.fuel < SHIP.scanCost) {
    flashMessage(state, 'Not enough fuel to run the scanner.', 3);
    return false;
  }
  ship.fuel -= SHIP.scanCost;
  ship.scanSite = site.id;
  ship.scanProgress = 0;
  return true;
}

// Advance an in-progress scan. Call every frame while playing.
export function stepScan(state, dt) {
  const ship = state.ship;
  if (!ship.scanSite || state.screen !== 'play') return;
  const site = state.sites.find((s) => s.id === ship.scanSite);
  if (!site || site.surveyed || !siteInScanRange(state, site)) {
    // Drifted out of range or the site finished elsewhere: drop the scan.
    ship.scanSite = null;
    ship.scanProgress = 0;
    return;
  }
  ship.scanProgress += dt / SCAN.channelSeconds;
  if (ship.scanProgress >= 1) {
    completeScan(state, site);
  }
}

function completeScan(state, site) {
  const ship = state.ship;
  ship.scanSite = null;
  ship.scanProgress = 0;
  const find = site.finds.find((f) => !f.found);
  if (!find) return;
  find.found = true;
  site.found += 1;
  ship.carried += find.credits;
  state.stats.scans += 1;
  logEntry(state, `${site.name} — ${find.title} (+${find.credits} cr)`);
  if (site.found >= site.finds.length) {
    site.surveyed = true;
    ship.carried += SCAN.siteBonus;
    logEntry(state, `${site.name} survey complete! Bonus +${SCAN.siteBonus} cr.`);
    flashMessage(state, `${site.name.toUpperCase()} SURVEYED — bank the credits at Harbor`, 5);
  }
}
