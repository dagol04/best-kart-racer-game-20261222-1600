// audio.js — every sound is synthesised with WebAudio; no audio files.
// A puttering engine follows your speed, and one-shot effects cover the
// countdown, crates, boosts, skids, spin-outs and the finish fanfare.

let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

// Create the context on first user gesture (browser autoplay rules), or
// resume it if the tab suspended it. Safe to call repeatedly.
export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  // Engine: sawtooth through a low-pass filter, pitch tied to speed.
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 62;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 640;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter);
  filter.connect(engineGain);
  engineGain.connect(master);
  engineOsc.start();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

// Per-frame engine update from the player's speed and race state.
export function updateEngine(speed, racing, boosting) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  const rev = Math.min(1, Math.abs(speed) / 650);
  engineOsc.frequency.setTargetAtTime(58 + rev * 215 + (boosting ? 34 : 0), t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.028 + rev * 0.05 : 0, t, 0.09);
}

// One enveloped oscillator note, optionally pitch-sliding and delayed.
function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  }
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// Filtered white-noise puff for whooshes, skids and thuds.
function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
}

// The named-effect table the rest of the game calls into.
export function playSound(name) {
  if (!ctx || muted) return;
  switch (name) {
    case 'countBeep':
      tone(440, 0.16, 'square', 0.12);
      break;
    case 'goBeep':
      tone(880, 0.42, 'square', 0.16);
      tone(1320, 0.42, 'sine', 0.1);
      break;
    case 'pickup':
      tone(660, 0.1, 'triangle', 0.16);
      tone(990, 0.14, 'triangle', 0.16, null, 0.08);
      break;
    case 'itemReady':
      tone(784, 0.1, 'triangle', 0.14);
      tone(1175, 0.16, 'triangle', 0.14, null, 0.09);
      break;
    case 'boost':
      noiseBurst(0.55, 0.2, 900);
      tone(220, 0.5, 'sawtooth', 0.07, 660);
      break;
    case 'driftBoost':
      noiseBurst(0.4, 0.16, 1300);
      tone(330, 0.38, 'sawtooth', 0.06, 880);
      break;
    case 'pad':
      tone(520, 0.3, 'sine', 0.15, 1240);
      break;
    case 'shield':
      tone(392, 0.35, 'sine', 0.14, 784);
      break;
    case 'shieldPop':
      tone(1046, 0.22, 'triangle', 0.18, 523);
      noiseBurst(0.18, 0.12, 2400);
      break;
    case 'drop':
      tone(300, 0.18, 'sine', 0.12, 140);
      break;
    case 'flare':
      noiseBurst(0.5, 0.14, 1800);
      tone(740, 0.45, 'sine', 0.1, 1480);
      break;
    case 'hit':
      tone(180, 0.4, 'square', 0.16, 60);
      noiseBurst(0.3, 0.18, 500);
      break;
    case 'bump':
      tone(120, 0.12, 'sine', 0.14, 70);
      break;
    case 'skid':
      noiseBurst(0.14, 0.045, 3200);
      break;
    case 'lap':
      tone(587, 0.14, 'triangle', 0.15);
      tone(880, 0.22, 'triangle', 0.15, null, 0.12);
      break;
    case 'finalLap':
      tone(587, 0.14, 'triangle', 0.16);
      tone(880, 0.14, 'triangle', 0.16, null, 0.13);
      tone(1175, 0.3, 'triangle', 0.16, null, 0.26);
      break;
    case 'fanfare':
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
        tone(f, 0.34, 'triangle', 0.17, null, i * 0.17));
      break;
    case 'click':
      tone(700, 0.06, 'triangle', 0.1);
      break;
    default:
      break;
  }
}
