// STARFALL REACH — everything the eye sees: the Reach itself, the
// ship, and the whole HUD (objectives, fuel, log, minimap, banners).
// One job: draw(state) on a 1280x720 canvas. No game logic here — the
// renderer reads state and never writes it.

import { WORLD, SHIP, HAZARDS } from './config.js';
import { sitesSurveyed, discoveriesFound, clockLeft, formatClock } from './world.js';

const VIEW_W = 1280;
const VIEW_H = 720;

function cameraFor(state) {
  const ship = state.ship;
  const cx = Math.max(0, Math.min(WORLD.width - VIEW_W, ship.x - VIEW_W / 2));
  const cy = Math.max(0, Math.min(WORLD.height - VIEW_H, ship.y - VIEW_H / 2));
  const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 8 : 0;
  const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 8 : 0;
  return { x: cx + shakeX, y: cy + shakeY };
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const trial = current ? `${current} ${word}` : word;
    if (ctx.measureText(trial).width <= maxWidth || !current) {
      current = trial;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  return lines;
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(8, 14, 26, ${alpha})`;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(120, 190, 220, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
}

function bar(ctx, x, y, w, h, fraction, fill, label) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, fraction)), h);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  if (label) {
    ctx.fillStyle = '#e8f4f8';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 6, y + h / 2 + 0.5);
  }
}

export function draw(state, ctx) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  const cam = cameraFor(state);
  drawSpace(state, ctx, cam);
  drawHud(state, ctx);
  if (state.screen === 'title') drawTitle(state, ctx);
  if (state.screen === 'paused') drawPaused(ctx);
  if (state.screen === 'complete') drawEnd(ctx, state, true);
  if (state.screen === 'over') drawEnd(ctx, state, false);
  if (state.flare.active && state.screen === 'play') {
    ctx.fillStyle = 'rgba(255, 110, 30, 0.07)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawSpace(state, ctx, cam) {
  // Deep space background.
  const gradient = ctx.createRadialGradient(
    VIEW_W / 2, VIEW_H / 2, 80, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.75,
  );
  gradient.addColorStop(0, '#0a1226');
  gradient.addColorStop(1, '#04060d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Starfield, with a slow twinkle.
  for (const star of state.stars) {
    const sx = star.x - cam.x * (0.85 + star.layer * 0.07);
    const sy = star.y - cam.y * (0.85 + star.layer * 0.07);
    if (sx < -4 || sx > VIEW_W + 4 || sy < -4 || sy > VIEW_H + 4) continue;
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(state.time * 0.7 + star.twinkle));
    ctx.fillStyle = `rgba(220, 235, 255, ${tw * (0.35 + star.layer * 0.25)})`;
    ctx.fillRect(sx, sy, star.size, star.size);
  }

  const toScreen = (x, y) => [x - cam.x, y - cam.y];

  // The star and its corona.
  const [starX, starY] = toScreen(state.star.x, state.star.y);
  const corona = ctx.createRadialGradient(starX, starY, state.star.radius * 0.4, starX, starY, state.star.corona);
  corona.addColorStop(0, 'rgba(255, 214, 120, 0.95)');
  corona.addColorStop(0.45, 'rgba(255, 150, 60, 0.55)');
  corona.addColorStop(1, 'rgba(255, 90, 20, 0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(starX, starY, state.star.corona, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd678';
  ctx.beginPath();
  ctx.arc(starX, starY, state.star.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(starX, starY, state.star.radius * 0.72, 0, Math.PI * 2);
  ctx.fill();

  // Asteroid belt.
  for (const rock of state.rocks) {
    const [rx, ry] = toScreen(rock.x, rock.y);
    if (rx < -40 || rx > VIEW_W + 40 || ry < -40 || ry > VIEW_H + 40) continue;
    ctx.fillStyle = '#6d7278';
    ctx.beginPath();
    for (let i = 0; i < rock.verts.length; i++) {
      const a = (i / rock.verts.length) * Math.PI * 2 + state.time * rock.spin * 0.1;
      const r = rock.radius * rock.verts[i];
      const px = rx + Math.cos(a) * r;
      const py = ry + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 210, 220, 0.35)';
    ctx.stroke();
  }

  // Harbor Station, with its shield ring during a flare.
  const [hx, hy] = toScreen(state.harbor.x, state.harbor.y);
  if (state.flare.active || (state.flare.warned && !state.flare.active)) {
    ctx.strokeStyle = state.flare.active ? 'rgba(90, 200, 255, 0.5)' : 'rgba(90, 200, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, HAZARDS.harborShield * (VIEW_W / WORLD.width) * 4.4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#8fa8b8';
  ctx.beginPath();
  ctx.arc(hx, hy, state.harbor.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d7e6ee';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(hx, hy, state.harbor.radius + 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1c2b38';
  ctx.beginPath();
  ctx.arc(hx, hy, state.harbor.radius * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cfe8f2';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('HARBOR STATION', hx, hy - state.harbor.radius - 18);

  // Survey sites.
  for (const site of state.sites) {
    const [sx, sy] = toScreen(site.x, site.y);
    if (sx < -160 || sx > VIEW_W + 160 || sy < -160 || sy > VIEW_H + 160) continue;
    const glow = ctx.createRadialGradient(sx, sy, site.radius * 0.3, sx, sy, site.radius * 1.6);
    glow.addColorStop(0, site.color + '55');
    glow.addColorStop(1, site.color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, site.radius * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = site.color;
    ctx.beginPath();
    ctx.arc(sx, sy, site.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.arc(sx - site.radius * 0.25, sy - site.radius * 0.25, site.radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = site.surveyed ? '#7dffa8' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = site.surveyed ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, site.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
    // Name, kind, and discovery pips.
    ctx.fillStyle = '#eef7fa';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(site.surveyed ? `✓ ${site.name}` : site.name, sx, sy - site.radius - 30);
    ctx.fillStyle = 'rgba(220, 235, 245, 0.75)';
    ctx.font = '11px monospace';
    ctx.fillText(site.kind, sx, sy - site.radius - 16);
    for (let i = 0; i < site.finds.length; i++) {
      ctx.fillStyle = i < site.found ? '#7dffa8' : 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(sx + (i - 1) * 16, sy + site.radius + 16, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Scan range hint while the ship is close.
    const ship = state.ship;
    const d = Math.hypot(ship.x - site.x, ship.y - site.y);
    if (!site.surveyed && d < site.radius + 260 && state.screen === 'play') {
      ctx.strokeStyle = 'rgba(125, 255, 168, 0.4)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, site.radius + 130, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Nav beacon: pulsing marker and a dashed guide line from the ship.
  if (state.beacon) {
    const [bx, by] = toScreen(state.beacon.x, state.beacon.y);
    const pulse = 1 + 0.15 * Math.sin(state.time * 4);
    ctx.strokeStyle = '#ffd75e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx, by, 12 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    // The label is skipped when the beacon sits on a site — the site
    // already prints its own name there.
    const onSite = state.sites.some((s) => Math.hypot(s.x - state.beacon.x, s.y - state.beacon.y) < 60);
    if (!onSite) {
      ctx.fillStyle = '#ffd75e';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(state.beacon.label, bx, by - 18);
    }
    const ship = state.ship;
    const [shx, shy] = toScreen(ship.x, ship.y);
    ctx.strokeStyle = 'rgba(255, 215, 94, 0.35)';
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(shx, shy);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawShip(state, ctx, cam, toScreen);
  drawEdgeArrows(state, ctx, cam);
}

function drawShip(state, ctx, cam, toScreen) {
  const ship = state.ship;
  const [sx, sy] = toScreen(ship.x, ship.y);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  // Engine flame while thrusting.
  if (ship.thrusting && !ship.docked) {
    const flicker = 14 + Math.random() * 10;
    ctx.fillStyle = 'rgba(255, 170, 60, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-12, 7);
    ctx.lineTo(-12 - flicker, 0);
    ctx.lineTo(-12, -7);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: a swept survey-ship silhouette, teal with a pale spine.
  ctx.fillStyle = '#4fd2d6';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, 11);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-10, -11);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#dff6f7';
  ctx.beginPath();
  ctx.arc(5, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Scan channel ring.
  if (ship.scanSite) {
    ctx.strokeStyle = '#7dffa8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, 30, -Math.PI / 2, -Math.PI / 2 + ship.scanProgress * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#7dffa8';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SCANNING…', sx, sy - 38);
  }
  // Docked tag.
  if (ship.docked) {
    ctx.fillStyle = '#7dffa8';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DOCKED', sx, sy - 34);
  }
}

function drawEdgeArrows(state, ctx, cam) {
  // Point at the beacon, or at the nearest unsurveyed site, when it is
  // off-screen — the Reach is big and the eye needs a compass.
  const targets = [];
  if (state.beacon) targets.push({ x: state.beacon.x, y: state.beacon.y, color: '#ffd75e' });
  const next = state.sites.find((s) => !s.surveyed);
  if (next && !state.beacon) targets.push({ x: next.x, y: next.y, color: '#8fd8ff' });
  const ship = state.ship;
  for (const target of targets) {
    const sx = target.x - cam.x;
    const sy = target.y - cam.y;
    if (sx > 20 && sx < VIEW_W - 20 && sy > 20 && sy < VIEW_H - 20) continue;
    // Keep arrows out of the HUD panels: below the top bar, left of the
    // right column, and above the minimap in the bottom-right corner.
    const cx = Math.max(296, Math.min(VIEW_W - 24, sx));
    let cy = Math.max(150, Math.min(VIEW_H - 24, sy));
    if (cx > 1030 && cy > 510) cy = 510;
    const angle = Math.atan2(target.y - ship.y, target.x - ship.x);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = target.color;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, 8);
    ctx.lineTo(-8, -8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const dist = Math.round(Math.hypot(target.x - ship.x, target.y - ship.y));
    ctx.fillStyle = target.color;
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${dist}m`, Math.max(40, Math.min(VIEW_W - 40, cx)), Math.min(cy + 24, VIEW_H - 8));
  }
}

