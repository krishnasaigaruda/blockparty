// Models: Minecraft-proportioned players with painted skins, detailed shop
// NPCs, the Dream Bed, generators, drops and labels. Everything is boxes with
// canvas-painted textures, no imported assets.
import * as THREE from 'three';
import { TEAMS } from '../config.js';
import { getItem } from '../game/items.js';
import { blockGeometry } from '../world/mesher.js';
import { getAtlas, hexToRgb, mulberry32 } from '../world/textures.js';
import { itemGeometry } from './sprites.js';
import { t } from '../../i18n.js';

const P = 1.8 / 32;   // one skin pixel, in blocks
const HEAD_SCALE = 1.1;
const RES = 2;        // texture pixels per skin pixel

const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w}|${h}|${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}

const matCache = new Map();
export function lambert(color, emissive = 0) {
  const k = `${color}|${emissive}`;
  if (!matCache.has(k)) {
    const m = new THREE.MeshLambertMaterial({ color });
    if (emissive) { m.emissive = new THREE.Color(color); m.emissiveIntensity = emissive; }
    matCache.set(k, m);
  }
  return matCache.get(k);
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

// ------------------------------------------------------------- colors

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const rgb = (c) => (Array.isArray(c) ? c : hexToRgb(c));
const css = (c, f = 1) => { const v = rgb(c); return `rgb(${clamp(v[0] * f)},${clamp(v[1] * f)},${clamp(v[2] * f)})`; };
const blend = (a, b, t) => { const x = rgb(a), y = rgb(b); return [0, 1, 2].map((i) => clamp(x[i] + (y[i] - x[i]) * t)); };

function fill(ctx, x, y, w, h, c, f = 1) {
  ctx.fillStyle = css(c, f);
  ctx.fillRect(x, y, w, h);
}

// Per-pixel noisy fill with a gentle top-to-bottom darkening.
function speckle(ctx, W, H, c, rand, amt = 0.08, fade = 0.08) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    ctx.fillStyle = css(c, (1 + (rand() - 0.5) * amt) * (1 - (y / H) * fade));
    ctx.fillRect(x, y, 1, 1);
  }
}

// ------------------------------------------------------------- textures

function pixelTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  draw(ctx);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(cv);
  return glowTex;
}

export function glowSprite(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.set(size, size, 1);
  return s;
}

// Floating text, drawn to a canvas. lines: [{ text, color, size, weight }]
export function makeLabel(lines, { background = 'rgba(20,18,32,0.45)', scale = 1 } = {}) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const draw = (ls) => {
    ls = ls.map((l) => (l.raw ? l : { ...l, text: t(l.text) }));   // world signs in the chosen language (names stay raw)
    const pad = 14, gap = 6;
    const fonts = ls.map((l) => `${l.weight ?? 800} ${l.size ?? 34}px Rubik, sans-serif`);
    let w = 0, h = pad * 2;
    ls.forEach((l, i) => {
      ctx.font = fonts[i];
      w = Math.max(w, ctx.measureText(l.text).width);
      h += (l.size ?? 34) + (i ? gap : 0);
    });
    canvas.width = Math.ceil(w + pad * 2);
    canvas.height = Math.ceil(h);
    if (background) {
      ctx.fillStyle = background;
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, canvas.height, 14);
      ctx.fill();
    }
    let y = pad;
    ls.forEach((l, i) => {
      ctx.font = fonts[i];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(l.text, canvas.width / 2, y);
      ctx.fillStyle = l.color ?? '#fff';
      ctx.fillText(l.text, canvas.width / 2, y);
      y += (l.size ?? 34) + gap;
    });
    tex.needsUpdate = true;
    const k = 0.0105 * scale;
    sprite.scale.set(canvas.width * k, canvas.height * k, 1);
  };
  draw(lines);
  let last = JSON.stringify(lines);
  return {
    sprite,
    set(ls) {
      const key = JSON.stringify(ls);
      if (key === last) return;
      last = key;
      draw(ls);
    },
  };
}

// ------------------------------------------------------------- skin atlas

// BoxGeometry face order and the names our painters use. Faces are painted
// as seen from outside: on 'right' (+x) the canvas left edge is the back,
// on 'left' (-x) it is the front; 'front' is -z, the way models face.
const FACES = ['right', 'left', 'top', 'bottom', 'back', 'front'];

class SkinAtlas {
  constructor(w = 256, h = 256) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w; this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.x = 0; this.y = 0; this.row = 0;
    this.tex = null;
    this.mat = null;
    this.toon = true;
  }

  alloc(w, h) {
    if (this.x + w > this.canvas.width) { this.x = 0; this.y += this.row; this.row = 0; }
    const r = { x: this.x, y: this.y };
    this.x += w;
    this.row = Math.max(this.row, h);
    return r;
  }

  // A box w x h x d skin pixels; paint(face, ctx, W, H) draws each face.
  box(w, h, d, paint, inflate = 0) {
    const geo = new THREE.BoxGeometry((w + inflate * 2) * P, (h + inflate * 2) * P, (d + inflate * 2) * P);
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const uv = geo.attributes.uv;
    const S = this.canvas.width, SH = this.canvas.height, e = 0.01;
    FACES.forEach((name, f) => {
      const W = dims[f][0] * RES, H = dims[f][1] * RES;
      const r = this.alloc(W, H);
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();
      paint(name, ctx, W, H);
      // Toy-style outline: a soft dark rim and a light top edge on every face,
      // so the blocky body reads clearly at any distance (cel look).
      if (this.toon) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = 'rgba(20,12,30,0.32)';
        ctx.fillRect(0, H - 1, W, 1); ctx.fillRect(W - 1, 0, 1, H);
        ctx.fillStyle = 'rgba(20,12,30,0.2)';
        ctx.fillRect(0, 0, 1, H);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(1, 0, W - 2, 1);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
      const u0 = (r.x + e) / S, u1 = (r.x + W - e) / S;
      const v0 = 1 - (r.y + H - e) / SH, v1 = 1 - (r.y + e) / SH;
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i;
        uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), v0 + uv.getY(k) * (v1 - v0));
      }
    });
    uv.needsUpdate = true;
    if (this.tex) this.tex.needsUpdate = true;
    return geo;
  }

  material() {
    if (this.mat) return this.mat;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshLambertMaterial({ map: this.tex, alphaTest: 0.5 });
    return this.mat;
  }
}

// Builds a Minecraft-shaped humanoid. paint = { head, hat, body, jacket, arm, leg },
// each (face, ctx, W, H, side) where side is 'R' or 'L' for limbs.
function buildHumanoid(atlas, paint) {
  const mat = atlas.material();
  const mesh = (geo, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const leg = (side, x) => {
    const g = new THREE.Group();
    g.position.set(x, 12 * P, 0);
    g.add(mesh(atlas.box(4, 12, 4, (f, c, W, H) => paint.leg(f, c, W, H, side)), 0, -6 * P, 0));
    body.add(g);
    return g;
  };
  const legR = leg('R', 2 * P);
  const legL = leg('L', -2 * P);

  const torso = new THREE.Group();
  torso.position.y = 12 * P;
  body.add(torso);
  torso.add(mesh(atlas.box(8, 12, 4, paint.body), 0, 6 * P, 0));
  if (paint.jacket) torso.add(mesh(atlas.box(8, 12, 4, paint.jacket, 0.25), 0, 6 * P, 0));

  const head = new THREE.Group();
  head.position.y = 12 * P;
  torso.add(head);
  head.add(mesh(atlas.box(8, 8, 8, paint.head), 0, 4 * P, 0));
  if (paint.hat) head.add(mesh(atlas.box(8, 8, 8, paint.hat, 0.5), 0, 4 * P, 0));

  const arm = (side, x) => {
    const g = new THREE.Group();
    g.position.set(x, 10 * P, 0);
    g.add(mesh(atlas.box(4, 12, 4, (f, c, W, H) => paint.arm(f, c, W, H, side)), 0, -4 * P, 0));
    torso.add(g);
    return g;
  };
  const armR = arm('R', 6 * P);
  const armL = arm('L', -6 * P);

  const hand = new THREE.Group();
  hand.position.set(0, -9.5 * P, 0);
  armR.add(hand);

  head.rotation.order = 'YXZ';   // turn, then nod (stays right when the torso twists)
  return { root, body, torso, head, armR, armL, legR, legL, hand, mesh, mat };
}

// ------------------------------------------------------------- player looks

const SKINS = ['#f2c39b', '#e5b083', '#d29a6b', '#a8704a', '#7d4e33', '#f7d7bd'];
const HAIRS = ['#3b2418', '#6b3f22', '#1f1b1b', '#d9a441', '#a33b2b', '#efe4c8', '#4a5bd6', '#2c6b3a', '#8a4fc7'];
const EYES = ['#3b6fd6', '#4b8a3a', '#6b4021', '#2b2b33', '#7a4fc0'];
const PANTS = ['#34416b', '#3a3f58', '#5a4632', '#2f3540', '#4a5a3a'];
const SHOES = ['#2d2f3a', '#5a3a22', '#e8e8ee', '#b8323a'];
const STYLES = ['short', 'fringe', 'side', 'long', 'cap', 'spiky'];
const CAPS = ['#d83a3a', '#2f2f3a', '#f2f2f2', '#3f7bff', '#3fbf6a'];
const BRIGHT = ['#ff4b4b', '#3f7bff', '#4fd65a', '#ffd23f', '#3fe0e0', '#f2f2f2', '#ff7ad9', '#8a8f9c', '#ff8a2a', '#8a4fc7', '#1f1f28'];

// Everything the Wardrobe can change, and the allowed values. Color fields
// (COLOR_FIELDS) also accept any '#rrggbb' from the custom color picker.
export const LOOK_OPTIONS = {
  // Body
  skin: [...SKINS, '#8fd16a', '#7fb8ff', '#c9ccd6', '#b98cff', '#ffd6e8'],
  color: BRIGHT,
  // Face
  eyeStyle: ['round', 'big', 'sleepy', 'happy', 'angry', 'wink', 'sparkle'],
  eyes: [...EYES, '#e8323a', '#ffd23f', '#3fe0e0', '#ff7ad9'],
  brows: ['thin', 'thick', 'angry', 'none'],
  mouth: ['smile', 'grin', 'open', 'flat', 'tongue', 'smirk', 'braces'],
  blush: ['on', 'off'],
  freckles: ['off', 'on'],
  beard: ['none', 'stubble', 'mustache', 'goatee', 'full'],
  // Hair
  hairStyle: [...STYLES, 'layered', 'buzz', 'mohawk', 'ponytail', 'bun', 'curly', 'afro', 'bald', 'emo', 'pigtails', 'bob', 'quiff'],
  hair: [...HAIRS, '#ff7ad9', '#3fe0e0', '#ff8a2a', '#f2f2f2'],
  highlight: ['none', '#ffd23f', '#ff7ad9', '#3fe0e0', '#ffffff', '#ff4b4b', '#8a4fc7'],
  cap: CAPS,
  // Top
  shirt: ['hoodie', 'tee', 'jacket', 'tank', 'sweater', 'polo', 'overalls'],
  pattern: ['plain', 'stripes', 'star', 'heart', 'lightning', 'number', 'checker', 'flame'],
  accent: ['#ffffff', '#1f1f28', '#ffd23f', '#ff4b4b', '#3f7bff', '#4fd65a', '#ff7ad9', '#ff8a2a'],
  // Bottom
  pantsStyle: ['jeans', 'shorts', 'skirt', 'cargo', 'joggers'],
  pants: [...PANTS, '#1f1f28', '#c9b48a', '#d83a3a', '#ff7ad9', '#f2f2f2'],
  // Shoes
  shoeStyle: ['sneakers', 'boots', 'hightops', 'sandals'],
  shoes: [...SHOES, '#3f7bff', '#4fd65a', '#ffd23f', '#ff7ad9'],
  // Extras
  gloves: ['none', '#1f1f28', '#f2f2f2', '#d83a3a', '#3f7bff', '#5a3a22'],
  wristband: ['none', '#ff4b4b', '#3f7bff', '#ffd23f', '#4fd65a', '#f2f2f2'],
  belt: ['none', '#3a2a1a', '#1f1f28', '#d83a3a', '#f2f2f2'],
  necklace: ['none', '#ffd23f', '#dfe3ea', '#3fe0e0', '#ff7ad9'],
  outfit: ['none', 'ninja', 'knight', 'astronaut', 'robot', 'pirate', 'wizard', 'zombie', 'chef', 'suit', 'dino', 'hero', 'cyber', 'farmer', 'king', 'skeleton'],
};

export const COLOR_FIELDS = new Set(['skin', 'color', 'eyes', 'hair', 'highlight', 'cap', 'accent', 'pants', 'shoes', 'gloves', 'wristband', 'belt', 'necklace']);
const HEX = /^#[0-9a-f]{6}$/i;

// The look generated from a name, with any Wardrobe choices on top
// (unknown or invalid values are ignored).
export function resolveLook(name, custom) {
  const z = custom && typeof custom === 'object' ? { zskin: custom.zskin, zrag: custom.zrag } : {};
  const L = looksFor(name || 'player');
  if (custom && typeof custom === 'object') {
    for (const [k, opts] of Object.entries(LOOK_OPTIONS)) {
      const v = custom[k];
      if (opts.includes(v) || (COLOR_FIELDS.has(k) && typeof v === 'string' && HEX.test(v))) L[k] = v;
    }
  }
  if (z.zskin) L.zskin = z.zskin;
  if (z.zrag) L.zrag = z.zrag;
  return L;
}

export function looksFor(name) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const r = mulberry32(h);
  const pick = (a) => a[Math.floor(r() * a.length)];
  // The first picks keep the order they always had, so names keep their look.
  const L = {
    seed: h,
    skin: pick(SKINS),
    hair: pick(HAIRS),
    eyes: pick(EYES),
    pants: pick(PANTS),
    shoes: pick(SHOES),
    hairStyle: pick(STYLES),
    cap: pick(CAPS),
    shirt: r() < 0.6 ? 'hoodie' : 'tee',
    outfit: 'none',
    color: null,
  };
  Object.assign(L, {
    eyeStyle: r() < 0.7 ? 'round' : pick(['big', 'happy', 'sparkle', 'sleepy']),
    brows: 'thin',
    mouth: r() < 0.6 ? 'smile' : pick(['grin', 'smirk', 'open']),
    blush: 'on', freckles: r() < 0.15 ? 'on' : 'off', beard: 'none', highlight: 'none',
    pattern: r() < 0.65 ? 'plain' : pick(['stripes', 'star', 'number', 'lightning']),
    accent: '#ffffff', pantsStyle: 'jeans', shoeStyle: 'sneakers',
    gloves: 'none', wristband: 'none', belt: r() < 0.7 ? '#3a2a1a' : 'none', necklace: 'none',
  });
  return L;
}

// A player's face (front of the head plus hair layer) as a small image URL,
// for the HUD's player bar.
const faceCache = new Map();
export function faceIcon(name, look) {
  const key = `${name}|${look ? JSON.stringify(look) : ''}`;
  if (faceCache.has(key)) return faceCache.get(key);
  const L = resolveLook(name, look);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 16;
  const ctx = cv.getContext('2d');
  const paint = playerPainters(L, 0x3f7bff);
  paint.head('front', ctx, 16, 16);
  // The hat layer paints on its own canvas: helmet outfits clear it, which
  // must not wipe the face underneath.
  const hat = document.createElement('canvas');
  hat.width = hat.height = 16;
  paint.hat('front', hat.getContext('2d'), 16, 16);
  ctx.drawImage(hat, 0, 0);
  const url = cv.toDataURL();
  faceCache.set(key, url);
  return url;
}

// ------------------------------------------------------------- hair shapes
// Heights are in head texture pixels (16 per face, 2 per skin pixel).

const VOLUME_STYLES = new Set(['ponytail', 'bun', 'curly', 'afro', 'pigtails', 'mohawk', 'quiff', 'spiky', 'layered']);

