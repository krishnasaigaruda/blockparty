// Block physics for Survival World (host-authoritative, synced through the
// normal block-set path):
//  - falling blocks: sand, gravel and red sand drop (with a short fall
//    animation) when nothing holds them up, and land on the first solid block
//  - simple limited fluid flow: sources spread a few blocks sideways and
//    downhill as "flowing" levels, flows drain when their source goes, lava
//    meeting water turns to obsidian / cobble. Updates are scheduled and a
//    fixed number run per tick, so nothing can freeze the game.
//  - buckets: scoop and pour source blocks, milk cows, drink milk
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { play } from '../../engine/audio.js';

const DELAY = { water: 5, lava: 18 };
const MAXL = { water: 4, lava: 2 };
const SRC = { water: B.WATER, lava: B.LAVA };
const FLOW = { water: B.WATER_FLOW, lava: B.LAVA_FLOW };
// Mod liquids (src/mods/registry.js): a source id plus `max` flowing ids that
// follow it. They flow like water or lava but never mix with them.
export function registerFluid(name, { src, flow, max = 3, delay = 8 }) {
  SRC[name] = src; FLOW[name] = flow; MAXL[name] = Math.max(1, Math.min(4, max | 0)); DELAY[name] = Math.max(1, Math.min(60, delay | 0));
}
export function unregisterFluid(name) { if (name !== 'water' && name !== 'lava') { delete SRC[name]; delete FLOW[name]; delete MAXL[name]; delete DELAY[name]; } }
export const fluidSource = (name) => SRC[name];
const BUDGET = 96;          // fluid updates per tick
const FALL_BUDGET = 48;     // fall checks per tick
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const flowId = (fluid, L) => FLOW[fluid] + L - 1;
const K = 32768;
const key = (x, y, z) => (y * K + z) * K + x;
const unkey = (k) => [k % K, Math.floor(k / (K * K)), Math.floor(k / K) % K];

export function installFluids(game) {
  game.fluids = { due: new Map(), queued: new Set(), falls: new Map(), fallCheck: new Set(), fires: new Map() };
}

// ------------------------------------------------------------ fire
// Lava sets wood, planks, leaves, wool and hay next to it alight. A burning
// block shows flames (render/flames.js, same art as campfires) for a few
// seconds, may light a neighbour, then burns away. Host-side; every machine
// gets 'fire' / 'fireOut' fx for the visuals. At most MAX_FIRES at once.
const MAX_FIRES = 48;
const NOT_FLAMMABLE = /chest|table|furnace|campfire|bed|door|sign|barrel|crafting|loom|stove/i;
export function flammable(id) {
  const b = BLOCKS[id];
  if (!b || !id || b.liquid || b.chest || NOT_FLAMMABLE.test(b.name ?? '')) return false;
  return b.tool === 'axe' || b.tool === 'shears' || /leaf|leaves|hay|carpet|fluff|wool|thatch|log|plank/i.test(b.name ?? '');
}
function ignite(game, x, y, z) {
  const F = game.fluids, k = key(x, y, z);
  if (!F || F.fires.has(k) || F.fires.size >= MAX_FIRES || !flammable(at(game.world, x, y, z))) return;
  const secs = 4 + Math.random() * 4;
  F.fires.set(k, { x, y, z, until: game.tickN + Math.round(secs * 20) });
  game.fxAll({ k: 'fire', x, y, z, s: secs });
}
// Spark Striker on a block (no portal to light): something burnable catches
// fire (and burns away); anything else just gets flames on top for a while.
export function strikeFire(game, x, y, z) {
  if (flammable(at(game.world, x, y, z))) { ignite(game, x, y, z); return; }
  if (!at(game.world, x, y, z)) return;
  game.fxAll({ k: 'fire', x, y, z, s: 5 });
  game.fxAll({ k: 'sound', name: 'fuse', at: { x, y, z }, r: 12 });
}
const NEAR = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1]];
function igniteAround(game, x, y, z, chance) {
  for (const [dx, dy, dz] of NEAR) if (Math.random() < chance) ignite(game, x + dx, y + dy, z + dz);
}
function tickFires(game) {
  const F = game.fluids;
  if (!F.fires.size || game.tickN % 10) return;
  for (const [k, f] of F.fires) {
    if (!flammable(at(game.world, f.x, f.y, f.z))) { F.fires.delete(k); game.fxAll({ k: 'fireOut', x: f.x, y: f.y, z: f.z }); continue; }
    if (game.tickN >= f.until) {
      F.fires.delete(k);
      setBlock(game, f.x, f.y, f.z, B.AIR);
      game.fxAll({ k: 'fireOut', x: f.x, y: f.y, z: f.z, burnt: true });
      blockChanged(game, f.x, f.y, f.z);
      continue;
    }
    // Spreads a little: now and then a neighbour catches.
    if (Math.random() < 0.06) igniteAround(game, f.x, f.y, f.z, 0.25);
  }
}

