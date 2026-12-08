// The hub island's seasonal makeover (src/events.js): a block pass on the
// island (snow, autumn leaves, pumpkins, roses...), event props from Blender
// around your podium and along the path, falling particles, the event sky,
// and extra fireworks for New Year. stage.js calls applyEventBlocks() when it
// builds the island and keeps one EventDeco in its scene.
import * as THREE from 'three';
import { B } from '../engine/world/blocks.js';
import { mulberry32 } from '../engine/world/textures.js';
import { glowTexture } from '../engine/render/models.js';
import { getEventModel, getStaticEventModel, preloadEventModels } from '../cosmetics/eventmodels.js';

const FLOWERS = new Set([B.FLOWER_RED, B.FLOWER_YELLOW, B.FERN]);
const LEAVES = new Set([B.OAK_LEAF, B.LEAF]);

// Block makeover of the hub island. top = the island's grass level.
export function applyEventBlocks(w, ev, top) {
  if (!ev) return;
  const r = mulberry32(4242);
  const { sx, sy, sz } = w;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) for (let y = top - 1; y < sy; y++) {
    const id = w.get(x, y, z);
    if (!id) continue;
    switch (ev.hub) {
      case 'winter':
        if (id === B.TURF) w.put(x, y, z, B.SNOW);
        else if (id === B.WATER && !w.get(x, y + 1, z)) w.put(x, y, z, B.ICE);
        else if (id === B.TALL_GRASS || FLOWERS.has(id)) w.put(x, y, z, r() < 0.85 ? 0 : B.FERN);
        break;
      case 'harvest': case 'feast':
        if (LEAVES.has(id) && r() < 0.85) w.put(x, y, z, B.LEAF_AUTUMN);
        else if (FLOWERS.has(id)) w.put(x, y, z, r() < 0.5 ? B.TALL_GRASS : 0);
        else if (id === B.TALL_GRASS && r() < (ev.hub === 'harvest' ? 0.05 : 0.03)) w.put(x, y, z, B.HAY);
        break;
      case 'spooky':
        if (LEAVES.has(id) && r() < 0.55) w.put(x, y, z, B.LEAF_AUTUMN);
        else if (FLOWERS.has(id)) w.put(x, y, z, r() < 0.4 ? B.PUMPKIN : B.TALL_GRASS);
        break;
      case 'spring':
        if (id === B.OAK_LEAF && r() < 0.7) w.put(x, y, z, B.CHERRY_LEAF);
        else if (id === B.TALL_GRASS && r() < 0.45) w.put(x, y, z, r() < 0.5 ? B.FLOWER_RED : B.FLOWER_YELLOW);
        break;
      case 'hearts':
        if (id === B.OAK_LEAF && r() < 0.5) w.put(x, y, z, B.CHERRY_LEAF);
        else if (id === B.FLOWER_YELLOW || (id === B.TALL_GRASS && r() < 0.2)) w.put(x, y, z, B.FLOWER_RED);
        break;
      case 'summer':
        if (id === B.TALL_GRASS && r() < 0.25) w.put(x, y, z, B.FLOWER_YELLOW);
        break;
      default: break;
    }
  }
}

// Where props stand (relative to the podium: dx, dz, yaw, scale). The first
// three frame your character in the home view (screen right is world -x),
// the rest sit around the island.
const SPOTS = [
  [-4.6, 3.6, 0.5, 1.0], [4.2, 2.6, -0.6, 1.0], [-2.8, -0.6, 0.9, 0.7],
  [2.9, -0.9, -0.8, 0.7], [-7.5, 8.5, 0.3, 1.0], [7, 9, -0.3, 1.0], [-1.5, 15, 0, 0.9], [9.5, 3, -1.2, 0.9],
  [-10, 2, 1.1, 0.9], [5, 15.5, 2.6, 0.8], [-6, -5, 2.2, 0.9], [11, -4, -2.2, 0.9],
];

export class EventDeco {
  constructor(stage, ev, podium) {
    this.stage = stage;
    this.ev = ev;
    this.podium = podium;
    this.group = new THREE.Group();
    this.props = new THREE.Group();
    this.group.add(this.props);
    this.t = 0;
    if (!ev) return;
    this.buildProps();
    this.makeFall();
    preloadEventModels([...ev.props, ev.token]).then(() => this.buildProps());
  }

