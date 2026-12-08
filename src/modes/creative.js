// CREATIVE: a gently rolling meadow with a few sample builds to show off the
// blocks (a cottage with a pitched roof, a striped lighthouse, a pond with a
// dock, a rainbow arch, a block gallery with every block on a pedestal).
// Fly, take any block or item from the bag (E), break instantly. The world is
// saved in this browser, and friends who join can build in it too.
//
// Also home to the pieces Custom Games shares with Creative:
//  - encodeWorld / decodeWorld: a whole world as a short run-length string
//  - installWorldSync / takeWorldChunk / applyWorld: joiners get the host's
//    current world in small chunks (one network message can't carry a world)
//  - fillRegion / applyBlockList: fast bulk edits with the right remeshing
//  - creativePalette: every block (shaped ones too) and every item
//  - fixFacing: stairs, chairs and ladders turn to the way you face
//  - extra creatures and the Summon menu (J): every mob and animal, with 3D
//    pictures, spawned where you look (also used while making a custom game)
import * as THREE from 'three';
import { B, BLOCKS, isLadder, placeVariant } from '../engine/world/blocks.js';
import { ITEMS, getItem } from '../engine/game/items.js';
import { TPS } from '../engine/game/rules.js';
import { ICON } from '../ui/icons.js';
import { modelsSettled } from '../cosmetics/glb.js';
import { MOBS, createMobModel, disposeMobFx, installMobFx, mobFx, mobGoal, mobHostile, tickMobs } from '../game/mobs.js';

export const CREATIVE_SIZE = [128, 64, 128];
const GROUND = 20;                         // walking surface (top solid block at GROUND - 1)
const SPAWN = { x: 64.5, y: GROUND, z: 71.5, yaw: 0 };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Small seeded random numbers (the creative world is the same every time).
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------ world codec

