// Campfire flames and smoke, for every block with `flame` (mesher.js lists
// their cells per chunk). One shared material and pixel-art fire texture:
// each fire is two crossed sheets in one InstancedMesh that flicker (the
// texture steps through 8 frames, each fire sways and stretches on its own).
// Smoke: a few grey particles a second per nearby fire, rising high and
// drifting with a light breeze (shared Particles, so the count stays small).
import * as THREE from 'three';

const MAX_FIRES = 24;       // fires drawn at once (nearest first)
const SMOKY = 6;            // nearest fires that also smoke
const FRAMES = 8, TW = 16, TH = 24;

// Our own fire art: a tiny "rising heat" simulation on a 16 x 24 grid, run
// until it loops smoothly enough, shaped into a flame tongue and coloured
// from deep orange at the base edges to bright yellow in the core.
function fireTexture() {
  const cv = document.createElement('canvas');
  cv.width = TW; cv.height = TH * FRAMES;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(TW, TH * FRAMES);
  let seed = 1234567;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const heat = new Float32Array(TW * TH);
  const step = () => {
    for (let x = 0; x < TW; x++) heat[(TH - 1) * TW + x] = 0.75 + rnd() * 0.25;
    for (let y = 0; y < TH - 1; y++) for (let x = 0; x < TW; x++) {
      const sx = Math.min(TW - 1, Math.max(0, x + Math.round(rnd() * 2 - 1)));
      const below = heat[(y + 1) * TW + sx];
      heat[y * TW + x] = Math.max(0, below - rnd() * 0.09);
    }
  };
  for (let i = 0; i < 40; i++) step();
  const ramp = [[150, 30, 8], [225, 75, 14], [255, 130, 25], [255, 185, 45], [255, 230, 110], [255, 250, 200]];
  for (let f = 0; f < FRAMES; f++) {
    step(); step();
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      // Tongue: wide at the base, a point at the top, wobbling per frame.
      const up = 1 - y / (TH - 1);                        // 0 bottom .. 1 top
      const cx = 7.5 + Math.sin(f / FRAMES * Math.PI * 2 + up * 3) * 1.2 * up;
      const half = 7.5 * (1 - up * 0.92);
      const edge = 1 - Math.abs(x - cx) / Math.max(0.5, half);
      const v = heat[y * TW + x] * Math.min(1, edge * 1.6) * (1 - up * 0.35);
      const i = ((f * TH + y) * TW + x) * 4;
      if (v < 0.22) { img.data[i + 3] = 0; continue; }
      const c = ramp[Math.min(ramp.length - 1, Math.floor((v - 0.22) / 0.78 * ramp.length))];
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1, 1 / FRAMES);
  return t;
}

