// Shooting feel (owned by the feel package): dynamic crosshair, hitmarkers,
// hit/kill/headshot sounds, floating damage numbers, glowing bullet streaks,
// impact sparks + dust, bullet-hole decals, muzzle light, gun sounds, reload /
// equip / empty sounds, damage direction arcs and the sniper scope.
//
// The runtime calls onShotFx for every shot ('shot' fx: { a, b, c, by, item,
// hitBlock, n }) and onHitFx for every hit ('hit'/'splat' fx: { x, y, z, dmg,
// by, target, crit, head }). game/camera.js calls installFeel(game) on the
// first frame; that adds a frame hook, a tick hook and the DOM.
import * as THREE from 'three';
import { getItem } from '../engine/game/items.js';
import { GUNS } from '../engine/game/guns.js';
import { BLOCKS } from '../engine/world/blocks.js';
import { claimShot, onSound, play, playGun } from '../engine/audio.js';
import { glowTexture } from '../engine/render/models.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

// ------------------------------------------------------------ gun profiles

// Per sound class: ADS zoom (FOV multiplier), view kick and real climb per
// shot (degrees), gun push-back, crosshair bloom per shot, casing, tracer.
const CLASSES = {
  pistol: { zoom: 0.82, kick: 1.6, climb: 0.5, back: 0.06, bloom: 0.35, shell: 'brass', streak: 4, width: 0.13, color: 0xffd890, flash: 0.85 },
  smg: { zoom: 0.84, kick: 0.75, climb: 0.2, back: 0.03, bloom: 0.11, shell: 'brass', streak: 4, width: 0.12, color: 0xffd890, flash: 0.8 },
  ar: { zoom: 0.72, kick: 1.1, climb: 0.3, back: 0.045, bloom: 0.15, shell: 'brass', streak: 5, width: 0.14, color: 0xffd27a, flash: 1 },
  lmg: { zoom: 0.75, kick: 1.0, climb: 0.26, back: 0.045, bloom: 0.11, shell: 'brass', streak: 5, width: 0.15, color: 0xffc66a, flash: 1.1 },
  dmr: { zoom: 0.55, kick: 2.2, climb: 0.85, back: 0.08, bloom: 0.45, shell: 'brass', streak: 8, width: 0.16, color: 0xffe0a0, flash: 1.15 },
  sniper: { zoom: 0.32, kick: 4.2, climb: 1.4, back: 0.13, bloom: 0.9, shell: 'brass', streak: 16, width: 0.2, color: 0x8ff4ff, flash: 1.3, scope: true, beam: true },
  shotgun: { zoom: 0.85, kick: 4.0, climb: 1.3, back: 0.14, bloom: 0.6, shell: 'hull', streak: 2.5, width: 0.1, color: 0xffcf7a, flash: 1.5 },
  minigun: { zoom: 0.9, kick: 0.45, climb: 0.09, back: 0.022, bloom: 0.05, shell: 'brass', streak: 5, width: 0.13, color: 0xffb03a, flash: 1 },
  blaster: { zoom: 0.8, kick: 1.0, climb: 0.25, back: 0.04, bloom: 0.15, shell: null, streak: 3.5, width: 0.2, color: 0x7cff6a, flash: 0.9, goo: true },
};
const CLS_WORDS = [['sniper', 'sniper'], ['marksman', 'dmr'], ['dmr', 'dmr'], ['shot', 'shotgun'], ['smg', 'smg'], ['sub', 'smg'], ['pistol', 'pistol'],
  ['hand', 'pistol'], ['lmg', 'lmg'], ['heavy', 'lmg'], ['mini', 'minigun'], ['gatling', 'minigun'], ['blast', 'blaster'], ['goo', 'blaster'], ['laser', 'blaster'],
  ['ar', 'ar'], ['rifle', 'ar'], ['assault', 'ar']];
const profiles = new Map();

function classOf(it) {
  if (it.sound && CLASSES[it.sound]) return it.sound;
  const cls = String(GUNS.find((g) => g.id === it.id)?.cls ?? it.cls ?? '').toLowerCase();
  if (CLASSES[cls]) return cls;
  for (const [w, c] of CLS_WORDS) if (cls && cls.includes(w)) return c;
  if ((it.pellets ?? 1) > 1) return 'shotgun';
  if (it.mat === 'goo' || it.mat === 'blaster' || /blaster/.test(it.id)) return 'blaster';
  if ((it.cooldown ?? 4) <= 1) return 'minigun';
  if ((it.damage ?? 0) >= 12 && (it.cooldown ?? 0) >= 18) return 'sniper';
  if (!it.auto && (it.damage ?? 0) >= 8) return 'dmr';
  if (!it.auto) return 'pistol';
  if ((it.cooldown ?? 3) <= 2) return 'smg';
  if ((it.mag ?? 30) >= 60) return 'lmg';
  return 'ar';
}

// Everything the feel needs to know about a gun item (cached per id).
export function gunFeel(it) {
  if (!it || it.kind !== 'gun') return null;
  let p = profiles.get(it.id);
  if (p && p.src === it) return p;
  const cls = classOf(it);
  const base = CLASSES[cls];
  // Heavier versions of a class (more damage per shot) kick harder and sound deeper.
  const ref = { pistol: 5, smg: 3, ar: 4, lmg: 4, dmr: 9, sniper: 17, shotgun: 2.5, minigun: 4, blaster: 3 }[cls];
  const heavy = clamp(Math.sqrt((it.damage ?? ref) / ref), 0.75, 1.6);
  let kick = base.kick * heavy, climb = base.climb * heavy;
  // recoil from the weapons package: radians of view climb per shot (< 0.3), or degrees.
  if (typeof it.recoil === 'number' && it.recoil > 0) {
    const deg = it.recoil < 0.3 ? it.recoil / DEG : it.recoil;
    climb = deg * 0.45; kick = deg;
  }
  p = { ...base, cls, src: it, kick, climb, back: base.back * Math.min(1.3, heavy), zoom: it.zoom ?? base.zoom, rate: clamp(1 / Math.pow(heavy, 0.6), 0.7, 1.2), sound: CLASSES[it.sound] ? it.sound : cls };
  if (it.mat === 'fire') p.color = 0xffa040;
  else if (it.mat === 'goo') p.color = 0x7cff6a;
  profiles.set(it.id, p);
  return p;
}

