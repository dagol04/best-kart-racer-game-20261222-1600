// track.js — the Sunset Harbor circuit: centreline spline, samples, the dirt
// shortcut, item-box rows, boost pads and off-track decoration placement.
// Everything geometric about the course lives here; rendering only paints it.

export const WORLD = { w: 2800, h: 1720 };
export const TRACK_HALF_WIDTH = 96;      // asphalt half-width in world units
export const SHORTCUT_HALF_WIDTH = 46;   // the dirt cut is much narrower
export const TOTAL_LAPS = 3;

// Control points of the closed centreline, clockwise from the start straight.
// The course: a long harbour straight, a fast right sweeper, a lighthouse
// hairpin, a climb past the docks, then a twisty palm-grove section home.
const CONTROL_POINTS = [
  [430, 1440], [1080, 1440], [1680, 1400], [2160, 1260],
  [2400, 980], [2290, 690], [1960, 560], [2070, 300],
  [1760, 175], [1270, 265], [960, 150], [565, 245],
  [365, 525], [625, 765], [525, 1060], [305, 1265],
];

// The shortcut: a dirt track through the palm grove that cuts the whole
// north-west loop, entered just past the dock climb and rejoining before the
// palm-grove esses. Narrow, bumpy and slow unless you hit its boost pad.
const SHORTCUT_POINTS = [
  [1245, 272], [1085, 335], [860, 430], [620, 520], [392, 585],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline into evenly spaced points with tangents + arc length.
function buildCentreline() {
  const pts = CONTROL_POINTS;
  const raw = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let s = 0; s < 60; s++) raw.push(catmullRom(p0, p1, p2, p3, s / 60));
  }
  // Resample at ~10-unit spacing so nearest-sample searches stay cheap.
  const samples = [];
  let acc = 0, prev = raw[raw.length - 1];
  for (const p of raw) {
    acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
    if (acc >= 10 || samples.length === 0) { samples.push({ x: p[0], y: p[1], arc: 0 }); acc = 0; }
  }
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    a.arc = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    a.tx = b.x - a.x; a.ty = b.y - a.y;
    const m = Math.hypot(a.tx, a.ty) || 1;
    a.tx /= m; a.ty /= m;
    a.angle = Math.atan2(a.ty, a.tx);
  }
  // Curvature ahead of each sample (how much the road bends in the next stretch),
  // used by the AI to brake for corners and by nobody else.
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

export function angleDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const centre = buildCentreline();
export const SAMPLES = centre.samples;
export const TRACK_LENGTH = centre.length;

// The start/finish line sits on the harbour straight, part-way along sample 0's run.
export const START_ARC = 260;

export function sampleAtArc(arc) {
  const wrapped = ((arc % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search for the sample whose arc is just below the target.
  let lo = 0, hi = SAMPLES.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (SAMPLES[mid].arc <= wrapped) lo = mid; else hi = mid - 1;
  }
  return { sample: SAMPLES[lo], index: lo };
}

// Position + heading at an arc distance, offset sideways by `lateral` units
// (positive = left of travel direction).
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

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy);
}

export function distanceToShortcut(x, y) {
  let best = Infinity;
  for (let i = 0; i < SHORTCUT_POINTS.length - 1; i++) {
    const a = SHORTCUT_POINTS[i], b = SHORTCUT_POINTS[i + 1];
    best = Math.min(best, distToSegment(x, y, a[0], a[1], b[0], b[1]));
  }
  return best;
}
export const SHORTCUT = SHORTCUT_POINTS;

