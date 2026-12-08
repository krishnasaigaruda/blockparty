// Poster art for every game mode: a full-bleed illustrated scene per mode
// (painted sky, a block environment, two or three of our characters and
// creatures posed big and close to the camera, rim-lit), rendered once to an
// image for the Play cards, the mode window and the in-game pause menu.
//
//   modeArt(id, w, h)          -> data URL now (renders synchronously if needed)
//   artImg(id, shape, cls)     -> <img> html that fills in from a background queue
//   setArtReady() / refreshArt -> start the queue / re-render after models load
//
// Shapes: 'wide' (16:9: banners, featured cards, pause menu) and 'tall' (4:5 cards).
import * as THREE from 'three';
import { createAvatar } from '../cosmetics/avatar.js';
import { createPetModel } from '../cosmetics/pets.js';
import { CAPES } from '../cosmetics/catalog.js';
import { createMobModel } from '../game/mobs.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { blockGeometry } from '../engine/world/mesher.js';
import { getAtlas, mulberry32 } from '../engine/world/textures.js';
import { blockMaterial, createBedModel, glowTexture, heldItemObject } from '../engine/render/models.js';
import { blockIcon } from '../engine/render/sprites.js';

const SHAPES = { wide: [384, 216], tall: [240, 300] };
const SCALE = 2;          // pixels per css pixel
const PI = Math.PI;
const face = (a) => PI + a;          // 0 = facing the camera, + turns toward screen-right
const cape = (id) => CAPES.find((c) => c.id === id) ?? null;

// ------------------------------------------------------------ building kit

const geoCache = new Map();
const plantTex = new Map();

function makeKit(scene, rand) {
  const inst = new Map();
  const models = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const ok = (id) => BLOCKS[id] && BLOCKS[id].tiles && BLOCKS[id].render !== 'none';
  const k = {
    rand,
    scene,
    models,
    add(...objs) { for (const o of objs) scene.add(o); return objs[0]; },
    // A block whose lower corner is at x,y,z (size s, optional rotation).
    put(id, x, y, z, s = 1, rot = null) {
      if (!ok(id)) return;
      if (BLOCKS[id].render === 'cross') { k.plant(id, x + 0.5 * s, y, z + 0.5 * s, s); return; }
      if (!inst.has(id)) inst.set(id, []);
      eu.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0);
      q.setFromEuler(eu);
      inst.get(id).push(m4.compose(v.set(x + s / 2, y + s / 2, z + s / 2), q, sc.setScalar(s)).clone());
    },
    fill(id, x0, y0, z0, x1, y1, z1) {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) k.put(typeof id === 'function' ? id(x, y, z) : id, x, y, z);
    },
    // Floating island: grass-topped disc at height y with a tapering underside.
    island(cx, y, cz, r, top = B.TURF, side = B.LOAM, under = B.STONE, depth = 3) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
        if (d > r) continue;
        const dd = Math.max(1, Math.round((1 - d / r) * depth * 1.6 + rand() * 1.2));
        k.put(top, x, y - 1, z);
        for (let i = 1; i <= dd; i++) k.put(i < 2 ? side : under, x, y - 1 - i, z);
      }
    },
    // Flat ground: top layer from fn(x, z) (or an id) plus one layer below.
    ground(x0, z0, x1, z1, top, below = B.LOAM) {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        k.put(typeof top === 'function' ? top(x, z) : top, x, -1, z);
        if (z > z1 - 8) k.put(below, x, -2, z);
      }
    },
    tree(x, y, z, h = 4, log = B.OAK_LOG, leaf = B.OAK_LEAF, rad = 2) {
      for (let i = 0; i < h; i++) k.put(log, x, y + i, z);
      for (let dy = -2; dy <= 1; dy++) {
        const r = dy >= 0 ? rad - 1 : rad;
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
          if ((Math.abs(dx) === r && Math.abs(dz) === r && rand() < 0.7) || (dx === 0 && dz === 0 && dy < 0)) continue;
          k.put(leaf, x + dx, y + h + dy, z + dz);
        }
      }
    },
    plant(id, x, y, z, s = 1) {
      const tile = BLOCKS[id].tiles.side ?? BLOCKS[id].tiles.top;
      if (!plantTex.has(tile)) {
        const t = new THREE.CanvasTexture(getAtlas().tile(tile));
        t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
        plantTex.set(tile, new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide }));
      }
      const mat = plantTex.get(tile);
      const g = new THREE.Group();
      for (const a of [PI / 4, -PI / 4]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mat);
        p.rotation.y = a; p.position.y = s / 2;
        g.add(p);
      }
      g.position.set(x, y, z);
      scene.add(g);
    },
    // One of our players. spec: createAvatar options + held/armor;
    // at: { x, y, z, face, pose, scale, fly }.
    char(spec, at = {}) {
      let m;
      try {
        m = createAvatar({ name: spec.name ?? 'poster', look: spec.look ?? {}, hat: spec.hat, back: spec.back, face: spec.face, cape: spec.cape, color: spec.color, showName: false });
      } catch (e) { console.warn('[modeart] avatar', e); return null; }
      if (spec.held) { try { m.setHeld(spec.held); } catch { /* unknown item */ } }
      // Poster weapons are drawn a bit larger than life.
      m.hand.scale.setScalar(spec.heldScale ?? 1.45);
      if (spec.armor) m.setArmor(spec.armor);
      m.shadow.visible = !at.fly && (at.y ?? 0) < 0.2;
      m.animate(0.05, { speed: 0, flying: !!at.fly });
      if (m.backObj?.userData.update) for (let i = 0; i < 6; i++) m.backObj.userData.update(0.05, at.fly ? 4 : 0, !!at.fly);
      if (m.lids) m.lids.visible = false;
      pose(m, at.pose ?? {});
      if (m.capeObj) m.capeObj.rotation.x = -(at.capeLift ?? (at.fly ? 0.9 : 0.25));   // negative = away from the back
      m.root.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
      m.root.rotation.y = face(at.face ?? 0);
      if (at.tilt) m.root.rotation.z = at.tilt;
      if (at.lean) m.root.rotation.x = at.lean;
      if (at.scale) m.root.scale.setScalar(at.scale);
      scene.add(m.root);
      models.push(m);
      return m;
    },
    mob(kind, at = {}) {
      let c;
      try { c = createMobModel(kind); } catch (e) { console.warn('[modeart] mob', kind, e); return null; }
      try { c.animate(0.05, { speed: at.speed ?? 0, attack: at.attack }); } catch { /* fine */ }
      if (c.model?.shadow) c.model.shadow.visible = false;
      if (at.pose && c.model?.armR) pose(c.model, at.pose);
      c.root.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
      c.root.rotation.y = face(at.face ?? 0);
      if (at.scale) c.root.scale.multiplyScalar(at.scale);
      scene.add(c.root);
      if (c.model?.atlas) models.push(c.model);
      return c;
    },
    pet(kind, at = {}) {
      let p;
      try { p = createPetModel(kind, { golden: !!at.golden }); p.update(0.05, 0); } catch (e) { console.warn('[modeart] pet', kind, e); return null; }
      p.root.traverse((o) => { if (o.geometry?.type === 'CircleGeometry') o.visible = false; });
      p.root.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
      p.root.rotation.y = face(at.face ?? 0);
      if (at.scale) p.root.scale.multiplyScalar(at.scale);
      scene.add(p.root);
      return p;
    },
    item(id, x, y, z, s = 0.5, rot = [0, 0.5, 0]) {
      const it = heldItemObject(id);
      if (!it) return null;
      it.scale.multiplyScalar(s);
      it.position.set(x, y, z);
      it.rotation.set(...rot);
      scene.add(it);
      return it;
    },
    glow(x, y, z, color, size = 1, opacity = 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      s.scale.set(size, size, 1);
      s.position.set(x, y, z);
      scene.add(s);
      return s;
    },
    // Flat glowing disc on the ground (goo, magic circles).
    puddle(x, z, r, color, y = 0.01) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
      m.rotation.x = -PI / 2;
      m.position.set(x, y, z);
      scene.add(m);
      k.glow(x, y + 0.1, z, color, r * 3, 0.5);
      return m;
    },
    box(w, h, d, color, x, y, z, { glow = 0, opacity = 1, basic = false } = {}) {
      const mat = basic || glow
        ? new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: opacity >= 1, fog: !glow })
        : new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      scene.add(m);
      return m;
    },
    bed(team, x, y, z, rot = 0) {
      try { const b = createBedModel(team); b.position.set(x, y, z); b.rotation.y = rot; scene.add(b); return b; } catch { return null; }
    },
    flush() {
      for (const [id, list] of inst) {
        if (!geoCache.has(id)) {
          // Blocks still being painted by another package may not build yet.
          try { geoCache.set(id, blockGeometry(id)); } catch (e) { console.warn('[modeart] block', id, e.message); geoCache.set(id, null); }
        }
        if (!geoCache.get(id)) continue;
        const im = new THREE.InstancedMesh(geoCache.get(id), blockMaterial(), list.length);
        list.forEach((mm, i) => im.setMatrixAt(i, mm));
        im.instanceMatrix.needsUpdate = true;
        scene.add(im);
      }
    },
  };
  return k;
}

