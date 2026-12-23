// main.js — Sunset Harbor Grand Prix game shell.
// Owns the state machine (title → countdown → race → results), keyboard
// and mouse input, the chase camera, particles, banners, lap calls and
// the frame loop. A ?shot=grid|race|drift|finish query poses a composed
// scene for screenshots; normal play never sees it.

import {
  makeItemBoxes, makeBoostPads, pointAt, SAMPLES,
  START_ARC, TRACK_LENGTH, TOTAL_LAPS, angleDelta,
} from './track.js';
import { RACER_DEFS, createKart, updateProgress, rankKarts, ORDINALS } from './karts.js';
import { driveKart, collideKarts } from './physics.js';
import { updateItems, useItem } from './items.js';
import { aiControl } from './ai.js';
import { drawWorld } from './render.js';
import { drawHud, drawCountdown, drawTitle, drawPause, drawResults } from './hud.js';
import { initAudio, playSound, updateEngine, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const shotMode = new URLSearchParams(location.search).get('shot');

const game = {
  state: 'title', // title | countdown | race | paused | finished
  time: 0,
  raceTime: 0,
  countdown: 0,
  lastCountStage: 4,
  karts: [],
  player: null,
  standings: [],
  boxes: [],
  pads: makeBoostPads(),
  slicks: [],
  flares: [],
  particles: [],
  banner: null,
  camera: { x: 900, y: 1100, zoom: 0.9 },
  confettiTimer: 0,
  playerLapSeen: 1,
};

// The world facade handed to physics, items and AI: live arrays plus the
// sound and banner callbacks, so those modules never import the shell.
const world = {
  get karts() { return game.karts; },
  get player() { return game.player; },
  get boxes() { return game.boxes; },
  get pads() { return game.pads; },
  get slicks() { return game.slicks; },
  set slicks(v) { game.slicks = v; },
  get flares() { return game.flares; },
  set flares(v) { game.flares = v; },
  get particles() { return game.particles; },
  burst(x, y, colour, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      game.particles.push({
        x, y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.55 + Math.random() * 0.4, maxLife: 0.9,
        size: 3 + Math.random() * 5, colour, drag: 2.4,
      });
    }
  },
  sound(name) { playSound(name); },
  banner(text, colour) { showBanner(text, colour); },
};

function showBanner(text, colour = '#ffffff', duration = 2.1) {
  game.banner = { text, colour, until: game.time + duration, duration };
}

// ---------------------------------------------------------------------------
// Race setup. The player starts 5th of 8: places to gain, crates to grab.
function resetRace() {
  const slots = [4, 0, 1, 2, 3, 5, 6, 7];
  game.karts = RACER_DEFS.map((def, i) => createKart(def, slots[i], i === 0));
  game.player = game.karts[0];
  game.boxes = makeItemBoxes();
  game.slicks = [];
  game.flares = [];
  game.particles = [];
  game.raceTime = 0;
  game.banner = null;
  game.playerLapSeen = 1;
  for (const kart of game.karts) updateProgress(kart, 0);
  game.standings = rankKarts(game.karts);
  snapCameraToPlayer(0.92);
}

function snapCameraToPlayer(zoom) {
  const p = game.player;
  game.camera.x = p.x + Math.cos(p.angle) * 90;
  game.camera.y = p.y + Math.sin(p.angle) * 90;
  if (zoom) game.camera.zoom = zoom;
}

function startCountdown() {
  resetRace();
  game.state = 'countdown';
  game.countdown = 3.6;
  game.lastCountStage = 4;
  initAudio();
}

