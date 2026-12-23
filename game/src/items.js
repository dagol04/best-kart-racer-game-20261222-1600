// items.js — the golden-crate lottery and everything it can hand you.
//   boost   Sunburst Boost — a flame-tailed surge of speed
//   shield  Tide Shield    — a bubble that absorbs exactly one hit
//   slick   Kelp Slick     — dropped behind you; spins whoever touches it
//   flare   Harbour Flare  — a homing firework that hunts the kart ahead
// The odds bend toward whoever is losing, so comebacks are always on.

export const ITEM_DEFS = {
  boost:  { label: 'SUNBURST BOOST', short: 'BOOST',  colour: '#ff8a00' },
  shield: { label: 'TIDE SHIELD',    short: 'SHIELD', colour: '#35c4e8' },
  slick:  { label: 'KELP SLICK',     short: 'SLICK',  colour: '#57c84b' },
  flare:  { label: 'HARBOUR FLARE',  short: 'FLARE',  colour: '#ff4d6d' },
};

// Weighted roll by race position (1st..8th): leaders mostly draw defence,
// tail-enders draw the big comeback tools.
const ODDS = [
  // boost shield slick flare
  [0.18, 0.34, 0.42, 0.06], // 1st — protect the lead
  [0.30, 0.26, 0.30, 0.14],
  [0.36, 0.20, 0.24, 0.20],
  [0.40, 0.16, 0.18, 0.26],
  [0.42, 0.12, 0.14, 0.32],
  [0.44, 0.10, 0.10, 0.36],
  [0.46, 0.08, 0.08, 0.38],
  [0.48, 0.06, 0.06, 0.40], // 8th — everything to play for
];
const ITEM_KEYS = ['boost', 'shield', 'slick', 'flare'];

export function rollItem(position) {
  const weights = ODDS[Math.max(0, Math.min(7, position - 1))];
  let r = Math.random();
  for (let i = 0; i < ITEM_KEYS.length; i++) {
    r -= weights[i];
    if (r <= 0) return ITEM_KEYS[i];
  }
  return 'boost';
}

// Fire the kart's held item into the world. `world` carries the live
// arrays (slicks, flares, particles) plus sound/banner callbacks.
export function useItem(kart, world) {
  if (!kart.item || kart.spinTime > 0) return false;
  const item = kart.item;
  kart.item = null;

  if (item === 'boost') {
    kart.boostTime = Math.max(kart.boostTime, 1.6);
    world.burst(kart.x, kart.y, '#ffb400', 22, 190);
    world.sound('boost');
    if (kart.isPlayer) world.banner('SUNBURST BOOST!', '#ffb400');
  } else if (item === 'shield') {
    kart.shieldTime = 9;
    world.sound('shield');
    if (kart.isPlayer) world.banner('TIDE SHIELD UP', '#35c4e8');
  } else if (item === 'slick') {
    world.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 46,
      y: kart.y - Math.sin(kart.angle) * 46,
      age: 0,
      owner: kart,
      wobble: Math.random() * 6,
    });
    world.sound('drop');
    if (kart.isPlayer) world.banner('KELP SLICK DROPPED', '#57c84b');
  } else if (item === 'flare') {
    // Hunt the nearest kart ahead in the standings; fly straight if none.
    const target = world.karts
      .filter((k) => k !== kart && !k.finished && k.progress > kart.progress)
      .sort((a, b) => a.progress - b.progress)[0] ?? null;
    world.flares.push({
      x: kart.x + Math.cos(kart.angle) * 34,
      y: kart.y + Math.sin(kart.angle) * 34,
      angle: kart.angle,
      speed: 430,
      target,
      owner: kart,
      age: 0,
    });
    world.sound('flare');
    if (kart.isPlayer) {
      world.banner(target ? `FLARE AWAY — ${target.name}!` : 'FLARE AWAY!', '#ff4d6d');
    }
  }
  return true;
}