const loaded = (w, x, z) => (w.hasColumn ? w.hasColumn(x >> 4, z >> 4) : true);
// Unloaded columns read as solid so nothing flows (or generates) out there.
const at = (w, x, y, z) => (loaded(w, x, z) ? w.get(x, y, z) : B.BEDROCK);

function setBlock(game, x, y, z, id) {
  game.world.set(x, y, z, id);
  if (game.role === 'host') game.net.broadcast({ t: 'blk', x, y, z, id });
}

// ------------------------------------------------------------ scheduling

function schedule(game, x, y, z, delay) {
  const F = game.fluids;
  if (!F || y < 0 || y >= game.world.sy) return;
  const k = key(x, y, z);
  if (F.queued.has(k)) return;
  F.queued.add(k);
  const t = game.tickN + delay;
  let list = F.due.get(t);
  if (!list) F.due.set(t, (list = []));
  list.push(k);
}

// Something changed at (x, y, z) (host): nearby liquids re-check themselves,
// and blocks that fall check their support.
export function blockChanged(game, x, y, z) {
  const F = game.fluids;
  if (!F || game.role === 'client') return;
  const w = game.world;
  for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
    const b = BLOCKS[at(w, x + dx, y + dy, z + dz)];
    if (b?.fluid && DELAY[b.fluid]) schedule(game, x + dx, y + dy, z + dz, DELAY[b.fluid]);
  }
  F.fallCheck.add(key(x, y, z));
  F.fallCheck.add(key(x, y + 1, z));
  if (BLOCKS[at(w, x, y, z)]?.fluid === 'water') for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) F.fallCheck.add(key(x + dx, y, z + dz));
}

// ------------------------------------------------------------ fluids

function canFlowInto(id, fluid, level) {
  if (id === B.AIR) return true;
  const b = BLOCKS[id];
  if (!b) return false;
  if (b.fluid) return b.fluid === fluid && b.flow > level;
  return b.render === 'cross' && !b.climbable;   // washes plants away
}

function updateFluid(game, x, y, z) {
  const w = game.world;
  if (!loaded(w, x, z)) return;
  const id = w.get(x, y, z), b = BLOCKS[id];
  if (!b?.fluid || !MAXL[b.fluid]) return;
  const fluid = b.fluid, L = b.flow, max = MAXL[fluid];
  if (fluid === 'lava') {
    // Lava touching water hardens.
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
      if (BLOCKS[at(w, x + dx, y + dy, z + dz)]?.fluid === 'water') {
        setBlock(game, x, y, z, L === 0 ? B.OBSIDIAN : B.COBBLE);
        game.fxAll({ k: 'burst', x: x + 0.5, y: y + 1, z: z + 0.5, rgb: [200, 200, 210], n: 10, o: { spread: 0.4, speed: 1.2, gravity: -2 } });
        game.fxAll({ k: 'sound', name: 'splash', at: { x, y, z }, r: 16 });
        blockChanged(game, x, y, z);
        return;
      }
    }
    igniteAround(game, x, y, z, 0.3);
  } else if (fluid === 'water') {
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
      if (BLOCKS[at(w, x + dx, y + dy, z + dz)]?.fluid === 'lava') schedule(game, x + dx, y + dy, z + dz, 1);
    }
  }
  // Pools fill up level: flowing water between two or more still-water
  // cells, resting on something (or on still water), becomes still water.
  if (L > 0 && fluid === 'water') {
    let srcs = 0, closed = true;
    for (const [dx, dz] of SIDES) {
      const nb = BLOCKS[at(w, x + dx, y, z + dz)];
      if (nb?.fluid === 'water' && !nb.flow) srcs++;
      else if (!(nb?.solid || nb?.fluid === 'water')) closed = false;   // open side: it's a stream, not a pool
    }
    const below = BLOCKS[at(w, x, y - 1, z)];
    // Two still neighbours (classic), or one inside a closed pool (a single bucket fills a pit).
    if ((srcs >= 2 || (srcs >= 1 && closed)) && (below?.solid || (below?.fluid === 'water' && !below.flow))) {
      setBlock(game, x, y, z, SRC.water);
      blockChanged(game, x, y, z);
      return;
    }
  }
  if (L > 0) {
    // A flow lives on what feeds it: liquid above, or a stronger neighbour
    // that is itself spreading sideways (a source, or resting on something).
    let want = 99;
    if (BLOCKS[at(w, x, y + 1, z)]?.fluid === fluid) want = 1;
    else for (const [dx, dz] of SIDES) {
      const nb = BLOCKS[at(w, x + dx, y, z + dz)];
      if (nb?.fluid !== fluid) continue;
      if (nb.flow > 0 && canFlowInto(at(w, x + dx, y - 1, z + dz), fluid, 1)) continue;
      want = Math.min(want, nb.flow + 1);
    }
    const nid = want > max ? B.AIR : flowId(fluid, want);
    if (nid !== id) {
      setBlock(game, x, y, z, nid);
      blockChanged(game, x, y, z);
      return;
    }
  }
  // Spread: straight down first; sideways only when resting on something.
  const below = at(w, x, y - 1, z);
  if (y > 0 && canFlowInto(below, fluid, 1)) { setBlock(game, x, y - 1, z, flowId(fluid, 1)); blockChanged(game, x, y - 1, z); return; }
  if (BLOCKS[below]?.fluid === fluid || L >= max) return;
  for (const [dx, dz] of SIDES) {
    const nx = x + dx, nz = z + dz;
    if (!loaded(w, nx, nz)) continue;
    if (canFlowInto(w.get(nx, y, nz), fluid, L + 1)) { setBlock(game, nx, y, nz, flowId(fluid, L + 1)); blockChanged(game, nx, y, nz); }
  }
}