function hairHeight(L, x, rand) {
  switch (L.hairStyle) {
    case 'fringe': return 5 + [0, 1, 2, 1][x % 4] + (x < 2 || x > 13 ? 2 : 0);
    case 'side': return x < 9 ? 6 + (x < 4 ? 1 : 0) : 4;
    case 'long': return x < 2 || x > 13 ? 14 : 5 + (x % 3 === 0 ? 1 : 0);
    case 'cap': return 6;
    case 'spiky': return 4 + (rand() < 0.4 ? 1 : 0);
    case 'buzz': return 2;
    case 'mohawk': return x >= 6 && x <= 9 ? 3 : 0;
    case 'bald': return 0;
    case 'emo': return x < 10 ? 10 + (x % 3 === 0 ? 1 : 0) : 4;
    case 'bob': return x < 2 || x > 13 ? 12 : 5;
    case 'quiff': return x < 2 || x > 13 ? 5 : 3;
    case 'layered': return x < 2 || x > 13 ? 9 : 4 + [1, 3, 2, 0, 2, 3, 1, 2][x % 8];
    case 'afro': return x < 2 || x > 13 ? 7 : 4;
    case 'curly': return 4 + ((x + 1) % 3 === 0 ? 2 : 1);
    case 'pigtails': return x < 2 || x > 13 ? 9 : 4 + (x % 4 === 0 ? 1 : 0);
    case 'ponytail': case 'bun': return x < 2 || x > 13 ? 6 : 3 + (x % 5 === 0 ? 1 : 0);
    default: return x < 2 || x > 13 ? 6 : 4;
  }
}
// [back half height, front half height] on the side faces; back face height.
function sideHair(L) {
  switch (L.hairStyle) {
    case 'long': return [16, 13, 16];
    case 'bob': return [13, 12, 13];
    case 'emo': return [12, 7, 12];
    case 'pigtails': return [12, 8, 12];
    case 'buzz': return [4, 2, 6];
    case 'mohawk': case 'bald': return [0, 0, 0];
    case 'afro': return [14, 8, 14];
    case 'curly': return [12, 6, 12];
    case 'layered': return [13, 9, 13];
    default: return [11, 5, 12];
  }
}

const hairCol = (L, x, y, rand) => {
  // Highlight: two streaks through the hair.
  if (L.highlight && L.highlight !== 'none' && (x % 7 === 2 || x % 7 === 3) && y % 5 !== 4) return L.highlight;
  return L.hair;
};
function paintHair(ctx, L, rand, x, y, f = 1) {
  const curly = L.hairStyle === 'curly' || L.hairStyle === 'afro';
  const k = curly ? (((x >> 1) + (y >> 1)) % 2 ? 0.85 : 1.08) : 1;
  const stub = L.hairStyle === 'buzz' ? (rand() < 0.35 ? 0.75 : 0.95) : 1;
  fill(ctx, x, y, 1, 1, hairCol(L, x, y, rand), f * k * stub * (1 + (rand() - 0.5) * 0.16));
}

// ------------------------------------------------------------- faces

const MOUTH = '#8a3f35';
function paintEyes(ctx, L) {
  const e = L.eyes, s = L.eyeStyle;
  const round = (wx, ix) => {
    fill(ctx, wx, 8, 2, 2, '#ffffff');
    fill(ctx, ix, 8, 2, 2, e);
    fill(ctx, ix, 8, 1, 1, blend(e, '#ffffff', 0.45));
    fill(ctx, ix + 1, 9, 1, 1, e, 0.6);
  };
  const closed = (x0) => { fill(ctx, x0, 9, 1, 1, '#2a1a20'); fill(ctx, x0 + 1, 8, 2, 1, '#2a1a20'); fill(ctx, x0 + 3, 9, 1, 1, '#2a1a20'); };
  // Our default eye: lash line on top, white, a 2x3 iris looking in toward
  // the nose with a dark pupil, a shine and a lighter lower edge.
  const lash = '#2a1a20';
  const expressive = (x0, ix, i) => {
    fill(ctx, x0, 6, 4, 1, lash);
    fill(ctx, i ? x0 + 3 : x0, 5, 1, 1, lash, 1.2);
    fill(ctx, x0, 7, 4, 3, '#ffffff');
    fill(ctx, ix, 7, 2, 3, e);
    fill(ctx, ix, 9, 2, 1, blend(e, '#ffffff', 0.3));
    fill(ctx, i ? ix : ix + 1, 8, 1, 1, '#140c18');
    fill(ctx, i ? ix + 1 : ix, 7, 1, 1, '#ffffff');
    fill(ctx, i ? x0 + 3 : x0, 9, 1, 1, '#e6e0ea');
  };
  const sides = [[2, 4, 2], [12, 10, 10]];   // [white x, iris x, eye block x0]
  for (const [i, [wx, ix, x0]] of sides.entries()) {
    if (s === 'happy' || (s === 'wink' && i === 1)) { closed(x0); continue; }
    if (s === 'round' || !s) { expressive(x0, ix, i); continue; }
    if (s === 'big' || s === 'sparkle') {
      fill(ctx, x0, 7, 4, 3, '#ffffff');
      fill(ctx, ix, 7, 2, 3, e);
      fill(ctx, ix, 7, 1, 1, '#ffffff');
      if (s === 'sparkle') { fill(ctx, ix + 1, 9, 1, 1, '#ffffff'); fill(ctx, i ? x0 : x0 + 3, 7, 1, 1, blend(e, '#ffffff', 0.6)); }
      else fill(ctx, ix + 1, 9, 1, 1, e, 0.6);
      continue;
    }
    round(wx, ix);
    if (s === 'sleepy') fill(ctx, x0, 8, 4, 1, L.skin, 0.8);
    if (s === 'angry') fill(ctx, i ? x0 : x0 + 2, 8, 2, 1, L.skin, 0.85);
  }
}

function paintBrows(ctx, L) {
  const c = L.hair, b = L.eyeStyle === 'angry' && L.brows === 'thin' ? 'angry' : L.brows;
  if (b === 'none') return;
  const up = L.eyeStyle === 'round' || !L.eyeStyle ? 2 : 0;
  if (b === 'thick') { fill(ctx, 2, 5 - up, 4, 2, c, 0.75); fill(ctx, 10, 5 - up, 4, 2, c, 0.75); return; }
  if (b === 'angry') {
    fill(ctx, 2, 5 - up, 2, 1, c, 0.7); fill(ctx, 4, 6 - up, 2, 1, c, 0.7);
    fill(ctx, 12, 5 - up, 2, 1, c, 0.7); fill(ctx, 10, 6 - up, 2, 1, c, 0.7);
    return;
  }
  // Thin brows with a little arch.
  fill(ctx, 2, 6 - up, 4, 1, c, 0.75); fill(ctx, 10, 6 - up, 4, 1, c, 0.75);
  if (up) { fill(ctx, 1, 6 - up + 1, 1, 1, c, 0.8); fill(ctx, 14, 6 - up + 1, 1, 1, c, 0.8); }
}

function paintMouth(ctx, L) {
  switch (L.mouth) {
    case 'grin': case 'braces':
      fill(ctx, 5, 11, 6, 2, '#ffffff');
      fill(ctx, 4, 11, 1, 1, MOUTH); fill(ctx, 11, 11, 1, 1, MOUTH);
      fill(ctx, 5, 13, 6, 1, MOUTH, 0.9);
      if (L.mouth === 'braces') for (let x = 5; x < 11; x += 2) fill(ctx, x, 11, 1, 1, '#9aa3b4');
      return;
    case 'open':
      fill(ctx, 6, 11, 4, 3, '#5a1f24'); fill(ctx, 7, 13, 2, 1, '#ff7a8a'); fill(ctx, 6, 11, 4, 1, '#ffffff', 0.95); return;
    case 'flat': fill(ctx, 6, 12, 4, 1, MOUTH); return;
    case 'tongue':
      fill(ctx, 6, 12, 4, 1, MOUTH); fill(ctx, 5, 11, 1, 1, MOUTH); fill(ctx, 10, 11, 1, 1, MOUTH);
      fill(ctx, 8, 13, 2, 2, '#ff6f86'); fill(ctx, 8, 14, 2, 1, '#e0506a'); return;
    case 'smirk': fill(ctx, 6, 12, 4, 1, MOUTH); fill(ctx, 10, 11, 1, 1, MOUTH); return;
    default:
      fill(ctx, 6, 12, 4, 1, MOUTH); fill(ctx, 5, 11, 1, 1, MOUTH); fill(ctx, 10, 11, 1, 1, MOUTH);
  }
}

function paintBeard(ctx, L, rand, face = 'front', W = 16) {
  const b = L.beard, c = L.hair;
  if (!b || b === 'none') return;
  if (face !== 'front') {
    // Sideburns / beard on the side faces (front half only).
    if (b !== 'full' && b !== 'stubble') return;
    const front = face === 'left' ? [0, 8] : [8, 16];
    for (let y = 9; y < 16; y++) for (let x = front[0]; x < front[1]; x++) {
      if (b === 'stubble' && rand() > 0.45) continue;
      fill(ctx, x, y, 1, 1, b === 'stubble' ? blend(c, L.skin, 0.55) : c, b === 'stubble' ? 0.95 : 0.9 + (rand() - 0.5) * 0.15);
    }
    return;
  }
  const mouthRow = (y, x) => y >= 11 && y <= 12 && x >= 5 && x <= 10;
  if (b === 'stubble') {
    const soft = blend(c, L.skin, 0.55);
    for (let y = 11; y < 16; y++) for (let x = 1; x < W - 1; x++) if (!mouthRow(y, x) && rand() < 0.45) fill(ctx, x, y, 1, 1, soft, 0.95);
    return;
  }
  if (b === 'mustache' || b === 'goatee') {
    fill(ctx, 5, 11, 6, 1, c, 0.9); fill(ctx, 4, 12, 1, 1, c, 0.9); fill(ctx, 11, 12, 1, 1, c, 0.9);
    if (b === 'goatee') { fill(ctx, 6, 13, 4, 3, c, 0.9); fill(ctx, 7, 15, 2, 1, c, 0.8); }
    return;
  }
  // Full beard: jaw and chin, mouth stays visible.
  for (let y = 10; y < 16; y++) for (let x = 0; x < W; x++) {
    if (y < 12 && x > 2 && x < 13) continue;
    if (mouthRow(y, x) && y === 12 && x >= 6 && x <= 9) continue;
    fill(ctx, x, y, 1, 1, c, 0.92 + (rand() - 0.5) * 0.16);
  }
  fill(ctx, 5, 11, 6, 1, c, 0.85);
}

function paintFace(ctx, L, rand, { brows = true } = {}) {
  paintEyes(ctx, L);
  if (brows) paintBrows(ctx, L);
  fill(ctx, 7, 10, 2, 2, L.skin, 0.86);
  paintMouth(ctx, L);
  if (L.blush !== 'off') {
    ctx.fillStyle = 'rgba(255,110,130,0.35)';
    ctx.fillRect(2, 10, 2, 2);
    ctx.fillRect(12, 10, 2, 2);
  }
  if (L.freckles === 'on') for (const [x, y] of [[2, 10], [4, 11], [3, 12], [11, 10], [13, 11], [12, 12]]) fill(ctx, x, y, 1, 1, L.skin, 0.62);
  paintBeard(ctx, L, rand);
}

// ------------------------------------------------------------- clothes

// Little 8x8 icons for shirt patterns ('#' = accent).
const ICONS = {
  star: ['...##...', '...##...', '########', '.######.', '..####..', '.##..##.', '##....##', '........'],
  heart: ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...', '........'],
  lightning: ['....###.', '...###..', '..###...', '.######.', '...###..', '..###...', '.##.....', '#.......'],
};
const DIGITS = ['###,#.#,#.#,#.#,###', '.#.,##.,.#.,.#.,###', '###,..#,###,#..,###', '###,..#,###,..#,###', '#.#,#.#,###,..#,..#', '###,#..,###,..#,###', '###,#..,###,#.#,###', '###,..#,.#.,#..,#..', '###,#.#,###,#.#,###', '###,#.#,###,..#,###'].map((d) => d.split(','));

function paintIcon(ctx, rows, x0, y0, c) {
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '#') fill(ctx, x0 + x, y0 + y, 1, 1, c); });
}

// Pattern over a shirt face (body faces and sleeves).
function paintPattern(ctx, L, face, W, H, part, sleeveEnd = H) {
  const a = L.accent;
  switch (L.pattern) {
    case 'stripes': for (let y = 2; y < sleeveEnd - 3; y += 5) fill(ctx, 0, y, W, 2, a, 0.95); break;
    case 'checker': for (let y = 0; y < sleeveEnd - 3; y += 2) for (let x = (y / 2) % 2 ? 2 : 0; x < W; x += 4) fill(ctx, x, y, 2, 2, a, 0.9); break;
    case 'flame':
      for (let x = 0; x < W; x++) {
        const h = 4 + ((x * 7 + 3) % 5) + (x % 3 === 0 ? 3 : 0);
        for (let y = sleeveEnd - 3 - h; y < sleeveEnd - 3; y++) fill(ctx, x, y, 1, 1, y < sleeveEnd - 3 - h / 2 ? '#ffd23f' : a === '#ffffff' ? '#ff8a2a' : a);
      }
      break;
    default:
      if (part !== 'body' || (face !== 'front' && face !== 'back')) return;
      if (ICONS[L.pattern] && face === 'front') paintIcon(ctx, ICONS[L.pattern], 4, 7, a);
      if (L.pattern === 'number') {
        const n = (L.seed % 98) + 1;
        const ds = String(n).split('').map(Number);
        const x0 = face === 'back' ? (ds.length > 1 ? 4 : 6) : (ds.length > 1 ? 4 : 6);
        ds.forEach((d, i) => paintIcon(ctx, DIGITS[d], x0 + i * 4, face === 'back' ? 5 : 8, a));
      }
  }
}

