// render.js — painting the harbour. The whole island (sea, sand, grass,
// asphalt, kerbs, shortcut, palms, lighthouse, grandstand) is pre-rendered
// once to an offscreen canvas; each frame blits the camera window and draws
// the moving things: skid marks, item crates, slicks, flares, karts, sparks.

import {
  WORLD, SAMPLES, TRACK_HALF_WIDTH, SHORTCUT, SHORTCUT_HALF_WIDTH,
  START_ARC, pointAt, scatterDecorations,
} from './track.js';

let islandCanvas = null;
let decorations = null;

function pathCentreline(ctx) {
  ctx.beginPath();
  SAMPLES.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
  ctx.closePath();
}

function strokeCentreline(ctx, width, style, dash = null) {
  ctx.save();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  pathCentreline(ctx);
  ctx.stroke();
  ctx.restore();
}

function drawPalm(ctx, palm) {
  ctx.save();
  ctx.translate(palm.x, palm.y);
  ctx.scale(palm.s, palm.s);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(7, 9, 26, 12, 0.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8a6238';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(6, -14, 12, -24); ctx.stroke();
  ctx.translate(12, -26);
  for (let i = 0; i < 7; i++) {
    const a = palm.lean + (i / 7) * Math.PI * 2;
    ctx.strokeStyle = i % 2 ? '#2e8b47' : '#37a856';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a) * 20, Math.sin(a) * 20 - 7, Math.cos(a) * 34, Math.sin(a) * 34 + 7);
    ctx.stroke();
  }
  ctx.fillStyle = '#6d4c2a';
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, 6.29); ctx.fill();
  ctx.restore();
}

function drawLighthouse(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath(); ctx.ellipse(16, 20, 62, 26, 0.4, 0, 6.29); ctx.fill();
  // Striped tower seen from above-ish: concentric rings read as the lamp room.
  const rings = ['#e8e2d4', '#d8452e', '#e8e2d4', '#d8452e', '#2b3a4a'];
  rings.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(0, 0, 46 - i * 8, 0, 6.29); ctx.fill();
  });
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, 6.29); ctx.fill();
  ctx.restore();
}

function drawGrandstand(ctx) {
  // Along the harbour straight, south side: striped awning + crowd dots.
  const base = pointAt(START_ARC + 120, -215);
  ctx.save();
  ctx.translate(base.x, base.y);
  ctx.rotate(base.angle);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(-212, -44, 440, 104);
  ctx.fillStyle = '#33566b';
  ctx.fillRect(-220, -52, 440, 104);
  const crowd = ['#ff5a3c', '#ffd23c', '#35c4e8', '#f4f1ea', '#57c84b', '#ff8fab'];
  let seed = 99;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 44; i++) {
      ctx.fillStyle = crowd[Math.floor(rand() * crowd.length)];
      ctx.beginPath();
      ctx.arc(-205 + i * 9.6 + rand() * 4, -34 + row * 17 + rand() * 4, 3.6, 0, 6.29);
      ctx.fill();
    }
  }
  for (let i = 0; i < 11; i++) { // awning stripes
    ctx.fillStyle = i % 2 ? '#ff5a3c' : '#f4f1ea';
    ctx.fillRect(-220 + i * 40, 44, 40, 16);
  }
  ctx.fillStyle = '#123a4d';
  ctx.font = 'bold 25px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SUNSET HARBOR GRAND PRIX', 0, -62);
  ctx.restore();
}