// ------------------------------------------------------------ textures

function canvasTex(w, h, draw, nearest = false) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  return t;
}

let TEX = null;
function textures() {
  if (TEX) return TEX;
  // Streak: bright head fading to a transparent tail, soft across the width.
  const streak = canvasTex(128, 32, (c, w, h) => {
    const img = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / (w - 1), v = (y + 0.5) / h * 2 - 1;
      const across = Math.exp(-v * v * 7);
      const core = Math.exp(-v * v * 70);
      const along = Math.pow(u, 1.4) * (u > 0.95 ? (1 - u) / 0.05 * 0.6 + 0.4 : 1);
      const a = clamp(along * (across * 0.42 + core * 1.1), 0, 1);
      const i = (y * w + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = a * 255;
    }
    c.putImageData(img, 0, 0);
  });
  // Pixel-art bullet holes (16x16, three variants), goo splats and scorch marks.
  const pixel = (draw) => canvasTex(16, 16, draw, true);
  const hole = (seed) => pixel((c) => {
    let s = seed;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) + (r() - 0.5) * 1.6;
      if (d < 2.2) c.fillStyle = 'rgba(10,8,14,1)';
      else if (d < 3.4) c.fillStyle = 'rgba(28,24,30,0.95)';
      else if (d < 4.6) c.fillStyle = `rgba(60,52,50,${0.55 + r() * 0.3})`;
      else if (d < 6.2 && r() < 0.28) c.fillStyle = 'rgba(40,34,36,0.5)';
      else continue;
      c.fillRect(x, y, 1, 1);
    }
  });
  const splat = pixel((c) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) + Math.sin(x * 1.7 + y * 2.3) * 1.3;
      if (d < 3) c.fillStyle = 'rgba(150,255,110,0.95)';
      else if (d < 5.2) c.fillStyle = 'rgba(80,200,60,0.85)';
      else if (d < 6.4 && (x * 7 + y * 3) % 5 === 0) c.fillStyle = 'rgba(70,170,50,0.6)';
      else continue;
      c.fillRect(x, y, 1, 1);
    }
  });
  const scorch = pixel((c) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) + Math.sin(x * 2.1 + y * 1.3) * 1.1;
      if (d < 2.5) c.fillStyle = 'rgba(20,10,6,0.95)';
      else if (d < 5.5) c.fillStyle = `rgba(40,22,12,${0.7 - d * 0.08})`;
      else continue;
      c.fillRect(x, y, 1, 1);
    }
  });
  TEX = { streak, holes: [hole(11), hole(57), hole(203)], splat, scorch, glow: glowTexture() };
  return TEX;
}

// ------------------------------------------------------------ the feel system

let current = null;   // the running game's feel (for sound-driven shake)
onSound((name) => {
  if (!current || current.g.disposed) return;
  if (name === 'boom') current.explosion();
});

export function installFeel(g) {
  if (g.feelFx) return g.feelFx;
  if (!g.fx || !g.hud || !g.world || !g.me) return null;
  const S = new ShootFeel(g);
  g.feelFx = S;
  current = S;
  g.frameHooks.push((dt) => S.frame(dt));
  g.tickHooks.push(() => S.tick());
  return S;
}

const el = (tag, cls, parent, html) => { const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; parent.appendChild(e); return e; };