function drawHud(state, ctx) {
  const ship = state.ship;
  const surveyed = sitesSurveyed(state);
  const found = discoveriesFound(state);

  // Objectives, top-left.
  panel(ctx, 14, 14, 268, 118);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('SS KESTREL — SURVEY', 26, 34);
  ctx.fillStyle = '#e8f4f8';
  ctx.font = '12px monospace';
  ctx.fillText(`◈ Survey sites   ${surveyed}/8`, 26, 56);
  ctx.fillText(`◈ Discoveries    ${found}/24`, 26, 76);
  ctx.fillText(`◈ Credits banked ${ship.banked} cr`, 26, 96);
  ctx.fillStyle = surveyed === 8 ? '#7dffa8' : '#ffd75e';
  ctx.fillText(surveyed === 8 ? '◈ DOCK AT HARBOR TO FINISH' : '◈ Bank credits at Harbor', 26, 116);

  // Mission clock, top-center.
  const left = clockLeft(state);
  panel(ctx, VIEW_W / 2 - 90, 14, 180, 52);
  ctx.fillStyle = left < 120 ? '#ff8a7a' : '#e8f4f8';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(formatClock(left), VIEW_W / 2, 48);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = '10px monospace';
  ctx.fillText('MISSION CLOCK', VIEW_W / 2, 60 - 2);

  // Fuel / hull / credits, top-right.
  panel(ctx, VIEW_W - 282, 14, 268, 118);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', VIEW_W - 270, 34);
  const fuelPct = Math.round((ship.fuel / SHIP.fuelMax) * 100);
  bar(ctx, VIEW_W - 270, 40, 244, 16, ship.fuel / SHIP.fuelMax, ship.fuel < 25 ? '#ff8a5e' : '#5ec9e8', `${fuelPct}%`);
  ctx.fillStyle = '#9fd8e8';
  ctx.fillText('HULL', VIEW_W - 270, 74);
  bar(ctx, VIEW_W - 270, 80, 244, 16, ship.hull / SHIP.hullMax, ship.hull < 30 ? '#ff6a5e' : '#7dffa8', `${Math.round(ship.hull)}%`);
  ctx.fillStyle = '#e8f4f8';
  ctx.font = '12px monospace';
  ctx.fillText(`ABOARD ${ship.carried} cr · BANKED ${ship.banked} cr`, VIEW_W - 270, 116);

  // Flare / heat warnings and the banner message, under the clock.
  let bannerY = 84;
  if (state.flare.active) {
    ctx.fillStyle = '#ff8a5e';
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('☀ SOLAR FLARE — SHELTER AT HARBOR ☀', VIEW_W / 2, bannerY);
    bannerY += 20;
  } else if (state.flare.warned && state.screen === 'play') {
    ctx.fillStyle = '#ffd75e';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ SOLAR FLARE INBOUND ⚠', VIEW_W / 2, bannerY);
    bannerY += 20;
  }
  if (state.heat > 40 && state.screen === 'play') {
    ctx.fillStyle = '#ff9a5e';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`STAR HEAT ${Math.round(state.heat)}% — PULL AWAY`, VIEW_W / 2, bannerY);
    bannerY += 20;
  }
  if (state.message && state.time < state.messageUntil) {
    ctx.fillStyle = '#cfe8f2';
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.message, VIEW_W / 2, bannerY);
  }

  // Scan prompt when a site is in range.
  if (state.screen === 'play' && !ship.scanSite) {
    const site = state.sites.find((s) => !s.surveyed && Math.hypot(s.x - ship.x, s.y - ship.y) < s.radius + 130);
    if (site) {
      ctx.fillStyle = '#7dffa8';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`IN RANGE OF ${site.name.toUpperCase()} — press E or click the planet to SCAN`, VIEW_W / 2, VIEW_H - 64);
    }
  }

  drawLog(state, ctx);
  drawMinimap(state, ctx);

  // Controls hint, bottom-left.
  ctx.fillStyle = 'rgba(220, 235, 245, 0.6)';
  ctx.font = '11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('W thrust · A/D steer · S brake · E scan · click set beacon · B nearest site · P pause · R restart', 14, VIEW_H - 14);
  if (state.beacon) {
    const d = Math.round(Math.hypot(state.beacon.x - ship.x, state.beacon.y - ship.y));
    ctx.fillStyle = '#ffd75e';
    ctx.fillText(`▸ Beacon: ${state.beacon.label} — ${d}m`, 14, VIEW_H - 32);
  }
}

