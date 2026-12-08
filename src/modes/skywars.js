// SKY WARS: players start locked in glass cages on floating islands: solo
// (12 players, 20 small islands), duos (8 islands for 2), squads (4 big
// islands for 4) or teams of ten (4 team islands, 40 players); see
// maps/skywars.js. The cages open after 10 seconds: loot your chests (every
// item takes half a second to take out, for players and bots), armor up,
// bridge out to the satellites and the landmark on the middle island (better
// loot; five themed maps, see maps/skywars.js) and knock everyone else into
// the void. One life each; the last
// player standing wins. Chests refill at 2:00, and from 4:00 a storm wall
// closes in on the middle so every game ends.
//
// Bows (hold to draw, let go to shoot) and pearls are simulated here (host-side projectiles, drawn on
// every machine from the same launch data).
import * as THREE from 'three';
import { ICON } from '../ui/icons.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem, stackSize } from '../engine/game/items.js';
// The maps (themes, islands, satellites, the middle landmark) live in maps/skywars.js.
import { C, TOP, MIDR, BUILD_LIMIT, VOID_Y, buildSkywarsMap, swLayout, SW_THEME_IDS } from './maps/skywars.js';
import { findPath } from '../game/nav.js';
import { esc } from '../game/hud.js';
import { TEAMS } from '../engine/config.js';
import { TPS } from '../game/runtime.js';
// Furnaces and crafting tables work like Survival's (smelting runs on the host).
import { installSurvival, tickSurvival, survivalAction, survivalClientMessage, survivalFx, openContainer, disposeSurvival, SMELT } from './survival/common.js';
import { openGrid } from './survival/stations.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration

const CAGE_T = 10 * TPS;
const REFILL_T = 120 * TPS;
const BORDER_T = 240 * TPS;
const SHRINK_T = 75 * TPS;
const BORDER_MAX = 112, BORDER_MIN = 10;
// The final circle holds for a minute, then the wall closes all the way (two
// players hiding on different floors of the landmark can't stall the game).
const FINAL_T = BORDER_T + SHRINK_T + 60 * TPS, CLOSE_T = 30 * TPS;

const ARROW_SPEED = 2.6, ARROW_G = 0.05, ARROW_DRAG = 0.99;
const BOT_BOW_WOBBLE = { easy: 0.09, normal: 0.055, hard: 0.035, insane: 0.022 };
const BRIDGE_SPEED = { easy: 0.38, normal: 0.5, hard: 0.62, insane: 0.72 };   // slower, more careful bridging
const BOW_CD = 14;

const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const ckey = (x, y, z) => `${x},${y},${z}`;
const pickR = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chance = (p) => Math.random() < p;
const between = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

// Synced block change during the game (host): world + every client.
function setBlock(g, x, y, z, id) { g.world.set(x, y, z, id); g.broadcastBlock(x, y, z); }

// ------------------------------------------------------------ loot

const ARMOR = ['helmet', 'chestplate', 'leggings', 'boots'];
const armorOf = (mat) => `${mat}_${pickR(ARMOR)}`;

function lootFor(g, info) {
  const items = [];
  const add = (id, n = 1) => items.push({ id, count: n });
  const isl = g.map.islands[info.owner];
  switch (info.kind) {
    case 'spawn':
      add(`block:${isl?.fluff ?? B.FLUFF}`, 64);
      add(chance(0.55) ? 'stone_sword' : 'wood_sword');
      add(armorOf(chance(0.5) ? 'chain' : 'leather'));
      add(armorOf(chance(0.3) ? 'chain' : 'leather'));
      add(chance(0.5) ? 'bread' : 'steak', between(2, 4));
      if (chance(0.35)) add('stone_pickaxe');
      break;
    case 'island':
      add(`block:${isl?.block ?? B.PLANKS}`, between(28, 40));
      add(armorOf(chance(0.35) ? 'iron' : 'chain'));
      if (chance(0.5)) add(armorOf(chance(0.5) ? 'chain' : 'leather'));
      if (chance(0.45)) { add('bow'); add('arrow', between(8, 16)); }
      else add(chance(0.3) ? 'iron_sword' : 'stone_axe');
      if (chance(0.25)) add('golden_apple');
      if (chance(0.2)) add('ender_pearl');
      if (chance(0.4)) add('apple', between(1, 3));
      // Something for the island furnace and crafting table.
      if (chance(0.55)) add('raw_iron', between(2, 4));
      if (chance(0.45)) add(chance(0.5) ? 'raw_meat' : 'raw_bird', between(2, 3));
      if (chance(0.5)) add('stick', between(2, 4));
      break;
    case 'sat':
      add(`block:${pickR([B.COBBLE, B.PLANKS, B.SANDSTONE])}`, between(16, 24));
      add(armorOf('iron'));
      if (chance(0.5)) { add('bow'); add('arrow', between(10, 20)); } else add('iron_sword');
      if (chance(0.5)) add('golden_apple');
      if (chance(0.3)) add('ender_pearl');
      if (chance(0.3)) add('iron_pickaxe');
      break;
    case 'mid':
      add(`block:${pickR([B.COBBLE, B.PLANKS, B.QUARTZ])}`, 32);
      add(armorOf(chance(0.6) ? 'diamond' : 'iron'));
      add(armorOf(chance(0.3) ? 'diamond' : 'iron'));
      add(chance(0.4) ? 'diamond_sword' : 'iron_sword');
      if (chance(0.5)) { add(chance(0.5) ? 'bow_power' : 'bow'); add('arrow', between(12, 24)); }
      add('golden_apple', between(1, 2));
      if (chance(0.5)) add('ender_pearl', between(1, 2));
      if (chance(0.3)) add('diamond_pickaxe');
      break;
    case 'altar':
      add('diamond_sword');
      add('diamond_chestplate');
      add(armorOf('diamond'));
      add('bow_punch'); add('arrow', 24);
      add('golden_apple', 3);
      add('ender_pearl', 2);
      add('block:' + B.QUARTZ, 32);
      break;
    default:
      add('bread', 2);
  }
  return items;
}

function scatterChest(items) {
  const slots = new Array(27).fill(null);
  for (const it of items) {
    let i = Math.floor(Math.random() * 27), n = 0;
    while (slots[i] && n++ < 30) i = (i + 7) % 27;
    if (!slots[i]) slots[i] = it;
  }
  return slots;
}

// ------------------------------------------------------------ timed chest looting

// Taking an item out of a chest takes half a second, for everyone. Players
// click a chest slot and a ring fills round it; the host moves the item into
// their bag when the time is up, unless they walked away or looked away
// first. Putting things into a chest is instant. Bots wait the same time per
// item (see lootOne).
const LOOT_T = Math.round(0.5 * TPS);
const LOOT_REACH = 5.5;     // further from the chest than this cancels the take
const LOOT_LOOK = 1.2;      // how far (radians) the view may turn off the chest

const keyPos = (key) => { const [x, y, z] = String(key).split(',').map(Number); return Number.isFinite(z) ? { x, y, z } : null; };
const isChestAt = (g, key) => { const c = keyPos(key); return !!c && !!BLOCKS[g.world.get(c.x, c.y, c.z)]?.chest; };

// Still at the chest: close enough and facing it.
function atChest(a, key) {
  const c = keyPos(key);
  if (!c || !a?.body) return false;
  const p = a.body.pos;
  const dx = c.x + 0.5 - p.x, dy = c.y + 0.5 - (p.y + 1.6), dz = c.z + 0.5 - p.z;
  const d = Math.hypot(dx, dy, dz);
  if (d > LOOT_REACH) return false;
  if (d < 1.2) return true;
  const lx = -Math.sin(a.yaw) * Math.cos(a.pitch), ly = -Math.sin(a.pitch), lz = -Math.cos(a.yaw) * Math.cos(a.pitch);
  return Math.acos(Math.max(-1, Math.min(1, (lx * dx + ly * dy + lz * dz) / d))) < LOOT_LOOK;
}

// Puts a stack into a chest: slot i if it fits there, then onto stacks of
// the same item, then into empty slots. Returns how many did not fit.
function putInto(slots, i, st) {
  const max = stackSize(st.id);
  const fits = (s) => s && s.id === st.id && s.tint === st.tint && s.count < max;
  const order = [];
  if (i >= 0 && i < slots.length) order.push(i);
  for (let j = 0; j < slots.length; j++) if (fits(slots[j])) order.push(j);
  for (let j = 0; j < slots.length; j++) if (!slots[j]) order.push(j);
  let left = st.count;
  for (const j of order) {
    if (left <= 0) break;
    const s = slots[j];
    if (!s) { const n = Math.min(left, max); slots[j] = { ...st, count: n }; left -= n; }
    else if (fits(s)) { const n = Math.min(left, max - s.count); slots[j] = { ...s, count: s.count + n }; left -= n; }
  }
  return left;
}

