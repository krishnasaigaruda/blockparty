// The 3D scene behind the home screen: a floating garden island with your
// avatar on a podium and your pet beside you, players wandering about, a
// glowing gateway, little floating worlds in the distance (one per kind of
// game), drifting clouds, fireflies and butterflies.
import * as THREE from 'three';
import { createAvatar } from '../cosmetics/avatar.js';
import { botName } from '../game/names.js';
import { PetFollower, createPetModel } from '../cosmetics/pets.js';
import { B } from '../engine/world/blocks.js';
import { mulberry32 } from '../engine/world/textures.js';
import { World } from '../engine/world/world.js';
import { createBedModel, glowTexture, makeLabel } from '../engine/render/models.js';
import { cosmetics, fullLook, getProfile } from '../profile.js';
import { HATS, BACKS, CAPES, FACES, SKINS, SHOULDERS, HANDS, BOOTS } from '../cosmetics/catalog.js';
import { PETS } from '../cosmetics/pets.js';
import { currentEvent } from '../events.js';
import { EventDeco, applyEventBlocks } from './eventdeco.js';

const SX = 112, SY = 64, SZ = 112;
const CX = 56, CZ = 50, TOP = 30;
const PODIUM = { x: CX + 0.5, y: TOP + 2, z: CZ - 1.5 };
// Hub players keep off your plaza and out of the strip the camera looks along.
const onPlaza = (x, z) => Math.abs(x - PODIUM.x) < 3.2 && Math.abs(z - PODIUM.z) < 3.2;
const inCorridor = (x, z) => z < PODIUM.z - 2.5 && z > PODIUM.z - 14 && Math.abs(x - PODIUM.x) < 6;
const GATE = { x: CX, z: CZ + 17 };

function buildIsland() {
  const w = new World(SX, SY, SZ);
  const r = mulberry32(1234);
  const put = (x, y, z, id) => { if (x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ) w.put(x, y, z, id); };
  // Main island: a lumpy disc with a deep rocky cone underneath.
  for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
    const a = Math.atan2(z - CZ, x - CX);
    const d = Math.hypot(x - CX, (z - CZ) * 1.08);
    const edge = 24 + Math.sin(a * 5) * 2 + Math.sin(a * 9 + 1) * 1.2;
    if (d > edge) continue;
    const depth = Math.floor(3 + (edge - d) * 0.85 + r() * 2);
    for (let y = TOP - depth; y <= TOP; y++) {
      let id = y === TOP ? B.TURF : y > TOP - 3 ? B.LOAM : B.STONE;
      if (y < TOP - 3 && r() < 0.05) id = [B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.DIAMOND_ORE][Math.floor(r() * 4)];
      put(x, y, z, id);
    }
  }
  // A compact gold pedestal on a polished stone plaza (the glowing ring
  // around your feet is a mesh, see makeAura).
  for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) {
    const ring = Math.abs(x) === 2 || Math.abs(z) === 2;
    put(CX + x, TOP, CZ - 2 + z, ring && (x + z) % 2 ? B.QUARTZ : B.POLISHED);
    if (!ring) put(CX + x, TOP + 1, CZ - 2 + z, B.GOLD_BLOCK);
  }
  // Path from the podium to the gateway, with lamp posts.
  for (let z = CZ + 1; z <= GATE.z; z++) for (let x = CX - 1; x <= CX + 1; x++) if (w.get(x, TOP, z) === B.TURF) put(x, TOP, z, B.PATH);
  for (let z = CZ + 9; z < GATE.z - 1; z += 4) for (const x of [CX - 4, CX + 4]) { put(x, TOP + 1, z, B.LOG_DARK); put(x, TOP + 2, z, B.LAMP); }
  // The gateway: a quartz arch with gold trim (the glowing portal is a mesh).
  for (let y = 1; y <= 8; y++) for (const x of [GATE.x - 4, GATE.x + 4]) { put(x, TOP + y, GATE.z, y % 3 === 0 ? B.GOLD_BLOCK : B.QUARTZ); put(x, TOP + y, GATE.z + 1, B.QUARTZ); }
  for (let x = GATE.x - 4; x <= GATE.x + 4; x++) { put(x, TOP + 9, GATE.z, x === GATE.x ? B.DIAMOND_BLOCK : B.QUARTZ); put(x, TOP + 9, GATE.z + 1, B.QUARTZ); }
  for (let x = GATE.x - 2; x <= GATE.x + 2; x++) put(x, TOP + 10, GATE.z, B.GOLD_BLOCK);
  for (let x = GATE.x - 3; x <= GATE.x + 3; x++) put(x, TOP, GATE.z - 1, B.POLISHED);
  // Pond with sand shore, left of the path.
  for (let z = CZ + 4; z < CZ + 14; z++) for (let x = CX - 16; x < CX - 5; x++) {
    const d = Math.hypot(x - (CX - 10.5), (z - (CZ + 9)) * 1.2);
    if (d < 4.6) { put(x, TOP, z, B.WATER); put(x, TOP - 1, z, B.SAND); } else if (d < 5.6 && w.get(x, TOP, z) === B.TURF) put(x, TOP, z, B.SAND);
  }
  // A little bridge over the pond.
  for (let x = CX - 15; x <= CX - 7; x++) put(x, TOP + 1, CZ + 9, B.PLANKS);
  // Trees.
  const tree = (x, z, h, log = B.OAK_LOG, leaf = B.OAK_LEAF) => {
    for (let y = 1; y <= h; y++) put(x, TOP + y, z, log);
    for (let dy = h - 2; dy <= h + 2; dy++) {
      const rad = dy > h ? 1 : 2;
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) === rad && Math.abs(dz) === rad && r() < 0.6) continue;
        if (!w.get(x + dx, TOP + dy, z + dz)) put(x + dx, TOP + dy, z + dz, leaf);
      }
    }
  };
  tree(CX - 14, CZ - 10, 6); tree(CX + 14, CZ - 8, 7, B.LOG, B.LEAF_AUTUMN); tree(CX + 12, CZ + 12, 5); tree(CX - 18, CZ, 5, B.LOG, B.LEAF);
  tree(CX - 6, CZ - 18, 6); tree(CX + 8, CZ - 19, 5, B.LOG, B.LEAF_AUTUMN); tree(CX + 18, CZ + 4, 6, B.JUNGLE_LOG, B.JUNGLE_LEAF);
  tree(CX - 9, CZ + 18, 5, B.LOG, B.LEAF_AUTUMN); tree(CX + 9, CZ + 19, 6);
  // Market stall with a striped awning, right of the podium.
  for (let x = CX + 8; x <= CX + 12; x++) for (let z = CZ - 2; z <= CZ + 1; z++) put(x, TOP + 4, z, (x + z) % 2 ? B.FLUFF + 0 : B.FLUFF + 5);
  for (const [x, z] of [[CX + 8, CZ - 2], [CX + 12, CZ - 2], [CX + 8, CZ + 1], [CX + 12, CZ + 1]]) for (let y = 1; y <= 3; y++) put(x, TOP + y, z, B.PLANKS_DARK);
  put(CX + 9, TOP + 1, CZ - 1, B.CRATE); put(CX + 11, TOP + 1, CZ, B.PUMPKIN); put(CX + 10, TOP + 1, CZ + 1, B.MELON); put(CX + 9, TOP + 2, CZ - 1, B.HAY);
  // Flower beds and grass.
  for (let i = 0; i < 420; i++) {
    const x = Math.floor(r() * SX), z = Math.floor(r() * SZ);
    if (w.get(x, TOP, z) !== B.TURF || w.get(x, TOP + 1, z)) continue;
    const near = Math.hypot(x - CX, z - CZ) < 4;
    if (near) continue;
    w.put(x, TOP + 1, z, r() < 0.55 ? B.TALL_GRASS : [B.FLOWER_RED, B.FLOWER_YELLOW, B.FERN, B.FLOWER_RED][Math.floor(r() * 4)]);
  }

  // Floating worlds around the hub, one hint of each kind of game.
  const isle = (cx, cy, cz, rad, top = B.TURF, side = B.LOAM) => {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) for (let z = Math.floor(cz - rad); z <= Math.ceil(cz + rad); z++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d > rad) continue;
      const dd = Math.max(1, Math.round((1 - d / rad) * rad * 1.2 + r() * 1.5));
      put(x, cy, z, top);
      for (let i = 1; i <= dd; i++) put(x, cy - i, z, i < 2 ? side : B.STONE);
    }
  };
  const smallTree = (x, y, z, h, log = B.OAK_LOG, leaf = B.OAK_LEAF) => {
    for (let i = 1; i <= h; i++) put(x, y + i, z, log);
    for (let dy = h - 1; dy <= h + 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (!w.get(x + dx, y + dy, z + dz)) put(x + dx, y + dy, z + dz, leaf);
  };
  // Bed Wars: red wool island (the bed itself is a model, added in Stage).
  isle(22, 34, 88, 4, B.FLUFF + 0, B.TIMBER);
  for (let i = 0; i < 6; i++) put(26 + i, 34, 88 - i * 0.5 | 0, B.FLUFF + 0);
  // Jungle with a dino.
  isle(90, 38, 92, 5, B.TURF, B.MUD); smallTree(91, 38, 93, 5, B.JUNGLE_LOG, B.JUNGLE_LEAF); put(88, 39, 90, B.FERN);
  // Parkour: a floating staircase of bright blocks.
  for (let i = 0; i < 8; i++) put(40 + i * 2, 38 + i, 98 - (i % 2) * 2, [B.JUMP_PAD, B.FLUFF + 3, B.FLUFF + 4, B.CHECKPOINT, B.FLUFF + 6, B.FLUFF + 2, B.FLUFF + 1, B.FINISH][i]);
  // A castle tower.
  isle(74, 30, 100, 4, B.TURF);
  for (let y = 31; y < 40; y++) for (let x = 72; x <= 76; x++) for (let z = 98; z <= 102; z++) if (x === 72 || x === 76 || z === 98 || z === 102) put(x, y, z, (x + y + z) % 5 ? B.BRICKS : B.BRICKS_MOSSY);
  for (let x = 72; x <= 76; x += 2) for (const z of [98, 102]) put(x, 40, z, B.BRICKS);
  for (let y = 40; y < 44; y++) put(74, y, 100, B.LOG_DARK);
  put(75, 43, 100, B.FLUFF + 1); put(76, 43, 100, B.FLUFF + 1);
  // Waterfall island on the left.
  isle(10, 40, 62, 4); smallTree(9, 40, 61, 4);
  for (let y = 26; y <= 40; y++) put(13, y, 64, B.WATER);
  // Sky Block style mini island on the right, with a cobble generator.
  isle(100, 36, 58, 3); put(100, 37, 58, B.COBBLE_GEN); smallTree(99, 36, 57, 4);
  // Snowy peak far behind.
  isle(56, 44, 108, 3, B.SNOW, B.STONE); for (let y = 45; y < 48; y++) put(56, y, 108, B.ICE);
  return w;
}