class ShootFeel {
  constructor(g) {
    this.g = g;
    this.tex = textures();
    this.v = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    // DOM: crosshair, hitmarker, scope, damage direction arcs.
    const root = g.hud.root;
    root.classList.add('feel-xhair');
    this.ui = el('div', 'fx-ui', root);
    // The scope sits UNDER the rest of the HUD (first child of the HUD root),
    // so health, ammo and the hotbar stay readable while scoped in.
    this.under = document.createElement('div');
    this.under.className = 'fx-under';
    root.insertBefore(this.under, root.firstChild);
    this.scope = el('div', 'fx-scope', this.under, '<div class="fx-scope-lens"></div><i class="fx-scope-h"></i><i class="fx-scope-v"></i><b class="fx-scope-dot"></b>');
    this.cross = el('div', 'fx-cross', this.ui, '<i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i><b></b>');
    this.hitEl = el('div', 'fx-hit', this.ui, '<i></i><i></i><i></i><i></i>');
    this.dirs = el('div', 'fx-dirs', this.ui);
    this.speedEl = el('div', 'fx-speed', this.under);
    this.slK = -1;
    this.dirList = [];
    this.gap = -1; this.crossState = '';
    // World objects (inside the runtime's fx group, so they go away with the game).
    this.group = new THREE.Group();
    g.fx.add(this.group);
    this.light = new THREE.PointLight(0xffb860, 0, 11, 1.6);
    this.light.position.set(0, -999, 0);
    this.group.add(this.light);
    this.lightI = 0;
    this.tracers = [];
    this.tracerMat = new THREE.MeshBasicMaterial({ map: this.tex.streak, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.decals = [];
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.numbers = [];
    this.flashes = [];
    this.records = [];
    // Local state.
    this.local = false;          // inside a fireGun call for my own shot
    this.callId = 0; this.pullId = -1;
    this.lastBy = null; this.lastByT = 0;
    this.lastHitSound = 0;
    this.lastHeld = undefined;
    this.prevReload = 0; this.reload = null;
    this.prevSwing = 0;
    this.lastDry = 0;
    this.spread = 1;             // current spread multiplier for my shots
    this.enemyAim = false;
    this.aimCheck = 0;
    this.decalCheck = 0;
    this.wrapFireGun();
  }

  get F() { return this.g.feel; }

  // My own shots get the dynamic spread (ADS, movement, bloom) and are marked
  // so their effects can tell them from the host echoing them back.
  wrapFireGun() {
    const g = this.g, S = this;
    const src = Object.getPrototypeOf(g).fireGun?.toString() ?? '';
    const native = /spreadMul/.test(src);
    // The runtime tightens spread itself while aiming (x0.5, snipers x0.15):
    // then our multiplier leaves ADS out so it isn't applied twice.
    this.runtimeAds = /this\.aiming/.test(src);
    if (native) g.spreadMul = (a) => (a === g.me ? S.spread : 1);
    const orig = g.fireGun;
    g.fireGun = function (a, yaw, pitch, o = {}) {
      const mine = a === g.me && !o.remote;
      let it = null, had = false, s0;
      if (mine) {
        S.local = true; S.callId++;
        if (!native) { it = getItem(o.item ?? a.inv?.heldId()); if (it) { had = 'spread' in it; s0 = it.spread; it.spread = (s0 ?? 0.02) * S.spread; } }
      }
      try { return orig.call(this, a, yaw, pitch, o); } finally {
        if (it) { if (had) it.spread = s0; else delete it.spread; }
        if (mine) S.local = false;
      }
    };
  }

  // The runtime adds a raw pitch kick to game.recoil on every tryShoot (even
  // for bots on the host). Our own recoil replaces it.
  tick() { this.g.recoil = 0; }

  // ---------------------------------------------------------- shots

  shot(fx) {
    const g = this.g, me = g.me;
    const it = getItem(fx.item);
    const gf = gunFeel(it) ?? CLASSES.ar;
    const mine = fx.by === g.myId;
    // Replace the runtime's thin line with our streak.
    const tr = g.tracers[g.tracers.length - 1];
    if (tr && tr.life === 0.12) { g.fx.remove(tr.obj); tr.obj.geometry.dispose(); tr.obj.material.dispose(); g.tracers.pop(); }
    if (mine && !this.local && g.role === 'client') return;   // the host echoing my own shot
    const now = performance.now();
    let first;
    if (mine) { first = this.pullId !== this.callId; this.pullId = this.callId; }
    else { first = !(fx.by === this.lastBy && now - this.lastByT < 12); this.lastBy = fx.by; this.lastByT = now; }
    const fp = mine && g.cam === 0 && g.renderer.showHand;
    // Start the streak at the gun we see.
    let a = fx.a;
    if (fp) a = this.muzzleWorld() ?? a;
    else if (!mine || g.cam !== 0) {
      // Someone else (or me in third person): from their gun hand, not their eyes.
      const sh = g.actors.get(fx.by);
      if (sh) {
        const yaw = sh.yaw, cp = Math.cos(sh.pitch ?? 0);
        const fwdX = -Math.sin(yaw) * cp, fwdZ = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw);
        a = { x: fx.a.x + fwdX * 0.75 + rx * 0.32, y: fx.a.y - 0.42 - Math.sin(sh.pitch ?? 0) * 0.5, z: fx.a.z + fwdZ * 0.75 + rz * 0.32 };
      }
    } else if (mine && !g.renderer.showHand && g.cam === 0) { const c = g.renderer.camera.position; const d = g.lookDir(); a = { x: c.x + d.x * 0.5 - Math.cos(me.yaw) * 0.08, y: c.y - 0.12, z: c.z + d.z * 0.5 + Math.sin(me.yaw) * 0.08 }; }
    const color = it?.tracer ?? (fx.c && fx.c !== 0x7cf7ff ? fx.c : gf.color);
    this.addTracer(a, fx.b, color, gf);
    if (mine) this.records.push({ b: fx.b, t: now });
    if (fx.hitBlock && fx.n) this.impact(fx.b, fx.n, gf, it, mine);

    if (!first) return;
    // Sound: our gun's own voice, panned and faded by distance.
    claimShot();
    if (mine) playGun(gf.sound, { vol: 0.9, rate: gf.rate * (0.96 + Math.random() * 0.08) });
    else {
      const sp = this.spatial(fx.a);
      const vol = Math.pow(clamp(1 - sp.d / 70, 0, 1), 1.6) * 0.75;
      if (vol > 0.02) playGun(gf.sound, { vol, pan: sp.pan, rate: gf.rate * (0.94 + Math.random() * 0.1) });
      this.whiz(fx);
    }
    // Muzzle light.
    const lp = mine ? a : fx.a;
    if (!mine) { const d = this.spatial(lp).d; if (d > 45) return; }
    this.light.position.set(lp.x, lp.y, lp.z);
    this.lightI = (gf.goo ? 2.2 : 3.2) * (gf.flash ?? 1);
    this.light.color.setHex(gf.goo ? 0x9cff7a : gf.cls === 'sniper' ? 0xbdf6ff : 0xffb860);
    if (!mine || g.cam !== 0) this.addFlash(fx.a, gf);
    if (mine) this.recoil(gf, it);
  }

  muzzleWorld() {
    const g = this.g, r = g.renderer;
    const ndc = g.fp?.muzzleNDC?.(r.handCamera, this.v);
    if (!ndc || !isFinite(ndc.x)) return null;
    const cam = r.camera;
    const p = this.v2.set(ndc.x, ndc.y, 0.5).unproject(cam).sub(cam.position).normalize();
    return { x: cam.position.x + p.x * 0.9, y: cam.position.y + p.y * 0.9, z: cam.position.z + p.z * 0.9 };
  }

  spatial(p) {
    const m = this.g.me, mp = m.body.pos;
    const dx = p.x - mp.x, dy = p.y - (mp.y + 1.6), dz = p.z - mp.z;
    const d = Math.hypot(dx, dy, dz) || 0.001;
    const side = (dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw)) / d;
    return { d, pan: side * 0.75 };
  }