function basePainters(L, teamHex) {
  const rand = mulberry32(L.seed);
  const team = rgb(teamHex);
  const capped = L.hairStyle === 'cap';
  const top = L.shirt ?? 'tee';
  const sleeve = { tee: 8, polo: 8, tank: 0, overalls: 8, hoodie: 16, jacket: 18, sweater: 18 }[top] ?? 16;
  const [backH, frontH, backFace] = sideHair(L);
  return {
    head(face, ctx, W, H) {
      speckle(ctx, W, H, L.skin, rand, 0.06, 0.05);
      if (face === 'top') {
        if (L.hairStyle === 'bald') return;
        if (L.hairStyle === 'mohawk') { for (let y = 0; y < H; y++) for (let x = 6; x < 10; x++) paintHair(ctx, L, rand, x, y); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x < 6 || x > 9) && rand() < 0.25) fill(ctx, x, y, 1, 1, L.hair, 0.8); return; }
        if (capped) return speckle(ctx, W, H, L.cap, rand, 0.16, 0);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) paintHair(ctx, L, rand, x, y);
        return;
      }
      if (face === 'bottom') { fill(ctx, 0, 0, W, H, L.skin, 0.88); if (L.beard === 'full') speckle(ctx, W, 6, L.hair, rand, 0.15, 0); return; }
      if (face === 'back') {
        for (let y = 0; y < backFace; y++) for (let x = 0; x < W; x++) paintHair(ctx, L, rand, x, y, x % 3 === 0 ? 0.9 : 1);
        if (L.hairStyle === 'mohawk') for (let y = 0; y < 10; y++) for (let x = 6; x < 10; x++) paintHair(ctx, L, rand, x, y);
        if (capped) speckle(ctx, W, 6, L.cap, rand, 0.1, 0);
        return;
      }
      if (face === 'right' || face === 'left') {
        const backFirst = face === 'right';
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const back = backFirst ? x < 8 : x >= 8;
          if (y < (back ? backH : frontH)) paintHair(ctx, L, rand, x, y);
        }
        fill(ctx, backFirst ? 8 : 6, 8, 2, 3, L.skin, 0.84);
        if (capped) speckle(ctx, W, 6, L.cap, rand, 0.1, 0);
        paintBeard(ctx, L, rand, face, W);
        return;
      }
      // Front.
      for (let x = 0; x < W; x++) {
        const hh = hairHeight(L, x, rand);
        for (let y = 0; y < hh; y++) paintHair(ctx, L, rand, x, y, y === hh - 1 ? 0.82 : 1);
      }
      if (capped) speckle(ctx, W, 5, L.cap, rand, 0.1, 0);
      paintFace(ctx, L, rand, { brows: L.hairStyle !== 'fringe' && L.hairStyle !== 'emo' });
      if (L.hairStyle === 'emo') for (let y = 0; y < 11; y++) for (let x = 0; x < 9; x++) if (y < 10 - (x > 6 ? 2 : 0)) paintHair(ctx, L, rand, x, y);
    },
    hat(face, ctx, W, H) {
      if (capped) {
        if (face === 'top') { speckle(ctx, W, H, L.cap, rand, 0.1, 0); fill(ctx, 6, 6, 4, 4, L.cap, 1.2); }
        else if (face !== 'bottom') {
          speckle(ctx, W, 5, L.cap, rand, 0.1, 0);
          if (face === 'front') fill(ctx, 0, 5, W, 2, L.cap, 0.7);
        }
        return;
      }
      const st = L.hairStyle;
      if (st === 'bald' || st === 'buzz' || st === 'mohawk') return;
      if (face === 'top') { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) paintHair(ctx, L, rand, x, y, 1.05); return; }
      if (face === 'bottom') return;
      const long = st === 'long' || st === 'bob' || st === 'afro';
      const rows = face === 'front' ? (st === 'emo' ? 0 : st === 'quiff' ? 1 : 3) : face === 'back' ? (long ? 15 : 10) : 6;
      for (let x = 0; x < W; x++) {
        let hh = rows - (rand() < 0.35 ? 1 : 0);
        if (st === 'spiky' && face === 'front') hh = x % 4 < 2 ? 3 : 1;
        if (st === 'curly' && face !== 'top') hh = rows + ((x >> 1) % 2);
        for (let y = 0; y < hh; y++) paintHair(ctx, L, rand, x, y, 1.05);
      }
    },
    body(face, ctx, W, H) {
      if (face === 'bottom') return speckle(ctx, W, H, top === 'overalls' ? L.pants : L.pants, rand, 0.08, 0);
      speckle(ctx, W, H, team, rand, 0.07, 0.1);
      if (top === 'sweater') for (let y = 0; y < H; y += 2) for (let x = y % 4 ? 0 : 1; x < W; x += 2) fill(ctx, x, y, 1, 1, team, 0.9);
      if (face === 'top') {
        if (top === 'tank') { fill(ctx, 0, 0, W, H, L.skin, 0.95); fill(ctx, 3, 0, 2, H, team); fill(ctx, 11, 0, 2, H, team); return; }
        fill(ctx, 5, 2, 6, 4, L.skin, 0.9);
        if (top === 'overalls') { fill(ctx, 3, 0, 2, H, L.pants); fill(ctx, 11, 0, 2, H, L.pants); }
        return;
      }
      if (face !== 'top') fill(ctx, 0, H - 3, W, 3, team, top === 'sweater' ? 0.7 : 0.76);
      paintPattern(ctx, L, face, W, H, 'body');
      if (face === 'front') {
        fill(ctx, 6, 0, 4, 2, L.skin); fill(ctx, 7, 2, 2, 1, L.skin);
        if (top === 'hoodie') {
          fill(ctx, 5, 1, 1, 8, '#f4f4f8'); fill(ctx, 10, 1, 1, 8, '#f4f4f8');
          fill(ctx, 5, 9, 1, 1, '#c9c9d4'); fill(ctx, 10, 9, 1, 1, '#c9c9d4');
          fill(ctx, 3, 14, 10, 6, team, 0.84);
          fill(ctx, 3, 14, 10, 1, team, 0.7);
          fill(ctx, 3, 15, 1, 5, team, 0.74); fill(ctx, 12, 15, 1, 5, team, 0.74);
        } else if (top === 'tee' && L.pattern === 'plain') {
          // Collar seam and a chest pocket.
          fill(ctx, 5, 2, 6, 1, team, 0.82);
          fill(ctx, 9, 6, 4, 4, team, 0.9); fill(ctx, 9, 6, 4, 1, team, 0.72);
          fill(ctx, 9, 7, 1, 3, team, 0.8); fill(ctx, 12, 7, 1, 3, team, 0.8); fill(ctx, 9, 10, 4, 1, team, 0.78);
          fill(ctx, 0, H - 7, W, 1, team, 0.9);
        } else if (top === 'jacket') {
          // Open jacket over an accent shirt.
          speckle(ctx, 6, H - 3, L.accent, rand, 0.05, 0);
          ctx.save(); ctx.translate(5, 0); speckle(ctx, 6, H - 3, L.accent, rand, 0.05, 0); ctx.restore();
          fill(ctx, 4, 0, 1, H, team, 0.62); fill(ctx, 11, 0, 1, H, team, 0.62);
          fill(ctx, 3, 0, 2, 3, team, 1.15); fill(ctx, 11, 0, 2, 3, team, 1.15);
          fill(ctx, 6, 0, 4, 2, L.skin);
          fill(ctx, 1, 12, 2, 1, team, 0.6); fill(ctx, 13, 12, 2, 1, team, 0.6);
        } else if (top === 'tank') {
          fill(ctx, 0, 0, 3, 5, L.skin); fill(ctx, 13, 0, 3, 5, L.skin); fill(ctx, 5, 0, 6, 4, L.skin); fill(ctx, 6, 4, 4, 1, L.skin);
        } else if (top === 'polo') {
          fill(ctx, 4, 0, 3, 2, L.accent); fill(ctx, 9, 0, 3, 2, L.accent); fill(ctx, 7, 2, 2, 4, team, 0.8);
          fill(ctx, 7, 3, 1, 1, '#f4f4f8'); fill(ctx, 7, 5, 1, 1, '#f4f4f8');
          fill(ctx, 10, 7, 3, 3, team, 0.86); fill(ctx, 10, 7, 3, 1, team, 0.72);
        } else if (top === 'sweater') {
          fill(ctx, 5, 0, 6, 1, L.accent); fill(ctx, 0, H - 3, W, 3, L.accent, 0.9);
        } else if (top === 'overalls') {
          speckle(ctx, W, H, team, rand, 0.07, 0.1);
          paintPattern(ctx, L, face, W, H, 'body');
          for (let y = 8; y < H; y++) for (let x = 3; x < 13; x++) fill(ctx, x, y, 1, 1, L.pants, 1 + (rand() - 0.5) * 0.08);
          fill(ctx, 3, 0, 2, 8, L.pants); fill(ctx, 11, 0, 2, 8, L.pants);
          fill(ctx, 3, 8, 1, 1, '#ffd23f'); fill(ctx, 12, 8, 1, 1, '#ffd23f');
          fill(ctx, 6, 11, 4, 3, L.pants, 0.82);
          fill(ctx, 6, 0, 4, 2, L.skin);
        }
      }
      if (face === 'back') {
        if (top === 'hoodie') { fill(ctx, 3, 0, 10, 6, team, 0.82); fill(ctx, 3, 6, 10, 1, team, 0.66); }
        if (top === 'tank') { fill(ctx, 0, 0, 3, 4, L.skin); fill(ctx, 13, 0, 3, 4, L.skin); fill(ctx, 5, 0, 6, 2, L.skin); }
        if (top === 'overalls') { for (let y = 10; y < H; y++) for (let x = 3; x < 13; x++) fill(ctx, x, y, 1, 1, L.pants); for (let y = 0; y < 10; y++) { fill(ctx, 3 + Math.floor(y / 2), y, 2, 1, L.pants); fill(ctx, 11 - Math.floor(y / 2), y, 2, 1, L.pants); } }
        if (top === 'jacket') fill(ctx, 0, 0, W, 2, team, 1.12);
      }
      if ((face === 'left' || face === 'right') && top === 'overalls') for (let y = 12; y < H; y++) fill(ctx, 0, y, W, 1, L.pants);
      // Extras.
      if (L.belt && L.belt !== 'none' && top !== 'overalls') {
        fill(ctx, 0, H - 5, W, 2, L.belt);
        fill(ctx, 0, H - 5, W, 1, L.belt, 1.15);
        if (face === 'front') { fill(ctx, 6, H - 5, 4, 2, '#c9ced8'); fill(ctx, 7, H - 5, 2, 1, L.belt, 0.7); fill(ctx, 6, H - 5, 1, 1, '#f4f6fa'); fill(ctx, 2, H - 5, 1, 2, L.belt, 0.7); fill(ctx, 13, H - 5, 1, 2, L.belt, 0.7); }
      }
      if (face === 'front' && L.necklace && L.necklace !== 'none') {
        for (let i = 0; i < 4; i++) { fill(ctx, 4 + i, i, 1, 1, L.necklace); fill(ctx, 11 - i, i, 1, 1, L.necklace); }
        fill(ctx, 7, 4, 2, 2, L.necklace, 1.15); fill(ctx, 7, 4, 1, 1, '#ffffff', 0.9);
      }
    },
    jacket(face, ctx, W) {
      // The hood bunched up behind the neck; a collar on jackets.
      if (top === 'hoodie') {
        if (face === 'back') { speckle(ctx, W, 5, team, rand, 0.08, 0); fill(ctx, 0, 4, W, 1, team, 0.7); }
        if (face === 'top') fill(ctx, 0, 6, W, 2, team, 0.86);
      }
      if (top === 'jacket' && (face === 'back' || face === 'left' || face === 'right')) fill(ctx, 0, 0, W, 2, team, 1.1);
    },
    arm(face, ctx, W, H, side) {
      if (face === 'bottom') return speckle(ctx, W, H, L.gloves !== 'none' && L.gloves ? L.gloves : L.skin, rand, 0.06, 0);
      speckle(ctx, W, H, team, rand, 0.07, 0.08);
      if (top === 'sweater') for (let y = 0; y < H; y += 2) for (let x = y % 4 ? 0 : 1; x < W; x += 2) fill(ctx, x, y, 1, 1, team, 0.9);
      if (face === 'top') { if (sleeve === 0) speckle(ctx, W, W, L.skin, rand, 0.06, 0); return; }
      if (sleeve < H) {
        if (sleeve > 0) {
          paintPattern(ctx, L, face, W, H, 'arm', sleeve + 2);
          fill(ctx, 0, sleeve - 2, W, 2, top === 'sweater' || top === 'polo' ? L.accent : team, top === 'sweater' || top === 'polo' ? 0.95 : 0.72);
        }
        for (let y = sleeve; y < H; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, L.skin, (1 + (rand() - 0.5) * 0.06) * (y === H - 1 ? 0.86 : 1));
      }
      if (top === 'hoodie' && face === (side === 'R' ? 'left' : 'right')) fill(ctx, 0, 0, W, 16, team, 0.88);
      if (L.wristband && L.wristband !== 'none') fill(ctx, 0, 17, W, 2, L.wristband);
      if (L.gloves && L.gloves !== 'none') { fill(ctx, 0, 19, W, H - 19, L.gloves); fill(ctx, 0, 19, W, 1, L.gloves, 1.15); }
    },
    leg(face, ctx, W, H) {
      const ps = L.pantsStyle ?? 'jeans', ss = L.shoeStyle ?? 'sneakers';
      if (face === 'bottom') return fill(ctx, 0, 0, W, H, ss === 'sandals' ? '#8a5a32' : '#cfcfd6');
      speckle(ctx, W, H, L.pants, rand, 0.08, 0.06);
      if (face === 'top') return;
      const pantsEnd = ps === 'shorts' ? 10 : ps === 'skirt' ? 6 : 20;
      if (ps === 'jeans') {
        fill(ctx, 0, 9, W, 1, L.pants, 0.9);
        if (face === 'left' || face === 'right') fill(ctx, 3, 0, 1, 20, L.pants, 1.15);
        fill(ctx, 1, 10, W - 2, 2, L.pants, 1.12);
        if (face === 'front') { fill(ctx, 1, 0, W - 2, 1, L.pants, 0.82); fill(ctx, 1, 1, 1, 3, L.pants, 0.86); fill(ctx, 2, 4, 3, 1, L.pants, 0.86); fill(ctx, 2, 18, W - 4, 1, L.pants, 0.86); }
      }
      if (ps === 'cargo') { fill(ctx, 0, 9, W, 1, L.pants, 0.9); if (face === 'left' || face === 'right') { fill(ctx, 1, 9, 6, 5, L.pants, 0.82); fill(ctx, 1, 9, 6, 1, L.pants, 0.7); } }
      if (ps === 'joggers') { fill(ctx, 0, 17, W, 3, L.pants, 0.75); if (face === 'left' || face === 'right') fill(ctx, 3, 0, 2, 17, L.accent ?? '#ffffff', 0.95); }
      if (ps === 'shorts') { fill(ctx, 0, 8, W, 2, L.pants, 0.8); }
      if (pantsEnd < 20) for (let y = pantsEnd; y < 20; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, L.skin, 1 + (rand() - 0.5) * 0.06);
      // Shoes.
      if (ss === 'boots') {
        for (let y = 13; y < H; y++) fill(ctx, 0, y, W, 1, L.shoes, y === 13 ? 1.15 : 1);
        fill(ctx, 0, H - 1, W, 1, '#2a1a10');
        if (face === 'front') for (let y = 15; y < 21; y += 2) fill(ctx, 2, y, 4, 1, L.shoes, 0.7);
      } else if (ss === 'hightops') {
        for (let y = 16; y < H; y++) fill(ctx, 0, y, W, 1, L.shoes, y === 16 ? 1.12 : 1);
        fill(ctx, 0, H - 2, W, 2, '#f4f4f8');
        if (face === 'left' || face === 'right') fill(ctx, 1, 18, 6, 1, L.accent ?? '#ffffff');
        if (face === 'front') { fill(ctx, 1, 21, 6, 1, '#f4f4f8'); fill(ctx, 3, 17, 2, 3, '#f4f4f8', 0.95); }
      } else if (ss === 'sandals') {
        for (let y = 20; y < H - 1; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, L.skin, 0.96);
        fill(ctx, 0, 21, W, 1, L.shoes); if (face === 'front') fill(ctx, 3, 20, 2, 2, L.shoes);
        fill(ctx, 0, H - 1, W, 1, '#8a5a32');
      } else {
        for (let y = 20; y < H; y++) fill(ctx, 0, y, W, 1, L.shoes, y === 20 ? 1.1 : 1);
        fill(ctx, 0, H - 1, W, 1, '#e9e9ee');
        if (face === 'front') { fill(ctx, 2, 20, 1, 1, '#f4f4f8'); fill(ctx, 5, 20, 1, 1, '#f4f4f8'); }
      }
    },
  };
}

// ------------------------------------------------------------- 3D hair, skirt, eyelids

// Hair pieces that need volume, as boxes in skin pixels relative to the
// head group (head spans x -4..4, y 0..8, z -4..4; the face is at z -4).
function hairPieces(L) {
  switch (L.hairStyle) {
    case 'ponytail': return [[2.4, 2.2, 2.4, 0, 6.2, 4.6, 0.25], [2, 6, 2, 0, 3.4, 5.2, 0.35, 'tie']];
    case 'bun': return [[4, 3, 3.4, 0, 8.6, 2.4, 0], [4.2, 0.8, 3.6, 0, 7.4, 2.4, 0, 'tie']];
    case 'afro': return [[11, 3.4, 11, 0, 9.2, 0.4], [11, 8, 3, 0, 4.6, 5], [2.2, 7, 8.5, 5.3, 4.6, 0.6], [2.2, 7, 8.5, -5.3, 4.6, 0.6]];
    case 'curly': return [[9.2, 1.8, 9.2, 0, 8.7, 0.2], [9.2, 5, 1.4, 0, 5.5, 4.6]];
    case 'pigtails': return [[2.2, 5.5, 2.2, 5.1, 3.6, 1.2, 0, 'side'], [2.2, 5.5, 2.2, -5.1, 3.6, 1.2, 0, 'side'], [1.2, 1, 1.2, 4.6, 6.4, 1.2, 0, 'tie'], [1.2, 1, 1.2, -4.6, 6.4, 1.2, 0, 'tie']];
    case 'mohawk': return [[2, 3.2, 8.6, 0, 9.6, 0.3]];
    case 'quiff': return [[6.8, 2.2, 4.6, 0, 8.7, -1.6, -0.32]];
    case 'layered': return [[9, 1.4, 9, 0, 8.6, 0.2], [8.4, 1.6, 2.2, 0, 7.4, -3.6, -0.2], [9, 5, 1.2, 0, 5.2, 4.6]];
    case 'spiky': return [[1.6, 2, 1.6, -2.4, 8.9, -1.6, -0.3], [1.6, 2.4, 1.6, 0.4, 9.1, -0.8, -0.2], [1.6, 2, 1.6, 2.6, 8.9, 0.4, 0.2], [1.6, 2.2, 1.6, -1, 8.9, 2, 0.35]];
    default: return [];
  }
}