  // Props: the event's models in turn over the spots (stand-ins until loaded).
  buildProps() {
    if (!this.ev) return;
    const ev = this.ev, P = this.podium;
    this.props.clear();
    const w = this.stage.world;
    SPOTS.forEach(([dx, dz, yaw, s], i) => {
      // The first prop (the big one: tree, table, umbrella...) takes the hero spot.
      const name = ev.props[i < 3 ? i % ev.props.length : (i + 1) % ev.props.length];
      const m = getStaticEventModel(name);   // merged: a few draw calls per prop
      if (!m) return;
      const x = P.x + dx, z = P.z + dz;
      // Stand on the ground under the spot.
      let y = P.y + 6;
      while (y > P.y - 6 && !w.get(Math.floor(x), Math.floor(y) - 1, Math.floor(z))) y--;
      if (y <= P.y - 6) return;
      const solidAt = w.get(Math.floor(x), Math.floor(y), Math.floor(z));
      if (solidAt && solidAt !== B.TALL_GRASS && !FLOWERS.has(solidAt)) return;   // inside a tree or wall
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      m.scale.setScalar(s);
      this.props.add(m);
    });
    // A floating token over the gate path, turning (what to look for in games).
    const tok = getEventModel(ev.token);
    if (tok) { tok.position.set(P.x, P.y + 3.6, P.z + 9); tok.scale.setScalar(1.6); this.token = tok; this.props.add(tok); }
  }

  // Falling things: snow, leaves, petals, embers or sparkles in a box around
  // the podium (simple squares: they read as voxels).
  makeFall() {
    const pc = this.ev.particles;
    const n = Math.round(pc.rate * 14);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const r = mulberry32(9);
    const P = this.podium;
    this.seeds = [];
    for (let i = 0; i < n; i++) {
      this.seeds.push({ x: P.x + (r() - 0.5) * 44, y: P.y - 4 + r() * 18, z: P.z - 8 + r() * 40, p: r() * 10, s: 0.6 + r() * 0.8 });
      const c = pc.colors[i % pc.colors.length];
      col[i * 3] = c[0] / 255; col[i * 3 + 1] = c[1] / 255; col[i * 3 + 2] = c[2] / 255;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const glow = pc.kind === 'embers' || pc.kind === 'sparkle';
    const size = { snow: 0.16, leaves: 0.22, petals: 0.18, embers: 0.35, sparkle: 0.3 }[pc.kind] ?? 0.2;
    const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, opacity: glow ? 0.85 : 0.95,
      ...(glow ? { map: glowTexture(), blending: THREE.AdditiveBlending } : {}) });
    this.fall = new THREE.Points(geo, mat);
    this.fall.frustumCulled = false;
    this.group.add(this.fall);
  }

  update(dt) {
    if (!this.ev) return;
    this.t += dt;
    if (this.token) { this.token.rotation.y += dt * 1.4; this.token.position.y = this.podium.y + 3.6 + Math.sin(this.t * 2) * 0.2; }
    if (this.fall) {
      const pc = this.ev.particles, P = this.podium;
      const a = this.fall.geometry.attributes.position, arr = a.array;
      const sway = pc.kind === 'leaves' || pc.kind === 'petals' ? 0.9 : pc.kind === 'snow' ? 0.4 : 0.6;
      this.seeds.forEach((s, i) => {
        s.y -= pc.fall * s.s * dt;
        if (s.y < P.y - 5) s.y += 18;
        if (s.y > P.y + 13) s.y -= 18;
        arr[i * 3] = s.x + Math.sin(this.t * 0.8 * s.s + s.p) * sway;
        arr[i * 3 + 1] = s.y;
        arr[i * 3 + 2] = s.z + Math.cos(this.t * 0.6 * s.s + s.p) * sway * 0.6;
      });
      a.needsUpdate = true;
    }
    // New Year: fireworks every couple of seconds.
    const fw = this.stage.fireworks;
    if (this.ev.phase?.fireworks && fw && fw.next > 2.4) fw.next = 0.6 + Math.random() * 1.8;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.fall?.geometry.dispose();
  }
}

// The hub sky for an event (renderer.setAtmosphere input).
export const eventSky = (ev) => ev?.sky ?? null;