// ------------------------------------------------------------ emote moves
// Procedural emote animations for the hub avatar and the shop thumbnails.
// Each returns a pose at time t (seconds): { armR: [x, y, z], armL, legR,
// legL, torso, head, y (hop), spin }. Arms: +x swings forward, armR +z / armL
// -z lift out to the side.

const PI = Math.PI;
const S = Math.sin;
const MOVES = {
  wave: (t) => ({ armR: [0.2, 0, 2.6 + S(t * 9) * 0.35], head: [0.05, 0.15 * S(t * 2)] }),
  hello: (t) => MOVES.wave(t),
  cheer: (t) => ({ armR: [0, 0, 2.7 + S(t * 12) * 0.12], armL: [0, 0, -2.7 - S(t * 12) * 0.12], y: Math.abs(S(t * 6)) * 0.35, head: [0.25, 0] }),
  dance: (t) => ({ armR: [S(t * 8) * 0.8, 0, 1.2 + S(t * 8) * 0.6], armL: [-S(t * 8) * 0.8, 0, -1.2 + S(t * 8) * 0.6], legR: [S(t * 8) * 0.5], legL: [-S(t * 8) * 0.5], torso: [0, S(t * 4) * 0.3], y: Math.abs(S(t * 8)) * 0.12 }),
  groove: (t) => ({ armR: [1.2 + S(t * 10) * 0.4, 0, 0.3], armL: [1.2 - S(t * 10) * 0.4, 0, -0.3], torso: [0, 0, S(t * 5) * 0.15], legR: [S(t * 10) * 0.3], y: Math.abs(S(t * 10)) * 0.08 }),
  clap: (t) => ({ armR: [1.3, 0, -0.35 + Math.abs(S(t * 12)) * 0.5], armL: [1.3, 0, 0.35 - Math.abs(S(t * 12)) * 0.5] }),
  salute: () => ({ armR: [2.4, 0, -1.1], head: [0.1, 0] }),
  flex: (t) => ({ armR: [0, 0, 1.6], armL: [0, 0, -1.6], torso: [0.05 + S(t * 6) * 0.04], head: [0.15, S(t * 3) * 0.2] }),
  bow: (t) => ({ torso: [-0.8 * Math.min(1, Math.abs(S(t * 1.6)) * 1.5), 0], armR: [0.3, 0, 0.2], armL: [0.3, 0, -0.2] }),
  laugh: (t) => ({ torso: [0.15 + S(t * 14) * 0.05], head: [0.45, 0], armR: [0.9, 0, -0.4], armL: [0.9, 0, 0.4] }),
  cry: (t) => ({ armR: [2.4, -0.4, -0.6], armL: [2.4, 0.4, 0.6], head: [-0.4 + S(t * 10) * 0.05, 0], torso: [-0.15] }),
  facepalm: () => ({ armR: [2.5, -0.3, -0.7], head: [-0.35, 0.1] }),
  shrug: (t) => ({ armR: [0.4, 0, 0.9 + S(t * 3) * 0.1], armL: [0.4, 0, -0.9 - S(t * 3) * 0.1], head: [0, 0, 0.2] }),
  point: () => ({ armR: [1.6, 0, 0], head: [0.05, 0] }),
  think: (t) => ({ armR: [2.2, -0.2, -0.8], armL: [0.9, 0, 0.6], head: [0.2, 0.3 * S(t)] }),
  thumbs: () => ({ armR: [1.4, 0, 0.1], head: [0.05, 0] }),
  heart: () => ({ armR: [2.6, 0, -0.7], armL: [2.6, 0, 0.7] }),
  spin: (t) => ({ armR: [0, 0, 1.5], armL: [0, 0, -1.5], spin: t * 6 }),
  jump: (t) => ({ y: Math.abs(S(t * 5)) * 0.6, armR: [0, 0, 2.4], armL: [0, 0, -2.4], legR: [0.4], legL: [0.4] }),
  sit: () => ({ legR: [1.5], legL: [1.5], y: -0.6, armR: [0.6, 0, 0.1], armL: [0.6, 0, -0.1] }),
  sleep: (t) => ({ head: [-0.5, 0, 0.3], torso: [-0.1], armR: [0.1, 0, 0.05], armL: [0.1, 0, -0.05], y: S(t * 2) * 0.02 }),
  robot: (t) => ({ armR: [Math.round(S(t * 4)) * 0.9 + 0.6, 0, 0], armL: [-Math.round(S(t * 4)) * 0.9 + 0.6, 0, 0], head: [0, Math.round(S(t * 2)) * 0.4] }),
  zombie: (t) => ({ armR: [1.5, 0, 0], armL: [1.5, 0, 0], head: [0, 0, S(t * 2) * 0.2], torso: [-0.1] }),
  victory: (t) => ({ armR: [0, 0, 2.8], armL: [0.3, 0, -0.3], y: Math.abs(S(t * 4)) * 0.2 }),
  taunt: (t) => ({ armR: [1.2, 0, 0.2 + S(t * 12) * 0.15], armL: [0, 0, -0.4], head: [0.1, 0.2] }),
  kick: (t) => ({ legR: [1.4 * Math.abs(S(t * 3))], armR: [-0.5], armL: [0.6] }),
  stretch: (t) => ({ armR: [PI, 0, 0.2], armL: [PI, 0, -0.2], torso: [0, 0, S(t * 2) * 0.2] }),
};
const WORDS = Object.keys(MOVES);

