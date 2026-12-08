// Web Audio sound effects plus the music engine (music.js). Everything is
// synthesized, no audio files.
//
// API: play(name, { vol, pan, rate }?), playGun(sound, opts), claimShot(), onSound(fn),
// unlockAudio(), setVolume(v), setMusic(name), setMusicVolume(v)
// Music tracks: 'menu' | 'game' | 'chill' | 'boss' | 'victory' (one-shot) | per-mode themes |
// seasonal 'ev_<event>' themes (src/events.js) | null.
import { createMusic } from './music.js';

let ctx = null, master = null, noiseBuf = null, gunBus = null;
let volume = 0.6;
let music = null, wantTrack = null, musicVolume = 0.5;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  gunBus = makeGunBus(ctx, master);
  return ctx;
}

// Gunshots: each shot runs through a soft-clip saturator (grit and loudness
// without harsh clipping) before its volume/pan, then also feeds a short,
// dark slap-back "room" so every gun has weight and a tail.
let gunCurve = null;
function gunShaperCurve() {
  if (gunCurve) return gunCurve;
  const n = 2048, drive = 1.9, k = 0.85 / Math.tanh(drive);
  gunCurve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; gunCurve[i] = k * Math.tanh(x * drive); }
  return gunCurve;
}
function makeGunBus(c, to) {
  const send = c.createGain(); send.gain.value = 0.2;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
  const d1 = c.createDelay(0.5); d1.delayTime.value = 0.047;
  const d2 = c.createDelay(0.5); d2.delayTime.value = 0.089;
  const fb = c.createGain(); fb.gain.value = 0.28;
  send.connect(lp);
  lp.connect(d1); lp.connect(d2);
  d1.connect(fb).connect(d1);
  const wet = c.createGain(); wet.gain.value = 0.55;
  d1.connect(wet); d2.connect(wet);
  wet.connect(to);
  return send;
}

function startMusicIfReady() {
  if (!ctx || ctx.state !== 'running') return;
  if (!music) { music = createMusic(ctx); music.setLevel(musicVolume); }
  music.play(musicVolume > 0 ? wantTrack : null);
}

export function unlockAudio() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'suspended') c.resume().then(startMusicIfReady);
  else startMusicIfReady();
}

export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

// ---------------------------------------------------------------- effects
//
// play(name, { vol, pan, rate }) - vol 0..1+, pan -1..1 (stereo), rate =
// pitch multiplier. Every sound is a few short synthesized layers.

let out = null;        // destination for the sound being built (null = master)
let rate = 1;          // pitch multiplier for the sound being built
const listeners = new Set();
const dest = () => out ?? master;

// Something else reacting to sounds (screen shake on 'boom', ...).
export function onSound(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function noise(dur, freq, q, gain, type = 'bandpass', delay = 0, attack = 0, sweepTo = null) {
  const c = ensure(); if (!c) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq * rate, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo * rate, t + dur);
  const g = c.createGain();
  if (attack > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); } else g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + attack + dur);
  src.connect(f).connect(g).connect(dest());
  src.onended = () => g.disconnect();
  src.start(t, Math.random() * 0.5, attack + dur + 0.05);
}

function tone(freq, dur, type, gain, slideTo = null, delay = 0, attack = 0.01) {
  const c = ensure(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq * rate, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo * rate, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest());
  o.onended = () => g.disconnect();
  o.start(t);
  o.stop(t + dur + 0.05);
}

// Quick arpeggio of notes (Hz), for jingles.
const arp = (notes, step, type, gain, len = 0.18) => notes.forEach((f, i) => tone(f, len, type, gain, null, i * step));

// Gunshot layers: a bright transient, a mid blast, a low punch and a room tail.
const crack = (g, f = 4500, d = 0.02, delay = 0) => noise(d, f, 0.7, g, 'highpass', delay);
const blast = (g, f, d, q = 0.9, delay = 0) => noise(d, f, q, g, 'bandpass', delay);
const boom = (g, f, d, delay = 0, sweep = null) => noise(d, f, 0.6, g, 'lowpass', delay, 0, sweep);
const thump = (g, f0, f1, d, delay = 0) => tone(f0, d, 'sine', g, f1, delay, 0.002);
const tail = (g, f, d, delay = 0.015) => noise(d, f, 0.5, g, 'lowpass', delay, 0.02);
const tick = (f, g, delay = 0) => { tone(f, 0.02, 'square', g, null, delay, 0.001); noise(0.02, f * 1.6, 3, g * 2.5, 'bandpass', delay); };