// ------------------------------------------------------------ falling blocks

const canFallInto = (id) => id === B.AIR || !!BLOCKS[id]?.liquid || (BLOCKS[id]?.render === 'cross' && !BLOCKS[id]?.climbable);

function checkFall(game, x, y, z) {
  const w = game.world;
  if (y <= 0 || !loaded(w, x, z)) return;
  const id = w.get(x, y, z);
  // Concrete powder touching water sets into concrete.
  const hz = BLOCKS[id]?.hardensTo;
  if (hz && [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]].some(([dx, dy, dz]) => BLOCKS[at(w, x + dx, y + dy, z + dz)]?.fluid === 'water')) { setBlock(game, x, y, z, hz); return; }
  if (!BLOCKS[id]?.falls || !canFallInto(w.get(x, y - 1, z))) return;
  if (game.mode.noFall?.(game, x, y, z)) return;   // e.g. One Block's magic block, which you stand on
  const M = game.mobFx;
  setBlock(game, x, y, z, B.AIR);
  const fid = M ? (M.seq = (M.seq ?? 0) + 1) : Math.random();
  game.fluids.falls.set(fid, { id: fid, block: id, x: x + 0.5, y, z: z + 0.5, vy: 0, age: 0, by: null });
  game.fxAll({ k: 'fblock', id: fid, block: id, x: x + 0.5, y, z: z + 0.5 });
  blockChanged(game, x, y, z);   // the block above checks next
}

function tickFalls(game) {
  const F = game.fluids, w = game.world;
  for (const f of F.falls.values()) {
    f.age++;
    f.vy = f.vy * 0.99 - 0.05;
    const ny = f.y + f.vy;
    const X = Math.floor(f.x), Z = Math.floor(f.z);
    const cell = Math.floor(ny);
    const hit = cell < 1 || !canFallInto(at(w, X, cell, Z));
    if (!hit && f.age < 400) { f.y = ny; continue; }
    F.falls.delete(f.id);
    game.fxAll({ k: 'arrowGone', id: f.id });
    let ty = Math.max(1, cell + 1);
    while (ty < w.sy - 1 && !canFallInto(at(w, X, ty, Z))) ty++;
    const cur = at(w, X, ty, Z);
    if (cell < 1 || ty >= w.sy - 1) { game.spawnDrop(`block:${f.block}`, 1, f.x, Math.max(1, ty), f.z); continue; }
    if (BLOCKS[cur]?.render === 'cross') game.spawnDrop(`block:${f.block}`, 1, f.x, ty + 0.5, f.z);
    else {
      setBlock(game, X, ty, Z, f.block);
      game.fxAll({ k: 'block', x: X, y: ty, z: Z, id: f.block });
      blockChanged(game, X, ty, Z);
      // Anyone standing in the landing cell gets nudged out of it.
      for (const a of game.actors.values()) {
        const p = a.body.pos;
        if (a.alive && Math.floor(p.x) === X && Math.floor(p.z) === Z && p.y >= ty - 0.5 && p.y < ty + 1) game.teleport(a, p.x, ty + 1.01, p.z);
      }
    }
  }
}

// ------------------------------------------------------------ per tick (host)

