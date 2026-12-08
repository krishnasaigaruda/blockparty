// MOD REGISTRY: turns validated mod manifests (schema.js) into real game
// content, and takes it all out again.
//
//  - blocks: ids come from the reserved range MOD_BASE..MOD_END in blocks.js,
//    never from buildset.js. Each "modId:blockKey" keeps the same id on this
//    machine (table in localStorage "bp-mod-ids"); worlds save the table so
//    they can be remapped elsewhere. Ids of mods that are not loaded stay the
//    "Missing Mod Block" placeholder.
//  - textures are painted into spare atlas slots (textures.js setModTile)
//  - liquids: a source id plus up to 4 flowing ids, run by survival/fluids.js
//  - items "modId:key", recipes into BASE_RECIPES, smelting into SMELT,
//    mobs into MOBS as box models (pets.js buildCreature)
import { B, BLOCKS, MOD_BASE, MOD_END, defineModBlock, missingModBlock } from '../engine/world/blocks.js';
import { ITEMS } from '../engine/game/items.js';
import { getAtlas, MOD_GLOW } from '../engine/world/textures.js';
import { clearModSprites, spriteShapes } from '../engine/render/sprites.js';
import { MOBS, LIGHT_BLOCKS } from '../game/mobs.js';
import { resetNameTables } from '../game/commandblock.js';
import { registerFluid, unregisterFluid } from '../modes/survival/fluids.js';
import { BASE_RECIPES, shaped, bag } from '../modes/survival/crafting.js';
import { SMELT } from '../modes/survival/common.js';

const TABLE_KEY = 'bp-mod-ids';
const FLOWS = 4;   // a liquid always reserves 1 source + 4 flowing ids

let applied = null;   // { mods, blockIds: Set, items: [], recipes: [], smelt: [[k, prev]], mobs: [], fluids: [], lights: [], keyToId: {} }
let rev = 0;

// ------------------------------------------------------------ the id table

function loadTable() { try { const t = JSON.parse(localStorage.getItem(TABLE_KEY) || '{}'); return t && typeof t === 'object' ? t : {}; } catch { return {}; } }
function saveTable(t) { try { localStorage.setItem(TABLE_KEY, JSON.stringify(t)); } catch { /* storage full: ids still work this session */ } }

// Ids for "modId:key" (n consecutive ids for liquids). forced: the host's
// table (a joiner uses exactly the host's ids and keeps nothing).
function allocator(forced) {
  const table = forced ? { ...forced } : loadTable();
  const used = new Set(Object.values(table));
  let dirty = false;
  const freeRun = (n) => {
    for (let id = MOD_BASE + 1; id + n <= MOD_END; id++) {
      let ok = true;
      for (let k = 0; k < n; k++) if (used.has(id + k)) { ok = false; id += k; break; }
      if (ok) return id;
    }
    return -1;
  };
  return {
    table,
    get(key, n = 1) {
      const keys = n === 1 ? [key] : [key, ...Array.from({ length: n - 1 }, (_, i) => `${key}#${i + 1}`)];
      const have = keys.map((k) => table[k]);
      if (have.every((v, i) => Number.isInteger(v) && v === have[0] + i)) return have[0];
      if (forced) return -1;
      const id = freeRun(n);
      if (id < 0) return -1;
      keys.forEach((k, i) => { table[k] = id + i; used.add(id + i); });
      dirty = true;
      return id;
    },
    commit() { if (dirty && !forced) saveTable(table); },
  };
}

// "modId:key" for every allocated id (saved with worlds).
export function modIdTable() { return { ...loadTable(), ...(applied?.forced ?? {}) }; }

