// First-person hand and held item. Blocks and tools keep Minecraft 1.8's
// ItemRenderer chain (translate/rotate/scale, the equip dip); guns, claws and
// swords get their own animated poses: hip / aim-down-sights / sprint, recoil
// kick on springs, reload with a dropping magazine, equip raise, smooth walk
// sway, look sway and idle breathing, claw swipes and sword slashes.
//
// Motion state comes from game/camera.js through `this.feel` (walk phase,
// speed, aim/sprint blends, shots fired, landing dip...). Without it the hand
// falls back to the runtime's walked/bob values.
import * as THREE from 'three';
import { getItem } from '../game/items.js';
import { createFirstPersonArm, glowTexture, heldItemObject } from './models.js';

const DEG = Math.PI / 180;
const PI = Math.PI;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// Held things that swing like a weapon (every tool, not just swords).
const SWINGY = new Set(['sword', 'axe', 'pickaxe', 'shovel', 'hoe', 'shears', 'rod', 'tool']);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
const ZERO_ROT = new THREE.Euler();
const easeOutBack = (x) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

// Display transforms (Minecraft's model "firstperson" values), kept here so
// they're easy to tweak.
// Procedural bow: two curved limbs and a leather grip, a string from tip to
// tip through a nock point that can be pulled back, and an arrow shown on it.
const BOW_S = 0.46;   // the bow's size in your hand
function makeBow(item) {
  const group = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: item.id?.includes('power') ? 0x6a4a8a : item.id?.includes('punch') ? 0x8a3a2a : 0x8a5a2b });
  const dark = new THREE.MeshLambertMaterial({ color: 0x3a2516 });
  const tipM = new THREE.MeshLambertMaterial({ color: 0xd8c8a0 });
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const L = 0.5, N = 9;
  // Limb curve (t: 0 grip .. 1 tip), mirrored below: the limbs bend back
  // toward the archer (+z, where the string is) and the tips flick forward
  // again (a recurve), leaving a clear gap between grip and string.
  const at = (t) => ({ y: L * t, z: 0.2 * t * t - (t > 0.78 ? 0.3 * (t - 0.78) : 0) });
  const light = new THREE.MeshLambertMaterial({ color: new THREE.Color(wood.color).offsetHSL(0, 0, 0.12) });
  for (const sg of [1, -1]) for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, a = at(t0), b = at(t1);
    const w = 0.07 - 0.035 * t0;
    const seg = box(w, Math.hypot(b.y - a.y, b.z - a.z) + 0.02, w * 1.1, i % 3 === 1 ? light : wood);
    seg.position.set(0, sg * (a.y + b.y) / 2, (a.z + b.z) / 2);
    seg.rotation.x = sg * Math.atan2(b.z - a.z, b.y - a.y);
    group.add(seg);
  }
  // Leather grip with two wraps, and horn tips where the string ties on.
  group.add(box(0.085, 0.2, 0.09, dark));
  for (const yy of [-0.075, 0.075]) { const r = box(0.095, 0.022, 0.1, tipM); r.position.y = yy; group.add(r); }
  for (const sg of [1, -1]) { const t = box(0.045, 0.06, 0.045, tipM); const p = at(1); t.position.set(0, sg * p.y, p.z); group.add(t); }
  // String: two thin pieces from each tip to the nock point.
  const strM = new THREE.MeshBasicMaterial({ color: 0xf2efe6 });
  const strings = [0, 1].map(() => { const m = box(0.008, 1, 0.008, strM); group.add(m); return m; });
  // Arrow: shaft, steel head, fletching.
  const arrow = new THREE.Group();
  const shaft = box(0.014, 0.014, 0.66, new THREE.MeshLambertMaterial({ color: 0xc8a070 })); shaft.position.z = -0.33; arrow.add(shaft);
  const head = box(0.04, 0.04, 0.07, new THREE.MeshLambertMaterial({ color: 0x8a8f9c })); head.position.z = -0.68; head.rotation.z = Math.PI / 4; arrow.add(head);
  for (const [rx, ry] of [[1, 0], [0, 1]]) { const f = box(0.004 + 0.05 * rx, 0.004 + 0.05 * ry, 0.1, new THREE.MeshLambertMaterial({ color: 0xffffff })); f.position.z = -0.04; arrow.add(f); }
  arrow.visible = false;
  group.add(arrow);
  const tipP = at(1);
  const setPull = (pull, showArrow) => {
    const nz = tipP.z + pull;                                  // nock point (toward the viewer as you draw)
    [1, -1].forEach((sg, i) => {
      const m = strings[i];
      m.position.set(0, sg * tipP.y / 2, (tipP.z + nz) / 2);
      m.scale.y = Math.hypot(tipP.y, nz - tipP.z);
      m.rotation.x = -sg * Math.atan2(nz - tipP.z, tipP.y);
    });
    arrow.visible = showArrow;
    arrow.position.set(-0.03, 0, nz);
  };
  setPull(0, false);
  return { group, setPull };
}

export const FP = {
  base: [0.56, -0.5, -0.8],
  item: { t: [0.02, 0.22, 0.1], ry: -110, rz: 30, s: 1.15 },
  block: { ry: 135, s: 0.4 },
  // Empty hand: shoulder just off the bottom-right of the screen, arm aimed
  // up and in toward the crosshair, twisted so the palm side shows.
  arm: { shoulder: [0.6, -0.76, -0.42], dir: [-0.38, 0.55, -0.74], roll: 35 },
  // Guns: hip pose (camera space) and scale; ADS is computed from the gun's box.
  gun: { hip: [0.22, -0.22, -0.44], ry: 96, rz: 3, s: 0.72 },
  // Gun pose offsets (camera space, blocks / degrees), blended in by sprint,
  // reload and equip. p = pitch (muzzle up), yw = yaw (muzzle toward the
  // middle), r = roll (top leans left). Rotations pivot on the gun's centre.
  pose: {
    sprint: { x: -0.03, y: 0.01, z: 0.015, p: -11, yw: 38, r: 28 },
    reload: { x: -0.11, y: 0.1, z: 0.03, p: 16, yw: 24, r: 34 },
    lowered: { x: 0, y: -0.5, z: 0, p: -34, yw: 0, r: 18 },
  },
};

// Builds a matrix the way GL's matrix stack does (each call post-multiplies).
class Stack {
  constructor() { this.m = new THREE.Matrix4(); this.t = new THREE.Matrix4(); this.axis = new THREE.Vector3(); }
  reset() { this.m.identity(); return this; }
  translate(x, y, z) { this.m.multiply(this.t.makeTranslation(x, y, z)); return this; }
  rotate(deg, x, y, z) {
    if (!deg) return this;
    this.m.multiply(this.t.makeRotationAxis(this.axis.set(x, y, z), deg * DEG));
    return this;
  }
  scale(x, y = x, z = x) { this.m.multiply(this.t.makeScale(x, y, z)); return this; }
}

