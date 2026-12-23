// track.js — geometry of the Sunset Harbor circuit.
// A closed Catmull-Rom centreline is sampled once at load; every other
// module asks this one where the road is, how far along it a kart sits,
// where the item crates and boost pads live, and where the scenery goes.
// Rendering never computes geometry of its own, it only paints these facts.

export const WORLD = { w: 2800, h: 1720 };   // island size in world units
export const TRACK_HALF_WIDTH = 96;          // asphalt extends this far each side
export const SHORTCUT_HALF_WIDTH = 46;       // the dirt cut is far tighter
export const TOTAL_LAPS = 3;

// Centreline control points, clockwise starting on the harbour straight:
// long straight, fast right sweeper, lighthouse hairpin, dock climb, then
// the twisty palm-grove section that brings you home.
const CONTROL_POINTS = [
  [430, 1440], [1080, 1440], [1680, 1400], [2160, 1260],
  [2400, 980], [2290, 690], [1960, 560], [2070, 300],
  [1760, 175], [1270, 265], [960, 150], [565, 245],
  [365, 525], [625, 765], [525, 1060], [305, 1265],
];

// The shortcut: a dirt track through the palms that skips the whole
// north-west loop. It leaves the road just past the dock climb and rejoins
// before the palm-grove esses. Narrow and bumpy, with a boost pad midway.
const SHORTCUT_POINTS = [
  [1245, 272], [1085, 335], [860, 430], [620, 520], [392, 585],
];
export const SHORTCUT = SHORTCUT_POINTS;

// Signed smallest rotation from angle a to angle b, in (-PI, PI].
export function angleDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// One Catmull-Rom segment between p1 and p2, shaped by neighbours p0/p3.
function splinePoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);
  return [axis(p0[0], p1[0], p2[0], p3[0]), axis(p0[1], p1[1], p2[1], p3[1])];
}

// Build the sampled centreline: points every ~10 units, each carrying its
// arc length from sample 0, its unit tangent, heading, and a "bend" score
// describing how sharply the road turns over the next stretch (the AI
// brakes from that score, nothing else reads it).
function buildCentreline() {
  const pts = CONTROL_POINTS;
  const dense = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i + pts.length - 1) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let s = 0; s < 60; s++) dense.push(splinePoint(p0, p1, p2, p3, s / 60));
  }

  const samples = [];
  let sinceLast = 0;
  let prev = dense[dense.length - 1];
  for (const p of dense) {
    sinceLast += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
    if (samples.length === 0 || sinceLast >= 10) {
      samples.push({ x: p[0], y: p[1], arc: 0, tx: 1, ty: 0, angle: 0, bend: 0 });
      sinceLast = 0;
    }
  }

  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const here = samples[i];
    const next = samples[(i + 1) % samples.length];
    here.arc = length;
    const dx = next.x - here.x;
    const dy = next.y - here.y;
    length += Math.hypot(dx, dy);
    const m = Math.hypot(dx, dy) || 1;
    here.tx = dx / m;
    here.ty = dy / m;
    here.angle = Math.atan2(here.ty, here.tx);
  }

  for (let i = 0; i < samples.length; i++) {
    let bend = 0;
    for (let k = 4; k <= 22; k += 3) {
      const a = samples[(i + k) % samples.length].angle;
      const b = samples[(i + k + 3) % samples.length].angle;
      bend += Math.abs(angleDelta(a, b));
    }
    samples[i].bend = bend;
  }
  return { samples, length };
}

const centre = buildCentreline();
export const SAMPLES = centre.samples;
export const TRACK_LENGTH = centre.length;

// Start/finish line: on the harbour straight, 520 units past sample 0.
export const START_ARC = 520;

