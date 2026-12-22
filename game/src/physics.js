// physics.js — arcade kart handling: throttle, steering, drift-with-intent,
// boost tiers, off-track drag, boost pads and kart-to-kart bumps.
// A kart's velocity is split into forward/lateral parts relative to its nose;
// grip kills the lateral part, drifting deliberately keeps some of it.

import { angleDelta } from './track.js';

export const BASE_TOP_SPEED = 468;   // world units per second
const BOOST_TOP_SPEED = 655;
const ACCEL = 330;
const BRAKE = 560;
const REVERSE_TOP = 150;

export function driveKart(kart, control, dt, world) {
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let forward = kart.vx * fx + kart.vy * fy;
  let lateral = -kart.vx * fy + kart.vy * fx;

  // --- timers -------------------------------------------------------------
  kart.boostTime = Math.max(0, kart.boostTime - dt);
  kart.shieldTime = Math.max(0, kart.shieldTime - dt);
  kart.invulnTime = Math.max(0, kart.invulnTime - dt);
  kart.squash = Math.max(0, kart.squash - dt * 2.4);

  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.angle += dt * 11 * (kart.spinTime > 0.45 ? 1 : 0.45); // one full spin, easing out
    forward *= Math.max(0, 1 - 3.2 * dt);
    lateral *= Math.max(0, 1 - 3.2 * dt);
    kart.drifting = false;
    kart.driftCharge = 0;
    writeVelocity(kart, fx, fy, forward, lateral);
    integrate(kart, dt);
    return;
  }

  // --- surface ------------------------------------------------------------
  const offRoad = !kart.onTrack;
  const onDirt = kart.onShortcut;
  let topSpeed = BASE_TOP_SPEED * kart.def.pace;
  if (kart.boostTime > 0) topSpeed = BOOST_TOP_SPEED;
  else if (offRoad) topSpeed *= 0.42;          // sand and grass bog you down
  else if (onDirt) topSpeed *= 0.82;           // the shortcut is bumpy

  // --- throttle -----------------------------------------------------------
  if (control.throttle > 0) {
    const surge = kart.boostTime > 0 ? 620 : ACCEL;
    forward += surge * control.throttle * dt * (forward < topSpeed ? 1 : 0.15);
  } else if (control.throttle < 0) {
    if (forward > 24) forward -= BRAKE * dt;
    else forward = Math.max(-REVERSE_TOP, forward - ACCEL * 0.7 * dt);
  }
  // Rolling drag toward the surface's top speed (soft cap, boost decays).
  const dragRate = forward > topSpeed ? 1.15 : 0.22;
  forward -= (forward - Math.min(forward, topSpeed)) * Math.min(1, dragRate * dt * 2);
  if (control.throttle === 0) forward *= Math.max(0, 1 - 0.55 * dt);
  if (offRoad && kart.boostTime <= 0) forward *= Math.max(0, 1 - 0.9 * dt);

  // --- steering & drift ---------------------------------------------------
  const speedFactor = Math.min(1, Math.abs(forward) / 210);
  const wantDrift = control.drift && Math.abs(forward) > 240 && control.steer !== 0;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = Math.sign(control.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!control.drift || Math.abs(forward) < 150) {
      releaseDrift(kart, world);
    } else {
      // Steering into the slide tightens it, steering out widens the arc —
      // that choice is the skill. Charge builds toward two boost tiers.
      const into = control.steer * kart.driftDir;
      const turn = kart.driftDir * (1.55 + into * 0.75) * kart.def.grip;
      kart.angle += turn * dt * (0.55 + 0.45 * speedFactor);
      kart.driftCharge += dt * (into > 0 ? 1.25 : 0.85);
      kart.driftTier = kart.driftCharge > 1.5 ? 2 : kart.driftCharge > 0.65 ? 1 : 0;
      forward *= Math.max(0, 1 - 0.12 * dt);
      spawnDriftFx(kart, world, dt);
    }
  }
  if (!kart.drifting) {
    const turnRate = 2.55 * kart.def.grip * (0.35 + 0.65 * speedFactor);
    kart.angle += control.steer * turnRate * dt * (forward < 0 ? -1 : 1);
  }
  kart.steerVis += ((control.steer || 0) - kart.steerVis) * Math.min(1, dt * 10);

  // --- grip: kill sideways slide (less while drifting) --------------------
  const grip = kart.drifting ? 2.1 : (offRoad ? 4.2 : 8.5);
  lateral *= Math.exp(-grip * dt);
  if (kart.drifting) lateral += kart.driftDir * 300 * dt; // the slide itself

  writeVelocity(kart, Math.cos(kart.angle), Math.sin(kart.angle), forward, lateral);
  integrate(kart, dt);
  kart.speed = forward;
  kart.wheelSpin += forward * dt * 0.09;

  // Boost flame trail: orange sparks streaming off the exhausts.
  if (kart.boostTime > 0 && Math.random() < 0.92) {
    world.particles.push({
      x: kart.x - Math.cos(kart.angle) * 34 + (Math.random() - 0.5) * 14,
      y: kart.y - Math.sin(kart.angle) * 34 + (Math.random() - 0.5) * 14,
      vx: -kart.vx * 0.22 + (Math.random() - 0.5) * 60,
      vy: -kart.vy * 0.22 + (Math.random() - 0.5) * 60,
      life: 0.42, maxLife: 0.42, size: 4 + Math.random() * 6,
      colour: Math.random() < 0.5 ? '#ffb400' : '#ff5a3c', drag: 1.8,
    });
  }

  // --- boost pads ---------------------------------------------------------
  for (const pad of world.pads) {
    if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < pad.r && kart.boostTime < 0.55) {
      kart.boostTime = 1.05;
      world.burst(kart.x, kart.y, '#37e0c8', 18, 220);
      if (kart.isPlayer) { world.sound('pad'); world.banner('BOOST PAD!', '#37e0c8'); }
    }
  }

  // Skid marks while drifting or sliding hard.
  if (kart.drifting || Math.abs(lateral) > 150) {
    kart.skid.push({ x: kart.x, y: kart.y, angle: kart.angle, life: 3.2 });
    if (kart.skid.length > 90) kart.skid.shift();
  }
  for (const mark of kart.skid) mark.life -= dt;
  kart.skid = kart.skid.filter((m) => m.life > 0);
}