// Two crossed sheets, 1 x 1, standing on y = 0.
function crossGeometry() {
  const g = new THREE.BufferGeometry();
  const p = [], uv = [], idx = [];
  for (const [ax, az] of [[1, 1], [1, -1]]) {
    const n = p.length / 3, hx = ax * 0.3536, hz = az * 0.3536;
    p.push(-hx, 0, -hz, hx, 0, hz, hx, 1, hz, -hx, 1, -hz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export class Flames {
  constructor(scene) {
    this.tex = fireTexture();
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(crossGeometry(), this.mat, MAX_FIRES);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.chunks = new Set();      // chunk entries that hold fires (entry.flames = [x, y, z, size, ...])
    this.temp = new Map();        // short fires on burning blocks: key -> { x, y, z, s, until }
    this.near = [];               // nearest fires: { x, y, z, s, ph, smokeT }
    this.scanT = 0;
    this.t = 0;
    this.particles = null;        // set by the game (Particles) for smoke
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.sc = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
  }

  add(entry) { if (entry.flames) { this.chunks.add(entry); this.scanT = 0; } }
  remove(entry) { if (this.chunks.delete(entry)) this.scanT = 0; }
  clear() { this.chunks.clear(); this.temp.clear(); this.near = []; this.mesh.count = 0; }
  // A burning block (lava set it alight, survival/fluids.js): flames on top
  // of it for `secs` seconds, or until fireOut().
  fireAt(x, y, z, secs) { this.temp.set(x + ',' + y + ',' + z, { x, y: y + 0.7, z, s: 1.15, until: performance.now() + secs * 1000 }); this.scanT = 0; }
  fireOut(x, y, z) { if (this.temp.delete(x + ',' + y + ',' + z)) this.scanT = 0; }

  // Re-pick the nearest fires now and then (fires are rare, the list is short).
  scan(cam) {
    const all = [];
    for (const e of this.chunks) {
      const f = e.flames;
      for (let i = 0; i < f.length; i += 4) {
        const d = (f[i] + 0.5 - cam.x) ** 2 + (f[i + 1] - cam.y) ** 2 + (f[i + 2] + 0.5 - cam.z) ** 2;
        if (d < 64 * 64) all.push({ x: f[i], y: f[i + 1], z: f[i + 2], s: f[i + 3], d });
      }
    }
    const now = performance.now();
    for (const [k, f] of this.temp) {
      if (f.until < now) { this.temp.delete(k); continue; }
      const d = (f.x + 0.5 - cam.x) ** 2 + (f.y - cam.y) ** 2 + (f.z + 0.5 - cam.z) ** 2;
      if (d < 64 * 64) all.push({ x: f.x, y: f.y, z: f.z, s: f.s, d });
    }
    all.sort((a, b) => a.d - b.d);
    const old = new Map(this.near.map((n) => [n.x + ',' + n.y + ',' + n.z, n]));
    this.near = all.slice(0, MAX_FIRES).map((n) => old.get(n.x + ',' + n.y + ',' + n.z) ?? { ...n, ph: ((n.x * 7 + n.z * 13) % 10) / 10 * Math.PI * 2, smokeT: Math.random() * 0.3 });
    for (const n of this.near) n.d = (n.x + 0.5 - cam.x) ** 2 + (n.z + 0.5 - cam.z) ** 2;
  }

  update(dt, cam) {
    if (!this.chunks.size && !this.temp.size) { if (this.mesh.count) { this.mesh.count = 0; this.near = []; } return; }
    this.t += dt;
    if ((this.scanT -= dt) <= 0) { this.scanT = 0.6; this.scan(cam); }
    // Texture frame: about 12 steps a second.
    this.tex.offset.y = (Math.floor(this.t * 12) % FRAMES) / FRAMES;
    let n = 0;
    const P = this.particles;
    for (let i = 0; i < this.near.length; i++) {
      const f = this.near[i], t = this.t * 6 + f.ph;
      const s = f.s ?? 1;
      const h = (0.95 + Math.sin(t) * 0.08 + Math.sin(t * 2.3) * 0.05) * s, w = (0.8 + Math.sin(t * 1.7) * 0.05) * s;
      this.q.setFromAxisAngle(this.up, f.ph + Math.sin(t * 0.5) * 0.15);
      this.m.compose(this.v.set(f.x + 0.5, f.y + 0.3, f.z + 0.5), this.q, this.sc.set(w, h, w));
      this.mesh.setMatrixAt(n++, this.m);
      // Smoke from the nearest few: a steady grey column that drifts away.
      if (P && i < SMOKY && f.d < 48 * 48 && (f.smokeT -= dt) <= 0) {
        f.smokeT = 0.16 + Math.random() * 0.06;
        const g = 80 + Math.floor(Math.random() * 50);
        P.burst(f.x + 0.5, f.y + 1.1, f.z + 0.5, [g, g, g + 4], 1, { spread: 0.12, speed: 1.3, dir: { x: 0.22, y: 1, z: 0.12 }, cone: 0.18, gravity: -0.35, drag: 0.35, grow: 0.35, size: 0.12, life: [3.2, 4.8] });
        if (Math.random() < 0.18) P.burst(f.x + 0.5, f.y + 0.6, f.z + 0.5, [255, 170, 60], 1, { spread: 0.15, speed: 1.4, dir: { x: 0, y: 1, z: 0 }, cone: 0.4, gravity: -1, size: 0.05, glow: true, life: [0.5, 1] });
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