// Host: a player starts taking slot i out of a chest.
function lootStart(g, a, key, i) {
  const s = g.data?.phase === 'play' && a.alive && !a.spectator && isChestAt(g, key) && atChest(a, key) ? g.chestSlots(key)[i] : null;
  if (!s) { lootEnd(g, a, false); return; }
  a.data.loot = { key, i, id: s.id, until: g.tickN + LOOT_T };
}

function lootEnd(g, a, ok, why = '') {
  a.data.loot = null;
  g.sendTo(a, { t: 'swloot', ok: ok ? 1 : 0 });
  if (why && a.human) g.action(a, why, 1.2);
}

// Host, every tick: finish or cancel the takes in progress.
function lootTick(g) {
  for (const a of g.actors.values()) {
    const L = a.data.loot;
    if (!L) continue;
    if (!a.alive || a.spectator || g.data.phase !== 'play' || !isChestAt(g, L.key)) { lootEnd(g, a, false); continue; }
    if (!atChest(a, L.key)) { lootEnd(g, a, false, 'Looting cancelled'); continue; }
    if (g.tickN < L.until) continue;
    const slots = g.chests.get(L.key), s = slots?.[L.i];
    if (!s || s.id !== L.id) { lootEnd(g, a, false); continue; }
    const extra = s.tint ? { tint: s.tint } : {};
    const left = a.inv.add(s.id, s.count, extra);
    const took = s.count - left;
    if (took <= 0) { lootEnd(g, a, false, 'Your bag is full'); continue; }
    slots[L.i] = left > 0 ? { ...s, count: left } : null;
    // (The host keeps a copy of every player's bag: the player adds it too.)
    if (a !== g.me) g.sendTo(a, { t: 'give', id: s.id, n: took, extra });
    g.pushChest(L.key);
    lootEnd(g, a, true);
  }
}

// ------------------------------------------------------------ armor / bots helpers

const defenseOf = (s) => getItem(s?.id)?.defense ?? 0;

// Put on the best armor in the bag (bots; humans do it themselves).
function autoArmor(g, a) {
  const inv = a.inv;
  if (!inv) return;
  let changed = false;
  for (let i = 0; i < 36; i++) {
    const s = inv.slots[i];
    const it = getItem(s?.id);
    if (!it || it.kind !== 'armor') continue;
    if (it.defense > defenseOf(inv.armor[it.slot])) {
      const old = inv.armor[it.slot];
      inv.armor[it.slot] = { id: it.id, count: 1 };
      inv.slots[i] = old;
      changed = true;
    }
  }
  if (changed) { inv.touch(); g.sendInv(a); }
}

function blockCount(a) { let n = 0; for (const sl of a.inv?.slots ?? []) { const it = getItem(sl?.id); if (it?.kind === 'block' && BLOCKS[it.block]?.solid && !BLOCKS[it.block].damage) n += sl.count; } return n; }
function hasBlocks(a) { return a.inv?.findIndex((s, it) => it?.kind === 'block' && BLOCKS[it.block].solid && !BLOCKS[it.block].damage) >= 0; }

// ------------------------------------------------------------ projectiles (host)

// Arrow stats for a draw of `charge` (0..1): a quick tap is a weak lob, a full
// draw flies fast and hits hard.
function bowShot(it, charge) {
  const full = charge >= 0.999;
  return { dmg: Math.round(((5 + (it?.power ?? 0) * 1.5) * (0.3 + 0.7 * charge) + (full ? 1 : 0)) * 2) / 2, punch: it?.punch ?? 0, speed: 0.35 + 0.65 * charge, crit: full };
}

// Local player's bow: hold right-click to draw (meter in the action bar),
// let go to shoot. Runs on every machine for its own player.
function localHooks(g) {
  if (g.swLocal) return;
  g.swLocal = true;
  g.tickHooks.push(() => drawTick(g));
}

function drawTick(g) {
  const me = g.me, dr = me?.data.draw;
  if (!dr) return;
  const it = getItem(me.inv.heldId());
  if (!me.alive || me.spectator || g.state === 'ended' || !it || it.id !== dr.item || me.inv.selected !== dr.slot || me.inv.count('arrow') <= 0) {
    me.data.draw = null;
    return;
  }
  const held = g.tickN - dr.t;
  const charge = Math.min(1, held / 20);
  if (g.input?.mouse.right && !g.ui) {
    const full = charge >= 1;
    g.hud.showAction?.(`<span style="display:inline-flex;align-items:center;gap:8px"><b style="color:${full ? '#ffd23f' : '#fff'}">${full ? 'FULL DRAW' : 'DRAWING'}</b><span style="display:inline-block;width:110px;height:9px;border-radius:5px;background:rgba(0,0,0,.45);box-shadow:0 0 0 2px rgba(12,8,38,.8);overflow:hidden"><i style="display:block;height:100%;width:${Math.round(charge * 100)}%;background:${full ? '#ffd23f' : '#e9f3ff'}"></i></span></span>`, 0.2);
    return;
  }
  // Released.
  me.data.draw = null;
  if (held < 3) return;
  me.data.useAt = g.tickN;
  me.inv.remove('arrow', 1);
  me.swing = 1;
  g.hud.showAction?.('', 0.01);
  if (g.role === 'client') g.net.send({ t: 'act', kind: 'sw_use', what: 'bow', item: it.id, yaw: me.yaw, pitch: me.pitch, charge: +charge.toFixed(2) });
  else if (g.data?.phase === 'play') launch(g, me, me.yaw, me.pitch, 'arrow', bowShot(it, charge));
}

function launch(g, a, yaw, pitch, kind, o = {}) {
  const d = g.data;
  const dir = { x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  const sp = kind === 'pearl' ? 1.5 : ARROW_SPEED * (o.speed ?? 1);
  const p = a.body.pos;
  const pr = { id: ++d.seq, kind, by: a.id, x: p.x + dir.x * 0.4, y: p.y + 1.5 + dir.y * 0.4, z: p.z + dir.z * 0.4, vx: dir.x * sp, vy: dir.y * sp, vz: dir.z * sp, dmg: o.dmg ?? 5, punch: o.punch ?? 0, crit: !!o.crit, age: 0 };
  d.shots.push(pr);
  g.fxAll({ k: 'sw_shot', id: pr.id, kind, x: +pr.x.toFixed(3), y: +pr.y.toFixed(3), z: +pr.z.toFixed(3), vx: +pr.vx.toFixed(4), vy: +pr.vy.toFixed(4), vz: +pr.vz.toFixed(4) });
  g.sound(kind === 'pearl' ? 'throw' : 'bow', { x: p.x, y: p.y, z: p.z });
}

function shotsTick(g) {
  const d = g.data;
  for (let i = d.shots.length - 1; i >= 0; i--) {
    const s = d.shots[i];
    s.age++;
    let done = null;
    const by = g.actors.get(s.by);
    for (let k = 0; k < 4 && !done; k++) {
      const nx = s.x + s.vx / 4, ny = s.y + s.vy / 4, nz = s.z + s.vz / 4;
      // Actors.
      for (const t of g.actors.values()) {
        if (!t.alive || t.spectator || (t.id === s.by && s.age < 6)) continue;
        const b = t.body, p = b.pos;
        if (nx > p.x - b.hw - 0.15 && nx < p.x + b.hw + 0.15 && nz > p.z - b.hw - 0.15 && nz < p.z + b.hw + 0.15 && ny > p.y - 0.1 && ny < p.y + b.h + 0.1) {
          if (s.kind === 'arrow' && by && g.isEnemy(by, t)) {
            const dmg = g.mode.onHit ? g.mode.onHit(g, by, t, s.dmg, { arrow: true }) : s.dmg;
            if (dmg) {
              const v = Math.hypot(s.vx, s.vz) || 1;
              g.damage(t, dmg, 'arrow', by);
              g.knock(t, s.vx / v, s.vz / v, 0.3 + s.punch * 0.7, s.punch * 0.1);
              g.fxAll({ k: 'hit', x: p.x, y: p.y + 1.2, z: p.z, crit: s.crit, dmg, by: by.id, target: t.id });
              if (by.human) g.sound('ding', by.body.pos);
            }
            done = 'hit';
          } else if (s.kind === 'pearl' && t.id !== s.by) done = 'land';
          if (done) break;
        }
      }
      if (done) break;
      const bl = BLOCKS[g.world.get(Math.floor(nx), Math.floor(ny), Math.floor(nz))];
      if (bl.solid) { done = 'land'; break; }
      s.x = nx; s.y = ny; s.z = nz;
    }
    s.vx *= ARROW_DRAG; s.vz *= ARROW_DRAG; s.vy = s.vy * ARROW_DRAG - (s.kind === 'pearl' ? 0.04 : ARROW_G);
    if (!done && (s.y < VOID_Y - 10 || s.age > 200)) done = 'gone';
    if (!done) continue;
    d.shots.splice(i, 1);
    if (s.kind === 'pearl' && done === 'land' && by && by.alive && !by.spectator) {
      const x = s.x - s.vx * 0.1, z = s.z - s.vz * 0.1;
      let y = Math.floor(s.y);
      while (g.world.solidAt(Math.floor(x), y, Math.floor(z)) && y < BUILD_LIMIT + 4) y++;
      g.teleport(by, x, y + 0.01, z);
      by.body.vel.x = by.body.vel.y = by.body.vel.z = 0;
      by.body.fallDistance = 0;
      g.fxAll({ k: 'burst', x, y: y + 1, z, rgb: [170, 80, 255], n: 22, o: { spread: 0.5, speed: 3 } });
      g.sound('whoosh', { x, y, z });
      g.damage(by, 2, 'fall');
    }
    g.fxAll({ k: 'sw_stop', id: s.id, stick: done === 'land' && s.kind === 'arrow', x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) });
  }
}