// The move for an emote id/name: an exact match, else a word it contains,
// else a cheerful default.
export function emoteMove(id = '', name = '') {
  const s = `${id} ${name}`.toLowerCase();
  if (MOVES[id]) return MOVES[id];
  const w = WORDS.find((k) => s.includes(k));
  return MOVES[w] ?? ((t) => ({ armR: [0, 0, 2.4 + S(t * 6) * 0.2], armL: [0, 0, -2.4 - S(t * 6) * 0.2], y: Math.abs(S(t * 6)) * 0.2 }));
}

// A still pose for thumbnails (rounded so it makes a stable cache key).
export function emoteStill(id, name) {
  const p = emoteMove(id, name)(0.3);
  const r = (v) => (Array.isArray(v) ? v.map((x) => Math.round(x * 100) / 100) : Math.round(v * 100) / 100);
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, r(v)]));
}

// The in-game emote animations (game/actor.js applyEmotePose), once loaded;
// until then (or for unknown ids) the moves above are used.
let emotePoser = null;
let emoteDur = () => 3;
export function setEmotePoser(fn, durOf) { emotePoser = fn; if (durOf) emoteDur = durOf; }

function applyMove(m, p) {
  for (const part of ['armR', 'armL', 'legR', 'legL', 'torso', 'head']) {
    const v = p[part];
    if (v && m[part]) m[part].rotation.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  }
}

// ------------------------------------------------------------ life: clouds, fireflies, butterflies

function makeClouds(group, r) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, emissive: 0xbcd6ff, emissiveIntensity: 0.25 });
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group();
    const n = 3 + Math.floor(r() * 4);
    for (let j = 0; j < n; j++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(4 + r() * 6, 1.2 + r() * 1.4, 3 + r() * 4), mat);
      m.position.set(j * 3 - n * 1.5 + r(), r() * 1.2, r() * 3 - 1.5);
      g.add(m);
    }
    const c = { g, x: r() * 220 - 50, y: 46 + r() * 14, z: 20 + r() * 110, speed: 0.6 + r() * 0.8 };
    g.position.set(c.x, c.y, c.z);
    group.add(g);
    clouds.push(c);
  }
  return clouds;
}