function writeVelocity(kart, fx, fy, forward, lateral) {
  kart.vx = fx * forward - fy * lateral;
  kart.vy = fy * forward + fx * lateral;
  kart.speed = forward;
}

function integrate(kart, dt) {
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  // Keep everyone on the island.
  kart.x = Math.max(36, Math.min(2764, kart.x));
  kart.y = Math.max(36, Math.min(1684, kart.y));
}

function releaseDrift(kart, world) {
  const tier = kart.driftTier;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  if (tier > 0) {
    kart.boostTime = Math.max(kart.boostTime, tier === 2 ? 1.35 : 0.7);
    world.burst(kart.x, kart.y, tier === 2 ? '#ff8a00' : '#35c4e8', 24, 240);
    if (kart.isPlayer) {
      world.sound('driftBoost');
      world.banner(tier === 2 ? 'ORANGE DRIFT BOOST!' : 'DRIFT BOOST!', tier === 2 ? '#ff8a00' : '#35c4e8');
    }
  }
}

function spawnDriftFx(kart, world, dt) {
  const backX = kart.x - Math.cos(kart.angle) * 20;
  const backY = kart.y - Math.sin(kart.angle) * 20;
  const sparkColour = kart.driftTier === 2 ? '#ff8a00' : kart.driftTier === 1 ? '#35c4e8' : '#e8e2d4';
  if (Math.random() < 0.9) {
    world.particles.push({
      x: backX + (Math.random() - 0.5) * 22, y: backY + (Math.random() - 0.5) * 22,
      vx: -kart.vx * 0.14 + (Math.random() - 0.5) * 70,
      vy: -kart.vy * 0.14 + (Math.random() - 0.5) * 70,
      life: 0.5, maxLife: 0.5, size: 4 + Math.random() * 6, colour: sparkColour, drag: 1.6,
    });
  }
  if (Math.random() < 0.55) { // tyre smoke
    world.particles.push({
      x: backX, y: backY, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
      life: 0.85, maxLife: 0.85, size: 9 + Math.random() * 9, colour: 'rgba(240,238,230,0.5)', drag: 1.2,
    });
  }
  if (kart.isPlayer && Math.random() < dt * 7) world.sound('skid');
}

// Kart-to-kart bumps: soft circle push-apart with a little speed exchange,
// so barging through the pack costs both of you momentum.
export function collideKarts(karts, world) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = 44;
      if (d === 0 || d >= minD) continue;
      const push = (minD - d) / 2;
      const nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.42;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if ((a.isPlayer || b.isPlayer) && -rel > 130) world.sound('bump');
        world.burst((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffffff', 6, 120);
      }
    }
  }
}

// Heading error helper shared with the AI.
export function headingError(kart, targetX, targetY) {
  return angleDelta(kart.angle, Math.atan2(targetY - kart.y, targetX - kart.x));
}
