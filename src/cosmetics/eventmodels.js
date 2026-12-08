// Seasonal event models (assets/event/<name>.glb, built by
// tools/blender/events.py): decorations, collectible tokens and the event
// cosmetics. preloadEventModels(names) loads them once; getEventModel(name)
// returns a fresh clone or null. Parts named 'glow*' light themselves.
//
// The event hats and shoulder buddies plug into hats.js / accessories.js
// through EVENT_HATS / EVENT_SHOULDERS (a small box stand-in shows until the
// model has loaded).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COSMETIC_MODELS, EVENT_ITEMS, currentEvent } from '../events.js';

const cache = new Map();
const pending = new Map();
const listeners = new Set();

function prep(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const s = o.material;
    if (s.map) { s.map.magFilter = THREE.NearestFilter; s.map.minFilter = THREE.NearestMipmapLinearFilter; }
    const glow = /^glow/.test(o.name) || /^glow/.test(o.parent?.name ?? '');
    o.material = new THREE.MeshLambertMaterial({ map: s.map, color: s.color });
    if (glow) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = s.map; o.material.emissiveIntensity = 0.75; }
    o.castShadow = true;
    o.receiveShadow = false;
  });
}

export function preloadEventModels(names) {
  const loader = new GLTFLoader();
  const jobs = [...new Set(names)].filter(Boolean).map((n) => {
    if (cache.has(n)) return Promise.resolve();
    if (pending.has(n)) return pending.get(n);
    const p = loader.loadAsync(new URL(`../../assets/event/${n}.glb`, import.meta.url).href)
      .then((g) => { prep(g.scene); cache.set(n, g.scene); })
      .catch((e) => console.warn(`[events] ${n}.glb failed to load`, e?.message ?? e))
      .finally(() => pending.delete(n));
    pending.set(n, p);
    return p;
  });
  return Promise.all(jobs).then(() => { for (const fn of listeners) { try { fn(); } catch (e) { console.warn(e); } } return cache.size; });
}

// Boot: every event cosmetic (anyone may wear last season's hat) plus the
// live event's decorations and token.
export function preloadForBoot() {
  const ev = currentEvent();
  return preloadEventModels([...COSMETIC_MODELS, ...(ev ? [...ev.props, ev.token] : [])]);
}

export const onEventModels = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const hasEventModel = (n) => cache.has(n);

export function getEventModel(name) {
  const src = cache.get(name);
  return src ? src.clone(true) : null;
}

// A decoration that never moves its parts (props on the maps): all its pieces
// baked into one mesh per material, so a Christmas tree is a couple of draw
// calls instead of ~60. Built once per model, then shared by every copy.
const merged = new Map();
export function getStaticEventModel(name) {
  const src = cache.get(name);
  if (!src) return null;
  if (!merged.has(name)) {
    src.updateMatrixWorld(true);
    const groups = new Map();   // material -> geometries in model space
    src.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(o.matrixWorld);
      const list = groups.get(o.material) ?? [];
      list.push(g);
      groups.set(o.material, list);
    });
    const parts = [];
    for (const [mat, geos] of groups) {
      const sameAttrs = geos.every((g) => !!g.attributes.uv === !!geos[0].attributes.uv);
      const geo = sameAttrs ? mergeGeometries(geos, false) : null;
      if (geo) { parts.push([geo, mat]); geos.forEach((g) => g.dispose()); }
      else for (const g of geos) parts.push([g, mat]);
    }
    merged.set(name, parts);
  }
  const out = new THREE.Group();
  for (const [geo, mat] of merged.get(name)) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.matrixAutoUpdate = false;
    out.add(m);
  }
  return out;
}

// ------------------------------------------------------------ cosmetics

const box = (w, h, d, color, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z);
  return m;
};
// Stand-in colours while a model loads.
const STANDIN = { hat_haunt: 0x4a2a7a, hat_acorn: 0x7a4e26, hat_pie: 0xd89a4a, hat_frost: 0x9ae0ff, hat_sunhat: 0xf0d07a, hat_nest: 0x8a5a2a, hat_hearts: 0xff5a8a,
  sh_boo: 0xf4f2ff, sh_squirrel: 0xb8622a, sh_gobbler: 0x8a5a3a, sh_snowpal: 0xf4f8ff, sh_crab: 0xff5a3a, sh_chirp: 0xffe04a, sh_lovebug: 0xe8304a };

const HEAD_TOP = 0.45;
export const EVENT_HATS = {};
export const EVENT_SHOULDERS = {};
for (const it of EVENT_ITEMS) {
  if (it.cat === 'hats') {
    // g: the hat group on the head (origin at the neck, top of the head at 0.45).
    EVENT_HATS[it.id] = (g) => {
      const m = getEventModel(it.model);
      if (m) { m.position.y = HEAD_TOP; g.add(m); } else g.add(box(0.4, 0.12, 0.4, STANDIN[it.model] ?? 0xffffff, 0, HEAD_TOP + 0.06, 0));
      g.userData.eventModel = it.model;
    };
  }
  if (it.cat === 'shoulders') {
    // o.torso: the torso frame; buddies sit on the right shoulder like accessories.js.
    EVENT_SHOULDERS[it.id] = (o) => {
      const t = new THREE.Group();
      t.position.set(0.33, 0.69, 0.02);
      o.torso.add(t);
      const m = getEventModel(it.model) ?? box(0.2, 0.22, 0.2, STANDIN[it.model] ?? 0xffffff, 0, 0.11, 0);
      m.scale.setScalar(0.85);
      t.add(m);
      const head = m.getObjectByName?.('head'), tail = m.getObjectByName?.('tail');
      const wl = m.getObjectByName?.('wingL'), wr = m.getObjectByName?.('wingR');
      const floaty = it.model === 'sh_boo';
      o.tick = (tt) => {
        if (floaty) m.position.y = 0.04 + Math.sin(tt * 2.2) * 0.03;
        else m.position.y = Math.abs(Math.sin(tt * 2.6)) * 0.015;
        if (head) head.rotation.y = Math.sin(tt * 0.8) * 0.45;
        if (tail) tail.rotation.y = Math.sin(tt * 2.4) * 0.35;
        if (wl) wl.rotation.z = Math.sin(tt * 7) * 0.35;
        if (wr) wr.rotation.z = -Math.sin(tt * 7) * 0.35;
      };
    };
  }
}
