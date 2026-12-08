// Farming, in every mode: a hoe tills grass or dirt into farmland (right
// click), seeds / carrots / potatoes plant on farmland, crops grow through 4
// stages (faster near water), bone meal speeds them up, and a ripe crop drops
// food and seeds. Tall grass sometimes drops seeds, carrots or potatoes.
// The host owns growth; clients send { t: 'act', kind: 'farm' }.
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';

const TILLABLE = (id) => id === B.TURF || id === B.LOAM || (BLOCKS[id]?.solid && !BLOCKS[id].crop && !BLOCKS[id].farmland && BLOCKS[id].tiles?.bottom === 'loam' && /turf|grass|moss/i.test(BLOCKS[id].name ?? ''));
const isCrop = (id) => !!BLOCKS[id]?.crop;
const nearWater = (w, x, y, z) => {
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (const dy of [0, -1]) if (BLOCKS[w.get(x + dx, y + dy, z + dz)]?.liquid && w.get(x + dx, y + dy, z + dz) === B.WATER) return true;
  return false;
};

function setSync(g, x, y, z, id) {
  g.world.set(x, y, z, id, true);
  g.broadcastBlock?.(x, y, z);
}

// Right click with the held item on block t. Returns true when it was a farming action.
export function farmUse(g, a, t) {
  const it = getItem(a.inv?.heldId());
  if (!it || !t) return false;
  const want = it.kind === 'hoe' ? TILLABLE(t.id) && g.world.get(t.x, t.y + 1, t.z) === B.AIR
    : it.plants ? BLOCKS[t.id]?.farmland && g.world.get(t.x, t.y + 1, t.z) === B.AIR
    : it.id === 'bone_meal' ? isCrop(t.id) && BLOCKS[t.id].crop.stage < BLOCKS[t.id].crop.max
    : false;
  if (!want) return false;
  a.swing = 1;
  if (g.role === 'client') { g.net.send({ t: 'act', kind: 'farm', x: t.x, y: t.y, z: t.z }); return true; }
  farmAt(g, a, t.x, t.y, t.z);
  return true;
}

// Host: do the farming action for actor a's held item at (x, y, z).
export function farmAt(g, a, x, y, z) {
  const it = getItem(a.inv?.heldId());
  const id = g.world.get(x, y, z);
  if (!it) return false;
  const take = () => { if (!g.rules.infiniteBlocks) { a.inv.remove(it.id, 1); g.sendInv?.(a); a.inv.touch?.(); } };
  if (it.kind === 'hoe' && TILLABLE(id) && g.world.get(x, y + 1, z) === B.AIR) {
    if (!g.canBuildAt(a, x, y, z)) return false;
    setSync(g, x, y, z, B.FARMLAND);
    g.fxAll?.({ k: 'sound', name: 'dig', x: x + 0.5, y: y + 1, z: z + 0.5 });
    return true;
  }
  if (it.plants && BLOCKS[id]?.farmland && g.world.get(x, y + 1, z) === B.AIR && B[it.plants] != null) {
    if (!g.canBuildAt(a, x, y + 1, z)) return false;
    setSync(g, x, y + 1, z, B[it.plants]);
    (g.farm ??= { crops: new Set() }).crops.add(`${x},${y + 1},${z}`);
    take();
    return true;
  }
  if (it.id === 'bone_meal' && isCrop(id)) {
    const c = BLOCKS[id].crop;
    if (c.stage >= c.max) return false;
    setSync(g, x, y, z, id + Math.min(c.max - c.stage, 1 + Math.floor(Math.random() * 2)));
    g.particles?.burst?.(x + 0.5, y + 0.5, z + 0.5, [120, 230, 90], 8, { spread: 0.4, speed: 0.6, gravity: 1, size: 0.08, life: [0.4, 0.8] });
    take();
    return true;
  }
  return false;
}

// Host: crops grow. Planted crops are tracked; crops in loaded worlds (saved
// games) are found by sampling around players, so growth carries on after a reload.
export function farmTick(g) {
  if (g.role === 'client' || g.tickN % 20 !== 3) return;
  const F = (g.farm ??= { crops: new Set() });
  const w = g.world;
  const hs = [...g.actors.values()].filter((a) => a.human && a.alive && a.body);
  if (!hs.length) return;
  for (const h of hs) for (let i = 0; i < 40; i++) {
    const x = Math.floor(h.body.pos.x + (Math.random() - 0.5) * 48), y = Math.floor(h.body.pos.y + (Math.random() - 0.5) * 12), z = Math.floor(h.body.pos.z + (Math.random() - 0.5) * 48);
    if (isCrop(w.get(x, y, z))) F.crops.add(`${x},${y},${z}`);
  }
  for (const k of F.crops) {
    const [x, y, z] = k.split(',').map(Number);
    const id = w.get(x, y, z);
    if (!isCrop(id)) { F.crops.delete(k); continue; }
    const c = BLOCKS[id].crop;
    if (c.stage >= c.max) { F.crops.delete(k); continue; }
    if (!hs.some((h) => Math.abs(h.body.pos.x - x) < 96 && Math.abs(h.body.pos.z - z) < 96)) continue;   // only near players
    // About 40 s a stage, 25 s next to water: ripe in 1.5 to 2 minutes.
    if (Math.random() < (nearWater(w, x, y - 1, z) ? 1 / 25 : 1 / 40)) setSync(g, x, y, z, id + 1);
  }
}

// What a broken crop (or tall grass) drops: [[item, count], ...] or null.
export function farmDrops(id) {
  const r = Math.random;
  if (id === B.TALL_GRASS) {
    const v = r();
    return v < 0.12 ? [['wheat_seeds', 1]] : v < 0.15 ? [['beet_seeds', 1]] : v < 0.165 ? [['carrot', 1]] : v < 0.18 ? [['potato', 1]] : [];
  }
  const c = BLOCKS[id]?.crop;
  if (!c) return null;
  const ripe = c.stage >= c.max;
  switch (c.kind) {
    case 'wheat': return ripe ? [['wheat', 1], ['wheat_seeds', 1 + Math.floor(r() * 3)]] : [['wheat_seeds', 1]];
    case 'carrot': return [['carrot', ripe ? 2 + Math.floor(r() * 3) : 1]];
    case 'potato': return [['potato', ripe ? 2 + Math.floor(r() * 3) : 1]];
    case 'beet': return ripe ? [['beetroot', 1], ['beet_seeds', 1 + Math.floor(r() * 2)]] : [['beet_seeds', 1]];
    default: return [];
  }
}