// A saved world's ids (its table) -> ids on this machine. Unknown keys get
// fresh ids that stay "Missing Mod Block" until that mod is installed.
export function remapper(savedTable) {
  if (!savedTable || typeof savedTable !== 'object') return null;
  const al = allocator(applied?.forced ?? null);
  const map = new Map();
  for (const [key, id] of Object.entries(savedTable)) {
    if (!Number.isInteger(id) || id <= MOD_BASE || id >= MOD_END || typeof key !== 'string') continue;
    let now = al.table[key];
    if (!Number.isInteger(now)) { const base = key.replace(/#\d+$/, ''); al.get(base, key === base ? 1 : FLOWS + 1); now = al.table[key]; }
    if (Number.isInteger(now) && now !== id) map.set(id, now);
  }
  al.commit();
  return map.size ? (id) => (id > MOD_BASE && id < MOD_END ? map.get(id) ?? id : id) : null;
}

export const activeMods = () => applied?.mods ?? [];
export const activeIds = () => ({ ...(applied?.keyToId ?? {}) });

// ------------------------------------------------------------ references

// "stick", "block:STONE", "block:42", "modid:key" (own items / blocks) -> an
// inventory id, or null.
export function makeResolver(keyToId, modItems) {
  return (ref, fromMod) => {
    if (ref == null || ref === 'none') return null;
    const s = String(ref);
    const m = /^([a-z0-9_]+):([a-z0-9_]+)$/.exec(s);
    if (m && m[1] !== 'block') {
      if (keyToId[s] != null) return `block:${keyToId[s]}`;
      if (modItems.has(s) || ITEMS[s]) return s;
      return null;
    }
    if (s.startsWith('block:')) {
      const k = s.slice(6);
      if (/^\d+$/.test(k)) return BLOCKS[Number(k)] ? s : null;
      const id = B[k] ?? B[k.toUpperCase()];
      return id != null && BLOCKS[id] ? `block:${id}` : null;
    }
    if (ITEMS[s]) return s;
    if (fromMod && keyToId[`${fromMod}:${s}`] != null) return `block:${keyToId[`${fromMod}:${s}`]}`;
    if (fromMod && modItems.has(`${fromMod}:${s}`)) return `${fromMod}:${s}`;
    return null;
  };
}

// ------------------------------------------------------------ textures

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function seedOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Light -> dark ramp of 4 colours from 1-4 given ones.
function ramp(colors) {
  const c = colors.map(hexRgb);
  if (c.length === 1) return [mixc(c[0], [255, 255, 255], 0.35), c[0], mixc(c[0], [0, 0, 0], 0.25), mixc(c[0], [0, 0, 0], 0.5)];
  if (c.length === 2) return [mixc(c[0], [255, 255, 255], 0.2), c[0], c[1], mixc(c[1], [0, 0, 0], 0.35)];
  if (c.length === 3) return [c[0], c[1], c[2], mixc(c[2], [0, 0, 0], 0.35)];
  return c;
}

function canvas64() { const cv = document.createElement('canvas'); cv.width = cv.height = 64; return cv; }

// Value noise on a wrapping grid (tiles seamlessly).
function noiseFn(r, cell) {
  const n = 64 / cell, g = Array.from({ length: n * n }, () => r());
  const at = (x, y) => g[((y % n + n) % n) * n + ((x % n + n) % n)];
  return (x, y) => {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

function paintPattern(colors, pattern, seed) {
  const cv = canvas64(), ctx = cv.getContext('2d'), img = ctx.createImageData(64, 64), d = img.data;
  const R = ramp(colors), r = rng(seed);
  const n1 = noiseFn(r, 16), n2 = noiseFn(r, 8), n3 = noiseFn(r, 4);
  const shade = (t) => { t = Math.max(0, Math.min(0.999, t)); const k = t * 3, i = Math.floor(k); return mixc(R[i], R[i + 1], k - i); };
  const set = (x, y, c, a = 255) => { const i = (y * 64 + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a; };
  const fbm = (x, y) => n1(x, y) * 0.5 + n2(x, y) * 0.3 + n3(x, y) * 0.2;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    let t = fbm(x, y), a = 255;
    switch (pattern) {
      case 'smooth': t = 0.35 + (n1(x, y) - 0.5) * 0.25; break;
      case 'noise': t = 0.2 + t * 0.55 + (r() - 0.5) * 0.12; break;
      case 'stone': t = 0.25 + t * 0.5 + (n3(x * 2, y * 2) > 0.78 ? 0.25 : 0); break;
      case 'bricks': { const row = y >> 3, off = row % 2 ? 8 : 0; const mortar = y % 8 === 7 || (x + off) % 16 === 15; t = mortar ? 0.92 : 0.25 + t * 0.35; break; }
      case 'planks': { const row = y >> 4; const seam = y % 16 === 15 || (x + row * 23) % 64 === 0; t = seam ? 0.95 : 0.25 + n2(x * 0.3, y * 3) * 0.45; break; }
      case 'ore': t = 0.45 + (t - 0.5) * 0.3; if (n3(x, y) > 0.72) t = 0.02 + r() * 0.08; break;
      case 'stripes': t = ((x + y) >> 3) % 2 ? 0.25 + t * 0.15 : 0.6 + t * 0.15; break;
      case 'dots': t = 0.55 + (t - 0.5) * 0.2; if (((x % 16) - 8) ** 2 + ((y % 16) - 8) ** 2 < 10) t = 0.05; break;
      case 'crystal': { const f = Math.abs(((x + y * 0.6) % 22) - 11) / 11; t = 0.1 + f * 0.7 + (t - 0.5) * 0.25; break; }
      case 'glow': { const e = Math.min(x, y, 63 - x, 63 - y); t = e < 4 ? 0.85 : 0.05 + t * 0.35; break; }
      case 'liquid': t = 0.15 + n1(x, y + Math.sin(x / 9) * 4) * 0.55; a = 215; break;
      case 'leaves': t = 0.2 + t * 0.6; if (n3(x, y) < 0.22) a = 0; break;
      default: break;
    }
    set(x, y, shade(t), a);
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function paintPixels(pixels, palette) {
  const cv = canvas64(), ctx = cv.getContext('2d');
  pixels.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && palette[ch]) { ctx.fillStyle = palette[ch]; ctx.fillRect(x * 4, y * 4, 4, 4); } }));
  return cv;
}

function paintPng(url) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { const cv = canvas64(), ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.drawImage(img, 0, 0, 64, 64); res(cv); };
    img.onerror = () => res(null);
    img.src = url;
  });
}