// Pose in radians. Arms/legs: +x swings forward. torso: -x leans forward.
// body: tilts the whole figure. head: [pitch (+ looks up), yaw].
function pose(m, p) {
  const set = (o, v) => { if (o && v) o.rotation.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0); };
  set(m.armR, p.armR); set(m.armL, p.armL); set(m.legR, p.legR); set(m.legL, p.legL);
  set(m.torso, p.torso); set(m.head, p.head); set(m.body, p.body);
}

// ------------------------------------------------------------ painted sky

function paintSky(ctx, W, H, s, rand, horizon) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, s.top);
  g.addColorStop(Math.max(0.05, horizon - 0.32), s.mid);
  g.addColorStop(Math.min(0.98, horizon), s.hor);
  g.addColorStop(1, s.low ?? s.hor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Stars.
  for (let i = 0; i < (s.stars ?? 0); i++) {
    const x = rand() * W, y = rand() * H * horizon * 0.9, r = (rand() * 1.6 + 0.6) * (W / 400);
    ctx.fillStyle = `rgba(255,255,255,${0.35 + rand() * 0.6})`;
    ctx.fillRect(x, y, r, r);
  }
  const R = Math.max(W, H);
  if (s.sun) {
    const [fx, fy] = s.sun;
    const sx = fx * W, sy = fy * H;
    // Sunburst rays.
    if (s.rays) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.globalCompositeOperation = 'screen';
      const n = 18;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * PI * 2, a1 = a0 + PI / n * 0.9;
        const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.2);
        rg.addColorStop(0, `rgba(255,255,255,${s.rays})`);
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R * 1.2, a0, a1); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 0.55);
    glow.addColorStop(0, s.sunColor ?? '#fff6d0');
    glow.addColorStop(0.08, s.sunColor ?? '#fff6d0');
    glow.addColorStop(0.1, hexA(s.sunColor ?? '#fff6d0', 0.55));
    glow.addColorStop(1, hexA(s.sunColor ?? '#fff6d0', 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }
  if (s.moon) {
    const [fx, fy] = s.moon;
    const mx = fx * W, my = fy * H, mr = W * 0.07;
    const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr * 5);
    mg.addColorStop(0, 'rgba(220,230,255,0.45)');
    mg.addColorStop(1, 'rgba(220,230,255,0)');
    ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = s.moonColor ?? '#f4f0ff';
    ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    ctx.fillStyle = 'rgba(160,160,200,0.35)';
    for (const [a, b, c] of [[-0.5, -0.3, 0.35], [0.3, 0.2, 0.28], [-0.1, 0.5, 0.2]]) ctx.fillRect(mx + a * mr, my + b * mr, c * mr, c * mr);
  }
  // Chunky pixel clouds.
  const px = Math.max(4, Math.round(W / 70));
  for (let i = 0; i < (s.clouds ?? 0); i++) {
    const cy = (s.cloudLow ? horizon + 0.02 + rand() * (0.98 - horizon) : rand() * horizon * 0.8) * H;
    const cx = rand() * W * 1.2 - W * 0.1;
    const cw = (6 + Math.floor(rand() * 10)) * px, ch = (2 + Math.floor(rand() * 2)) * px;
    ctx.fillStyle = s.cloudShade ?? 'rgba(0,0,0,0.12)';
    ctx.fillRect(Math.round(cx / px) * px, Math.round((cy + ch * 0.6) / px) * px, cw, Math.ceil(ch / 2 / px) * px);
    ctx.fillStyle = s.cloudColor ?? '#ffffff';
    const bumps = 2 + Math.floor(rand() * 3);
    ctx.fillRect(Math.round(cx / px) * px, Math.round(cy / px) * px, cw, ch);
    for (let b = 0; b < bumps; b++) {
      const bw = (2 + Math.floor(rand() * 4)) * px, bx = cx + rand() * (cw - bw);
      ctx.fillRect(Math.round(bx / px) * px, Math.round((cy - px * (1 + Math.floor(rand() * 2))) / px) * px, bw, ch);
    }
  }
  // Far-off silhouettes along the horizon (blocky hills or towers).
  if (s.far) {
    const hy = horizon * H;
    ctx.fillStyle = s.far;
    let x = 0;
    while (x < W) {
      const w = (2 + Math.floor(rand() * 5)) * px * 1.5;
      const h = (s.farTall ? 3 + rand() * 9 : 1 + rand() * 4) * px;
      ctx.fillRect(x, hy - h, w + 1, h + H);
      x += w;
    }
  }
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ------------------------------------------------------------ scenes
// Coordinates: x right, y up, the camera looks down -z from +z. Ground top is y = 0.

const T = (i) => B.FLUFF + i;       // team wool: 0 red, 1 blue, 2 green, 3 yellow
const C = (i) => B.CLAY + i;