// ------------------------------------------------------------ visuals (every machine)

const arrowGeo = { shaft: new THREE.BoxGeometry(0.05, 0.05, 0.62), tip: new THREE.BoxGeometry(0.09, 0.09, 0.12), fl: new THREE.BoxGeometry(0.16, 0.02, 0.14) };
const arrowMat = { shaft: new THREE.MeshLambertMaterial({ color: 0x8a5a2b }), tip: new THREE.MeshLambertMaterial({ color: 0xd6dde6 }), fl: new THREE.MeshLambertMaterial({ color: 0xf4f0e8 }) };
const pearlGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
const pearlMat = new THREE.MeshLambertMaterial({ color: 0x7a3cff, emissive: 0x2a0a66 });

function fxState(g) {
  if (g.swFx) return g.swFx;
  const st = g.swFx = { shots: new Map(), border: null };
  g.frameHooks.push((dt) => frameShots(g, dt));
  return st;
}

function makeArrowMesh(kind) {
  const grp = new THREE.Group();
  if (kind === 'pearl') { grp.add(new THREE.Mesh(pearlGeo, pearlMat)); return grp; }
  const shaft = new THREE.Mesh(arrowGeo.shaft, arrowMat.shaft);
  const tip = new THREE.Mesh(arrowGeo.tip, arrowMat.tip); tip.position.z = 0.33;
  const f1 = new THREE.Mesh(arrowGeo.fl, arrowMat.fl); f1.position.z = -0.26;
  const f2 = f1.clone(); f2.rotation.z = Math.PI / 2;
  grp.add(shaft, tip, f1, f2);
  return grp;
}

function frameShots(g, dt) {
  const st = g.swFx;
  if (!st) return;
  if (st.border?.visible) { const m = st.border.material.map; m.offset.x = (m.offset.x + dt * 0.12) % 1; m.offset.y = (m.offset.y - dt * 0.22) % 1; }
  for (const [id, s] of st.shots) {
    if (s.stuck) {
      s.life -= dt;
      if (s.life <= 0) { g.fx.remove(s.mesh); st.shots.delete(id); }
      continue;
    }
    s.acc += dt * TPS;
    while (s.acc >= 1 && !s.stuck) {
      s.acc -= 1;
      for (let k = 0; k < 4; k++) {
        const nx = s.x + s.vx / 4, ny = s.y + s.vy / 4, nz = s.z + s.vz / 4;
        if (BLOCKS[g.world.get(Math.floor(nx), Math.floor(ny), Math.floor(nz))].solid) { s.stuck = true; s.life = s.kind === 'arrow' ? 3 : 0; break; }
        s.x = nx; s.y = ny; s.z = nz;
      }
      s.vx *= ARROW_DRAG; s.vz *= ARROW_DRAG; s.vy = s.vy * ARROW_DRAG - (s.kind === 'pearl' ? 0.04 : ARROW_G);
      if (++s.age > 220) { s.stuck = true; s.life = 0; }
    }
    s.mesh.position.set(s.x, s.y, s.z);
    if (s.kind === 'arrow') s.mesh.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
    else s.mesh.rotation.x += dt * 8;
  }
}

// Storm wall texture: chunky diagonal pixel stripes that fade out towards
// the top and bottom, scrolled every frame so the wall looks alive.
function stormTexture() {
  const W = 32, H = 64;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const img = x.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    const v = y / (H - 1);
    const fade = Math.min(1, Math.min(v, 1 - v) * 3.2);
    const stripe = ((i + y) >> 2) % 3 === 0;
    const spark = ((i * 7 + y * 13) % 37) === 0;
    const o = (img.data.length / H) * y + i * 4;
    img.data[o] = spark ? 255 : stripe ? 255 : 230;
    img.data[o + 1] = spark ? 230 : stripe ? 120 : 60;
    img.data[o + 2] = spark ? 250 : stripe ? 170 : 120;
    img.data[o + 3] = Math.round(255 * fade * (spark ? 0.95 : stripe ? 0.62 : 0.3));
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function borderMesh(g, r) {
  const st = fxState(g);
  if (!st.border) {
    const geo = new THREE.CylinderGeometry(1, 1, 90, 72, 1, true);
    const map = stormTexture();
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, fog: false });
    st.border = new THREE.Mesh(geo, mat);
    st.border.position.set(C, TOP, C);
    st.border.renderOrder = 5;
    g.fx.add(st.border);
  }
  st.border.scale.set(r, 1, r);
  st.border.visible = r < BORDER_MAX;
  // Keep the stripes the same size as the circle shrinks.
  st.border.material.map.repeat.set(Math.max(3, Math.round((Math.PI * 2 * r) / 10)), 3);
}

// ------------------------------------------------------------ game flow