const GUNS = {
  pistol: () => { crack(0.5, 4600, 0.02); blast(0.95, 1500, 0.09, 1.1); thump(0.6, 200, 55, 0.09); boom(0.3, 900, 0.16); tail(0.12, 750, 0.32); tick(2600, 0.03, 0.06); },
  smg: () => { crack(0.4, 5200, 0.015); blast(0.75, 1900, 0.06, 1.2); thump(0.42, 230, 80, 0.06); tail(0.07, 950, 0.18); },
  ar: () => { crack(0.55, 4300, 0.02); blast(0.9, 1150, 0.1, 0.9); thump(0.65, 155, 45, 0.1); boom(0.38, 720, 0.2); tail(0.14, 650, 0.42); },
  lmg: () => { crack(0.5, 4000, 0.02); blast(0.9, 880, 0.11, 0.9); thump(0.7, 125, 40, 0.11); boom(0.42, 620, 0.24); tail(0.14, 560, 0.45); },
  dmr: () => { crack(0.65, 4000, 0.025); blast(0.95, 850, 0.14); thump(0.8, 120, 36, 0.15); boom(0.5, 600, 0.3); tail(0.2, 540, 0.75, 0.03); tick(2200, 0.03, 0.12); },
  sniper: () => {
    crack(0.85, 3800, 0.03); blast(1.0, 720, 0.18, 0.8); thump(0.95, 105, 30, 0.24); boom(0.6, 520, 0.42); tail(0.26, 460, 1.15, 0.04);
    tone(3000, 0.22, 'sawtooth', 0.025, 700, 0.005);                       // a thin laser zing on top
    tick(1700, 0.05, 0.5); noise(0.05, 2600, 2, 0.16, 'bandpass', 0.52); // bolt back
    tick(1400, 0.05, 0.68); noise(0.05, 2000, 2, 0.18, 'bandpass', 0.7);  // bolt home
  },
  shotgun: () => {
    crack(0.6, 3500, 0.025); blast(1.0, 900, 0.16, 0.6); boom(0.85, 1600, 0.32, 0, 260); thump(1.0, 110, 30, 0.22); tail(0.26, 500, 0.85, 0.03);
    noise(0.05, 1900, 1.6, 0.26, 'bandpass', 0.34); tone(420, 0.04, 'square', 0.03, 300, 0.34);   // pump back
    noise(0.06, 1300, 1.6, 0.32, 'bandpass', 0.47); tone(300, 0.05, 'square', 0.035, 220, 0.47);  // pump forward
  },
  minigun: () => { crack(0.3, 5200, 0.012); blast(0.6, 1350, 0.045, 1.2); thump(0.38, 175, 70, 0.045); },
  blaster: () => {
    tone(1500, 0.15, 'sawtooth', 0.11, 210); tone(760, 0.13, 'square', 0.07, 120, 0.004);
    blast(0.45, 2500, 0.05, 1.4); thump(0.5, 170, 55, 0.1); tone(380, 0.09, 'sine', 0.12, 900, 0.02);
  },
};