const SCENES = {
  infection: {
    sky: { top: '#071422', mid: '#173b35', hor: '#86e05a', low: '#20381f', moon: [0.8, 0.17], stars: 50, clouds: 4, cloudColor: '#1f4a3c', cloudShade: 'rgba(0,0,0,0.25)', far: '#1d3a2a', farTall: true },
    fog: ['#4a8a4a', 6, 30], rim: [0x8aff3a, 5], key: [0xbfd6ff, 1.6], hemi: [0x6a9aff, 0x1a3a1a, 1.2],
    build(k) {
      const r = k.rand;
      k.ground(-14, -18, 14, 4, (x, z) => (r() < 0.25 ? B.MOSS : r() < 0.4 ? B.COBBLE : B.SLATE), B.STONE);
      // Ruined brick wall, left.
      for (let x = -6; x <= -2; x++) for (let y = 0; y < 4; y++) if (y < 2 || r() < 0.55 - (x + 6) * 0.08) k.put(r() < 0.3 ? B.BRICKS_MOSSY : B.RED_BRICK, x, y, -4);
      // Building corner, right, with a dark window.
      for (let x = 2; x <= 7; x++) for (let y = 0; y < 6; y++) { if (x > 3 && x < 6 && (y === 2 || y === 3)) continue; k.put(r() < 0.25 ? B.BRICKS_MOSSY : B.BRICKS, x, y, -7); }
      k.fill(B.PLANKS_DARK, 4, 2, -7.6, 5, 3, -7.6);
      // Street lamp and crates.
      for (let y = 0; y < 4; y++) k.put(B.LOG_DARK, -3, y, -1.5, 0.35);
      k.put(B.LAMP, -3.08, 3.4, -1.58, 0.5); k.glow(-2.83, 3.65, -1.3, 0xffe9a0, 2.4, 0.8);
      k.put(B.CRATE, 2.1, 0, 0.6, 0.8); k.put(B.CRATE, 2.25, 0.8, 0.7, 0.6, [0, 0.4, 0]); k.put(B.CRATE, -3.6, 0, 0.2, 0.9, [0, 0.3, 0]);
      for (const [x, z, s] of [[-0.4, 2.2, 0.55], [1.4, -0.6, 0.4], [-2.2, -2.5, 0.7], [3.4, -2.4, 0.5]]) k.puddle(x, z, s, 0x7dff3a);
      // Zombies: one lunging at the camera, more behind.
      k.char({ look: { outfit: 'zombie' } }, { x: -0.95, z: 1.5, face: 0.45, pose: { armR: [1.5, 0, 0.1], armL: [1.35, 0, -0.15], legR: [0.55], legL: [-0.45], torso: [-0.18, 0.15], head: [0.1, 0.25] } });
      k.char({ look: { outfit: 'zombie' } }, { x: 0.15, z: -2.6, face: 0.15, pose: { armR: [1.45], armL: [1.55], legR: [-0.4], legL: [0.4], torso: [-0.1] } });
      k.char({ look: { outfit: 'zombie' } }, { x: 2.6, z: -4.2, face: -0.4, pose: { armR: [1.4], armL: [1.2], legR: [0.3], legL: [-0.3] } });
      // Survivor blasting goo.
      k.char({ look: { hairStyle: 'spiky', hair: '#ffd23f' }, color: '#3f9bff', face: 'shades', held: 'blaster' },
        { x: 0.95, z: 0.7, face: -0.85, pose: { armR: [1.55, 0.05, 0], armL: [1.35, -0.55, 0], legR: [0.35], legL: [-0.35], torso: [0, -0.1], head: [0, -0.15] } });
      // Goo shots in flight.
      for (const [x, y, z, s] of [[0.15, 1.45, 1.1, 0.16], [-0.25, 1.42, 1.3, 0.12]]) { k.box(s, s, s, 0x9aff4a, x, y, z, { basic: true }); k.glow(x, y, z, 0x7dff3a, 0.9, 0.9); }
      k.glow(0.55, 1.42, 1.0, 0xc8ff7a, 0.8, 1);
    },
  },

  bedwars: {
    sky: { top: '#24174f', mid: '#c4568a', hor: '#ffc27a', low: '#6a2f63', sun: [0.18, 0.6], sunColor: '#ffe2a8', rays: 0.1, clouds: 6, cloudColor: '#ffb6c8', cloudShade: 'rgba(120,40,90,0.25)' },
    fog: ['#e88a8a', 10, 42], rim: [0xffb03f, 5.5], key: [0xffe6d0, 1.9], hemi: [0xffd0e0, 0x5a2a5a, 1.3],
    cam: { y: 1.2, ty: 1.15 },
    build(k) {
      k.island(0.2, 0, -0.3, 3.4, T(0), B.TIMBER, B.STONE, 3);
      k.bed(0, -1.7, 0, -0.9, 0.5);
      k.put(B.OBSIDIAN, -2.5, 0, -1.9, 0.9); k.put(T(0), -2.6, 0.9, -1.8, 0.7, [0, 0.4, 0]);
      // A wool bridge to the next island and the other teams far away.
      for (let i = 0; i < 9; i++) k.put(T(1), -1 - i * 0.55, -1, -3 - i * 0.95);
      k.island(-7.5, -1.2, -13, 2.6, T(1), B.TIMBER, B.STONE, 3); k.bed(1, -7.6, -1.2, -13.2, 0.3);
      k.island(7, 0.5, -17, 2.4, T(2), B.TIMBER, B.STONE, 3);
      k.island(1, 3.2, -26, 3, B.DIAMOND_BLOCK, B.STONE, B.STONE, 2); k.glow(1, 4, -26, 0x7af0ff, 4, 0.6);
      k.island(-14, 1.5, -24, 2.4, T(3), B.TIMBER, B.STONE, 2);
      // Blue raider charging across the bridge.
      k.char({ look: { hairStyle: 'cap', cap: '#3f7bff' }, color: '#3f7bff', held: 'iron_sword', hat: 'viking' },
        { x: -1.25, y: 0, z: -1.6, face: 0.55, pose: { armR: [-0.9, 0, 0.1], armL: [0.8], legR: [0.75], legL: [-0.75], torso: [-0.2] } });
      // Red knight defending the bed, sword up.
      k.char({ look: { outfit: 'knight' }, color: '#ff4b4b', held: 'diamond_sword', cape: cape('red') },
        { x: 0.75, z: 1.25, face: -0.4, pose: { armR: [2.7, 0, 0.25], armL: [0.7, 0, -0.3], legR: [0.55], legL: [-0.45], torso: [0.08, -0.15], head: [0.05, -0.2] } });
      // TNT on the way.
      k.put(B.TNT, -0.3, 2.3, -0.4, 0.55, [0.5, 0.6, 0.2]); k.glow(-0.05, 2.9, -0.15, 0xffd27a, 0.7, 1);
    },
  },

  skywars: {
    sky: { top: '#1f6fff', mid: '#6cc0ff', hor: '#e8f9ff', low: '#a8d8ff', sun: [0.84, 0.13], rays: 0.09, clouds: 9, cloudLow: false },
    fog: ['#cfeeff', 12, 46], rim: [0xbff4ff, 4.5], key: [0xfff4e0, 2.2], hemi: [0xdff0ff, 0x4a6a8a, 1.5],
    cam: { y: 1.3, ty: 1.3 },
    build(k) {
      k.island(1.4, 0, -0.4, 2.6, B.TURF, B.LOAM, B.STONE, 4);
      k.tree(3, 0, -1.6, 4);
      k.put(B.CHEST, 0.4, 0, -1.4); k.glow(0.9, 1.1, -0.9, 0xffe07a, 1.6, 0.6);
      for (let i = 0; i < 5; i++) k.put(B.GLASS, -1.3 - i, -1, -1.2 - i * 0.6);
      k.island(-6.5, -1.6, -12, 2.8, B.TURF, B.LOAM, B.STONE, 4); k.tree(-7, -1.6, -12.5, 4);
      k.island(6, 1, -18, 2.4, B.TURF, B.LOAM, B.STONE, 3); k.put(B.CHEST, 6, 1, -18);
      k.island(-2, 4, -26, 3.2, B.TURF, B.LOAM, B.STONE, 4); k.tree(-2, 4, -26, 5, B.LOG, B.LEAF_AUTUMN);
      k.island(14, -3, -24, 2.2);
      // Winged archer swooping in.
      k.char({ look: { hairStyle: 'long', hair: '#ffd23f' }, color: '#3fe0e0', back: 'angel', held: 'bow' },
        { x: -0.95, y: 1.1, z: 1.0, face: 0.4, fly: true, tilt: 0.12, pose: { armR: [1.5, 0.1, 0], armL: [1.55, -0.5, 0], legR: [0.35], legL: [-0.15], torso: [0.05] } });
      // Ninja on the island, blade ready.
      k.char({ look: { outfit: 'ninja' }, held: 'iron_sword', cape: cape('split') },
        { x: 1.2, y: 0, z: -0.1, face: -0.55, pose: { armR: [1.2, 0, 0.3], armL: [0.6, 0, -0.4], legR: [0.4], legL: [-0.4], head: [0.25, 0] } });
      k.pet('owl', { x: 2.5, y: 2.3, z: 0.2, face: -0.6 });
    },
  },

  war: {
    sky: { top: '#2e1238', mid: '#c8462a', hor: '#ffb36a', low: '#4a2016', sun: [0.5, 0.56], sunColor: '#fff0c0', rays: 0.16, clouds: 5, cloudColor: '#7a3a3a', cloudShade: 'rgba(0,0,0,0.25)', far: '#5a2a2a' },
    fog: ['#d87a4a', 8, 34], rim: [0xff3a2a, 6], rim2: [0x3a7bff, 6], key: [0xffe0c0, 1.7], hemi: [0xffc0a0, 0x3a2a2a, 1.1],
    build(k) {
      const r = k.rand;
      k.ground(-14, -20, 14, 4, (x, z) => (Math.abs(x) < 1.5 && z > -10 ? B.PATH : r() < 0.15 ? B.COBBLE : B.TURF));
      // Red keep on the left, blue on the right.
      for (const [side, c] of [[-1, 0], [1, 1]]) {
        const x0 = side < 0 ? -11 : 6;
        for (let x = x0; x < x0 + 5; x++) for (let y = 0; y < 5; y++) k.put(y === 4 && x % 2 ? B.AIR : C(c), x, y, -10);
        for (let y = 5; y < 8; y++) k.put(B.LOG_DARK, x0 + 2, y, -10);
        k.box(1.2, 0.8, 0.05, c ? 0x3a7bff : 0xff3a2a, x0 + 2.5 + 0.6 * side * -1, 7.2, -9.9, { basic: true });
      }
      // The clash in the middle.
      k.char({ look: { hairStyle: 'spiky', hair: '#1f1b1b', pants: '#5a1a1a' }, color: '#ff3a3a', held: 'iron_sword', cape: cape('red'), hat: 'band' },
        { x: -0.85, z: 1.0, face: 0.5, pose: { armR: [2.3, 0, -0.35], armL: [0.6, 0, -0.5], legR: [0.7], legL: [-0.55], torso: [-0.1, 0.25], head: [0.05, 0.2] } });
      k.char({ look: { hairStyle: 'cap', cap: '#3f7bff', pants: '#1a2a5a' }, color: '#3f7bff', held: 'diamond_sword', hat: 'viking' },
        { x: 0.85, z: 0.8, face: -0.5, pose: { armR: [2.5, 0, 0.45], armL: [0.9, 0, 0.3], legR: [-0.5], legL: [0.6], torso: [0.05, -0.25], head: [0.05, -0.2] } });
      k.glow(0, 2.35, 0.9, 0xfff0a0, 1.4, 1); k.glow(0, 2.35, 0.9, 0xff9a3a, 2.6, 0.6);
      // The armies behind.
      for (const [x, z, c, f] of [[-3.2, -3.5, '#ff4b4b', 0.9], [-4.6, -5.5, '#ff4b4b', 0.8], [3.3, -3.8, '#3f7bff', -0.9], [4.8, -6, '#3f7bff', -0.8]]) {
        k.char({ look: { hairStyle: 'short' }, color: c, held: 'stone_sword' }, { x, z, face: f, pose: { armR: [-0.8], armL: [0.8], legR: [0.8], legL: [-0.8], torso: [-0.2] } });
      }
    },
  },

  ctf: {
    sky: { top: '#15306e', mid: '#3f7bff', hor: '#ffd9a8', low: '#26344f', sun: [0.8, 0.26], sunColor: '#fff4d0', rays: 0.12, clouds: 6, cloudColor: '#d8e6ff', cloudShade: 'rgba(30,40,90,0.2)', far: '#2a4a7a' },
    fog: ['#9ab8e8', 9, 36], rim: [0xff4b4b, 6], rim2: [0x3f7bff, 6], key: [0xfff0d8, 1.8], hemi: [0xd0e0ff, 0x2a3040, 1.2],
    build(k) {
      const r = k.rand;
      k.ground(-14, -20, 14, 4, (x, z) => (Math.abs(x - z * 0.25) < 1.3 ? B.PATH : r() < 0.12 ? B.MOSS : B.TURF));
      // The blue fort behind: wall with team crenels, a gate and an empty flag stand.
      for (let x = -10; x <= 10; x++) for (let y = 0; y < 4; y++) {
        if (y < 3 && x >= -1 && x <= 1) continue;
        k.put(y === 3 ? (x % 2 ? C(1) : B.AIR) : B.BRICKS, x, y, -10);
      }
      for (const x of [-2, 2]) { for (let y = 0; y < 4; y++) k.put(B.PILLAR, x, y, -9.6); k.put(B.LANTERN, x, 4, -9.6); k.glow(x + 0.5, 4.5, -9.1, 0xffd27a, 1.6, 0.8); }
      k.put(B.SLAB_STONE, 4, 0, -5); k.put(B.SLAB_STONE, 5, 0, -5);
      k.box(0.09, 2.6, 0.09, 0x4a2e1a, 5, 1.35, -4.5);
      k.puddle(5, -4.5, 1.1, 0x3f7bff, 0.06);
      // A red runner sprinting off with the blue flag over their shoulder.
      k.char({ look: { hairStyle: 'spiky', hair: '#2a1b1b', pants: '#5a1a1a' }, color: '#ff4b4b', held: 'smg_buzz', cape: cape('red') },
        { x: -0.9, z: 1.0, face: 0.75, pose: { armR: [0.9, 0, -0.1], armL: [2.2, 0, 0.5], legR: [0.9], legL: [-0.8], torso: [-0.25, 0.15], head: [0.1, -0.35] } });
      const pole = k.box(0.08, 2.5, 0.08, 0x4a2e1a, -1.2, 1.7, 0.75);
      pole.rotation.z = 0.5;
      const cloth = k.box(1.05, 0.68, 0.04, 0x3f7bff, -2.05, 2.55, 0.7);
      cloth.rotation.z = 0.12; cloth.rotation.y = 0.25;
      k.box(0.32, 0.34, 0.05, 0xfff6e0, -2.05, 2.55, 0.73, { basic: true }).rotation.z = 0.12;
      k.glow(-1.2, 1.4, 0.8, 0x6aa0ff, 3.2, 0.5);
      // A blue defender giving chase.
      k.char({ look: { hairStyle: 'cap', cap: '#3f7bff', pants: '#1a2a5a' }, color: '#3f7bff', held: 'ar_trailblazer' },
        { x: 1.35, z: 0.2, face: -0.75, pose: { armR: [1.5, 0, 0.1], armL: [1.4, -0.4, 0], legR: [-0.6], legL: [0.7], torso: [-0.15, -0.2], head: [0.05, 0.25] } });
      k.tree(-7, 0, -6, 5); k.tree(8, 0, -7, 4, B.LOG, B.LEAF_AUTUMN);
      k.put(B.CRATE, 3.2, 0, -1.6); k.put(B.CRATE_SMALL, 3.25, 1, -1.55, 0.6);
    },
  },

  hideseek: {
    sky: { top: '#070618', mid: '#251658', hor: '#6a48b0', low: '#140c2a', moon: [0.2, 0.2], stars: 90, clouds: 3, cloudColor: '#2e2468', far: '#1a1238', farTall: true },
    fog: ['#3a2a6a', 6, 26], rim: [0xb06bff, 5], key: [0xa8b8ff, 1.2], hemi: [0x8a7aff, 0x1a1030, 1.0],
    build(k) {
      const r = k.rand;
      k.ground(-12, -14, 12, 4, (x, z) => (r() < 0.2 ? B.MOSS : B.TURF));
      // A farmhouse with a lit window.
      for (let x = -6; x <= 0; x++) for (let y = 0; y < 4; y++) k.put(x === -3 && y === 1 ? B.LAMP : x === -6 || x === 0 ? B.LOG_DARK : B.PLANKS_DARK, x, y, -6);
      for (let x = -7; x <= 1; x++) k.put(B.ROOF, x, 4, -6.4);
      k.glow(-2.5, 1.5, -5.4, 0xffd27a, 2.6, 0.8);
      for (let x = 1; x <= 6; x++) k.put(B.FENCE, x, 0, -3.2, 1);
      // Hiding spots: crates, barrels and a suspicious pumpkin.
      k.put(B.CRATE, -2.6, 0, 0.4); k.put(B.CRATE, -2.5, 1, 0.5, 1, [0, 0.2, 0]); k.put(B.HAY, 2.4, 0, -1.6); k.put(B.BOOKSHELF, 3.4, 0, -2.2);
      k.put(B.PUMPKIN, -1.6, 0, -0.35, 0.9);
      const eyes = (x, y, z) => { for (const dx of [-0.17, 0.17]) { k.box(0.16, 0.16, 0.03, 0xffffff, x + dx, y, z, { basic: true }); k.box(0.07, 0.08, 0.03, 0x111122, x + dx + 0.03, y - 0.02, z + 0.01, { basic: true }); } };
      eyes(-1.15, 0.56, 0.57);
      eyes(-2.1, 1.55, 1.52);
      // Seeker creeping with a torch beam.
      const s = k.char({ look: { outfit: 'suit' }, face: 'nerd', held: 'seeker_sword' },
        { x: 0.95, z: 0.9, face: -0.55, pose: { armR: [1.0, 0, 0.2], armL: [1.3, -0.3, 0], legR: [0.5], legL: [-0.6], torso: [-0.3, -0.15], head: [-0.1, 0.15] } });
      if (s) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        cone.position.set(-0.4, 1.0, 1.15); cone.rotation.set(0.05, 0, -1.25);
        k.add(cone);
        k.glow(-1.0, 0.55, 1.6, 0xfff0a0, 1.6, 0.35);
      }
      // A hider who hasn't picked a block yet.
      k.char({ look: { hairStyle: 'bun', hair: '#ff7ad9' }, color: '#ffd23f', hat: 'catears' },
        { x: 2.4, z: -1.0, face: -0.3, pose: { armR: [0.4, 0, 0.6], armL: [0.4, 0, -0.6], legR: [0.2], legL: [-0.2], head: [-0.15, 0.3] } });
    },
  },

  parkour: {
    sky: { top: '#0f9cff', mid: '#6fe0ff', hor: '#f4ffff', low: '#bdf2ff', sun: [0.14, 0.18], rays: 0.1, clouds: 8 },
    fog: ['#d8faff', 10, 40], rim: [0xfff07a, 5], key: [0xffffff, 2.0], hemi: [0xe0f8ff, 0x4a7a9a, 1.3],
    cam: { y: 1.2, ty: 1.45 },
    build(k) {
      const steps = [[0.3, -0.6, -0.6, B.JUMP_PAD], [-2.4, 0.2, -3.5, T(5)], [-0.6, 1.2, -6.5, T(4)], [2.2, 2.0, -9, B.CHECKPOINT], [4.4, 3.2, -12.5, T(6)], [2, 4.2, -16, T(3)], [-1.5, 5.4, -19, B.FINISH],
        [-4.5, -1.4, 0.8, T(2)], [3.4, -1.0, 1.4, T(1)]];
      for (const [x, y, z, id] of steps) { k.put(id, x - 0.5, y - 1, z - 0.5); k.put(B.QUARTZ, x - 0.5, y - 2, z - 0.5); }
      k.glow(0.3, -0.5, -0.6, 0x7affb0, 2, 0.7);
      k.put(B.FINISH, -1.6, 5.4, -19.5); k.glow(-1, 6, -19, 0xffffff, 3, 0.6);
      // Mid-leap, coming right at you.
      k.char({ look: { hairStyle: 'spiky', hair: '#3fe0e0' }, color: '#ffd23f', back: 'jetpack' },
        { x: -0.4, y: 0.3, z: 1.2, face: 0.15, pose: { armR: [-1.1, 0, 0.3], armL: [1.4, 0, -0.3], legR: [1.15], legL: [-0.85], torso: [-0.25], head: [0.15, 0] } });
      // Rival landing on the next block.
      k.char({ look: { hairStyle: 'ponytail', hair: '#ff4b9a' }, color: '#7a5cff', hat: 'headphones' },
        { x: 1.6, y: 0.0, z: -1.6, face: -0.45, pose: { armR: [0.9, 0, 0.6], armL: [-0.7, 0, -0.6], legR: [0.6], legL: [-0.7], torso: [-0.2] } });
      for (let i = 0; i < 6; i++) k.box(0.06, 0.06, 0.5, 0xffffff, -0.9 + i * 0.22, 0.8 + (i % 3) * 0.3, 0.6, { glow: true, opacity: 0.6 });
    },
  },

  raid: {
    sky: { top: '#140c2e', mid: '#56348a', hor: '#e2a8ff', low: '#2e1a44', clouds: 7, cloudColor: '#3a2660', cloudShade: 'rgba(0,0,0,0.3)', far: '#3a2458' },
    fog: ['#8a5ab0', 7, 32], rim: [0xffcf4a, 5.5], key: [0xffe8d0, 1.8], hemi: [0xd0b0ff, 0x2a1a3a, 1.2],
    build(k) {
      const r = k.rand;
      k.ground(-14, -20, 14, 4, (x, z) => (r() < 0.2 ? B.MOSS : r() < 0.1 ? B.GRAVEL : B.TURF));
      // The storm wall closing in.
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 30, 48, 1, true, PI * 0.7, PI * 0.6), new THREE.MeshBasicMaterial({ color: 0xb04aff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      wall.position.set(0, 10, 4);
      k.add(wall);
      for (const [x, z] of [[-5, -5], [5.5, -7], [-8, -10]]) { for (let y = 0; y < 4; y++) k.put(B.LOG_DARK, x, y, z); k.put(B.LOG_DARK, x + 1, 3, z); k.put(B.LOG_DARK, x - 1, 2, z); }
      // Loot.
      k.put(B.CHEST, -0.5, 0, -0.9); k.glow(0, 1.1, -0.4, 0xffe07a, 2.4, 0.8);
      for (const [id, x, y, z] of [['gold', -0.6, 1.5, -0.2], ['diamond', 0.5, 1.8, -0.3], ['iron', 0.1, 2.1, -0.6]]) k.item(id, x, y, z, 0.45, [0.2, 0.6, 0.3]);
      // Champion, sword raised.
      k.char({ look: { outfit: 'hero' }, held: 'diamond_sword', cape: cape('star'), armor: { top: 'diamond', legs: 'diamond' } },
        { x: 0.1, z: 1.2, face: 0.1, pose: { armR: [2.95, 0, 0.15], armL: [0.2, 0, -0.55], legR: [0.15], legL: [-0.2], torso: [0.08], head: [0.2, 0] } });
      k.char({ look: { outfit: 'ninja' }, held: 'bow' },
        { x: -1.7, z: -1.3, face: 0.5, pose: { armR: [1.5, 0.1, 0], armL: [1.5, -0.5, 0], legR: [0.3], legL: [-0.3] } });
      k.char({ look: { hairStyle: 'mohawk', hair: '#ff4b4b' }, color: '#ff8a2a', held: 'iron_axe' },
        { x: 1.9, z: -1.6, face: -0.5, pose: { armR: [-1.0, 0, 0.2], armL: [0.9], legR: [0.8], legL: [-0.8], torso: [-0.2] } });
    },
  },

  openraid: {
    sky: { top: '#2f7fd8', mid: '#7ec0ff', hor: '#ffe6b8', low: '#4a7a5a', clouds: 6, cloudColor: '#ffffff', cloudShade: 'rgba(40,60,90,0.25)', sun: [0.78, 0.7], sunColor: '#fff2c0', far: '#6a8aa8' },
    fog: ['#a8c8e0', 9, 40], rim: [0xfff0c0, 4], key: [0xfff4e0, 1.9], hemi: [0xcfe6ff, 0x3a4a2a, 1.25],
    build(k) {
      const r = k.rand;
      k.ground(-16, -26, 16, 4, (x, z) => (r() < 0.12 ? B.GRAVEL : r() < 0.08 ? B.MOSS : B.TURF));
      // Mountains behind (stone and snow caps).
      for (const [cx, cz, h] of [[-10, -22, 9], [-3, -25, 12], [6, -23, 10], [13, -20, 7]]) {
        for (let y = 0; y < h; y++) {
          const w = Math.max(1, Math.round((h - y) * 0.7));
          for (let dx = -w; dx <= w; dx++) k.put(y > h - 3 ? B.SNOW : B.STONE, cx + dx, y, cz);
        }
      }
      // Pines.
      for (const [x, z] of [[-8, -9], [-11, -6], [9, -10], [12, -7]]) { for (let y = 0; y < 3; y++) k.put(B.LOG_DARK, x, y, z); for (let y = 2; y < 6; y++) { const w = y < 4 ? 1 : 0; for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) k.put(B.OAK_LEAF, x + dx, y, z + dz); } }
      // The supply crate coming down under its parachute, green beam to the sky.
      k.put(B.CRATE, 1.5, 1.8, -4.5, 1);
      const chute = new THREE.Mesh(new THREE.SphereGeometry(1.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xff7a2a, side: THREE.DoubleSide }));
      chute.position.set(2, 4.9, -4);
      chute.scale.set(1, 0.55, 1);
      k.add(chute);
      for (const [dx, dz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) k.box(0.04, 2.2, 0.04, 0xffffff, 2 + dx * 0.55, 3.75, -4 + dz * 0.55);
      k.box(0.5, 30, 0.5, 0x5affb0, 2, 14, -4, { glow: 1, opacity: 0.35, basic: true });
      k.glow(2, 2.2, -4, 0x7affc0, 3, 0.7);
      // Raiders racing for it.
      k.char({ look: { hairStyle: 'cap', cap: '#2fbf9f' }, color: '#3a4a5a', held: 'rifle', armor: { top: 'iron' } },
        { x: -0.6, z: 1.4, face: 0.25, pose: { armR: [1.45, 0.1, 0], armL: [1.35, -0.45, 0], legR: [0.9], legL: [-0.9], torso: [-0.15] } });
      k.char({ look: { hairStyle: 'spiky', hair: '#ffd23f' }, color: '#c04a3a', held: 'stone_sword' },
        { x: 2.6, z: -1.2, face: -0.6, pose: { armR: [-0.9, 0, 0.2], armL: [0.8], legR: [-0.8], legL: [0.8], torso: [-0.25] } });
    },
  },

  oneblock: {
    sky: { top: '#12073a', mid: '#6a2fb4', hor: '#ffb0e8', low: '#22093e', stars: 70, clouds: 4, cloudColor: '#c890f0', cloudShade: 'rgba(60,0,90,0.3)', cloudLow: true, sun: [0.5, 0.62], sunColor: '#ffd8f4' },
    fog: ['#b070d8', 9, 36], rim: [0xff6fd8, 5.5], key: [0xfff0ff, 2.0], hemi: [0xe0c0ff, 0x3a1a5a, 1.3],
    cam: { y: 1.3, ty: 1.2 },
    build(k) {
      k.put(B.ONE_BLOCK, -0.75, -1.5, -0.75, 1.5); k.glow(0, -0.75, 0, 0xfff07a, 3.4, 0.5);
      const ids = [B.OAK_LOG, B.IRON_ORE, B.DIAMOND_ORE, B.GOLD_ORE, B.TURF, B.STONE, B.CHEST, B.MELON, B.PUMPKIN, B.COAL_ORE, B.EMERALD_ORE, B.SAND];
      for (let i = 0; i < 16; i++) {
        const a = i * 0.9, rad = 1.3 + i * 0.16, y = -1.4 + i * 0.28;
        k.put(ids[i % ids.length], Math.cos(a) * rad - 0.25, y, Math.sin(a) * rad * 0.8 - 1.2, 0.35 + (i % 4) * 0.08, [i, i * 0.7, 0]);
      }
      for (let i = 0; i < 8; i++) k.glow(Math.cos(i * 1.7) * 1.6, 0.4 + i * 0.35, Math.sin(i * 1.7) - 0.6, 0xfff0a0, 0.35, 0.9);
      k.char({ look: { hairStyle: 'cap', cap: '#ffd23f' }, color: '#ff8a2a', held: 'diamond_pickaxe' },
        { x: 0, y: 0, z: 0, face: 0.35, pose: { armR: [2.4, 0, 0.2], armL: [0.6, 0, -0.3], legR: [0.25], legL: [-0.3], torso: [0.12], head: [0.15, 0.1] } });
      k.pet('bee', { x: 0.95, y: 1.6, z: 0.6, face: -0.4, scale: 1.2 });
      k.island(2.6, 0.6, -3.5, 1.2, B.TURF, B.LOAM, B.STONE, 2);
      k.char({ look: { hairStyle: 'curly', hair: '#3b2418' }, color: '#3fe0e0' }, { x: 2.6, y: 0.6, z: -3.5, face: -0.3, pose: { armR: [2.8, 0, 0.4], armL: [0.2, 0, -0.3] } });
    },
  },

  skyblock: {
    sky: { top: '#2a88e0', mid: '#8ee0ea', hor: '#fff3d4', low: '#ffffff', sun: [0.72, 0.5], sunColor: '#fff0c8', rays: 0.08, clouds: 14, cloudLow: true, cloudShade: 'rgba(120,150,200,0.25)' },
    fog: ['#f0f8ff', 10, 40], rim: [0xfff07a, 4.5], key: [0xfff4e0, 2.2], hemi: [0xe0f6ff, 0x5a7a5a, 1.5],
    build(k) {
      k.island(0, 0, -0.5, 3, B.TURF, B.LOAM, B.STONE, 4);
      k.tree(-1.9, 0, -1.6, 4);
      k.put(B.COBBLE_GEN, 1.4, 0, -1.6); k.put(B.LAVA, 2.4, 0, -1.6); k.put(B.WATER, 0.4, 0, -1.6, 1);
      k.put(B.CHEST, 2.1, 0, 0.1); k.put(B.HAY, -2.6, 0, 0.6);
      k.island(-7, 2, -14, 2); k.island(8, -1, -18, 2.4); k.tree(8, -1, -18, 4, B.LOG, B.LEAF_AUTUMN);
      k.char({ look: { outfit: 'farmer', hairStyle: 'cap', cap: '#3fbf6a' }, held: 'stone_pickaxe' },
        { x: 0.45, z: 1.0, face: 0.05, pose: { armR: [2.7, 0, 0.35], armL: [0.1, 0, -0.9], legR: [0.1], legL: [-0.1], head: [0.1, 0.1] } });
      k.char({ look: { hairStyle: 'side', hair: '#6b3f22' }, color: '#ff7ad9', held: 'iron_axe' },
        { x: -0.9, z: -1.5, face: -1.2, pose: { armR: [1.9, 0, 0.2], armL: [0.3], legR: [0.2], legL: [-0.2], torso: [-0.1] } });
      k.mob('cow', { x: -1.5, y: 0, z: 0.5, face: 0.6, scale: 0.9 });
      k.mob('chicken', { x: 1.6, y: 0, z: 1.4, face: -0.5 });
    },
  },

  survival: {
    sky: { top: '#0f1634', mid: '#36357a', hor: '#ff9a5a', low: '#2a1e32', moon: [0.82, 0.22], stars: 35, sun: [0.1, 0.74], sunColor: '#ffb070', clouds: 4, cloudColor: '#5a4a7a', far: '#2a2848', farTall: false },
    fog: ['#7a5a7a', 7, 30], rim: [0xff9a3f, 6], rim2: [0x8aa8ff, 3], key: [0xc8d0ff, 1.3], hemi: [0x9aa0ff, 0x2a1a1a, 1.0],
    build(k) {
      const r = k.rand;
      k.ground(-14, -20, 14, 4, (x, z) => (r() < 0.1 ? B.GRAVEL : B.TURF));
      k.tree(-4, 0, -3, 5); k.tree(-7, 0, -7, 6); k.tree(5, 0, -9, 5);
      for (let x = 4; x <= 12; x++) for (let y = 0; y < 2 + (x % 3) + Math.max(0, 6 - Math.abs(x - 8)); y++) k.put(y > 4 && r() < 0.2 ? B.IRON_ORE : B.STONE, x, y, -12);
      k.put(B.CRAFTING, -2.6, 0, 0.3); k.put(B.FURNACE, -2.6, 0, -0.8); k.glow(-2.1, 0.4, 0.25, 0xff8a3a, 1.2, 0.7);
      // Campfire glow.
      k.put(B.LOG, -1.4, 0, 1.6, 0.4, [0, 0.6, 0]); k.put(B.LOG, -1.5, 0, 1.6, 0.4, [0, -0.6, 0]); k.glow(-1.25, 0.4, 1.8, 0xff7a2a, 2.4, 0.9); k.glow(-1.25, 0.3, 1.8, 0xffd27a, 0.9, 1);
      k.char({ look: { hairStyle: 'long', hair: '#a33b2b' }, color: '#4fd65a', held: 'iron_axe' },
        { x: -0.45, z: 1.15, face: 0.5, pose: { armR: [-0.7, 0, 0.3], armL: [1.0, 0, -0.4], legR: [0.45], legL: [-0.5], torso: [-0.1, 0.25], head: [0, 0.2] } });
      k.mob('zombie', { x: 1.25, z: -0.3, face: -0.6, pose: { armR: [1.5], armL: [1.5], legR: [0.4], legL: [-0.4] } });
      k.mob('skeleton', { x: 2.7, z: -2.8, face: -0.4, pose: { armR: [1.5, 0.2, 0], armL: [1.5, -0.4, 0] } });
      k.mob('spider', { x: -2.6, z: -3.6, face: 0.5 });
    },
  },

  creative: {
    sky: { top: '#5a6aff', mid: '#ff96de', hor: '#fff0fa', low: '#ffc8ee', sun: [0.5, 0.18], sunColor: '#fff4ff', rays: 0.07, clouds: 8, cloudColor: '#fff6ff', cloudShade: 'rgba(200,100,180,0.2)' },
    fog: ['#ffd8f4', 10, 40], rim: [0x7af0ff, 4.5], key: [0xffffff, 2.1], hemi: [0xffe0f8, 0x6a4a8a, 1.5],
    cam: { y: 1.3, ty: 1.35 },
    build(k) {
      k.ground(-12, -16, 12, 4, (x, z) => ((x + z) % 2 ? B.QUARTZ : B.POLISHED));
      // A rainbow castle under construction.
      const cols = [0, 7, 3, 2, 1, 6];
      for (let i = 0; i < 6; i++) {
        const x = -7 + i * 2.6, h = 3 + (i % 3) * 2;
        for (let y = 0; y < h; y++) k.put(y === h - 1 ? B.GOLD_BLOCK : T(cols[i]), x, y, -8 - (i % 2) * 1.5);
        if (i < 5) for (let y = 0; y < 2; y++) k.put(B.GLASS, x + 1.3, y, -8.6);
      }
      for (let i = 0; i < 10; i++) k.put(T(cols[i % 6]), Math.sin(i * 2.1) * 3.4, 1.5 + (i % 4) * 0.7, -2.5 + Math.cos(i * 1.3) * 1.5, 0.4, [i, i * 2, 0]);
      k.char({ look: { hairStyle: 'bun', hair: '#ff7ad9' }, color: '#ff7ad9', back: 'fairy', held: `block:${B.DIAMOND_BLOCK}` },
        { x: -0.45, y: 0.95, z: 1.05, face: 0.3, fly: true, pose: { armR: [2.5, 0, 0.1], armL: [0.6, 0, -0.5], legR: [0.45], legL: [0.05], torso: [0.05] } });
      k.char({ look: { hairStyle: 'afro', hair: '#1f1b1b' }, color: '#ffd23f', hat: 'propeller', held: `block:${T(3)}` },
        { x: 1.35, z: -0.5, face: -0.5, pose: { armR: [1.45, 0, 0], armL: [0.2, 0, -0.2], legR: [0.2], legL: [-0.2], head: [0.1, -0.2] } });
      k.pet('unicorn', { x: -1.8, y: 0, z: -0.4, face: 0.6 });
    },
  },

  dino: {
    sky: { top: '#2f8ad0', mid: '#9ad8b0', hor: '#f6ffcc', low: '#4a7a3a', sun: [0.82, 0.24], sunColor: '#fff6c8', rays: 0.1, clouds: 5, far: '#4a7a4a', farTall: true },
    fog: ['#c8e8b0', 8, 34], rim: [0xffcf4a, 5], key: [0xfff4d8, 2.0], hemi: [0xe0ffd0, 0x3a4a2a, 1.4],
    cam: { y: 1.1, ty: 1.75, fov: 38 },
    build(k) {
      const r = k.rand;
      k.ground(-14, -20, 14, 4, (x, z) => (r() < 0.25 ? B.MUD : r() < 0.15 ? B.MOSS : B.TURF), B.MUD);
      k.tree(-6, 0, -6, 7, B.JUNGLE_LOG, B.JUNGLE_LEAF, 3); k.tree(6, 0, -5, 6, B.JUNGLE_LOG, B.JUNGLE_LEAF, 2); k.tree(3, 0, -12, 8, B.JUNGLE_LOG, B.JUNGLE_LEAF, 3);
      for (const [x, z] of [[-2.5, 1.5], [2.6, 2.0], [-3.5, -1], [1.8, -2.4], [3.6, 0.4]]) k.put(B.FERN, x, 0, z);
      k.put(B.JUNGLE_LEAF, -3.2, 0, 2.1, 1.2); k.put(B.JUNGLE_LEAF, 2.6, 0, 2.6, 1.0);
      k.mob('trex', { x: -1.2, z: -3.2, face: 0.5, scale: 0.95, attack: true });
      k.mob('raptor', { x: 2.4, z: -1.0, face: -0.6, speed: 3 });
      k.char({ look: { outfit: 'dino' }, held: 'bone_club' },
        { x: 0.75, z: 1.45, face: -0.12, pose: { armR: [-0.9, 0, 0.3], armL: [1.1, 0, -0.3], legR: [1.0], legL: [-0.9], torso: [-0.3], head: [0.15, 0.85] } });
    },
  },

  custom: {
    sky: { top: '#0c0630', mid: '#3a1e8a', hor: '#7a5cff', low: '#120838', stars: 60, far: '#1a0f4a', farTall: true },
    fog: ['#3a2a8a', 8, 30], rim: [0x3ff0ff, 5.5], key: [0xe0d8ff, 1.6], hemi: [0xb0a0ff, 0x1a1040, 1.2],
    build(k) {
      k.ground(-12, -16, 12, 4, (x, z) => ((x + z) % 2 ? B.DARK_STONE : B.POLISHED), B.DARK_STONE);
      for (let i = -12; i <= 12; i += 2) { k.box(0.04, 0.02, 20, 0x3ff0ff, i, 0.02, -6, { glow: true, opacity: 0.5 }); k.box(24, 0.02, 0.04, 0x3ff0ff, 0, 0.02, i - 4, { glow: true, opacity: 0.5 }); }
      k.put(B.COMMAND_BLOCK, -0.7, 0, -1.5, 1.4); k.glow(0, 0.7, -0.8, 0x7a5cff, 3.6, 0.7);
      // Floating code cards.
      for (const [x, y, z, rot, lines] of [[-2.2, 2.4, -2.2, 0.35, ['when join', ' give sword', ' title "GO!"']], [2.1, 2.7, -2.6, -0.35, ['every tick', ' if y < 5', '  tp spawn']]]) {
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
        const c = cv.getContext('2d');
        c.fillStyle = 'rgba(12,8,40,0.85)'; c.fillRect(0, 0, 256, 128);
        c.strokeStyle = '#3ff0ff'; c.lineWidth = 6; c.strokeRect(3, 3, 250, 122);
        c.font = 'bold 26px monospace';
        lines.forEach((l, i) => { c.fillStyle = i ? '#cfe8ff' : '#ffd23f'; c.fillText(l, 16, 40 + i * 34); });
        const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
        const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, fog: false }));
        p.position.set(x, y, z); p.rotation.y = rot;
        k.add(p);
        k.glow(x, y, z - 0.05, 0x3ff0ff, 2.2, 0.35);
      }
      k.put(B.JUMP_PAD, 2.6, 0, -0.4, 0.9); k.put(B.TNT, -3.4, 0, -0.8, 0.9); k.put(B.LAMP, 3.6, 0, -2.6); k.glow(4.1, 0.5, -2.1, 0xffe07a, 2, 0.7);
      k.char({ look: { outfit: 'robot' }, held: `block:${B.COMMAND_BLOCK}` },
        { x: -1.15, z: 0.95, face: 0.45, pose: { armR: [1.35, 0, -0.1], armL: [0.3, 0, -0.4], legR: [0.25], legL: [-0.25], head: [0.05, 0.2] } });
      k.char({ look: { outfit: 'wizard' }, hat: 'wizard' },
        { x: 1.15, z: 0.65, face: -0.45, pose: { armR: [1.9, 0, 0.35], armL: [1.9, 0, -0.35], legR: [0.2], legL: [-0.2], head: [0.15, -0.1] } });
      for (let i = 0; i < 7; i++) k.glow(0.4 - i * 0.22, 1.75 + Math.sin(i) * 0.2, 0.3 - i * 0.15, 0x7af0ff, 0.3, 1);
    },
  },
};