  // A shot passing close to my head: a short whiz.
  whiz(fx) {
    const me = this.g.me;
    if (!me.alive || fx.by === this.g.myId) return;
    const p = { x: me.body.pos.x, y: me.body.pos.y + 1.6, z: me.body.pos.z };
    const ax = fx.b.x - fx.a.x, ay = fx.b.y - fx.a.y, az = fx.b.z - fx.a.z;
    const L2 = ax * ax + ay * ay + az * az;
    if (L2 < 1) return;
    const t = clamp(((p.x - fx.a.x) * ax + (p.y - fx.a.y) * ay + (p.z - fx.a.z) * az) / L2, 0, 1);
    if (t <= 0.02 || t >= 0.98) return;
    const d = Math.hypot(fx.a.x + ax * t - p.x, fx.a.y + ay * t - p.y, fx.a.z + az * t - p.z);
    if (d < 2.2) play('whiz', { vol: 0.6 * (1 - d / 2.2), pan: this.spatial({ x: fx.a.x + ax * t, y: p.y, z: fx.a.z + az * t }).pan });
  }

  recoil(gf, it) {
    const F = this.F, g = this.g;
    if (!F) return;
    const ads = 1 - 0.35 * F.aim, crouch = g.me.body.sneaking ? 0.82 : 1;
    F.kickV += gf.kick * DEG * 22 * ads * crouch;
    F.kickYawV += (Math.random() - 0.5) * gf.kick * DEG * 12;
    F.climbQ += gf.climb * DEG * ads * crouch;
    F.climbYawQ += (Math.random() - 0.5) * gf.climb * DEG * 0.7;
    F.lastShotT = F.t;
    F.shots++;
    F.bloom = Math.min(1.3, F.bloom + gf.bloom);
    if (gf.cls === 'shotgun' || gf.cls === 'sniper') F.trauma = Math.min(1, F.trauma + 0.18);
    // Firing stops a sprint for a moment.
    // Shooting no longer cancels sprint: run and gun.
  }

  // ---------------------------------------------------------- tracers

  addTracer(a, b, color, gf) {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 0.3) return;
    if (this.tracers.length > 60) this.dropTracer(this.tracers[0]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0.82, 0, 0.82, 0, 0.82, 1, 0.82, 1]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const mesh = new THREE.Mesh(geo, this.tracerMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.group.add(mesh);
    const c = new THREE.Color(color);
    // A hot glowing "bullet" riding the head of the streak.
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: c.clone().lerp(new THREE.Color(0xffffff), 0.45), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    head.renderOrder = 5;
    this.group.add(head);
    const t = { mesh, head, a: { ...a }, b: { ...b }, len, dir: { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len }, age: 0, color: c,
      speed: gf.beam ? 900 : 300, streak: gf.streak ?? 5, width: gf.width ?? 0.12, beam: !!gf.beam, linger: gf.beam ? 0.3 : 0.1 };
    this.tracers.push(t);
    this.updateTracer(t, 0);
  }

  dropTracer(t) {
    this.group.remove(t.mesh, t.head);
    t.mesh.geometry.dispose();
    t.head.material.dispose();
    this.tracers.splice(this.tracers.indexOf(t), 1);
  }

