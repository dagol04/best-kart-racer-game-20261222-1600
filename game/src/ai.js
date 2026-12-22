// ai.js — rival drivers. Each one chases a look-ahead point on the racing
// line (with a personal lateral offset that wanders), brakes for the bend
// it can see coming, drifts the hairpins, uses its items, and rubber-bands
// just enough that the pack stays a race instead of a parade.

import { pointAt, SAMPLES } from './track.js';
import { headingError } from './physics.js';
import { useItem } from './items.js';

export function aiControl(kart, world, dt, raceTime) {
  const speed = Math.abs(kart.speed);
  // Look further ahead the faster we go; offset wanders so lines differ.
  const lookAhead = 130 + speed * 0.42;
  kart.aiWobble += dt * 0.24;
  const lateral = kart.aiOffset + Math.sin(kart.aiWobble) * 34;
  const arc = (kart.sampleArc ?? 0) + lookAhead;
  const target = pointAt(arc, Math.max(-62, Math.min(62, lateral)));

  // A kart right in front? Swing out to pass instead of rear-ending it.
  let avoid = 0;
  for (const other of world.karts) {
    if (other === kart) continue;
    const dx = other.x - kart.x, dy = other.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 10 && ahead < 120 && Math.abs(side) < 46) avoid = side > 0 ? -1 : 1;
  }

  const err = headingError(kart, target.x, target.y) + avoid * 0.42;
  const steer = Math.max(-1, Math.min(1, err * 2.6));

  // Brake for curvature ahead; nerve decides how brave that braking is.
  const bend = SAMPLES[kart.trackIndex]?.bend ?? 0;
  let targetSpeed = 468 * kart.def.pace * kart.aiSkill;
  if (bend > 0.55) targetSpeed *= Math.max(0.52, 1.18 - bend * 0.52 * (2 - kart.def.nerve));

  // Mild rubber-banding around the player: catch up a touch when far behind,
  // ease off a touch when running away. Never enough to feel rigged.
  const gap = kart.progress - world.player.progress;
  if (gap < -900) targetSpeed *= 1.055;
  else if (gap > 1100) targetSpeed *= 0.955;

  let throttle = 1;
  if (speed > targetSpeed + 26) throttle = bend > 0.8 ? -0.55 : 0;
  if (Math.abs(err) > 1.15 && speed > 260) throttle = -0.4; // badly sideways: gather it up

  // Drift the tight ones when carrying speed, like a player would.
  const drift = bend > 0.95 && speed > 330 && Math.abs(steer) > 0.55;

  // Item use: shields early, boosts on straights, slicks when tailed,
  // flares when someone is in range ahead.
  kart.aiItemTimer -= dt;
  if (kart.item && kart.aiItemTimer <= 0 && kart.spinTime <= 0) {
    const use =
      kart.item === 'shield' ||
      (kart.item === 'boost' && bend < 0.5) ||
      (kart.item === 'slick' && world.karts.some((k) => k !== kart && kart.progress - k.progress > 0 && kart.progress - k.progress < 420)) ||
      (kart.item === 'flare' && world.karts.some((k) => k !== kart && k.progress > kart.progress && k.progress - kart.progress < 1500));
    if (use) {
      useItem(kart, world);
      kart.aiItemTimer = 3.5 + Math.random() * 4;
    } else {
      kart.aiItemTimer = 0.8;
    }
  }
  void raceTime;
  return { steer, throttle, drift };
}