// Any mode without its own scene (new modes) gets a simple island poster.
function genericScene(meta) {
  const col = parseInt((meta?.color ?? '#7a5cff').slice(1), 16);
  return {
    sky: { top: '#1f3a8a', mid: meta?.color ?? '#7a5cff', hor: '#ffffff', low: '#bfe0ff', sun: [0.75, 0.2], rays: 0.08, clouds: 6 },
    fog: ['#e0f0ff', 10, 40], rim: [col, 5], key: [0xffffff, 2], hemi: [0xffffff, 0x4a4a6a, 1.4],
    build(k) {
      k.island(0, 0, -0.4, 3);
      k.tree(-2, 0, -1.6, 4);
      k.char({ look: {}, color: meta?.color ?? '#7a5cff', held: 'iron_sword' }, { x: 0.3, z: 0.8, face: 0.2, pose: { armR: [2.6, 0, 0.2], armL: [0.3, 0, -0.4] } });
    },
  };
}

// ------------------------------------------------------------ rendering

let gl = null;
let metaLookup = () => null;
export function setModeMeta(fn) { metaLookup = fn; }

function renderPoster(id, W, H) {
  const def = SCENES[id] ?? genericScene(metaLookup(id));
  if (!gl) {
    gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    gl.setPixelRatio(1);
  }
  gl.setSize(W, H, false);
  const aspect = W / H;
  const rand = mulberry32([...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);

  // Camera: a low hero angle that frames the same height on every card shape;
  // narrow cards step back a little so side characters stay in.
  const camDef = def.cam ?? {};
  const fov = camDef.fov ?? 34;
  const tall = aspect < 1;
  const dist = (camDef.dist ?? 5.9) * (tall ? 1 + (1 - aspect) * 0.8 : 1);
  // Tall cards look a little higher so raised swords and flyers keep their heads.
  const ty = (camDef.ty ?? 1.2) + (tall ? 0.22 : 0);
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 120);
  cam.position.set(camDef.x ?? 0.25, camDef.y ?? 0.8, dist);
  cam.lookAt(camDef.tx ?? 0, ty, 0);
  cam.updateMatrixWorld();
  const pitch = Math.atan2(ty - (camDef.y ?? 0.8), dist);
  const horizon = Math.min(0.95, Math.max(0.3, 0.5 + Math.tan(pitch) / (2 * Math.tan((fov * PI) / 360))));

  const scene = new THREE.Scene();
  const [fc, fn, ff] = def.fog ?? [def.sky.hor, 10, 40];
  scene.fog = new THREE.Fog(fc, fn, ff);
  const [hs, hg, hi] = def.hemi ?? [0xffffff, 0x444444, 1.4];
  scene.add(new THREE.HemisphereLight(hs, hg, hi));
  const key = new THREE.DirectionalLight(def.key?.[0] ?? 0xffffff, def.key?.[1] ?? 2);
  key.position.set(2.5, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(def.rim?.[0] ?? 0xffffff, def.rim?.[1] ?? 4);
  rim.position.set(-4, 3, -4);
  scene.add(rim);
  if (def.rim2) { const r2 = new THREE.DirectionalLight(def.rim2[0], def.rim2[1]); r2.position.set(4, 3, -4); scene.add(r2); }
  else { const r2 = new THREE.DirectionalLight(def.rim?.[0] ?? 0xffffff, (def.rim?.[1] ?? 4) * 0.5); r2.position.set(4.5, 2, -3); scene.add(r2); }

  const kit = makeKit(scene, rand);
  try { def.build(kit); } catch (e) { console.warn('[modeart] scene', id, e); }
  kit.flush();

  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.render(scene, cam);

  // Composite: painted sky, the 3D layer, a soft bloom, light leak and vignette.
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  // A CPU canvas: compositing on a GPU canvas in software-rendered browsers
  // takes seconds per poster; this way it's a few milliseconds everywhere.
  const ctx = out.getContext('2d', { willReadFrequently: true });
  paintSky(ctx, W, H, def.sky, mulberry32(rand() * 1e9 >>> 0), horizon);
  ctx.drawImage(gl.domElement, 0, 0);
  // Bloom: shrink the picture a lot and stretch it back (a cheap blur that
  // stays fast even without a GPU canvas), then screen it on top.
  const small = document.createElement('canvas');
  small.width = Math.max(8, Math.round(W / 24)); small.height = Math.max(8, Math.round(H / 24));
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(out, 0, 0, small.width, small.height);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.3;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(small, 0, 0, W, H);
  ctx.restore();
  const rc = def.rim?.[0] ?? 0xffffff;
  const leak = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(W, H) * 0.9);
  leak.addColorStop(0, `rgba(${(rc >> 16) & 255},${(rc >> 8) & 255},${rc & 255},0.28)`);
  leak.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = leak;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const vig = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(8,4,30,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Free the per-render textures (each avatar paints its own skin atlas).
  // (Materials are kept: disposing them would make the next poster compile
  // its shaders again, which is slow without a GPU.)
  for (const m of kit.models) m.atlas?.tex?.dispose?.();
  scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
  gl.renderLists.dispose();
  const url = out.toDataURL('image/jpeg', 0.9);
  return url;
}

// ------------------------------------------------------------ quick card
// A 2D-only stand-in (sky, a few painted blocks), a few milliseconds to make.
// The pause menu asks for art synchronously; until the real poster is ready
// it gets this, so opening the menu never stalls the game.

function quickCard(id, W, H) {
  const def = SCENES[id] ?? genericScene(metaLookup(id));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const rand = mulberry32([...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 3) >>> 0);
  paintSky(ctx, W, H, def.sky, rand, 0.62);
  const icons = metaLookup(id)?.icons ?? [B.TURF, B.STONE, B.OAK_LOG];
  const s = Math.round(Math.min(W, H) * 0.3);
  icons.forEach((bid, i) => {
    let img;
    try { img = blockIcon(bid, 64); } catch { return; }
    const x = W / 2 + (i - 1) * s * 0.95 - s / 2, y = H * 0.62 - s / 2 - (i === 1 ? s * 0.22 : 0);
    ctx.drawImage(img, x, y, s, s);
  });
  return cv.toDataURL('image/jpeg', 0.85);
}

// ------------------------------------------------------------ cache + queue

const cache = new Map();
const quick = new Map();
const queue = [];
let ready = false;
let pumping = false;
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const keyOf = (id, shape) => `${id}|${shape}`;
const shapeOf = (w, h) => (w / h > 1.2 ? 'wide' : 'tall');

// Without a GPU (software WebGL, e.g. headless test browsers) a poster takes
// seconds and freezes the page, so those get the quick 2D cards instead.
// Add ?posters to the URL to force the real ones.
let software = null;
function isSoftware() {
  if (software !== null) return software;
  software = false;
  try {
    if (new URLSearchParams(location.search).has('posters')) return software;
    const c = document.createElement('canvas').getContext('webgl');
    const ext = c?.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : c?.getParameter(c.RENDERER) ?? '');
    software = /swiftshader|llvmpipe|software|basic render/i.test(name);
    c?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* assume a GPU */ }
  return software;
}