function players(g) { return [...g.actors.values()].filter((a) => a.kind !== 'mob'); }
function aliveList(g) { return players(g).filter((a) => a.alive && !a.spectator); }
function nearestAlive(g, a) {
  let best = null, bd = Infinity;
  for (const o of aliveList(g)) {
    if (o === a) continue;
    const d = Math.hypot(o.body.pos.x - a.body.pos.x, o.body.pos.z - a.body.pos.z);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

function openCages(g) {
  const d = g.data;
  for (const isl of g.map.islands) {
    for (const [x, y, z] of isl.cage) if (g.world.get(x, y, z) === B.GLASS) setBlock(g, x, y, z, B.AIR);
    for (const sl of isl.slots ?? [isl]) g.fxAll({ k: 'burst', x: sl.spawn.x, y: TOP + 5, z: sl.spawn.z, rgb: [205, 240, 255], n: 26, o: { spread: 1.1, speed: 3.5 } });
  }
  g.sound('break');
  d.phase = 'play';
  d.t = 0;
  g.title(null, 'GO!', 'Loot your chests, bridge out, be the last one standing', 2.5, '#7cf7ff');
  g.sound('go');
  for (const a of players(g)) {
    a.invuln = 0;
    if (a.human) g.action(a, 'Open the chests · right-click armor to wear it · hold right-click to draw a bow', 5);
  }
}

function refill(g) {
  const d = g.data;
  d.refilled = true;
  for (const key of Object.keys(g.map.chestInfo)) {
    const [x, y, z] = key.split(',').map(Number);
    if (BLOCKS[g.world.get(x, y, z)]?.chest) g.chests.delete(key);
  }
  // Bots look at every chest again (nothing is skipped after a refill).
  for (const a of players(g)) if (a.data.sw) { a.data.sw.skip.clear(); a.data.sw.chest = null; }
  g.title(null, 'CHESTS REFILLED', 'Every chest has new loot', 2.5, '#ffd23f');
  g.sound('levelup');
}

function finish(g, winner) {
  const d = g.data;
  if (d.phase === 'over') return;
  d.phase = 'over';
  if (winner) {
    winner.score += 25;
    g.fxAll({ k: 'callout', html: `<b>${ICON.star} ${esc(winner.name)}</b> <i>is the last one standing!</i>` });
  }
  g.end({
    winners: winner ? [winner] : [],
    winTitle: 'SKY CHAMPION!',
    loseTitle: winner ? `${winner.name.toUpperCase()} WINS` : 'NOBODY SURVIVED',
    text: winner ? `${winner.kills} elimination${winner.kills === 1 ? '' : 's'} · last one standing` : 'The storm took everyone',
  });
}

function finishTeam(g, alive) {
  const d = g.data;
  if (d.phase === 'over') return;
  d.phase = 'over';
  const team = alive[0]?.team;
  const members = team == null ? [] : players(g).filter((a) => a.team === team);
  for (const a of members) a.score += 25;
  const name = team == null ? '' : TEAMS[team].name;
  if (name) g.fxAll({ k: 'callout', html: `<b style="color:${TEAMS[team].css}">${ICON.star} ${name} team</b> <i>is the last team standing!</i>` });
  g.end({
    winners: members,
    winTitle: 'SKY CHAMPIONS!',
    loseTitle: name ? `${name.toUpperCase()} TEAM WINS` : 'NOBODY SURVIVED',
    text: name ? `${members.map((a) => a.name).slice(0, 4).join(', ')}${members.length > 4 ? '…' : ''}` : 'The storm took everyone',
  });
}

const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------ bots

// Can the bot walk to (x,y,z)? Also remembers the closest reachable spot
// (where to start bridging from). Cached per target for 2 seconds.
function reach(g, a, x, y, z, key) {
  const m = a.data.sw;
  const c = m.reach.get(key);
  if (c && g.tickN - c.t < 40) return c;
  const path = findPath(g.world, a.body.pos, { x, y, z }, { near: 2, maxNodes: 2600, maxDrop: 3, parkour: false, partial: true });
  const last = path?.length ? path[path.length - 1] : null;
  const end = last ? { x: last[0] + 0.5, y: last[1], z: last[2] + 0.5 } : { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z };
  const ok = Math.hypot(end.x - x, end.z - z) <= 2.6 && Math.abs(end.y - y) <= 1.5;
  const r = { t: g.tickN + Math.floor(Math.random() * 10), ok, end };
  m.reach.set(key, r);
  if (m.reach.size > 24) m.reach.delete(m.reach.keys().next().value);
  return r;
}
const reachable = (g, a, x, y, z, key) => reach(g, a, x, y, z, key).ok;

// Bots bridge like a speed-bridger: blocks go down just ahead of their feet.
function bridgeStep(g, a, bot, tx, tz) {
  const p = a.body.pos;
  bot.turnTo(yawTo(tx - p.x, tz - p.z), 0.95, 0.45);
  bot.equipBest('block');
  const held = getItem(a.inv.heldId());
  const fy = Math.floor(p.y + 0.01) - 1;
  const dx = -Math.sin(a.yaw), dz = -Math.cos(a.yaw);
  if (a.body.onGround && held?.kind === 'block') {
    for (const k of [0, 0.3, 0.6, 0.9, 1.2]) {
      const cx = Math.floor(p.x + dx * k), cz = Math.floor(p.z + dz * k);
      if (!g.world.solidAt(cx, fy, cz) && g.placeBlock(a, cx, fy, cz, held.block)) { a.swing = 1; break; }
    }
  }
  const ax = Math.floor(p.x + dx * 0.9), az = Math.floor(p.z + dz * 0.9);
  const ok = g.world.solidAt(ax, fy, az);
  // A wall in the way: hop up one block, or tower up when it is taller.
  if (g.world.solidAt(ax, fy + 1, az)) {
    if (!g.world.solidAt(ax, fy + 2, az) && !g.world.solidAt(ax, fy + 3, az)) { a.input.forward = 0.72; if (a.body.onGround) a.input.jump = true; }
    else pillarStep(g, a, bot);
    bot.stuck = 0;
    bot.lastPos = { ...p };
    return;
  }
  // Skilled bots speed-bridge, others creep along the edge sneaking.
  const fast = BRIDGE_SPEED[bot.diffName] ?? 0.5;
  a.input.forward = ok ? fast : 0;
  a.input.sneak = !ok || !a.body.onGround || fast < 0.45;
  // Pressed against something we did not see coming: hop, then dig through.
  const m = a.data.sw;
  m.bridgeAt = g.tickN;
  if (a.body.collidedH && a.body.onGround) {
    a.input.jump = true;
    if (++m.push > 25) {
      for (const yy of [fy + 1, fy + 2]) {
        const b = BLOCKS[g.world.get(ax, yy, az)];
        if (b.solid && Number.isFinite(b.hardness)) { g.breakBlock(a, ax, yy, az, true); a.swing = 1; }
      }
      m.push = 0;
    }
  } else m.push = Math.max(0, m.push - 1);
  bot.stuck = 0;
  bot.lastPos = { ...p };
}

// Knocked onto a ledge below the islands: dig through and pillar straight up.
function pillarStep(g, a, bot) {
  const p = a.body.pos, w = g.world;
  const x = Math.floor(p.x), z = Math.floor(p.z), y = Math.floor(p.y + 0.01);
  a.pitch += (1.45 - a.pitch) * 0.4;
  bot.stuck = 0;
  bot.lastPos = { ...p };
  // Clear the space over our head (every cell the body overlaps).
  const hw = a.body.hw;
  for (const yy of [y + 2, y + 3]) for (let cx = Math.floor(p.x - hw); cx <= Math.floor(p.x + hw); cx++) for (let cz = Math.floor(p.z - hw); cz <= Math.floor(p.z + hw); cz++) {
    const b = BLOCKS[w.get(cx, yy, cz)];
    if (b.solid && Number.isFinite(b.hardness)) { g.breakBlock(a, cx, yy, cz, true); a.swing = 1; return; }
  }
  bot.equipBest('block');
  const held = getItem(a.inv.heldId());
  if (a.body.onGround) a.input.jump = true;
  else if (held?.kind === 'block' && a.body.vel.y > -0.2 && !w.solidAt(x, y - 1, z) && g.placeBlock(a, x, y - 1, z, held.block)) a.swing = 1;
}

// What a bot still wants out of a chest: armor better than it wears (and
// has in the bag), a better weapon, a bow, arrows, pearls, blocks up to a
// stack and a half, some food and a pickaxe. Furnace ores stay behind, so
// bots don't stand round the furnace while the others get to the middle.
const meleeOf = (it) => (it && (it.kind === 'sword' || it.kind === 'axe') ? (it.damage ?? 3 + (it.tier ?? 0)) + (it.kind === 'sword' ? 1 : 0) : -1);
const bowOf = (it) => (it?.kind === 'bow' ? 1 + (it.power ?? 0) + (it.punch ?? 0) : 0);
function wants(a, s) {
  const it = getItem(s?.id), inv = a.inv;
  if (!it || !inv) return false;
  const carried = (f) => { let best = -1; for (const b of inv.slots) best = Math.max(best, f(getItem(b?.id), b)); return best; };
  switch (it.kind) {
    case 'armor':
      if (it.defense <= defenseOf(inv.armor[it.slot])) return false;
      return carried((b) => (b?.kind === 'armor' && b.slot === it.slot ? b.defense : -1)) < it.defense;
    case 'sword': case 'axe': return meleeOf(it) > carried(meleeOf);
    case 'bow': return bowOf(it) > carried(bowOf);
    case 'block': {
      if (!BLOCKS[it.block]?.solid || BLOCKS[it.block].damage) return false;
      let n = 0; for (const b of inv.slots) { const bi = getItem(b?.id); if (bi?.kind === 'block' && BLOCKS[bi.block]?.solid) n += b.count; }
      return n < 96;
    }
    case 'food': {
      if (it.golden) return true;
      let n = 0; for (const b of inv.slots) if (getItem(b?.id)?.kind === 'food') n += b.count;
      return n < 8;
    }
    case 'pickaxe': return carried((b) => (b?.kind === 'pickaxe' ? 1 : -1)) < 0;
  }
  return s.id === 'arrow' || s.id === 'ender_pearl';
}
const chestWanted = (g, a, key) => g.chestSlots(key).some((s) => s && wants(a, s));

// The next chest to loot. First every chest of the bot's own island (its
// own spot, then the team armory; a teammate's own spot is theirs while
// they live), nearest first and however far. After that any chest close by
// that still holds something it wants, including what other players left
// behind (bots on the host can see inside), as long as it can walk there.
function nextChest(g, a, m) {
  const p = a.body.pos;
  const home = !m.homeDone;
  let best = null, bd = home ? 1e9 : 24;
  for (const [key, info] of Object.entries(g.map.chestInfo)) {
    if ((m.skip.get(key) ?? 0) > g.tickN) continue;
    const own = info.owner === a.data.island && (info.kind === 'spawn' || info.kind === 'island');
    if (home && !own) continue;
    const [x, y, z] = key.split(',').map(Number);
    const dd = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) + Math.abs(y - p.y) * 2;
    if (dd >= bd) continue;
    if (!BLOCKS[g.world.get(x, y, z)]?.chest) continue;
    if (own && info.slot != null && info.slot !== a.data.slot) {
      const o = g.actors.get(g.data.owners?.[`${info.owner}:${info.slot}`]);
      if (o && o !== a && o.alive && !o.spectator && !g.isEnemy(a, o)) continue;
    }
    if (!chestWanted(g, a, key)) continue;
    bd = dd; best = { key, x, y, z, info };
  }
  if (!best && home) m.homeDone = true;
  // Away from home: only chests we can walk to (one path search per pick;
  // a chest we can't reach is left alone for a while).
  if (best && !home && !reachable(g, a, best.x + 0.5, best.y, best.z + 0.5, best.key)) { m.skip.set(best.key, g.tickN + 10 * TPS); return null; }
  return best;
}

// Bots: smelt raw iron / raw meat at the nearest furnace, then turn 2 iron
// ingots + a stick into an iron sword at a crafting table. Walk there, wait
// a few seconds like a player, then swap the items.
function stationStep(g, a, bot, m) {
  const p = a.body.pos, inv = a.inv, w = g.world;
  const find = (id) => {
    m.st ??= {};
    if (m.st[id] !== undefined) return m.st[id];
    let best = null, bd = 13;
    for (let dy = -3; dy <= 3; dy++) for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) {
      if (w.get(Math.floor(p.x) + dx, Math.floor(p.y) + dy, Math.floor(p.z) + dz) !== id) continue;
      const d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = { x: Math.floor(p.x) + dx, y: Math.floor(p.y) + dy, z: Math.floor(p.z) + dz }; }
    }
    return (m.st[id] = best);
  };
  const raw = inv.slots.find((s) => s && SMELT[s.id] && !s.id.startsWith('block:'));
  const swordTier = Math.max(0, ...inv.slots.map((s) => ({ wood_sword: 0, stone_sword: 1, iron_sword: 2, diamond_sword: 3 }[s?.id] ?? 0)));
  const craft = swordTier < 2 && inv.count('iron_ingot') >= 2 && inv.count('stick') >= 1;
  const task = raw ? 'smelt' : craft ? 'craft' : null;
  if (!task) { m.stUntil = null; return null; }
  const at = find(task === 'smelt' ? B.FURNACE : B.CRAFTING);
  if (!at) return null;
  if (Math.hypot(at.x + 0.5 - p.x, at.z + 0.5 - p.z) > 2.2) return { type: 'goto', x: at.x + 0.5, y: at.y, z: at.z + 0.5, near: 1.8 };
  bot.lookAt(at.x + 0.5, at.y + 0.5, at.z + 0.5);
  if (m.stUntil == null) m.stUntil = g.tickN + (task === 'smelt' ? 70 : 40) + Math.floor(Math.random() * 30);
  if (g.tickN < m.stUntil) return { type: 'hold' };
  m.stUntil = null;
  if (task === 'smelt') { const n = raw.count; inv.remove(raw.id, n); inv.add(SMELT[raw.id], n); }
  else { inv.remove('iron_ingot', 2); inv.remove('stick', 1); inv.add('iron_sword', 1); }
  inv.touch(); a.swing = 1;
  return { type: 'hold' };
}

