// karts.js — the eight racers of the Sunset Harbor cup: names, colours,
// handling personalities, grid slots and race-progress bookkeeping.

import { pointAt, SAMPLES, START_ARC, TRACK_LENGTH, TOTAL_LAPS, updateTrackIndex } from './track.js';

// Original harbour-flavoured rivals. `pace` is top-speed flavour, `grip` how
// eagerly they turn, `nerve` how late they brake. The player is YOU, in coral.
export const RACER_DEFS = [
  { name: 'YOU',     colour: '#ff5a3c', trim: '#ffd23c', pace: 1.00, grip: 1.00, nerve: 1.00 },
  { name: 'MARINA',  colour: '#1e9be0', trim: '#ffffff', pace: 0.995, grip: 1.02, nerve: 0.96 },
  { name: 'CAPTAIN', colour: '#274690', trim: '#f2c14e', pace: 1.005, grip: 0.94, nerve: 1.04 },
  { name: 'PEARL',   colour: '#f4f1ea', trim: '#e05a8a', pace: 0.985, grip: 1.06, nerve: 0.92 },
  { name: 'BRUNO',   colour: '#3f9e4d', trim: '#123d1c', pace: 1.01, grip: 0.90, nerve: 1.06 },
  { name: 'SOL',     colour: '#ffb400', trim: '#8a3b00', pace: 0.99, grip: 1.00, nerve: 0.98 },
  { name: 'VIOLET',  colour: '#8b46c7', trim: '#ffd7f2', pace: 0.98, grip: 1.08, nerve: 0.90 },
  { name: 'ANCHOR',  colour: '#0f7a6d', trim: '#c8fff2', pace: 1.00, grip: 0.96, nerve: 1.00 },
];

export function createKart(def, gridSlot, isPlayer) {
  // Two staggered columns behind the line, pole on the inside.
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2;
  const spot = pointAt(START_ARC - 70 - row * 86, col === 0 ? -46 : 46);
  const kart = {
    def, name: def.name, colour: def.colour, trim: def.trim, isPlayer,
    x: spot.x, y: spot.y, angle: spot.angle,
    vx: 0, vy: 0, speed: 0,
    trackIndex: spot.index, distToCentre: 46, onTrack: true, onShortcut: false,
    lap: 1, lapsCompleted: -1, progress: 0, prevArc: 0,
    position: gridSlot + 1, finished: false, finishTime: 0,
    item: null, itemRoll: 0,
    boostTime: 0, shieldTime: 0, spinTime: 0, invulnTime: 0, slowTime: 0,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    steerVis: 0, wheelSpin: 0, squash: 0,
    aiOffset: (gridSlot - 3.5) * 13, aiWobble: gridSlot * 1.7,
    aiItemTimer: 4 + gridSlot * 2.3, aiSkill: 0.94 + (gridSlot % 4) * 0.02,
    lapStart: 0, bestLap: Infinity, lastLap: 0,
    skid: [],
  };
  kart.sampleArc = SAMPLES[spot.index].arc;
  kart.prevArc = arcOf(kart);
  kart.progress = -70 - row * 86; // negative until the line is crossed
  return kart;
}

export function arcOf(kart) {
  // Arc position relative to the start line, in [0, TRACK_LENGTH).
  const sampleArc = kart.sampleArc ?? 0;
  return ((sampleArc - START_ARC) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH;
}

// Advance lap counting + total progress from the kart's nearest sample.
// lapsCompleted starts at -1 on the grid (behind the line), becomes 0 when
// the race crosses the line into lap 1, and TOTAL_LAPS at the finish.
// Progress is unwrapped, so the shortcut's arc jump shows up as ground gained.
export function updateProgress(kart, raceTime) {
  const sample = updateTrackIndex(kart);
  kart.sampleArc = sample.arc;
  const arc = arcOf(kart);
  const delta = arc - kart.prevArc;
  if (delta < -TRACK_LENGTH / 2) {
    // Wrapped past the start/finish line going forwards.
    if (!kart.finished) {
      kart.lapsCompleted += 1;
      if (kart.lapsCompleted >= 1) {
        const lapTime = raceTime - kart.lapStart;
        kart.lastLap = lapTime;
        if (lapTime > 5) kart.bestLap = Math.min(kart.bestLap, lapTime);
      }
      kart.lapStart = raceTime;
      if (kart.lapsCompleted >= TOTAL_LAPS) {
        kart.finished = true;
        kart.finishTime = raceTime;
      }
    }
  } else if (delta > TRACK_LENGTH / 2 && kart.lapsCompleted > -1 && !kart.finished) {
    kart.lapsCompleted -= 1; // reversed back over the line
  }
  kart.prevArc = arc;
  kart.lap = Math.max(1, Math.min(TOTAL_LAPS, kart.lapsCompleted + 1));
  kart.progress = kart.lapsCompleted * TRACK_LENGTH + arc;
  if (kart.finished) kart.progress += TRACK_LENGTH; // finishers rank by time below
}

// Rank all karts: finishers first (by time), then by total progress.
export function rankKarts(karts) {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  return sorted;
}

export function formatTime(seconds) {
  if (!isFinite(seconds) || seconds <= 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
