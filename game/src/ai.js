// ai.js — the seven rival drivers.
// Each chases a look-ahead point on the racing line with a personal,
// slowly wandering lateral offset, brakes for the bend it can see coming,
// drifts the hairpins, spends its items sensibly, and rubber-bands just
// enough that the pack stays a race instead of becoming a parade.

import { pointAt, SAMPLES } from './track.js';
import { headingError } from './physics.js';
import { useItem } from './items.js';

export function aiControl(kart, world, dt) {
  const speed = Math.abs(kart.speed);

  // Aim further ahead the faster we travel; the lateral offset wanders so
  // no two rivals trace the same line lap after lap.
  kart.aiWobble += dt * 0.24;
  const lateral = kart.aiOffset + Math.sin(kart.aiWobble) * 34;
  const target = pointAt(
    (kart.sampleArc ?? 0) + 130 + speed * 0.42,
    Math.max(-62, Math.min(62, lateral)),
  );

  // Someone directly ahead? Swing out to pass rather than rear-end them.
  let avoid = 0;
  const cosA = Math.cos(kart.angle);
  const sinA = Math.sin(kart.angle);
  for (const other of world.karts) {
    if (other === kart) continue;
    const dx = other.x - kart.x;
    const dy = other.y - kart.y;
    const ahead = dx * cosA + dy * sinA;
    const side = -dx * sinA + dy * cosA;
    if (ahead > 10 && ahead < 120 && Math.abs(side) < 46) {
      avoid = side > 0 ? -1 : 1;
    }
  }

  const err = headingError(kart, target.x, target.y) + avoid * 0.42;
  const steer = Math.max(-1, Math.min(1, err * 2.6));

  // Corner speed from the bend score ahead; nerve decides bravery.
  const bend = SAMPLES[kart.trackIndex]?.bend ?? 0;
  let targetSpeed = 468 * kart.def.pace * kart.aiSkill;
  if (bend > 0.55) {
    targetSpeed *= Math.max(0.52, 1.18 - bend * 0.52 * (2 - kart.def.nerve));
  }

  // Gentle rubber-banding around the player: a touch quicker when far
  // behind, a touch calmer when running away. Never enough to feel rigged.
  const gap = kart.progress - world.player.progress;
  if (gap < -900) targetSpeed *= 1.055;
  else if (gap > 1100) targetSpeed *= 0.955;

  let throttle = 1;
  if (speed > targetSpeed + 26) throttle = bend > 0.8 ? -0.55 : 0;
  if (Math.abs(err) > 1.15 && speed > 260) throttle = -0.4; // gather it up

  // Drift the tight corners when carrying speed, like a player would.
  const drift = bend > 0.95 && speed > 330 && Math.abs(steer) > 0.55;

  // Item sense: shield early, boost on straights, slick when tailed,
  // flare when a target is in range ahead.
  kart.aiItemTimer -= dt;
  if (kart.item && kart.aiItemTimer <= 0 && kart.spinTime <= 0) {
    const tailed = world.karts.some((k) =>
      k !== kart && kart.progress - k.progress > 0 && kart.progress - k.progress < 420);
    const targetAhead = world.karts.some((k) =>
      k !== kart && k.progress > kart.progress && k.progress - kart.progress < 1500);
    const use =
      kart.item === 'shield' ||
      (kart.item === 'boost' && bend < 0.5) ||
      (kart.item === 'slick' && tailed) ||
      (kart.item === 'flare' && targetAhead);
    if (use) {
      useItem(kart, world);
      kart.aiItemTimer = 3.5 + Math.random() * 4;
    } else {
      kart.aiItemTimer = 0.8; // check again shortly
    }
  }

  return { steer, throttle, drift };
}