function render(id, shape) {
  const k = keyOf(id, shape);
  if (cache.has(k)) return cache.get(k);
  const [w, h] = SHAPES[shape];
  let url = BLANK;
  try { url = isSoftware() ? (quick.get(k) ?? quickCard(id, w, h)) : renderPoster(id, w * SCALE, h * SCALE); } catch (e) { console.warn('[modeart] render', id, e); }
  cache.set(k, url);
  return url;
}

// A data URL right now. Any size close to 16:9 gets the wide poster, anything
// taller the tall one. If the poster isn't rendered yet this returns the quick
// 2D card and queues the real one.
export function modeArt(id, w = 300, h = 170) {
  const shape = shapeOf(w, h);
  const k = keyOf(id, shape);
  if (cache.has(k)) return cache.get(k);
  if (!queue.includes(k)) { queue.push(k); pump(); }
  if (!quick.has(k)) { const [qw, qh] = SHAPES[shape]; quick.set(k, quickCard(id, qw, qh)); }
  return quick.get(k);
}

// An <img> that shows a shimmer until its poster is ready.
// An <img> for a poster. Until the real one is ready it shows the quick 2D
// card (so a card is never empty), then the poster fades in.
export function artImg(id, shape = 'tall', cls = 'mode-pic') {
  const k = keyOf(id, shape);
  let url = cache.get(k);
  const pending = !url;
  if (pending) {
    if (!queue.includes(k)) { queue.unshift(k); pump(); }
    if (!quick.has(k)) {
      const [qw, qh] = SHAPES[shape] ?? SHAPES.tall;
      try { quick.set(k, quickCard(id, qw, qh)); } catch { quick.set(k, BLANK); }
    }
    url = quick.get(k);
  }
  return `<img class="${cls}${pending ? ' art-pending' : ''}" data-art="${k}" src="${url}" alt="" draggable="false">`;
}