export function tickFluids(game) {
  const F = game.fluids;
  if (!F) return;
  const terrain = game.map?.terrain;
  if (game.role === 'client') { if (terrain?.springs) terrain.springs.length = 0; return; }
  // Springs placed by the generator start running once their column is here.
  if (terrain?.springs?.length) {
    for (let i = 0; i < 24 && terrain.springs.length; i++) {
      const [x, y, z] = terrain.springs.pop();
      if (loaded(game.world, x, z)) schedule(game, x, y, z, 2);
    }
  }
  // Lava a map was built with (forges, pools in caves) sits still until
  // something touches it; near players, lava with open air beside or below
  // wakes up and flows like placed lava. (Water is left alone: lakes stay put.)
  if (game.tickN % 10 === 4) {
    const w = game.world;
    for (const h of game.actors.values()) {
      if (!h.human || !h.alive || !h.body) continue;
      // Tall caves (the Ember Depths) need a taller look than the overworld.
      const tall = h.body.pos.x < 4096 ? 70 : 24;   // x below 4096 is the Ember Depths (dimgen NETHER_MAX_X)
      for (let i = 0; i < 80; i++) {
        const x = Math.floor(h.body.pos.x + (Math.random() - 0.5) * 48), y = Math.floor(h.body.pos.y + (Math.random() - 0.5) * tall), z = Math.floor(h.body.pos.z + (Math.random() - 0.5) * 48);
        const fl = BLOCKS[at(w, x, y, z)]?.fluid;
        // Water only pours off a ledge (open air below); lakes stay put.
        if (fl === 'water' && at(w, x, y, z) === B.WATER && at(w, x, y - 1, z) === B.AIR) { schedule(game, x, y, z, DELAY.water); continue; }
        if (fl !== 'lava') continue;
        if (Math.random() < 0.04) igniteAround(game, x, y, z, 0.3);   // lava pools now and then light trees beside them
        if ([[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]].some(([dx, dy, dz]) => at(w, x + dx, y + dy, z + dz) === B.AIR)) schedule(game, x, y, z, DELAY.lava);
      }
    }
  }
  let n = 0;
  for (const k of F.fallCheck) {
    F.fallCheck.delete(k);
    const [x, y, z] = unkey(k);
    checkFall(game, x, y, z);
    if (++n >= FALL_BUDGET) break;
  }
  tickFalls(game);
  tickFires(game);
  let left = BUDGET;
  for (const [t, list] of F.due) {
    if (t > game.tickN) continue;
    F.due.delete(t);
    while (list.length) {
      if (left-- <= 0) {
        // Out of budget: the rest waits for the next tick.
        const nt = game.tickN + 1;
        const nl = F.due.get(nt);
        if (nl) nl.push(...list); else F.due.set(nt, list);
        return;
      }
      const k = list.pop();
      F.queued.delete(k);
      const [x, y, z] = unkey(k);
      updateFluid(game, x, y, z);
    }
  }
}

// fx kinds (every machine). Returns true when handled.
export function fluidFx(game, fx) {
  const fl = game.renderer?.flames;
  if (fx.k === 'fire') { fl?.fireAt(fx.x, fx.y, fx.z, fx.s ?? 6); return true; }
  if (fx.k === 'fireOut') {
    fl?.fireOut(fx.x, fx.y, fx.z);
    if (fx.burnt && game.near?.(fx, 40)) game.particles?.burst(fx.x + 0.5, fx.y + 0.5, fx.z + 0.5, [60, 58, 56], 6, { spread: 0.4, speed: 0.8, gravity: -1.5, size: 0.14, life: [0.8, 1.6] });
    return true;
  }
  if (fx.k !== 'fblock') return false;
  const M = game.mobFx;
  if (M) M.vis.set(fx.id, { id: fx.id, kind: 'fblock', block: fx.block, x: fx.x, y: fx.y, z: fx.z, vx: 0, vy: 0, vz: 0, stuck: false, age: 0 });
  return true;
}

// ------------------------------------------------------------ buckets

// Replace one of the held item with another (keeps a stack of empties tidy).
export function swapHeld(game, a, id) {
  const inv = a.inv, s = inv.slots[inv.selected];
  if (s && s.count > 1) {
    inv.removeAt(inv.selected, 1);
    const left = inv.add(id, 1);
    if (left > 0) game.dropItem?.(a, id, left);
  } else inv.slots[inv.selected] = { id, count: 1 };
  inv.touch();
  if (a === game.me) game.hud.setHotbar?.(inv);
}