// Takes ONE wanted stack out of the chest (a bot calls this every half
// second while it stands at the chest, the same pace as players); false
// when nothing in it is wanted any more.
function lootOne(g, a, key) {
  const slots = g.chestSlots(key);
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || !wants(a, s)) continue;
    const left = a.inv.add(s.id, s.count, s.tint ? { tint: s.tint } : {});
    if (left === s.count) continue;          // bag full for this one
    slots[i] = left > 0 ? { ...s, count: left } : null;
    a.inv.touch();
    a.swing = 1;
    g.fxAll({ k: 'sound', name: 'pop', at: { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z }, r: 14 });
    return true;
  }
  return false;
}

// Any void within a step of the body (edge of an island or a bridge)?
function nearVoid(w, p) {
  for (const [dx, dz] of [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) if (voidAt(w, p.x + dx, p.y, p.z + dz)) return true;
  return false;
}

// Void below (nothing solid in the next 8 blocks down)?
function voidAt(w, x, y, z) {
  const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y + 0.01);
  for (let k = 1; k <= 8; k++) if (w.solidAt(bx, by - k, bz)) return false;
  return true;
}

// The shared fight/shoot code strafes and crit-jumps freely; on sky islands
// that walks bots off edges. Cancel moves and jumps that lead over the void.
function edgeGuard(g, a) {
  const inp = a.input, b = a.body, p = b.pos, w = g.world;
  if (!b.onGround) return;
  const moving = inp.forward || inp.strafe;
  const dirYaw = a.yaw + Math.atan2(-(inp.strafe || 0), inp.forward || 0);
  const ahead = (d) => voidAt(w, p.x - Math.sin(dirYaw) * d, p.y, p.z - Math.cos(dirYaw) * d);
  if (moving && (ahead(0.7) || (inp.jump && ahead(1.8)) || (b.sprinting && ahead(1.4)))) {
    // Keep only the parts of the move that stay over ground.
    const fwdSafe = inp.forward && !voidAt(w, p.x - Math.sin(a.yaw) * Math.sign(inp.forward) * 0.9, p.y, p.z - Math.cos(a.yaw) * Math.sign(inp.forward) * 0.9);
    const sYaw = a.yaw - Math.sign(inp.strafe || 0) * Math.PI / 2;
    const strSafe = inp.strafe && !voidAt(w, p.x - Math.sin(sYaw) * 0.9, p.y, p.z - Math.cos(sYaw) * 0.9);
    if (!fwdSafe) inp.forward = 0;
    if (!strSafe) inp.strafe = 0;
    inp.jump = false;
    inp.sprint = false;
    inp.sneak = true;
  }
  if (inp.jump && !moving && (Math.hypot(b.vel.x, b.vel.z) > 0.12) && ahead(1.5)) inp.jump = false;
}

function fightSafe(g, a, bot, t) {
  bot.fight(t, {});
  edgeGuard(g, a);
  return { type: 'fought', target: t };
}

function shootSafe(g, a, bot, t) {
  bot.equipBest('gun');
  bot.shootAt(t);
  edgeGuard(g, a);
  return { type: 'shot', target: t };
}