// Arc range the shortcut spans, so progress can jump while a kart is on it.
function nearestSampleIndexGlobal(x, y) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < SAMPLES.length; i++) {
    const d = (SAMPLES[i].x - x) ** 2 + (SAMPLES[i].y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
export const SHORTCUT_ARC_FROM = SAMPLES[nearestSampleIndexGlobal(1245, 272)].arc;
export const SHORTCUT_ARC_TO = SAMPLES[nearestSampleIndexGlobal(392, 585)].arc;

// Nearest centreline sample near a kart's last known index (local window search,
// so cutting across the infield never teleports your progress). While the kart
// is on the dirt shortcut we allow the index to run ahead inside its arc range —
// that is exactly the time the shortcut saves you.
export function updateTrackIndex(kart) {
  const n = SAMPLES.length;
  const onCut = distanceToShortcut(kart.x, kart.y) < SHORTCUT_HALF_WIDTH + 14;
  let best = kart.trackIndex, bestD = Infinity;
  const span = onCut ? n : 46;
  const start = onCut ? 0 : kart.trackIndex - span;
  for (let k = 0; k < (onCut ? n : span * 2 + 1); k++) {
    const i = ((start + k) % n + n) % n;
    const s = SAMPLES[i];
    if (onCut && (s.arc < SHORTCUT_ARC_FROM - 60 || s.arc > SHORTCUT_ARC_TO + 60)) continue;
    const d = (s.x - kart.x) ** 2 + (s.y - kart.y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  kart.trackIndex = best;
  kart.distToCentre = Math.sqrt(bestD);
  kart.onShortcut = onCut;
  kart.onTrack = kart.distToCentre <= TRACK_HALF_WIDTH || onCut;
  return SAMPLES[best];
}

// Item-box rows: arc positions with a spread of lateral offsets. The first row
// sits just past the start line so the grid shot shows what you are racing for.
const ITEM_ROW_ARCS = [START_ARC + 330, 1500, 2650, 3850, 5050, 6250];
export function makeItemBoxes() {
  const boxes = [];
  for (const arc of ITEM_ROW_ARCS) {
    for (const lateral of [-58, 0, 58]) {
      const p = pointAt(arc, lateral);
      boxes.push({ x: p.x, y: p.y, arc, active: true, respawn: 0, spin: Math.random() * 6 });
    }
  }
  // One brave box halfway down the dirt shortcut.
  boxes.push({ x: 860, y: 430, arc: -1, active: true, respawn: 0, spin: 1 });
  return boxes;
}

// Boost pads: chevron strips that fling you forward. One rewards the shortcut,
// one sits on the outside of the lighthouse hairpin exit.
export function makeBoostPads() {
  const hairpin = pointAt(2780, 30);
  return [
    { x: 735, y: 478, angle: Math.atan2(520 - 430, 620 - 860), r: 44 },
    { x: hairpin.x, y: hairpin.y, angle: hairpin.angle, r: 46 },
    { x: pointAt(START_ARC + 1050, -40).x, y: pointAt(START_ARC + 1050, -40).y, angle: pointAt(START_ARC + 1050).angle, r: 46 },
  ];
}

// Deterministic decoration scatter (seeded, so the island looks the same for
// every player): palms, rocks, crates, buoys — kept clear of the asphalt.
export function scatterDecorations() {
  let seed = 20261223;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const clearOfTrack = (x, y, margin) => {
    for (let i = 0; i < SAMPLES.length; i += 3) {
      const s = SAMPLES[i];
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < (TRACK_HALF_WIDTH + margin) ** 2) return false;
    }
    return distanceToShortcut(x, y) > SHORTCUT_HALF_WIDTH + margin * 0.7;
  };
  const palms = [], rocks = [], crates = [], buoys = [], flowers = [];
  let guard = 0;
  while (palms.length < 90 && guard++ < 4000) {
    const x = 120 + rand() * (WORLD.w - 240), y = 90 + rand() * (WORLD.h - 180);
    if (clearOfTrack(x, y, 55)) palms.push({ x, y, s: 0.8 + rand() * 0.7, lean: rand() * 6.28 });
  }
  guard = 0;
  while (rocks.length < 46 && guard++ < 3000) {
    const x = 80 + rand() * (WORLD.w - 160), y = 70 + rand() * (WORLD.h - 140);
    if (clearOfTrack(x, y, 34)) rocks.push({ x, y, s: 0.6 + rand() * 1.3, rot: rand() * 6.28 });
  }
  guard = 0;
  while (crates.length < 26 && guard++ < 3000) {
    const x = 150 + rand() * (WORLD.w - 300), y = 120 + rand() * (WORLD.h - 240);
    if (clearOfTrack(x, y, 40)) crates.push({ x, y, rot: rand() * 6.28 });
  }
  guard = 0;
  while (flowers.length < 160 && guard++ < 6000) {
    const x = 100 + rand() * (WORLD.w - 200), y = 80 + rand() * (WORLD.h - 160);
    if (clearOfTrack(x, y, 16)) flowers.push({ x, y, hue: Math.floor(rand() * 4) });
  }
  for (let i = 0; i < 26; i++) {
    const edge = rand();
    const x = edge < 0.5 ? 40 + rand() * 90 : WORLD.w - 130 + rand() * 90;
    buoys.push({ x, y: 60 + rand() * (WORLD.h - 120), phase: rand() * 6.28 });
  }
  return { palms, rocks, crates, buoys, flowers };
}