// Outfits that cover the head (no hair pieces / eyelids on these).
const HELMET_OUTFITS = new Set(['ninja', 'knight', 'astronaut', 'robot', 'skeleton', 'zombie']);
const OPEN_FACE_OUTFITS = new Set(['none', 'farmer', 'chef', 'suit', 'pirate', 'wizard', 'king', 'dino']);

// Outfits paint over the base skin. Each is (part, face, ctx, W, H, side, L, rand, team).
// Parts: head, hat, body, jacket, arm, leg. Faces as in FACES.
const dots = (ctx, W, H, c, rand, n) => { for (let i = 0; i < n; i++) fill(ctx, Math.floor(rand() * W), Math.floor(rand() * H), 1, 1, c); };
const OUTFITS = {
  ninja(part, face, ctx, W, H, side, L, rand) {
    const cloth = '#23232c', belt = '#d8323a';
    if (part === 'head') {
      if (face === 'front') { speckle(ctx, W, 7, cloth, rand, 0.1, 0); speckle(ctx, W, 5, cloth, rand, 0.1, 0); fill(ctx, 0, 11, W, 5, cloth); fill(ctx, 0, 6, W, 1, belt); }
      else if (face !== 'bottom') speckle(ctx, W, H, cloth, rand, 0.1, 0);
      if (face === 'back') { fill(ctx, 0, 6, W, 1, belt); fill(ctx, 6, 7, 2, 5, belt); }
      if (face === 'right' || face === 'left') fill(ctx, 0, 6, W, 1, belt);
    }
    if (part === 'hat') ctx.clearRect(0, 0, W, H);
    if (part === 'body' || part === 'arm' || part === 'leg') { speckle(ctx, W, H, cloth, rand, 0.12, 0.1); }
    if (part === 'body' && face !== 'top' && face !== 'bottom') fill(ctx, 0, 18, W, 2, belt);
    if (part === 'arm' && face !== 'top') fill(ctx, 0, 18, W, 6, '#3a3a46');
  },
  knight(part, face, ctx, W, H, side, L, rand) {
    const metal = '#c3c9d4';
    if (part === 'head' && face !== 'bottom') {
      speckle(ctx, W, H, metal, rand, 0.1, 0.1);
      if (face === 'front') { fill(ctx, 2, 7, 12, 2, '#1d1d24'); fill(ctx, 7, 9, 2, 5, '#9aa0ab'); }
      if (face === 'top') fill(ctx, 7, 0, 2, H, '#d8323a');
    }
    if (part === 'hat') ctx.clearRect(0, 0, W, H);
    if (part === 'body' || part === 'arm' || part === 'leg') {
      speckle(ctx, W, H, metal, rand, 0.1, 0.12);
      for (let y = 5; y < H; y += 6) fill(ctx, 0, y, W, 1, '#7d8492');
    }
    if (part === 'body' && face === 'front') { fill(ctx, 5, 4, 6, 8, '#d8323a'); fill(ctx, 7, 5, 2, 6, '#ffd23f'); fill(ctx, 6, 7, 4, 1, '#ffd23f'); }
  },
  astronaut(part, face, ctx, W, H, side, L, rand) {
    const suit = '#f1f3f8';
    if (part === 'head' && face !== 'bottom') {
      speckle(ctx, W, H, suit, rand, 0.06, 0.05);
      if (face === 'front') { fill(ctx, 2, 4, 12, 9, '#1b2a55'); fill(ctx, 3, 5, 3, 2, '#7fb8ff'); fill(ctx, 4, 7, 1, 1, '#ffffff'); }
    }
    if (part === 'hat') ctx.clearRect(0, 0, W, H);
    if (part === 'body' || part === 'arm' || part === 'leg') speckle(ctx, W, H, suit, rand, 0.06, 0.12);
    if (part === 'body' && face === 'front') { fill(ctx, 4, 6, 8, 6, '#d6dae4'); fill(ctx, 5, 7, 2, 2, '#e8323a'); fill(ctx, 8, 7, 2, 2, '#3f7bff'); fill(ctx, 5, 10, 5, 1, '#4fd65a'); }
    if ((part === 'arm' || part === 'leg') && face !== 'top' && face !== 'bottom') fill(ctx, 0, 14, W, 2, '#ff8a2a');
  },
  robot(part, face, ctx, W, H, side, L, rand) {
    const metal = '#9aa3b4';
    if (part === 'head' && face !== 'bottom') {
      speckle(ctx, W, H, metal, rand, 0.08, 0.1);
      if (face === 'front') { fill(ctx, 2, 6, 5, 3, '#1d1d24'); fill(ctx, 9, 6, 5, 3, '#1d1d24'); fill(ctx, 3, 7, 3, 1, '#3fe0e0'); fill(ctx, 10, 7, 3, 1, '#3fe0e0'); fill(ctx, 4, 11, 8, 2, '#1d1d24'); for (let x = 4; x < 12; x += 2) fill(ctx, x, 11, 1, 2, '#c9ccd6'); }
      if (face === 'top') { fill(ctx, 7, 7, 2, 2, '#e8323a'); }
    }
    if (part === 'hat') ctx.clearRect(0, 0, W, H);
    if (part === 'body' || part === 'arm' || part === 'leg') { speckle(ctx, W, H, metal, rand, 0.08, 0.15); dots(ctx, W, H, '#6c7484', rand, 6); }
    if (part === 'body' && face === 'front') { fill(ctx, 4, 4, 8, 8, '#2a2f3a'); fill(ctx, 5, 5, 2, 2, '#4fd65a'); fill(ctx, 9, 5, 2, 2, '#ffd23f'); fill(ctx, 5, 9, 6, 2, '#3fe0e0'); }
  },
  pirate(part, face, ctx, W, H, side, L, rand) {
    if (part === 'head') {
      if (face === 'top') speckle(ctx, W, H, '#c8282a', rand, 0.1, 0);
      if (face !== 'top' && face !== 'bottom') { speckle(ctx, W, 4, '#c8282a', rand, 0.1, 0); for (let x = 0; x < W; x += 3) fill(ctx, x, 1, 1, 1, '#ffffff'); }
      if (face === 'front') { fill(ctx, 10, 7, 5, 4, '#1d1d24'); fill(ctx, 0, 6, W, 1, '#1d1d24'); }
      if (face === 'back') fill(ctx, 6, 4, 4, 4, '#c8282a');
    }
    if (part === 'body' && face !== 'top' && face !== 'bottom') {
      for (let y = 0; y < H; y++) fill(ctx, 0, y, W, 1, Math.floor(y / 2) % 2 ? '#f2f2f2' : '#2a2f4a');
      fill(ctx, 0, 17, W, 2, '#5a3a22'); if (face === 'front') fill(ctx, 6, 17, 4, 2, '#ffd23f');
    }
    if (part === 'arm' && face !== 'top' && face !== 'bottom') for (let y = 0; y < 16; y++) fill(ctx, 0, y, W, 1, Math.floor(y / 2) % 2 ? '#f2f2f2' : '#2a2f4a');
    if (part === 'leg' && face !== 'top') { speckle(ctx, W, 16, '#3a2a1a', rand, 0.1, 0); fill(ctx, 0, 16, W, 8, '#1d1d24'); }
  },
  wizard(part, face, ctx, W, H, side, L, rand) {
    const robe = '#5a2fa0';
    if (part === 'head' && face === 'front') { fill(ctx, 3, 11, 10, 5, '#efefef'); fill(ctx, 4, 10, 8, 1, '#efefef'); fill(ctx, 6, 12, 4, 1, '#8a3f35'); }
    if (part === 'body' || part === 'arm' || part === 'leg') {
      speckle(ctx, W, H, robe, rand, 0.1, 0.1);
      dots(ctx, W, H, '#ffd23f', rand, part === 'body' ? 6 : 3);
    }
    if (part === 'body' && face === 'front') { fill(ctx, 5, 0, 6, 8, '#efefef'); fill(ctx, 0, 17, W, 2, '#ffd23f'); }
    if (part === 'arm' && face !== 'top' && face !== 'bottom') { for (let y = 18; y < H; y++) fill(ctx, 0, y, W, 1, L.skin); fill(ctx, 0, 15, W, 3, '#ffd23f'); }
  },
  zombie(part, face, ctx, W, H, side, L, rand) {
    const skin = L.zskin ?? '#6fae4a', rag = L.zrag ?? '#7a5a3a';
    if (part === 'head' && face !== 'bottom') {
      speckle(ctx, W, H, skin, rand, 0.16, 0.05);
      dots(ctx, W, H, '#4f8a32', rand, 10);
      if (face === 'front') { fill(ctx, 3, 7, 3, 3, '#1d1d24'); fill(ctx, 10, 7, 3, 3, '#1d1d24'); fill(ctx, 4, 8, 1, 1, '#e8323a'); fill(ctx, 11, 8, 1, 1, '#e8323a'); fill(ctx, 5, 12, 6, 2, '#2a3a1a'); fill(ctx, 6, 12, 1, 1, '#f4f4f8'); fill(ctx, 9, 12, 1, 1, '#f4f4f8'); }
      if (face === 'top') dots(ctx, W, H, '#3a5a24', rand, 14);
    }
    if (part === 'hat') ctx.clearRect(0, 0, W, H);
    if (part === 'body') { speckle(ctx, W, H, rag, rand, 0.2, 0.1); if (face === 'front') { fill(ctx, 3, 15, 4, 6, skin); fill(ctx, 10, 4, 3, 4, skin); } }
    if (part === 'arm') { speckle(ctx, W, H, skin, rand, 0.16, 0.05); if (face !== 'top') speckle(ctx, W, 8, rag, rand, 0.2, 0); }
    if (part === 'leg') { speckle(ctx, W, H, '#4a3a2a', rand, 0.2, 0.05); if (face !== 'top') { fill(ctx, 0, 18, W, 6, skin); } }
  },
  skeleton(part, face, ctx, W, H, side, L, rand) {
    const bone = '#e8e4d8', dark = '#3a3a40';
    if (part === 'head' && face !== 'bottom') {
      speckle(ctx, W, H, bone, rand, 0.06, 0.08);
      if (face === 'front') { fill(ctx, 3, 6, 4, 4, dark); fill(ctx, 9, 6, 4, 4, dark); fill(ctx, 7, 10, 2, 2, dark); for (let x = 3; x < 13; x += 2) fill(ctx, x, 13, 1, 2, dark); }
    }
    if (part === 'hat') ctx.clearRect(0, 0, W, H);
    if (part === 'body' || part === 'arm' || part === 'leg') {
      fill(ctx, 0, 0, W, H, '#2a2a30');
      if (part === 'body') { for (let y = 3; y < 18; y += 3) fill(ctx, 2, y, W - 4, 1, bone); fill(ctx, 7, 0, 2, H, bone); }
      else fill(ctx, Math.floor(W / 2) - 1, 0, 2, H, bone);
    }
  },
  chef(part, face, ctx, W, H, side, L, rand) {
    if (part === 'body' || part === 'arm') speckle(ctx, W, H, '#f6f6fa', rand, 0.05, 0.08);
    if (part === 'body' && face === 'front') { for (let y = 3; y < 18; y += 4) { fill(ctx, 4, y, 2, 2, '#2a2f3a'); fill(ctx, 10, y, 2, 2, '#2a2f3a'); } fill(ctx, 6, 0, 4, 3, '#e8323a'); }
    if (part === 'arm' && face !== 'top' && face !== 'bottom') for (let y = 18; y < H; y++) fill(ctx, 0, y, W, 1, L.skin);
    if (part === 'leg' && face !== 'top') for (let y = 0; y < 20; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, (Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? '#1d1d24' : '#f6f6fa');
  },
  suit(part, face, ctx, W, H, side, L, rand) {
    const black = '#22242e';
    if (part === 'body' || part === 'arm' || part === 'leg') speckle(ctx, W, H, black, rand, 0.06, 0.08);
    if (part === 'body' && face === 'front') { fill(ctx, 5, 0, 6, 12, '#f6f6fa'); fill(ctx, 7, 1, 2, 9, '#d8323a'); fill(ctx, 4, 0, 1, 12, '#3a3c48'); fill(ctx, 11, 0, 1, 12, '#3a3c48'); }
    if (part === 'arm' && face !== 'top' && face !== 'bottom') { for (let y = 20; y < H; y++) fill(ctx, 0, y, W, 1, L.skin); fill(ctx, 0, 19, W, 1, '#f6f6fa'); }
    if (part === 'leg' && face !== 'top') fill(ctx, 0, 20, W, 4, '#111116');
  },
  dino(part, face, ctx, W, H, side, L, rand) {
    const green = '#4fbf4a', belly = '#ffd27a';
    if (part === 'head' && face !== 'bottom' && face !== 'front') speckle(ctx, W, face === 'top' ? H : 6, green, rand, 0.1, 0);
    if (part === 'head' && face === 'front') { speckle(ctx, W, 4, green, rand, 0.1, 0); for (let x = 1; x < W; x += 3) fill(ctx, x, 4, 2, 1, '#ffffff'); }
    if (part === 'head' && face === 'top') for (let y = 1; y < H; y += 4) fill(ctx, 7, y, 2, 2, '#ff8a2a');
    if (part === 'body' || part === 'arm' || part === 'leg') speckle(ctx, W, H, green, rand, 0.1, 0.1);
    if (part === 'body' && face === 'front') fill(ctx, 4, 3, 8, 16, belly);
    if (part === 'body' && face === 'back') for (let y = 1; y < H; y += 5) fill(ctx, 6, y, 4, 3, '#ff8a2a');
    if (part === 'arm' && face !== 'top' && face !== 'bottom') for (let y = 20; y < H; y++) fill(ctx, 0, y, W, 1, L.skin);
    if (part === 'leg' && face !== 'top') fill(ctx, 0, 20, W, 4, '#2e8a1d');
  },
  hero(part, face, ctx, W, H, side, L, rand) {
    const blue = '#2f5fd8', red = '#d8323a';
    if (part === 'head' && face === 'front') { fill(ctx, 1, 6, 14, 4, '#1d1d24'); fill(ctx, 3, 7, 3, 2, '#ffffff'); fill(ctx, 10, 7, 3, 2, '#ffffff'); }
    if (part === 'head' && (face === 'left' || face === 'right' || face === 'back')) fill(ctx, 0, 6, W, 3, '#1d1d24');
    if (part === 'body' || part === 'arm' || part === 'leg') speckle(ctx, W, H, blue, rand, 0.08, 0.1);
    if (part === 'body' && face === 'front') { fill(ctx, 4, 3, 8, 7, '#ffd23f'); fill(ctx, 6, 4, 4, 5, red); fill(ctx, 0, 18, W, 2, red); }
    if (part === 'arm' && face !== 'top' && face !== 'bottom') fill(ctx, 0, 18, W, 6, red);
    if (part === 'leg' && face !== 'top') fill(ctx, 0, 16, W, 8, red);
  },
  cyber(part, face, ctx, W, H, side, L, rand) {
    const base = '#141824', neon = '#3fe0ff', pink = '#ff3fd0';
    if (part === 'head' && face === 'front') { fill(ctx, 1, 6, 14, 4, base); fill(ctx, 2, 7, 12, 2, pink); }
    if (part === 'body' || part === 'arm' || part === 'leg') {
      speckle(ctx, W, H, base, rand, 0.08, 0);
      if (face !== 'top' && face !== 'bottom') { fill(ctx, 1, 0, 1, H, neon); fill(ctx, W - 2, 0, 1, H, pink); }
    }
    if (part === 'body' && face === 'front') { fill(ctx, 4, 6, 8, 1, neon); fill(ctx, 4, 10, 8, 1, pink); fill(ctx, 7, 7, 2, 3, neon); }
  },
  farmer(part, face, ctx, W, H, side, L, rand) {
    if (part === 'body') { speckle(ctx, W, H, '#c8463a', rand, 0.1, 0.1); for (let x = 0; x < W; x += 4) fill(ctx, x, 0, 1, H, '#8a2a24'); }
    if (part === 'body' && face === 'front') { fill(ctx, 3, 8, 10, 16, '#3f6ad8'); fill(ctx, 3, 0, 2, 8, '#3f6ad8'); fill(ctx, 11, 0, 2, 8, '#3f6ad8'); fill(ctx, 4, 8, 1, 1, '#ffd23f'); fill(ctx, 11, 8, 1, 1, '#ffd23f'); }
    if (part === 'leg') speckle(ctx, W, H, '#3f6ad8', rand, 0.1, 0.05);
    if (part === 'leg' && face !== 'top') fill(ctx, 0, 20, W, 4, '#5a3a22');
  },
  king(part, face, ctx, W, H, side, L, rand) {
    const red = '#a8182a', fur = '#f6f6fa';
    if (part === 'head' && face === 'front') { fill(ctx, 3, 11, 10, 5, L.hair); fill(ctx, 6, 12, 4, 1, '#8a3f35'); }
    if (part === 'body' || part === 'arm') speckle(ctx, W, H, red, rand, 0.1, 0.1);
    if (part === 'body' && face === 'front') { fill(ctx, 6, 0, 4, H, fur); for (let y = 2; y < H; y += 4) fill(ctx, 7, y, 2, 1, '#1d1d24'); fill(ctx, 0, 0, W, 3, fur); }
    if (part === 'body' && face === 'back') fill(ctx, 0, 0, W, 3, fur);
    if (part === 'arm' && face !== 'top' && face !== 'bottom') { fill(ctx, 0, 14, W, 3, fur); for (let y = 18; y < H; y++) fill(ctx, 0, y, W, 1, L.skin); }
    if (part === 'leg') speckle(ctx, W, H, '#2a2a40', rand, 0.1, 0.05);
  },
};

function playerPainters(L, teamHex) {
  const base = basePainters(L, teamHex);
  const o = OUTFITS[L.outfit];
  if (!o) return base;
  const rand = mulberry32(L.seed + 77);
  const team = rgb(teamHex);
  const out = {};
  for (const part of Object.keys(base)) {
    out[part] = (face, ctx, W, H, side) => {
      base[part](face, ctx, W, H, side);
      o(part, face, ctx, W, H, side, L, rand, team);
    };
  }
  return out;
}

// ------------------------------------------------------------- armor
// Chunky layered plates in the BlockParty style: every tier keeps the team
// colour readable (dyed leather, team trims, belts, crests and pad edges),
// with rivets, shoulder pads, knee cops, bracers and visor helmets. Each
// armour half paints into its own small atlas and is baked into one mesh per
// body part, so a fully armoured player adds only six draw calls.

const ARMOR_COLORS = { chain: '#a3abb8', iron: '#dfe4ec', diamond: '#5ee4f0', gold: '#ffd23f' };
const TIER_LOOK = {
  chain: { dark: '#596070', light: '#e6ebf2', chain: true },
  iron: { dark: '#8b93a2', light: '#ffffff' },
  diamond: { dark: '#1d97ad', light: '#d8feff', gem: true },
  gold: { dark: '#b8860f', light: '#fff4b0' },
};

function armorPalette(tier, teamHex) {
  const team = rgb(teamHex);
  if (tier === 'leather' || !ARMOR_COLORS[tier]) {
    const base = blend(team, '#9a6a3a', 0.2);
    return { tier: 'leather', leather: true, base, dark: blend(base, '#24160c', 0.5), light: blend(base, '#ffffff', 0.32),
      trim: '#6e4529', trimDark: '#3e2614', rivet: '#e2b866', team };
  }
  const t = TIER_LOOK[tier];
  return { tier, metal: true, chain: !!t.chain, gem: !!t.gem, base: rgb(ARMOR_COLORS[tier]), dark: rgb(t.dark), light: rgb(t.light),
    trim: team, trimDark: blend(team, '#000000', 0.38), rivet: rgb(t.light), team };
}

// A painter for one armour box. o: { trimTop, trimBottom, rivets, open(face, x, y, W, H),
// extra(face, ctx, W, H), noTop, noBottom }.
function platePainter(pal, rand, o = {}) {
  return (face, ctx, W, H) => {
    if ((o.noTop && face === 'top') || (o.noBottom && face === 'bottom')) return;
    const vert = face !== 'top' && face !== 'bottom';
    const tb = vert ? o.trimBottom ?? 0 : 0, tt = vert ? o.trimTop ?? 0 : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (o.open?.(face, x, y, W, H)) continue;
      let c = pal.base, f = 1 + (rand() - 0.5) * 0.07;
      if (pal.metal && vert) f *= 1.07 - 0.14 * (y / H);
      if (pal.chain) f *= (y % 2 === 0 && (x + (y >> 1)) % 2 === 0) ? 0.66 : (y % 2 ? 1.05 : 0.95);
      if (pal.gem && (x + y * 2) % 9 === 0) c = blend(pal.base, pal.light, 0.55);
      if (pal.metal && !pal.chain && vert && (x - y + 40) % 13 === 0) f *= 1.16;   // a soft sheen streak
      if (y >= H - tb) { c = pal.trim; f = y === H - tb ? 1.14 : y === H - 1 ? 0.72 : 1; }
      else if (y < tt) { c = pal.trim; f = y === tt - 1 ? 0.8 : y === 0 ? 1.15 : 1; }
      if (y === 0 && y >= tt) f *= 1.15;
      if (x === 0) f *= 1.06; else if (x === W - 1) f *= 0.8;
      fill(ctx, x, y, 1, 1, c, f);
    }
    if (pal.leather && vert && W >= 6 && H >= 6) {
      // Stitching just inside the edge.
      for (let x = 2; x < W - 2; x += 2) { fill(ctx, x, 1, 1, 1, pal.light, 1); if (!tb) fill(ctx, x, H - 2, 1, 1, pal.light, 0.95); }
    }
    if (o.rivets && vert && W >= 6 && H >= 5) {
      const y0 = tt ? tt + 1 : 1, y1 = tb ? H - tb - 2 : H - 2;
      for (const [x, y] of [[1, y0], [W - 2, y0], [1, y1], [W - 2, y1]]) {
        if (o.open?.(face, x, y, W, H)) continue;
        fill(ctx, x, y, 1, 1, pal.rivet, 1.1);
        if (x + 1 < W && y + 1 < H) fill(ctx, x + 1, y + 1, 1, 1, pal.dark, 0.8);
      }
    }
    o.extra?.(face, ctx, W, H);
  };
}

