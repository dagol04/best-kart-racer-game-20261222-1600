// hud.js — everything drawn over the race.
// Lap counter, position, live standings, item slot, speedometer, minimap,
// drift-charge meter, centre banners, countdown lights, title screen,
// pause card and the results table. Big and high-contrast throughout:
// readable at a glance while travelling sideways.

import { SAMPLES, SHORTCUT, WORLD, TOTAL_LAPS } from './track.js';
import { formatTime, ORDINALS } from './karts.js';
import { ITEM_DEFS } from './items.js';
import { roundRect, drawStar } from './render.js';

const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(14,36,50,${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
}

// Text with a soft drop shadow so it survives bright backgrounds.
function text(ctx, str, x, y, size, colour = '#ffffff', align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

// Drawn pictograms for the four items (no emoji — they must read small).
export function drawItemIcon(ctx, item, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 44, size / 44);
  if (item === 'boost') {
    // Two nested flames.
    ctx.fillStyle = '#ffb400';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(15, -2, 9, 14);
    ctx.quadraticCurveTo(4, 20, 0, 20);
    ctx.quadraticCurveTo(-4, 20, -9, 14);
    ctx.quadraticCurveTo(-15, -2, 0, -20);
    ctx.fill();
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.quadraticCurveTo(8, 4, 4, 13);
    ctx.quadraticCurveTo(0, 17, -4, 13);
    ctx.quadraticCurveTo(-8, 4, 0, -6);
    ctx.fill();
  } else if (item === 'shield') {
    ctx.fillStyle = 'rgba(53,196,232,0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = '#35c4e8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, 6.29);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(-6, -8, 6, 3.4, -0.7, 0, 6.29);
    ctx.fill();
  } else if (item === 'slick') {
    ctx.fillStyle = '#57c84b';
    ctx.beginPath();
    ctx.ellipse(0, 4, 19, 13, 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath();
    ctx.ellipse(-6, 0, 10, 7, 0.3, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(7, 8, 5, 2.6, 0.3, 0, 6.29);
    ctx.fill();
  } else if (item === 'flare') {
    ctx.fillStyle = '#ff4d6d';
    drawStar(ctx, 0, 0, 5, 20, 9);
    ctx.fillStyle = '#ffffff';
    drawStar(ctx, 0, 0, 5, 9, 4.2);
  }
  ctx.restore();
}

export function drawHud(ctx, game) {
  const player = game.player;

  // Top-left: lap, race clock, best lap.
  panel(ctx, 18, 16, 252, 104);
  text(ctx, `LAP ${player.lap}/${TOTAL_LAPS}`, 36, 58, 40, '#ffd23c');
  text(ctx, `TIME ${formatTime(game.raceTime)}`, 36, 88, 21);
  text(ctx, `BEST ${formatTime(player.bestLap)}`, 36, 111, 17, '#a8d8ea');

  // Top-right: current position, huge.
  panel(ctx, 1280 - 218, 16, 200, 104);
  text(ctx, ORDINALS[player.position - 1], 1280 - 118, 72, 58,
    player.position === 1 ? '#ffd23c' : '#ffffff', 'center');
  text(ctx, `of ${game.karts.length} racers`, 1280 - 118, 102, 17, '#a8d8ea', 'center');

  // Right rail: live standings with livery chips.
  panel(ctx, 1280 - 218, 132, 200, 8 * 27 + 16, 0.6);
  game.standings.forEach((kart, i) => {
    const y = 132 + 32 + i * 27;
    ctx.fillStyle = kart.colour;
    roundRect(ctx, 1280 - 204, y - 15, 16, 16, 4);
    ctx.fill();
    text(ctx, `${i + 1}. ${kart.name}`, 1280 - 180, y, 17,
      kart.isPlayer ? '#ffd23c' : '#ffffff');
    if (kart.finished) text(ctx, '🏁', 1280 - 40, y, 15, '#ffffff', 'right');
  });

  // Bottom-right: item slot (with rolling lottery) and speedometer.
  panel(ctx, 1280 - 218, 720 - 150, 200, 132);
  const slotX = 1280 - 168;
  const slotY = 720 - 100;
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  roundRect(ctx, slotX - 34, slotY - 34, 68, 68, 14);
  ctx.fill();
  ctx.strokeStyle = player.item ? ITEM_DEFS[player.item].colour : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3.5;
  roundRect(ctx, slotX - 34, slotY - 34, 68, 68, 14);
  ctx.stroke();
  if (player.itemRoll > 0) {
    const keys = Object.keys(ITEM_DEFS);
    drawItemIcon(ctx, keys[Math.floor(game.time * 14) % keys.length], slotX, slotY, 52);
    text(ctx, 'ROLLING…', slotX, slotY + 56, 15, '#ffd23c', 'center');
  } else if (player.item) {
    drawItemIcon(ctx, player.item, slotX, slotY, 54);
    text(ctx, ITEM_DEFS[player.item].short, slotX, slotY + 56, 16,
      ITEM_DEFS[player.item].colour, 'center');
  } else {
    text(ctx, '?', slotX, slotY + 14, 40, 'rgba(255,255,255,0.4)', 'center');
    text(ctx, 'NO ITEM', slotX, slotY + 56, 15, '#a8d8ea', 'center');
  }
  const kmh = Math.round(Math.abs(player.speed) * 0.32);
  text(ctx, `${kmh}`, 1280 - 44, 720 - 78, 46,
    player.boostTime > 0 ? '#ffb400' : '#ffffff', 'right');
  text(ctx, 'km/h', 1280 - 44, 720 - 52, 16, '#a8d8ea', 'right');
  text(ctx, 'SPACE = use item', 1280 - 118, 720 - 28, 14, '#a8d8ea', 'center', 'normal');

  // Bottom-left: minimap.
  drawMinimap(ctx, game, 18, 720 - 168, 236, 150);

  // Bottom-centre: drift charge meter while sliding.
  if (player.drifting || player.driftCharge > 0) {
    const w = 300;
    const x = 640 - w / 2;
    const y = 720 - 58;
    panel(ctx, x - 12, y - 30, w + 24, 52, 0.6);
    text(ctx,
      player.driftTier === 2 ? 'ORANGE BOOST READY!'
        : player.driftTier === 1 ? 'BOOST READY — RELEASE!'
        : 'DRIFTING…',
      640, y - 8, 17, player.driftTier === 2 ? '#ff8a00' : '#35c4e8', 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(ctx, x, y + 2, w, 13, 6);
    ctx.fill();
    const fill = Math.min(1, player.driftCharge / 1.5);
    ctx.fillStyle = player.driftTier === 2 ? '#ff8a00' : '#35c4e8';
    if (fill > 0.02) {
      roundRect(ctx, x, y + 2, w * fill, 13, 6);
      ctx.fill();
    }
    // Tick marking the blue-boost threshold.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + w * (0.65 / 1.5) - 1.5, y, 3, 17);
  }

  // Centre banner: announcements with a little pop-in scale.
  if (game.banner && game.banner.until > game.time) {
    const age = game.banner.until - game.time;
    const scale = age > game.banner.duration - 0.18 ? 1.25 : 1;
    ctx.save();
    ctx.translate(640, 168);
    ctx.scale(scale, scale);
    ctx.font = `bold 37px ${FONT}`;
    const w = ctx.measureText(game.banner.text).width + 52;
    panel(ctx, -w / 2, -34, w, 60, 0.78);
    text(ctx, game.banner.text, 0, 7, 37, game.banner.colour, 'center');
    ctx.restore();
  }

  // Controls reminder when not drifting.
  if (!player.drifting && game.state === 'race') {
    text(ctx, 'WASD / arrows drive · SHIFT drift · SPACE item · P pause · R restart',
      640, 706, 15, 'rgba(255,255,255,0.75)', 'center', 'normal');
  }
}

function drawMinimap(ctx, game, x, y, w, h) {
  panel(ctx, x, y, w, h, 0.66);
  const s = Math.min((w - 24) / WORLD.w, (h - 24) / WORLD.h);
  const ox = x + (w - WORLD.w * s) / 2;
  const oy = y + (h - WORLD.h * s) / 2;
  ctx.save();
  // Road ribbon: pale casing, dark asphalt core.
  for (const [width, style] of [[7, 'rgba(247,244,236,0.9)'], [4.5, '#3d4450']]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    SAMPLES.forEach((p, i) => {
      const px = ox + p.x * s;
      const py = oy + p.y * s;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
  }
  // The dirt shortcut, dashed tan so daring drivers can spot the cut.
  ctx.strokeStyle = 'rgba(207,166,106,0.95)';
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  SHORTCUT.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(ox + px * s, oy + py * s);
    else ctx.lineTo(ox + px * s, oy + py * s);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  // Live crates as gold specks.
  ctx.fillStyle = '#ffb400';
  for (const box of game.boxes) {
    if (!box.active) continue;
    ctx.beginPath();
    ctx.arc(ox + box.x * s, oy + box.y * s, 2.6, 0, 6.29);
    ctx.fill();
  }
  // Kart dots; the player is bigger with a white ring.
  for (const kart of game.karts) {
    ctx.fillStyle = kart.colour;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.arc(ox + kart.x * s, oy + kart.y * s, kart.isPlayer ? 6 : 4.6, 0, 6.29);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  text(ctx, 'HARBOR CIRCUIT', x + w / 2, y + 20, 13, '#a8d8ea', 'center');
}

// Countdown: start-lights card plus a giant stage number (or GO!).
export function drawCountdown(ctx, game) {
  const t = game.countdown; // 3.6 down to 0
  const stage = t > 2.6 ? 3 : t > 1.6 ? 2 : t > 0.6 ? 1 : 0;
  panel(ctx, 640 - 210, 84, 420, 118, 0.82);
  text(ctx, 'SUNSET HARBOR GRAND PRIX', 640, 122, 24, '#ffd23c', 'center');
  for (let i = 0; i < 3; i++) {
    const lit = stage > 0 && i < 4 - stage;
    ctx.fillStyle = stage === 0 ? '#57c84b' : lit ? '#ff3b30' : 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(640 - 70 + i * 70, 162, 24, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  text(ctx, stage === 0 ? 'GO!' : String(stage), 640, 300,
    stage === 0 ? 104 : 88, stage === 0 ? '#57c84b' : '#ffffff', 'center');
  text(ctx, `LAP 1/${TOTAL_LAPS} · 8 KARTS · FIRST TO THE FINISH WINS`,
    640, 676, 22, '#ffd23c', 'center');
}

// Title screen over a slow orbit of the harbour straight.
export function drawTitle(ctx, game) {
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, 'rgba(43,32,84,0.55)');
  grad.addColorStop(0.6, 'rgba(190,70,50,0.35)');
  grad.addColorStop(1, 'rgba(18,42,58,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  text(ctx, 'SUNSET HARBOR', 640, 168, 92, '#ffd23c', 'center');
  text(ctx, 'GRAND PRIX', 640, 248, 92, '#ffffff', 'center');
  text(ctx, 'Kart racing around the harbour island — drift the hairpins,',
    640, 300, 24, '#ffe9c9', 'center', 'normal');
  text(ctx, 'grab a crate, and find the palm-grove shortcut.',
    640, 332, 24, '#ffe9c9', 'center', 'normal');

  panel(ctx, 640 - 330, 368, 660, 196, 0.78);
  const rows = [
    ['DRIVE', 'W A S D  or  arrow keys'],
    ['DRIFT', 'hold SHIFT while steering — release for boost'],
    ['ITEM', 'SPACE  (boost · shield · kelp slick · homing flare)'],
    ['RACE', '3 laps · 8 karts · crates favour whoever is losing'],
  ];
  rows.forEach(([key, value], i) => {
    text(ctx, key, 640 - 290, 414 + i * 40, 21, '#ffd23c');
    text(ctx, value, 640 - 170, 414 + i * 40, 21, '#ffffff', 'left', 'normal');
  });

  ctx.globalAlpha = 0.75 + 0.25 * Math.sin(game.time * 4);
  text(ctx, 'PRESS ENTER OR CLICK TO RACE', 640, 632, 34, '#57c84b', 'center');
  ctx.globalAlpha = 1;
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(10,26,38,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, 640 - 240, 236, 480, 248, 0.9);
  text(ctx, 'PAUSED', 640, 316, 54, '#ffd23c', 'center');
  text(ctx, 'P / ESC — resume', 640, 372, 23, '#ffffff', 'center', 'normal');
  text(ctx, 'R — restart race', 640, 408, 23, '#ffffff', 'center', 'normal');
  text(ctx, 'M — mute sound', 640, 444, 23, '#ffffff', 'center', 'normal');
}

// Results table over the still-running race, confetti included by main.
export function drawResults(ctx, game) {
  ctx.fillStyle = 'rgba(10,26,38,0.45)';
  ctx.fillRect(0, 0, 1280, 720);
  const player = game.player;
  const won = player.position === 1;
  panel(ctx, 640 - 330, 78, 660, 560, 0.92);
  text(ctx,
    won ? '🏆 YOU WIN THE HARBOR CUP!' : `FINISH — ${ORDINALS[player.position - 1]} PLACE`,
    640, 142, 42, won ? '#ffd23c' : '#ffffff', 'center');
  text(ctx,
    `Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`,
    640, 180, 21, '#a8d8ea', 'center', 'normal');

  game.standings.forEach((kart, i) => {
    const y = 232 + i * 42;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,60,0.18)';
      roundRect(ctx, 640 - 300, y - 30, 600, 38, 10);
      ctx.fill();
    }
    text(ctx, ORDINALS[i], 640 - 272, y, 24, i === 0 ? '#ffd23c' : '#ffffff');
    ctx.fillStyle = kart.colour;
    roundRect(ctx, 640 - 196, y - 22, 26, 26, 6);
    ctx.fill();
    text(ctx, kart.name, 640 - 156, y, 24, kart.isPlayer ? '#ffd23c' : '#ffffff');
    const detail = kart.finished ? formatTime(kart.finishTime) : `LAP ${kart.lap}/${TOTAL_LAPS}`;
    text(ctx, detail, 640 + 272, y, 22, '#a8d8ea', 'right');
  });

  text(ctx, 'PRESS ENTER TO RACE AGAIN', 640, 604, 26, '#57c84b', 'center');
}
