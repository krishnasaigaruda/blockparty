// Camera for the local player: first/third person, a very soft walk bob
// (no shake), landing dip, strafe lean, smooth crouch and step-up height,
// sprint FOV, aim-down-sights zoom (held gun's zoom), recoil kick on a spring
// with real climb that recovers, and screen shake from explosions and heavy
// hits. Owned by the movement/feel package; runtime.js calls
// updateCamera(game, dt, alpha) every frame.
//
// It also keeps game.feel, the shared motion state the first-person hand
// (engine/render/firstperson.js) and shooting fx (game/shootfx.js) read.
import { getProfile } from '../profile.js';
import { getItem } from '../engine/game/items.js';
import { play } from '../engine/audio.js';
import { gunFeel, installFeel } from './shootfx.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const WALK_SPEED = 5.0;   // blocks/s, matches physics.js

function makeFeel() {
  return {
    t: 0,
    speed: 0, move: 0, phase: 0, stepIdx: 0, ground: 1, vy: 0,
    aim: 0, sprint: 0, sprintFov: 0, crouch: 0,
    eye: 1.62, baseY: null, wasGround: true, airVy: 0,
    dip: 0, dipV: 0,                 // landing dip spring (blocks)
    nod: 0, nodV: 0,                 // landing pitch nod spring (radians)
    draw: 0,                         // bow draw 0..1 (smoothed)
    jumpSeen: -1,
    kick: 0, kickV: 0,               // recoil view kick spring (radians, visual)
    kickYaw: 0, kickYawV: 0,
    climbQ: 0, climbYawQ: 0, climbAcc: 0, lastShotT: -9,
    shots: 0, bloom: 0,              // shots: one per trigger pull of my gun (shootfx)
    roll: 0, trauma: 0,
    lookVX: 0, lookVY: 0, lastYaw: null, lastPitch: null,
    lastHp: null,
    zoom: 1, gun: null, scoped: false,
  };
}

// Damped spring toward 0 on fields x/v of an object, in small stable steps.
function spring(F, x, v, k, c, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
  let px = F[x], pv = F[v];
  for (let i = 0; i < n; i++) { pv += (-k * px - c * pv) * h; px += pv * h; }
  F[x] = px; F[v] = pv;
}

// Smooth pseudo-noise for shake (sums of sines, no per-frame randomness).
const wave = (t, f, o) => Math.sin(t * f + o) * 0.6 + Math.sin(t * f * 2.31 + o * 1.7) * 0.4;