function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(str) {
  const s = atob(str);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
export const utf8ToB64 = (text) => toB64(new TextEncoder().encode(text));
export const b64ToUtf8 = (b64) => new TextDecoder().decode(fromB64(b64));

// Runs of the same block: [id, length], both as 7-bit groups, base64, with a
// "w2:" prefix (16-bit block ids). Strings without the prefix are the old
// format (one byte per id) and still decode.
export function encodeWorld(data) {
  let buf = new Uint8Array(1 << 15), n = 0;
  const push = (v) => {
    if (n >= buf.length) { const nb = new Uint8Array(buf.length * 2); nb.set(buf); buf = nb; }
    buf[n++] = v;
  };
  const vint = (v) => { while (v >= 128) { push((v & 127) | 128); v = Math.floor(v / 128); } push(v); };
  for (let i = 0, len = data.length; i < len;) {
    const id = data[i];
    let j = i + 1;
    while (j < len && data[j] === id) j++;
    vint(id); vint(j - i);
    i = j;
  }
  return 'w2:' + toB64(buf.subarray(0, n));
}

// Back to cells. Unknown block ids become air (a file from a newer version).
export function decodeWorld(str, cells) {
  str = String(str ?? '');
  const v2 = str.startsWith('w2:');
  const bytes = fromB64(v2 ? str.slice(3) : str);
  const out = new Uint16Array(cells);
  let o = 0, p = 0;
  const vint = () => { let v = 0, mul = 1, b = 0; do { b = bytes[p++] ?? 0; v += (b & 127) * mul; mul *= 128; } while (b & 128 && p < bytes.length); return v; };
  while (p < bytes.length && o < cells) {
    let id = v2 ? vint() : bytes[p++];
    const run = vint();
    if (!BLOCKS[id]) id = 0;
    const end = Math.min(cells, o + run);
    if (id) out.fill(id, o, end);
    o = end;
  }
  return out;
}

// Copy a world of one size into another (the overlapping corner).
export function copyWorld(src, [ax, ay, az], dst, [bx, by, bz]) {
  const mx = Math.min(ax, bx), my = Math.min(ay, by), mz = Math.min(az, bz);
  for (let y = 0; y < my; y++) for (let z = 0; z < mz; z++) {
    const si = (y * az + z) * ax, di = (y * bz + z) * bx;
    dst.set(src.subarray(si, si + mx), di);
  }
}

// Decode `str` (a world of `size`) straight into world.data.
export function loadWorldString(world, str, size) {
  const [sx, sy, sz] = size ?? [world.sx, world.sy, world.sz];
  const data = decodeWorld(str, sx * sy * sz);
  if (sx === world.sx && sy === world.sy && sz === world.sz) world.data.set(data);
  else { world.data.fill(0); copyWorld(data, [sx, sy, sz], world.data, [world.sx, world.sy, world.sz]); }
}

// ------------------------------------------------------------ bulk edits

// Every chunk touching the box (plus a 1 block border) needs a new mesh.
function markBox(w, x0, y0, z0, x1, y1, z1) {
  const c = (v, max) => Math.max(0, Math.min(max - 1, v)) >> 4;
  for (let cy = c(y0 - 1, w.sy); cy <= c(y1 + 1, w.sy); cy++) for (let cz = c(z0 - 1, w.sz); cz <= c(z1 + 1, w.sz); cz++) for (let cx = c(x0 - 1, w.sx); cx <= c(x1 + 1, w.sx); cx++) w.dirty.add(w.chunkKey(cx, cy, cz));
}

// Fill a box without per-block bookkeeping (used for script fills on every machine).
export function fillRegion(w, x0, y0, z0, x1, y1, z1, id) {
  [x0, x1] = [Math.max(0, Math.min(x0, x1)), Math.min(w.sx - 1, Math.max(x0, x1))];
  [y0, y1] = [Math.max(0, Math.min(y0, y1)), Math.min(w.sy - 1, Math.max(y0, y1))];
  [z0, z1] = [Math.max(0, Math.min(z0, z1)), Math.min(w.sz - 1, Math.max(z0, z1))];
  if (x0 > x1 || y0 > y1 || z0 > z1) return 0;
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const row = (y * w.sz + z) * w.sx;
    w.data.fill(id, row + x0, row + x1 + 1);
    for (let x = x0; x <= x1; x++) w.placed.delete(row + x);
  }
  markBox(w, x0, y0, z0, x1, y1, z1);
  return (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
}

// Flat [x, y, z, id, ...] list of single block changes.
export function applyBlockList(w, list) {
  for (let i = 0; i + 3 < list.length; i += 4) {
    const x = list[i] | 0, y = list[i + 1] | 0, z = list[i + 2] | 0, id = list[i + 3] | 0;
    if (!w.inBounds(x, y, z) || !BLOCKS[id]) continue;
    const k = w.idx(x, y, z);
    w.data[k] = id;
    w.placed.delete(k);
    markBox(w, x, y, z, x, y, z);
  }
}

// Remesh everything, spread over frames (the renderer's own build queue).
function remeshAll(game) {
  const w = game.world, r = game.renderer;
  const keys = [];
  for (let cz = 0; cz < w.ncz; cz++) for (let cy = 0; cy < w.ncy; cy++) for (let cx = 0; cx < w.ncx; cx++) keys.push(w.chunkKey(cx, cy, cz));
  if (r && Array.isArray(r.queue)) {
    const have = new Set(r.queue);
    for (const k of keys) if (!have.has(k)) r.queue.push(k);
  } else for (const k of keys) w.dirty.add(k);
}

// ------------------------------------------------------------ joiners get the world

// One network message is limited to ~16 KB, so the world (and anything the
// mode adds) goes as base64 pieces of a JSON payload.
const PIECE = 12000;

export function sendWorldTo(game, actor, extra = null) {
  const w = game.world;
  const payload = utf8ToB64(JSON.stringify({ size: [w.sx, w.sy, w.sz], world: encodeWorld(w.data), extra }));
  const id = `${game.tickN.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const n = Math.max(1, Math.ceil(payload.length / PIECE));
  for (let i = 0; i < n; i++) game.sendTo(actor, { t: 'wsync', id, i, n, d: payload.slice(i * PIECE, (i + 1) * PIECE) });
}

// Client: collect pieces; returns the payload once every piece is here.
export function takeWorldChunk(game, m) {
  if (m?.t !== 'wsync' || typeof m.d !== 'string') return null;
  const store = (game.wsyncParts ??= new Map());
  let e = store.get(m.id);
  if (!e) { e = { n: m.n | 0, got: 0, parts: new Array(m.n | 0) }; store.set(m.id, e); }
  if (e.parts[m.i] == null) { e.parts[m.i] = m.d; e.got++; }
  game.wsyncProgress = e.got / Math.max(1, e.n);
  if (e.got < e.n) return null;
  store.delete(m.id);
  try { return JSON.parse(b64ToUtf8(e.parts.join(''))); } catch (err) { console.warn('[sync] bad world payload', err); return null; }
}

export function applyWorld(game, payload) {
  loadWorldString(game.world, payload.world, payload.size);
  game.world.placed.clear();
  remeshAll(game);
}

// Host: keep the runtime's edit list empty (its welcome message must stay
// small) and send each new player the world as it is right now. Client: hover
// at the spawn until the world has arrived.
export function installWorldSync(game, { extra = null, loadingText = 'Loading the world…' } = {}) {
  const d = game.data;
  d.synced ??= new Set();
  let shown = false;
  game.tickHooks.push(() => {
    if (game.disposed) return;
    if (game.role !== 'client') {
      game.edits?.clear();
      if (game.role !== 'host' || !game.net) return;
      const here = new Set();
      for (const a of game.actors.values()) {
        if (!a.human || !a.peer) continue;
        here.add(a.peer);
        if (d.synced.has(a.peer)) continue;
        d.synced.add(a.peer);
        try { sendWorldTo(game, a, extra?.(a) ?? null); } catch (e) { console.warn('[sync] send failed', e); }
      }
      for (const p of d.synced) if (!here.has(p)) d.synced.delete(p);
      return;
    }
    if (d.loaded || !game.me) return;
    const b = game.me.body;
    b.canFly = true; b.flying = true;
    b.vel.x = b.vel.y = b.vel.z = 0;
    if (!shown || game.tickN % 20 === 0) {
      shown = true;
      const pct = Math.round((game.wsyncProgress ?? 0) * 100);
      game.hud?.showAction(`${esc(loadingText)} <b>${pct}%</b>`, 1.5);
    }
  });
}

// ------------------------------------------------------------ placing

// Stairs climb away from you, chairs face you, ladders hang on the wall you
// look at. Runs on the placing machine and on the host (which tells everyone).
export function fixFacing(g, a, x, y, z, id) {
  const b = BLOCKS[id];
  if (!b) return;
  let v = id;
  if (b.facing >= 0) v = placeVariant(id, a.yaw);
  else if (id === B.LADDER) {
    const lx = -Math.sin(a.yaw), lz = -Math.cos(a.yaw);
    v = B.LADDER + (Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 0) : (lz > 0 ? 3 : 2));
  }
  if (v === id || g.world.get(x, y, z) !== id) return;
  g.world.set(x, y, z, v, true);
  if (g.role === 'host') g.net?.broadcast({ t: 'blk', x, y, z, id: v, placed: true });
}

// ------------------------------------------------------------ the palette

const ORDER = [
  // building
  B.STONE, B.COBBLE, B.STONE_TILES, B.POLISHED, B.BRICKS, B.RED_BRICK, B.WHITE_BRICKS, B.LAVENDER_BRICKS, B.TERRACOTTA, B.TERRACOTTA_BRICKS,
  B.BRICKS_MOSSY, B.DARK_STONE, B.SLATE, B.QUARTZ, B.PILLAR, B.YELLOW_TRIM, B.SANDSTONE, B.ROOF, B.OBSIDIAN, B.MOON, B.VOID,
  // wood
  B.PLANKS, B.PLANKS_DARK, B.GREEN_PLANKS, B.TIMBER, B.OAK_LOG, B.LOG, B.LOG_DARK, B.JUNGLE_LOG, B.BOOKSHELF, B.CRATE,
  // shaped and see-through
  B.SLAB_STONE, B.SLAB_PLANK, B.STAIRS_STONE, B.STAIRS_PLANK, B.FENCE, B.RAIL, B.PANE, B.IRON_BARS, B.WINDOW, B.GLASS, B.PRISM,
  B.CHAIR, B.TABLE, B.SHELF, B.CRATE_SMALL, B.BARREL, B.ROPE_COIL, B.CARPET, B.CHEST_SMALL, B.LANTERN_HANG, B.LANTERN, B.LAMP, B.LADDER, B.COBWEB,
  // nature
  B.TURF, B.LOAM, B.MUD, B.MOSS, B.PATH, B.SAND, B.GRAVEL, B.SNOW, B.ICE, B.OAK_LEAF, B.LEAF, B.LEAF_AUTUMN, B.JUNGLE_LEAF, B.HEDGE,
  B.CACTUS, B.PUMPKIN, B.MELON, B.HAY, B.TALL_GRASS, B.FERN, B.FLOWER_RED, B.FLOWER_YELLOW, B.SAPLING, B.MUSHROOM, B.DEAD_BUSH, B.WATER, B.LAVA,
  // ores and treasure
  B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.DIAMOND_ORE, B.EMERALD_ORE, B.GOLD_BLOCK, B.DIAMOND_BLOCK,
  // colours
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => B.FLUFF + i), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => B.CLAY + i),
  // game blocks
  B.COMMAND_BLOCK, B.JUMP_PAD, B.TRAMPOLINE, B.START, B.CHECKPOINT, B.FINISH, B.ONE_BLOCK, B.TNT, B.CRAFTING, B.FURNACE, B.ENDER_CHEST, B.COBBLE_GEN, B.BEDROCK,
];
const NOT_IN_BAG = new Set([B.AIR, B.BARRIER, B.BED]);
const ITEM_KINDS = ['spawn_egg', 'gun', 'sword', 'bow', 'ammo', 'pickaxe', 'axe', 'shovel', 'shears', 'throw', 'deploy', 'potion', 'food', 'armor', 'resource'];

// Every block (each facing family once) and every item, in a tidy order.
export function creativePalette({ command = false } = {}) {
  const out = [], seen = new Set(), seenLiquid = new Set();
  const addBlock = (id) => {
    const b = BLOCKS[id];
    if (!b || seen.has(id) || NOT_IN_BAG.has(id) || !b.tiles || b.hidden) return;   // hidden: mod placeholders
    if (b.liquid && b.flow) return;        // flowing water / lava steps: buckets place liquids
    if (b.liquid && seenLiquid.has(b.name)) return;                                // one entry per liquid
    if (b.liquid) seenLiquid.add(b.name);
    if (b.variantOf !== id || (isLadder(id) && id !== B.LADDER)) return;
    if (id === B.COMMAND_BLOCK && !command) return;
    seen.add(id);
    out.push(`block:${id}`);
  };
  for (const id of ORDER) addBlock(id);
  for (let id = 1; id < BLOCKS.length; id++) addBlock(id);
  const items = Object.values(ITEMS);
  const rank = (it) => { const k = ITEM_KINDS.indexOf(it.kind); return k < 0 ? ITEM_KINDS.length : k; };
  items.sort((a, b) => rank(a) - rank(b));
  for (const it of items) if (getItem(it.id)) out.push(it.id);
  return out;
}

// ------------------------------------------------------------ building helpers

export function box(w, x0, y0, z0, x1, y1, z1, id) {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) w.put(x, y, z, id);
}
export function hollow(w, x0, y0, z0, x1, y1, z1, id) {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || z === z0 || z === z1) w.put(x, y, z, id);
}

export function oakTree(w, x, y, z, r, h = 4 + Math.floor(r() * 2)) {
  for (let i = 0; i < h; i++) w.put(x, y + i, z, B.OAK_LOG);
  const top = y + h;
  for (let dy = -2; dy <= 1; dy++) {
    const rad = dy >= 0 ? 1 : 2;
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) === rad && Math.abs(dz) === rad && (dy >= 0 || r() < 0.5)) continue;
      if (w.get(x + dx, top + dy, z + dz) === B.AIR) w.put(x + dx, top + dy, z + dz, B.OAK_LEAF);
    }
  }
  w.put(x, top + 1, z, B.OAK_LEAF);
}

// A gable roof over [x0..x1] x [z0..z1] whose ridge runs along x.
export function gableRoof(w, x0, x1, z0, z1, y, stairs = B.STAIRS_PLANK, ridge = B.SLAB_PLANK, gable = B.PLANKS) {
  const depth = z1 - z0 + 1;
  const steps = Math.floor(depth / 2);
  for (let k = 0; k < steps; k++) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      w.put(x, y + k, z0 + k, stairs + 2);   // tall side towards +z (the ridge)
      w.put(x, y + k, z1 - k, stairs + 3);
    }
    // Gable ends fill in under the roof.
    for (let z = z0 + k + 1; z <= z1 - k - 1; z++) { w.put(x0, y + k, z, gable); w.put(x1, y + k, z, gable); }
  }
  if (depth % 2) for (let x = x0 - 1; x <= x1 + 1; x++) w.put(x, y + steps, z0 + steps, ridge);
}

// ------------------------------------------------------------ the creative world

function valueNoise(r, cell) {
  const g = new Map();
  const at = (i, j) => { const k = `${i},${j}`; if (!g.has(k)) g.set(k, r()); return g.get(k); };
  const s = (t) => t * t * (3 - 2 * t);
  return (x, z) => {
    const fx = x / cell, fz = z / cell, i = Math.floor(fx), j = Math.floor(fz), tx = s(fx - i), tz = s(fz - j);
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  };
}

function cottage(w, x0, z0) {
  const y = GROUND, x1 = x0 + 10, z1 = z0 + 8;
  box(w, x0 - 1, y - 1, z0 - 1, x1 + 1, y - 1, z1 + 1, B.STONE_TILES);
  box(w, x0, y - 1, z0, x1, y - 1, z1, B.PLANKS_DARK);
  for (let h = 0; h < 4; h++) hollow(w, x0, y + h, z0, x1, y + h, z1, h === 0 ? B.COBBLE : B.PLANKS);
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) for (let h = 0; h < 4; h++) w.put(x, y + h, z, B.OAK_LOG);
  for (const x of [x0 + 2, x0 + 3, x1 - 3, x1 - 2]) { w.put(x, y + 1, z0, B.WINDOW); w.put(x, y + 2, z0, B.WINDOW); w.put(x, y + 1, z1, B.WINDOW); w.put(x, y + 2, z1, B.WINDOW); }
  for (const z of [z0 + 3, z0 + 5]) { w.put(x1, y + 1, z, B.WINDOW); w.put(x1, y + 2, z, B.WINDOW); }
  // Door on the west side, with a little porch.
  const dz = z0 + 4;
  w.put(x0, y, dz, B.AIR); w.put(x0, y + 1, dz, B.AIR); w.put(x0, y + 2, dz, B.PLANKS_DARK);
  w.put(x0 - 1, y - 1, dz, B.PATH);
  w.put(x0 - 1, y + 2, dz, B.LANTERN_HANG);
  box(w, x0, y + 4, z0, x1, y + 4, z1, B.PLANKS);
  gableRoof(w, x0, x1, z0 - 1, z1 + 1, y + 4, B.STAIRS_PLANK, B.SLAB_PLANK, B.PLANKS_DARK);
  // Inside: a table set, a shelf, carpets, a hanging lantern, barrels.
  w.put(x0 + 5, y, z0 + 4, B.TABLE); w.put(x0 + 6, y, z0 + 4, B.TABLE);
  w.put(x0 + 4, y, z0 + 4, B.CHAIR + 0); w.put(x0 + 7, y, z0 + 4, B.CHAIR + 1);
  w.put(x0 + 5, y, z0 + 3, B.CHAIR + 2); w.put(x0 + 6, y, z0 + 5, B.CHAIR + 3);
  for (const x of [x0 + 2, x0 + 3]) w.put(x, y, z1 - 1, B.SHELF);
  w.put(x1 - 1, y, z1 - 1, B.BARREL); w.put(x1 - 1, y, z0 + 1, B.BARREL); w.put(x1 - 2, y, z0 + 1, B.CRATE_SMALL);
  w.put(x0 + 1, y, z0 + 1, B.CHEST_SMALL);
  for (let x = x0 + 3; x <= x0 + 8; x++) for (let z = z0 + 2; z <= z0 + 6; z++) if (w.get(x, y, z) === B.AIR) w.put(x, y, z, B.CARPET);
  w.put(x0 + 5, y + 3, z0 + 4, B.LANTERN_HANG); w.put(x0 + 5, y + 3, z0 + 5, B.LANTERN_HANG);
  // Garden: hedges and flowers along the south wall.
  for (let x = x0; x <= x1; x++) { w.put(x, y, z1 + 2, x % 3 === 0 ? B.HEDGE : (x % 3 === 1 ? B.FLOWER_RED : B.FLOWER_YELLOW)); }
}

function lighthouse(w, cx, cz) {
  const y = GROUND;
  box(w, cx - 3, y - 1, cz - 3, cx + 3, y - 1, cz + 3, B.POLISHED);
  for (let h = 0; h < 15; h++) {
    const id = Math.floor(h / 3) % 2 ? B.RED_BRICK : B.WHITE_BRICKS;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
      if (Math.abs(dx) === 2 || Math.abs(dz) === 2) w.put(cx + dx, y + h, cz + dz, id);
    }
  }
  for (let h = 0; h < 15; h++) w.put(cx, y + h, cz - 1, B.LADDER + 2);   // on the inside of the north wall
  w.put(cx, y, cz + 2, B.AIR); w.put(cx, y + 1, cz + 2, B.AIR);           // door on the south side
  const top = y + 15;
  box(w, cx - 3, top, cz - 3, cx + 3, top, cz + 3, B.STONE_TILES);
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) === 3 || Math.abs(dz) === 3) w.put(cx + dx, top + 1, cz + dz, B.RAIL);
  w.put(cx, top, cz - 1, B.LADDER + 2);
  for (let h = 1; h <= 3; h++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) w.put(cx + dx, top + h, cz + dz, B.GLASS);
  w.put(cx, top + 2, cz, B.LAMP); w.put(cx, top + 1, cz, B.GOLD_BLOCK);
  box(w, cx - 1, top + 4, cz - 1, cx + 1, top + 4, cz + 1, B.ROOF);
  w.put(cx, top + 5, cz, B.LANTERN);
}

function pond(w, x0, z0, r) {
  const y = GROUND;
  for (let z = z0 - 1; z <= z0 + 11; z++) for (let x = x0 - 1; x <= x0 + 15; x++) {
    const nx = (x - (x0 + 7)) / 8.5, nz = (z - (z0 + 5)) / 6;
    const d = nx * nx + nz * nz;
    if (d < 0.75) { w.put(x, y - 1, z, B.WATER); w.put(x, y - 2, z, d < 0.4 ? B.WATER : B.SAND); w.put(x, y - 3, z, B.SAND); }
    else if (d < 1.05) { w.put(x, y - 1, z, B.SAND); if (r() < 0.12) w.put(x, y, z, B.TALL_GRASS); }
  }
  // Dock: plank slabs on posts with a fence rail.
  for (let x = x0 + 1; x <= x0 + 6; x++) { w.put(x, y - 1, z0 + 5, B.SLAB_PLANK); w.put(x, y - 1, z0 + 6, B.SLAB_PLANK); }
  for (const x of [x0 + 2, x0 + 5]) { w.put(x, y - 2, z0 + 5, B.OAK_LOG); w.put(x, y - 2, z0 + 6, B.OAK_LOG); }
  for (let x = x0 + 1; x <= x0 + 6; x++) w.put(x, y, z0 + 7, B.FENCE);
  w.put(x0 + 6, y, z0 + 5, B.BARREL);
}

function rainbowArch(w, x, cz) {
  // Spans the east path (which runs along x) from z = cz - 11 to cz + 11.
  const y = GROUND - 1;
  const order = [B.FLUFF + 0, B.FLUFF + 3, B.FLUFF + 2, B.FLUFF + 4, B.FLUFF + 1, B.FLUFF + 6];   // red yellow green aqua blue pink
  for (let ring = 0; ring < order.length; ring++) {
    const R = 11 - ring;
    for (let a = 0; a <= 180; a += 1.5) {
      const t = (a * Math.PI) / 180;
      const z = Math.round(cz + Math.cos(t) * R), yy = Math.round(y + Math.sin(t) * R);
      w.put(x, yy, z, order[ring]); w.put(x + 1, yy, z, order[ring]);
    }
  }
  for (const z of [cz - 11, cz - 6, cz + 6, cz + 11]) for (let dx = 0; dx <= 1; dx++) w.put(x + dx, y, z, B.QUARTZ);
}

// Every block on display, three to a shelf column (stone pedestal, block,
// pedestal, block, pedestal, block) so the whole palette fits inside the
// 128-block world. The area is levelled first: nothing ends up buried.
function gallery(w, x0, z0) {
  const y = GROUND;
  const ids = creativePalette().filter((s) => s.startsWith('block:')).map((s) => Number(s.slice(6)))
    .filter((id) => !BLOCKS[id].liquid && id !== B.TNT && id !== B.BEDROCK);
  const cols = 20, perCell = 3;
  const cells = Math.ceil(ids.length / perCell);
  const rows = Math.ceil(cells / cols);
  const x1 = x0 + cols * 2, z1 = Math.min(125, z0 + rows * 2);
  box(w, x0 - 2, y, z0 - 2, x1, y + 10, z1, B.AIR);                     // clear hills and trees
  box(w, x0 - 2, y - 4, z0 - 2, x1, y - 2, z1, B.DIRT ?? B.STONE);      // solid ground under it
  box(w, x0 - 2, y - 1, z0 - 2, x1, y - 1, z1, B.QUARTZ);
  for (let x = x0 - 2; x <= x1; x++) { w.put(x, y - 1, z0 - 2, B.YELLOW_TRIM); w.put(x, y - 1, z1, B.YELLOW_TRIM); }
  ids.forEach((id, i) => {
    const cell = Math.floor(i / perCell), level = i % perCell;
    const x = x0 + (cell % cols) * 2, z = z0 + Math.floor(cell / cols) * 2;
    if (z > z1 - 1) return;
    w.put(x, y + level * 2, z, B.POLISHED);
    w.put(x, y + level * 2 + 1, z, id);
  });
}

function plaza(w) {
  const y = GROUND - 1;
  box(w, 56, y, 58, 72, y, 74, B.STONE_TILES);
  hollow(w, 56, y, 58, 72, y, 74, B.WHITE_BRICKS);
  // Fountain.
  box(w, 62, y, 64, 66, y, 68, B.QUARTZ);
  box(w, 63, y, 65, 65, y, 67, B.WATER);
  w.put(64, y, 66, B.PILLAR); w.put(64, y + 1, 66, B.PILLAR); w.put(64, y + 2, 66, B.LAMP);
  // Lamp posts.
  for (const [x, z] of [[57, 59], [71, 59], [57, 73], [71, 73]]) {
    w.put(x, y + 1, z, B.FENCE); w.put(x, y + 2, z, B.FENCE); w.put(x, y + 3, z, B.LANTERN);
  }
  // Paths out to the builds.
  const path = (xa, za, xb, zb) => { for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++) for (let z = Math.min(za, zb); z <= Math.max(za, zb); z++) if (w.get(x, y, z) === B.TURF) w.put(x, y, z, B.PATH); };
  path(73, 65, 75, 67); path(74, 49, 75, 65);      // cottage door
  path(47, 65, 55, 67); path(46, 50, 47, 65);      // lighthouse
  path(63, 75, 65, 79);                            // pond
  path(73, 66, 112, 67);                           // under the rainbow
  path(30, 70, 55, 71); path(30, 71, 31, 83);      // gallery
}

export function buildCreativeWorld(w) {
  const r = rng(20251110);
  const n1 = valueNoise(r, 22), n2 = valueNoise(r, 9);
  const [SX, , SZ] = [w.sx, w.sy, w.sz];
  for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
    const dist = Math.hypot(x - 64, z - 64);
    const k = Math.max(0, Math.min(1, (dist - 42) / 18));
    const h = GROUND + Math.round((n1(x, z) * 7 + n2(x, z) * 2 - 2) * k);
    w.put(x, 0, z, B.BEDROCK);
    for (let y = 1; y < h - 4; y++) w.put(x, y, z, B.STONE);
    for (let y = Math.max(1, h - 4); y < h - 1; y++) w.put(x, y, z, B.LOAM);
    w.put(x, h - 1, z, B.TURF);
  }
  plaza(w);
  cottage(w, 76, 45);
  lighthouse(w, 46, 46);
  pond(w, 57, 80, r);
  rainbowArch(w, 96, 66);
  gallery(w, 14, 86);
  // Trees and flowers where nothing is built.
  const busy = (x, z) => (x > 52 && x < 76 && z > 54 && z < 78) || (x > 72 && x < 90 && z > 40 && z < 60) || (x > 40 && x < 52 && z > 40 && z < 52)
    || (x > 54 && x < 76 && z > 78 && z < 94) || (x > 10 && x < 48 && z > 82 && z < 110) || (x > 92 && x < 100 && z > 52 && z < 80)
    || Math.abs(z - 66) < 2 || Math.abs(x - 64) < 2;
  for (let i = 0; i < 70; i++) {
    const x = 4 + Math.floor(r() * (SX - 8)), z = 4 + Math.floor(r() * (SZ - 8));
    if (busy(x, z)) continue;
    const top = w.surface(x, z);
    if (top < 2 || w.get(x, top - 1, z) !== B.TURF) continue;
    oakTree(w, x, top, z, r);
  }
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(r() * SX), z = Math.floor(r() * SZ);
    if (busy(x, z)) continue;
    const top = w.surface(x, z);
    if (top < 2 || w.get(x, top - 1, z) !== B.TURF || w.get(x, top, z) !== B.AIR) continue;
    const roll = r();
    w.put(x, top, z, roll < 0.7 ? B.TALL_GRASS : roll < 0.8 ? B.FERN : roll < 0.9 ? B.FLOWER_RED : B.FLOWER_YELLOW);
  }
}

// ------------------------------------------------------------ creatures

const INK = 0x1d1d24;
const legs4 = (c, w, h, sx, sz, y0 = 0) => [
  [w, h, w, c, -sx, y0 + h / 2, -sz, 'legFL'], [w, h, w, c, sx, y0 + h / 2, -sz, 'legFR'],
  [w, h, w, c, -sx, y0 + h / 2, sz, 'legBL'], [w, h, w, c, sx, y0 + h / 2, sz, 'legBR'],
];
const pair = (w, h, d, c, x, y, z, part) => [[w, h, d, c, -x, y, z, part], [w, h, d, c, x, y, z, part]];

// More animals and critters (our own designs). Each has a Blender model
// (assets/models/<kind>.glb); the box models below are only shown until those
// load, or if one fails. Added to the mob
// list when this file loads, so Creative, Custom Games and command blocks can
// summon them. They never spawn by themselves anywhere.
export const CREATURES = {
  fox: {
    name: 'Fox', width: 0.6, height: 0.85, hp: 8, damage: 0, speed: 0.95, hostile: 'never', reach: 1, xp: 2, passive: true, drops: [['raw_meat', 0, 1]], color: 0xe8762a,
    model: { boxes: [
      [6, 5, 11, 0xe8762a, 0, 7.5, 0], [4.4, 3, 2, 0xf4ead8, 0, 6.4, -5.2], ...legs4(0x3a2a22, 2, 5, 1.8, 3.8),
      [6, 5, 5, 0xe8762a, 0, 10, -7, 'head'], [3, 2.4, 3, 0xf4ead8, 0, 8.7, -10.5, 'head'], [1.2, 1, 0.6, INK, 0, 9.3, -12.1, 'head'],
      ...pair(1, 1, 0.4, INK, 1.6, 11, -9.6, 'head'), ...pair(1.8, 2.4, 1.2, 0xe8762a, 1.8, 13.4, -6.6, 'head'), ...pair(1, 1.4, 0.4, 0x3a2a22, 1.8, 13.4, -7.3, 'head'),
      [3.4, 3.4, 8, 0xe8762a, 0, 8.5, 8.5, 'tail'], [3.6, 3.6, 2.4, 0xf4ead8, 0, 8.5, 13, 'tail'],
    ] },
  },
  stag: {
    name: 'Stag', unit: 1 / 12, width: 0.9, height: 1.9, hp: 14, damage: 0, speed: 1.05, hostile: 'never', reach: 1, xp: 3, passive: true, drops: [['raw_meat', 1, 3], ['hide', 0, 2]], color: 0xb07a46,
    model: { boxes: [
      [6, 6, 12, 0xb07a46, 0, 11, 0], [5, 2, 10, 0xf0dcb4, 0, 7.6, 0], ...legs4(0x7a5230, 2, 8, 2, 4.5),
      [3.4, 6, 3.4, 0xb07a46, 0, 15, -6, 'head'], [4, 4, 6, 0xb07a46, 0, 18, -8.5, 'head'], [2.4, 2, 1, INK, 0, 17.4, -11.8, 'head'],
      ...pair(0.9, 0.9, 0.4, INK, 1.6, 18.8, -10.4, 'head'), ...pair(2, 1, 1, 0xb07a46, 2.6, 19.5, -7, 'head'),
      ...pair(0.8, 4, 0.8, 0xf4ead0, 1.4, 22, -7.5, 'head'), ...pair(3, 0.8, 0.8, 0xf4ead0, 2.6, 23.6, -7.5, 'head'),
      ...pair(0.8, 2.2, 0.8, 0xf4ead0, 3.8, 25, -7.5, 'head'), ...pair(0.8, 2, 0.8, 0xf4ead0, 1.6, 25, -8.2, 'head'),
      [2, 2, 1.4, 0xf0dcb4, 0, 13, 6.6, 'tail'],
    ] },
  },
  goat: {
    name: 'Mountain Goat', unit: 1 / 14, width: 0.8, height: 1.4, hp: 12, damage: 3, speed: 0.85, hostile: 'provoked', reach: 1.8, xp: 3, grazer: true, charge: true, drops: [['raw_meat', 1, 2]], color: 0xe8e4dc,
    model: { boxes: [
      [6, 6, 10, 0xe8e4dc, 0, 10, 0], [6.4, 2, 10.4, 0xcfc8bc, 0, 7.4, 0], ...legs4(0x9a9184, 2, 7, 2, 3.6),
      [4.4, 5, 5, 0xe8e4dc, 0, 13, -6.5, 'head'], [3, 2, 2, 0xd8c8b8, 0, 11.4, -9.4, 'head'], ...pair(0.8, 0.8, 0.4, 0xe0b030, 1.6, 13.8, -9.1, 'head'),
      ...pair(1.2, 3.6, 1.2, 0x8a7a62, 1.4, 17, -5.6, 'head'), ...pair(1.2, 1.2, 3, 0x8a7a62, 1.4, 18.4, -4.2, 'head'),
      [1.4, 2.4, 1, 0xcfc8bc, 0, 9.6, -8.6, 'head'], [1.6, 2.4, 1.2, 0xe8e4dc, 0, 12, 5.4, 'tail'],
    ] },
  },
  duck: {
    name: 'Duck', width: 0.45, height: 0.75, hp: 4, damage: 0, speed: 0.6, hostile: 'never', reach: 1, xp: 1, passive: true, drops: [['raw_bird', 1, 1]], color: 0xf4f1e6,
    model: { flap: true, boxes: [
      [6, 5, 8, 0xf4f1e6, 0, 5, 0], [1, 3.6, 6, 0xdedad0, -3.4, 5.4, 0.4, 'wingL'], [1, 3.6, 6, 0xdedad0, 3.4, 5.4, 0.4, 'wingR'],
      [4.2, 0.8, 4.2, 0xffffff, 0, 7.4, -4, 'head'], [4, 4.4, 4, 0x2f8a4a, 0, 9.8, -4, 'head'], [3, 1.2, 2.6, 0xffa630, 0, 8.8, -7, 'head'],
      ...pair(0.9, 0.9, 0.4, INK, 1.4, 10.6, -6.1, 'head'),
      [1, 2.4, 1, 0xffa630, -1.4, 1.2, 0.5, 'legFL'], [1, 2.4, 1, 0xffa630, 1.4, 1.2, 0.5, 'legFR'], [3, 1.6, 2, 0xdedad0, 0, 6.6, 4.6, 'tail'],
    ] },
  },
  penguin: {
    name: 'Penguin', width: 0.5, height: 1.0, hp: 6, damage: 0, speed: 0.5, hostile: 'never', reach: 1, xp: 1, passive: true, drops: [['raw_bird', 0, 1]], color: 0x22232e,
    model: { boxes: [
      [7, 9, 6, 0x22232e, 0, 7, 0], [5, 7, 1, 0xf4f1e6, 0, 6.6, -3.2],
      [6, 5, 5.4, 0x22232e, 0, 13.6, -0.2, 'head'], [4.4, 3, 1, 0xf4f1e6, 0, 13.2, -3, 'head'], [1.6, 1, 2, 0xffa630, 0, 12.8, -4.4, 'head'],
      ...pair(0.9, 0.9, 0.4, INK, 1.2, 14.2, -3.6, 'head'),
      [1, 6, 3, 0x22232e, -4, 8, 0, 'wingL'], [1, 6, 3, 0x22232e, 4, 8, 0, 'wingR'],
      [2, 1, 3, 0xffa630, -1.6, 0.5, -1, 'legFL'], [2, 1, 3, 0xffa630, 1.6, 0.5, -1, 'legFR'],
    ] },
  },
  frog: {
    name: 'Frog', width: 0.45, height: 0.45, hp: 4, damage: 0, speed: 0.7, hostile: 'never', reach: 1, xp: 1, passive: true, drops: [], color: 0x5fae3a,
    model: { hop: true, boxes: [
      [6, 3.6, 7, 0x5fae3a, 0, 3.4, 0], [5, 1, 6, 0xd8e8a0, 0, 1.6, 0],
      [6, 3, 4, 0x5fae3a, 0, 4.6, -4.6, 'head'], ...pair(2, 2, 2, 0x5fae3a, 2, 6.6, -4.8, 'head'), ...pair(1.2, 1.2, 0.4, INK, 2, 6.8, -5.9, 'head'),
      [5, 0.4, 0.4, 0x2f5a22, 0, 3.8, -6.7, 'head'],
      [1.4, 2.6, 1.4, 0x4a8e2c, -2.2, 1.3, -2.6, 'legFL'], [1.4, 2.6, 1.4, 0x4a8e2c, 2.2, 1.3, -2.6, 'legFR'],
      [2.4, 2, 4, 0x4a8e2c, -3.4, 1, 2.4, 'legBL'], [2.4, 2, 4, 0x4a8e2c, 3.4, 1, 2.4, 'legBR'],
    ] },
  },
  bunny: {
    name: 'Bunny', width: 0.4, height: 0.55, hp: 3, damage: 0, speed: 0.95, hostile: 'never', reach: 1, xp: 1, passive: true, drops: [['raw_meat', 0, 1]], color: 0xc8b8a4,
    model: { hop: true, boxes: [
      [5, 5, 7, 0xc8b8a4, 0, 4.6, 0], [2.6, 2.6, 2, 0xffffff, 0, 5.6, 4.4, 'tail'],
      [4.4, 4.4, 4.4, 0xc8b8a4, 0, 7.6, -4, 'head'], ...pair(1.4, 5, 1, 0xc8b8a4, 1.2, 12, -3.6, 'head'), ...pair(0.8, 3.8, 0.3, 0xffb0c0, 1.2, 12, -4.2, 'head'),
      [1, 0.8, 0.4, 0xff8fa8, 0, 7.4, -6.4, 'head'], ...pair(0.9, 0.9, 0.4, INK, 1.4, 8.4, -6.3, 'head'),
      [1.4, 2.4, 1.4, 0xb8a894, -1.4, 1.2, -2.4, 'legFL'], [1.4, 2.4, 1.4, 0xb8a894, 1.4, 1.2, -2.4, 'legFR'],
      [2, 2, 3.6, 0xb8a894, -1.8, 1, 2, 'legBL'], [2, 2, 3.6, 0xb8a894, 1.8, 1, 2, 'legBR'],
    ] },
  },
  grizzly: {
    name: 'Grizzly', unit: 1 / 12, width: 1.3, height: 1.4, hp: 30, damage: 5, speed: 0.95, hostile: 'provoked', reach: 2.0, xp: 12, grazer: true, charge: true, drops: [['raw_meat', 2, 4], ['hide', 1, 2]], color: 0x6a4a32,
    model: { boxes: [
      [9, 8, 14, 0x6a4a32, 0, 10, 0], [7, 2, 5, 0x6a4a32, 0, 14.6, -3], ...legs4(0x553a26, 3.4, 7, 2.8, 4.6),
      [6, 6, 6, 0x6a4a32, 0, 12, -9.4, 'head'], [3.4, 2.6, 3, 0xb08a62, 0, 10.8, -13.4, 'head'], [1.6, 1.2, 0.6, INK, 0, 11.8, -15, 'head'],
      ...pair(1.8, 1.8, 1, 0x553a26, 2.4, 15.6, -8.4, 'head'), ...pair(0.9, 0.9, 0.4, INK, 1.6, 13, -12.5, 'head'),
      [2, 2, 1.4, 0x553a26, 0, 12, 7.6, 'tail'],
    ] },
  },
  turtle: {
    name: 'Turtle', width: 0.8, height: 0.5, hp: 12, damage: 0, speed: 0.35, hostile: 'never', reach: 1, xp: 2, passive: true, drops: [], color: 0x3e7a3a,
    model: { boxes: [
      [10, 4, 11, 0x3e7a3a, 0, 4.4, 0], [7, 2, 8, 0x5a9a46, 0, 7.2, 0], [11, 1, 12, 0xc8b878, 0, 2.6, 0],
      [3.4, 3, 4, 0x8ab86a, 0, 3.6, -7, 'head'], ...pair(0.8, 0.8, 0.4, INK, 1.2, 4.6, -8.9, 'head'),
      ...legs4(0x8ab86a, 2.4, 2, 4, 4), [1.4, 1.2, 2, 0x8ab86a, 0, 2.6, 6.6, 'tail'],
    ] },
  },
  wolf: {
    name: 'Timber Wolf', width: 0.6, height: 0.95, hp: 14, damage: 3, speed: 1.2, hostile: 'night', reach: 1.6, xp: 8, pounce: true, drops: [['bone', 0, 2]], color: 0x8a8e96,
    model: { boxes: [
      [6, 6, 12, 0x8a8e96, 0, 10, 0], [7, 7, 4, 0xb0b4ba, 0, 11, -4.6], ...legs4(0x6a6e76, 2.2, 7, 1.8, 4.2),
      [5.6, 5.2, 5, 0x8a8e96, 0, 12.4, -8.4, 'head'], [3, 2.6, 3.6, 0xb0b4ba, 0, 11, -12, 'head'], [1.2, 1, 0.6, INK, 0, 12, -13.9, 'head'],
      ...pair(1, 0.8, 0.4, 0xffd23f, 1.5, 13.6, -10.9, 'head'), ...pair(1.6, 2.4, 1.2, 0x6a6e76, 1.8, 16, -7.6, 'head'),
      [2.2, 2.2, 8, 0x8a8e96, 0, 10.6, 9.6, 'tail'],
    ] },
  },
  crab: {
    name: 'Crab', width: 0.7, height: 0.6, hp: 8, damage: 2, speed: 0.8, hostile: 'provoked', reach: 1.4, xp: 3, grazer: true, drops: [], color: 0xe0482e,
    model: { boxes: [
      [9, 3.6, 6, 0xe0482e, 0, 4.4, 0], [7, 1.4, 4.4, 0xf06a48, 0, 6.8, 0],
      ...pair(0.8, 2.4, 0.8, 0xe0482e, 1.8, 7.6, -2.4, 'head'), ...pair(1.4, 1.4, 1.4, INK, 1.8, 9.2, -2.4, 'head'),
      ...pair(3, 2.4, 3, 0xf06a48, 5.4, 4.6, -4, 'head'), ...legs4(0xc8402a, 1, 3, 4.6, 1.6),
    ] },
  },
  alpaca: {
    name: 'Alpaca', unit: 1 / 14, width: 0.8, height: 1.8, hp: 12, damage: 0, speed: 0.7, hostile: 'never', reach: 1, xp: 2, passive: true, drops: [['raw_meat', 1, 2]], color: 0xf2e6cc,
    model: { boxes: [
      [7, 7, 11, 0xf2e6cc, 0, 11, 0], ...legs4(0xe0d2b4, 2.4, 7, 2.2, 3.8),
      [3.6, 8, 3.6, 0xf2e6cc, 0, 17, -5, 'head'], [4, 4, 5, 0xf2e6cc, 0, 21.6, -6, 'head'], [2.6, 2, 2, 0xd8c8a8, 0, 20.6, -9, 'head'],
      [1, 0.8, 0.4, 0x3a2a22, 0, 21.2, -10.1, 'head'], ...pair(0.9, 0.9, 0.4, INK, 1.4, 22.4, -8.6, 'head'),
      ...pair(1, 2.4, 1, 0xe0d2b4, 1.4, 24.6, -5.6, 'head'), [3, 1.6, 3, 0xfff6e0, 0, 24.2, -6, 'head'], [2, 3, 1.6, 0xf2e6cc, 0, 12.6, 6, 'tail'],
    ] },
  },
  scarab: {
    name: 'Scarab', width: 0.6, height: 0.6, hp: 10, damage: 2.5, speed: 1.1, hostile: 'always', reach: 1.4, xp: 6, drops: [['silk', 0, 1]], color: 0x3f5ad8,
    model: { boxes: [
      [8, 4, 10, 0x2a3a8a, 0, 5, 0], [7, 2, 8, 0x3f5ad8, 0, 7.6, 1], [0.6, 2.2, 8.2, 0x1a2460, 0, 7.7, 1],
      [5, 3, 3, 0x1a2460, 0, 4.6, -6, 'head'], [1, 1, 4, 0x8aa0ff, 0, 6, -8.6, 'head'], [1, 2.4, 1, 0x8aa0ff, 0, 7.4, -10.2, 'head'],
      ...pair(1, 1, 0.4, 0xff4b4b, 1.6, 5.4, -7.6, 'head'), ...legs4(0x141c48, 1, 3, 4.6, 3), ...pair(1, 3, 1, 0x141c48, 4.6, 1.5, 0),
    ] },
  },
  boar: {
    name: 'Boar', unit: 1 / 14, width: 0.8, height: 1.0, hp: 14, damage: 3.5, speed: 0.9, hostile: 'provoked', reach: 1.6, xp: 5, grazer: true, charge: true, drops: [['raw_meat', 1, 3]], color: 0x5a3e2e,
    model: { boxes: [
      [7, 6.4, 11, 0x5a3e2e, 0, 8, 0], [2, 2, 9, 0x3a2a22, 0, 11.6, -0.6], ...legs4(0x3a2a22, 2.2, 5, 2.2, 3.8),
      [5.4, 5, 5, 0x5a3e2e, 0, 8.4, -7.6, 'head'], [3, 2.4, 1.4, 0xc89a8a, 0, 7.6, -10.6, 'head'], ...pair(0.8, 2, 0.8, 0xfff6e0, 1.6, 7.6, -10.4, 'head'),
      ...pair(0.8, 0.8, 0.4, INK, 1.6, 9.6, -10.2, 'head'), ...pair(1.6, 1.6, 1, 0x3a2a22, 2, 11.4, -6.8, 'head'), [0.8, 2.4, 0.8, 0x3a2a22, 0, 9, 5.8, 'tail'],
    ] },
  },
};
// The pet models (src/cosmetics/catalog.js PET_MODELS) as creatures too, so
// every model in the game can show up in a world. Their Blender model is used
// (scaled to `height`); the one-box model is only a loading fallback.
const blob = (c, w, h, d = w) => ({ boxes: [[w, h, d, c, 0, h / 2, 0], [w * 0.7, w * 0.7, w * 0.7, c, 0, h + w * 0.3, -d * 0.35, 'head']] });
Object.assign(CREATURES, {
  dog: { name: 'Dog', width: 0.6, height: 0.8, hp: 12, damage: 2, speed: 1.15, hostile: 'provoked', reach: 1.4, xp: 3, drops: [['bone', 0, 1]], color: 0xc89a5a, model: blob(0xc89a5a, 6, 7) },
  cat: { name: 'Cat', width: 0.5, height: 0.6, hp: 8, damage: 0, speed: 1.1, hostile: 'never', reach: 1, xp: 2, passive: true, drops: [['string', 0, 1]], color: 0x9a9aa6, model: blob(0x9a9aa6, 5, 5) },
  chick: { name: 'Chick', width: 0.35, height: 0.45, hp: 3, damage: 0, speed: 0.7, hostile: 'never', reach: 1, xp: 1, passive: true, drops: [['raw_bird', 0, 1]], color: 0xf8d84a, model: blob(0xf8d84a, 3, 3) },
  pig: { name: 'Piglet', width: 0.6, height: 0.7, hp: 8, damage: 0, speed: 0.8, hostile: 'never', reach: 1, xp: 2, passive: true, drops: [['raw_meat', 1, 2]], color: 0xf0a8b0, model: blob(0xf0a8b0, 7, 5) },
  owl: { name: 'Owl', width: 0.5, height: 0.8, hp: 6, damage: 0, speed: 0.9, hostile: 'never', reach: 1, xp: 2, passive: true, fly: true, drops: [['raw_bird', 0, 1]], color: 0x8a6a4a, model: { ...blob(0x8a6a4a, 5, 7), fly: true, flyHeight: 1.5 } },
  bee: { name: 'Giant Bee', width: 0.6, height: 0.6, hp: 8, damage: 2, speed: 1.0, hostile: 'provoked', reach: 1.3, xp: 3, fly: true, drops: [['honey', 0, 1]], color: 0xf2c230, model: { ...blob(0xf2c230, 6, 5), fly: true, flyHeight: 1.2 } },
  slime: { name: 'Little Slime', width: 0.6, height: 0.6, hp: 6, damage: 1.5, speed: 0.8, hostile: 'always', reach: 1.2, xp: 3, hop: true, squish: true, drops: [['string', 0, 1]], color: 0x6ad04a, model: blob(0x6ad04a, 6, 6) },
  robot: { name: 'Robot', width: 0.6, height: 1.2, hp: 24, damage: 4, speed: 0.9, hostile: 'provoked', reach: 1.6, xp: 8, drops: [['iron_ingot', 1, 2], ['copper_ingot', 0, 2]], color: 0xa8b4c4, model: blob(0xa8b4c4, 7, 12) },
  dragon: { name: 'Pocket Dragon', width: 0.7, height: 0.9, hp: 20, damage: 3, speed: 1.0, hostile: 'provoked', reach: 1.5, xp: 10, fly: true, drops: [['ember_dust', 0, 2]], color: 0x4ac06a, model: { ...blob(0x4ac06a, 7, 8), fly: true, flyHeight: 1.5 } },
  unicorn: { name: 'Unicorn', width: 1.0, height: 1.7, hp: 30, damage: 0, speed: 1.3, hostile: 'never', reach: 1, xp: 10, passive: true, drops: [['amethyst_shard', 1, 3]], color: 0xf8f4fc, model: blob(0xf8f4fc, 10, 14) },
  phoenix: { name: 'Phoenix', width: 0.8, height: 1.0, hp: 24, damage: 3, speed: 1.2, hostile: 'provoked', reach: 1.5, xp: 12, fly: true, drops: [['ember_dust', 1, 3], ['raw_bird', 0, 1]], color: 0xf07a2a, model: { ...blob(0xf07a2a, 7, 9), fly: true, flyHeight: 2 } },
  dino: { name: 'Baby Dino', width: 0.6, height: 0.9, hp: 12, damage: 2, speed: 1.0, hostile: 'provoked', reach: 1.4, xp: 4, drops: [['raw_meat', 1, 2]], color: 0x6ab04a, model: blob(0x6ab04a, 6, 8) },
  spirit: { name: 'Forest Spirit', width: 0.5, height: 0.9, hp: 10, damage: 0, speed: 0.9, hostile: 'never', reach: 1, xp: 6, passive: true, fly: true, drops: [['amethyst_shard', 0, 1]], color: 0xa8f0d8, model: { ...blob(0xa8f0d8, 5, 8), fly: true, flyHeight: 0.8 } },
  golem: { name: 'Stone Golem', width: 1.0, height: 2.0, hp: 60, damage: 7, speed: 0.75, hostile: 'provoked', reach: 2, xp: 20, drops: [['iron_ingot', 2, 4]], color: 0x8a8a84, model: blob(0x8a8a84, 12, 18) },
});
for (const [k, v] of Object.entries(CREATURES)) if (!MOBS[k]) MOBS[k] = v;

// Spawn eggs: one item per creature. Right-click spawns it where you look.
for (const [kind, d] of Object.entries(MOBS)) {
  const id = `egg_${kind}`;
  if (!ITEMS[id]) ITEMS[id] = { id, name: `${d.name ?? kind[0].toUpperCase() + kind.slice(1)} Spawn Egg`, kind: 'spawn_egg', sprite: 'egg', mat: 'egg', mob: kind, stack: 64 };
}

export function useSpawnEgg(g, a, it, first = true) {
  if (it?.kind !== 'spawn_egg' || !first) return false;
  if (a !== g.me) return true;
  requestSummon(g, it.mob, 1);
  return true;
}

// ------------------------------------------------------------ TNT
// Placed TNT lights at once: 3 s fuse, then a blast that breaks blocks,
// hurts and throws anyone close, and sets off nearby TNT (host side).
const FUSE = 3 * TPS, BLAST_R = 3.3;
export function primeTnt(g, x, y, z, fuse = FUSE) {
  if (g.role === 'client') return;
  const d = g.data ?? (g.data = {});
  d.tnts ??= [];
  if (d.tnts.some((t) => t.x === x && t.y === y && t.z === z)) return;
  d.tnts.push({ x, y, z, t: fuse });
  g.fxAll?.({ k: 'burst', x: x + 0.5, y: y + 1, z: z + 0.5, rgb: [255, 200, 120], n: 6, o: { spread: 0.2, speed: 1 } });
}
export function tickTnt(g) {
  const list = g.data?.tnts;
  if (!list?.length) return;
  for (const t of [...list]) {
    t.t--;
    if (t.t % 10 === 0 && t.t > 0) g.fxAll?.({ k: 'burst', x: t.x + 0.5, y: t.y + 1.1, z: t.z + 0.5, rgb: [255, 255, 255], n: 3, o: { spread: 0.1, speed: 1.5 } });
    if (t.t > 0) continue;
    list.splice(list.indexOf(t), 1);
    explode(g, t.x + 0.5, t.y + 0.5, t.z + 0.5);
  }
}
function explode(g, cx, cy, cz) {
  const w = g.world, R = BLAST_R;
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
    const dd = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz);
    if (dd > R + (Math.random() - 0.5) * 0.8 || !w.inBounds(x, y, z)) continue;
    const id = w.get(x, y, z), b = BLOCKS[id];
    if (!id || !b || b.blast === 2 || id === B.BEDROCK || id === B.COMMAND_BLOCK || id === B.BARRIER) continue;
    if (id === B.TNT && dd > 0.6) { primeTnt(g, x, y, z, 8 + Math.floor(Math.random() * 10)); continue; }
    w.set(x, y, z, B.AIR);
    g.broadcastBlock?.(x, y, z);
  }
  for (const a of g.actors.values()) {
    if (!a.alive || a.spectator) continue;
    const p = a.body.pos, dx = p.x - cx, dy = p.y + 0.9 - cy, dz = p.z - cz, dd = Math.hypot(dx, dy, dz);
    if (dd > R * 2) continue;
    const f = 1 - dd / (R * 2);
    g.damage(a, Math.round(f * 18), 'tnt');
    const k = f * 1.4 / Math.max(0.3, dd);
    a.body.vel.x += dx * k; a.body.vel.z += dz * k; a.body.vel.y += 0.45 * f + 0.15;
    g.syncMe?.(a);
  }
  g.fxAll?.({ k: 'boom', x: cx, y: cy, z: cz });
}

const DINOS = new Set(['raptor', 'trex', 'trike', 'stego', 'ptero', 'compy']);
export function creatureGroup(kind) {
  const d = MOBS[kind];
  if (DINOS.has(kind)) return 'dino';
  if (d.hostile === 'always' || d.hostile === 'night') return 'monster';
  return 'animal';
}
const TEMPER = (d) => (d.hostile === 'never' ? ['Friendly', 'ok'] : d.hostile === 'provoked' ? ['Fights back', 'warn'] : d.hostile === 'night' ? ['Hunts at night', 'bad'] : ['Hostile', 'bad']);
const MAX_CREATURES = 60;

// ------------------------------------------------------------ creature pictures

const mobPics = new Map();
let picGl = null;
function mobPicture(kind) {
  if (mobPics.has(kind)) return mobPics.get(kind);
  let url = '';
  try {
    if (!picGl) {
      picGl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      picGl.setPixelRatio(1);
      picGl.setSize(128, 128, false);
    }
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7);
    sun.position.set(2, 3, -2.5);
    scene.add(sun);
    const m = createMobModel(kind);
    try { m.animate?.(0.016, { speed: 0 }); } catch { /* still pose */ }
    m.root.traverse((o) => { if (o.isSprite || o.geometry?.type === 'CircleGeometry') o.visible = false; });
    scene.add(m.root);
    const box = new THREE.Box3().setFromObject(m.root);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) * 0.62 + 0.05;
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 80);
    const dir = new THREE.Vector3(0.75, 0.42, -1).normalize();
    cam.position.copy(c).addScaledVector(dir, r / Math.tan((15 * Math.PI) / 180));
    cam.lookAt(c);
    picGl.render(scene, cam);
    url = picGl.domElement.toDataURL('image/png');
    scene.remove(m.root);
  } catch (e) { console.warn('[creative] creature picture', kind, e); }
  // Until every Blender model has arrived, a picture may show the box model:
  // don't keep it, so the card is drawn again with the real model later.
  if (modelsSettled()) mobPics.set(kind, url);
  return url;
}
function freePictures() {
  try { picGl?.dispose(); picGl?.forceContextLoss?.(); } catch { /* gone */ }
  picGl = null;
}

// ------------------------------------------------------------ summoning

// Where the player is looking (up to 24 blocks), on top of the block there.
function summonSpot(g) {
  const w = g.world, e = g.eye(), d = g.lookDir();
  const hit = w.raycast(e.x, e.y, e.z, d.x, d.y, d.z, 24);
  let x, y, z;
  if (hit) { x = hit.x + hit.nx + 0.5; y = hit.y + hit.ny; z = hit.z + hit.nz + 0.5; }
  else { x = e.x + d.x * 5; y = Math.floor(e.y + d.y * 5); z = e.z + d.z * 5; }
  // Settle on the ground below (up to 12 blocks).
  for (let k = 0; k < 12 && y > 1 && !w.solidAt(Math.floor(x), Math.floor(y) - 1, Math.floor(z)); k++) y--;
  while (y < w.sy - 2 && w.solidAt(Math.floor(x), Math.floor(y), Math.floor(z))) y++;
  return { x, y, z };
}

function creatureCount(g) { let n = 0; for (const a of g.actors.values()) if (a.mob && a.alive) n++; return n; }

// Host: spawn n of kind near (x, y, z) for actor a.
export function summonCreatures(g, a, kind, n, x, y, z) {
  if (!MOBS[kind] || ![x, y, z].every(Number.isFinite)) return 0;
  const p = a?.body?.pos;
  if (p && Math.hypot(p.x - x, p.y - y, p.z - z) > 40) return 0;
  let made = 0;
  const room = MAX_CREATURES - creatureCount(g);
  for (let i = 0; i < Math.min(10, n | 0, room); i++) {
    const m = g.spawnMob(kind, x + (i ? (Math.random() - 0.5) * 2.2 : 0), y + 0.1, z + (i ? (Math.random() - 0.5) * 2.2 : 0));
    m.yaw = Math.random() * Math.PI * 2;
    m.data.summoned = true;
    made++;
  }
  if (made) g.fxAll({ k: 'burst', x, y: y + 0.8, z, rgb: [255, 230, 140], n: 18, o: { spread: 0.7, speed: 3 } });
  if (made < n && a) g.tell(a, made ? `Only ${made} fit: the most at once is ${MAX_CREATURES}` : `There are already ${MAX_CREATURES} creatures here. Remove some first.`);
  return made;
}

export function clearCreatures(g) {
  let n = 0;
  for (const a of [...g.actors.values()]) if (a.mob) { g.removeActor(a); n++; }
  return n;
}

// Client or host: what the summon menu asks for.
function requestSummon(g, kind, n) {
  const s = summonSpot(g);
  if (g.role === 'client') g.net?.send({ t: 'act', kind: 'summon', mob: kind, n, x: s.x, y: s.y, z: s.z });
  else summonCreatures(g, g.me, kind, n, s.x, s.y, s.z);
}

// Host side of the menu's requests (call from mode.onAction). True if handled.
export function summonAction(g, a, m) {
  if (!m || !a) return false;
  if (m.kind === 'summon') { if (g.data?.canSummon?.() !== false) summonCreatures(g, a, String(m.mob), Math.max(1, Math.min(10, m.n | 0)), +m.x, +m.y, +m.z); return true; }
  if (m.kind === 'peaceful') { if (g.data?.canSummon?.() !== false) setPeaceful(g, !!m.on); return true; }
  if (m.kind === 'clearmobs') { if (g.data?.canSummon?.() !== false) { const n = clearCreatures(g); g.tell(a, `Removed ${n} creature${n === 1 ? '' : 's'}`); } return true; }
  return false;
}

function setPeaceful(g, on) {
  g.data.peaceful = on;
  if (g.role === 'host') g.net?.broadcast({ t: 'peaceful', on });
}

let summonPick = { tab: 'all', n: 1 };
// The Summon menu (J). allowed(): may this player summon right now.
export function openSummonMenu(g) {
  const root = g.ctx.root;
  if (root.querySelector('.sm-menu')) return;
  g.ui = 'summon';
  g.input.unlock();
  g.hud.resume?.classList.add('hidden');
  const el = document.createElement('div');
  el.className = 'sm-menu';
  const kinds = Object.keys(MOBS);
  const tabs = [['all', 'All'], ['animal', 'Animals'], ['monster', 'Monsters'], ['dino', 'Dinosaurs']];
  const card = (k) => {
    const d = MOBS[k], [t, cls] = TEMPER(d);
    return `<button class="sm-card" data-mob="${k}" data-g="${creatureGroup(k)}" style="--c:#${(d.color ?? 0x7a8a6a).toString(16).padStart(6, '0')}">
      <span class="sm-pic"><img alt="" data-pic="${k}"></span><b>${esc(d.name)}</b><small class="${cls}">${t}</small></button>`;
  };
  el.innerHTML = `<div class="sm-card-wrap" role="dialog" aria-label="Summon creatures">
    <div class="sm-head">
      <div><div class="sm-title">Summon</div><div class="sm-sub">Click a creature: it appears where you are looking</div></div>
      <button class="cb-x" data-sm="close" title="Close (Esc)">${ICON.close}</button>
    </div>
    <div class="sm-bar">
      <div class="sm-tabs">${tabs.map(([id, l]) => `<button class="sm-tab ${summonPick.tab === id ? 'on' : ''}" data-tab="${id}">${l}</button>`).join('')}</div>
      <div class="sm-count"><span>How many</span>${[1, 3, 5, 10].map((n) => `<button class="sm-n ${summonPick.n === n ? 'on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>
    </div>
    <div class="sm-grid">${kinds.map(card).join('')}</div>
    <div class="sm-foot">
      <label class="cg-tog sm-calm"><span class="toggle"><input type="checkbox" data-calm ${g.data?.peaceful !== false ? 'checked' : ''}><i></i></span><span><b>Calm monsters</b><small>They wander instead of attacking</small></span></label>
      <span class="sm-live">${creatureCount(g)} / ${MAX_CREATURES} creatures</span>
      <button class="btn btn-red cb-btn" data-sm="clear">REMOVE ALL</button>
    </div>
  </div>`;
  root.appendChild(el);
  const applyTab = () => {
    el.querySelectorAll('.sm-tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === summonPick.tab));
    el.querySelectorAll('.sm-card').forEach((c) => c.classList.toggle('hidden', summonPick.tab !== 'all' && c.dataset.g !== summonPick.tab));
  };
  applyTab();
  // Pictures render a few per frame so the menu opens at once.
  const imgs = [...el.querySelectorAll('[data-pic]')];
  let pi = 0;
  const paint = () => {
    if (!el.isConnected) { freePictures(); return; }
    for (let k = 0; k < 4 && pi < imgs.length; k++, pi++) { const url = mobPicture(imgs[pi].dataset.pic); if (url) imgs[pi].src = url; else imgs[pi].parentElement.classList.add('none'); }
    if (pi < imgs.length) requestAnimationFrame(paint); else freePictures();
  };
  requestAnimationFrame(paint);
  let closed = false;
  const close = (how) => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey, true);
    el.remove();
    if (g.disposed) return;
    g.ui = null;
    if (how === 'esc') g.hud.resume?.classList.remove('hidden');
    else g.input.lock();
  };
  const onKey = (e) => {
    if (e.key === 'Escape' || (e.code === 'KeyJ' && !e.repeat)) { e.preventDefault(); e.stopImmediatePropagation(); close(e.key === 'Escape' ? 'esc' : 'key'); }
  };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  el.addEventListener('change', (e) => {
    if (!e.target.matches('[data-calm]')) return;
    const on = e.target.checked;
    if (g.role === 'client') g.net?.send({ t: 'act', kind: 'peaceful', on });
    else setPeaceful(g, on);
  });
  el.addEventListener('click', (e) => {
    const t = e.target;
    const tab = t.closest('[data-tab]');
    if (tab) { summonPick.tab = tab.dataset.tab; applyTab(); return; }
    const n = t.closest('[data-n]');
    if (n) { summonPick.n = Number(n.dataset.n); el.querySelectorAll('.sm-n').forEach((b) => b.classList.toggle('on', b === n)); return; }
    const mob = t.closest('[data-mob]');
    if (mob) {
      requestSummon(g, mob.dataset.mob, summonPick.n);
      g.hud.showAction(`Summoned ${summonPick.n > 1 ? `${summonPick.n} x ` : ''}<b>${esc(MOBS[mob.dataset.mob].name)}</b>`, 2);
      if (!e.shiftKey) close('pick');
      else el.querySelector('.sm-live').textContent = `${creatureCount(g)} / ${MAX_CREATURES} creatures`;
      return;
    }
    const b = t.closest('[data-sm]');
    if (!b) return;
    if (b.dataset.sm === 'close') close('button');
    else if (b.dataset.sm === 'clear') {
      if (g.role === 'client') g.net?.send({ t: 'act', kind: 'clearmobs' });
      else { const k = clearCreatures(g); g.hud.showAction(`Removed ${k} creature${k === 1 ? '' : 's'}`, 2); }
      el.querySelector('.sm-live').textContent = `0 / ${MAX_CREATURES} creatures`;
    }
  });
}

// Mob behaviour for a mode with summoned creatures (Creative, Custom Games).
// Call from generate(); the mode forwards botThink / isEnemy / onFx / tick.
export function installCreatures(game, { canSummon = () => true } = {}) {
  installMobFx(game);
  game.data.peaceful ??= true;
  game.data.canSummon = canSummon;
  game.mobRules = { boomPower: 3, boom: { breakBlocks: false } };
  game.keyHooks.set('KeyJ', (e) => {
    if (e.repeat || game.state === 'ended' || !game.me?.alive) return false;
    if (!canSummon()) return false;
    openSummonMenu(game);
    return true;
  });
}
export const creatureHooks = {
  botThink(g, a, bot) { return a.mob ? mobGoal(g, a, bot) : { type: 'hold' }; },
  isEnemy(g, a, b) {
    if (a.mob) return g.data?.peaceful ? false : mobHostile(g, a, b);
    if (b.mob) return true;
    if (!g.rules.pvp) return false;
    return a.team < 0 || a.team !== b.team;
  },
  onFx(g, fx) { return mobFx(g, fx); },
  onDamage(g, t, dmg, cause) { return cause === 'sun' ? 0 : dmg; },
  clientMessage(g, m) { if (m?.t === 'peaceful') { g.data.peaceful = !!m.on; return true; } return false; },
  tick(g) { tickMobs(g); },
  dispose(g) { disposeMobFx(g); },
};

// ------------------------------------------------------------ the mode

const KIT = [B.STONE_TILES, B.PLANKS, B.WHITE_BRICKS, B.GLASS, B.STAIRS_PLANK, B.SLAB_STONE, B.FENCE, B.LAMP, B.FLUFF + 6];
const humans = (g) => [...g.actors.values()].filter((a) => a.human);

function giveKit(g, a) {
  if (!a.inv || a.inv.slots.some(Boolean)) return;
  g.setInventory(a, KIT.map((id) => ({ id: `block:${id}`, count: 64 })));
}

function spawnAt(g, a) {
  const s = g.data?.spawn ?? SPAWN;
  return { x: s.x + (Math.random() - 0.5) * 1.6, y: s.y, z: s.z + (Math.random() - 0.5) * 1.6, yaw: s.yaw ?? 0 };
}

export default {
  id: 'creative',
  name: 'Creative',
  world: { size: CREATIVE_SIZE, sky: 'day', fog: [110, 260] },
  players: 8,
  bots: false,
  music: 'build',
  persist: true,
  buildInLobby: true,
  commandsForAll: true,
  noDrops: true,
  rules: {
    build: true, breakAll: true, breakPlaced: true, infiniteBlocks: true, instantBreak: true, fly: true, pvp: false, fall: false, hunger: false, noHealth: true,
    respawn: 20, voidY: -12, dropOnDeath: false, keepInventory: true, regen: true, lateJoin: true, showNames: true, armorSlots: true,
  },

  generate(world, rand, { save, game }) {
    const host = game.role !== 'client';
    game.data = { loaded: host, spawn: { ...SPAWN }, startTick: 0 };
    if (host) {
      let ok = false;
      if (save?.world) {
        try { loadWorldString(world, save.world, save.size); ok = true; } catch (e) { console.warn('[creative] save unreadable, new world', e); }
      }
      if (!ok) buildCreativeWorld(world);
      // A pre-v2 save stored block edits only: the runtime applies them after this.
      if (save?.me && Number.isFinite(save.me.x)) game.data.myPos = save.me;
      // Joiners get the world from installWorldSync, so the welcome stays tiny.
      game.saveData = { v: 2 };
    } else {
      // A glass pad to hover over while the world downloads.
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) world.put(Math.floor(SPAWN.x) + dx, GROUND - 1, Math.floor(SPAWN.z) + dz, B.GLASS);
    }
    installWorldSync(game, { loadingText: 'Loading the creative world…' });
    installCreatures(game);
    return { spawns: [SPAWN], lobby: SPAWN, voidY: -12 };
  },

  setup(g) {
    g.data.startTick = g.tickN;
    g.setTime(0.42);
    const free = (p) => p && !g.world.solidAt(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) && !g.world.solidAt(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) && p.y > 1;
    if (!free(g.data.myPos)) g.data.myPos = null;
    for (const a of humans(g)) {
      const s = a === g.me && g.data.myPos ? g.data.myPos : spawnAt(g, a);
      g.teleport(a, s.x, s.y, s.z, s.yaw ?? 0);
      giveKit(g, a);
    }
    if (g.me) { g.me.body.flying = !!g.data.myPos; }
    g.hud.showTip('Creative: <b>E</b> every block and item · <b>J</b> summon creatures · <b>M</b> map · double-tap <b>Space</b> to fly · your world saves itself', 8);
  },

  tick(g) { creatureHooks.tick(g); tickTnt(g); },
  onUse(g, a, it, first) { return useSpawnEgg(g, a, it, first); },
  botThink: creatureHooks.botThink,
  isEnemy: creatureHooks.isEnemy,
  onFx: creatureHooks.onFx,
  onDamage: creatureHooks.onDamage,
  onAction(g, a, m) { summonAction(g, a, m); },
  dispose(g) { creatureHooks.dispose(g); },

  onJoin(g, a) {
    giveKit(g, a);
    g.title(a, 'Creative', `Building in ${esc(g.me?.name ?? 'a friend')}'s world`, 3, '#ff7ad9');
  },

  spawnPoint(g, a) { return spawnAt(g, a); },
  onDeath(g, victim) { return victim.mob ? {} : { respawn: 20 }; },

  palette() { return creativePalette(); },

  canBuild(g) { return g.data?.loaded !== false; },
  canBreak(g, a, x, y, z, id) { return g.data?.loaded !== false && id !== B.BEDROCK; },
  onPlace(g, a, x, y, z, id) { fixFacing(g, a, x, y, z, id); },   // TNT waits for a Spark Striker
  lightTnt(g, x, y, z) { primeTnt(g, x, y, z); },

  onClientMessage(g, m) {
    if (creatureHooks.clientMessage(g, m)) return;
    const p = takeWorldChunk(g, m);
    if (!p) return;
    applyWorld(g, p);
    g.data.loaded = true;
    g.hud.showAction('World loaded · happy building!', 2.5);
  },

  hud(g, a) {
    const list = humans(g);
    const fresh = g.tickN - (g.data?.startTick ?? 0) < 40 * TPS;
    void a;
    return {
      objective: fresh ? '<div class="obj-pill cr-pill">CREATIVE · <kbd>E</kbd> every block · <kbd>J</kbd> summon · <kbd>M</kbd> map · double-tap <kbd>Space</kbd> to fly</div>' : '',
      board: {
        title: 'CREATIVE',
        rows: [
          `Builders <b>${list.length}</b>`,
          ...list.slice(0, 6).map((x) => `<span class="cr-name">${esc(x.name)}</span>`),
          '<span class="cr-dim">World saves itself</span>',
        ],
      },
    };
  },

  save(g) {
    const me = g.me?.body?.pos;
    return { v: 2, size: [g.world.sx, g.world.sy, g.world.sz], world: encodeWorld(g.world.data), me: me ? { x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +(g.me.yaw ?? 0).toFixed(2) } : null };
  },
};