// A hit spins a kart exactly once. A shield eats it instead, and brief
// invulnerability afterwards stops a pile-up from chain-stunning anyone.
export function hitKart(kart, world, cause) {
  if (kart.spinTime > 0 || kart.invulnTime > 0 || kart.finished) return false;

  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    kart.invulnTime = 1.2;
    world.burst(kart.x, kart.y, '#35c4e8', 26, 230);
    world.sound('shieldPop');
    if (kart.isPlayer) world.banner('SHIELD SAVED YOU!', '#35c4e8');
    return true;
  }

  kart.spinTime = 0.95;
  kart.invulnTime = 2.0;
  kart.boostTime = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  kart.squash = 1;
  world.burst(kart.x, kart.y, '#ffffff', 20, 200);
  world.burst(kart.x, kart.y, kart.colour, 16, 160);
  world.sound('hit');
  if (kart.isPlayer) {
    world.banner(cause === 'slick' ? 'SLICKED! SPIN OUT!' : 'FLARE HIT! SPIN OUT!', '#ff4d6d');
  } else if (world.player &&
      Math.hypot(kart.x - world.player.x, kart.y - world.player.y) < 700) {
    world.banner(`${kart.name} SPINS OUT!`, '#ffd23c');
  }
  return true;
}

// Advance crates, slicks and flares; resolve pickups and hits.
export function updateItems(world, dt) {
  // Crates: spin, respawn, and hand a rolling lottery to whoever touches.
  for (const box of world.boxes) {
    box.spin += dt * 2.4;
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of world.karts) {
      if (kart.item || kart.itemRoll > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
        box.active = false;
        box.respawn = 6;
        kart.itemRoll = 0.85; // the lottery spins before it settles
        kart.pendingItem = rollItem(kart.position);
        world.burst(box.x, box.y, '#ffd23c', 16, 170);
        if (kart.isPlayer) world.sound('pickup');
        break;
      }
    }
  }
  for (const kart of world.karts) {
    if (kart.itemRoll > 0) {
      kart.itemRoll -= dt;
      if (kart.itemRoll <= 0) {
        kart.item = kart.pendingItem;
        if (kart.isPlayer) {
          world.banner(`${ITEM_DEFS[kart.item].label}!  [SPACE]`, ITEM_DEFS[kart.item].colour);
          world.sound('itemReady');
        }
      }
    }
  }

  // Slicks: a short grace period lets the dropper escape their own trap.
  for (const slick of world.slicks) {
    slick.age += dt;
    if (slick.age < 0.7) continue;
    for (const kart of world.karts) {
      if (Math.hypot(kart.x - slick.x, kart.y - slick.y) < 34) {
        if (hitKart(kart, world, 'slick')) slick.age = 999;
      }
    }
  }
  world.slicks = world.slicks.filter((s) => s.age < 26);

  // Flares: accelerate, steer toward their target, burst on contact.
  for (const flare of world.flares) {
    flare.age += dt;
    flare.speed = Math.min(760, flare.speed + 620 * dt);
    if (flare.target && !flare.target.finished) {
      const want = Math.atan2(flare.target.y - flare.y, flare.target.x - flare.x);
      let d = want - flare.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      flare.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, d));
    }
    flare.x += Math.cos(flare.angle) * flare.speed * dt;
    flare.y += Math.sin(flare.angle) * flare.speed * dt;
    if (Math.random() < 0.85) {
      world.particles.push({
        x: flare.x, y: flare.y,
        vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
        life: 0.4, maxLife: 0.4, size: 5 + Math.random() * 5,
        colour: '#ff8fab', drag: 2,
      });
    }
    for (const kart of world.karts) {
      if (kart === flare.owner && flare.age < 0.5) continue;
      if (Math.hypot(kart.x - flare.x, kart.y - flare.y) < 36) {
        hitKart(kart, world, 'flare');
        flare.age = 999;
        break;
      }
    }
  }
  world.flares = world.flares.filter((f) => f.age < 7);
}