function makeFireflies(group, r) {
  const n = 70;
  const pos = new Float32Array(n * 3);
  const seeds = [];
  for (let i = 0; i < n; i++) {
    const a = r() * PI * 2, d = 4 + r() * 20;
    seeds.push({ x: CX + Math.cos(a) * d, y: TOP + 1.5 + r() * 4, z: CZ + Math.sin(a) * d, p: r() * 10, s: 0.4 + r() * 0.8 });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: glowTexture(), color: 0xfff0a0, size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  group.add(pts);
  return { pts, seeds, pos };
}

function makeButterflies(group, r) {
  const list = [];
  const cols = [0xff7ad9, 0xffd23f, 0x7af0ff, 0xffffff, 0xff8a3a, 0xb06bff];
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide });
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.18), mat);
      w.geometry.translate(0.11 * s, 0, 0);
      const pivot = new THREE.Group();
      pivot.add(w);
      g.add(pivot);
      wings.push({ pivot, s });
    }
    g.scale.setScalar(1.2);
    group.add(g);
    // Only behind the podium, so none flutter right past the camera.
    const a = 0.25 + r() * (PI - 0.5), d = 6 + r() * 14;
    list.push({ g, wings, home: new THREE.Vector3(CX + Math.cos(a) * d, TOP + 1.6, CZ + Math.sin(a) * d), p: r() * 10, sp: 0.4 + r() * 0.5 });
  }
  return list;
}

// A slowly turning ring of light on the podium under your character, and
// motes drifting up around you.
function makeAura() {
  const g = new THREE.Group();
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.translate(64, 64);
  c.strokeStyle = '#ffffff';
  c.lineCap = 'round';
  c.lineWidth = 7;
  for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(0, 0, 54, (i / 12) * PI * 2, (i / 12) * PI * 2 + 0.32); c.stroke(); }
  c.lineWidth = 3;
  c.beginPath(); c.arc(0, 0, 42, 0, PI * 2); c.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: tex, color: 0xffe27a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffd23f, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  pool.rotation.x = -PI / 2;
  pool.position.y = 0.02;
  g.add(pool);
  const n = 26;
  const pos = new Float32Array(n * 3);
  const motes = Array.from({ length: n }, (_, i) => ({ a: (i / n) * PI * 2, r: 0.55 + (i % 5) * 0.12, p: i / n, s: 0.25 + (i % 7) * 0.05 }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), color: 0xfff2b0, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pts.frustumCulled = false;
  g.add(pts);
  return { g, ring, pool, motes, pos, pts };
}

// Confetti burst (buying something, hatching a pet, claiming a reward).
const CONFETTI_COLORS = [0xff4b4b, 0xffd23f, 0x5bd23c, 0x3f9bff, 0xff7ad9, 0x7af0ff, 0xffffff];
function makeConfetti() {
  const n = 140;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, fog: false }));
  pts.frustumCulled = false;
  pts.visible = false;
  return { pts, pos, col, vel: new Float32Array(n * 3), n, t: 0, live: false };
}

// Party fireworks now and then, far off behind the portal.
function makeFireworks(group) {
  const list = [];
  for (let f = 0; f < 3; f++) {
    const n = 70;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), size: 2.4, vertexColors: true, transparent: true, depthWrite: false }));
    pts.frustumCulled = false;
    pts.visible = false;
    group.add(pts);
    list.push({ pts, pos, col, vel: new Float32Array(n * 3), n, state: 'idle', t: 0, from: new THREE.Vector3(), to: new THREE.Vector3() });
  }
  return { list, next: 3 };
}

function makePortal() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float t; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; p.x *= 0.62;
        float r = length(p), a = atan(p.y, p.x);
        float swirl = sin(a * 5.0 + r * 9.0 - t * 2.2) * 0.5 + 0.5;
        float ring = smoothstep(1.0, 0.25, r);
        vec3 c = mix(vec3(0.25, 0.55, 1.0), vec3(1.0, 0.45, 0.95), swirl);
        c = mix(c, vec3(1.0, 0.95, 0.7), smoothstep(0.35, 0.0, r) * 0.6);
        float sparkle = step(0.985, fract(sin(dot(floor(vUv * 40.0 + t * 0.6), vec2(12.9898, 78.233))) * 43758.5453));
        gl_FragColor = vec4(c * (0.55 + swirl * 0.45) + sparkle * 0.6, ring * 0.85);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 8), mat);
  m.position.set(GATE.x + 0.5, TOP + 5, GATE.z + 0.5);
  return m;
}