function think(g, a, bot) {
  const d = g.data;
  if (!d || d.phase === 'over') return { type: 'hold' };
  if (d.phase === 'cage') return { type: 'hold', look: { x: C + Math.sin(g.tickN * 0.02 + a.id.length) * 6, y: TOP + 2, z: C } };
  // Every bot loots its own island first (nearest chest first), puts on the
  // armor and takes up the best weapon, then heads for the middle and its
  // chests, fighting whoever it meets. A few rushers skip the slower half of
  // the loot run.
  const m = a.data.sw ??= { looted: new Set(), skip: new Map(), reach: new Map(), push: 0, rush: Math.random() < 0.12, seed: Math.floor(Math.random() * 20), chest: null, chestAt: -99 };
  const p = a.body.pos;
  if ((g.tickN + m.seed) % 20 === 0) autoArmor(g, a);
  // The shared unstick wiggle (strafe/back off blindly) walks bots off
  // island edges: never let it run next to the void.
  if (bot.unstick > 0 && nearVoid(g.world, p)) bot.unstick = 0;
  const enemy = bot.nearestEnemy(40);
  const ed = enemy ? Math.hypot(enemy.body.pos.x - p.x, enemy.body.pos.z - p.z) : 1e9;
  const ep = enemy?.body.pos;
  const enemyReach = enemy && ((ed < 3 && Math.abs(ep.y - p.y) < 1.5) || reachable(g, a, ep.x, ep.y, ep.z, `e${enemy.id}`));
  // Outside the storm: head for the middle no matter what.
  const fromMid = Math.hypot(p.x - C, p.z - C);
  const storm = d.border < BORDER_MAX && fromMid > d.border - 3;
  const provoked = enemy && enemy === a.lastHurtBy && g.tickN - a.lastHurtAt < 80;
  // Calm while looting the home island (only fights what comes right up).
  const calm = !m.homeDone && d.t < 40 * TPS && !provoked;
  // Close fights come first.
  if (enemy && enemyReach && ed < (calm ? 4 : 9) && !storm) { m.opening = null; return fightSafe(g, a, bot, enemy); }
  // Hurt and nobody right on top of us: back off, eat and heal up before
  // looking for the next fight (sneaking, so we never slip off an edge).
  if (!storm && (a.hp < a.maxHp * 0.5 || (m.recover && a.hp < a.maxHp * 0.9)) && !(enemy && enemyReach && ed < 6)) {
    m.recover = true;
    if (a.eating < 0 && bot.equipBest('food')) g.useItem(a, true);
    else if (a.eating >= 0) bot.equipBest('food');
    a.input.sneak = true;
    if (enemy) bot.lookAt(ep.x, ep.y + 1.4, ep.z, 0.2);
    return { type: 'recover' };
  }
  m.recover = false;
  // Loot: pick the next chest twice a second (or right after one is done).
  if (!storm && !(m.rush && m.homeDone && d.t < 20 * TPS && !m.chest)) {
    if (!m.opening && g.tickN - m.chestAt >= 10) {
      m.chestAt = g.tickN;
      const wasHome = !m.homeDone;
      m.chest = nextChest(g, a, m);
      // Home island done: armor on, best weapon in hand, off to fight.
      if (wasHome && m.homeDone) { autoArmor(g, a); bot.selfCare(); bot.equipBest('melee'); }
    }
    const ch = m.chest;
    if (ch && BLOCKS[g.world.get(ch.x, ch.y, ch.z)]?.chest) {
      const dd = Math.hypot(ch.x + 0.5 - p.x, ch.z + 0.5 - p.z);
      if (dd < 2.3 && Math.abs(ch.y - p.y) < 2.2) {
        m.track = null;
        bot.lookAt(ch.x + 0.5, ch.y + 0.5, ch.z + 0.5);
        // Every item takes half a second to take out, like for players.
        if (m.opening?.key !== ch.key) m.opening = { key: ch.key, until: g.tickN + LOOT_T };
        if (g.tickN >= m.opening.until) {
          if (lootOne(g, a, ch.key)) { m.opening.until = g.tickN + LOOT_T; autoArmor(g, a); bot.selfCare(); }
          else { m.opening = null; m.chest = null; m.chestAt = -99; }
        }
        return { type: 'hold', still: true };
      }
      m.opening = null;
      // Not getting any closer (blocked door, a gap we can't cross): give
      // this chest up for half a minute instead of walking round forever.
      if (m.track?.key !== ch.key) m.track = { key: ch.key, d: dd, t: g.tickN };
      else if (dd < m.track.d - 0.7) { m.track.d = dd; m.track.t = g.tickN; }
      else if (g.tickN - m.track.t > 5 * TPS) { m.skip.set(ch.key, g.tickN + 30 * TPS); m.chest = null; m.track = null; m.chestAt = -99; }
      if (m.chest) return { type: 'goto', x: ch.x + 0.5, y: ch.y, z: ch.z + 0.5, near: 1.6, sprint: true };
    } else if (ch) { m.chest = null; m.chestAt = -99; }
  }
  // Use the island furnace and crafting table like a player (takes time).
  if (!storm && (!enemy || ed > 10)) { const st = stationStep(g, a, bot, m); if (st) return st; }
  // Ranged pressure on players we can see but not reach.
  const hasBow = a.inv.slots.some((s) => s && getItem(s.id)?.kind === 'bow') && a.inv.count('arrow') > 0;
  // Not in the opening rush (everyone's still bridging), unless they're close.
  const snipe = (g.data.t ?? 0) > 45 * TPS || ed < 14;
  if (enemy && !enemyReach && hasBow && snipe && ed < 24 && bot.sees(enemy) && !storm && (g.tickN + m.seed) % 160 < 70) return shootSafe(g, a, bot, enemy);
  if (enemy && enemyReach && !storm && !calm) return fightSafe(g, a, bot, enemy);
  // Where to go next: the middle, then the nearest enemy.
  let goal;
  const onMid = fromMid < (g.map.midR ?? MIDR) - 1 && p.y > TOP + 0.5;
  const mg = g.map.mid.goal ?? { x: C + 0.5, y: TOP + 1, z: C + 4.5 };
  if (!goal && !onMid) goal = { x: mg.x, y: mg.y, z: mg.z, key: 'mid' };
  // Nobody close: hunt down the nearest survivor anywhere on the map (the
  // sky is open and name tags show through, so everyone can be found).
  const prey = enemy ?? bot.nearestEnemy(250) ?? nearestAlive(g, a);
  if (!goal && prey && !storm) goal = { x: prey.body.pos.x, y: Math.max(prey.body.pos.y, TOP - 6), z: prey.body.pos.z, key: `e${prey.id}` };
  if (!goal) return { type: 'wander', center: { x: C, y: TOP + 1, z: C }, radius: 7 };
  const rr = reach(g, a, goal.x, goal.y, goal.z, goal.key);
  if (rr.ok) { m.pillaring = false; return { type: 'goto', x: goal.x, y: goal.y, z: goal.z, near: 1.5, sprint: true }; }
  const endD = Math.hypot(rr.end.x - p.x, rr.end.z - p.z);
  // Below the goal (knocked onto a ledge, or the goal is up on a deck): tower
  // up, but only from the closest spot we can walk to (not from inside a hut
  // or under a roof). Once started, finish the tower (stand on top of it)
  // before going back to bridging, or the bot hops between the two forever
  // at the switch-over height.
  const atEdge = endD <= 1.6 || Math.abs(rr.end.y - p.y) >= 3;
  const climb = (atEdge && p.y < goal.y - 1.5) || (m.pillaring && (p.y < goal.y - 0.9 || !a.body.onGround) && g.tickN - m.pillarT < 3);
  if (hasBlocks(a) && climb) { m.pillaring = true; m.pillarT = g.tickN; pillarStep(g, a, bot); return { type: 'pillar' }; }
  m.pillaring = false;
  // Walk to the closest edge first, then bridge across from there (while
  // bridging, only when the path now leads well past the bridge tip, e.g.
  // the bridge reached a satellite: walk across it instead).
  if ((g.tickN - (m.bridgeAt ?? -99) > 30 ? endD > 1.6 : endD > 4) && Math.abs(rr.end.y - p.y) < 3 && hasBlocks(a)) return { type: 'goto', x: rr.end.x, y: rr.end.y, z: rr.end.z, near: 0.9, sprint: true };
  // About to start a bridge without enough blocks to finish it: dig a few
  // more out of the island first instead of getting stranded half way.
  const gapLeft = Math.hypot(goal.x - p.x, goal.z - p.z) - (goal.key === 'mid' ? (g.map.midR ?? MIDR) - 2 : 0);
  if (g.tickN - (m.bridgeAt ?? -99) > 30 && a.body.onGround && blockCount(a) < Math.min(80, gapLeft + 6) && (m.stockT ?? 0) < 25 * TPS) { m.stockT = (m.stockT ?? 0) + 1; m.stocking = true; }
  else if (hasBlocks(a) && a.body.onGround) { m.stocking = false; bridgeStep(g, a, bot, goal.x, goal.z); return { type: 'bridging' }; }
  if (hasBlocks(a) && !m.stocking) return { type: 'bridging' };
  if (!m.stocking && enemy && hasBow && bot.sees(enemy)) return shootSafe(g, a, bot, enemy);
  // Out of blocks and stranded: dig some out of the ground we stand on (away
  // from the edge, so the island doesn't crumble under us), then go again.
  {
    const w = g.world, bx = Math.floor(p.x), by = Math.floor(p.y + 0.01), bz = Math.floor(p.z);
    if (m.dig && (g.tickN > m.dig.until || w.get(m.dig.x, m.dig.y, m.dig.z) === B.AIR)) {
      // Broken: step into the hole to pick the block up.
      if (w.get(m.dig.x, m.dig.y, m.dig.z) === B.AIR && Math.hypot(m.dig.x + 0.5 - p.x, m.dig.z + 0.5 - p.z) > 0.5 && g.tickN < m.dig.until + 40) return { type: 'goto', x: m.dig.x + 0.5, y: m.dig.y, z: m.dig.z + 0.5, near: 0.4 };
      m.dig = null;
    }
    if (!m.dig) {
      let best = null;
      for (let dz = -3; dz <= 3 && !best; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (!dx && !dz) continue;
        const x = bx + dx, z = bz + dz, y = by - 1;
        const b = BLOCKS[w.get(x, y, z)];
        if (!b.solid || !Number.isFinite(b.hardness) || b.chest || !w.solidAt(x, y - 1, z) || w.solidAt(x, y + 1, z)) continue;
        let edge = false;
        for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!w.solidAt(x + ex, y, z + ez)) edge = true;
        if (edge) continue;
        best = { x, y, z }; break;
      }
      if (best) m.dig = { ...best, until: g.tickN + (m.stocking ? 12 : 30 + Math.floor(Math.random() * 15)) };
    }
    if (m.dig) {
      bot.lookAt(m.dig.x + 0.5, m.dig.y + 0.9, m.dig.z + 0.5);
      a.swing = 1;
      if (g.tickN >= m.dig.until - 10 && w.get(m.dig.x, m.dig.y, m.dig.z) !== B.AIR) {
        const id = w.get(m.dig.x, m.dig.y, m.dig.z);
        g.breakBlock(a, m.dig.x, m.dig.y, m.dig.z, true);
        // Straight into the bag (a drop could roll off the island).
        if (w.get(m.dig.x, m.dig.y, m.dig.z) === B.AIR && (!hasBlocks(a) || m.stocking)) a.inv.add(`block:${id}`, 1);
      }
      return { type: 'dig' };
    }
  }
  // Out of blocks with nowhere to go: stay put (sneaking at the edge) and watch.
  a.input.sneak = nearVoid(g.world, p);
  return { type: 'hold', look: prey ? { x: prey.body.pos.x, y: prey.body.pos.y + 1.4, z: prey.body.pos.z } : null };
}

// ------------------------------------------------------------ mode

const d0 = (g) => g.data;
// The player's own cage spot (island + slot on it).
function slotSpawn(g, a) {
  const isl = g.map.islands?.[a.data.island ?? -1];
  return isl ? (isl.slots?.[a.data.slot ?? 0] ?? isl.slots?.[0])?.spawn ?? isl.spawn : null;
}
const teamsLeft = (g) => new Set(aliveList(g).map((a) => a.team)).size;