function drawStartLine(ctx) {
  const p = pointAt(START_ARC, 0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  const cell = 24, cols = 8;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#1c2430' : '#f7f4ec';
      ctx.fillRect(-cell / 1.4 + r * (cell / 1.4), -TRACK_HALF_WIDTH + c * (TRACK_HALF_WIDTH * 2 / cols),
        cell / 1.4, TRACK_HALF_WIDTH * 2 / cols);
    }
  }
  // Grid slots painted behind the line.
  ctx.strokeStyle = 'rgba(247,244,236,0.75)';
  ctx.lineWidth = 4;
  for (let row = 0; row < 4; row++) {
    for (const lat of [-46, 46]) {
      ctx.strokeRect(-70 - row * 86 - 30, lat - 24, 60, 48);
    }
  }
  // Start gantry just past the line, so the chequered strip stays visible.
  ctx.fillStyle = '#2b3a4a';
  ctx.fillRect(34, -TRACK_HALF_WIDTH - 34, 16, 30);
  ctx.fillRect(34, TRACK_HALF_WIDTH + 4, 16, 30);
  ctx.fillStyle = '#ff5a3c';
  ctx.fillRect(28, -TRACK_HALF_WIDTH - 6, 28, TRACK_HALF_WIDTH * 2 + 12);
  ctx.save();
  ctx.translate(42, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★ SUNSET HARBOR ★', 0, 7);
  ctx.restore();
  ctx.restore();
}