export function updateCamera(g, dt, alpha) {
  const r = g.renderer, me = g.me, cam = r.camera, b = me.body;
  const F = g.feel ??= makeFeel();
  installFeel(g);
  if (g.fp) g.fp.feel = F;
  const set = getProfile().settings;
  dt = Math.min(0.1, Math.max(0, dt));
  F.t += dt;
  const p = b.lerp(alpha);
  const L = g.local;

  // Held gun and aim state.
  const held = getItem(me.inv?.heldId?.());
  const gun = held?.kind === 'gun' ? gunFeel(held) : null;
  F.gun = gun;
  if (gun) F.zoom = gun.zoom;
  // Not while the pointer is free (a right button released outside the
  // locked window never reports its mouseup, which would leave ADS stuck).
  const aiming = !!(g.aiming && gun && me.alive && g.input?.locked !== false && !g.ui);
  F.aim += ((aiming ? 1 : 0) - F.aim) * ease(aiming ? 15 : 11, dt);
  if (F.aim < 0.001) F.aim = 0;
  F.scoped = !!(gun?.scope && F.aim > 0.86 && g.cam === 0);

  // Bow draw (Sky Wars and friends set me.data.draw while drawing).
  const dr = me.data?.draw;
  const drawWant = dr && me.alive ? clamp((g.tickN - dr.t + alpha) / 20, 0, 1) : 0;
  F.draw += (drawWant - F.draw) * ease(drawWant > F.draw ? 18 : 12, dt);
  if (F.draw < 0.001) F.draw = 0;

  // Local body options: "always sprint", and no sprinting while aiming.
  b.autoSprint = !!set.autoSprint;
  if (aiming) b.sprintBlock = Math.max(b.sprintBlock ?? 0, 2);

  // Smoothed movement state.
  const onGround = (b.onGround || b.onLadder) && !b.flying;
  const hs = Math.min(14, (b.walked ?? 0) * 20);
  F.speed += (hs - F.speed) * ease(10, dt);
  F.move = clamp(F.speed / WALK_SPEED, 0, 1.4);
  F.ground += ((onGround ? 1 : 0) - F.ground) * ease(onGround ? 14 : 7, dt);
  F.vy += (b.vel.y * 20 - F.vy) * ease(12, dt);
  F.sprint += ((b.sprinting && F.speed > 2.5 ? 1 : 0) - F.sprint) * ease(8, dt);
  F.sprintFov += ((b.sprinting && F.speed > 2.5 && !aiming ? 1 : 0) - F.sprintFov) * ease(5, dt);
  F.crouch += ((b.sneaking ? 1 : 0) - F.crouch) * ease(14, dt);
  if (onGround) F.phase += dt * F.speed * 0.58 * Math.PI;
  L.prevWalked = L.walked; L.walked = F.phase / Math.PI; L.prevBob = L.bob; L.bob = 0;

  // Footsteps, one per step of the walk cycle.
  const stepIdx = Math.floor(F.phase / Math.PI);
  if (stepIdx !== F.stepIdx) {
    F.stepIdx = stepIdx;
    if (onGround && F.speed > 1.2 && !b.sneaking && me.alive && !b.inWater) play('step', { vol: 0.35 + 0.35 * Math.min(1, F.speed / 6), rate: 0.9 + Math.random() * 0.2 });
  }

  // Landing dip.
  if (!onGround) F.airVy = Math.min(F.airVy, b.vel.y);
  if (onGround && !F.wasGround) {
    const impact = -F.airVy * 20;
    if (impact > 3) {
      F.dipV -= Math.min(3.4, (impact - 2) * 0.17);
      F.nodV -= Math.min(1.2, (impact - 2) * 0.05);   // the head nods down a touch
    }
  }
  // Take-off: a small lift ahead of the body (the arc reads as a jump, not a teleport).
  if (b.jumped && F.jumpSeen !== g.tickN) { F.jumpSeen = g.tickN; F.dipV += 0.45; }
  if (onGround) F.airVy = 0;
  F.wasGround = onGround;
  spring(F, 'dip', 'dipV', 170, 18, dt);
  spring(F, 'nod', 'nodV', 140, 17, dt);

  // Eye height: smooth crouch, and step-ups glide instead of snapping.
  // Crouch: an eased glide (no snap), slightly slower going down than up.
  F.eye += ((b.sneaking ? 1.36 : 1.62) - F.eye) * ease(b.sneaking ? 12 : 14, dt);
  if (F.baseY == null || !onGround || Math.abs(p.y - F.baseY) > 1.3 || p.y < F.baseY) F.baseY = p.y;
  else F.baseY += (p.y - F.baseY) * ease(22, dt);
  const eyeY = F.baseY + F.eye;

  // Hurt: shake by how much it hurt.
  if (F.lastHp != null && me.alive && me.hp < F.lastHp - 0.01) {
    const frac = (F.lastHp - me.hp) / (me.maxHp || 20);
    F.trauma = Math.min(1, F.trauma + 0.2 + frac * 2);
    F.kickV += (Math.random() < 0.5 ? -1 : 1) * 0.6 * DEG * 20;
  }
  F.lastHp = me.hp;
  F.trauma = Math.max(0, F.trauma - dt * 1.5);

  // Recoil: visual kick springs back; the real climb is applied over a few
  // frames and recovers after the trigger is released (minus what the player
  // already pulled down).
  spring(F, 'kick', 'kickV', 300, 30, dt);
  spring(F, 'kickYaw', 'kickYawV', 260, 28, dt);
  const sens = (set.sensitivity ?? 1) * 0.0022;
  const looking = g.input?.locked && !g.ui;
  if (F.climbQ > 1e-6 || Math.abs(F.climbYawQ) > 1e-6) {
    const k = ease(30, dt);
    const dp = F.climbQ * k, dyaw = F.climbYawQ * k;
    me.pitch = clamp(me.pitch - dp, -1.55, 1.55);
    me.yaw += dyaw;
    F.climbQ -= dp; F.climbYawQ -= dyaw; F.climbAcc += dp;
  }
  if (looking) { const pull = g.input.mouse.dy * sens; if (pull > 0) F.climbAcc = Math.max(0, F.climbAcc - pull); }
  if (F.t - F.lastShotT > 0.14 && F.climbAcc > 1e-6) {
    const rec = F.climbAcc * ease(6, dt);
    me.pitch = clamp(me.pitch + rec, -1.55, 1.55);
    F.climbAcc -= rec;
  }
  if (!me.alive) { F.climbQ = F.climbYawQ = F.climbAcc = 0; }

  // Aim-down-sights: slower look in proportion to the zoom.
  const zoom = 1 + (F.zoom - 1) * F.aim;
  if (looking && F.aim > 0.01) {
    const undo = 1 - zoom;
    me.yaw += g.input.mouse.dx * sens * undo;
    me.pitch = clamp(me.pitch - g.input.mouse.dy * sens * undo, -1.55, 1.55);
  }

  // Look speed (the hand lags behind it).
  if (F.lastYaw != null && dt > 0) {
    let dyaw = me.yaw - F.lastYaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    F.lookVX += (clamp(dyaw / dt, -9, 9) - F.lookVX) * ease(12, dt);
    F.lookVY += (clamp((me.pitch - F.lastPitch) / dt, -9, 9) - F.lookVY) * ease(12, dt);
  }
  F.lastYaw = me.yaw; F.lastPitch = me.pitch;

  // Bob (very soft, smooth curves only), strafe lean, shake.
  const bobAmp = set.bobbing !== false ? F.move * F.ground * (1 - 0.85 * F.aim) * (1 - 0.4 * F.crouch) : 0;
  // Gentle vertical bob only: one smooth dip per footstep (sin^2 has no
  // cusp), no sideways sway or roll, so walking never looks like lurching.
  const s2 = Math.sin(F.phase);
  // Swimming: a slow float up and down and a gentle sway instead of steps.
  F.swimW = (F.swimW ?? 0) + (((b.inWater && !b.onGround && !b.flying) ? 1 : 0) - (F.swimW ?? 0)) * ease(4, dt);
  const swimY = F.swimW * (Math.sin(F.t * 1.8) * 0.05 + Math.sin(F.t * 0.7) * 0.03);
  const swimR = F.swimW * Math.sin(F.t * 1.15) * 1.6 * DEG;
  const bobY = -s2 * s2 * 0.018 * bobAmp + swimY;
  const lateral = (b.vel.x * Math.cos(me.yaw) - b.vel.z * Math.sin(me.yaw)) * 20;
  F.roll += (-clamp(lateral / 6, -1, 1) * 0.9 * DEG * (1 - 0.6 * F.aim) - F.roll) * ease(7, dt);
  const sh = F.trauma * F.trauma;
  const shP = sh * 2.4 * DEG * wave(F.t, 31, 1.3), shY = sh * 2.4 * DEG * wave(F.t, 27, 4.1), shR = sh * 3.2 * DEG * wave(F.t, 23, 2.2);

  const back = g.cam === 1 ? 4 : g.cam === 2 ? -4 : 0;
  const dir = g.lookDir();
  const pitchView = -me.pitch + F.kick + shP;
  const yawView = me.yaw + F.kickYaw + shY;
  if (back) {
    const bd = Math.abs(back);
    const sgn = Math.sign(back);
    let dist = bd;
    const hit = g.world.raycast(p.x, eyeY, p.z, -dir.x * sgn, -dir.y * sgn, -dir.z * sgn, bd);
    if (hit) dist = Math.max(0.5, hit.dist - 0.3);
    cam.position.set(p.x - dir.x * dist * sgn, eyeY - dir.y * dist * sgn + F.dip * 0.5, p.z - dir.z * dist * sgn);
    if (sgn < 0) cam.rotation.set(me.pitch + shP, me.yaw + Math.PI + shY, shR);
    else cam.rotation.set(pitchView, yawView, shR);
  } else {
    cam.position.set(p.x, eyeY + bobY + F.dip, p.z);
    cam.rotation.set(pitchView + F.nod, yawView, F.roll + shR + swimR);
  }

  // FOV: sprint widens a touch, aiming zooms by the gun's zoom.
  const baseFov = set.fov ?? 75;
  cam.fov = baseFov * (1 + 0.15 * F.sprintFov) * zoom * (1 - 0.13 * F.draw * F.draw);
  // Speed lines at the screen edges while sprinting.
  const lines = F.sprintFov > 0.55 && g.cam === 0 && me.alive;
  if (lines !== F.lines) {
    F.lines = lines;
    let el = document.getElementById('speedlines');
    if (!el) { el = document.createElement('div'); el.id = 'speedlines'; document.body.appendChild(el); }
    el.classList.toggle('on', lines);
  }
  cam.updateProjectionMatrix();
  r.shadowFocus = cam.position;
  if (g.particles) g.particles.cam = cam.position;
  r.showHand = g.cam === 0 && me.alive && !me.spectator && !me.disguise && !F.scoped;
}