// Bakes boxes (each { geo, x, y, z, rx, ry, rz } in skin pixels) into one geometry.
const _bm = new THREE.Matrix4(), _be = new THREE.Euler(), _bq = new THREE.Quaternion(), _bs = new THREE.Vector3(1, 1, 1), _bp = new THREE.Vector3();
function bakeBoxes(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint16Array(ni);
  let vo = 0, io = 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const p of parts) {
    _be.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    _bm.compose(_bp.set((p.x ?? 0) * P, (p.y ?? 0) * P, (p.z ?? 0) * P), _bq.setFromEuler(_be), _bs);
    nm.getNormalMatrix(_bm);
    const g = p.geo, a = g.attributes, n = a.position.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(_bm); pos.set([v.x, v.y, v.z], (vo + i) * 3);
      v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], (vo + i) * 3);
      uv[(vo + i) * 2] = a.uv.getX(i); uv[(vo + i) * 2 + 1] = a.uv.getY(i);
    }
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += n; io += gi.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

// Helmet, chestplate, shoulder pads and bracers. Returns { head, torso, armR, armL } part lists.
function buildArmorTop(atlas, pal, rand) {
  const T = pal.tier;
  const box = (w, h, d, paint, inflate = 0) => atlas.box(w, h, d, paint, inflate);
  const head = [], torso = [], armR = [], armL = [];
  // Helmet shell: open face (forehead band and cheek guards stay).
  const faceOpen = (face, x, y) => face === 'front' && y >= 6 && x >= 2 && x <= 13 && !(y >= 13 && (x <= 3 || x >= 12));
  const sideOpen = (face, x, y, W) => (face === 'right' ? x >= W - 4 : face === 'left' ? x < 4 : false) && y >= 12;
  const shell = platePainter(pal, rand, {
    trimBottom: pal.leather ? 0 : 2, noBottom: true, rivets: !pal.leather && !pal.chain,
    open: (face, x, y, W, H) => faceOpen(face, x, y) || sideOpen(face, x, y, W, H),
    extra: (face, ctx, W, H) => {
      if (face === 'top') {
        // Ridge down the middle.
        for (let y = 0; y < H; y++) fill(ctx, W / 2 - 1, y, 2, 1, pal.leather ? pal.dark : pal.light, pal.leather ? 1 : 0.95);
      }
      if (face === 'front') {
        // Brow band in team colour on metal helmets, a strap on leather.
        for (let x = 0; x < W; x++) fill(ctx, x, 4, 1, 2, pal.leather ? pal.trim : pal.trim, x === 0 || x === W - 1 ? 0.8 : 1);
        fill(ctx, 0, 5, W, 1, pal.leather ? pal.trimDark : pal.trimDark, 0.9);
      }
      if (pal.leather && face !== 'top' && face !== 'bottom' && face !== 'front') fill(ctx, 0, 4, W, 2, pal.trim);
    },
  });
  head.push({ geo: box(8, 8, 8, shell, pal.leather ? 1 : 1.45), y: 4 });
  if (T === 'leather') {
    // Aviator cap: ear flaps and goggles pushed up on the forehead.
    const flap = platePainter(pal, rand, { trimBottom: 1 });
    head.push({ geo: box(1, 4, 3, flap, 0.2), x: 5.3, y: 2.6, z: -0.4 }, { geo: box(1, 4, 3, flap, 0.2), x: -5.3, y: 2.6, z: -0.4 });
    const lens = (face, ctx, W, H) => {
      fill(ctx, 0, 0, W, H, '#2b2f3a');
      if (face === 'front') { fill(ctx, 1, 1, W - 2, H - 2, blend(pal.team, '#bfefff', 0.55)); fill(ctx, 1, 1, 1, 1, '#ffffff'); fill(ctx, 2, 2, 1, 1, '#ffffff', 0.9); }
    };
    head.push({ geo: box(3, 2, 1, lens, 0.15), x: 2.1, y: 7.1, z: -5.35 }, { geo: box(3, 2, 1, lens, 0.15), x: -2.1, y: 7.1, z: -5.35 });
  } else if (T === 'chain') {
    // Team headband tied at the back.
    const band = (face, ctx, W, H) => {
      if (face === 'top' || face === 'bottom') return;
      speckle(ctx, W, H, pal.trim, rand, 0.08, 0);
      fill(ctx, 0, H - 1, W, 1, pal.trimDark, 0.9);
      if (face === 'back') { fill(ctx, W / 2 - 2, 0, 4, H, pal.trim, 1.15); fill(ctx, W / 2 - 1, 1, 2, 1, pal.trimDark); }
    };
    head.push({ geo: box(8, 1.5, 8, band, 1.2), y: 6.1 });
    const tails = platePainter({ ...pal, chain: false, metal: false, base: pal.trim }, rand, {});
    head.push({ geo: box(1, 3, 0.5, tails), y: 4.4, z: 5.6, x: 0.8, rx: 0.3 }, { geo: box(1, 3, 0.5, tails), y: 4.6, z: 5.5, x: -0.8, rx: 0.2 });
  } else if (T === 'diamond') {
    // Sleek gem visor over the eyes, team fins at the sides.
    const visor = (face, ctx, W, H) => {
      fill(ctx, 0, 0, W, H, pal.dark, 0.8);
      if (face !== 'front') return;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, blend('#103a52', pal.base, 0.25 + 0.35 * (y / H)), 1);
      for (let i = 0; i < 3; i++) fill(ctx, 3 + i * 1 + (i ? 1 : 0), 1 + i, 2, 1, '#ffffff', 0.95);
      fill(ctx, W - 5, H - 2, 3, 1, pal.light, 1);
      fill(ctx, 0, 0, W, 1, pal.light, 1.05);
    };
    head.push({ geo: box(9, 2, 1, visor, 0.2), y: 4.2, z: -5.25 });
    const fin = platePainter({ ...pal, base: pal.trim, metal: true, gem: false }, rand, {});
    head.push({ geo: box(1, 3, 4, fin, 0.1), x: 5.45, y: 6.4, z: 1, rx: -0.25 }, { geo: box(1, 3, 4, fin, 0.1), x: -5.45, y: 6.4, z: 1, rx: -0.25 });
    head.push({ geo: box(2, 1, 8, platePainter({ ...pal, base: pal.trim, gem: false }, rand, {}), 0.1), y: 9.6, z: 0.4 });
    // Curved horns: a thick base and a tapering tip swept up and back.
    const horn = platePainter({ ...pal, gem: false, base: pal.light, dark: pal.base }, rand, { extra: (face, ctx, W, H) => { if (face !== 'top' && face !== 'bottom') fill(ctx, 0, H - 1, W, 1, pal.base, 0.85); } });
    for (const s of [1, -1]) {
      head.push({ geo: box(2.2, 2.2, 2.2, horn, 0.1), x: 6.2 * s, y: 7.6, z: 0.2, rz: -0.5 * s });
      head.push({ geo: box(1.6, 3, 1.6, horn, 0.05), x: 7.6 * s, y: 9.6, z: 0.5, rz: -0.35 * s, rx: -0.2 });
      head.push({ geo: box(1, 2, 1, horn, 0), x: 8.1 * s, y: 11.7, z: 0.9, rz: -0.1 * s, rx: -0.35 });
    }
  } else {
    // Iron / gold: visor brim with a nose guard and a tall team crest.
    const brim = platePainter(pal, rand, { rivets: false, extra: (face, ctx, W, H) => { if (face === 'front') { fill(ctx, 0, H - 1, W, 1, pal.dark, 0.7); for (let x = 2; x < W - 2; x += 3) fill(ctx, x, 1, 1, 1, pal.rivet, 1.1); } } });
    head.push({ geo: box(9, 1.5, 1.5, brim, 0.1), y: 5.8, z: -5.2, rx: 0.12 });
    head.push({ geo: box(1, 3, 1, platePainter(pal, rand, {}), 0.1), y: 3.6, z: -5.3 });
    const crest = (face, ctx, W, H) => {
      speckle(ctx, W, H, pal.trim, rand, 0.1, 0);
      if (face === 'left' || face === 'right') for (let x = 0; x < W; x += 3) fill(ctx, x, 0, 1, H, pal.trimDark, 0.85);
      if (face === 'top') fill(ctx, 0, 0, W, H, pal.trim, 1.15);
    };
    head.push({ geo: box(1.5, 2, 9, crest, 0.1), y: 10.2, z: 0.6 });
    head.push({ geo: box(3, 1, 7, platePainter(pal, rand, {}), 0.05), y: 9.2, z: 0.4 });
    // Cheek guards hanging down beside the face.
    const cheek = platePainter(pal, rand, { trimBottom: 1, rivets: false });
    for (const s of [1, -1]) head.push({ geo: box(1.2, 4, 3, cheek, 0.1), x: 5.6 * s, y: 2.4, z: -2.4 });
    if (T === 'gold') {
      // Swept-back wings on the sides of the helmet.
      const wing = platePainter({ ...pal, metal: true }, rand, { extra: (face, ctx, W, H) => { if (face === 'left' || face === 'right') for (let x = 1; x < W; x += 2) fill(ctx, x, 0, 1, H - 1, pal.light, 1.05); } });
      for (const s of [1, -1]) {
        head.push({ geo: box(1, 3.5, 4, wing, 0.05), x: 6.3 * s, y: 8.4, z: 2.2, rx: -0.45 });
        head.push({ geo: box(1, 2.5, 3, wing, 0.05), x: 6.5 * s, y: 10.6, z: 3.6, rx: -0.7 });
      }
    }
  }

  // Chest: cuirass, a front plate with the team emblem, lames, belt.
  torso.push({ geo: box(8, 12, 4, platePainter(pal, rand, { trimTop: 2, noTop: false, extra: (face, ctx, W, H) => {
    if (face === 'front' || face === 'back') for (let y = 4; y < H - 4; y++) fill(ctx, W / 2 - 1, y, 1, 1, pal.dark, 0.85);
  } }), pal.leather ? 0.9 : 1.35), y: 6 });
  const emblem = (face, ctx, W, H) => {
    if (face !== 'front') return;
    const cx = W / 2, rows = [2, 4, 6, 6, 4, 2], y0 = Math.floor((H - rows.length) / 2);
    rows.forEach((len, i) => {
      for (let x = 0; x < len; x++) {
        const edge = x === 0 || x === len - 1 || i === 0 || i === rows.length - 1;
        fill(ctx, cx - len / 2 + x, y0 + i, 1, 1, pal.team, edge ? 0.78 : (i < 3 && x < len / 2 ? 1.2 : 1));
      }
    });
    const cy = y0 + 3;
    fill(ctx, cx - 1, cy - 1, 2, 2, '#ffffff', 0.92);
  };
  torso.push({ geo: box(6, 5, 1, platePainter(pal, rand, { rivets: true, extra: emblem }), 0.25), y: 8.2, z: pal.leather ? -3.25 : -3.75 });
  if (pal.metal && !pal.chain) {
    // Raised collar ring and a plated skirt (tassets) below the belt.
    const collar = platePainter(pal, rand, { trimTop: 1, noBottom: true });
    torso.push({ geo: box(8, 1.5, 4, collar, 1.7), y: 11.6 });
    const tasset = platePainter(pal, rand, { trimBottom: 1, rivets: false, extra: (face, ctx, W, H) => { if (face === 'front' || face === 'back') fill(ctx, 0, 0, W, 1, pal.dark, 0.8); } });
    for (const s of [1, -1]) {
      torso.push({ geo: box(3.6, 3, 0.8, tasset, 0.1), x: 2.1 * s, y: -1.4, z: -2.85, rx: 0.12 });
      torso.push({ geo: box(3.6, 3, 0.8, tasset, 0.1), x: 2.1 * s, y: -1.4, z: 2.85, rx: -0.12 });
    }
  }
  if (!pal.chain) {
    const lame = platePainter(pal, rand, { extra: (face, ctx, W, H) => { if (face === 'front') fill(ctx, 0, H - 1, W, 1, pal.dark, 0.85); } });
    torso.push({ geo: box(7, 1.5, 0.5, lame, 0), y: 4.6, z: -3.05 }, { geo: box(6.5, 1.5, 0.5, lame, 0), y: 3.0, z: -3.0 });
  }
  const belt = (face, ctx, W, H) => {
    if (face === 'top' || face === 'bottom') return fill(ctx, 0, 0, W, H, pal.leather ? pal.trimDark : pal.trimDark);
    speckle(ctx, W, H, pal.leather ? pal.trim : pal.trim, rand, 0.08, 0);
    fill(ctx, 0, 0, W, 1, pal.leather ? pal.trim : pal.trim, 1.2);
    fill(ctx, 0, H - 1, W, 1, pal.trimDark, 1);
    if (face === 'front') {
      const buckle = pal.leather ? '#e2b866' : pal.light;
      fill(ctx, W / 2 - 2, 0, 4, H, buckle, 1); fill(ctx, W / 2 - 1, 1, 2, H - 2, pal.leather ? pal.trimDark : pal.dark, 0.9);
    }
  };
  torso.push({ geo: box(8, 2, 4, belt, pal.leather ? 1.25 : 1.6), y: 1.2 });

  // Arms: layered shoulder pads, a sleeve and a bracer.
  for (const [list, s] of [[armR, 1], [armL, -1]]) {
    const pad = platePainter(pal, rand, { trimBottom: 2, rivets: !pal.chain, noBottom: false });
    const big = !pal.leather;
    list.push({ geo: box(big ? 6 : 5, big ? 3 : 2.5, big ? 6 : 5, pad, 0.2), x: (big ? 1.0 : 0.7) * s, y: big ? 2.6 : 2.1, rz: -0.22 * s });
    if (pal.metal && !pal.chain) {
      list.push({ geo: box(5.5, 1.8, 5.5, platePainter(pal, rand, { trimBottom: 1 }), 0.1), x: 1.4 * s, y: 0.5, rz: -0.3 * s });
      list.push({ geo: box(5, 1.5, 5, platePainter(pal, rand, { trimBottom: 1 }), 0.05), x: 1.7 * s, y: -1.0, rz: -0.36 * s });
    }
    if (T === 'diamond' || T === 'gold') {
      // A row of spikes along the top of the pad.
      const spike = platePainter({ ...pal, base: pal.light, gem: false }, rand, {});
      for (const z of [-1.6, 0.6]) {
        list.push({ geo: box(1.4, 2.2, 1.4, spike, 0), x: 1.8 * s, y: 5.0, z, rz: -0.35 * s, ry: 0.785 });
      }
    }
    list.push({ geo: box(4, 4, 4, platePainter(pal, rand, { noTop: true }), 0.5), y: -0.5 });
    list.push({ geo: box(4, 3, 4, platePainter(pal, rand, { trimTop: 1, rivets: false, noTop: true, noBottom: true }), 0.55), y: -6.4 });
    // Flared cuff at the wrist end of the bracer.
    if (!pal.leather) list.push({ geo: box(4, 1.2, 4, platePainter(pal, rand, { trimBottom: 1 }), 0.95), y: -7.6 });
  }
  return { head, torso, armR, armL };
}