async function paintTexture(tex, seed) {
  if (tex.png) return (await paintPng(tex.png)) ?? paintPattern(['#ff7ad9'], 'dots', seed);
  if (tex.pixels) return paintPixels(tex.pixels, tex.palette);
  return paintPattern(tex.colors, tex.pattern ?? 'noise', seed);
}
const hasHoles = (tex) => !!tex?.pixels?.some((r) => r.includes('.')) || tex?.pattern === 'leaves';

// ------------------------------------------------------------ apply / remove

export function unapplyMods() {
  if (!applied) return;
  for (const id of applied.blockIds) missingModBlock(id);
  for (const id of applied.items) delete ITEMS[id];
  for (const r of applied.recipes) { const i = BASE_RECIPES.indexOf(r); if (i >= 0) BASE_RECIPES.splice(i, 1); }
  for (const [k, prev] of applied.smelt.reverse()) { if (prev === undefined) delete SMELT[k]; else SMELT[k] = prev; }
  for (const k of applied.mobs) delete MOBS[k];
  for (const f of applied.fluids) unregisterFluid(f);
  for (const id of applied.lights) LIGHT_BLOCKS.delete(id);
  for (const t of applied.glow) MOD_GLOW.delete(t);
  applied = null;
  resetNameTables();
  clearModSprites();
}