function drawLog(state, ctx) {
  // Discovery log, right edge: newest first, each entry wrapped to at
  // most two lines with exact heights so entries never print over
  // each other.
  const x = VIEW_W - 282;
  const y = 146;
  const w = 268;
  const lineH = 15;
  const entries = [...state.log].reverse().slice(0, 8);
  // Measure first so the panel fits its entries exactly.
  ctx.font = '12px monospace';
  const rendered = entries.map((entry) => {
    const stamp = formatClock(entry.t);
    const lines = wrapLines(ctx, entry.text, w - 62, 2);
    return { stamp, lines };
  });
  const height = 30 + rendered.reduce((sum, e) => sum + e.lines.length * lineH + 5, 0);
  panel(ctx, x, y, w, height);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('DISCOVERY LOG', x + 12, y + 18);
  let cy = y + 36;
  for (const entry of rendered) {
    ctx.fillStyle = '#ffd75e';
    ctx.font = '11px monospace';
    ctx.fillText(entry.stamp, x + 12, cy);
    ctx.fillStyle = '#e8f4f8';
    ctx.font = '12px monospace';
    entry.lines.forEach((line, i) => {
      ctx.fillText(line, x + 58, cy + i * lineH);
    });
    cy += entry.lines.length * lineH + 5;
  }
  if (entries.length === 0) {
    ctx.fillStyle = 'rgba(220, 235, 245, 0.55)';
    ctx.font = '12px monospace';
    const emptyLines = wrapLines(ctx, 'No discoveries yet — fly to a site and scan.', w - 24, 2);
    emptyLines.forEach((line, i) => {
      ctx.fillText(line, x + 12, y + 36 + i * lineH);
    });
  }
}