const SOUNDS = {
  place: () => { noise(0.07, 650, 1.2, 0.5); tone(150, 0.07, 'triangle', 0.16, 85); },
  dig: () => { noise(0.05, 1100 + Math.random() * 700, 1.5, 0.2); tone(120 + Math.random() * 40, 0.04, 'triangle', 0.05); },
  break: () => { noise(0.18, 850, 0.9, 0.6); noise(0.1, 2400, 1, 0.15); tone(210, 0.1, 'triangle', 0.12, 100); },
  step: () => { noise(0.05, 380 + Math.random() * 300, 1.6, 0.09); noise(0.03, 1800 + Math.random() * 600, 2, 0.025, 'bandpass', 0.008); },
  land: () => { noise(0.1, 280, 1, 0.32); tone(80, 0.08, 'sine', 0.12, 50); },
  click: () => { tone(900, 0.035, 'square', 0.035); tone(1350, 0.03, 'sine', 0.05, null, 0.012); },
  pop: () => { tone(620, 0.09, 'sine', 0.22, 1240); tone(1240, 0.06, 'triangle', 0.06, null, 0.04); },
  deny: () => { tone(220, 0.1, 'square', 0.06, 170); tone(165, 0.14, 'square', 0.06, 120, 0.09); },
  tick: () => tone(1046, 0.08, 'sine', 0.15),
  go: () => { arp([523, 659, 784], 0.07, 'triangle', 0.18); tone(1046, 0.4, 'sine', 0.2, null, 0.21); },
  bed: () => {
    tone(440, 0.5, 'sawtooth', 0.12, 220);
    tone(330, 0.6, 'sawtooth', 0.1, 165, 0.1);
    noise(0.4, 400, 0.7, 0.4);
  },
  whoosh: () => noise(0.32, 700, 0.6, 0.22, 'lowpass'),
  // Trampoline: a springy rising wobble with a soft thud under it.
  boing: () => { tone(150, 0.32, 'sine', 0.26, 520); tone(300, 0.26, 'triangle', 0.07, 980, 0.02); tone(70, 0.08, 'sine', 0.14, 45); },
  hurt: () => { tone(280, 0.12, 'square', 0.08, 140); noise(0.1, 500, 1, 0.25); },
  eat: () => noise(0.07, 1400 + Math.random() * 500, 3, 0.2),
  burp: () => tone(140, 0.25, 'sawtooth', 0.08, 90),
  hit: () => { noise(0.06, 950, 1.5, 0.38); tone(170, 0.07, 'square', 0.06, 110); },
  crit: () => { noise(0.08, 2600, 2, 0.3); tone(1400, 0.08, 'triangle', 0.08, 2000); noise(0.06, 900, 1.5, 0.3, 'bandpass', 0.01); },
  ding: () => { tone(1568, 0.18, 'sine', 0.15); tone(2093, 0.25, 'sine', 0.1, null, 0.06); },
  coin: () => { tone(988, 0.07, 'square', 0.06); tone(1319, 0.22, 'square', 0.06, null, 0.07); },
  levelup: () => { arp([523, 659, 784, 1046, 1319], 0.08, 'triangle', 0.16, 0.3); arp([262, 330, 392], 0.08, 'sine', 0.12, 0.4); },
  win: () => arp([523, 659, 784, 1046, 784, 1046], 0.11, 'triangle', 0.18, 0.3),
  lose: () => arp([392, 349, 311, 262], 0.16, 'triangle', 0.15, 0.3),
  boom: () => { crack(0.5, 3000, 0.04); noise(0.9, 170, 0.5, 0.95, 'lowpass'); tone(90, 0.6, 'sine', 0.5, 28); noise(1.4, 380, 0.4, 0.25, 'lowpass', 0.05, 0.05); },
  throw: () => noise(0.18, 1400, 0.8, 0.2, 'highpass'),
  shoot: () => GUNS.ar(),
  splat: () => { noise(0.14, 500, 2, 0.35); tone(240, 0.12, 'sine', 0.12, 90); },
  roar: () => { tone(110, 0.9, 'sawtooth', 0.18, 60); tone(165, 0.8, 'sawtooth', 0.12, 80, 0.05); noise(0.9, 300, 0.6, 0.35, 'lowpass'); },
  infect: () => { tone(300, 0.3, 'sawtooth', 0.1, 90); noise(0.25, 700, 3, 0.25); },
  bow: () => { noise(0.12, 2200, 2, 0.15); tone(330, 0.08, 'triangle', 0.08, 500); },
  drink: () => { for (let i = 0; i < 3; i++) tone(500 + i * 60, 0.08, 'sine', 0.08, 420, i * 0.12); },
  fuse: () => noise(0.5, 3000, 0.8, 0.12, 'highpass'),
  splash: () => { noise(0.35, 1200, 0.5, 0.35, 'lowpass'); noise(0.2, 3000, 1, 0.12, 'highpass', 0.05); },
  // Hide & Seek taunts: short, silly and easy to place by ear.
  taunt_whistle: () => { tone(880, 0.14, 'sine', 0.2, 1760); tone(1760, 0.22, 'sine', 0.18, 660, 0.16); },
  taunt_squeak: () => { tone(1250, 0.07, 'square', 0.07, 1900); tone(1500, 0.09, 'square', 0.07, 1000, 0.09); tone(1700, 0.06, 'square', 0.06, 2200, 0.2); },
  taunt_horn: () => { tone(233, 0.2, 'sawtooth', 0.12); tone(233, 0.12, 'sawtooth', 0.12, null, 0.24); tone(311, 0.38, 'sawtooth', 0.13, null, 0.4); },
  taunt_giggle: () => arp([988, 880, 1047, 932, 1175], 0.07, 'triangle', 0.14, 0.09),
  hatch: () => { noise(0.15, 1800, 2, 0.3); arp([784, 988, 1175, 1568], 0.06, 'sine', 0.14, 0.25); },

  // Gun handling.
  mag_out: () => { tick(1900, 0.05); noise(0.09, 1400, 1.2, 0.18, 'bandpass', 0.02, 0, 700); },
  mag_in: () => { noise(0.04, 900, 1.4, 0.45); tick(2300, 0.06, 0.03); tone(180, 0.06, 'triangle', 0.08, 120, 0.02); },
  rack: () => { noise(0.05, 2200, 1.6, 0.28); tick(1500, 0.05, 0.01); noise(0.06, 1500, 1.6, 0.34, 'bandpass', 0.11); tick(2100, 0.06, 0.12); },
  shell_in: () => { noise(0.04, 1300, 1.8, 0.3); tone(600, 0.04, 'triangle', 0.05, 380, 0.01); },
  cell_out: () => { tone(900, 0.18, 'sine', 0.06, 200); noise(0.08, 3000, 2, 0.12, 'bandpass'); },
  cell_in: () => { tick(2000, 0.05); tone(220, 0.32, 'sawtooth', 0.04, 1200, 0.03, 0.05); tone(1200, 0.12, 'sine', 0.06, null, 0.3); },
  dry: () => { tick(3200, 0.05); noise(0.02, 5000, 2, 0.1, 'bandpass', 0.012); },
  equip: () => { noise(0.08, 900, 0.9, 0.16, 'bandpass', 0, 0.02); tick(1800, 0.04, 0.07); noise(0.05, 2400, 1.8, 0.14, 'bandpass', 0.1); },

  // Shooting feedback.
  hitmark: () => { tone(1900, 0.045, 'triangle', 0.13, 1500); noise(0.025, 4200, 2.5, 0.22); },
  headshot: () => { tone(2400, 0.16, 'sine', 0.16, 3100); tone(3600, 0.1, 'sine', 0.05, null, 0.01); noise(0.03, 5000, 2.5, 0.25); },
  kill: () => { thump(0.55, 160, 50, 0.16); noise(0.05, 1400, 1.3, 0.35); tone(880, 0.12, 'triangle', 0.12, null, 0.03); tone(1320, 0.22, 'triangle', 0.12, null, 0.09); },
  impact: () => { noise(0.05, 700 + Math.random() * 500, 1.3, 0.3); noise(0.02, 3500, 2, 0.12, 'bandpass', 0.003); },
  ricochet: () => tone(2600 + Math.random() * 1600, 0.22, 'sine', 0.035, 900 + Math.random() * 400, 0.01, 0.004),
  flesh: () => { noise(0.06, 600, 1.4, 0.32); tone(140, 0.05, 'sine', 0.1, 70); },
  whiz: () => noise(0.12, 2600, 3, 0.14, 'bandpass', 0, 0.04, 900),
  swing: () => noise(0.16, 900, 0.9, 0.18, 'bandpass', 0, 0.04, 2400),
  claw: () => { noise(0.18, 700, 0.8, 0.22, 'bandpass', 0, 0.03, 2600); tone(120, 0.12, 'sawtooth', 0.04, 70, 0.04); },
};