// Load these manifests (already validated). o.forced = the host's id table.
// Returns { errors: [text] } (problems that did not stop the rest loading).
export async function applyMods(mods, o = {}) {
  unapplyMods();
  const errors = [];
  if (!mods?.length) return { errors };
  rev++;
  const al = allocator(o.forced ?? null);
  const A = applied = { mods: [], blockIds: new Set(), items: [], recipes: [], smelt: [], mobs: [], fluids: [], lights: [], glow: [], keyToId: {}, forced: o.forced ?? null };
  const atlas = getAtlas();
  const shapes = new Set(spriteShapes());
  const modItems = new Set();
  // Pass 1: ids, so mods can refer to each other's blocks.
  for (const m of mods) {
    if (mods.filter((x) => x.id === m.id).length > 1 && A.mods.some((x) => x.id === m.id)) continue;
    for (const b of m.blocks) {
      const key = `${m.id}:${b.key}`;
      const id = al.get(key, b.liquid ? FLOWS + 1 : 1);
      if (id < 0) { errors.push(`${m.name}: no free block id for ${b.name}${o.forced ? ' (the host did not send it)' : ''}`); continue; }
      A.keyToId[key] = id;
      if (b.liquid) for (let i = 1; i <= FLOWS; i++) A.keyToId[`${key}#${i}`] = id + i;
    }
    for (const it of m.items) modItems.add(`${m.id}:${it.key}`);
    for (const b of m.blocks) if (b.liquid?.bucket) modItems.add(`${m.id}:${b.key}_bucket`);
    A.mods.push(m);
  }
  al.commit();
  const resolve = makeResolver(A.keyToId, modItems);
  // Pass 2: textures and blocks.
  for (const m of A.mods) {
    for (const b of m.blocks) {
      const key = `${m.id}:${b.key}`, id = A.keyToId[key];
      if (id == null) continue;
      const tiles = {};
      for (const face of ['top', 'bottom', 'side']) {
        const tex = b[face] ?? b.texture, name = `mod:${key}:${b[face] ? face : 'all'}`;
        if (!atlas.has(name) || !A.painted?.has(name)) {
          const cv = await paintTexture(tex, seedOf(name));
          if (!atlas.setModTile(name, cv)) { errors.push(`${m.name}: too many mod textures, ${b.name} uses the placeholder`); tiles[face] = 'mod_missing'; continue; }
          (A.painted ??= new Set()).add(name);
        }
        tiles[face] = name;
        if (b.light > 0) { MOD_GLOW.set(name, Math.min(1.25, b.light / 11)); A.glow.push(name); }
      }
      const tex = b.texture;
      const render = b.liquid ? 'liquid' : b.cross ? 'cross' : b.transparent ? 'glass' : hasHoles(tex) ? 'cutout' : 'cube';
      const common = {
        name: b.name, tiles, render, hardness: b.liquid ? Infinity : b.hardness, tool: b.tool === 'none' ? null : b.tool, needsTool: b.needsTool, blast: 0,
        solid: b.liquid || b.cross ? false : b.solid, opaque: render === 'cube' && b.solid, damage: b.liquid ? b.liquid.damage : b.damage, bounce: b.bounce, slip: b.slip,
        holes: render === 'cutout', liquid: !!b.liquid,
      };
      if (b.drop === 'none') common.drop = null;
      else if (b.drop) { const d = resolve(b.drop, m.id); if (d) common.drop = d; else errors.push(`${m.name}: ${b.name} drops "${b.drop}", which does not exist`); }
      const extra = { modKey: key, modId: m.id, modRev: rev, cat: 'mods', light: b.light || 0, lightColor: b.light ? hexRgb(b.lightColor).map((v) => v / 255) : null };
      if (b.liquid) {
        const fluid = key;
        const L = b.liquid, max = Math.min(FLOWS, L.spread);
        defineModBlock(id, { ...common, drop: null });
        Object.assign(BLOCKS[id], extra, { fluid, flow: 0, burns: L.burns });
        A.blockIds.add(id);
        for (let i = 1; i <= FLOWS; i++) {
          defineModBlock(id + i, { ...common, name: `Flowing ${b.name}`, drop: null, variantOf: id, liquidH: Math.max(0.15, 0.8 - (i - 1) * (0.6 / max)), flow: i, fluid });
          Object.assign(BLOCKS[id + i], extra, { burns: L.burns });
          A.blockIds.add(id + i);
        }
        registerFluid(fluid, { src: id, flow: id + 1, max, delay: L.speed });
        A.fluids.push(fluid);
        if (L.bucket) {
          const bid = `${m.id}:${b.key}_bucket`, c = ramp(tex.colors ?? ['#7ad8ff'])[1];
          ITEMS[bid] = { id: bid, name: `Bucket of ${b.name}`, kind: 'bucket', fill: fluid, sprite: 'bucket', stack: 1, modId: m.id,
            palette: { a: '#ffffff', b: '#c9d0da', c: '#7e8796', x: `rgb(${c.join(',')})`, y: `rgb(${mixc(c, [255, 255, 255], 0.4).join(',')})` }, hint: `Right-click to pour the ${b.name} out` };
          BLOCKS[id].bucketItem = bid;
          A.items.push(bid);
        }
      } else {
        defineModBlock(id, common);
        Object.assign(BLOCKS[id], extra);
        A.blockIds.add(id);
      }
      if (b.light >= 7) { LIGHT_BLOCKS.add(id); A.lights.push(id); }
    }
    // Items.
    for (const it of m.items) {
      const id = `${m.id}:${it.key}`;
      const tool = ['sword', 'pickaxe', 'axe', 'shovel'].includes(it.kind);
      const sprite = it.sprite && shapes.has(it.sprite) ? it.sprite : ({ food: 'apple', sword: 'sword', pickaxe: 'pickaxe', axe: 'axe', shovel: 'shovel', throw: 'pearl', potion: 'potion' }[it.kind] ?? 'gem');
      if (it.sprite && !shapes.has(it.sprite) && !it.pixels) errors.push(`${m.name}: ${it.name} uses an unknown icon shape "${it.sprite}"`);
      const def = { id, name: it.name, kind: it.kind, stack: tool ? 1 : it.kind === 'potion' ? 1 : it.stack, sprite, rgb: it.color, modId: m.id, hint: it.hint || undefined };
      if (it.pixels) { const P = it.pixels; def.shapeFn = (x, y) => { const ch = P[Math.floor(y)]?.[Math.floor(x)]; return ch && ch !== '.' ? ch : null; }; def.palette = it.palette; delete def.rgb; }
      if (it.kind === 'sword') Object.assign(def, { damage: it.damage, knockback: it.knockback || undefined, tier: it.tier });
      if (it.kind === 'pickaxe' || it.kind === 'axe' || it.kind === 'shovel') Object.assign(def, { tier: it.tier, speed: it.speed, damage: it.damage });
      if (it.kind === 'food') Object.assign(def, { food: it.food, saturation: it.saturation });
      if (it.effect && (it.kind === 'food' || it.kind === 'potion' || it.kind === 'throw')) Object.assign(def, { effect: it.effect.name, ticks: Math.round(it.effect.seconds * 20), level: it.effect.level });
      if (it.kind === 'throw') Object.assign(def, { throwKind: it.effect && it.throw === 'snowball' ? 'splash' : it.throw });
      ITEMS[id] = def;
      A.items.push(id);
    }
  }
  // Pass 3: recipes, smelting, mobs (everything exists now).
  for (const m of A.mods) {
    for (const [i, r] of m.recipes.entries()) {
      const out = resolve(r.out, m.id);
      if (!out) { errors.push(`${m.name}: recipe ${i + 1} makes "${r.out}", which does not exist`); continue; }
      try {
        let rec;
        if (r.shape) {
          const keys = {}; let bad = null;
          for (const [ch, ref] of Object.entries(r.keys)) { const v = resolve(ref, m.id); if (!v) bad = ref; keys[ch] = v; }
          if (bad) { errors.push(`${m.name}: recipe for ${r.out} needs "${bad}", which does not exist`); continue; }
          rec = shaped(out, r.count, r.shape, keys);
        } else {
          const items = []; let bad = null;
          for (const [ref, n] of r.bag) { const v = resolve(ref, m.id); if (!v) bad = ref; items.push([v, n]); }
          if (bad) { errors.push(`${m.name}: recipe for ${r.out} needs "${bad}", which does not exist`); continue; }
          rec = bag(out, r.count, items);
        }
        rec.mod = m.id;
        BASE_RECIPES.push(rec);
        A.recipes.push(rec);
      } catch (e) { errors.push(`${m.name}: recipe ${i + 1} could not be made (${e.message})`); }
    }
    for (const [a, b] of Object.entries(m.smelting)) {
      const ia = resolve(a, m.id), ib = resolve(b, m.id);
      if (!ia || !ib) { errors.push(`${m.name}: smelting "${a}" -> "${b}" uses something that does not exist`); continue; }
      A.smelt.push([ia, SMELT[ia]]);
      SMELT[ia] = ib;
    }
    for (const mob of m.mobs) {
      const kind = `${m.id}:${mob.key}`;
      const drops = mob.drops.map(([r, lo, hi]) => [resolve(r, m.id), lo, hi]).filter((d) => d[0]);
      const rare = mob.rareDrops.map(([r, p]) => [resolve(r, m.id), p]).filter((d) => d[0]);
      MOBS[kind] = {
        name: mob.name, unit: 1 / 16, width: mob.width, height: mob.height, hp: mob.hp, damage: mob.damage, speed: mob.speed, hostile: mob.hostile,
        reach: Math.max(1.4, mob.width * 0.6 + 1), xp: Math.round(3 + mob.hp / 5), drops, rareDrops: rare, passive: mob.hostile === 'never',
        animal: mob.hostile === 'provoked' || undefined, burnsInDay: mob.burnsInDay, fly: mob.fly, fireImmune: mob.fireImmune, swims: mob.swims,
        color: parseInt(mob.boxes[0][3].slice(1), 16),
        model: { fly: mob.fly || undefined, flyHeight: 0.3, boxes: mob.boxes.map(([w, h, d, c, x, y, z, part]) => [w, h, d, parseInt(c.slice(1), 16), x, y, z, ...(part ? [part] : [])]) },
        modSpawn: mob.spawn, modId: m.id,
      };
      A.mobs.push(kind);
    }
  }
  resetNameTables();
  clearModSprites();
  o.renderer?.refreshMods?.();
  return { errors };
}