// Sample at a given arc distance (wraps around the lap), via binary search.
export function sampleAtArc(arc) {
  const wrapped = ((arc % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  let lo = 0;
  let hi = SAMPLES.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (SAMPLES[mid].arc <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  return { sample: SAMPLES[lo], index: lo };
}

// World position at an arc distance, shifted sideways by `lateral`
// (positive = left of the direction of travel).
export function pointAt(arc, lateral = 0) {
  const { sample, index } = sampleAtArc(arc);
  return {
    x: sample.x - sample.ty * lateral,
    y: sample.y + sample.tx * lateral,
    angle: sample.angle,
    index,
    bend: sample.bend,
  };
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// How far a point sits from the dirt shortcut's centre polyline.
export function distanceToShortcut(x, y) {
  let best = Infinity;
  for (let i = 0; i < SHORTCUT_POINTS.length - 1; i++) {
    const [ax, ay] = SHORTCUT_POINTS[i];
    const [bx, by] = SHORTCUT_POINTS[i + 1];
    best = Math.min(best, distanceToSegment(x, y, ax, ay, bx, by));
  }
  return best;
}

function nearestSampleAnywhere(x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < SAMPLES.length; i++) {
    const d = (SAMPLES[i].x - x) ** 2 + (SAMPLES[i].y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// Arc window the shortcut spans, used to let progress jump while on it.
export const SHORTCUT_ARC_FROM = SAMPLES[nearestSampleAnywhere(1245, 272)].arc;
export const SHORTCUT_ARC_TO = SAMPLES[nearestSampleAnywhere(392, 585)].arc;

// Refresh a kart's nearest-centreline bookkeeping. Normally we only search
// a window around its last index, so cutting across the infield can never
// teleport its progress. On the dirt shortcut the search widens to the
// shortcut's whole arc window — running ahead there is the time it saves.
export function updateTrackIndex(kart) {
  const n = SAMPLES.length;
  const onCut = distanceToShortcut(kart.x, kart.y) < SHORTCUT_HALF_WIDTH + 14;
  let best = kart.trackIndex;
  let bestD = Infinity;
  const span = 46;
  const count = onCut ? n : span * 2 + 1;
  const start = onCut ? 0 : kart.trackIndex - span;
  for (let k = 0; k < count; k++) {
    const i = (((start + k) % n) + n) % n;
    const s = SAMPLES[i];
    if (onCut && (s.arc < SHORTCUT_ARC_FROM - 60 || s.arc > SHORTCUT_ARC_TO + 60)) continue;
    const d = (s.x - kart.x) ** 2 + (s.y - kart.y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  kart.trackIndex = best;
  kart.distToCentre = Math.sqrt(bestD);
  kart.onShortcut = onCut;
  kart.onTrack = onCut || kart.distToCentre <= TRACK_HALF_WIDTH;
  return SAMPLES[best];
}

// Golden item crates in rows of three across the road. The first row sits
// just past the start line so the grid shot shows what you are racing for;
// one brave crate waits halfway down the shortcut.
const ITEM_ROW_ARCS = [START_ARC + 330, 1500, 2650, 3850, 5050, 5600];
export function makeItemBoxes() {
  const boxes = [];
  for (const arc of ITEM_ROW_ARCS) {
    for (const lateral of [-58, 0, 58]) {
      const p = pointAt(arc, lateral);
      boxes.push({ x: p.x, y: p.y, arc, active: true, respawn: 0, spin: Math.random() * 6 });
    }
  }
  boxes.push({ x: 860, y: 430, arc: -1, active: true, respawn: 0, spin: 1 });
  return boxes;
}

// Teal boost pads: one rewards the shortcut, one sits on the lighthouse
// hairpin exit, one on the harbour straight.
export function makeBoostPads() {
  const hairpin = pointAt(2780, 30);
  const straight = pointAt(START_ARC + 1050, -40);
  return [
    { x: 735, y: 478, angle: Math.atan2(520 - 430, 620 - 860), r: 44 },
    { x: hairpin.x, y: hairpin.y, angle: hairpin.angle, r: 46 },
    { x: straight.x, y: straight.y, angle: straight.angle, r: 46 },
  ];
}

// Scenery placement, seeded so the island looks identical every load:
// palms, rocks, harbour crates, flowers and channel buoys, all kept clear
// of the asphalt and the shortcut.
export function scatterDecorations() {
  let seed = 20261223;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const clearOfRoad = (x, y, margin) => {
    for (let i = 0; i < SAMPLES.length; i += 3) {
      const s = SAMPLES[i];
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < (TRACK_HALF_WIDTH + margin) ** 2) return false;
    }
    return distanceToShortcut(x, y) > SHORTCUT_HALF_WIDTH + margin * 0.7;
  };
  const scatter = (count, margin, make) => {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < 6000) {
      const x = 100 + rand() * (WORLD.w - 200);
      const y = 80 + rand() * (WORLD.h - 160);
      if (clearOfRoad(x, y, margin)) out.push(make(x, y));
    }
    return out;
  };
  const palms = scatter(90, 55, (x, y) => ({ x, y, s: 0.8 + rand() * 0.7, lean: rand() * 6.28 }));
  const rocks = scatter(46, 34, (x, y) => ({ x, y, s: 0.6 + rand() * 1.3, rot: rand() * 6.28 }));
  const crates = scatter(26, 40, (x, y) => ({ x, y, rot: rand() * 6.28 }));
  const flowers = scatter(160, 16, (x, y) => ({ x, y, hue: Math.floor(rand() * 4) }));
  const buoys = [];
  for (let i = 0; i < 26; i++) {
    const west = rand() < 0.5;
    buoys.push({
      x: west ? 40 + rand() * 90 : WORLD.w - 130 + rand() * 90,
      y: 60 + rand() * (WORLD.h - 120),
      phase: rand() * 6.28,
    });
  }
  return { palms, rocks, crates, buoys, flowers };
}