// The runtime plays a generic 'shoot' for every shot and then calls the
// shooting fx, which plays the gun's own sound and claims the shot. 'shoot'
// waits a microtask so a claimed one stays silent (one sound per trigger pull).
let shootQueued = false, shootClaimed = false;
export function claimShot() { if (shootQueued) shootClaimed = true; }

export function play(name, opts = null) {
  if (name !== 'shoot') for (const l of listeners) { try { l(name, opts); } catch { /* listener errors never break sound */ } }
  if (!ctx) return;
  if (name === 'shoot' && !opts) {
    if (!shootQueued) {
      shootQueued = true;
      queueMicrotask(() => { const claimed = shootClaimed; shootQueued = shootClaimed = false; if (!claimed) play('shoot', { vol: 0.8 }); });
    }
    return;
  }
  const fn = SOUNDS[name] ?? (name.startsWith('gun_') ? GUNS[name.slice(4)] : null);
  if (!fn) return;
  if (!opts) { fn(); return; }
  const vol = opts.vol ?? 1;
  if (vol <= 0.01) return;
  const g = ctx.createGain();
  g.gain.value = vol;
  if (opts.pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan));
    g.connect(p).connect(master);
  } else g.connect(master);
  out = g;
  if (name.startsWith('gun_') && gunBus) {
    const sh = ctx.createWaveShaper();
    sh.curve = gunShaperCurve();
    sh.oversample = '2x';
    sh.connect(g);
    g.connect(gunBus);
    out = sh;
  }
  rate = opts.rate ?? 1;
  try { fn(); } finally { out = null; rate = 1; }
  setTimeout(() => g.disconnect(), 2500);
}