export class Stage {
  constructor(renderer) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.world = buildIsland();
    this.setupEvent();   // seasonal makeover (eventdeco.js)
    this.yaw = 0.3;          // avatar spin (drag to rotate)
    this.spinVel = 0;
    this.t = 0;
    this.walkers = [];
    this.preview = null;     // try-on overrides from the shop
    this.emote = null;       // { move, t } while previewing an emote
    this.camMode = 'home';
    const r = mulberry32(77);
    this.clouds = makeClouds(this.group, r);
    this.flies = makeFireflies(this.group, r);
    this.butterflies = makeButterflies(this.group, r);
    this.portal = makePortal();
    this.group.add(this.portal);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xb08aff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.set(16, 16, 1);
    halo.position.copy(this.portal.position);
    this.portalHalo = halo;
    this.group.add(halo);
    this.aura = makeAura();
    this.aura.g.position.set(PODIUM.x, PODIUM.y, PODIUM.z);
    this.group.add(this.aura.g);
    this.confetti = makeConfetti();
    this.group.add(this.confetti.pts);
    this.fireworks = makeFireworks(this.group);
    this.flashes = [];       // portal flashes when hub players come and go
    this.names = new Set();  // names in use by hub players
    // Decorations that aren't blocks: the bed on the Bed Wars island, a dino
    // on the jungle island, a dragon circling far away.
    try { const bed = createBedModel(0); bed.position.set(21, 35, 87); bed.rotation.y = 0.4; this.group.add(bed); } catch { /* optional */ }
    this.extras = [];
    for (const [kind, x, y, z, ry] of [['dino', 89, 39, 91, 2.2], ['dragon', 0, 0, 0, 0]]) {
      try {
        const p = createPetModel(kind);
        p.root.position.set(x, y, z);
        p.root.rotation.y = ry;
        if (kind === 'dragon') p.root.scale.setScalar(3);
        this.group.add(p.root);
        this.extras.push({ kind, p });
      } catch { /* optional */ }
    }
  }

  // Seasonal event: island blocks, props, falling particles (eventdeco.js).
  // Called again on enter() so a changed preview (/event) shows without a reload.
  setupEvent() {
    const ev = currentEvent();
    this.evId = ev?.id ?? null;
    this.evPhase = ev?.phase?.id ?? null;
    applyEventBlocks(this.world, ev, TOP);
    this.eventDeco?.dispose();
    this.eventDeco = new EventDeco(this, ev, PODIUM);
    this.group.add(this.eventDeco.group);
  }

  refreshEvent() { this.eventDeco?.buildProps?.(); }

  enter() {
    const r = this.renderer;
    const ev = currentEvent();
    if ((ev?.id ?? null) !== this.evId || (ev?.phase?.id ?? null) !== this.evPhase) { this.world = buildIsland(); this.setupEvent(); }
    r.setWorld(this.world);
    r.buildAll();
    if (ev?.sky) r.setAtmosphere({ fog: [70, 190], ...ev.sky });
    else r.setSky('day', 70, 190);
    r.scene.add(this.group);
    r.showHand = false;
    this.rebuild();
    if (!this.walkers.length) this.spawnWalkers();
  }

  leave() {
    this.renderer.scene.remove(this.group);
  }

  // Rebuild the avatar (and pet) from the profile plus any shop try-on.
  rebuild() {
    const p = getProfile();
    const c = cosmetics(p);
    const pv = this.preview ?? {};
    if (this.avatar) this.group.remove(this.avatar.root);
    const skin = pv.skin ? SKINS.find((s) => s.id === pv.skin) : null;
    const look = skin ? { ...(skin.look ?? {}), ...p.look, outfit: skin.outfit } : { ...fullLook(p), ...(pv.look ?? {}) };
    this.avatar = createAvatar({
      name: p.name, look, showName: false,
      hat: pv.hat !== undefined ? (pv.hat === 'none' ? null : pv.hat) : c.hat,
      face: pv.face !== undefined ? (pv.face === 'none' ? null : pv.face) : c.face,
      back: pv.back !== undefined ? (pv.back === 'none' ? null : pv.back) : c.back,
      shoulder: pv.shoulder !== undefined ? (pv.shoulder === 'none' ? null : pv.shoulder) : c.shoulder,
      hands: pv.hands !== undefined ? (pv.hands === 'none' ? null : pv.hands) : c.hands,
      boots: pv.boots !== undefined ? (pv.boots === 'none' ? null : pv.boots) : c.boots,
      cape: pv.cape !== undefined ? (CAPES.find((x) => x.id === pv.cape && x.id !== 'none') ?? null) : c.cape,
    });
    this.avatar.lookAround = true;
    this.avatar.root.position.set(PODIUM.x, PODIUM.y, PODIUM.z);
    this.group.add(this.avatar.root);

    const pet = pv.pet !== undefined ? pv.pet : c.pet;
    const key = pet ? `${pet.kind}|${pet.golden}` : '';
    if (key !== this.petKey) {
      this.petKey = key;
      if (this.pet) this.group.remove(this.pet.root);
      this.pet = pet ? createPetModel(pet.kind, { golden: pet.golden }) : null;
      if (this.pet) {
        this.pet.root.position.set(PODIUM.x + 1.15, PODIUM.y, PODIUM.z - 0.4);
        this.pet.root.rotation.y = 0.5;
        this.group.add(this.pet.root);
      }
    }
  }

  setPreview(pv) { this.preview = pv; this.emote = null; this.rebuild(); }

  // The Blender pet models finished loading: swap them in for the box ones.
  refreshPets() {
    for (const k of this.walkers) {
      const old = k.pet;
      this.group.remove(old.model.root);
      k.pet = new PetFollower(this.group, k.kind, { side: k.side });
      k.pet.pos = old.pos;
      k.pet.yaw = old.yaw;
      k.pet.model.root.visible = !(k.gone > 0);
    }
    for (const e of this.extras) {
      try {
        const p = createPetModel(e.kind);
        p.root.position.copy(e.p.root.position);
        p.root.rotation.copy(e.p.root.rotation);
        p.root.scale.copy(e.p.root.scale);
        this.group.remove(e.p.root);
        this.group.add(p.root);
        e.p = p;
      } catch { /* keep the old one */ }
    }
  }

  updateFireworks(dt) {
    const fw = this.fireworks;
    fw.next -= dt;
    if (fw.next <= 0) {
      const f = fw.list.find((x) => x.state === 'idle');
      if (f) {
        f.state = 'rise';
        f.t = 0;
        // Behind the portal, low enough to burst inside the home view.
        f.from.set(CX + (Math.random() - 0.5) * 44, TOP - 2, CZ + 30 + Math.random() * 16);
        f.to.set(f.from.x + (Math.random() - 0.5) * 4, TOP + 8 + Math.random() * 4, f.from.z);
        const tint = new THREE.Color(CONFETTI_COLORS[Math.floor(Math.random() * 6)]);
        const tint2 = new THREE.Color(CONFETTI_COLORS[Math.floor(Math.random() * 6)]);
        for (let i = 0; i < f.n; i++) {
          const c = i % 3 ? tint : tint2;
          f.col[i * 3] = c.r; f.col[i * 3 + 1] = c.g; f.col[i * 3 + 2] = c.b;
        }
        f.pts.geometry.attributes.color.needsUpdate = true;
        f.pts.visible = true;
        f.pts.material.opacity = 1;
        f.pts.material.size = 1.8;
      }
      // Sometimes two close together, then a pause.
      fw.next = Math.random() < 0.3 ? 0.5 : 7 + Math.random() * 9;
    }
    for (const f of fw.list) {
      if (f.state === 'idle') continue;
      f.t += dt;
      const attr = f.pts.geometry.attributes.position;
      if (f.state === 'rise') {
        // A spark climbing (all the points together, so it reads as one).
        const k = Math.min(1, f.t / 1.1);
        const e = 1 - (1 - k) * (1 - k);
        const x = f.from.x + (f.to.x - f.from.x) * e, y = f.from.y + (f.to.y - f.from.y) * e, z = f.from.z;
        for (let i = 0; i < f.n; i++) { f.pos[i * 3] = x; f.pos[i * 3 + 1] = y - (i % 8) * 0.25 * (1 - k); f.pos[i * 3 + 2] = z; }
        f.pts.material.size = 1.8;
        if (k >= 1) {
          f.state = 'burst';
          f.t = 0;
          for (let i = 0; i < f.n; i++) {
            // Points on a sphere, a little uneven.
            const u = Math.random() * 2 - 1, a = Math.random() * PI * 2, r = Math.sqrt(1 - u * u), sp = 11 + Math.random() * 3;
            f.vel[i * 3] = Math.cos(a) * r * sp; f.vel[i * 3 + 1] = u * sp; f.vel[i * 3 + 2] = Math.sin(a) * r * sp;
          }
        }
      } else {
        for (let i = 0; i < f.n; i++) {
          f.vel[i * 3 + 1] -= 4 * dt;
          for (let a = 0; a < 3; a++) { f.vel[i * 3 + a] *= Math.pow(0.25, dt); f.pos[i * 3 + a] += f.vel[i * 3 + a] * dt; }
        }
        f.pts.material.size = 2.6;
        f.pts.material.opacity = Math.max(0, 1 - Math.max(0, f.t - 0.6) / 1.2);
        if (f.t > 1.8) { f.state = 'idle'; f.pts.visible = false; }
      }
      attr.needsUpdate = true;
    }
  }

  // Confetti over your character (optionally in one colour, e.g. a rarity).
  celebrate(color = null) {
    const c = this.confetti;
    const tint = new THREE.Color();
    for (let i = 0; i < c.n; i++) {
      const a = Math.random() * PI * 2, up = 3.5 + Math.random() * 3.5, out = 1 + Math.random() * 2.6;
      c.pos[i * 3] = PODIUM.x + (Math.random() - 0.5) * 0.4;
      c.pos[i * 3 + 1] = PODIUM.y + 1.6;
      c.pos[i * 3 + 2] = PODIUM.z + (Math.random() - 0.5) * 0.4;
      c.vel[i * 3] = Math.cos(a) * out;
      c.vel[i * 3 + 1] = up;
      c.vel[i * 3 + 2] = Math.sin(a) * out;
      tint.set(color && Math.random() < 0.6 ? color : CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      c.col[i * 3] = tint.r; c.col[i * 3 + 1] = tint.g; c.col[i * 3 + 2] = tint.b;
    }
    c.pts.geometry.attributes.position.needsUpdate = true;
    c.pts.geometry.attributes.color.needsUpdate = true;
    c.t = 0;
    c.live = true;
    c.pts.visible = true;
    c.pts.material.opacity = 1;
  }

  // Preview an emote on your avatar (null stops).
  playEmote(id, name) {
    this.emote = id ? { id, move: emoteMove(id, name), t: 0 } : null;
    if (!id && this.avatar) { this.avatar.body.position.set(0, 0, 0); this.avatar.body.rotation.set(0, 0, 0); }
  }

  spawnWalkers() {
    const r = mulberry32(99);
    for (let i = 0; i < 5; i++) {
      const k = this.makeWalker(i, r);
      // Somewhere on dry grass, off the plaza and out of the camera's way.
      for (let tries = 0; tries < 30; tries++) {
        k.x = CX - 14 + r() * 28; k.z = CZ - 6 + r() * 22;
        const fx = Math.floor(k.x), fz = Math.floor(k.z);
        if (!onPlaza(k.x, k.z) && !inCorridor(k.x, k.z) && this.world.get(fx, TOP, fz) === B.TURF && !this.world.get(fx, TOP + 1, fz)) break;
      }
      k.yaw = r() * 6; k.wait = r() * 3;
      this.walkers.push(k);
    }
  }

  // One hub player: a random name, outfit, cosmetics and pet.
  makeWalker(i, r = Math.random) {
    const pick = (arr) => arr[1 + Math.floor(r() * (arr.length - 1))].id;
    const name = botName(i, Math.random, this.names);
    const m = createAvatar({
      name, showName: true, nameColor: '#e8f4ff',
      look: { outfit: SKINS[Math.floor(r() * SKINS.length)].outfit, color: ['#ff4b4b', '#3f7bff', '#ffd23f', '#4fd65a', '#ff7ad9', '#ff8a2a', '#3fe0e0'][i % 7] },
      hat: r() < 0.7 ? pick(HATS) : null, face: r() < 0.4 ? pick(FACES) : null,
      back: r() < 0.5 ? pick(BACKS) : null, cape: r() < 0.3 ? CAPES[1 + Math.floor(r() * (CAPES.length - 1))] : null,
      shoulder: r() < 0.25 ? pick(SHOULDERS) : null, hands: r() < 0.12 ? pick(HANDS) : null, boots: r() < 0.12 ? pick(BOOTS) : null,
    });
    this.group.add(m.root);
    const petKinds = Object.keys(PETS);
    const kind = petKinds[Math.floor(r() * petKinds.length)];
    const side = i % 2 ? 1 : -1;
    const pet = new PetFollower(this.group, kind, { side });
    return { m, pet, kind, side, name, x: CX, z: CZ + 8, yaw: 0, target: null, route: null, stuck: 0, wait: 0, move: null, mt: 0, gone: 0 };
  }

  // A burst of light in the portal (someone left for a game or arrived).
  portalFlash() {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xe0c8ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.set(GATE.x + 0.5, TOP + 2.2, GATE.z + 0.2);
    s.scale.setScalar(1);
    this.group.add(s);
    this.flashes.push({ s, t: 0 });
  }

  // Walk into the portal: to the start of the path, then along it.
  sendToPortal(k) {
    k.route = [{ x: CX + 0.5, z: CZ + 5 }, { x: CX + 0.5, z: GATE.z - 3 }, { x: GATE.x + 0.5, z: GATE.z + 0.2, portal: true }];
    // From behind the podium, walk round it rather than through you.
    if (k.z < CZ + 1) k.route.unshift({ x: k.x < CX ? CX - 4.5 : CX + 5.5, z: CZ + 2 });
    k.target = null;
    k.stuck = 0;
  }

  // Off to a game: vanish into the portal, and a new player comes out later.
  enterPortal(k) {
    this.portalFlash();
    k.m.root.visible = false;
    k.pet.model.root.visible = false;
    k.gone = 5 + Math.random() * 9;
    k.route = null;
    k.target = null;
    k.move = null;
  }

  arriveFromPortal(k, idx) {
    this.group.remove(k.m.root);
    this.group.remove(k.pet.model.root);
    // Free the old player's own textures (skin and name tag).
    try {
      k.m.atlas?.tex?.dispose?.();
      k.m.atlas?.mat?.dispose?.();
      k.m.root.traverse((o) => { if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); } });
    } catch { /* already gone */ }
    this.names.delete(k.name?.toLowerCase());
    const fresh = this.makeWalker(idx + Math.floor(Math.random() * 7));
    Object.assign(k, fresh, { x: GATE.x + 0.5 + (Math.random() - 0.5), z: GATE.z - 0.6, yaw: 0, wait: 0 });
    k.route = [{ x: CX + 0.5 + (Math.random() - 0.5) * 2, z: CZ + 6 }];
    this.portalFlash();
  }

  updateWalkers(dt) {
    const w = this.world;
    this.walkers.forEach((k, idx) => {
      if (k.gone > 0) {
        k.gone -= dt;
        if (k.gone <= 0) this.arriveFromPortal(k, idx);
        return;
      }
      let speed = 0;
      if (k.wait > 0) {
        k.wait -= dt;
        // Now and then someone stops to emote.
        if (!k.move && !k.route && Math.random() < dt * 0.15) { k.move = emoteMove(['wave', 'cheer', 'dance', 'jump', 'clap'][Math.floor(Math.random() * 5)]); k.mt = 0; k.wait = Math.max(k.wait, 2.5); }
      } else {
        k.move = null;
        // Now and then someone heads off through the portal to a game.
        if (!k.target && !k.route && Math.random() < 0.1 && !this.walkers.some((o) => o !== k && (o.route?.at(-1)?.portal || o.gone > 0))) this.sendToPortal(k);
        if (!k.target && k.route?.length) k.target = k.route[0];
        if (!k.target) {
          for (let tries = 0; tries < 10; tries++) {
            const tx = CX - 18 + Math.random() * 36, tz = CZ - 20 + Math.random() * 38;
            const sy = w.surface(Math.floor(tx), Math.floor(tz), SY - 1);
            // Dry grass, away from the podium and out of the strip between the
            // camera and you (someone standing there would block the view).
            const inView = inCorridor(tx, tz) || Math.abs(tz - (PODIUM.z - 2.5)) < 1 && Math.abs(tx - PODIUM.x) < 7;
            if (sy === TOP + 1 && !inView && w.get(Math.floor(tx), TOP, Math.floor(tz)) !== B.WATER && Math.hypot(tx - PODIUM.x, tz - PODIUM.z) > 5) { k.target = { x: tx, z: tz }; break; }
          }
        }
        if (k.target) {
          const dx = k.target.x - k.x, dz = k.target.z - k.z, d = Math.hypot(dx, dz);
          if (d < (k.route ? 0.6 : 0.3)) {
            const leg = k.route?.shift();
            k.target = null;
            if (leg?.portal) { this.enterPortal(k); return; }
            if (k.route && !k.route.length) k.route = null;
            k.wait = k.route ? 0 : 1 + Math.random() * 4;
          }
          else {
            // Ease into the walk and slow down near the target, like a person.
            const want = Math.atan2(-dx, -dz);
            let dy = want - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            k.yaw += dy * Math.min(1, dt * 5);
            speed = (k.spd ?? 0) + ((Math.abs(dy) > 1 ? 0.8 : Math.min(2.4, 0.9 + d)) - (k.spd ?? 0)) * Math.min(1, dt * 3);
            const nx = k.x - Math.sin(k.yaw) * speed * dt, nz = k.z - Math.cos(k.yaw) * speed * dt;
            const fx = Math.floor(nx), fz = Math.floor(nz);
            const sy = w.surface(fx, fz, SY - 1);
            // Never into the pond: no water at grass level or under the feet.
            const wet = w.get(fx, TOP, fz) === B.WATER || w.get(fx, sy, fz) === B.WATER || w.get(fx, sy - 1, fz) === B.WATER;
            // Stay off the plaza and out of the camera's view of you (walking
            // out of it is fine, for anyone who starts there).
            const keepOut = (onPlaza(nx, nz) && !onPlaza(k.x, k.z)) || (inCorridor(nx, nz) && !inCorridor(k.x, k.z));
            if (!wet && !keepOut && sy >= TOP + 1 && sy <= TOP + 2 && !w.solidAt(fx, sy, fz)) { k.x = nx; k.z = nz; } else {
              k.target = null; k.wait = 0.5 + Math.random(); speed = 0;
              // Blocked on the way somewhere: give up after a few tries.
              if (k.route && ++k.stuck > 3) k.route = null;
            }
          }
        }
      }
      const y = Math.max(TOP + 1, w.surface(Math.floor(k.x), Math.floor(k.z), SY - 1));
      k.m.root.position.set(k.x, y, k.z);
      k.m.root.rotation.y = k.yaw;
      k.spd = speed;
      k.m.animate(dt, { speed });
      if (!k.move) { k.m.body.position.y = k.m.bob ?? 0; k.m.body.rotation.set(0, k.m.twist ?? 0, k.m.sway ?? 0); }
      if (k.move) {
        k.mt += dt;
        const p = k.move(k.mt);
        applyMove(k.m, p);
        k.m.root.position.y = y + Math.max(0, p.y ?? 0);
      }
      k.pet.update(dt, { x: k.x, y, z: k.z, yaw: k.yaw }, w);
    });
  }

  updateLife(dt) {
    const t = this.t;
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x > 170) c.x = -60;
      c.g.position.set(c.x, c.y + Math.sin(t * 0.2 + c.z) * 0.3, c.z);
    }
    const { seeds, pos, pts } = this.flies;
    seeds.forEach((s, i) => {
      pos[i * 3] = s.x + Math.sin(t * s.s + s.p) * 1.4;
      pos[i * 3 + 1] = s.y + Math.sin(t * s.s * 1.7 + s.p * 2) * 0.6;
      pos[i * 3 + 2] = s.z + Math.cos(t * s.s * 0.8 + s.p) * 1.4;
    });
    pts.geometry.attributes.position.needsUpdate = true;
    pts.material.opacity = 0.55 + Math.sin(t * 2.3) * 0.25;
    for (const b of this.butterflies) {
      const tt = t * b.sp + b.p;
      b.g.position.set(b.home.x + Math.sin(tt) * 3, b.home.y + Math.sin(tt * 2.3) * 0.6 + 0.4, b.home.z + Math.sin(tt * 0.7) * 3);
      b.g.rotation.y = -tt + PI / 2;
      const flap = Math.sin(t * 22 + b.p) * 1.1;
      for (const wg of b.wings) wg.pivot.rotation.z = flap * wg.s;
    }
    this.portal.material.uniforms.t.value = t;
    this.portalHalo.material.opacity = 0.45 + Math.sin(t * 1.5) * 0.12;
    // Podium aura.
    const au = this.aura;
    au.ring.rotation.z = t * 0.35;
    au.ring.material.opacity = 0.55 + Math.sin(t * 2) * 0.15;
    au.pool.material.opacity = 0.35 + Math.sin(t * 2 + 1) * 0.08;
    au.motes.forEach((m, i) => {
      const f = (m.p + t * m.s * 0.5) % 1;
      const a = m.a + t * 0.4;
      au.pos[i * 3] = Math.cos(a) * m.r;
      au.pos[i * 3 + 1] = f * 2.4;
      au.pos[i * 3 + 2] = Math.sin(a) * m.r;
    });
    au.pts.geometry.attributes.position.needsUpdate = true;
    au.pts.material.opacity = 0.75;
    // Portal flashes.
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      const k = Math.min(1, f.t / 0.7);
      f.s.scale.setScalar(1 + k * 7);
      f.s.material.opacity = 1 - k;
      if (k >= 1) { this.group.remove(f.s); f.s.material.dispose(); this.flashes.splice(i, 1); }
    }
    this.updateFireworks(dt);
    // Confetti.
    const c = this.confetti;
    if (c.live) {
      c.t += dt;
      for (let i = 0; i < c.n; i++) {
        c.vel[i * 3 + 1] -= 9 * dt;
        for (let a = 0; a < 3; a++) c.vel[i * 3 + a] *= Math.pow(0.4, dt);
        c.pos[i * 3] += c.vel[i * 3] * dt;
        c.pos[i * 3 + 1] += c.vel[i * 3 + 1] * dt;
        c.pos[i * 3 + 2] += c.vel[i * 3 + 2] * dt;
      }
      c.pts.geometry.attributes.position.needsUpdate = true;
      c.pts.material.opacity = Math.max(0, 1 - Math.max(0, c.t - 1.6) / 0.8);
      if (c.t > 2.4) { c.live = false; c.pts.visible = false; }
    }
    for (const e of this.extras) {
      if (e.kind === 'dragon') {
        const a = t * 0.12;
        e.p.root.position.set(CX + Math.cos(a) * 60, 52 + Math.sin(t * 0.5) * 3, CZ + 40 + Math.sin(a) * 30);
        e.p.root.rotation.y = -a + PI;
        e.p.update(dt, 3);
      } else e.p.update(dt, 0);
    }
  }

  // Camera framing: 'home' puts the avatar right of centre; 'shop' zooms in.
  update(dt) {
    this.t += dt;
    if (!this.dragging) { this.spinVel *= Math.pow(0.05, dt); this.yaw += this.spinVel * dt; }
    // Turntable in the shop and wardrobe (drag still spins it).
    if (!this.dragging && this.camMode === 'shop' && Math.abs(this.spinVel) < 0.3) this.yaw += dt * 0.55;
    this.avatar.root.rotation.y = this.yaw;
    this.avatar.animate(dt, { speed: 0 });
    this.avatar.root.position.y = PODIUM.y;
    if (this.emote) {
      this.emote.t += dt;
      if (emotePoser && emoteDur(this.emote.id)) {
        // Replay with a short pause in between (looping emotes run a few seconds).
        const dur = Math.min(6, emoteDur(this.emote.id));
        try { emotePoser(this.avatar, this.emote.id, this.emote.t % (dur + 0.7)); } catch { this.emote.id = null; }
      } else {
        const p = this.emote.move(this.emote.t);
        applyMove(this.avatar, p);
        this.avatar.root.position.y = PODIUM.y + Math.max(-0.6, p.y ?? 0);
        if (p.spin) this.avatar.root.rotation.y = this.yaw + p.spin;
      }
    }
    if (this.pet) this.pet.update(dt, 0);
    this.updateWalkers(dt);
    this.updateLife(dt);
    this.eventDeco?.update(dt);

    const cam = this.renderer.camera;
    const wide = window.innerWidth > 900;
    const home = this.camMode === 'home';
    // Home: a longer lens from further back, so your character stands tall
    // against the portal and islands instead of the podium filling the view.
    const fov = home ? 36 : 50;
    const zoom = this.camMode === 'shop' ? 5.2 : this.camMode === 'pets' ? 5.4 : home ? 9.2 : 7.2;
    // Put your character in the middle of the screen space the menus leave
    // free. Screen-right is world -x here (the camera looks toward +z), so a
    // positive offset pushes the avatar to the right.
    const [l, r] = this.freeArea();
    const ndc = ((l + r) / 2 / window.innerWidth) * 2 - 1;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const side = wide ? ndc * zoom * Math.tan((fov * PI) / 360) * aspect * 0.97 : 0;
    const focus = new THREE.Vector3(PODIUM.x + side, PODIUM.y + (home ? 1.55 : 0.95), PODIUM.z);
    const ang = Math.sin(this.t * 0.15) * (home ? 0.07 : 0.1);
    const want = new THREE.Vector3(focus.x + Math.sin(ang) * zoom, focus.y + zoom * (home ? 0.19 : 0.2), focus.z - Math.cos(ang) * zoom);
    if (!this.camPos) this.camPos = want.clone();
    this.camPos.lerp(want, Math.min(1, dt * 4));
    this.camFov = (this.camFov ?? fov) + (fov - (this.camFov ?? fov)) * Math.min(1, dt * 4);
    cam.position.copy(this.camPos);
    cam.lookAt(focus.x, focus.y, focus.z);
    cam.fov = this.camFov;
    cam.updateProjectionMatrix();
  }

  // The part of the screen (left and right x in px) not covered by the hub's
  // left column, an open panel or the friends drawer. Measured a few times a
  // second, not every frame.
  freeArea() {
    const now = performance.now();
    if (this.area && now - this.areaAt < 250) return this.area;
    this.areaAt = now;
    const W = window.innerWidth;
    let l = 0, r = W;
    const vis = (el) => el && !el.classList.contains('hidden') && el.offsetParent !== null;
    const hub = document.getElementById('hub');
    if (hub && !hub.classList.contains('hidden')) {
      const left = hub.querySelector('.hub-left'), panel = hub.querySelector('.hub-panel'), drawer = hub.querySelector('.friends-drawer');
      if (vis(left)) l = Math.max(l, left.getBoundingClientRect().right);
      if (vis(panel)) l = Math.max(l, panel.getBoundingClientRect().right);
      if (vis(drawer) && !drawer.classList.contains('closing')) r = Math.min(r, drawer.getBoundingClientRect().left);
    }
    if (r - l < 160) { l = 0; r = W; }
    this.area = [l, r];
    return this.area;
  }

  // Drag on empty space to spin your avatar.
  bindDrag(el) {
    let lastX = 0;
    el.addEventListener('pointerdown', (e) => { if (e.target !== el) return; this.dragging = true; lastX = e.clientX; this.spinVel = 0; });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      this.yaw += dx * 0.01;
      this.spinVel = dx * 0.6;
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
  }
}

export { makeLabel };