  updateTracer(t, dt) {
    t.age += dt;
    const travel = t.age * t.speed;
    const head = Math.min(t.len, travel);
    const tail = clamp(travel - t.streak, 0, t.len);
    const doneAt = (t.len + t.streak) / t.speed;
    const fade = t.age > doneAt ? 0 : 1;
    const trailFade = clamp(1 - t.age / (t.beam ? t.linger : 0.09), 0, 1);
    if (fade <= 0 && trailFade <= 0 && t.age > doneAt + t.linger) return false;
    const cam = this.g.renderer.camera.position;
    const pos = t.mesh.geometry.attributes.position, col = t.mesh.geometry.attributes.color;
    const P = (d) => ({ x: t.a.x + t.dir.x * d, y: t.a.y + t.dir.y * d, z: t.a.z + t.dir.z * d });
    // Each end's width is clamped by its distance to the camera, so a streak
    // starting at my own muzzle stays a crisp line (a few px) instead of a
    // plank, while other players' streaks seen from the side keep their full
    // glowing thickness and far ones never vanish.
    const wAt = (p, w) => { const d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z); return clamp(w * 1.45, d * 0.008, d * 0.026) / 2; };
    const c = t.color;
    const quad = (o, d0, d1, w, bright, bright0) => {
      const p0 = P(d0), p1 = P(d1);
      const mx = (p0.x + p1.x) / 2 - cam.x, my = (p0.y + p1.y) / 2 - cam.y, mz = (p0.z + p1.z) / 2 - cam.z;
      // side = dir x view, so the ribbon faces the camera
      let sx = t.dir.y * mz - t.dir.z * my, sy = t.dir.z * mx - t.dir.x * mz, sz = t.dir.x * my - t.dir.y * mx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl; sy /= sl; sz /= sl;
      const w0 = wAt(p0, w), w1 = wAt(p1, w);
      pos.setXYZ(o, p0.x - sx * w0, p0.y - sy * w0, p0.z - sz * w0);
      pos.setXYZ(o + 1, p1.x - sx * w1, p1.y - sy * w1, p1.z - sz * w1);
      pos.setXYZ(o + 2, p1.x + sx * w1, p1.y + sy * w1, p1.z + sz * w1);
      pos.setXYZ(o + 3, p0.x + sx * w0, p0.y + sy * w0, p0.z + sz * w0);
      for (const [i, k] of [[o, bright0], [o + 1, bright], [o + 2, bright], [o + 3, bright0]]) col.setXYZ(i, Math.min(1, c.r * k + 0.3 * k), Math.min(1, c.g * k + 0.3 * k), Math.min(1, c.b * k + 0.3 * k));
    };
    // The bright streak flying out, and a fading trail along the whole path.
    quad(0, tail, Math.max(head, tail + 0.01), t.width * (t.beam ? 1.3 : 1), 1.8 * fade, 1.8 * fade);
    const trailEnd = t.beam ? t.len : head;
    const tb = (t.beam ? 1.1 : 0.45) * trailFade;
    quad(4, 0, Math.max(0.01, trailEnd), t.width * (t.beam ? 1.1 * trailFade + 0.2 : 0.6), tb, tb * 0.2);
    // The bullet head glow.
    const hp = P(head);
    const hd = Math.hypot(hp.x - cam.x, hp.y - cam.y, hp.z - cam.z);
    t.head.visible = fade > 0 && head < t.len - 0.05 && !t.beam;
    if (t.head.visible) { t.head.position.set(hp.x, hp.y, hp.z); t.head.scale.setScalar(clamp(t.width * 2.6, hd * 0.012, hd * 0.05)); }
    pos.needsUpdate = true; col.needsUpdate = true;
    return true;
  }

  // ---------------------------------------------------------- impacts

  impact(b, n, gf, it, mine) {
    const g = this.g, P = g.particles;
    const nv = { x: n[0], y: n[1], z: n[2] };
    const cx = Math.floor(b.x - nv.x * 0.02), cy = Math.floor(b.y - nv.y * 0.02), cz = Math.floor(b.z - nv.z * 0.02);
    const id = g.world.get(cx, cy, cz);
    const blk = BLOCKS[id];
    const sp = this.spatial(b);
    if (sp.d > 80) return;
    const pellets = (it?.pellets ?? 1) > 1;
    const px = b.x + nv.x * 0.03, py = b.y + nv.y * 0.03, pz = b.z + nv.z * 0.03;
    if (P) {
      if (gf.goo) {
        P.burst(px, py, pz, [130, 255, 100], pellets ? 3 : 7, { dir: nv, cone: 0.8, speed: 4, gravity: 14, life: [0.25, 0.5], size: 0.06, spread: 0.03 });
        P.burst(px, py, pz, [170, 255, 120], 3, { glow: true, dir: nv, cone: 0.9, speed: 3, gravity: 6, life: [0.1, 0.22], size: 0.05, spread: 0.02 });
      } else {
        P.burst(px, py, pz, gf.cls === 'sniper' ? [150, 240, 255] : [255, 190, 90], pellets ? 3 : 8, { glow: true, dir: nv, cone: 0.8, speed: 9, gravity: 22, life: [0.12, 0.32], size: 0.02, stretch: 0.03, spread: 0.01, drag: 1.5 });
        const col = P.blockColor?.(id);
        if (col) {
          P.burst(px, py, pz, col, pellets ? 2 : 4, { dir: nv, cone: 0.55, speed: 2, gravity: 1.5, life: [0.35, 0.75], size: 0.07, grow: 1.6, drag: 4, spread: 0.05, up: 0.3 });
          P.burst(px, py, pz, col, pellets ? 1 : 3, { dir: nv, cone: 0.85, speed: 4.5, gravity: 16, life: [0.3, 0.6], size: 0.045, spread: 0.02 });
        }
      }
    }
    this.addFlash(b, gf, pellets ? 0.22 : 0.32, nv);
    if (blk?.solid && !blk.liquid) this.addDecal(b, nv, gf, { x: cx, y: cy, z: cz });
    // Impact sound: close ones only, a ricochet now and then.
    if (sp.d < 30 && (!pellets || Math.random() < 0.3)) {
      play('impact', { vol: 0.55 * (1 - sp.d / 30), pan: sp.pan, rate: 0.9 + Math.random() * 0.25 });
      if (!gf.goo && Math.random() < 0.14) play('ricochet', { vol: 0.5 * (1 - sp.d / 30), pan: sp.pan });
    }
    void mine;
  }

  addFlash(p, gf, size = 0.6, nv = null) {
    if (this.flashes.length > 24) { const f = this.flashes.shift(); this.group.remove(f.s); f.s.material.dispose(); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.glow, color: gf.goo ? 0x9cff7a : gf.cls === 'sniper' ? 0xaaf6ff : 0xffd080, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.set(p.x + (nv?.x ?? 0) * 0.05, p.y + (nv?.y ?? 0) * 0.05, p.z + (nv?.z ?? 0) * 0.05);
    s.scale.setScalar(size);
    s.renderOrder = 4;
    this.group.add(s);
    this.flashes.push({ s, life: 0.07, max: 0.07, size });
  }

  addDecal(b, nv, gf, cell) {
    if (this.decals.length >= 90) this.removeDecal(this.decals[0]);
    const tex = gf.goo ? this.tex.splat : gf.cls === 'minigun' && Math.random() < 0.5 ? this.tex.scorch : this.tex.holes[(Math.random() * 3) | 0];
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const m = new THREE.Mesh(this.decalGeo, mat);
    m.position.set(b.x + nv.x * 0.004, b.y + nv.y * 0.004, b.z + nv.z * 0.004);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(nv.x, nv.y, nv.z));
    m.rotateZ(((Math.random() * 4) | 0) * Math.PI / 2);
    const size = gf.goo ? 0.28 + Math.random() * 0.1 : gf.cls === 'shotgun' ? 0.11 : gf.cls === 'sniper' ? 0.2 : 0.14 + Math.random() * 0.03;
    m.scale.setScalar(size);
    m.renderOrder = 2;
    this.group.add(m);
    this.decals.push({ m, life: 9, cell });
  }

  removeDecal(d) {
    this.group.remove(d.m);
    d.m.material.dispose();
    this.decals.splice(this.decals.indexOf(d), 1);
  }

  // ---------------------------------------------------------- hits

  hit(fx) {
    const g = this.g;
    const mine = fx.by === g.myId;
    const target = fx.target ? g.actors.get(fx.target) : null;
    if (fx.target && fx.target === g.myId && fx.by && fx.by !== g.myId) this.damageFrom(fx.by);
    if (!mine || !target || fx.dmg == null) return;
    // Kill? The host has already applied the damage; a client estimates.
    const kill = g.role === 'client' ? (!target.alive || target.hp - fx.dmg <= 0.01) : (!target.alive || target.hp <= 0);
    let head = !!fx.head;
    if (!head && fx.k === 'splat') {
      const now = performance.now();
      this.records = this.records.filter((r) => now - r.t < 700);
      const tp = target.body.pos, h = target.body.h ?? 1.8;
      for (let i = this.records.length - 1; i >= 0; i--) {
        const r = this.records[i];
        if (Math.hypot(r.b.x - tp.x, r.b.z - tp.z) < 1.1 && r.b.y > tp.y - 0.2 && r.b.y < tp.y + h + 0.3) {
          head = r.b.y - tp.y >= h * 0.78;
          this.records.splice(i, 1);
          break;
        }
      }
    }
    this.hitmarker(kill ? 'kill' : head ? 'head' : fx.crit ? 'crit' : 'hit');
    this.number(fx, target, kill, head || fx.crit);
    const now = performance.now();
    if (kill) { if (!target.data?.feelKillSound || now - target.data.feelKillSound > 500) { play('kill', { vol: 0.9 }); if (target.data) target.data.feelKillSound = now; } }
    else if (now - this.lastHitSound > 45) {
      this.lastHitSound = now;
      if (fx.k === 'splat') play(head ? 'headshot' : 'hitmark', { vol: 0.8, rate: 0.95 + Math.random() * 0.1 });
    }
  }

  hitmarker(kind) {
    const e = this.hitEl;
    e.className = `fx-hit ${kind}`;
    const big = kind === 'kill' ? 1.6 : kind === 'head' ? 1.4 : 1.25;
    e.getAnimations?.().forEach((a) => a.cancel());
    e.animate?.([
      { opacity: 1, transform: `translate(-50%, -50%) scale(${big}) rotate(45deg)` },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(45deg)', offset: 0.25 },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(45deg)', offset: 0.55 },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.92) rotate(45deg)' },
    ], { duration: kind === 'kill' ? 560 : kind === 'head' ? 420 : 340, easing: 'ease-out', fill: 'forwards' });
  }

  // Floating damage numbers: canvas sprites, merged per target for a moment
  // (shotgun pellets add up into one number).
  number(fx, target, kill, crit) {
    const now = performance.now();
    let n = this.numbers.find((x) => x.target === target.id && now - x.born < 160 && !x.kill);
    if (n) { n.value += fx.dmg; n.kill = kill; n.crit = n.crit || crit; n.pop = 1; this.drawNumber(n); return; }
    if (this.numbers.length > 30) this.dropNumber(this.numbers[0]);
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 112;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    s.renderOrder = 20;
    // Alternate sides so a burst of hits fans out instead of stacking.
    this.numSide = -(this.numSide ?? 1);
    const side = this.numSide * (0.25 + Math.random() * 0.45);
    const yaw = this.g.me.yaw;
    const top = target.body.pos.y + (target.body.h ?? 1.8);
    s.position.set(target.body.pos.x + Math.cos(yaw) * side * 0.6, Math.max(fx.y ?? top - 0.4, top - 0.3) + 0.25, target.body.pos.z - Math.sin(yaw) * side * 0.6);
    this.group.add(s);
    n = { s, cv, tex, target: target.id, born: now, age: 0, life: kill ? 1.25 : 1.05, value: fx.dmg, kill, crit, pop: 1, vx: Math.cos(yaw) * side * 1.6, vz: -Math.sin(yaw) * side * 1.6, vy: 3.4 };
    this.numbers.push(n);
    this.drawNumber(n);
  }

  drawNumber(n) {
    const c = n.cv.getContext('2d');
    c.clearRect(0, 0, n.cv.width, n.cv.height);
    const v = n.value;
    const txt = String(Math.max(1, Math.round(v)));
    // White for chip damage, warming through yellow and orange to red for
    // big hits; headshots gold, kills hot red.
    const col = n.kill ? ['#ff8a7a', '#ff2448'] : n.crit ? ['#fff6b0', '#ffb800'] : v >= 20 ? ['#ff9a6a', '#ff4a2a'] : v >= 12 ? ['#ffc87a', '#ff8a1a'] : v >= 6 ? ['#fff3a8', '#ffd23f'] : ['#ffffff', '#d8e2ff'];
    const size = n.kill ? 80 : n.crit ? 74 : v >= 12 ? 68 : 60;
    c.font = `${size}px "Lilita One", "Rubik", system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const x = 128, y = 58;
    c.lineJoin = 'round';
    // Chunky dark outline with a drop shadow, then the gradient fill and a
    // light rim on top: reads on sky, walls and other numbers alike.
    c.lineWidth = 14; c.strokeStyle = 'rgba(20,10,34,0.96)';
    c.strokeText(txt, x + 2, y + 5);
    c.strokeText(txt, x, y + 1);
    const grad = c.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    grad.addColorStop(0, col[0]); grad.addColorStop(1, col[1]);
    c.fillStyle = grad;
    c.fillText(txt, x, y);
    c.save(); c.globalAlpha = 0.5; c.lineWidth = 2; c.strokeStyle = '#fff'; c.beginPath(); c.rect(0, 0, 256, y - size * 0.18); c.clip(); c.strokeText(txt, x, y); c.restore();
    n.tex.needsUpdate = true;
    n.scaleBase = n.kill ? 1.3 : n.crit ? 1.18 : v >= 12 ? 1.08 : 1;
  }

  dropNumber(n) {
    this.group.remove(n.s);
    n.s.material.dispose(); n.tex.dispose();
    this.numbers.splice(this.numbers.indexOf(n), 1);
  }

  // A red arc toward whoever hurt me.
  damageFrom(byId) {
    let d = this.dirList.find((x) => x.by === byId);
    if (!d) {
      if (this.dirList.length > 5) { const o = this.dirList.shift(); o.e.remove(); }
      d = { by: byId, e: el('div', 'fx-dir', this.dirs, '<i></i>'), life: 0 };
      this.dirList.push(d);
    }
    d.life = 1.4;
  }

  // Explosion: shake by distance (sound hook + the burst the runtime just made).
  explosion() {
    const g = this.g, F = this.F, last = g.particles?.last;
    if (!F) return;
    let k = 0.55;
    if (last && performance.now() - last.t < 50) k = clamp(1.15 - this.spatial(last).d / 26, 0, 1);
    F.trauma = Math.min(1, F.trauma + k);
  }

  // ---------------------------------------------------------- per frame

  frame(dt) {
    const g = this.g, F = this.F, me = g.me;
    if (g.disposed || !F) return;
    dt = Math.min(0.1, dt);
    current = this;
    const held = getItem(me.inv?.heldId?.());
    const gf = gunFeel(held);

    // Equip, reload, empty-trigger and melee swing sounds.
    if (held?.id !== this.lastHeld) {
      if (this.lastHeld !== undefined && gf) play('equip', { vol: 0.8 });
      this.lastHeld = held?.id;
      this.reload = null;
    }
    if (me.reload > 0 && this.prevReload <= 0 && gf) this.reload = { gf, t: 0, total: Math.max(0.3, (getItem(me.reloadItem)?.reloadTicks ?? 30) / 20), done: new Set() };
    if (me.reload <= 0) this.reload = null;
    this.prevReload = me.reload;
    if (this.reload) this.reloadSounds(dt);
    const inp = g.input;
    if (gf && inp?.mouse.leftPressed && inp.locked && !g.ui && me.alive && me.reload <= 0 && (me.ammo?.[held.id] ?? held.mag) <= 0 && performance.now() - this.lastDry > 220) {
      this.lastDry = performance.now(); play('dry', { vol: 0.9 });
    }
    if (!gf && me.swing > this.prevSwing + 0.25 && me.swing >= 0.95 && held && (held.kind === 'sword' || held.kind === 'axe')) play(held.id === 'claws' ? 'claw' : 'swing', { vol: 0.6, rate: 0.9 + Math.random() * 0.2 });
    this.prevSwing = me.swing;

    // Spread multiplier for my next shot, and bloom recovery.
    F.bloom = Math.max(0, F.bloom - dt * (F.t - F.lastShotT > 0.15 ? 3.2 : 0.8));
    const b = me.body;
    const moveSpread = (1 + 0.45 * Math.min(1, F.move)) * (b.sprinting ? 1.2 : 1) * (b.sneaking ? 0.75 : 1) * (1 + F.bloom * 0.9);
    this.crossSpread = moveSpread * (1 - 0.68 * F.aim);
    this.spread = this.runtimeAds ? moveSpread * (1 - 0.35 * F.aim) : this.crossSpread;

    // Speed lines at the screen edges while sprinting.
    const sl = F.sprintFov * clamp((F.speed - 4) / 3, 0, 1) * (me.alive ? 1 : 0);
    const slK = sl < 0.02 ? 0 : Math.round(sl * 20) / 20;
    if (slK !== this.slK) { this.slK = slK; this.speedEl.style.opacity = (slK * 0.55).toFixed(2); this.speedEl.classList.toggle('on', slK > 0); }

    this.updateCrosshair(dt, held, gf);
    this.updateWorld(dt);
    this.updateDirs(dt);
  }

  reloadSounds(dt) {
    const R = this.reload;
    R.t += dt;
    const p = R.t / R.total;
    const at = (k, frac, fn) => { if (p >= frac && !R.done.has(k)) { R.done.add(k); fn(); } };
    const cls = R.gf.cls;
    if (R.gf.goo) {
      at('out', 0.15, () => play('cell_out', { vol: 0.8 }));
      at('in', 0.6, () => play('cell_in', { vol: 0.8 }));
    } else if (cls === 'shotgun') {
      at('s1', 0.3, () => play('shell_in', { vol: 0.9 }));
      at('s2', 0.45, () => play('shell_in', { vol: 0.9, rate: 1.05 }));
      at('s3', 0.6, () => play('shell_in', { vol: 0.9, rate: 0.97 }));
      at('rack', 0.82, () => play('rack', { vol: 0.9, rate: 0.85 }));
    } else {
      at('out', 0.16, () => play('mag_out', { vol: 0.9 }));
      at('in', 0.62, () => play('mag_in', { vol: 0.9 }));
      if (cls !== 'smg' && cls !== 'minigun') at('rack', 0.8, () => play('rack', { vol: 0.85, rate: cls === 'sniper' ? 0.85 : 1 }));
    }
  }

  updateCrosshair(dt, held, gf) {
    const g = this.g, F = this.F, me = g.me, r = g.renderer;
    const show = me.alive && !me.spectator && !g.ui;
    // Enemy under the crosshair (checked every other frame).
    if (show && (this.aimCheck = (this.aimCheck + 1) % 2) === 0) {
      const e = g.eye(), d = g.lookDir();
      const range = held?.kind === 'gun' ? (held.range ?? 40) : 6;
      const hitB = (g.shotRay ? g.shotRay.bind(g) : g.world.raycast.bind(g.world))(e.x, e.y, e.z, d.x, d.y, d.z, range);   // same ray as the bullet
      const act = g.rayActor(me, e, d, hitB ? hitB.dist : range);
      this.enemyAim = !!(act && act.actor.alive && !act.actor.hidden && g.isEnemy?.(me, act.actor));
    }
    let gap, len = 7, alpha = 1, dot = 1;
    if (gf) {
      const base = held.spread ?? 0.02;
      const ang = base * (this.crossSpread ?? this.spread) * (me.body.onGround ? 1 : 1.8) * Math.max(1, Math.sqrt(held.pellets ?? 1) * 0.6);
      const fov = r.camera.fov * DEG;
      gap = 3 + Math.tan(ang) / Math.tan(fov / 2) * (window.innerHeight / 2);
      gap = Math.min(gap, 90);
      len = gf.cls === 'shotgun' ? 7 : gf.cls === 'sniper' || gf.cls === 'dmr' ? 10 : 9;
      alpha = 1 - smoothstep(F.aim);
      dot = alpha;   // the sight reticle (or scope) replaces the dot when aiming
      if (me.reload > 0) alpha *= 0.5;
    } else {
      gap = 3; len = 6;
    }
    const state = `${show ? 1 : 0}|${this.enemyAim ? 1 : 0}|${gf ? 'g' : 'm'}`;
    if (state !== this.crossState) {
      this.crossState = state;
      this.cross.classList.toggle('hidden', !show);
      this.cross.classList.toggle('enemy', this.enemyAim);
      this.cross.classList.toggle('melee', !gf);
    }
    if (Math.abs(gap - this.gap) > 0.3 || this.lastLen !== len) { this.gap = gap; this.lastLen = len; this.cross.style.setProperty('--gap', `${gap.toFixed(1)}px`); this.cross.style.setProperty('--len', `${len}px`); }
    const a = alpha.toFixed(2), dA = dot.toFixed(2);
    if (a !== this.lastA || dA !== this.lastDot) { this.lastA = a; this.lastDot = dA; this.cross.style.setProperty('--a', a); this.cross.style.setProperty('--dot', dA); }
    // Scope overlay for scoped guns at full aim.
    const scoped = !!(F.scoped && show);
    if (scoped !== this.scoped) { this.scoped = scoped; this.scope.classList.toggle('on', scoped); }
    // Other guns: a sight reticle floating over the optic while aiming.
    const sightOn = !!(gf && !gf.scope && show && F.aim > 0.7 && !(me.reload > 0));
    const sightKind = gf && ['pistol', 'shotgun', 'blaster'].includes(gf.cls) ? 'iron' : 'dot';
    if (!this.sight) this.sight = el('div', 'fx-sight', this.ui, '<i class="fx-sight-ring"></i><b class="fx-sight-dot"></b>');
    const sKey = `${sightOn}|${sightKind}`;
    if (sKey !== this.sightKey) { this.sightKey = sKey; this.sight.classList.toggle('on', sightOn); this.sight.dataset.kind = sightKind; }
  }

  updateWorld(dt) {
    const g = this.g;
    // Muzzle light.
    this.lightI *= Math.exp(-dt * 38);
    if (this.lightI < 0.02) this.lightI = 0;
    this.light.intensity = this.lightI;
    for (let i = this.tracers.length - 1; i >= 0; i--) { const t = this.tracers[i]; if (!this.updateTracer(t, dt)) this.dropTracer(t); }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) { this.group.remove(f.s); f.s.material.dispose(); this.flashes.splice(i, 1); continue; }
      const k = f.life / f.max;
      f.s.material.opacity = k;
      f.s.scale.setScalar(f.size * (1.3 - 0.3 * k));
    }
    // Decals fade out after a while, and vanish with their block.
    const check = (this.decalCheck += dt) > 0.5;
    if (check) this.decalCheck = 0;
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      if (d.life <= 0 || (check && !BLOCKS[g.world.get(d.cell.x, d.cell.y, d.cell.z)]?.solid)) { this.removeDecal(d); continue; }
      if (d.life < 2) d.m.material.opacity = d.life / 2;
    }
    // Damage numbers: pop, rise, drift and fade; constant size on screen.
    const cam = g.renderer.camera;
    const fovK = Math.tan(cam.fov * DEG / 2) / Math.tan(37.5 * DEG);
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.age += dt;
      if (n.age >= n.life) { this.dropNumber(n); continue; }
      // Pop out and up, then hang and settle (a light arc, not a float).
      n.vy -= dt * 7.5;
      n.vy *= Math.exp(-dt * 2.2);
      n.s.position.x += n.vx * dt; n.s.position.y += n.vy * dt; n.s.position.z += n.vz * dt;
      n.vx *= Math.exp(-dt * 5); n.vz *= Math.exp(-dt * 5);
      n.pop = Math.max(0, n.pop - dt * 6);
      const dist = cam.position.distanceTo(n.s.position);
      const pop = n.pop > 0.7 ? 1 + (1 - n.pop) / 0.3 * 0.7 : 1 + n.pop / 0.7 * 0.7;   // quick swell, slower settle
      const sz = 0.15 * Math.max(3, dist) * fovK * n.scaleBase * pop * (n.age > n.life - 0.25 ? 0.85 + 0.15 * (n.life - n.age) / 0.25 : 1);
      n.s.scale.set(sz * 2.3, sz, 1);
      n.s.material.opacity = n.age > n.life - 0.3 ? (n.life - n.age) / 0.3 : 1;
    }
  }

  updateDirs(dt) {
    const g = this.g, me = g.me;
    for (let i = this.dirList.length - 1; i >= 0; i--) {
      const d = this.dirList[i];
      d.life -= dt;
      const src = g.actors.get(d.by);
      if (d.life <= 0) { d.e.remove(); this.dirList.splice(i, 1); continue; }
      if (src) {
        const dx = src.body.pos.x - me.body.pos.x, dz = src.body.pos.z - me.body.pos.z;
        // Angle on screen: 0 = straight ahead, clockwise positive.
        const ahead = -dx * Math.sin(me.yaw) - dz * Math.cos(me.yaw);
        const right = dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw);
        d.ang = Math.atan2(right, ahead);
      }
      d.e.style.transform = `translate(-50%, -50%) rotate(${(d.ang ?? 0).toFixed(3)}rad)`;
      d.e.style.opacity = Math.min(1, d.life / 0.5).toFixed(2);
    }
  }
}

const smoothstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export function onShotFx(game, fx) {
  const S = game.feelFx ?? installFeel(game);
  S?.shot(fx);
}

export function onHitFx(game, fx) {
  const S = game.feelFx ?? installFeel(game);
  S?.hit(fx);
}