// One poster per frame or so, only while the hub is on screen (never during a
// game, where it would cost frames).
const hubVisible = () => !document.getElementById('hub')?.classList.contains('hidden');
function pump() {
  if (!ready || pumping || !queue.length) return;
  pumping = true;
  const step = () => {
    if (!hubVisible()) { setTimeout(step, 800); return; }
    // Posters someone is looking at first.
    let i = queue.findIndex((k) => document.querySelector(`img[data-art="${CSS.escape(k)}"]`));
    if (i < 0) i = 0;
    const [k] = queue.splice(i, 1);
    if (k) {
      const [id, shape] = k.split('|');
      const url = render(id, shape);
      for (const el of document.querySelectorAll(`img[data-art="${CSS.escape(k)}"]`)) { const was = el.classList.contains('art-pending') && el.getAttribute('src') !== url; el.src = url; el.classList.remove('art-pending'); if (was) { el.classList.remove('art-in'); void el.offsetWidth; el.classList.add('art-in'); } }
    }
    if (queue.length) setTimeout(() => requestAnimationFrame(step), 30); else pumping = false;
  };
  requestAnimationFrame(step);
}

// Called once the 3D models and items have loaded (or after a timeout):
// renders what's on screen first, then every mode's posters in the background.
export function setArtReady(ids = []) {
  ready = true;
  refreshArt(ids);
}

// Re-render everything (e.g. after more models finished loading).
export function refreshArt(ids = []) {
  cache.clear();
  queue.length = 0;
  for (const el of document.querySelectorAll('img[data-art]')) {
    if (!queue.includes(el.dataset.art)) queue.push(el.dataset.art);
  }
  for (const id of ids) for (const shape of ['tall', 'wide']) { const k = keyOf(id, shape); if (!queue.includes(k)) queue.push(k); }
  pump();
}

export function clearModeArt() { cache.clear(); quick.clear(); }
export { createPetModel };
