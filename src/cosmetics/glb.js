// Loads the Blender-made models: creatures (assets/models/<kind>.glb, built by
// tools/blender/pets.py, dinos.py, survival.py, dimmobs.py and critters2.py) and held items (assets/items/<id>.glb,
// built by tools/blender/items.py and guns2.py). Call preloadModels() /
// preloadItems() once at boot; getModel(kind) / getItemModel(id) then return a
// fresh clone, or null if it isn't loaded (callers fall back to box models).
// Once the guns are in, a 3/4-view icon of each is rendered offscreen and
// registered in hud.js iconOverrides, so the hotbar and shops show real renders.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GUNS, GUN_STATS } from '../engine/game/guns.js';
import { iconOverrides } from '../game/hud.js';

export const PET_MODELS = ['dog', 'cat', 'bunny', 'chick', 'pig', 'frog', 'fox', 'panda', 'penguin', 'owl', 'turtle', 'bee', 'slime', 'ghost',
  'axolotl', 'robot', 'dragon', 'unicorn', 'phoenix', 'dino', 'spirit', 'golem'];
export const MOB_MODELS = ['raptor', 'trex', 'trike', 'stego', 'ptero', 'compy', 'cow', 'sheep', 'hog', 'chicken', 'zombie', 'skeleton', 'mummy', 'boomer', 'spider', 'bigslime',
  'horse', 'horse_dark', 'horse_pale', 'wolf', 'goat', 'bear', 'polarbear', 'bat', 'crawler', 'hexer',
  'villager_farmer', 'villager_smith', 'villager_librarian', 'villager_butcher', 'villager_healer',
  // Survival's Ember Depths and Far Isles (tools/blender/dimmobs.py).
  'ember_wisp', 'charred', 'lava_slime', 'magma_golem', 'shellbox', 'heart_crystal', 'void_walker', 'void_dragon',
  // Creative critters (tools/blender/critters2.py).
  'stag', 'duck', 'grizzly', 'crab', 'alpaca', 'scarab', 'boar'];

const cache = new Map();
let loading = null;

// Tidy materials for our lighting (no environment map, so keep metals soft).
function prep(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    // Lambert (like the world and players): brighter and flatter than the
    // exported PBR material, which looks dull without an environment map.
    if (o.material.isMeshStandardMaterial) {
      const s = o.material;
      if (s.map) { s.map.magFilter = THREE.NearestFilter; s.map.minFilter = THREE.NearestMipmapLinearFilter; }
      o.material = new THREE.MeshLambertMaterial({ map: s.map, color: s.color, emissive: s.emissive, emissiveMap: s.emissiveMap, transparent: s.transparent, opacity: s.opacity, alphaTest: s.alphaTest });
    }
    const m = o.material;
    if (m.metalness > 0.3) m.metalness = 0.3;
    if (m.transparent || m.opacity < 1) { m.transparent = true; m.depthWrite = false; }
    o.castShadow = true;
    o.receiveShadow = false;
  });
}

export function preloadModels(kinds = [...PET_MODELS, ...MOB_MODELS]) {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(kinds.map((k) => loader.loadAsync(new URL(`../../assets/models/${k}.glb`, import.meta.url).href)
    .then((g) => { prep(g.scene); cache.set(k, g.scene); })
    .catch((e) => console.warn(`[models] ${k}.glb failed to load, using the box model`, e))))
    .then(() => { settled = true; return cache.size; });
  return loading;
}

export const modelsReady = () => cache.size > 0;
// True once every model has either loaded or failed (no more will arrive).
let settled = false;
export const modelsSettled = () => settled;

// Held items (tools, weapons, guns).
export const GUN_MODELS = GUNS.filter((g) => !g.model).map((g) => g.id);   // guns with their own .glb
export const GUN_IDS = GUNS.map((g) => g.id);
export const ITEM_MODELS = [...new Set(['wood_sword', 'stone_sword', 'iron_sword', 'diamond_sword', 'seeker_sword', 'wood_pickaxe', 'stone_pickaxe', 'iron_pickaxe',
  'gold_pickaxe', 'diamond_pickaxe', 'wood_axe', 'stone_axe', 'iron_axe', 'diamond_axe', 'wood_shovel', 'stone_shovel', 'iron_shovel', 'diamond_shovel',
  'bow', 'claws', 'bone_club', ...GUN_MODELS])];
const items = new Map();
let itemsLoading = null;

// Gun parts named 'glow' (lenses, energy cells, coils) or carrying a 'glow'
// extra (a glowing magazine) light themselves.
function glowParts(scene) {
  scene.traverse((o) => {
    if (!o.isMesh || !(/^glow/.test(o.name) || o.userData.glow)) return;
    const m = o.material.clone();
    m.emissive = new THREE.Color(0xffffff);
    m.emissiveMap = m.map;
    m.emissiveIntensity = /^glow/.test(o.name) ? 0.85 : +o.userData.glow || 0.7;
    o.material = m;
    o.castShadow = false;
  });
}