// Walk the look ray in small steps: the first source liquid (scoop) and the
// last free cell before something solid (pour).
function nearestSource(w, x0, y0, z0, fluid) {
  const seen = new Set([`${x0},${y0},${z0}`]), q = [[x0, y0, z0, 0]];
  while (q.length) {
    const [x, y, z, d] = q.shift();
    const id = w.get(x, y, z), b = BLOCKS[id];
    if (b?.fluid === fluid && b.flow === 0) return { x, y, z, id };
    if (d >= 4) continue;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
      const k = `${x + dx},${y + dy},${z + dz}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (BLOCKS[w.get(x + dx, y + dy, z + dz)]?.fluid === fluid) q.push([x + dx, y + dy, z + dz, d + 1]);
    }
  }
  return null;
}

function bucketRay(game) {
  const e = game.eye(), d = game.lookDir(), w = game.world;
  let prev = null, lx = null, ly = null, lz = null;
  for (let t = 0; t <= 5; t += 0.05) {
    const x = Math.floor(e.x + d.x * t), y = Math.floor(e.y + d.y * t), z = Math.floor(e.z + d.z * t);
    if (x === lx && y === ly && z === lz) continue;
    lx = x; ly = y; lz = z;
    const id = w.get(x, y, z), b = BLOCKS[id];
    if (b?.fluid && b.flow === 0) return { source: { x, y, z, id }, free: prev };
    // Aiming at flowing water/lava: scoop the nearest source it comes from
    // (searching the connected liquid a few blocks around), so you don't
    // have to hunt for the one exact source block.
    if (b?.fluid && b.flow > 0) {
      const src = nearestSource(w, x, y, z, b.fluid);
      if (src) return { source: src, free: prev };
    }
    if (id === B.AIR || b?.fluid || (b?.render === 'cross' && !b.climbable)) { prev = { x, y, z }; continue; }
    return { source: null, free: prev, solid: true };
  }
  return { source: null, free: null };
}

// mode.onUse for buckets and milk (the local player). Returns true if used.
export function useBucket(game, a, it, guard = null) {
  if (a !== game.me) return false;
  if (it.kind === 'drink') {
    a.effects = {};
    swapHeld(game, a, 'bucket');
    play('drink');
    if (game.role === 'client') game.net.send({ t: 'act', kind: 'milk' });
    game.hud.showAction?.('Every effect wears off', 1.5);
    return true;
  }
  if (it.kind !== 'bucket') return false;
  if (!it.fill) {
    const cow = game.aimActor;
    if (cow?.mob === 'cow' && cow.alive && Math.hypot(cow.body.pos.x - a.body.pos.x, cow.body.pos.z - a.body.pos.z) < 4) {
      swapHeld(game, a, 'milk_bucket');
      play('pop');
      return true;
    }
    const r = bucketRay(game);
    if (!r.source) return false;
    const { x, y, z, id } = r.source;
    if (guard && guard(x, y, z)) return true;
    if (game.role === 'client') { game.world.set(x, y, z, B.AIR); game.net.send({ t: 'act', kind: 'bucket', x, y, z }); }
    else if (!hostScoop(game, a, x, y, z)) return true;
    swapHeld(game, a, BLOCKS[id]?.bucketItem ?? (id === B.LAVA ? 'lava_bucket' : 'water_bucket'));   // bucketItem: mod liquids
    play('splash');
    return true;
  }
  const r = bucketRay(game);
  if (!r.free || !r.solid && !r.source) return false;
  const { x, y, z } = r.free;
  const src = SRC[it.fill];
  if (!game.placeBlock(a, x, y, z, src)) return true;
  a.inv.slots[a.inv.selected] = { id: 'bucket', count: 1 };
  a.inv.touch();
  game.hud.setHotbar?.(a.inv);
  play('splash');
  return true;
}

function hostScoop(game, a, x, y, z) {
  const w = game.world, id = w.get(x, y, z), b = BLOCKS[id];
  const p = a.body.pos;
  if (!b?.fluid || b.flow !== 0 || Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y - 1, z + 0.5 - p.z) > 10) return false;
  if (game.mode.canBuild && !game.mode.canBuild(game, a, x, y, z)) return false;
  setBlock(game, x, y, z, B.AIR);
  blockChanged(game, x, y, z);
  return true;
}

// mode.onAction (host). Returns true when handled.
export function fluidAction(game, a, m) {
  if (m.kind === 'bucket') {
    const x = m.x | 0, y = m.y | 0, z = m.z | 0;
    if (!hostScoop(game, a, x, y, z)) game.sendTo(a, { t: 'blk', x, y, z, id: game.world.get(x, y, z) });
    return true;
  }
  if (m.kind === 'milk') { a.effects = {}; return true; }
  return false;
}