export default {
  id: 'skywars',
  stations: true,   // furnaces, crafting tables and looms work here (survival/common.js)
  name: 'Sky Wars',
  world: { size: [224, 72, 224], sky: 'day', fog: [110, 320] },
  players: 12,
  minPlayers: 2,
  refillBots: false,
  lobbyTime: 15,
  music: 'skywars',
  rules: { build: true, breakAll: true, pvp: true, fall: true, hunger: true, respawn: false, voidY: VOID_Y, dropOnDeath: true, keepInventory: false, armorSlots: true, hpBar: false, regen: true, lateJoin: false, killBadge: true, botParkour: false },
  generate(w, r, opts = {}) {
    // Team size from the hub picks the layout: 1 solo (12 players on 20
    // islands), 2 duos (8 islands x 2), 4 squads (4 x 4), 10 (2 bases x 10).
    const L = swLayout(Number(opts.game?.opts?.teamSize) || 1);
    const ts = L.modules.length;
    this.teamSize = ts;
    this.players = ts > 1 ? L.count * ts : 12;
    // Clients never run setup(): give them the crafting grid / furnace screens
    // here, and a phase the host keeps up to date ('swph' messages).
    const g = opts.game;
    if (g?.role === 'client') { installSurvival(g); g.data.phase = 'cage'; }
    // Theme: forced from the hub / tests (opts.map), otherwise by seed.
    const forced = g?.opts?.map;
    const seed = opts.seed ?? 0;
    const theme = SW_THEME_IDS.includes(forced) ? forced : SW_THEME_IDS[(seed >>> 3) % SW_THEME_IDS.length];
    return buildSkywarsMap(w, r, theme, ts);
  },

  setup(g) {
    g.chests.clear();
    g.data = { phase: 'cage', t: CAGE_T, shots: [], seq: 0, refilled: false, border: BORDER_MAX, lastBorder: BORDER_MAX, start: players(g).length };
    installSurvival(g);   // furnaces smelt, crafting tables craft, E opens the 2x2 grid
    const list = players(g);
    // Humans get the first spots (friends end up on the same team).
    list.sort((p, q) => Number(q.human) - Number(p.human));
    const isls = g.map.islands;
    const ts = Math.max(1, g.map.teamSize ?? this.teamSize ?? 1);
    d0(g).ts = ts;
    // Solo: one island each, spread around the ring. Teams: a team per island
    // (one cage each). A small room with no bots (two friends) still makes two
    // teams, or the round would be "won" the moment it starts.
    const per = ts > 1 && list.length > 1 ? Math.max(1, Math.min(ts, Math.ceil(list.length / 2))) : ts;
    const nTeams = Math.max(1, Math.ceil(list.length / per));
    const spread = (k, n, of) => (n >= of ? k % of : Math.floor((k * of) / n) % of);
    const order = Array.from({ length: isls.length }, (_, k) => (k * 7) % isls.length);
    const used = new Map();
    d0(g).owners = {};
    list.forEach((a, n) => {
      let grp, ii;
      if (ts > 1) { grp = Math.floor(n / per); ii = spread(grp, nTeams, isls.length); }
      else { grp = n; ii = order[n % isls.length]; }
      // A full island (more players than cages): next one with room.
      for (let k = 0; k < isls.length && (used.get(ii) ?? 0) >= isls[ii].slots.length; k++) ii = (ii + 1) % isls.length;
      const slot = Math.min((used.get(ii) ?? 0), isls[ii].slots.length - 1);
      used.set(ii, slot + 1);
      const isl = isls[ii], sp = isl.slots[slot].spawn;
      a.data.island = isl.i;
      a.data.slot = slot;
      d0(g).owners[`${isl.i}:${slot}`] = a.id;
      a.data.sw = null;
      a.team = ts > 1 ? grp % TEAMS.length : -1;
      a.maxHp = 20; a.hp = 20; a.alive = true; a.spectator = false; a.hidden = false; a.speedMul = 1;
      a.kills = 0; a.score = 0;
      g.clearInventory(a);
      a.ammo = {};
      g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
      g.updateActor(a);
    });
    g.title(null, 'SKY WARS', ts > 1 ? `${ts === 2 ? 'Duos' : `Teams of ${ts}`} · cages open in 10 seconds` : 'Cages open in 10 seconds', 3, '#3fb8ff');
  },

  // Host migration: g.data copies generically on top of this machine's own
  // survival bits (recipes, oven views); arrows in flight are dropped.
  saveState(g) { return { data: packData(g, ['shots']) }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    g.data.shots = [];
  },

  tick(g) {
    const d = g.data;
    if (!d) return;
    if (d.ovens && g.role !== 'client') tickSurvival(g);
    if (g.role !== 'client') lootTick(g);
    // Clients check the phase for building, breaking and bows: send changes.
    if (g.role === 'host' && (d.sentPhase !== d.phase || g.tickN % 100 === 0)) { d.sentPhase = d.phase; g.net.broadcast({ t: 'swph', phase: d.phase }); }
    shotsTick(g);
    if (d.phase === 'cage') {
      d.t--;
      // Keep everyone in their cage (no wandering through gaps).
      for (const a of players(g)) {
        const sp = slotSpawn(g, a);
        if (!sp || a.spectator) continue;
        const p = a.body.pos;
        if (Math.hypot(p.x - sp.x, p.z - sp.z) > 1.2 || p.y < TOP + 3) g.teleport(a, sp.x, sp.y, sp.z);
      }
      if (d.t % TPS === 0 && d.t > 0 && d.t <= 5 * TPS) { g.sound('tick'); g.title(null, String(d.t / TPS), 'Get ready', 0.9, '#ffd23f'); }
      if (d.t <= 0) openCages(g);
      return;
    }
    if (d.phase !== 'play') return;
    d.t++;
    if (!d.refilled && d.t >= REFILL_T) refill(g);
    if (d.t === BORDER_T - 30 * TPS) g.title(null, 'STORM IN 30s', 'Head for the middle island', 3, '#ff6b8a');
    if (d.t >= BORDER_T) {
      const k = Math.min(1, (d.t - BORDER_T) / SHRINK_T);
      d.border = BORDER_MAX - (BORDER_MAX - BORDER_MIN) * k;
      if (d.t >= FINAL_T) d.border = Math.max(0, BORDER_MIN * (1 - (d.t - FINAL_T) / CLOSE_T));
      if (d.t === BORDER_T) { g.title(null, 'THE STORM IS CLOSING', 'Stay inside the wall', 3, '#ff6b8a'); g.sound('roar'); }
      if (Math.abs(d.border - d.lastBorder) > 0.4 || d.t === BORDER_T) { d.lastBorder = d.border; g.fxAll({ k: 'sw_border', r: +d.border.toFixed(2) }); }
      if (d.t % TPS === 0) {
        const dmg = 1 + Math.floor((d.t - BORDER_T) / (60 * TPS));
        for (const a of aliveList(g)) {
          if (Math.hypot(a.body.pos.x - C, a.body.pos.z - C) > d.border) { g.damage(a, dmg, 'storm'); if (a.human) g.action(a, '<b style="color:#ff6b8a">You are in the storm! Get inside the wall</b>', 1); }
        }
      }
    }
    const alive = aliveList(g);
    if ((g.data.ts ?? 1) > 1) {
      const teams = new Set(alive.map((a) => a.team));
      if (teams.size <= 1) finishTeam(g, alive);
    } else if (alive.length <= 1) finish(g, alive[0] ?? null);
  },

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const alive = aliveList(g).length;
    let banner = '', timer = '', next = '';
    if (d.phase === 'cage') { banner = `<div class="start-banner">CAGES OPEN IN <b>${Math.ceil(d.t / TPS)}s</b></div>`; timer = `${ICON.timer}${Math.ceil(d.t / TPS)}`; next = 'Cages open'; }
    else if (!d.refilled) { timer = fmt(REFILL_T - d.t); next = `Refill <b>${fmt(REFILL_T - d.t)}</b>`; }
    else if (d.t < BORDER_T) { timer = fmt(BORDER_T - d.t); next = `Storm <b>${fmt(BORDER_T - d.t)}</b>`; }
    else { timer = `${Math.round(d.border)}m`; next = d.border > BORDER_MIN + 0.5 ? `Storm wall <b>${Math.round(d.border)}m</b>` : '<b style="color:#ff6b8a">Final circle</b>'; }
    const objective = banner + `<div class="vs"><div class="va" style="background:linear-gradient(#5ab0ff,#2a6ad8)">${ICON.skull}${alive}</div><div class="vt">${timer}</div></div>`;
    const top = players(g).sort((p, q) => q.kills - p.kills || Number(q.alive) - Number(p.alive)).slice(0, 5);
    return {
      objective,
      board: {
        title: 'SKY WARS',
        rows: [
          ...((d.ts ?? 1) > 1 ? [`Teams left <b>${teamsLeft(g)}</b>`] : []),
          `Players left <b>${alive}</b>`,
          `Eliminations <b>${a.kills}</b>`,
          `Next <span>${next}</span>`,
          `Map <b>${g.map?.name ?? 'Sky Wars'}</b>`,
          ...top.map((x) => `<span${x === a ? ' class="me"' : ''} style="${x.alive && !x.spectator ? '' : 'opacity:.45;text-decoration:line-through'}">${esc(x.name.slice(0, 12))}</span><b>${x.kills}</b>`),
        ],
      },
    };
  },

  isEnemy(g, a, b) { return g.data?.phase === 'play' && a !== b && b.alive && !b.spectator && (a.team < 0 || a.team !== b.team); },

  onHit(g, a, t, dmg) {
    if (g.data?.phase !== 'play') return false;
    // Bot-on-bot fights run a little longer, so more of the lobby is still
    // alive when you get to the middle (bots hit you at full strength).
    if (a.brain && t.brain) return dmg * 0.7;
    return dmg;
  },

  onDeath(g, t, by) {
    if (g.data?.phase === 'play') {
      if (by && by !== t) by.score += 10;
      const left = aliveList(g).filter((x) => x !== t).length;
      if ((g.data.ts ?? 1) > 1) {
        // Teams: say when a whole team is out.
        if (!aliveList(g).some((x) => x !== t && x.team === t.team) && TEAMS[t.team]) g.systemChat(`<b style="color:${TEAMS[t.team].css}">${TEAMS[t.team].name} team</b> is out · <b>${new Set(aliveList(g).filter((x) => x !== t).map((x) => x.team)).size}</b> teams left`);
      } else if (left > 1) g.systemChat(`<b>${left}</b> players left`);
      if (t.human) g.title(t, 'ELIMINATED', `You placed #${left + 1}`, 3, '#ff6b5a');
    }
    return { respawn: false };
  },

  spawnPoint(g, a) { return slotSpawn(g, a) ?? g.map.lobby; },
  joinSpawn(g) { return g.map.lobby; },

  onJoin(g, a) {
    // Joined after the start (lateJoin is off, so only from code paths like bot refills): spectate.
    if (g.data && g.data.phase !== 'cage') { g.clearInventory(a); g.setSpectator(a, true); g.teleport(a, C + 0.5, TOP + 20, C + 0.5); }
  },

  onLeave() {},

  canBuild(g, a, x, y) { return g.data?.phase === 'play' && y <= BUILD_LIMIT; },
  canBreak(g, a, x, y, z, id) { return g.data?.phase === 'play' && id !== B.BEDROCK; },

  onBreak(g, a, x, y, z, id) {
    if (!BLOCKS[id]?.chest) return;
    const key = ckey(x, y, z);
    const slots = g.chestSlots(key);
    for (const s of slots) if (s) g.spawnDrop(s.id, s.count, x + 0.5, y + 0.5, z + 0.5, { scatter: true });
    g.chests.delete(key);
    delete g.map.chestInfo[key];
  },

  fillChest(g, key) {
    const info = g.map.chestInfo[key];
    if (!info) return new Array(27).fill(null);
    return scatterChest(lootFor(g, info));
  },

  onUse(g, a, it) {
    if (it.kind !== 'bow' && it.id !== 'ender_pearl') return false;
    // (Clients have no game data: the host checks the phase when the shot arrives.)
    if (g.data?.phase !== 'play' && g.role !== 'client') return true;
    if (it.kind === 'bow' && a.inv.count('arrow') <= 0) { if (a === g.me) g.hud.showAction?.('<b>No arrows</b>', 1); return true; }
    // You: hold right-click to draw, let go to shoot (see drawTick).
    if (it.kind === 'bow' && a === g.me) {
      if (!a.data.draw && g.tickN - (a.data.useAt ?? -99) >= 4) { a.data.draw = { t: g.tickN, item: it.id, slot: a.inv.selected }; localHooks(g); }
      return true;
    }
    a.data.useAt ??= -99;
    if (g.tickN - a.data.useAt < (it.kind === 'bow' ? BOW_CD + 12 : 10)) return true;
    a.data.useAt = g.tickN;
    if (it.kind === 'bow') a.inv.remove('arrow', 1);
    else a.inv.removeAt(a.inv.selected, 1);
    a.swing = 1;
    if (g.role === 'client') { g.net.send({ t: 'act', kind: 'sw_use', what: 'pearl', item: it.id, yaw: a.yaw, pitch: a.pitch }); return true; }
    if (it.kind === 'bow') {
      // Bots draw about 80% and their release wobbles (less for skilled bots).
      const wob = BOT_BOW_WOBBLE[a.brain?.diffName] ?? 0.05;
      launch(g, a, a.yaw + (Math.random() - 0.5) * wob * 2, a.pitch + (Math.random() - 0.5) * wob * 1.4, 'arrow', { ...bowShot(it, 0.8), speed: 1 });
    }
    else launch(g, a, a.yaw, a.pitch, 'pearl');
    return true;
  },

  // The chest window on this machine: taking out goes through the timed take,
  // putting in is sent to the host as an action (never whole-chest copies).
  chestSide(g, side) {
    const key = side.key;
    if (!isChestAt(g, key)) return;
    const host = g.role !== 'client';
    const close = side.onClose;
    side.onChange = () => {};
    side.onClose = () => { side.timed.cancel(); close?.(); };
    side.timed = {
      dur: LOOT_T / TPS,
      take: (i) => { if (host) lootStart(g, g.me, key, i); else g.net.send({ t: 'act', kind: 'sw_loot', op: 'take', key, i }); },
      cancel: () => { if (host) g.me.data.loot = null; else g.net.send({ t: 'act', kind: 'sw_loot', op: 'cancel' }); },
      put: (i, st) => {
        if (host) { const left = putInto(g.chestSlots(key), i, st); g.pushChest(key); return left; }
        // Shown right away; the host sends back the real contents.
        const left = putInto(side.slots, i, st);
        if (left < st.count) g.net.send({ t: 'act', kind: 'sw_loot', op: 'put', key, i, item: { id: st.id, count: st.count - left, ...(st.tint ? { tint: st.tint } : {}) } });
        return left;
      },
      check: () => atChest(g.me, key),
    };
  },
  // Host: whole-chest copies from players are refused for chests (furnaces
  // still sync that way).
  chestEdit(g, a, key) { return !isChestAt(g, key); },

  onInteract(g, me, t) {
    if (t.id === B.CRAFTING) { openGrid(g, 3, [t.x, t.y, t.z]); return true; }
    if (t.id === B.FURNACE) { openContainer(g, t.x, t.y, t.z); return true; }
    return false;
  },
  onClientMessage(g, m) {
    if (m.t === 'swph') { (g.data ??= {}).phase = m.phase; return true; }
    if (m.t === 'swloot') { g.invUI?.takeDone?.(); return true; }
    return survivalClientMessage(g, m);
  },

  onAction(g, a, m) {
    if (m.kind === 'sw_loot') {
      const key = String(m.key ?? '');
      if (m.op === 'take') lootStart(g, a, key, m.i | 0);
      else if (m.op === 'cancel') a.data.loot = null;
      else if (m.op === 'put' && typeof m.item?.id === 'string' && getItem(m.item.id)) {
        const st = { id: m.item.id, count: Math.max(1, Math.min(stackSize(m.item.id), m.item.count | 0)), ...(m.item.tint ? { tint: m.item.tint } : {}) };
        const c = keyPos(key);
        const ok = c && isChestAt(g, key) && Math.hypot(c.x + 0.5 - a.body.pos.x, c.z + 0.5 - a.body.pos.z) < LOOT_REACH + 1;
        const left = ok ? putInto(g.chestSlots(key), m.i | 0, st) : st.count;
        if (left > 0) g.sendTo(a, { t: 'give', id: st.id, n: left, extra: st.tint ? { tint: st.tint } : {} });
        if (ok) g.pushChest(key);
      }
      return true;
    }
    if (m.kind !== 'sw_use') return g.data?.ovens ? survivalAction(g, a, m) : undefined;
    if (g.data?.phase !== 'play' || !a.alive) return;
    a.data.useAt ??= -99;
    if (g.tickN - a.data.useAt < (m.what === 'bow' ? 5 : 7)) return;
    a.data.useAt = g.tickN;
    const it = getItem(m.item);
    if (m.what === 'bow') launch(g, a, +m.yaw || 0, +m.pitch || 0, 'arrow', bowShot(it, Math.max(0.15, Math.min(1, +m.charge || 1))));
    else launch(g, a, +m.yaw || 0, +m.pitch || 0, 'pearl');
  },

  onFx(g, fx) {
    if (fx.k !== 'sw_shot' && fx.k !== 'sw_stop' && fx.k !== 'sw_border') return survivalFx(g, fx);
    if (fx.k === 'sw_shot') {
      const st = fxState(g);
      const mesh = makeArrowMesh(fx.kind);
      mesh.position.set(fx.x, fx.y, fx.z);
      g.fx.add(mesh);
      st.shots.set(fx.id, { ...fx, mesh, acc: 0, age: 0, stuck: false, life: 0 });
    } else if (fx.k === 'sw_stop') {
      const st = fxState(g);
      const s = st.shots.get(fx.id);
      if (!s) return;
      if (fx.stick) { s.stuck = true; s.life = Math.max(s.life, 3); s.x = fx.x; s.y = fx.y; s.z = fx.z; s.mesh.position.set(fx.x, fx.y, fx.z); }
      else { g.fx.remove(s.mesh); st.shots.delete(fx.id); }
    } else if (fx.k === 'sw_border') borderMesh(g, fx.r);
  },

  botThink: think,

  dispose(g) {
    try { disposeSurvival(g); } catch (e) { /* not installed */ }
    const st = g.swFx;
    if (!st) return;
    for (const s of st.shots.values()) g.fx.remove(s.mesh);
    if (st.border) { g.fx.remove(st.border); st.border.geometry.dispose(); st.border.material.map?.dispose(); st.border.material.dispose(); }
    g.swFx = null;
  },
};