// Guns are scaled by their length (a pistol stays smaller than a sniper but
// not tiny): 36 model units (a rifle) = 0.95, the size every other item fits to.
function gunFit(size) {
  const len = size.x * 16;
  const fit = 0.95 * Math.min(1.08, Math.max(0.6, Math.sqrt(len / 36)));
  return Math.min(fit / size.x, 0.95 / size.y);
}

const recolored = new Map();
function recolorTexture(tex, hue, sat) {
  const key = `${tex.uuid}|${hue}|${sat}`;
  if (recolored.has(key)) return recolored.get(key);
  const img = tex.image;
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext('2d');
  ctx.filter = `hue-rotate(${hue}deg) saturate(${sat})`;
  ctx.drawImage(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  recolored.set(key, t);
  return t;
}
function recolor(src, hue, sat) {
  const o = src.clone(true);
  o.traverse((n) => {
    if (!n.isMesh || !n.material?.map) return;
    n.material = n.material.clone();
    n.material.map = recolorTexture(n.material.map, hue, sat);
    if (n.material.emissiveMap) n.material.emissiveMap = recolorTexture(n.material.emissiveMap, hue, sat);
  });
  return o;
}

export function preloadItems() {
  if (itemsLoading) return itemsLoading;
  const loader = new GLTFLoader();
  itemsLoading = Promise.all(ITEM_MODELS.map((k) => loader.loadAsync(new URL(`../../assets/items/${k}.glb`, import.meta.url).href)
    .then((g) => {
      // Normalise: centre and fit the item's larger side to 1 unit (like the 2D sprites).
      const s = g.scene;
      prep(s);
      const gun = !!GUN_STATS[k];
      if (gun) glowParts(s);
      const box = new THREE.Box3().setFromObject(s);
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const k2 = gun ? gunFit(size) : 0.95 / Math.max(size.x, size.y);
      // Guns sit on their bore line (the muzzle marker's height) instead of the
      // box centre, so a tall pistol (grip + mag below) doesn't ride up into view.
      // Pistols are held at the grip (their origin is the hand), so they sit
      // out in front instead of filling the view.
      if (gun) {
        s.updateMatrixWorld(true);
        const muzzle = s.getObjectByName('muzzle'), grip = s.getObjectByName('grip');
        if (muzzle) c.y = muzzle.getWorldPosition(new THREE.Vector3()).y;
        if (grip && GUN_STATS[k].cls === 'pistol') c.x = grip.getWorldPosition(new THREE.Vector3()).x;
      }
      const wrap = new THREE.Group();
      s.position.sub(c);
      wrap.add(s);
      wrap.scale.setScalar(k2);
      if (gun) wrap.userData.cls = GUN_STATS[k].cls;
      items.set(k, wrap);
    })
    .catch(() => {}))).then(() => {
    // Colour variants: clone the base gun and hue-shift its painted texture.
    for (const v of GUNS) if (v.model && items.has(v.model) && !items.has(v.id)) {
      try { items.set(v.id, recolor(items.get(v.model), v.hue ?? 0, v.sat ?? 1)); } catch (e) { console.warn('[items] variant', v.id, e); }
    }
    // Icons render in small time slices after boot so they never stall a frame.
    setTimeout(() => { renderGunIcons().catch((e) => console.warn('[items] gun icons', e)); }, 50);
    return items.size;
  });
  return itemsLoading;
}

// A fresh clone of a held item. Guns carry userData.cls (gun class), the
// spinning minigun barrels in userData.spin, and marker nodes (find them with
// getObjectByName): 'muzzle' (barrel tip), 'sight' (the optic / rear sight on
// the eye line, for aiming), 'grip' (top of the pistol grip, for the hand) and
// a separate 'mag' part (pivot where it seats) for reload animations.
export function getItemModel(id) {
  const src = items.get(id);
  if (!src) return null;
  const o = src.clone(true);
  o.userData.spin = o.getObjectByName('barrels') ?? null;
  return o;
}

// ------------------------------------------------------------ gun icons

export const gunIcons = new Map();       // id -> data URL (also in hud iconOverrides)
let iconsPromise = null;
// Resolves (with the icon count) once every gun icon is rendered; a
// 'bp:item-icons' window event fires at the same moment.
export const gunIconsReady = () => iconsPromise ?? Promise.resolve(0);

const ICON_PX = 128;      // stored resolution (wrapped in an SVG so it scales smoothly)
const ICON_SS = 2;        // supersampling for clean edges

function renderGunIcons() {
  if (iconsPromise) return iconsPromise;
  const ids = GUN_IDS.filter((id) => items.has(id));
  // ?noicons (automated tests without a GPU): skip the 3D icon renders.
  if (!ids.length || typeof document === 'undefined' || /[?&]noicons/.test(location.search)) return (iconsPromise = Promise.resolve(0));
  let r;
  try {
    r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch (e) {
    return (iconsPromise = Promise.resolve(0));
  }
  const S = ICON_PX * ICON_SS;
  r.setPixelRatio(1);
  r.setSize(S, S, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 2.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(0.5, 1, 0.9);
  const fill = new THREE.DirectionalLight(0xcfe0ff, 0.9);
  fill.position.set(-0.8, 0.2, 0.5);
  scene.add(key, fill);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  cam.position.set(0, 0, 8);
  cam.lookAt(0, 0, 0);

  const small = document.createElement('canvas');
  small.width = small.height = ICON_PX;
  const sctx = small.getContext('2d');
  const sil = document.createElement('canvas');
  sil.width = sil.height = ICON_PX;
  const silx = sil.getContext('2d');
  const out = document.createElement('canvas');
  out.width = out.height = ICON_PX;
  const octx = out.getContext('2d');

  const renderOne = (id) => {
    const model = getItemModel(id);
    if (!model) return;
    // 3/4 view of the gun's right side: muzzle turned toward the viewer, seen
    // from a little above, then tipped so the muzzle points to the upper right.
    const yaw = new THREE.Group(), pitch = new THREE.Group(), roll = new THREE.Group();
    yaw.add(model);
    pitch.add(yaw);
    roll.add(pitch);
    const len = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).x;
    yaw.rotation.y = -0.5;
    pitch.rotation.x = 0.38;
    roll.rotation.z = 0.16 + 0.42 * Math.min(1, Math.max(0, (len - 0.55) / 0.4));
    scene.add(roll);
    roll.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(roll, true);
    const c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    roll.position.set(-c.x, -c.y, 0);
    const half = Math.max(sz.x, sz.y) / 2 * 1.05;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.updateProjectionMatrix();
    r.render(scene, cam);
    scene.remove(roll);

    // Downsample, then add a dark outline like the pixel-art sprites.
    sctx.clearRect(0, 0, ICON_PX, ICON_PX);
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(r.domElement, 0, 0, ICON_PX, ICON_PX);
    silx.globalCompositeOperation = 'source-over';
    silx.clearRect(0, 0, ICON_PX, ICON_PX);
    silx.drawImage(small, 0, 0);
    silx.globalCompositeOperation = 'source-in';
    silx.fillStyle = '#120e24';
    silx.fillRect(0, 0, ICON_PX, ICON_PX);
    octx.clearRect(0, 0, ICON_PX, ICON_PX);
    const o = Math.max(1, Math.round(ICON_PX / 64));
    for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o], [-o, -o], [o, -o], [-o, o], [o, o]]) octx.drawImage(sil, dx, dy);
    octx.drawImage(small, 0, 0);
    const png = out.toDataURL('image/png');
    // The page styles every <img> as pixelated; an SVG wrapper lets the
    // browser scale the render smoothly to any slot size instead.
    const url = `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${ICON_PX}" height="${ICON_PX}" viewBox="0 0 ${ICON_PX} ${ICON_PX}"><image width="${ICON_PX}" height="${ICON_PX}" xlink:href="${png}"/></svg>`)}`;
    gunIcons.set(id, url);
    iconOverrides.set(id, url);
  };

  iconsPromise = new Promise((resolve) => {
    let i = 0;
    const step = () => {
      const t0 = performance.now();
      try {
        while (i < ids.length && performance.now() - t0 < 24) renderOne(ids[i++]);
      } catch (e) {
        console.warn('[items] gun icon failed', ids[i - 1], e);
      }
      if (i < ids.length) { setTimeout(step, 16); return; }
      r.dispose();
      r.forceContextLoss();
      // Lets HUDs that cached the old sprite icons redraw with the renders.
      try { window.dispatchEvent(new CustomEvent('bp:item-icons', { detail: { ids: [...gunIcons.keys()] } })); } catch (e) { /* no window */ }
      // A game HUD drawn before the renders existed caches the sprite icons per
      // slot: clear those keys so the next frame swaps the renders in.
      try {
        const hud = window.bp?.game?.hud;
        if (hud?.slots) { for (const s of hud.slots) s.key = ''; hud.invVersion = undefined; hud.ammoKey = ''; }
      } catch (e) { /* HUD not there */ }
      resolve(gunIcons.size);
    };
    step();
  });
  return iconsPromise;
}

export function getModel(kind, { golden = false } = {}) {
  const src = cache.get(kind);
  if (!src) return null;
  const scene = src.clone(true);
  if (golden) {
    const gold = new THREE.Color(0xffd23f);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material.clone();
      m.color.lerp(gold, 0.55);
      m.emissive = new THREE.Color(0xffb21a);
      m.emissiveIntensity = Math.max(m.emissiveIntensity ?? 0, 0.18);
      m.metalness = 0.35;
      m.roughness = 0.35;
      o.material = m;
    });
  }
  return scene;
}