function drawMinimap(state, ctx) {
  const w = 210;
  const h = 146;
  const x = VIEW_W - w - 14;
  const y = VIEW_H - h - 40;
  panel(ctx, x, y, w, h);
  const sx = w / WORLD.width;
  const sy = h / WORLD.height;
  const px = (wx) => x + wx * sx;
  const py = (wy) => y + wy * sy;
  // Star.
  ctx.fillStyle = '#ffd678';
  ctx.beginPath();
  ctx.arc(px(state.star.x), py(state.star.y), 5, 0, Math.PI * 2);
  ctx.fill();
  // Belt ring.
  ctx.strokeStyle = 'rgba(160, 165, 175, 0.5)';
  ctx.beginPath();
  ctx.arc(px(state.star.x), py(state.star.y), ((HAZARDS.beltInner + HAZARDS.beltOuter) / 2) * sx, 0, Math.PI * 2);
  ctx.stroke();
  // Harbor.
  ctx.fillStyle = '#8fa8b8';
  ctx.fillRect(px(state.harbor.x) - 3, py(state.harbor.y) - 3, 6, 6);
  // Sites: green when surveyed, their colour when not.
  for (const site of state.sites) {
    ctx.fillStyle = site.surveyed ? '#7dffa8' : site.color;
    ctx.beginPath();
    ctx.arc(px(site.x), py(site.y), site.surveyed ? 3 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Beacon.
  if (state.beacon) {
    ctx.fillStyle = '#ffd75e';
    ctx.fillRect(px(state.beacon.x) - 3, py(state.beacon.y) - 3, 6, 6);
  }
  // The ship.
  const ship = state.ship;
  ctx.save();
  ctx.translate(px(ship.x), py(ship.y));
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-5, 5);
  ctx.lineTo(-5, -5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#9fd8e8';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('KESTREL REACH', x + 6, y + 12);
}

function drawTitle(state, ctx) {
  ctx.fillStyle = 'rgba(4, 8, 16, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 54px monospace';
  ctx.fillText('STARFALL REACH', VIEW_W / 2, 190);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = '20px monospace';
  ctx.fillText('— Survey of the Kestrel Reach —', VIEW_W / 2, 228);
  ctx.fillStyle = '#e8f4f8';
  ctx.font = '15px monospace';
  ctx.fillText('Pilot the survey ship SS Kestrel across eight uncharted sites.', VIEW_W / 2, 292);
  ctx.fillText('Scan every world, bank your credits at Harbor Station,', VIEW_W / 2, 316);
  ctx.fillText('and come home before the 12-minute clock — and the star — run out.', VIEW_W / 2, 340);
  ctx.fillStyle = '#cfe8f2';
  ctx.font = '14px monospace';
  ctx.fillText('W thrust · A/D steer · S brake · E scan · click set a beacon · B nearest site', VIEW_W / 2, 408);
  ctx.fillText('Dock at Harbor to refuel and bank credits · shelter there during solar flares', VIEW_W / 2, 432);
  ctx.fillStyle = '#7dffa8';
  ctx.font = 'bold 18px monospace';
  const blink = 0.6 + 0.4 * Math.sin(state.time * 3 + 10);
  ctx.globalAlpha = blink;
  ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', VIEW_W / 2, 500);
  ctx.globalAlpha = 1;
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4, 8, 16, 0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#e8f4f8';
  ctx.font = 'bold 40px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = '16px monospace';
  ctx.fillText('Press P to resume · R to restart the expedition', VIEW_W / 2, VIEW_H / 2 + 28);
}

function drawEnd(ctx, state, won) {
  ctx.fillStyle = 'rgba(4, 8, 16, 0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const ship = state.ship;
  const surveyed = sitesSurveyed(state);
  const found = discoveriesFound(state);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#7dffa8' : '#ff8a7a';
  ctx.font = 'bold 44px monospace';
  ctx.fillText(won ? 'SURVEY COMPLETE' : 'EXPEDITION OVER', VIEW_W / 2, 200);
  ctx.fillStyle = '#e8f4f8';
  ctx.font = '17px monospace';
  const reason = won
    ? 'Every site surveyed, every credit banked, ship home safe.'
    : state.overReason === 'time'
      ? 'The 12-minute mission clock ran out.'
      : state.overReason === 'wrecked'
        ? 'The Kestrel was lost to the asteroid belt.'
        : state.overReason === 'heat'
          ? 'The star’s corona cooked the hull.'
          : 'A solar flare caught the Kestrel in the open.';
  ctx.fillText(reason, VIEW_W / 2, 244);
  panel(ctx, VIEW_W / 2 - 230, 280, 460, 190);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  const lx = VIEW_W / 2 - 210;
  ctx.fillText('EXPEDITION REPORT', lx, 308);
  ctx.fillStyle = '#e8f4f8';
  ctx.font = '15px monospace';
  ctx.fillText(`Sites surveyed      ${surveyed} / 8`, lx, 340);
  ctx.fillText(`Discoveries         ${found} / 24`, lx, 368);
  ctx.fillText(`Credits banked      ${ship.banked} cr`, lx, 396);
  ctx.fillText(`Credits aboard      ${ship.carried} cr`, lx, 424);
  ctx.fillText(`Time used           ${formatClock(state.time)}`, lx, 452);
  ctx.fillStyle = '#7dffa8';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Press R to fly again', VIEW_W / 2, 520);
}