// Minecraft view bobbing (kept for callers that still import it).
export function applyBobbing(gl, walked, bob, tilt) {
  const w = walked * PI;
  gl.translate(Math.sin(w) * bob * 0.5, -Math.abs(Math.cos(w) * bob), 0);
  gl.rotate(Math.sin(w) * bob * 3, 0, 0, 1);
  gl.rotate(Math.abs(Math.cos(w - 0.2) * bob) * 5, 1, 0, 0);
  gl.rotate(tilt, 1, 0, 0);
}

// Damped spring toward 0, integrated in small steps so it's stable at any fps.
function spring(o, k, c, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
  for (let i = 0; i < n; i++) { o.v += (-k * o.x - c * o.v) * h; o.x += o.v * h; }
}

let slashTex = null;
function slashTexture() {
  if (slashTex) return slashTex;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * 26;
    for (const [w, col] of [[14, 'rgba(160,255,120,0.35)'], [6, 'rgba(235,255,220,0.95)']]) {
      c.strokeStyle = col; c.lineWidth = w;
      c.beginPath();
      c.moveTo(24 + off, 10); c.quadraticCurveTo(70 + off, 50, 52 + off, 118);
      c.stroke();
    }
  }
  slashTex = new THREE.CanvasTexture(cv);
  slashTex.colorSpace = THREE.SRGBColorSpace;
  return slashTex;
}

let starTex = null, flameTex = null;
// A pixel-ish four/eight point burst for muzzle flashes.
function flashStarTexture() {
  if (starTex) return starTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  c.translate(32, 32);
  for (let i = 0; i < 8; i++) {
    const len = i % 2 ? 18 : 30, w = i % 2 ? 3 : 5;
    c.rotate(Math.PI / 4);
    const g = c.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(0, -w); c.lineTo(len, 0); c.lineTo(0, w); c.closePath(); c.fill();
  }
  const r = c.createRadialGradient(0, 0, 0, 0, 0, 12);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = r; c.fillRect(-12, -12, 24, 24);
  starTex = new THREE.CanvasTexture(cv);
  return starTex;
}
// A flame tongue: hot at the muzzle end (left), fading to the tip.
function flameTexture() {
  if (flameTex) return flameTex;
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 32;
  const c = cv.getContext('2d');
  const img = c.createImageData(64, 32);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    const u = x / 63, v = (y + 0.5) / 16 - 1;
    const width = 0.15 + 0.85 * Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * (1 - u * 0.7);
    const a = Math.max(0, 1 - Math.abs(v) / width) * (1 - Math.pow(u, 1.5));
    const i = (y * 64 + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, a * 300);
  }
  c.putImageData(img, 0, 0);
  flameTex = new THREE.CanvasTexture(cv);
  return flameTex;
}

// Box of an object in its parent's space, ignoring whatever pose the parent
// had last frame.
function localBox(obj, parent) {
  const saved = parent.matrixWorld.clone();
  parent.matrixWorld.identity();
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  parent.matrixWorld.copy(saved);
  return box;
}

// A named marker node's position (and its parent's matrix) in the parent
// group's local space, ignoring the parent's current pose.
function localMarker(obj, parent, name) {
  const n = obj.getObjectByName(name);
  if (!n) return null;
  // Chain the local matrices from the marker up to (not including) parent.
  // (getWorldPosition would also apply parent's current pose, which made the
  // muzzle drift after the first gun.)
  const toParent = (node) => {
    const m = new THREE.Matrix4();
    for (let o = node; o && o !== parent; o = o.parent) { if (o.matrixAutoUpdate) o.updateMatrix(); m.premultiply(o.matrix); }
    return m;
  };
  const p = new THREE.Vector3().applyMatrix4(toParent(n));
  const pm = n.parent ? toParent(n.parent) : new THREE.Matrix4();
  return { node: n, p, parentMatrix: pm };
}

const _pv = new THREE.Vector3(), _pq = new THREE.Quaternion();