// Leggings and boots: thigh plates with a team stripe, knee cops, boots with toe caps.
function buildArmorLegs(atlas, pal, rand) {
  const box = (w, h, d, paint, inflate = 0) => atlas.box(w, h, d, paint, inflate);
  const out = { legR: [], legL: [] };
  for (const [key, outer] of [['legR', 'right'], ['legL', 'left']]) {
    const list = out[key];
    const thigh = platePainter(pal, rand, { noTop: true, noBottom: true, extra: (face, ctx, W, H) => {
      if (face === outer) { fill(ctx, W / 2 - 1, 0, 2, H, pal.trim, 1); fill(ctx, W / 2 + 1, 0, 1, H, pal.trimDark, 0.9); }
      if (face === 'front' || face === 'back') fill(ctx, 0, H - 1, W, 1, pal.dark, 0.85);
    } });
    list.push({ geo: box(4, 6, 4, thigh, pal.leather ? 0.55 : 0.8), y: -3.1 });
    const knee = platePainter(pal, rand, { extra: (face, ctx, W, H) => { if (face === 'front') { fill(ctx, W / 2 - 1, H / 2 - 1, 2, 2, pal.rivet, 1.1); fill(ctx, W / 2, H / 2, 1, 1, pal.dark, 0.8); } } });
    list.push({ geo: box(pal.leather ? 3 : 4, pal.leather ? 2.5 : 3.2, pal.leather ? 1 : 1.6, knee, 0.1), y: -6.7, z: pal.leather ? -2.75 : -3.2 });
    const boot = platePainter(pal, rand, { trimTop: 2, noTop: true, extra: (face, ctx, W, H) => {
      if (face !== 'bottom') fill(ctx, 0, H - 2, W, 2, pal.leather ? '#3a2616' : '#2a2d36', 1);
      else fill(ctx, 0, 0, W, H, pal.leather ? '#3a2616' : '#2a2d36', 1);
    } });
    list.push({ geo: box(4, 3.5, 4, boot, pal.leather ? 0.55 : 0.8), y: -9.75 + 0.05 });
    // Boot cuff: a thick ring around the top of the boot.
    if (!pal.leather) list.push({ geo: box(4, 1.3, 4, platePainter(pal, rand, { trimTop: 1 }), 1.15), y: -8.2 });
    const toe = platePainter(pal, rand, { extra: (face, ctx, W, H) => {
      if (face !== 'top') fill(ctx, 0, H - 1, W, 1, pal.leather ? '#3a2616' : '#2a2d36', 1);
      if (face === 'top') fill(ctx, 0, 0, W, 1, pal.light, 0.9);
    } });
    list.push({ geo: box(4, 1.5, 1.5, toe, pal.leather ? 0.3 : 0.5), y: -11.2, z: pal.leather ? -2.95 : -3.2 });
  }
  return out;
}

// ------------------------------------------------------------- items in hand

let blockMat = null, itemMat = null;
export function blockMaterial() {
  if (!blockMat) blockMat = new THREE.MeshBasicMaterial({ map: getAtlas().texture, vertexColors: true, alphaTest: 0.5 });
  return blockMat;
}
export function itemMaterial() {
  if (!itemMat) itemMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  return itemMat;
}

// Real 3D item models register here once loaded (see cosmetics/glb.js).
let itemModelSource = null;
export function setItemModelSource(fn) { itemModelSource = fn; }

export function heldItemObject(id, tint) {
  const item = getItem(id);
  if (!item) return null;
  if (item.kind === 'block') return new THREE.Mesh(blockGeometry(item.block), blockMaterial());
  const model = itemModelSource?.(id);
  if (model) return model;
  return new THREE.Mesh(itemGeometry(id, tint), itemMaterial());
}

export function createDropModel(id, tint) {
  const g = new THREE.Group();
  const item = getItem(id);
  if (!item) return g;
  const obj = heldItemObject(id, tint);
  obj.scale.multiplyScalar(item.kind === 'block' ? 0.25 : 0.42);
  g.add(obj);
  return g;
}

// Pose a held object on a third-person hand: blade forward and up, grip in the fist.
const GUN_BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0));
function poseInHand(obj, item) {
  if (item.kind === 'gun') {
    // Arm held out forward: hand-local -y is forward, -z is up. Model barrel is +x.
    // GLB models carry their own fit scale: multiply, never overwrite it.
    // Third person reads at a distance: guns are held a size up from the fit.
    const s = 1.12;
    obj.scale.multiplyScalar(s);
    obj.quaternion.setFromRotationMatrix(GUN_BASIS);
    obj.position.set(0, -0.2 * s, -0.07);
    return;
  }
  if (item.kind === 'block') {
    obj.scale.setScalar(0.24);
    obj.position.set(0, -0.02, -0.08);
    obj.rotation.set(0, Math.PI / 4, 0);
    return;
  }
  const s = 0.62;
  obj.scale.multiplyScalar(s);
  obj.rotation.set(0, Math.PI / 2, 0);
  obj.position.set(0, 0.25 * s - 0.02, -0.25 * s - 0.04);
}

// Two-handed hold for a posed gun: moves the gun so its grip sits in the right
// fist and returns the support point for the left hand (both in hand space).
// Uses the model's 'grip' / 'muzzle' markers when it has them (glb.js).
const GRIP_IN_FIST = new THREE.Vector3(0, 0.035, 0.01);
function gunRig(obj, item) {
  obj.position.set(0, 0, 0);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return null;
  const c = box.getCenter(new THREE.Vector3());
  const len = box.max.y - box.min.y;
  const gm = obj.getObjectByName('grip'), mm = obj.getObjectByName('muzzle');
  const grip = gm ? gm.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(c.x, box.max.y - len * 0.3, c.z);
  const muzzle = mm ? mm.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(c.x, box.min.y, c.z - (box.max.z - box.min.z) * 0.2);
  const cls = obj.userData?.cls ?? item.cls ?? '';
  const pistol = cls === 'pistol' || len < 0.42;
  let fore;
  if (pistol) fore = grip.clone().add(new THREE.Vector3(-0.025, -0.02, 0.07));
  else {
    // Under the barrel, a bit past halfway to the muzzle (heavy guns: nearer the body).
    fore = grip.clone().lerp(muzzle, cls === 'heavy' || cls === 'lmg' ? 0.38 : 0.52);
    fore.z = Math.max(grip.z, muzzle.z) + 0.045;
  }
  const shift = GRIP_IN_FIST.clone().sub(grip);
  obj.position.copy(shift);
  fore.add(shift);
  return { fore, pistol, len };
}

// Shared scratch for the aim pose.
const _aq = new THREE.Quaternion(), _aq2 = new THREE.Quaternion(), _ae = new THREE.Euler(), _am = new THREE.Matrix4(), _av = new THREE.Vector3(), _at = new THREE.Vector3();
// Rotate an arm (rotation order YXZ, hanging along -y) to point at a target in
// its parent's space. Returns the distance to the target.
function pointArm(arm, target) {
  const d = _av.copy(target).sub(arm.position);
  const len = d.length() || 1;
  d.divideScalar(len);
  arm.rotation.order = 'YXZ';
  arm.rotation.set(Math.acos(Math.max(-1, Math.min(1, -d.y))), Math.atan2(-d.x, -d.z), 0);
  return len;
}

// ------------------------------------------------------------- players

export class PlayerModel {
  // color: shirt color (hex number or css) instead of the team color.
  // cosmetics: { hat, cape } ids from cosmetics/catalog.js (attached by the caller).
  constructor({ team = 0, name = '', showName = true, look = null, color = null, nameColor = null } = {}) {
    this.team = team;
    this.look = resolveLook(name, look);
    const shirt = color ?? (team >= 0 ? TEAMS[team].hex : (this.look.color ?? '#3f7bff'));
    this.color = typeof shirt === 'string' ? parseInt(shirt.replace('#', ''), 16) : shirt;
    this.atlas = new SkinAtlas(256, 512);
    this.paint = playerPainters(this.look, this.color);
    const h = buildHumanoid(this.atlas, this.paint);
    Object.assign(this, h);
    this.buildExtras();
    // Our proportions: a slightly bigger head than the classic block body
    // (toy-like, more expressive faces); hats and helmets scale with it.
    this.head.scale.setScalar(HEAD_SCALE);
    this.armor = null;
    this.armorTier = null;

    if (showName) {
      this.label = makeLabel([{ text: name, raw: true, color: nameColor ?? (team >= 0 ? TEAMS[team].css : '#ffffff'), size: 30 }], { scale: 0.85 });
      this.label.sprite.position.y = 2.15;
      this.root.add(this.label.sprite);
    }

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.root.add(this.shadow);

    this.limb = 0;
    this.limbAmt = 0;
    this.age = 0;
    this.heldId = null;
  }