function drawBoostPadBase(ctx, pad) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  ctx.fillStyle = 'rgba(18,58,77,0.85)';
  roundRect(ctx, -40, -52, 80, 104, 12); ctx.fill();
  ctx.strokeStyle = '#37e0c8';
  ctx.lineWidth = 4;
  roundRect(ctx, -40, -52, 80, 104, 12); ctx.stroke();
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Paint the static island once. Called lazily on first frame.
export function buildIsland(pads) {
  if (islandCanvas) return islandCanvas;
  decorations = scatterDecorations();
  const c = document.createElement('canvas');
  c.width = WORLD.w; c.height = WORLD.h;
  const ctx = c.getContext('2d');

  // Sea with a sunset tint and soft wave flecks.
  const sea = ctx.createLinearGradient(0, 0, 0, WORLD.h);
  sea.addColorStop(0, '#2b7a99');
  sea.addColorStop(0.55, '#1d5a73');
  sea.addColorStop(1, '#174a63');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 3;
  let seed = 4242;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 240; i++) {
    const x = rand() * WORLD.w, y = rand() * WORLD.h, w = 26 + rand() * 60;
    ctx.beginPath();
    ctx.arc(x, y, w / 2, Math.PI * 1.08, Math.PI * 1.55);
    ctx.stroke();
  }
  // Sunset glitter path on the water, west side.
  const glitter = ctx.createLinearGradient(0, 0, 700, 0);
  glitter.addColorStop(0, 'rgba(255,150,60,0.30)');
  glitter.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = glitter;
  ctx.fillRect(0, 0, 700, WORLD.h);

  // Island: sand shelf, then grass, both following the circuit's ribbon.
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 190) * 2, '#e8cf9a');
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 150) * 2, '#dcc084');
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 104) * 2, '#58a34c');
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 78) * 2, '#64b356');
  // Mown stripes on the grass verges.
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 60) * 2, 'rgba(255,255,255,0.05)', [90, 90]);

  // The dirt shortcut, with wheel ruts and a hand-painted sign.
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [width, style] of [[SHORTCUT_HALF_WIDTH * 2 + 26, '#b98d55'], [SHORTCUT_HALF_WIDTH * 2, '#cfa66a']]) {
    ctx.beginPath();
    SHORTCUT.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.lineWidth = width; ctx.strokeStyle = style; ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120,84,40,0.5)';
  ctx.lineWidth = 7;
  ctx.setLineDash([26, 20]);
  for (const off of [-20, 20]) {
    ctx.beginPath();
    SHORTCUT.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1] + off) : ctx.lineTo(p[0], p[1] + off)));
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.translate(1348, 372);
  ctx.rotate(0.42);
  ctx.fillStyle = '#7a5227';
  ctx.fillRect(-5, 0, 10, 34);
  ctx.fillStyle = '#a4713a';
  roundRect(ctx, -86, -34, 172, 38, 7); ctx.fill();
  ctx.fillStyle = '#fff6e0';
  ctx.font = 'bold 21px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('← SHORTCUT', 0, -8);
  ctx.restore();

  // Kerbs: white ribbon with red dashes, then the asphalt itself.
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 13) * 2, '#f2ede0');
  strokeCentreline(ctx, (TRACK_HALF_WIDTH + 13) * 2, '#d8452e', [64, 64]);
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2, '#3d4450');
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2 - 26, '#454e5c');
  // Edge lines + a faint centre dash to read the racing line.
  strokeCentreline(ctx, TRACK_HALF_WIDTH * 2 - 8, 'rgba(247,244,236,0)', null);
  for (const lat of [-TRACK_HALF_WIDTH + 9, TRACK_HALF_WIDTH - 9]) {
    ctx.save();
    ctx.strokeStyle = 'rgba(247,244,236,0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    SAMPLES.forEach((s, i) => {
      const x = s.x - s.ty * lat, y = s.y + s.tx * lat;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
  strokeCentreline(ctx, 5, 'rgba(255,210,60,0.35)', [34, 40]);

  for (const pad of pads) drawBoostPadBase(ctx, pad);
  drawStartLine(ctx);
  drawGrandstand(ctx);
  drawLighthouse(ctx, 2520, 330);

  // Harbour dressing: crates, rocks, flowers, palms, buoys.
  for (const crate of decorations.crates) {
    ctx.save();
    ctx.translate(crate.x, crate.y);
    ctx.rotate(crate.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-17, -13, 38, 38);
    ctx.fillStyle = '#b98d55';
    ctx.fillRect(-19, -19, 38, 38);
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 4;
    ctx.strokeRect(-19, -19, 38, 38);
    ctx.beginPath();
    ctx.moveTo(-19, -19); ctx.lineTo(19, 19);
    ctx.moveTo(19, -19); ctx.lineTo(-19, 19);
    ctx.stroke();
    ctx.restore();
  }
  for (const rock of decorations.rocks) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rot);
    ctx.scale(rock.s, rock.s);
    ctx.fillStyle = '#8d97a3';
    ctx.beginPath();
    ctx.moveTo(-20, 8); ctx.lineTo(-10, -14); ctx.lineTo(10, -18); ctx.lineTo(22, 2); ctx.lineTo(12, 14); ctx.lineTo(-12, 15);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.moveTo(-10, -14); ctx.lineTo(10, -18); ctx.lineTo(4, -2); ctx.lineTo(-12, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  const flowerColours = ['#ff8fab', '#ffd23c', '#ffffff', '#ff7a59'];
  for (const f of decorations.flowers) {
    ctx.fillStyle = flowerColours[f.hue];
    ctx.beginPath(); ctx.arc(f.x, f.y, 4.2, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e8a13c';
    ctx.beginPath(); ctx.arc(f.x, f.y, 1.8, 0, 6.29); ctx.fill();
  }
  for (const palm of decorations.palms) drawPalm(ctx, palm);
  for (const buoy of decorations.buoys) {
    ctx.fillStyle = '#d8452e';
    ctx.beginPath(); ctx.arc(buoy.x, buoy.y, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f7f4ec';
    ctx.beginPath(); ctx.arc(buoy.x, buoy.y, 13, 0.4, 1.5); ctx.lineTo(buoy.x, buoy.y); ctx.fill();
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath(); ctx.arc(buoy.x, buoy.y, 4, 0, 6.29); ctx.fill();
  }

  islandCanvas = c;
  return c;
}

// ---------------------------------------------------------------------------
// Per-frame world drawing. Camera is a world-space centre + zoom; the canvas
// is 1280x720 logical pixels.
export function drawWorld(ctx, world, camera, time) {
  const island = buildIsland(world.pads);
  const viewW = 1280 / camera.zoom, viewH = 720 / camera.zoom;
  ctx.save();
  ctx.fillStyle = '#174a63';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.translate(640, 360);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  ctx.drawImage(island, 0, 0);
  void viewW; void viewH;

  // Animated boost-pad chevrons.
  for (const pad of world.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.65 + 0.35 * Math.sin(time * 6);
    ctx.fillStyle = `rgba(55,224,200,${pulse})`;
    for (let i = -1; i <= 1; i++) {
      const x = i * 26 + ((time * 90) % 26) - 13;
      ctx.beginPath();
      ctx.moveTo(x - 9, -34); ctx.lineTo(x + 13, 0); ctx.lineTo(x - 9, 34);
      ctx.lineTo(x - 20, 34); ctx.lineTo(x + 2, 0); ctx.lineTo(x - 20, -34);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Skid marks under everything that moves.
  ctx.strokeStyle = 'rgba(20,22,28,0.4)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const kart of world.karts) {
    for (const mark of kart.skid) {
      const px = Math.cos(mark.angle + Math.PI / 2) * 13;
      const py = Math.sin(mark.angle + Math.PI / 2) * 13;
      ctx.beginPath();
      ctx.moveTo(mark.x + px, mark.y + py);
      ctx.lineTo(mark.x + px - Math.cos(mark.angle) * 16, mark.y + py - Math.sin(mark.angle) * 16);
      ctx.moveTo(mark.x - px, mark.y - py);
      ctx.lineTo(mark.x - px - Math.cos(mark.angle) * 16, mark.y - py - Math.sin(mark.angle) * 16);
      ctx.stroke();
    }
  }

  // Kelp slicks: glossy green puddles that read before they bite.
  for (const slick of world.slicks) {
    ctx.save();
    ctx.translate(slick.x, slick.y);
    const wob = 1 + Math.sin(time * 3 + slick.wobble) * 0.07;
    ctx.scale(wob, 1 / wob);
    ctx.fillStyle = 'rgba(38,110,40,0.88)';
    ctx.beginPath(); ctx.ellipse(0, 0, 34, 25, 0.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(110,220,90,0.75)';
    ctx.beginPath(); ctx.ellipse(-8, -6, 17, 10, 0.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(9, 5, 7, 3.6, 0.4, 0, 6.29); ctx.fill();
    ctx.restore();
  }

  // Item crates: bobbing golden boxes with a star, unmistakable at speed.
  for (const box of world.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(time * 3.2 + box.spin) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(0, 22 - bob, 24, 8, 0, 0, 6.29); ctx.fill();
    ctx.rotate(Math.sin(time * 1.8 + box.spin) * 0.14);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    glow.addColorStop(0, 'rgba(255,210,60,0.55)');
    glow.addColorStop(1, 'rgba(255,210,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffb400';
    roundRect(ctx, -21, -21, 42, 42, 9); ctx.fill();
    ctx.strokeStyle = '#8a5a00';
    ctx.lineWidth = 4;
    roundRect(ctx, -21, -21, 42, 42, 9); ctx.stroke();
    ctx.fillStyle = '#fff3c4';
    drawStar(ctx, 0, 0, 5, 15, 7);
    ctx.restore();
  }

  // Harbour flares with a spark trail head.
  for (const flare of world.flares) {
    ctx.save();
    ctx.translate(flare.x, flare.y);
    ctx.rotate(flare.angle);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    glow.addColorStop(0, 'rgba(255,120,150,0.8)');
    glow.addColorStop(1, 'rgba(255,120,150,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath();
    ctx.moveTo(18, 0); ctx.lineTo(-8, -9); ctx.lineTo(-14, 0); ctx.lineTo(-8, 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    drawStar(ctx, 2, 0, 5, 8, 3.6);
    ctx.restore();
  }

  // Karts sorted so lower ones overlap naturally.
  const sorted = [...world.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time);

  // Particles on top.
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Warm sunset vignette over the whole frame.
  const vig = ctx.createRadialGradient(640, 330, 420, 640, 360, 900);
  vig.addColorStop(0, 'rgba(255,160,70,0.05)');
  vig.addColorStop(1, 'rgba(20,30,60,0.30)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 1280, 720);
}

export function drawStar(ctx, x, y, points, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

// One kart, top-down: shadow, four wheels, body shell with trim stripe,
// seat, helmet with visor, exhausts, boost flame, shield bubble, name tag.
export function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);

  // Name tag + position pip above rivals (the player gets a bouncing arrow).
  ctx.save();
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  const label = kart.isPlayer ? '▼ YOU' : `${kart.position} ${kart.name}`;
  const w = ctx.measureText(label).width + 14;
  ctx.fillStyle = kart.isPlayer ? 'rgba(255,90,60,0.92)' : 'rgba(18,42,58,0.78)';
  roundRect(ctx, -w / 2, -58 + (kart.isPlayer ? Math.sin(time * 5) * 3 : 0), w, 21, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 0, -43 + (kart.isPlayer ? Math.sin(time * 5) * 3 : 0));
  ctx.restore();

  ctx.rotate(kart.angle);
  const squash = 1 + kart.squash * 0.16;
  ctx.scale(squash, 2 - squash > 0 ? 1 / squash : 1);

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(3, 6, 31, 20, 0, 0, 6.29); ctx.fill();

  // Boost flame
  if (kart.boostTime > 0) {
    const flick = 26 + Math.random() * 22;
    const flame = ctx.createLinearGradient(-24, 0, -24 - flick - 26, 0);
    flame.addColorStop(0, '#fff3c4');
    flame.addColorStop(0.35, '#ffb400');
    flame.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-23, -10);
    ctx.quadraticCurveTo(-40 - flick, 0, -23, 10);
    ctx.closePath(); ctx.fill();
  }

  // Wheels (front pair steers)
  ctx.fillStyle = '#1c2430';
  for (const [wx, wy, front] of [[17, -19, 1], [17, 19, 1], [-17, -20, 0], [-17, 20, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steerVis * 0.42);
    roundRect(ctx, -9, -6, 18, 12, 4); ctx.fill();
    ctx.fillStyle = '#5a6675';
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1c2430';
    ctx.restore();
  }

  // Body shell: nose cone, side pods, rear wing.
  ctx.fillStyle = kart.colour;
  ctx.beginPath();
  ctx.moveTo(31, 0);
  ctx.quadraticCurveTo(30, -13, 14, -16);
  ctx.lineTo(-14, -17);
  ctx.quadraticCurveTo(-27, -16, -27, -7);
  ctx.lineTo(-27, 7);
  ctx.quadraticCurveTo(-27, 16, -14, 17);
  ctx.lineTo(14, 16);
  ctx.quadraticCurveTo(30, 13, 31, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Trim stripe down the middle
  ctx.fillStyle = kart.trim;
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.quadraticCurveTo(24, -6, 10, -6);
  ctx.lineTo(-24, -6); ctx.lineTo(-24, 6); ctx.lineTo(10, 6);
  ctx.quadraticCurveTo(24, 6, 30, 0);
  ctx.closePath(); ctx.fill();
  // Rear wing
  ctx.fillStyle = kart.trim;
  roundRect(ctx, -33, -21, 9, 42, 4); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.stroke();
  // Exhausts
  ctx.fillStyle = '#39424f';
  ctx.beginPath(); ctx.arc(-28, -8, 4, 0, 6.29); ctx.arc(-28, 8, 4, 0, 6.29); ctx.fill();

  // Cockpit + helmet
  ctx.fillStyle = '#22303f';
  ctx.beginPath(); ctx.ellipse(-4, 0, 13, 11, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.trim;
  ctx.beginPath(); ctx.arc(-3, 0, 9.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.colour;
  ctx.beginPath(); ctx.arc(-3, 0, 9.5, -0.7, 0.7); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#16222e'; // visor
  ctx.beginPath(); ctx.ellipse(3.5, 0, 4.6, 6.4, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(5, -2.4, 1.7, 2.6, 0.4, 0, 6.29); ctx.fill();

  // Spin stars
  if (kart.spinTime > 0) {
    ctx.fillStyle = '#ffd23c';
    for (let i = 0; i < 3; i++) {
      const a = time * 9 + (i / 3) * Math.PI * 2;
      drawStar(ctx, Math.cos(a) * 22, Math.sin(a) * 14, 5, 7, 3.2);
    }
  }
  ctx.restore();

  // Tide shield bubble (unrotated, pulsing)
  if (kart.shieldTime > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const r = 42 + Math.sin(time * 5) * 3;
    const bubble = ctx.createRadialGradient(-10, -12, 6, 0, 0, r);
    bubble.addColorStop(0, 'rgba(160,230,255,0.10)');
    bubble.addColorStop(0.8, 'rgba(53,196,232,0.20)');
    bubble.addColorStop(1, 'rgba(53,196,232,0.55)');
    ctx.fillStyle = bubble;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(160,230,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.ellipse(-15, -19, 9, 5, -0.7, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}