export class FirstPerson {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.matrixAutoUpdate = false;
    scene.add(this.root);
    this.gl = new Stack();
    this.shownId = undefined;
    this.shownTint = undefined;
    this.targetId = null;
    this.equip = 0;          // 0 = held up, 1 = lowered out of view
    this.raise = 1;          // 0..1 progress of the raise after a swap
    this.arm = null;
    this.armKey = '';
    this.obj = null;
    this.q = new THREE.Quaternion();
    this.rm = new THREE.Matrix4();
    this.down = new THREE.Vector3(0, -1, 0);
    this.aim = new THREE.Vector3();
    this.v3 = new THREE.Vector3();
    this.feel = null;        // set by game/camera.js every frame
    this.t = 0;
    // Recoil springs: z (pushed back), pitch (muzzle up, degrees), roll, side.
    this.kz = { x: 0, v: 0 }; this.kp = { x: 0, v: 0 }; this.kr = { x: 0, v: 0 }; this.kx = { x: 0, v: 0 };
    this.lastShots = null;
    this.lastShotFlag = false;
    this.flashT = 0;
    this.swingT = 1; this.swingStart = -9; this.prevSwing = 0; this.swingSide = 1;
    this.reloadP = null; this.reloadEnv = 0;
    this.spinV = 0;
    // Per-shot follow-through (shotgun pump, sniper bolt, pistol snap), a
    // rumble that builds while an automatic keeps firing, and barrel smoke
    // after a long burst.
    this.cycT = 9; this.cycKind = null; this.heat = 0; this.wasFiring = false;
    this.smoke = []; this.smokeLeft = 0; this.smokeAcc = 0;
    // Muzzle light for the hand scene (always present so shaders never recompile).
    this.flashLight = new THREE.PointLight(0xffc27a, 0, 2.6, 2);
    // Shell casings live in hand-camera space: this group cancels the root's pose.
    this.shellRoot = new THREE.Group();
    this.shellRoot.matrixAutoUpdate = false;
    this.shells = [];
    this.shellGeo = { brass: new THREE.BoxGeometry(0.011, 0.011, 0.034), hull: new THREE.BoxGeometry(0.018, 0.018, 0.046) };
    this.shellMat = {
      brass: new THREE.MeshLambertMaterial({ color: 0xd9a03c, emissive: 0x2a1800 }),
      hull: new THREE.MeshLambertMaterial({ color: 0xc8352c, emissive: 0x240404 }),
    };
    this.rootInv = new THREE.Matrix4();
    this.slash = null;
  }

  setPlayer(team, name, look = null, color = null) {
    const key = `${team}|${name}|${look ? JSON.stringify(look) : ''}|${color}`;
    if (key === this.armKey) return;
    this.armKey = key;
    this.arm = createFirstPersonArm({ team, name, look, color });
    this.shownId = undefined;
  }

  build(id, tint) {
    this.root.clear();
    this.root.add(this.flashLight, this.shellRoot);
    this.flash = null;
    this.mag = null;
    this.leftArm = null;
    this.gunBox = null;
    this.clawArms = null;
    this.slash = null;
    this.shownId = id;
    this.shownTint = tint;
    this.reloadP = null;
    const item = getItem(id);
    if (!item) {
      this.obj = this.arm;
      if (this.arm) this.root.add(this.arm);
      return;
    }
    this.bow = null;
    this.obj = item.kind === 'bow' ? (this.bow = makeBow(item)).group : heldItemObject(id, tint);
    if (this.bow && this.arm) this.addBowArm();
    this.obj.updateMatrix();
    this.obj.matrixAutoUpdate = false;
    this.root.add(this.obj);
    if (item.kind === 'gun') this.setupGun(item);
    if (item.id === 'claws' && this.arm) {
      this.root.remove(this.obj);
      this.obj = new THREE.Group();
      this.clawArms = [];
      for (const side of [1, -1]) {
        const a = this.arm.clone(true);
        // The arm model hangs down (-y) from the shoulder: +90 degrees about x
        // points it forward, a little more lifts the claws into view. Slimmer
        // than a full arm so the pair frames the view instead of filling it.
        a.rotation.x = Math.PI / 2 + 0.16;
        a.rotation.z = side * 0.06;
        a.position.set(side * 0.37, -0.34, 0.02);
        a.scale.set(side < 0 ? -0.8 : 0.8, 1.02, 0.8);
        a.userData.base = { p: a.position.clone(), r: a.rotation.clone(), side };
        this.obj.add(a);
        this.clawArms.push(a);
      }
      this.obj.userData.claws = true;
      this.root.add(this.obj);
      // Three glowing claw streaks shown during a swipe.
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: slashTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      m.renderOrder = 5;
      m.visible = false;
      this.shellRoot.add(m);
      this.slash = m;
    }
  }

  // Bow: your arm comes up from the bottom right and the fist closes on the
  // grip, so the bow is clearly held (in bow space: limbs on y, string at +z).
  addBowArm() {
    const k = 0.7 / BOW_S;                        // undo the bow's scale-down
    const g = new THREE.Group();
    g.add(this.arm.clone(true));
    const hand = new THREE.Vector3(0.02, -0.02, 0.06);
    const dir = hand.clone().sub(new THREE.Vector3(1.5, -0.95, 0.9)).normalize();
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    g.position.copy(hand).addScaledVector(dir, -0.62 * k * 1.1);
    g.scale.set(0.5 * k, 1.1 * k, 0.5 * k);
    this.obj.add(g);
  }

  // Gun: arms on grip and foregrip, muzzle flash, and a magazine to animate.
  setupGun(item) {
    const box = localBox(this.obj, this.root);
    this.gunBox = box;
    if (this.arm) this.addGunArms(box);
    const len = box.max.x - box.min.x, h = box.max.y - box.min.y, d = box.max.z - box.min.z;
    // Muzzle flash at the barrel tip: a camera-facing star burst, a hot core,
    // and flame petals along the barrel (seen from the side as forward jets).
    // The weapons package marks the barrel tip ('muzzle'); fall back to the box.
    const mz = localMarker(this.obj, this.root, 'muzzle');
    const tip = mz ? mz.p.clone().add(new THREE.Vector3(0.03, 0, 0)) : new THREE.Vector3(box.max.x + 0.04, box.min.y + h * 0.62, 0);
    this.gunCenter = box.getCenter(new THREE.Vector3());
    const flash = new THREE.Group();
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffa44a, opacity: 0.85, ...add }));
    glow.scale.set(0.62, 0.62, 1);
    const starS = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashStarTexture(), color: 0xffe2a0, ...add }));
    starS.scale.set(0.36, 0.36, 1);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, ...add }));
    core.scale.set(0.13, 0.13, 1);
    const petalMat = new THREE.MeshBasicMaterial({ map: flameTexture(), color: 0xffd080, side: THREE.DoubleSide, ...add });
    const petalGeo = new THREE.PlaneGeometry(0.42, 0.13);
    petalGeo.translate(0.19, 0, 0);
    const p1 = new THREE.Mesh(petalGeo, petalMat);            // vertical, along the barrel
    const p2 = new THREE.Mesh(petalGeo, petalMat); p2.rotation.x = Math.PI / 2;   // horizontal
    flash.add(glow, p1, p2, starS, core);
    flash.position.copy(tip);
    flash.visible = false;
    flash.userData.parts = { glow, starS, p1, p2 };
    this.root.add(flash);
    this.flash = flash;
    this.flashLight.position.copy(tip);
    // Magazine: a named part of the model if it has one, else a stand-in box
    // shown only while reloading.
    const named = this.obj.getObjectByName('mag') ?? this.obj.getObjectByName('magazine');
    const goo = item.mat === 'goo' || item.mat === 'blaster', fire = item.mat === 'fire';
    const mag = new THREE.Group();
    const mw = Math.max(0.05, len * 0.1), mh = Math.max(0.12, h * 0.5), md = Math.max(0.035, d * 0.55);
    const body = new THREE.Mesh(new THREE.BoxGeometry(mw, mh, md), new THREE.MeshLambertMaterial({ color: goo ? 0x3a8a2a : fire ? 0x6a3a1a : 0x2c2c36, emissive: goo ? 0x2a7a10 : fire ? 0x5a2000 : 0x000000 }));
    body.position.y = -mh / 2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(mw * 1.05, mh * 0.12, md * 1.05), new THREE.MeshLambertMaterial({ color: goo ? 0xb8ff7a : fire ? 0xffa040 : 0x55555f, emissive: goo ? 0x60c020 : fire ? 0xa04000 : 0x000000 }));
    cap.position.y = -mh;
    mag.add(body, cap);
    mag.position.set(box.min.x + len * 0.5, box.min.y + h * 0.3, 0);
    mag.visible = false;
    mag.userData.home = mag.position.clone();
    this.root.add(mag);
    this.mag = named ?? mag;
    this.magStandIn = !named;
    // Mag offsets are authored in gun space; the model's mag node lives in its
    // own (scaled) parent space, so convert through that parent's matrix.
    this.magM3 = null;
    if (named) {
      named.userData.home = named.position.clone();
      named.userData.homeRot = named.rotation.clone();
      const mk = localMarker(this.obj, this.root, named.name);
      if (mk) this.magM3 = new THREE.Matrix3().setFromMatrix4(mk.parentMatrix.invert());
    }
    this.magOff = new THREE.Vector3();
    const ej = localMarker(this.obj, this.root, 'eject');
    this.ejectPort = ej ? ej.p.clone() : new THREE.Vector3(box.min.x + len * 0.52, box.min.y + h * 0.72, box.max.z);
    // Moving parts from the model (tools/blender/guns2.py): pistol 'slide',
    // 'bolt' (charging handle / carrier), shotgun 'pump', sniper bolt 'lever',
    // 'trigger' and 'hammer'. Offsets are authored in gun space and turned into
    // each node's parent space; axes likewise for rotations.
    this.parts = {};
    this.partLen = len;
    for (const name of ['slide', 'bolt', 'pump', 'lever', 'trigger', 'hammer']) {
      const n = this.obj.getObjectByName(name);
      if (!n) continue;
      const mk = localMarker(this.obj, this.root, name);
      const inv = new THREE.Matrix3().setFromMatrix4(mk.parentMatrix.clone().invert());
      this.parts[name] = {
        n, inv, home: n.position.clone(), q0: n.quaternion.clone(),
        ax: new THREE.Vector3(1, 0, 0).applyMatrix3(inv).normalize(), az: new THREE.Vector3(0, 0, 1).applyMatrix3(inv).normalize(),
      };
    }
    this.pendingShell = null;
  }

  // Pose one moving part: slide back by `dx` (gun units, + = toward the
  // muzzle), then turn by `rx` about the gun's x axis and `rz` about z.
  posePart(name, dx, rx = 0, rz = 0) {
    const P = this.parts?.[name];
    if (!P) return;
    P.n.position.copy(P.home).add(_pv.set(dx, 0, 0).applyMatrix3(P.inv));
    P.n.quaternion.copy(P.q0);
    if (rx) P.n.quaternion.premultiply(_pq.setFromAxisAngle(P.ax, rx));
    if (rz) P.n.quaternion.premultiply(_pq.setFromAxisAngle(P.az, rz));
  }

  // Both arms holding the gun: right hand on the grip, left hand under the
  // barrel. Placed from the gun's bounding box so every gun fits. Gun space:
  // +x = muzzle, +y = up, +z = right of the screen.
  addGunArms(box) {
    const len = box.max.x - box.min.x, h = box.max.y - box.min.y;
    const grip = new THREE.Vector3(box.min.x + len * 0.34, box.min.y + h * 0.22, 0.02);
    const fore = new THREE.Vector3(box.min.x + len * 0.7, box.min.y + h * 0.3, -0.02);
    const place = (arm, hand, shoulder, mirror) => {
      const g = new THREE.Group();
      const a = arm.clone(true);
      if (mirror) a.scale.x = -1;
      g.add(a);
      const dir = hand.clone().sub(shoulder).normalize();
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      // The arm is 12 skin px long: put its fist (the bottom) on the hand point.
      const L = 0.62;
      g.position.copy(hand).addScaledVector(dir, -L);
      // Slimmer than a full skin arm: right in front of the camera a full-width
      // arm fills the screen (worst when aiming down sights).
      g.scale.set(0.78, 1.15, 0.78);
      g.userData.home = g.position.clone();
      this.root.add(g);
      return g;
    };
    place(this.arm, grip, new THREE.Vector3(grip.x - 0.75, grip.y - 0.55, 0.42), false);
    this.leftArm = place(this.arm, fore, new THREE.Vector3(fore.x - 0.8, fore.y - 0.9, -0.5), true);
  }

  // Where the muzzle is on screen (NDC), for tracers that start at the gun.
  muzzleNDC(camera, out = new THREE.Vector3()) {
    if (!this.flash || !this.root.parent) return null;
    this.flash.getWorldPosition(out);
    return out.project(camera);
  }

  fire(F) {
    const g = F?.gun ?? {};
    const back = g.back ?? 0.05, kick = g.kick ?? 1.2;
    const ads = 1 - 0.45 * (F?.aim ?? 0);
    this.kz.v += back * 26 * ads;
    this.kp.v += kick * 28 * ads;
    this.kr.v += (Math.random() - 0.5) * kick * 30;
    this.kx.v += (Math.random() - 0.5) * back * 8;
    this.flashT = 0.055;
    this.cycT = 0;
    this.cycKind = g.cls === 'shotgun' ? 'pump' : g.cls === 'sniper' ? 'bolt' : g.cls === 'pistol' || g.cls === 'dmr' ? 'snap' : null;
    if (this.flash) {
      const p = this.flash.userData.parts;
      const big = g.flash ?? 1;
      this.flash.scale.setScalar((0.8 + Math.random() * 0.4) * big);
      p.starS.material.rotation = Math.random() * PI * 2;
      p.p1.rotation.x = (Math.random() - 0.5) * 0.6;
      p.p1.scale.set(0.7 + Math.random() * 0.6, 1, 1);
      p.p2.scale.set(0.7 + Math.random() * 0.6, 1, 1);
      p.glow.material.color.setHex(g.goo ? 0x7cff6a : g.cls === 'sniper' ? 0x8ff4ff : 0xffa44a);
      p.starS.material.color.setHex(g.goo ? 0xc8ffb0 : g.cls === 'sniper' ? 0xd8fbff : 0xffe2a0);
      p.p1.material.color.setHex(g.goo ? 0x9cff7a : g.cls === 'sniper' ? 0xaaf6ff : 0xffd080);
    }
    this.trigT = 0.09;
    // Shotgun hulls fly out on the pump, sniper brass when the bolt opens.
    if (this.cycKind === 'pump') this.pendingShell = { kind: g.shell ?? 'hull', at: 0.33 };
    else if (this.cycKind === 'bolt') this.pendingShell = { kind: g.shell ?? 'brass', at: 0.56 };
    else if (g.shell) this.ejectShell(g.shell);
  }

  ejectShell(kind) {
    if (!this.ejectPort || !this.root.parent) return;
    const p = this.ejectPort.clone().applyMatrix4(this.root.matrix);
    let s = this.shells.length >= 16 ? this.shells.shift() : null;
    if (!s) { s = new THREE.Mesh(this.shellGeo[kind] ?? this.shellGeo.brass, this.shellMat[kind] ?? this.shellMat.brass); }
    s.geometry = this.shellGeo[kind] ?? this.shellGeo.brass;
    s.material = this.shellMat[kind] ?? this.shellMat.brass;
    s.position.copy(p);
    s.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    // Out of the ejection port: up and to the right, a little forward, tumbling.
    s.userData = {
      v: new THREE.Vector3(1.3 + Math.random() * 0.6, 1.1 + Math.random() * 0.6, -0.25 + Math.random() * 0.2),
      w: new THREE.Vector3((Math.random() - 0.5) * 34, (Math.random() - 0.5) * 34, (Math.random() - 0.5) * 34),
      life: 0.6,
    };
    this.shellRoot.add(s);
    this.shells.push(s);
  }

  // Heat: builds while an automatic keeps firing, fades when it stops. When a
  // hot gun stops (or after any big single shot) the barrel smokes a little.
  updateHeat(s, dt) {
    this.cycT += dt;
    this.trigT = Math.max(0, (this.trigT ?? 0) - dt);
    if (this.pendingShell && this.cycT >= this.pendingShell.at) { this.ejectShell(this.pendingShell.kind); this.pendingShell = null; }
    const it = getItem(this.shownId);
    const gun = it?.kind === 'gun';
    const firing = gun && !!s.firing;
    if (firing && it.auto) this.heat = Math.min(1, this.heat + dt * 0.55);
    else this.heat = Math.max(0, this.heat - dt * (firing ? 0.2 : 0.45));
    if (gun && this.wasFiring && !firing && this.heat > 0.3) this.smokeLeft = 0.6 + this.heat * 1.2;
    if (gun && this.cycT < dt * 1.5 && (this.cycKind === 'pump' || this.cycKind === 'bolt')) this.smokeLeft = Math.max(this.smokeLeft, 0.7);
    this.wasFiring = firing;
    if (!gun) this.smokeLeft = 0;
    if (this.smokeLeft > 0 && this.flash && this.root.parent) {
      this.smokeLeft -= dt;
      this.smokeAcc += dt * 16;
      while (this.smokeAcc >= 1) { this.smokeAcc -= 1; this.puff(); }
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const p = this.smoke[i], u = p.userData;
      u.life -= dt;
      if (u.life <= 0) { p.parent?.remove(p); p.material.dispose(); this.smoke.splice(i, 1); continue; }
      const k = 1 - u.life / u.max;
      p.position.x += (u.vx + Math.sin(this.t * 3 + u.ph) * 0.02) * dt;
      p.position.y += u.vy * dt;
      p.position.z += u.vz * dt;
      p.scale.setScalar(u.s0 * (1 + k * 2.2));
      p.material.opacity = 0.22 * Math.sin(Math.min(1, k * 1.4) * PI) * (0.6 + this.heat * 0.4);
    }
  }

  puff() {
    if (this.smoke.length > 28) return;
    const v = this.flash.getWorldPosition(new THREE.Vector3());
    this.root.parent.worldToLocal(v);
    const m = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xd8d8d8, transparent: true, opacity: 0, depthWrite: false });
    const p = new THREE.Sprite(m);
    p.position.copy(v);
    p.position.x += (Math.random() - 0.5) * 0.01;
    const max = 0.7 + Math.random() * 0.5;
    p.userData = { life: max, max, vx: (Math.random() - 0.5) * 0.04, vy: 0.09 + Math.random() * 0.06, vz: -0.02, s0: 0.025 + Math.random() * 0.015, ph: Math.random() * 6 };
    p.renderOrder = 5;
    this.root.parent.add(p);
    this.smoke.push(p);
  }

  updateShells(dt) {
    this.rootInv.copy(this.root.matrix).invert();
    this.shellRoot.matrix.copy(this.rootInv);
    this.shellRoot.matrixWorldNeedsUpdate = true;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i], u = s.userData;
      u.life -= dt;
      if (u.life <= 0) { this.shellRoot.remove(s); this.shells.splice(i, 1); continue; }
      u.v.y -= 9 * dt;
      s.position.addScaledVector(u.v, dt);
      s.rotation.x += u.w.x * dt; s.rotation.y += u.w.y * dt; s.rotation.z += u.w.z * dt;
    }
  }

  // state: { id, tint, swing (0..1), eat (0..1 or -1), walked, bob, tilt, dt, firing, shot, reload }
  update(s) {
    const dt = Math.min(0.1, s.dt ?? 0.016);
    this.t += dt;
    const want = s.id ?? null;
    // Minigun barrels spin up while firing.
    const spin = this.obj?.userData?.spin;
    if (spin) { this.spinV = Math.max(this.spinV, s.firing ? 28 : 0); this.spinV *= Math.pow(0.2, dt); spin.rotation.x += this.spinV * dt; }
    // Switching items: lower the hand quickly, swap, raise it with a little overshoot.
    if (want !== this.shownId || s.tint !== this.shownTint) {
      this.equip = Math.min(1, this.equip + dt * 9);
      if (this.equip >= 1 || this.shownId === undefined) { const first = this.shownId === undefined; this.build(want, s.tint); this.raise = first ? 1 : 0; if (first) this.equip = 0; }
    } else {
      this.equip = Math.max(0, this.equip - dt * 9);
      if (this.equip <= 0) this.raise = Math.min(1, this.raise + dt * 3.2);
    }
    this.updateShells(dt);
    this.updateHeat(s, dt);

    const F = this.feel;
    // Fired shots: from the camera feel state (one per trigger pull), or the runtime flag.
    if (F) {
      if (this.lastShots != null && F.shots > this.lastShots) this.fire(F);
      this.lastShots = F.shots;
    } else if (s.shot && !this.lastShotFlag) this.fire(null);
    this.lastShotFlag = !!s.shot;
    spring(this.kz, 320, 26, dt); spring(this.kp, 260, 24, dt); spring(this.kr, 200, 20, dt); spring(this.kx, 220, 22, dt);
    this.flashT -= dt;
    this.flashLight.intensity = this.flashT > 0 ? 0.55 * (this.flashT / 0.055) : 0;
    if (this.flash) this.flash.visible = this.flashT > 0.012;

    // Melee swing on our own smooth timer (the runtime's swing ticks at 20 Hz).
    const sw = s.swing ?? 0;
    const item = getItem(this.shownId);
    if (item?.kind !== 'gun') {
      const since = this.t - this.swingStart;
      if (sw > 0 && (this.prevSwing === 0 || sw < this.prevSwing - 0.01 || (this.swingT >= 1 && since > 0.36))) {
        const blade = SWINGY.has(item?.kind) || item?.sprite === 'stick';
        this.swingStart = this.t; this.swingT = blade ? 0.03 : 0.12; this.swingSide = -this.swingSide;
      }
    }
    this.prevSwing = sw;
    const swingDur = this.obj?.userData?.claws ? 0.34 : (item?.kind === 'sword' || item?.kind === 'axe' || item?.sprite === 'stick') ? 0.36 : 0.3;
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / swingDur);
    const swing = this.swingT < 1 ? this.swingT : 0;

    // Shared motion: walk sway, breathing, look lag, landing dip.
    const move = F ? Math.min(1.3, F.move) : Math.min(1, (s.bob ?? 0) * 10);
    const phase = F ? F.phase : (s.walked ?? 0) * PI;
    const ground = F ? F.ground : 1;
    const aim = F ? smooth(F.aim) : 0;
    const sway = move * ground;
    // Smooth figure-eight walk sway: side to side once per stride, a soft
    // dip per step (sin^2, no cusp), a small roll. No per-step jolts.
    // Swimming (F.swimW from game/camera.js): the hand floats and sways slowly.
    const swimW = F?.swimW ?? 0;
    const swX = Math.sin(phase) * 0.01 * sway + Math.sin(this.t * 1.1) * 0.016 * swimW;
    const swY = -Math.pow(Math.sin(phase), 2) * 0.011 * sway;
    const swR = Math.sin(phase) * 0.7 * sway;
    const breathe = (Math.sin(this.t * 1.7) * 0.0035 + Math.sin(this.t * 0.9 + 1) * 0.0015) * (1 - Math.min(1, move)) + Math.sin(this.t * 1.8) * 0.02 * swimW;
    // Sprint lean for everything that isn't a gun: hand dips and tilts forward.
    // Items (sword, tools) stay where they are while running (just a hint of lean).
    const run = F ? smooth(F.sprint) * (1 - aim) * 0.15 : 0;
    const draw = F ? F.draw ?? 0 : 0;
    const lookX = F ? Math.max(-0.035, Math.min(0.035, F.lookVX * 0.0045)) : 0;
    const lookY = F ? Math.max(-0.03, Math.min(0.03, -F.lookVY * 0.004)) : 0;
    const airY = F ? Math.max(-0.03, Math.min(0.03, -F.vy * 0.0022)) * (1 - ground) : 0;
    const dip = F ? F.dip * 0.55 : 0;
    const lowered = this.equip > 0 ? smooth(this.equip) : 1 - easeOutBack(this.raise);

    const gl = this.gl.reset();

    if (!item) {
      if (!this.arm) return;
      // Empty hand: Minecraft's punch curves on the smooth timer.
      const sq = Math.sqrt(swing);
      gl.translate(swX * (1 + run) + lookX, swY * (1 + run) + breathe + lookY + airY + dip - 0.05 * run, 0.03 * run);
      gl.rotate(swR * 0.5 * (1 + run), 0, 0, 1);
      gl.rotate(-12 * run, 1, 0, 0);
      gl.translate(-0.3 * Math.sin(sq * PI), 0.4 * Math.sin(sq * PI * 2), -0.4 * Math.sin(swing * PI));
      gl.translate(...FP.arm.shoulder);
      gl.translate(0, lowered * -0.6, 0);
      gl.rotate(Math.sin(sq * PI) * 40, 0, 1, 0);
      gl.rotate(Math.sin(swing * swing * PI) * -20, 0, 0, 1);
      this.q.setFromUnitVectors(this.down, this.aim.set(...FP.arm.dir).normalize());
      gl.m.multiply(this.rm.makeRotationFromQuaternion(this.q));
      gl.rotate(FP.arm.roll, 0, 1, 0);
      return this.commit();
    }

    if (this.obj?.userData?.claws) return this.updateClaws(gl, swing, { swX, swY, swR, breathe, lookX, lookY, airY, dip, lowered, phase, sway });
    if (item.kind === 'gun') return this.updateGun(gl, s, item, { aim, swX, swY, swR, breathe, lookX, lookY, airY, dip, lowered, sway, dt });

    if (s.eat >= 0 && (item.kind === 'potion' || item.kind === 'drink')) {
      // Drinking: lift the bottle to the mouth, tip it up and gulp.
      const e = s.eat;
      const up = smooth(Math.min(1, e / 0.22));                     // raise it
      const tip = smooth(Math.min(1, Math.max(0, (e - 0.12) / 0.3))); // tip it back
      const gulp = e > 0.3 ? Math.sin((e - 0.3) * 48) * 0.012 : 0;  // little swallow bobs
      gl.translate(-0.6 * up, 0.05 * up + gulp, 0);
      gl.rotate(-25 * up, 0, 1, 0);
      gl.rotate(-15 * tip, 1, 0, 0);
      gl.rotate(28 * tip, 0, 0, 1);
    } else if (s.eat >= 0) {
      // Eating: bob the food up and down in front of the mouth.
      const e = s.eat;
      const k = 1 - Math.pow(1 - e, 27);
      gl.translate(0, Math.abs(Math.cos(e * 32 / 4 * PI) * 0.1) * (e < 0.8 ? 1 : 0), 0);
      gl.translate(k * 0.6, -k * 0.5, 0);
      gl.rotate(k * 90, 0, 1, 0);
      gl.rotate(k * 10, 1, 0, 0);
      gl.rotate(k * 30, 0, 0, 1);
    } else {
      gl.translate(swX * (1 + run) + lookX, swY * (1 + run) + breathe + lookY + airY + dip - 0.06 * run, 0.02 * run);
      gl.rotate(swR * 0.6 * (1 + run), 0, 0, 1);
      gl.rotate(-14 * run, 1, 0, 0);
      gl.rotate(8 * run, 0, 1, 0);
    }
    if (this.bow && s.eat < 0) return this.updateBow(gl, draw, lowered, swing);
    if (item.kind === 'bow' && s.eat < 0 && draw > 0.001) {
      // Bow draw: brought to the middle, canted upright, pulled back toward
      // the eye; a faint tremble once fully drawn.
      const k = smooth(draw), full = draw > 0.98 ? 1 : 0;
      const tr = full * 0.004;
      gl.translate(-0.3 * k + Math.sin(this.t * 37) * tr, 0.1 * k + Math.sin(this.t * 43 + 1) * tr, 0.12 * k);
      gl.rotate(-14 * k, 0, 0, 1);
      gl.rotate(10 * k, 0, 1, 0);
    }
    if (item.kind === 'shield') {
      // Raised shield: swung to the middle of the view, face to the front.
      this.blockK = (this.blockK ?? 0) + ((s.block ? 1 : 0) - (this.blockK ?? 0)) * Math.min(1, dt * 14);
      const k = smooth(this.blockK);
      gl.translate(-0.34 * k, 0.1 * k, 0.08 * k);
      gl.rotate(-42 * k, 0, 1, 0);
    }
    const swingy = SWINGY.has(item.kind) || item.sprite === 'stick';
    if (swingy && s.eat < 0) {
      // A real swing, not a twist: a short wind-up (raised and drawn back to
      // the right), then the hand sweeps down and across to the lower left in
      // an arc with the blade leading, follows through, and comes back.
      const wind = smooth(seg(swing, 0, 0.16)) * (1 - smooth(seg(swing, 0.14, 0.3)));
      const go = smooth(seg(swing, 0.14, 0.42));
      const back = 1 - smooth(seg(swing, 0.55, 1));
      const k = go * back;
      const arc = Math.sin(go * PI) * back;
      // Forward chop: lift back a touch, then drive the blade forward and down
      // toward the crosshair (a little inward), then come back.
      gl.translate(FP.base[0] - 0.1 * k, FP.base[1] + 0.06 * wind - 0.05 * k + 0.05 * arc, FP.base[2] + 0.04 * wind - 0.22 * k);
      gl.translate(0, lowered * -0.6, 0);
      // Pitch about the screen's horizontal axis first: the blade tips
      // forward into the view (a chop), not sideways across it.
      gl.rotate(22 * wind - 70 * k, 1, 0, 0);
      gl.rotate(45 - 10 * k, 0, 1, 0);
      gl.rotate(-6 * k, 0, 0, 1);
    } else {
      const sq = Math.sqrt(swing);
      if (s.eat < 0) gl.translate(-0.4 * Math.sin(sq * PI), 0.2 * Math.sin(sq * PI * 2), -0.2 * Math.sin(swing * PI));
      // transformFirstPersonItem
      gl.translate(...FP.base);
      gl.translate(0, lowered * -0.6, 0);
      gl.rotate(45, 0, 1, 0);
      gl.rotate(Math.sin(swing * swing * PI) * -20, 0, 1, 0);
      gl.rotate(Math.sin(sq * PI) * -20, 0, 0, 1);
      gl.rotate(Math.sin(sq * PI) * -80, 1, 0, 0);
    }
    gl.scale(0.4);
    // The item model's own "firstperson" display transform.
    if (item.kind === 'block') {
      gl.rotate(FP.block.ry, 0, 1, 0);
      gl.scale(FP.block.s);
    } else {
      gl.translate(...FP.item.t);
      if (item.kind === 'sword') gl.translate(0, 0.14, 0);     // swords sit taller in the hand
      gl.rotate(FP.item.ry, 0, 1, 0);
      gl.rotate(FP.item.rz, 0, 0, 1);
      gl.scale(FP.item.s * (item.kind === 'sword' ? 1.35 : 1));
    }
    return this.commit();
  }

  // The bow, held upright in front: drawing brings it to the middle and pulls
  // the string back with an arrow on it; a faint tremble at full draw.
  updateBow(gl, draw, lowered, swing) {
    const B = this.bow, k = smooth(draw), full = draw > 0.98 ? 1 : 0;
    const tr = full * 0.003;
    const kick = swing > 0 && draw < 0.05 ? Math.sin(Math.min(1, swing * 2) * PI) : 0;   // just released: the bow jumps
    gl.translate(0.24 - 0.21 * k + Math.sin(this.t * 37) * tr, -0.05 - 0.02 * k - lowered * 0.6 + 0.03 * kick + Math.sin(this.t * 43) * tr, -0.78 + 0.1 * k);
    // Three-quarter view from the string side so the curve of the limbs shows,
    // top leaning in toward the crosshair like an archer's cant.
    gl.rotate(-48 + 30 * k - 6 * kick, 0, 1, 0);
    gl.rotate(8 - 4 * k, 0, 0, 1);
    gl.rotate(-4 * kick, 1, 0, 0);
    gl.scale(BOW_S);
    B.setPull(0.3 * k, k > 0.03);
    return this.commit();
  }

  commit() {
    this.root.matrix.copy(this.gl.m);
    this.root.matrixWorldNeedsUpdate = true;
  }

  updateGun(gl, s, item, m) {
    const F = this.feel;
    const box = this.gunBox;
    const S = FP.gun.s;
    // Reload progress on our own smooth clock, kept in sync with the runtime's.
    if (s.reload != null) {
      const total = Math.max(0.3, (item.reloadTicks ?? 30) / 20);
      if (this.reloadP == null || Math.abs(this.reloadP - s.reload) > 0.12) this.reloadP = s.reload;
      else this.reloadP = Math.min(1, this.reloadP + s.dt / total);
    } else this.reloadP = null;
    const rp = this.reloadP;
    this.reloadEnv += ((rp != null ? 1 : 0) - this.reloadEnv) * (1 - Math.exp(-14 * m.dt));
    const sprint = F ? smooth(F.sprint) * (1 - m.aim) * (rp != null ? 0.3 : 1) * 0.3 : 0;   // guns stay ready while sprinting
    const aim = m.aim * (rp != null ? 0 : 1);

    // Hip and ADS poses (camera space), blended by aim.
    const hip = FP.gun.hip;
    const topY = box ? box.max.y * S : 0.12;
    const rearX = box ? -box.min.x * S : 0.39;
    // ADS: centred, the top of the gun just under the crosshair, far enough
    // forward that the rear doesn't fill the screen.
    // The optic sits clearly under the crosshair (a reticle overlay floats
    // above it), so you see the target instead of the back of the sight.
    const ads = [0, -topY - 0.075, -0.36 - rearX];
    const px = lerp(hip[0], ads[0], aim), py = lerp(hip[1], ads[1], aim), pz = lerp(hip[2], ads[2], aim);
    const ry = lerp(FP.gun.ry, 90, aim), rz = lerp(FP.gun.rz, 0, aim);
    const calm = 1 - 0.85 * aim;

    // Reload choreography: tilt in, mag out, new mag in, seat it, tilt back.
    let rTilt = 0, rLift = 0, rRack = 0, magDrop = 0, magIn = 1, armDown = 0;
    if (rp != null) {
      const env = smooth(seg(rp, 0, 0.14)) * (1 - smooth(seg(rp, 0.86, 1)));
      rTilt = env;
      magDrop = smooth(seg(rp, 0.12, 0.34));
      magIn = smooth(seg(rp, 0.42, 0.64));
      armDown = smooth(seg(rp, 0.2, 0.36)) * (1 - smooth(seg(rp, 0.6, 0.72)));
      const seat = seg(rp, 0.62, 0.72);
      rLift = Math.sin(seat * PI) * 0.03;
      const rack = seg(rp, 0.76, 0.9);
      rRack = Math.sin(rack * PI) * (rack < 0.5 ? 1 : 0.6);
    }
    const tilt = rTilt * this.reloadEnv;

    // Follow-through after a shot, timed to the gun sounds (audio.js):
    // shotgun pump back at ~0.34 s and forward at ~0.47 s; sniper bolt
    // lifted, pulled back (~0.5 s) and pushed home (~0.68 s); pistols / DMRs
    // snap up with a little wrist flick.
    let cZ = 0, cY = 0, cPi = 0, cR = 0;
    const ct = this.cycT, ck = rp != null ? null : this.cycKind;
    if (ck === 'pump') {
      const b = smooth(seg(ct, 0.27, 0.37)) * (1 - smooth(seg(ct, 0.42, 0.53)));
      cZ = 0.055 * b; cY = -0.012 * b; cPi = -5 * b; cR = 7 * b;
    } else if (ck === 'bolt') {
      const lift = smooth(seg(ct, 0.36, 0.47)) * (1 - smooth(seg(ct, 0.7, 0.86)));
      const pull = smooth(seg(ct, 0.46, 0.55)) * (1 - smooth(seg(ct, 0.62, 0.7)));
      cR = 24 * lift; cY = 0.02 * lift; cPi = 5 * lift; cZ = 0.03 * pull;
    } else if (ck === 'snap') {
      const k = seg(ct, 0, 0.2);
      cR = -8 * Math.sin(k * PI) * (1 - k); cPi = 3 * Math.sin(k * PI);
    }
    // Rumble while an automatic keeps firing: grows with heat, like the minigun.
    const rumbleAmp = s.firing && item.auto ? (0.25 + this.heat) * ({ smg: 0.7, ar: 1, lmg: 1.3, minigun: 1.4 }[F?.gun?.cls] ?? 0.9) * (1 - 0.5 * aim) : 0;
    const jx = (Math.random() - 0.5) * 0.004 * rumbleAmp, jy = (Math.random() - 0.5) * 0.004 * rumbleAmp, jr = (Math.random() - 0.5) * 1.2 * rumbleAmp;

    // Camera-space wobble first (pivot = the camera), then the pose.
    gl.translate((m.swX * (1 + sprint * 0.8) + m.lookX) * calm + this.kx.x + jx, (m.swY * (1 + sprint * 0.8) + m.breathe + m.lookY) * calm + m.airY + m.dip * (1 - aim * 0.6) + jy + cY * (1 - 0.5 * aim), 0);
    gl.rotate(m.swR * calm * (1 + sprint) + this.kr.x * 0.6 + jr, 0, 0, 1);
    // Pose offsets. Sprint: dropped a little and canted across the body,
    // muzzle down and in. Reload: brought up toward the middle and rolled so
    // the mag well faces you. Equip: swung down out of view. All of it (and
    // the recoil climb) pivots on the gun's centre, so the gun stays in frame.
    const lw = m.lowered, PS = FP.pose.sprint, PR = FP.pose.reload, PL = FP.pose.lowered;
    const mix = (k) => PS[k] * sprint + PR[k] * tilt + PL[k] * lw;
    gl.translate(px + mix('x'), py + mix('y') + rLift, pz + mix('z') + this.kz.x + 0.02 * rRack + cZ * (1 - 0.4 * aim));
    const cP = this.v3.copy(this.gunCenter ?? this.v3.set(0, 0, 0)).multiplyScalar(S);
    cP.applyAxisAngle(Z_AXIS, rz * DEG).applyAxisAngle(Y_AXIS, ry * DEG);
    const cx = cP.x, cy = cP.y, cz = cP.z;
    gl.translate(cx, cy, cz);
    gl.rotate(this.kp.x * (1 - 0.4 * aim) + mix('p') - 5 * rRack + cPi * (1 - 0.5 * aim), 1, 0, 0);
    gl.rotate(mix('yw'), 0, 1, 0);
    gl.rotate(mix('r') + cR * (1 - 0.6 * aim), 0, 0, 1);
    gl.translate(-cx, -cy, -cz);
    gl.rotate(ry, 0, 1, 0);
    gl.rotate(rz, 0, 0, 1);
    gl.scale(S);

    // Moving parts. Each shot: the slide / bolt kicks back and returns
    // (blowback), the trigger is pulled; shotguns rack the pump with the
    // pump sound, snipers lift and pull the bolt handle. Near the end of a
    // reload the action is charged (pulled back and let go).
    if (this.parts) {
      const L = this.partLen ?? 1, ctp = this.cycT;
      const kick = ctp < 0.022 ? ctp / 0.022 : Math.max(0, 1 - (ctp - 0.022) / 0.07);
      const charge = rp != null ? smooth(seg(rp, 0.8, 0.88)) * (1 - smooth(seg(rp, 0.9, 0.95))) : 0;
      const empty = rp != null && rp > 0.05 && rp < 0.8;   // locked back while the mag is out
      const back = Math.max(rp != null ? 0 : kick, charge, empty ? 0.8 : 0);
      this.posePart('slide', -0.16 * L * back);
      this.posePart('bolt', -0.11 * L * back);
      this.posePart('hammer', 0, 0, 0.7 * back);
      const pumpK = this.cycKind === 'pump' && rp == null ? smooth(seg(ctp, 0.27, 0.37)) * (1 - smooth(seg(ctp, 0.42, 0.53))) : 0;
      this.posePart('pump', -0.16 * L * Math.max(pumpK, charge));
      let lift = 0, pull = 0;
      if (this.cycKind === 'bolt' && rp == null) {
        lift = smooth(seg(ctp, 0.38, 0.47)) * (1 - smooth(seg(ctp, 0.68, 0.78)));
        pull = smooth(seg(ctp, 0.47, 0.56)) * (1 - smooth(seg(ctp, 0.6, 0.68)));
      }
      lift = Math.max(lift, rp != null ? smooth(seg(rp, 0.76, 0.8)) * (1 - smooth(seg(rp, 0.95, 0.99))) : 0); pull = Math.max(pull, charge);
      this.posePart('lever', -0.14 * L * pull, -1.15 * lift);
      const trig = (s.firing || this.trigT > 0) && rp == null ? 1 : 0;
      this.trigP = (this.trigP ?? 0) + (trig - (this.trigP ?? 0)) * Math.min(1, (m.dt ?? 0.016) * 30);
      this.posePart('trigger', 0, 0, -0.5 * this.trigP);
    }

    // Magazine and left hand.
    const mag = this.mag;
    if (mag?.userData.home) {
      const home = mag.userData.home;
      if (rp != null) {
        const out = magDrop * (1 - magIn), back = magIn;
        const drop = magDrop >= 1 && magIn <= 0 ? 1 : out;
        mag.visible = rp < 0.34 || rp > 0.42;
        const o = this.magOff;
        const r0 = mag.userData.homeRot ?? ZERO_ROT;
        if (rp < 0.42) { o.set(-0.04 * drop, -0.85 * drop * drop, 0.05 * drop); mag.rotation.set(r0.x + 0.6 * drop, r0.y, r0.z - 0.5 * drop); }
        else { const k = 1 - back; o.set(-0.02 * k, -0.55 * k, -0.12 * k); mag.rotation.set(r0.x, r0.y, r0.z + 0.25 * k); }
        if (this.magM3) o.applyMatrix3(this.magM3);
        mag.position.copy(home).add(o);
        if (this.magStandIn) mag.visible = mag.visible && rp < 0.98;
      } else {
        mag.position.copy(home); mag.rotation.copy(mag.userData.homeRot ?? ZERO_ROT);
        mag.visible = !this.magStandIn;
      }
    }
    if (this.leftArm?.userData.home) {
      const h = this.leftArm.userData.home;
      const k = rp != null ? armDown : 0;
      // Down to the belt for a fresh mag, back up under it.
      const toMag = rp != null && rp > 0.42 ? (1 - magIn) : k;
      this.leftArm.position.set(h.x - 0.28 * k, h.y - 0.55 * toMag, h.z + 0.05 * k);
    }
    return this.commit();
  }

  updateClaws(gl, swing, m) {
    // Zombie arms: reach forward, swaying like a lurching walk; a swing swipes
    // one arm across the screen (alternating) with glowing claw streaks.
    gl.translate(m.lookX + m.swX * 0.6, -0.05 - m.lowered * 0.6 + m.breathe + m.lookY + m.airY + m.dip, -0.12);
    gl.rotate(m.swR * 0.5, 0, 0, 1);
    const wind = smooth(seg(swing, 0, 0.22)) * (1 - smooth(seg(swing, 0.18, 0.42)));
    const hit = smooth(seg(swing, 0.18, 0.46)) * (1 - smooth(seg(swing, 0.5, 1)));
    if (this.clawArms) {
      for (const a of this.clawArms) {
        const b = a.userData.base, side = b.side;
        const active = swing > 0 && side === this.swingSide;
        const walk = Math.sin(m.phase + (side > 0 ? 0 : PI)) * 0.035 * m.sway;
        const idle = Math.sin(this.t * 2.2 + side) * 0.012;
        const w = active ? wind : 0, h = active ? hit : 0;
        const other = !active && swing > 0 ? (hit * 0.5) : 0;   // the other arm pulls back a little
        a.position.set(b.p.x + side * 0.12 * w - side * 0.42 * h, b.p.y + 0.16 * w - 0.06 * h + walk + idle, b.p.z - 0.2 * h + 0.12 * other);
        a.rotation.set(b.r.x + 0.55 * w - 0.25 * h + walk * 2, b.r.y + side * (0.45 * w - 0.95 * h), b.r.z + side * (0.5 * w - 0.9 * h));
      }
    }
    if (this.slash) {
      const k = swing > 0 ? smooth(seg(swing, 0.2, 0.32)) * (1 - smooth(seg(swing, 0.34, 0.62))) : 0;
      this.slash.visible = k > 0.01;
      if (this.slash.visible) {
        this.slash.material.opacity = k;
        this.slash.position.set(-this.swingSide * 0.05, -0.02, -0.75);
        this.slash.rotation.set(0, 0, this.swingSide * 0.5 + (1 - k) * 0.15 * this.swingSide);
        this.slash.scale.set(-this.swingSide * (0.85 + 0.3 * k), 0.85 + 0.3 * k, 1);
      }
    }
    return this.commit();
  }
}