// ---------------------------------------------------------------------------
// Input: WASD/arrows, SHIFT drift, SPACE item, P pause, R restart, M mute.
// Mouse driving too: hold and point where you want to go, right-click item.
const keys = new Set();
let pointer = null; // {x, y, down} in canvas pixels

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
    e.preventDefault();
  }
  if (e.repeat) return;
  keys.add(k);
  initAudio();
  if (k === 'enter') {
    if (game.state === 'title' || game.state === 'finished') startCountdown();
  } else if (k === 'p' || k === 'escape') {
    if (game.state === 'race') game.state = 'paused';
    else if (game.state === 'paused') game.state = 'race';
  } else if (k === 'r') {
    if (['race', 'paused', 'finished'].includes(game.state)) startCountdown();
  } else if (k === 'm') {
    showBanner(toggleMute() ? 'SOUND OFF' : 'SOUND ON', '#a8d8ea', 1.2);
  } else if (k === ' ' || k === 'e') {
    if (game.state === 'race') useItem(game.player, world);
  }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  const rect = canvas.getBoundingClientRect();
  pointer = {
    x: (e.clientX - rect.left) / rect.width * 1280,
    y: (e.clientY - rect.top) / rect.height * 720,
    down: true,
  };
  if (game.state === 'title' || game.state === 'finished') startCountdown();
  else if (game.state === 'race' && e.button === 2) useItem(game.player, world);
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointer) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = (e.clientX - rect.left) / rect.width * 1280;
  pointer.y = (e.clientY - rect.top) / rect.height * 720;
});
addEventListener('pointerup', () => { if (pointer) pointer.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function playerControl() {
  let steer = 0;
  let throttle = 0;
  if (keys.has('a') || keys.has('arrowleft')) steer -= 1;
  if (keys.has('d') || keys.has('arrowright')) steer += 1;
  if (keys.has('w') || keys.has('arrowup')) throttle += 1;
  if (keys.has('s') || keys.has('arrowdown')) throttle -= 1;
  const drift = keys.has('shift');

  // Mouse takes over only when no driving keys are held.
  if (pointer && pointer.down && throttle === 0 && steer === 0) {
    const worldX = game.camera.x + (pointer.x - 640) / game.camera.zoom;
    const worldY = game.camera.y + (pointer.y - 360) / game.camera.zoom;
    const err = angleDelta(
      game.player.angle,
      Math.atan2(worldY - game.player.y, worldX - game.player.x),
    );
    steer = Math.max(-1, Math.min(1, err * 2.2));
    throttle = Math.abs(err) > 2.4 ? -0.6 : 1;
  }
  return { steer, throttle, drift };
}

// ---------------------------------------------------------------------------
// Simulation steps, one per state.
function stepRace(dt) {
  game.raceTime += dt;
  for (const kart of game.karts) {
    const control = kart.isPlayer
      ? playerControl()
      : aiControl(kart, world, dt);
    driveKart(kart, control, dt, world);
  }
  collideKarts(game.karts, world);
  updateItems(world, dt);
  for (const kart of game.karts) updateProgress(kart, game.raceTime);
  game.standings = rankKarts(game.karts);

  // Lap announcements for the player.
  const lap = game.player.lap;
  if (lap !== game.playerLapSeen && !game.player.finished) {
    game.playerLapSeen = lap;
    if (lap === TOTAL_LAPS) {
      showBanner('FINAL LAP!', '#ffd23c', 2.4);
      playSound('finalLap');
    } else if (lap > 1) {
      showBanner(`LAP ${lap}/${TOTAL_LAPS}`, '#ffffff', 1.8);
      playSound('lap');
    }
  }

  // Wrong-way nudge when driving against the circuit at speed.
  const p = game.player;
  if (Math.abs(p.speed) > 180 && p.onTrack) {
    const roadAngle = pointAt(p.sampleArc ?? 0).angle;
    const bannerFree = !game.banner || game.banner.until < game.time;
    if (Math.abs(angleDelta(p.angle, roadAngle)) > 2.5 && bannerFree) {
      showBanner('⚠ WRONG WAY!', '#ff3b30', 1.1);
    }
  }

  if (p.finished && game.state === 'race') {
    game.state = 'finished';
    playSound('fanfare');
    showBanner(
      p.position === 1 ? '🏆 YOU WIN!' : `FINISH ${ORDINALS[p.position - 1]}!`,
      p.position === 1 ? '#ffd23c' : '#ffffff',
      3,
    );
  }
}

function stepFinished(dt) {
  // Rivals keep racing behind the results card; confetti rains down.
  game.raceTime += dt;
  for (const kart of game.karts) {
    const control = kart.isPlayer
      ? { steer: 0, throttle: 0.35, drift: false }
      : aiControl(kart, world, dt);
    driveKart(kart, control, dt, world);
  }
  collideKarts(game.karts, world);
  updateItems(world, dt);
  for (const kart of game.karts) updateProgress(kart, game.raceTime);
  game.standings = rankKarts(game.karts);

  game.confettiTimer -= dt;
  if (game.confettiTimer <= 0) {
    game.confettiTimer = 0.22;
    const colours = ['#ff5a3c', '#ffd23c', '#35c4e8', '#57c84b', '#ff8fab'];
    world.burst(
      game.player.x + (Math.random() - 0.5) * 500,
      game.player.y - 160 - Math.random() * 120,
      colours[Math.floor(Math.random() * colours.length)],
      16, 150,
    );
  }
}

function stepCountdown(dt) {
  game.countdown -= dt;
  const stage = game.countdown > 2.6 ? 3
    : game.countdown > 1.6 ? 2
    : game.countdown > 0.6 ? 1 : 0;
  if (stage !== game.lastCountStage) {
    game.lastCountStage = stage;
    playSound(stage === 0 ? 'goBeep' : 'countBeep');
    if (stage === 0) {
      game.state = 'race';
      showBanner('GO! GO! GO!', '#57c84b', 1.4);
    }
  }
  // Karts tremble on the grid, engines revving.
  for (const kart of game.karts) kart.squash = Math.max(kart.squash, 0.12);
}

function updateParticles(dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const drag = Math.exp(-(p.drag || 1.5) * dt);
    p.vx *= drag;
    p.vy *= drag;
    if (p.gravity) p.vy += p.gravity * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

function updateCamera(dt) {
  const p = game.player;
  if (game.state === 'title') {
    // Slow orbit over the harbour straight behind the title card.
    const t = game.time * 0.05;
    game.camera.x = 1150 + Math.cos(t) * 520;
    game.camera.y = 1150 + Math.sin(t * 1.3) * 330;
    game.camera.zoom += (0.62 - game.camera.zoom) * dt;
    return;
  }
  // Chase with velocity look-ahead; pull back slightly while boosting.
  const ease = 1 - Math.exp(-4.2 * dt);
  game.camera.x += (p.x + p.vx * 0.34 - game.camera.x) * ease;
  game.camera.y += (p.y + p.vy * 0.34 - game.camera.y) * ease;
  const targetZoom = p.boostTime > 0
    ? 0.84
    : 0.94 - Math.min(0.08, Math.abs(p.speed) / 9000);
  game.camera.zoom += (targetZoom - game.camera.zoom) * (1 - Math.exp(-2 * dt));
}

// ---------------------------------------------------------------------------
// Screenshot poses: real game state arranged at a readable moment and
// held still so captures compose well. Only reachable via ?shot=.
function poseShot(name) {
  resetRace();
  const place = (kart, arc, lateral, lap, speed = 0) => {
    const spot = pointAt(arc, lateral);
    kart.x = spot.x;
    kart.y = spot.y;
    kart.angle = spot.angle;
    kart.vx = Math.cos(spot.angle) * speed;
    kart.vy = Math.sin(spot.angle) * speed;
    kart.speed = speed;
    kart.trackIndex = spot.index;
    kart.sampleArc = SAMPLES[spot.index].arc;
    kart.lapsCompleted = lap - 1;
    // Align prevArc so updateProgress sees position, not a line crossing.
    kart.prevArc = (((kart.sampleArc - START_ARC) % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
    updateProgress(kart, game.raceTime);
  };
  const settle = () => { game.standings = rankKarts(game.karts); };

  if (name === 'grid') {
    game.state = 'countdown';
    game.countdown = 2.1;
    game.raceTime = 0;
    const spot = pointAt(START_ARC - 170, 0);
    game.camera = { x: spot.x + 175, y: spot.y - 36, zoom: 0.94 };
  } else if (name === 'race') {
    game.state = 'race';
    game.raceTime = 24.6;
    const arcs = [3950, 4020, 3880, 3780, 4100, 3680, 3830, 3730];
    const lats = [24, -30, 52, -44, 8, -58, -6, 40];
    game.karts.forEach((kart, i) => place(kart, arcs[i], lats[i], 2, 430));
    game.player.item = 'flare';
    game.player.bestLap = 15.8;
    game.karts[4].boostTime = 1.2; // BRUNO surging ahead
    for (let i = 0; i < 16; i++) {
      const b = game.karts[4];
      game.particles.push({
        x: b.x - Math.cos(b.angle) * (36 + i * 5) + (Math.random() - 0.5) * 12,
        y: b.y - Math.sin(b.angle) * (36 + i * 5) + (Math.random() - 0.5) * 12,
        vx: 0, vy: 0, life: 0.9, maxLife: 0.9,
        size: 4 + Math.random() * 5,
        colour: i % 2 ? '#ffb400' : '#ff5a3c', drag: 1,
      });
    }
    game.karts[1].shieldTime = 6; // MARINA bubbled
    game.slicks.push({
      x: game.player.x + 185, y: game.player.y + 58,
      age: 3, owner: game.karts[2], wobble: 1,
    });
    const flareSpot = pointAt(3988, 0);
    game.flares.push({
      x: flareSpot.x, y: flareSpot.y, angle: flareSpot.angle,
      speed: 600, target: game.karts[1], owner: game.player, age: 1,
    });
    showBanner('LAP 2/3 — FLARE READY!', '#ff4d6d', 99);
    settle();
    snapCameraToPlayer(0.9);
    game.camera.x -= 60;
  } else if (name === 'drift') {
    game.state = 'race';
    game.raceTime = 36.2;
    const arcs = [2620, 2725, 2520, 2790, 2435, 2860, 2350, 2935];
    const lats = [18, -38, 52, 2, -58, 44, 26, -22];
    game.karts.forEach((kart, i) => place(kart, arcs[i], lats[i], 2, 455));
    const p = game.player;
    p.drifting = true;
    p.driftDir = 1;
    p.driftCharge = 1.62;
    p.driftTier = 2;
    p.angle += 0.52; // nose tucked into the slide
    p.item = 'boost';
    for (let i = 0; i < 26; i++) {
      p.skid.push({
        x: p.x - Math.cos(p.angle) * i * 15 + Math.sin(i * 0.24) * 12,
        y: p.y - Math.sin(p.angle) * i * 15 + i * 4.5,
        angle: p.angle - i * 0.016,
        life: 3,
      });
    }
    p.bestLap = 15.4;
    for (let i = 0; i < 20; i++) {
      game.particles.push({
        x: p.x - 34 + (Math.random() - 0.5) * 46,
        y: p.y + 16 + (Math.random() - 0.5) * 40,
        vx: -70 + (Math.random() - 0.5) * 70,
        vy: (Math.random() - 0.5) * 70,
        life: 0.8, maxLife: 0.8, size: 3 + Math.random() * 4.5,
        colour: i % 3 ? '#ff8a00' : 'rgba(240,238,230,0.55)', drag: 1.4,
      });
    }
    showBanner('DRIFT BOOST READY!', '#ff8a00', 99);
    settle();
    snapCameraToPlayer(0.95);
  } else if (name === 'finish') {
    game.state = 'finished';
    game.raceTime = 51.0;
    const arcs = [
      START_ARC + 210, START_ARC + 60, START_ARC - 90, START_ARC - 260,
      START_ARC - 430, START_ARC - 610, START_ARC - 790, START_ARC - 960,
    ];
    const lats = [0, -44, 40, -20, 52, -52, 16, -8];
    game.karts.forEach((kart, i) => place(kart, arcs[i], lats[i], 3, 380));
    game.player.finished = true;
    game.player.finishTime = 47.8;
    game.player.bestLap = 15.1;
    game.karts[1].finished = true;
    game.karts[1].finishTime = 49.3;
    game.karts[1].bestLap = 15.6;
    game.karts[2].finished = true;
    game.karts[2].finishTime = 50.1;
    for (let i = 0; i < 130; i++) {
      game.particles.push({
        x: game.player.x + (Math.random() - 0.5) * 900,
        y: game.player.y - 260 + Math.random() * 420,
        vx: (Math.random() - 0.5) * 70,
        vy: 30 + Math.random() * 70,
        life: 2.4, maxLife: 2.4, size: 3.5 + Math.random() * 4.5,
        colour: ['#ff5a3c', '#ffd23c', '#35c4e8', '#57c84b', '#ff8fab'][i % 5],
        drag: 0.4,
      });
    }
    settle();
    const spot = pointAt(START_ARC + 60, 0);
    game.camera = { x: spot.x, y: spot.y - 40, zoom: 0.9 };
  }
}

// ---------------------------------------------------------------------------
// Frame loop with clamped delta so tab-switches never teleport the race.
let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  game.time += dt;

  if (!shotMode) {
    if (game.state === 'countdown') stepCountdown(dt);
    else if (game.state === 'race') stepRace(dt);
    else if (game.state === 'finished') stepFinished(dt);
    updateCamera(dt);
  }
  updateParticles(shotMode ? dt * 0.12 : dt);
  updateEngine(
    game.player ? game.player.speed : 0,
    game.state === 'race' || game.state === 'countdown',
    Boolean(game.player && game.player.boostTime > 0),
  );

  drawWorld(ctx, game, game.camera, game.time);
  if (game.state === 'title') {
    drawTitle(ctx, game);
  } else {
    drawHud(ctx, game);
    if (game.state === 'countdown') drawCountdown(ctx, game);
    if (game.state === 'paused') drawPause(ctx);
    if (game.state === 'finished') drawResults(ctx, game);
  }
}

resetRace();
if (shotMode) poseShot(shotMode);
requestAnimationFrame(frame);