  // 3D hair volume, skirt and blinking eyelids.
  buildExtras() {
    const L = this.look;
    const a = this.atlas;
    const rand = mulberry32(L.seed + 31);
    const outfit = L.outfit ?? 'none';
    if (!HELMET_OUTFITS.has(outfit) && L.hairStyle !== 'cap') {
      for (const [w, hh, d, x, y, z, rot = 0, kind] of hairPieces(L)) {
        const tie = kind === 'tie';
        const geo = a.box(w, hh, d, (face, ctx, W, H) => {
          if (tie) return speckle(ctx, W, H, L.accent && L.accent !== '#ffffff' ? L.accent : '#ff4b4b', rand, 0.08, 0);
          for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) paintHair(ctx, L, rand, xx, yy, face === 'bottom' ? 0.78 : face === 'top' ? 1.06 : 1);
        });
        const m = this.mesh(geo, x * P, y * P, z * P);
        m.rotation.x = rot;
        this.head.add(m);
      }
    }
    if (L.pantsStyle === 'skirt' && outfit === 'none') {
      const geo = a.box(8, 5, 4, (face, ctx, W, H) => {
        speckle(ctx, W, H, L.pants, rand, 0.08, 0);
        for (let x = 1; x < W; x += 3) fill(ctx, x, 0, 1, H, L.pants, 0.78);
        fill(ctx, 0, H - 1, W, 1, L.pants, 0.65);
      }, 0.9);
      const m = this.mesh(geo, 0, 9.4 * P, 0);
      m.scale.set(1.06, 1, 1.18);
      this.body.add(m);
      this.skirt = m;
    }
    // Chunky sneakers: a sole that sticks out past the leg, in whatever the
    // legs are wearing at the ankle (outfits included).
    const ss = L.shoeStyle ?? 'sneakers';
    if (ss !== 'sandals') {
      this.shoes = [];
      for (const [leg, side] of [[this.legR, 'R'], [this.legL, 'L']]) {
        const probe = document.createElement('canvas');
        probe.width = 8; probe.height = 24;
        const pc = probe.getContext('2d');
        this.paint.leg('front', pc, 8, 24, side);
        const px = (y) => { const d = pc.getImageData(4, y, 1, 1).data; return [d[0], d[1], d[2]]; };
        const upper = px(ss === 'boots' ? 18 : 21), sole = px(23);
        const soleC = ss === 'boots' ? blend(sole, '#1a1210', 0.3) : blend(sole, '#ffffff', 0.15);
        const geo = a.box(4, 2, 5, (face, ctx, W, H) => {
          if (face === 'bottom') return fill(ctx, 0, 0, W, H, soleC, 0.8);
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, upper, (1 + (rand() - 0.5) * 0.06) * (y === 0 ? 1.12 : 1));
          if (face === 'top') { fill(ctx, 0, H - 3, W, 3, upper, 1.12); if (ss !== 'boots') for (let x = 2; x < W - 2; x += 2) fill(ctx, x, 1, 1, 1, '#f4f4f8', 0.95); return; }
          fill(ctx, 0, H - 1, W, 1, soleC);
          if (ss === 'hightops' && (face === 'left' || face === 'right')) fill(ctx, 2, 1, 4, 1, L.accent ?? '#ffffff');
          if (face === 'front' && ss !== 'boots') fill(ctx, 2, 0, W - 4, 1, upper, 0.82);
        }, 0.3);
        // 4.6 x 2.6 x 5.6 px: flush with the heel, toe out front, sole just below the leg.
        const m = this.mesh(geo, 0, -10.75 * P, -0.6 * P);
        leg.add(m);
        this.shoes.push(m);
      }
    }
    if (OPEN_FACE_OUTFITS.has(outfit)) {
      const lidMat = lambert(parseInt(css(L.skin, 0.94).match(/\d+/g).map((v) => (+v).toString(16).padStart(2, '0')).join(''), 16));
      const lashMat = lambert(0x2a1a20);
      this.lids = new THREE.Group();
      for (const x of [2 * P, -2 * P]) {
        const lid = new THREE.Mesh(boxGeo(2.3 * P, 1.9 * P, 0.22 * P), lidMat);
        lid.position.set(x, 3.95 * P, -4.1 * P);
        const lash = new THREE.Mesh(boxGeo(2.3 * P, 0.28 * P, 0.24 * P), lashMat);
        lash.position.set(x, 3.05 * P, -4.11 * P);
        this.lids.add(lid, lash);
      }
      this.lids.visible = false;
      this.head.add(this.lids);
      this.blinkT = 1 + Math.random() * 3;
    }
  }

  setHeld(id, tint) {
    const key = id ? `${id}|${tint ?? ''}` : null;
    if (key === this.heldKey) return;
    this.heldKey = key;
    this.heldId = id;
    this.hand.clear();
    this.hand.quaternion.identity();
    this.heldGun = false;
    this.gunRig = null;
    this.muzzleNode = null;
    const obj = id && heldItemObject(id, tint);
    if (!obj) return;
    const item = getItem(id);
    this.heldGun = item?.kind === 'gun';
    poseInHand(obj, item);
    if (this.heldGun) {
      this.gunRig = gunRig(obj, item);
      this.muzzleNode = obj.getObjectByName('muzzle') ?? null;
    }
    this.hand.add(obj);
  }

  // World position of the held gun's muzzle (for third-person tracers and
  // flashes), or null when not holding a gun. out: optional Vector3.
  muzzleWorld(out = new THREE.Vector3()) {
    if (!this.heldGun || !this.hand.children.length) return null;
    this.root.updateMatrixWorld(true);
    if (this.muzzleNode) return this.muzzleNode.getWorldPosition(out);
    return this.hand.localToWorld(out.set(0, -0.6, -0.03));
  }

  // Armour in the bought tiers, team colours on every tier.
  // opts: { top, legs } armor tiers ('leather' | 'chain' | 'iron' | 'diamond' | 'gold')
  // for the helmet/chestplate and the leggings/boots; null hides all armor.
  setArmor(opts) {
    const show = (list, on) => { for (const m of list ?? []) m.visible = on; };
    if (!opts) {
      if (this.armor) { show(this.armor.all, false); show(this.armor.legs, false); }
      show(this.shoes, true);
      return;
    }
    const topTier = opts.top ?? 'leather', legsTier = opts.legs ?? 'leather';
    if (!this.armor) this.armor = { all: [], legs: [] };
    const make = (atlasKey, list, parts) => {
      for (const m of this.armor[list]) { m.parent?.remove(m); m.geometry.dispose(); }
      if (this.armor[atlasKey]) { this.armor[atlasKey].tex?.dispose(); this.armor[atlasKey].mat?.dispose(); }
      const atlas = new SkinAtlas(256, 256);
      this.armor[atlasKey] = atlas;
      const mat = atlas.material();
      const out = [];
      for (const [bone, boxes] of Object.entries(parts(atlas))) {
        if (!boxes.length) continue;
        const m = new THREE.Mesh(bakeBoxes(boxes), mat);
        m.userData.armor = true;
        this[bone].add(m);
        out.push(m);
      }
      atlas.tex.needsUpdate = true;
      this.armor[list] = out;
    };
    if (topTier !== this.armorTopTier) {
      this.armorTopTier = topTier;
      make('topAtlas', 'all', (atlas) => buildArmorTop(atlas, armorPalette(topTier, this.color), mulberry32(this.look.seed + 5)));
    }
    if (legsTier !== this.armorTier) {
      this.armorTier = legsTier;
      make('legsAtlas', 'legs', (atlas) => buildArmorLegs(atlas, armorPalette(legsTier, this.color), mulberry32(this.look.seed + 9)));
    }
    show(this.armor.all, true);
    show(this.armor.legs, true);
    show(this.shoes, false);
  }

  // Walk/run cycle with a human feel: stride by distance (no foot sliding),
  // hips and shoulders counter-twist, the body dips at each foot strike and
  // sways side to side, arms swing less when walking and pump when running.
  // Guns are held up in both hands, aimed where the head looks.
  animate(dt, { speed = 0, sneaking = false, swing = 0, pitch = 0, flying = false, falling = false } = {}) {
    const k = (rate) => Math.min(1, dt * rate);
    this.limbAmt += (Math.min(1, speed / 3.2) - this.limbAmt) * k(10);
    this.runW = (this.runW ?? 0) + ((speed > 5.2 && !sneaking ? 1 : 0) - (this.runW ?? 0)) * k(6);
    this.airW = (this.airW ?? 0) + ((falling && !flying ? 1 : 0) - (this.airW ?? 0)) * k(7);
    this.age += dt * 20;
    const run = this.runW, air = this.airW;
    // Step rate matched to ground speed: one step covers the distance the
    // feet span at full swing (legs are 0.75 long), so feet don't slide.
    const fullAmp = 0.78 + run * 0.27;
    const stepLen = 1.5 * Math.sin(fullAmp) * 0.92;
    this.limb += dt * Math.PI * speed / stepLen * (flying ? 0.3 : 1);
    const ls = this.limb;
    const la = this.limbAmt * (flying ? 0.3 : 1) * (1 - air * 0.7);
    const legAmp = fullAmp * la;
    const armAmp = (0.5 + run * 0.5) * la;

    // Forward swing a touch quicker than the back swing (less pendulum-like).
    const curve = (t) => { const c = Math.cos(t); return c + Math.sin(t * 2) * 0.12; };
    let rLegX = curve(ls) * legAmp;
    let lLegX = curve(ls + Math.PI) * legAmp;
    let rArmX = curve(ls + Math.PI) * armAmp;
    let lArmX = curve(ls) * armAmp;
    let rArmY = 0, lArmY = 0, rArmZ = 0, lArmZ = 0, bodyY = 0;
    // In the air: one leg forward, arms out for balance.
    rLegX += air * 0.35; lLegX -= air * 0.2;
    rArmZ += air * 0.35; lArmZ -= air * 0.35;
    // Running: arms a little out from the body.
    rArmZ += run * 0.1; lArmZ -= run * 0.1;

    const gun = !!this.heldGun;
    if (this.heldId && !gun) rArmX = rArmX * 0.5 - Math.PI / 10;
    if (swing > 0 && !gun) {
      const f = swing;
      bodyY = Math.sin(Math.sqrt(f) * Math.PI * 2) * 0.2;
      rArmY += bodyY; lArmY += bodyY; lArmX += bodyY;
      let f1 = 1 - f; f1 *= f1; f1 *= f1; f1 = 1 - f1;
      const f2 = Math.sin(f1 * Math.PI);
      const f3 = Math.sin(f * Math.PI) * (pitch + 0.7) * 0.75;
      rArmX -= f2 * 1.2 + f3;
      rArmY += bodyY * 2;
      rArmZ += Math.sin(f * Math.PI) * -0.4;
    }
    rArmZ += Math.cos(this.age * 0.09) * 0.04 + 0.05;
    lArmZ -= Math.cos(this.age * 0.09) * 0.04 + 0.05;
    rArmX += Math.sin(this.age * 0.067) * 0.04;
    lArmX -= Math.sin(this.age * 0.067) * 0.04;

    const hp = Math.max(-1.2, Math.min(1.2, pitch));
    if (!gun) {
      this.armR.rotation.order = this.armL.rotation.order = 'XYZ';
      this.armR.rotation.set(-rArmX, -rArmY, rArmZ);
      this.armL.rotation.set(-lArmX, -lArmY, lArmZ);
      this.armL.scale.y = 1;
    }
    this.legR.rotation.x = -rLegX;
    this.legL.rotation.x = -lLegX;

    // Hips turn with the forward leg, shoulders turn against them.
    const twist = Math.cos(ls) * 0.1 * la * (gun ? 0.5 : 1);
    this.twist = twist;
    this.torso.rotation.y = -bodyY - twist * 1.7;
    // Rigid legs lift the feet at a stride, so the body drops to keep them
    // planted: that is the step dip. Plus a small side-to-side sway.
    this.bob = -(1 - Math.cos(Math.min(1.2, Math.abs(rLegX)))) * 0.55 * (1 - air);
    this.sway = Math.sin(ls) * 0.035 * la;

    const lean = sneaking ? -0.3 : -(0.05 * la + run * 0.18);
    this.torso.rotation.x = lean;
    this.torso.position.y = 12 * P - (sneaking ? 0.16 : 0);
    this.legR.position.z = this.legL.position.z = sneaking ? 0.04 : 0;
    // Crouch: dip the whole body and bend the legs a little forward instead of
    // pushing them out behind.
    if (sneaking) { this.bob = (this.bob ?? 0) - 0.14; this.legR.rotation.x += 0.18; this.legL.rotation.x += 0.18; }
    this.head.rotation.x = Math.max(-1.4, Math.min(1.4, pitch)) - lean;
    // Idle life: gentle breathing and a slow look around when standing still.
    const idle = 1 - this.limbAmt;
    this.torso.scale.set(1, 1 + Math.sin(this.age * 0.08) * 0.012 * idle, 1);
    this.head.rotation.y = this.lookAround ? Math.sin(this.age * 0.021) * 0.35 * idle : 0;
    if (gun) this.aimPose(hp, swing, la, ls, idle);
    // Blink every few seconds (sometimes a double blink).
    if (this.lids) {
      this.blinkT -= dt;
      this.lids.visible = this.blinkT < 0.12;
      if (this.blinkT < 0) this.blinkT = Math.random() < 0.15 ? 0.3 : 2.5 + Math.random() * 2.5;
    }
  }

  // Two-handed aim: the torso blades (left shoulder forward), the right hand
  // brings the gun up under the eye line pointing where the head looks, and the
  // left hand reaches the gun's support point. Works in the torso's space, so
  // sneaking and the walk cycle carry through. Shots kick the gun up and back.
  aimPose(hp, swing, la, ls, idle) {
    const rig = this.gunRig;
    const kick = swing > 0 ? Math.min(1, swing / 0.6) : 0;
    const T = rig?.pistol ? -0.3 : -0.46;
    this.torso.rotation.y += T;
    this.head.rotation.y -= T;
    // Stance: left foot a little forward while standing.
    this.legL.rotation.x += 0.16 * idle;
    this.legR.rotation.x -= 0.1 * idle;
    this.torso.updateMatrix();
    // Right hand target (body space): ahead of the right eye, below the sight line.
    const p = hp + kick * 0.14;
    const cp = Math.cos(p), sp = Math.sin(p);
    const reach = (rig?.pistol ? 0.5 : 0.38) - kick * 0.05, drop = rig?.pistol ? 0.25 : 0.23;
    const bob = Math.sin(ls * 2) * 0.018 * la;
    _at.set(0.11, 1.6 + bob, -0.06);
    _at.y += sp * reach - cp * drop; _at.z += -cp * reach - sp * drop;
    _am.copy(this.torso.matrix).invert();
    _at.applyMatrix4(_am);
    pointArm(this.armR, _at);
    this.armR.updateMatrix();
    // Gun points straight where the head looks: undo the arm's turn in the hand.
    _ae.set(Math.PI / 2 + p, 0, 0, 'YXZ');
    _aq.setFromEuler(_ae);
    _aq2.copy(this.torso.quaternion).multiply(this.armR.quaternion).invert();
    this.hand.quaternion.copy(_aq2.multiply(_aq));
    this.hand.updateMatrix();
    // Left hand to the support point.
    if (rig) {
      _at.copy(rig.fore).applyMatrix4(this.hand.matrix).applyMatrix4(this.armR.matrix);
      const d = pointArm(this.armL, _at);
      this.armL.scale.y = Math.max(0.8, Math.min(1.22, d / (9 * P)));
    } else {
      this.armL.rotation.order = 'YXZ';
      this.armL.rotation.set(Math.PI / 2 + p, -0.62, 0);
      this.armL.scale.y = 1;
    }
  }
}

// The right arm on its own, for the first-person view. Origin at the top
// of the shoulder, hanging down -y, front toward -z.
export function createFirstPersonArm({ team = 0, name = 'player', look = null, color = null } = {}) {
  const atlas = new SkinAtlas(64, 32);
  const L = resolveLook(name, look);
  const c = color ?? (team >= 0 ? TEAMS[team].hex : (L.color ?? '#3f7bff'));
  const paint = playerPainters(L, typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c);
  const geo = atlas.box(4, 12, 4, (f, c, W, H) => paint.arm(f, c, W, H, 'R'));
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, atlas.material());
  m.position.y = -6 * P;
  g.add(m);
  return g;
}

// ------------------------------------------------------------- Dream Bed

export function createBedModel(team) {
  const g = new THREE.Group();
  const color = TEAMS[team].hex;
  const wood = lambert(0xc98a4b), woodDark = lambert(0x8e5a2c);
  const quilt = lambert(color);
  const quiltLight = lambert(new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45).getHex());
  const cream = lambert(0xfff6e4), white = lambert(0xffffff);

  for (const [x, z] of [[-0.42, -0.9], [0.42, -0.9], [-0.42, 0.9], [0.42, 0.9]]) g.add(box(0.12, 0.18, 0.12, woodDark, x, 0.09, z));
  g.add(box(1.0, 0.13, 2.0, wood, 0, 0.235, 0));
  g.add(box(0.92, 0.14, 1.88, cream, 0, 0.37, 0));
  g.add(box(0.98, 0.1, 1.3, quilt, 0, 0.47, 0.3));
  g.add(box(0.985, 0.11, 0.16, quiltLight, 0, 0.475, -0.3));
  for (const sx of [-1, 1]) g.add(box(0.02, 0.2, 1.3, quilt, sx * 0.495, 0.38, 0.3));
  g.add(box(0.98, 0.2, 0.02, quilt, 0, 0.38, 0.945));
  const star = new THREE.Group();
  star.position.set(0, 0.525, 0.38);
  star.add(box(0.34, 0.012, 0.07, quiltLight));
  star.add(box(0.07, 0.012, 0.34, quiltLight));
  const diag = box(0.2, 0.012, 0.2, quiltLight);
  diag.rotation.y = Math.PI / 4;
  star.add(diag);
  g.add(star);

  const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 8), white);
  pillow.scale.set(0.72, 0.2, 0.36);
  pillow.position.set(0, 0.5, -0.66);
  g.add(pillow);

  g.add(box(1.04, 0.5, 0.1, wood, 0, 0.47, -0.97));
  g.add(box(0.62, 0.26, 0.02, quilt, 0, 0.52, -0.915));
  g.add(box(1.04, 0.3, 0.08, wood, 0, 0.33, 0.97));
  for (const sx of [-1, 1]) {
    g.add(box(0.13, 0.76, 0.13, woodDark, sx * 0.5, 0.38, -0.97));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), quilt);
    knob.position.set(sx * 0.5, 0.82, -0.97);
    g.add(knob);
  }

  // Floating crystal: lets you spot the bed from across the map.
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.55, flatShading: true }),
  );
  crystal.scale.y = 1.5;
  crystal.position.set(0, 1.45, -0.2);
  g.add(crystal);
  const glow = glowSprite(color, 1.4);
  glow.position.copy(crystal.position);
  g.add(glow);

  g.userData.update = (t) => {
    crystal.rotation.y = t * 1.6;
    crystal.position.y = 1.45 + Math.sin(t * 2) * 0.08;
    glow.position.y = crystal.position.y;
    glow.material.opacity = 0.55 + Math.sin(t * 3) * 0.15;
  };
  return g;
}