// A gun's shot: name is the gun's sound ('pistol', 'smg', 'ar', 'dmr',
// 'sniper', 'shotgun', 'lmg', 'minigun', 'blaster').
export function playGun(sound, opts = {}) {
  play(GUNS[sound] ? `gun_${sound}` : 'gun_ar', opts);
}

// ---------------------------------------------------------------- music

// 'menu' | 'game' | 'chill' | 'boss' | 'victory' | null. Safe to call every
// frame: same track = no-op; a new one crossfades in. Before the first user
// gesture it just remembers the choice and starts on unlockAudio().
export function setMusic(name) {
  if (name === 'victory') {
    if (music && ctx?.state === 'running' && musicVolume > 0) music.play('victory');
    return;
  }
  if (name === wantTrack && (!music || ctx?.state !== 'running' || music.track === name || music.track === 'victory')) return;
  wantTrack = name;
  startMusicIfReady();
}

export function setMusicVolume(v) {
  const was = musicVolume;
  musicVolume = v;
  if (!music) return;
  music.setLevel(v);
  if (v <= 0 && was > 0) music.play(null);
  else if (v > 0 && was <= 0) music.play(wantTrack);
}

// Only the tab you're looking at makes sound (the hub and Bed Wars open in
// separate tabs and their music would otherwise play over each other).
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend?.().catch?.(() => {});
    else ctx.resume?.().catch?.(() => {});
  });
}

// The track playing right now (null before the first gesture / when muted).
export const musicTrack = () => music?.track ?? null;

// ---------------------------------------------------------------- vehicle engines
// A continuous engine hum (vehicles.js): engineHum(kind) -> { set(f, load), stop() }.
// f is engine speed 0..~1.2 (pitch and brightness follow it); load 0..1 is
// how hard it's working (volume). Helicopters get a rotor chop on top.
export function engineHum(kind = 'car') {
  const c = ensure();
  if (!c) return null;
  const P = { car: [46, 150, 0.05], truck: [30, 92, 0.065], bike: [58, 240, 0.04], boat: [40, 118, 0.05], heli: [24, 44, 0.07], plane: [62, 180, 0.05] }[kind] ?? [46, 150, 0.05];
  const out = c.createGain(); out.gain.value = 0;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 2;
  const chop = c.createGain(); chop.gain.value = 1;
  const o1 = c.createOscillator(); o1.type = 'sawtooth';
  const o2 = c.createOscillator(); o2.type = 'square';
  const sub = c.createGain(); sub.gain.value = 0.5;
  o1.connect(lp); o2.connect(sub).connect(lp);
  lp.connect(chop).connect(out).connect(master);
  // Rough texture: a little noise through the same filter.
  const nz = c.createBufferSource(); nz.buffer = noiseBuf; nz.loop = true;
  const ng = c.createGain(); ng.gain.value = kind === 'heli' ? 0.5 : 0.18;
  nz.connect(ng).connect(lp);
  let lfo = null;
  if (kind === 'heli') {
    lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 5;
    const depth = c.createGain(); depth.gain.value = 0.6;
    lfo.connect(depth).connect(chop.gain);
    chop.gain.value = 0.5;
    lfo.start();
  }
  o1.start(); o2.start(); nz.start();
  let alive = true;
  return {
    set(f, load = 1) {
      if (!alive) return;
      const t = c.currentTime, k = Math.max(0, Math.min(1.3, f));
      const fr = P[0] + (P[1] - P[0]) * k;
      o1.frequency.setTargetAtTime(fr, t, 0.08);
      o2.frequency.setTargetAtTime(fr * 0.5, t, 0.08);
      lp.frequency.setTargetAtTime(260 + 1400 * k, t, 0.1);
      out.gain.setTargetAtTime(P[2] * (0.55 + 0.6 * k) * (0.4 + 0.6 * load), t, 0.1);
      if (lfo) lfo.frequency.setTargetAtTime(2 + 13 * k, t, 0.15);
    },
    stop() {
      if (!alive) return;
      alive = false;
      const t = c.currentTime;
      out.gain.setTargetAtTime(0, t, 0.08);
      for (const o of [o1, o2, nz, lfo]) try { o?.stop(t + 0.4); } catch (e) { /* already stopped */ }
      setTimeout(() => { try { out.disconnect(); } catch (e) { /* gone */ } }, 600);
    },
  };
}