// ------------------------------------------------------------- NPCs

// The shopkeeper: a green goblin merchant in a purple hood with a pack of wares.
function goblinPainters(rand) {
  const skin = '#7cc35a', robe = '#5b3fa6', gold = '#ffcf3a', belt = '#6b3f1c';
  return {
    skin,
    head(face, ctx, W, H) {
      speckle(ctx, W, H, skin, rand, 0.08, 0.05);
      if (face !== 'front') return;
      fill(ctx, 2, 5, 4, 1, '#3d6b2a'); fill(ctx, 10, 5, 4, 1, '#3d6b2a');
      fill(ctx, 2, 6, 3, 4, '#ffe066'); fill(ctx, 11, 6, 3, 4, '#ffe066');
      fill(ctx, 3, 7, 2, 2, '#1b1b22'); fill(ctx, 11, 7, 2, 2, '#1b1b22');
      fill(ctx, 3, 7, 1, 1, '#ffffff'); fill(ctx, 11, 7, 1, 1, '#ffffff');
      fill(ctx, 7, 8, 2, 4, skin, 0.8); fill(ctx, 6, 10, 4, 1, skin, 0.72);
      fill(ctx, 4, 12, 8, 2, '#3a1c1c');
      for (const x of [5, 7, 9]) fill(ctx, x, 12, 1, 1, '#f6f2e0');
      fill(ctx, 4, 11, 1, 1, '#3a1c1c'); fill(ctx, 11, 11, 1, 1, '#3a1c1c');
    },
    hat(face, ctx, W, H) {
      // The hood frames the face.
      if (face === 'bottom') return;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (face === 'front' && y >= 4 && x >= 2 && x <= 13) continue;
        if ((face === 'right' || face === 'left') && y > 12) continue;
        fill(ctx, x, y, 1, 1, robe, 1 + (rand() - 0.5) * 0.1);
      }
      if (face === 'front') { fill(ctx, 2, 3, 12, 1, gold); fill(ctx, 1, 4, 1, 12, gold); fill(ctx, 14, 4, 1, 12, gold); }
    },
    body(face, ctx, W, H) {
      speckle(ctx, W, H, robe, rand, 0.08, 0.12);
      if (face === 'top' || face === 'bottom') return;
      fill(ctx, 0, 13, W, 3, belt);
      fill(ctx, 0, H - 2, W, 2, gold);
      if (face === 'front') {
        fill(ctx, 7, 0, 2, 13, robe, 1.25);
        fill(ctx, 6, 0, 1, 13, gold); fill(ctx, 9, 0, 1, 13, gold);
        fill(ctx, 6, 13, 4, 3, gold); fill(ctx, 7, 14, 2, 1, '#8a6a10');
      }
    },
    arm(face, ctx, W, H) {
      speckle(ctx, W, H, robe, rand, 0.08, 0.08);
      if (face === 'top') return;
      if (face === 'bottom') return speckle(ctx, W, H, skin, rand, 0.06, 0);
      fill(ctx, 0, 15, W, 2, gold);
      ctx.save(); ctx.translate(0, 17); speckle(ctx, W, 7, skin, rand, 0.06, 0); ctx.restore();
    },
    leg(face, ctx, W, H) {
      speckle(ctx, W, H, '#3a2f4a', rand, 0.08, 0.05);
      if (face === 'top') return;
      if (face === 'bottom') return fill(ctx, 0, 0, W, H, '#3d2615');
      fill(ctx, 0, 18, W, 6, '#6b4325');
      fill(ctx, 0, 18, W, 1, '#8a5a32');
      fill(ctx, 0, H - 1, W, 1, '#3d2615');
    },
  };
}

// The upgrades NPC: a bearded tinker with goggles, apron and a hammer.
function tinkerPainters(rand) {
  const skin = '#f0c29b', beard = '#c8642a', shirt = '#4a6fd8', apron = '#7a4f2e';
  return {
    skin, beard,
    head(face, ctx, W, H) {
      speckle(ctx, W, H, skin, rand, 0.06, 0.05);
      if (face === 'top') return speckle(ctx, W, H, '#5a3a22', rand, 0.1, 0);
      if (face === 'back' || face === 'right' || face === 'left') {
        fill(ctx, 0, 0, W, 4, '#5a3a22');
        if (face !== 'back') fill(ctx, face === 'right' ? W - 4 : 0, 9, 4, 7, beard);
        return;
      }
      fill(ctx, 0, 0, W, 4, '#5a3a22');
      fill(ctx, 2, 6, 4, 2, beard, 0.85); fill(ctx, 10, 6, 4, 2, beard, 0.85);
      fill(ctx, 4, 8, 2, 2, '#1b1b22'); fill(ctx, 10, 8, 2, 2, '#1b1b22');
      fill(ctx, 4, 8, 1, 1, '#ffffff'); fill(ctx, 10, 8, 1, 1, '#ffffff');
      fill(ctx, 6, 9, 4, 3, '#e8a08a');
      fill(ctx, 2, 11, 12, 5, beard);
      fill(ctx, 4, 11, 8, 1, beard, 0.8);
    },
    hat(face, ctx, W) {
      // Goggle strap all round the head.
      if (face === 'top' || face === 'bottom') return;
      fill(ctx, 0, 4, W, 2, '#2b2a33');
    },
    body(face, ctx, W, H) {
      speckle(ctx, W, H, shirt, rand, 0.08, 0.1);
      if (face === 'top' || face === 'bottom') return;
      fill(ctx, 0, 14, W, 2, '#3a2a1e');
      if (face === 'front') {
        for (let y = 4; y < H; y++) for (let x = 2; x < 14; x++) fill(ctx, x, y, 1, 1, apron, 1 + (rand() - 0.5) * 0.1);
        fill(ctx, 3, 0, 1, 4, apron); fill(ctx, 12, 0, 1, 4, apron);
        fill(ctx, 5, 17, 6, 4, apron, 0.8);
        fill(ctx, 2, 14, 12, 2, '#3a2a1e');
        fill(ctx, 7, 14, 2, 2, '#c9ced8');
        fill(ctx, 0, 0, W, 1, beard);
      }
    },
    arm(face, ctx, W, H) {
      speckle(ctx, W, H, skin, rand, 0.06, 0.05);
      if (face === 'bottom') return;
      speckle(ctx, W, 8, shirt, rand, 0.08, 0);
      if (face === 'top') return;
      fill(ctx, 0, 8, W, 2, shirt, 1.25);
      for (let k = 0; k < 4; k++) fill(ctx, Math.floor(rand() * W), 11 + Math.floor(rand() * 8), 1, 1, beard, 0.8);
    },
    leg(face, ctx, W, H) {
      speckle(ctx, W, H, '#5a4632', rand, 0.08, 0.05);
      if (face === 'top') return;
      if (face === 'bottom') return fill(ctx, 0, 0, W, H, '#2a1d14');
      fill(ctx, 0, 18, W, 6, '#3a2a1e');
      if (face === 'front') fill(ctx, 0, 21, W, 3, '#9aa2b2');
    },
  };
}

export function createNPC(kind) {
  const trader = kind === 'shop';
  const rand = mulberry32(trader ? 11 : 23);
  const atlas = new SkinAtlas();
  const paint = trader ? goblinPainters(rand) : tinkerPainters(rand);
  const h = buildHumanoid(atlas, paint);
  const g = h.root;
  const extra = (geo, parent, x, y, z) => { const m = h.mesh(geo, x, y, z); parent.add(m); return m; };
  const solid = (c) => (face, ctx, W, H) => speckle(ctx, W, H, c, rand, 0.1, 0.05);

  if (trader) {
    // Pointy ears.
    for (const s of [-1, 1]) {
      const ear = extra(atlas.box(1, 3, 3, solid(paint.skin)), h.head, s * 6 * P, 4.5 * P, 0.5 * P);
      ear.rotation.z = s * 0.55;
    }
    // Pouches on the belt.
    for (const s of [-1, 1]) extra(atlas.box(2, 3, 2, (f, ctx, W, H) => { speckle(ctx, W, H, '#7a4a24', rand, 0.1, 0); fill(ctx, 0, 0, W, 1, '#ffcf3a'); }), h.torso, s * 3 * P, 4 * P, -3 * P);
    // Backpack full of wares.
    const pack = extra(atlas.box(8, 10, 4, (f, ctx, W, H) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fill(ctx, x, y, 1, 1, '#c98340', (1 + (rand() - 0.5) * 0.08) * (y % 6 === 5 ? 0.62 : 1));
      if (f === 'back' || f === 'front') { fill(ctx, 2, 0, 2, H, '#5a3414'); fill(ctx, 12, 0, 2, H, '#5a3414'); fill(ctx, 6, 8, 4, 3, '#cfd4de'); }
    }), h.torso, 0, 6.5 * P, 4 * P);
    const sword = heldItemObject('iron_sword');
    sword.scale.setScalar(0.55);
    sword.rotation.set(0, Math.PI / 2, 0.5);
    sword.position.set(0.1, 0.42, 0.02);
    pack.add(sword);
    const pick = heldItemObject('wood_pickaxe');
    pick.scale.setScalar(0.5);
    pick.rotation.set(0, Math.PI / 2, -0.2);
    pick.position.set(-0.12, 0.38, -0.02);
    pack.add(pick);
    const coins = heldItemObject('gold');
    coins.scale.setScalar(0.45);
    coins.rotation.set(0, Math.PI / 2, 0);
    coins.position.set(0, 0.02, -0.12);
    h.hand.add(coins);
  } else {
    // Bushy beard, goggles and a hammer.
    extra(atlas.box(8, 5, 2, (f, ctx, W, H) => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (f === 'front' && y === H - 1 && (x < 2 || x > 13)) continue;
        fill(ctx, x, y, 1, 1, paint.beard, (1 + (rand() - 0.5) * 0.16) * (x % 3 === 0 ? 0.88 : 1));
      }
    }), h.head, 0, 1.5 * P, -5 * P);
    for (const s of [-1, 1]) {
      extra(atlas.box(3, 3, 1, (f, ctx, W, H) => { fill(ctx, 0, 0, W, H, '#2b2a33'); if (f === 'front') { fill(ctx, 1, 1, W - 2, H - 2, '#8ff3ff'); fill(ctx, 1, 1, 2, 1, '#e8ffff'); } }), h.head, s * 2 * P, 5.5 * P, -4.6 * P);
    }
    const hammer = new THREE.Group();
    extra(atlas.box(1, 9, 1, solid('#8a5a32')), hammer, 0, 0, 0);
    extra(atlas.box(4, 2, 2, (f, ctx, W, H) => { speckle(ctx, W, H, '#9aa2b2', rand, 0.1, 0); fill(ctx, 0, 0, W, 1, '#d5dbe6'); }), hammer, 0, 4.5 * P, 0);
    hammer.rotation.x = Math.PI / 2 - 0.3;
    hammer.position.set(0, 0, -0.12);
    h.hand.add(hammer);
    extra(atlas.box(1, 3, 1, solid('#b8c0cc')), h.torso, -3.5 * P, 3.5 * P, -2.5 * P);
  }

  h.armR.rotation.x = 0.35;
  const label = makeLabel(trader
    ? [{ text: 'ITEM SHOP', color: '#8dffb0', size: 30 }, { text: '[E]', color: '#ffe26a', size: 22 }]
    : [{ text: 'TEAM UPGRADES', color: '#a9bcff', size: 30 }, { text: '[E]', color: '#ffe26a', size: 22 }], { scale: 0.7 });
  label.sprite.position.y = 2.45;
  g.add(label.sprite);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  g.userData.head = h.head;
  g.userData.update = (t) => {
    h.torso.scale.y = 1 + Math.sin(t * 2.2) * 0.012;
    h.head.rotation.y = Math.sin(t * 0.5) * 0.45;
    h.head.rotation.x = Math.sin(t * 0.37) * 0.08;
    h.armL.rotation.x = Math.sin(t * 1.1) * 0.06;
    h.armR.rotation.x = 0.35 + Math.sin(t * 1.3) * 0.05;
  };
  return g;
}

// ------------------------------------------------------------- generators

export function createGeneratorModel(kind) {
  const g = new THREE.Group();
  const gold = kind === 'gold';
  const color = gold ? 0xffcf3a : 0x5ff0ff;
  const gem = new THREE.Group();
  if (gold) {
    const bar = lambert(0xffcf3a, 0.35), top = lambert(0xfff0a0, 0.4);
    for (const [x, y] of [[-0.24, 0], [0.24, 0], [0, 0.2]]) {
      gem.add(box(0.44, 0.18, 0.26, bar, x, y, 0));
      gem.add(box(0.36, 0.02, 0.2, top, x, y + 0.1, 0));
    }
    gem.position.y = 1.5;
  } else {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.45, flatShading: true }));
    m.scale.set(1, 1.25, 1);
    gem.add(m);
    gem.position.y = 1.5;
  }
  g.add(gem);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 24), lambert(color, 0.6));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.12;
  g.add(ring);
  const glow = glowSprite(color, 2.2);
  glow.position.y = 1.5;
  g.add(glow);

  const name = gold ? 'Gold' : 'Diamond';
  const tone = gold ? '#ffd23f' : '#6ff3ff';
  const lines = (tier, seconds) => [
    { text: `Tier ${['I', 'II', 'III'][Math.max(1, Math.min(3, tier)) - 1]}`, color: '#ffe26a', size: 26 },
    { text: name, color: tone, size: 38 },
    { text: `Spawns in ${seconds}s`, color: '#ffffff', size: 24, weight: 600 },
  ];
  const label = makeLabel(lines(1, gold ? 30 : 65), { background: null });
  label.sprite.position.y = 3.1;
  g.add(label.sprite);

  g.userData.label = label;
  g.userData.setInfo = (tier, seconds) => label.set(lines(tier, seconds));
  g.userData.update = (t) => {
    gem.rotation.y = t * 1.3;
    gem.position.y = 1.5 + Math.sin(t * 1.8) * 0.1;
    glow.position.y = gem.position.y;
    ring.rotation.z = t * 0.8;
  };
  return g;
}

export function createForgeGlow() {
  const g = new THREE.Group();
  const glow = glowSprite(0xff9a3c, 3.2);
  glow.position.y = 0.4;
  g.add(glow);
  g.userData.update = (t) => { glow.material.opacity = 0.5 + Math.sin(t * 4) * 0.12; };
  return g;
}

// Big crystal that floats over the waiting lobby, cycling team colors.
export function createLobbyCrystal() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5, flatShading: true });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0), mat);
  gem.scale.y = 1.6;
  g.add(gem);
  const inner = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat);
    g.add(m);
    inner.push(m);
  }
  const glow = glowSprite(0xffffff, 7);
  g.add(glow);
  const c = new THREE.Color();
  g.userData.update = (t) => {
    gem.rotation.y = t * 0.6;
    gem.position.y = Math.sin(t * 1.2) * 0.25;
    const k = (((t * 0.25) % TEAMS.length) + TEAMS.length) % TEAMS.length;
    const a = new THREE.Color(TEAMS[Math.floor(k)].hex), b = new THREE.Color(TEAMS[(Math.floor(k) + 1) % TEAMS.length].hex);
    c.copy(a).lerp(b, k % 1);
    mat.color.copy(c); mat.emissive.copy(c);
    glow.material.color.copy(c);
    inner.forEach((m, i) => {
      const ang = t * 1.4 + (i * Math.PI * 2) / 3;
      m.position.set(Math.cos(ang) * 2.4, Math.sin(t * 2 + i) * 0.5, Math.sin(ang) * 2.4);
      m.rotation.y = t * 3;
    });
  };
  return g;
}

export { pixelTexture, box, boxGeo, SkinAtlas, buildHumanoid, P as SKIN_PX, speckle, fill, css, blend };
