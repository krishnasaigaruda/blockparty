// INFECTION: survivors get a head start to arm up and find a spot, then one
// or more of them turn. Every survivor taken down rises as a zombie. Survive
// until the timer ends; the last survivor standing gets the Last Stand
// Minigun. Maps live in ./maps (picked by the seed so every machine builds
// the same one). Survivors pick a primary gun and zombies a class in the
// B shop (mode.shop); both apply on spawn and live during the prep phase.
import { ICON } from '../ui/icons.js';
import { faceIcon } from '../engine/render/models.js';
import { getItem } from '../engine/game/items.js';
import { GUNS } from '../engine/game/guns.js';
import { mulberry32 } from '../engine/world/textures.js';
import { B, BLOCKS, LADDER_FACINGS } from '../engine/world/blocks.js';
import { getProfile, save as saveProfile } from '../profile.js';
import { iconURL } from '../game/hud.js';
import { standable, flood } from '../game/nav.js';
import { TPS } from '../game/runtime.js';
import MAPS from './maps/index.js';
import { installRecorder, act as aiAct, learnedOn } from '../ai/learned.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration

const S = 1, Z = 2;              // teams: survivors (blue), zombies (green)
const PREP = 20 * TPS;
const ROUND = 210 * TPS;
const TURN = 2 * TPS;            // patient zero is frozen while turning
const PROTECT = 3 * TPS;         // zombie spawn protection

// ------------------------------------------------------------ zombie classes

export const ZCLASSES = [
  { id: 'runner', name: 'Runner', rarity: 'common', level: 1, hp: 0.8, speed: 1, jump: 0, dmg: 3.4, ability: 'Sprint Burst', cd: 12, scale: 0.94,
    desc: 'Light and quick off the mark. Right-click: a 3 second burst of extra speed.', color: '#9be15a' },
  { id: 'tank', name: 'Tank', rarity: 'rare', level: 1, hp: 1.9, speed: 1, jump: 0, dmg: 3.8, ability: 'Iron Hide', cd: 16, scale: 1.15,
    desc: 'Huge health. Right-click: take 60% less damage for 4 seconds.', color: '#8a9a6a' },
  { id: 'leaper', name: 'Leaper', rarity: 'epic', level: 3, hp: 0.95, speed: 1, jump: 3, dmg: 3.5, ability: 'Pounce', cd: 7, scale: 1,
    desc: 'Jumps three blocks high and takes no fall damage. Right-click: pounce forward.', color: '#d8e84a' },
  { id: 'lurker', name: 'Lurker', rarity: 'legendary', level: 5, hp: 0.85, speed: 1, jump: 0, dmg: 3.6, ability: 'Shroud', cd: 15, scale: 1,
    desc: 'Half see-through, no name tag, never roars. Right-click: nearly invisible for 5 seconds.', color: '#8a6ad8' },
];
const ZC = Object.fromEntries(ZCLASSES.map((c) => [c.id, c]));

// ------------------------------------------------------------ guns

const SIDEARM = /secondary|pistol|side/;
function primaries() {
  const list = GUNS.filter((g) => getItem(g.id) && g.id !== 'minigun' && !SIDEARM.test(g.slot ?? '') && !/melee|special|throw/.test(g.slot ?? ''));
  return list.length ? list : [{ id: 'rifle', name: 'Block Rifle', rarity: 'common', level: 1 }];
}
function pistols() {
  return GUNS.filter((g) => getItem(g.id) && !g.special && (SIDEARM.test(g.slot ?? '') || /^pistol/.test(g.id)));
}
const gunDef = (id) => primaries().find((g) => g.id === id);
const sideDef = (id) => pistols().find((g) => g.id === id);
// Bot difficulty also tunes Infection itself: how fast zombie bots run and
// how hard survivor bots' shots hit (on top of the usual reaction/aim/turn).
const DIFF_SPEED = { easy: 1, normal: 1.06, hard: 1.1, insane: 1.15 };   // zombie bots only: a step quicker on harder difficulties
const DIFF_GUN = { easy: 0.4, normal: 0.55, hard: 0.65, insane: 0.75 };
const botK = (a, T) => (a.brain && !a.human ? T[a.brain.diffName] ?? T.normal : 1);
// Horde rage (see tick): +10% speed per level.
const zSpeed = (a, cls) => cls.speed * (a.human ? 1 : botK(a, DIFF_SPEED)) * (1 + 0.1 * (a.data.rage ?? 0));
const lvlOf = (g, a) => (a === g.me ? getProfile().level : a.level ?? 1);

// Sidearm: the chosen pistol if unlocked, else the first one the level allows.
function pickSide(g, a, want) {
  const lvl = lvlOf(g, a);
  const pool = pistols().filter((d) => (d.level ?? 1) <= lvl);
  if (!pool.length) return pistols()[0]?.id ?? null;
  if (a.kind === 'bot') return pool[Math.floor(Math.random() * pool.length)].id;
  return pool.find((d) => d.id === want)?.id ?? pool[0].id;
}

function pickGun(g, a, want) {
  const lvl = lvlOf(g, a);
  const ok = (id) => { const d = gunDef(id); return d && (d.level ?? 1) <= lvl ? d.id : null; };
  if (a.kind === 'bot') {
    const pool = primaries().filter((d) => (d.level ?? 1) <= lvl);
    return (pool[Math.floor(Math.random() * pool.length)] ?? primaries()[0]).id;
  }
  return ok(want) ?? primaries().find((d) => (d.level ?? 1) <= 1)?.id ?? primaries()[0].id;
}
function pickClass(g, a, want) {
  const lvl = lvlOf(g, a);
  if (a.kind === 'bot') {
    const pool = ZCLASSES.filter((c) => c.level <= lvl);
    return pool[Math.floor(Math.random() * pool.length)].id;
  }
  return ZC[want] && ZC[want].level <= lvl ? want : 'runner';
}

// ------------------------------------------------------------ per-player state that lives on each machine

// Applies jump boost / ammo reserves on the machine that simulates the actor.
function applyState(a, st) {
  if (st.jump !== undefined) a.jumpBoost = st.jump;
  if (st.reserve) { a.reserve = { ...st.reserve }; a.ammo = {}; a.reload = 0; }
  if (st.zclass !== undefined) a.data.myClass = st.zclass;
  // Mid-round gun swap: the new gun keeps the share of ammo the old one had left.
  if (st.swap) {
    const { from, to, mult } = st.swap;
    const fi = getItem(from), ti = getItem(to);
    if (fi && ti) {
      a.reserve ??= {}; a.ammo ??= {};
      const full = fi.mag * (mult + 1);
      const left = (a.reserve[from] ?? fi.mag * mult) + (a.ammo[from] ?? fi.mag);
      const total = Math.round(Math.max(0, Math.min(1, left / full)) * ti.mag * (mult + 1));
      delete a.reserve[from]; delete a.ammo[from];
      a.ammo[to] = Math.min(ti.mag, total);
      a.reserve[to] = total - a.ammo[to];
      a.reload = 0;
    }
  }
}

// Swap one gun in a survivor's hands during the round, in the same slot.
const SWAP_CD = 8 * 20;   // ticks between swaps
function swapGun(g, a, which) {
  const from = which === 'gun' ? a.data.gun : a.data.side;
  const to = which === 'gun' ? pickGun(g, a, a.data.wantGun) : pickSide(g, a, a.data.wantSide);
  if (!to || to === from) return '';
  const k = a.inv.slots.findIndex((s) => s?.id === from);
  if (k < 0 || a.inv.slots.some((s) => s?.id === to)) return '';
  const wait = (a.data.swapAt ?? -1e9) + SWAP_CD - g.tickN;
  if (wait > 0) return `Wait <b>${Math.ceil(wait / 20)}s</b> to swap guns again`;
  a.data.swapAt = g.tickN;
  a.inv.slots[k] = { id: to, count: 1 };
  a.inv.touch();
  g.sendInv(a);
  if (which === 'gun') a.data.gun = to; else a.data.side = to;
  pushState(g, a, { swap: { from, to, mult: which === 'gun' ? 6 : 10 } });
  return `Swapped to <b>${(which === 'gun' ? gunDef(to) : sideDef(to))?.name ?? to}</b>`;
}
function pushState(g, a, st) {
  if (a.human && a.peer && g.net) g.net.send(a.peer, { t: 'inf', ...st });
  else applyState(a, st);
}

// ------------------------------------------------------------ class visuals (every machine)

const shrouds = new WeakMap();   // game -> Map(actorId -> until ms)
function styleMesh(o, op) {
  if (!o.isMesh || !o.material) return;
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  if (o.userData.infOwn !== o.material) {
    const cl = mats.map((m) => m.clone());
    o.material = Array.isArray(o.material) ? cl : cl[0];
    o.userData.infOwn = o.material;
  }
  for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    const want = op < 0.999;
    if (m.transparent !== want) { m.transparent = want; m.needsUpdate = true; }
    m.opacity = op;
    m.depthWrite = op > 0.5;
  }
}
function visualHook(g) {
  const sh = new Map();
  shrouds.set(g, sh);
  return () => {
    const meTeam = g.me?.team;
    const now = performance.now();
    for (const [id, v] of g.views) {
      const a = g.actors.get(id);
      if (!a || !v.group) continue;
      const zc = a.look?.zclass;
      const cls = ZC[zc];
      const scale = cls?.scale ?? 1;
      if (v.group.scale.x !== scale) v.group.scale.setScalar(scale);
      let op = 1;
      const enemy = meTeam !== a.team;
      if (zc === 'lurker') op = (sh.get(id) ?? 0) > now ? (enemy ? 0.06 : 0.3) : (enemy ? 0.4 : 0.6);
      if (op < 1 || v.infStyled) {
        v.group.traverse((o) => styleMesh(o, op));
        v.infStyled = op < 1;
      }
      if (zc === 'lurker' && enemy && v.model?.label) v.model.label.sprite.visible = false;
    }
  };
}

// ------------------------------------------------------------ class icons for the shop

const iconCache = new Map();
function classIcon(c) {
  if (iconCache.has(c.id)) return iconCache.get(c.id);
  let url = '';
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d');
    x.imageSmoothingEnabled = false;
    const px = (cx, cy, w, h, col) => { x.fillStyle = col; x.fillRect(cx * 4, cy * 4, w * 4, h * 4); };
    // Head.
    const skin = c.id === 'lurker' ? '#4a3d66' : c.id === 'tank' ? '#6f8a4a' : c.id === 'leaper' ? '#a8c83a' : '#6fbf44';
    px(2, 2, 12, 12, '#0c0826');
    px(3, 3, 10, 10, skin);
    px(3, 3, 10, 3, c.id === 'tank' ? '#55603a' : '#3a2a1a');
    px(5, 7, 2, 2, c.id === 'lurker' ? '#ff4fd8' : '#ffef5a'); px(9, 7, 2, 2, c.id === 'lurker' ? '#ff4fd8' : '#ffef5a');
    px(5, 11, 6, 1, '#2a1a12');
    px(6, 11, 1, 1, '#f2f2e6'); px(9, 11, 1, 1, '#f2f2e6');
    // Class badge bottom-right.
    px(10, 10, 6, 6, '#0c0826'); px(11, 11, 4, 4, c.color);
    if (c.id === 'runner') { px(11, 12, 4, 1, '#0c0826'); px(12, 14, 3, 1, '#0c0826'); }
    if (c.id === 'tank') { px(12, 11, 2, 4, '#0c0826'); px(11, 12, 4, 1, '#0c0826'); }
    if (c.id === 'leaper') { px(12, 11, 2, 1, '#0c0826'); px(11, 12, 4, 1, '#0c0826'); px(12, 13, 2, 2, '#0c0826'); }
    if (c.id === 'lurker') { px(11, 12, 1, 1, '#0c0826'); px(14, 12, 1, 1, '#0c0826'); px(12, 14, 2, 1, '#0c0826'); }
    url = cv.toDataURL();
  } catch { url = ''; }
  iconCache.set(c.id, url);
  return url;
}

// ------------------------------------------------------------ helpers

const humanish = (a) => a.kind !== 'mob';
function survivorsLeft(g) { return [...g.actors.values()].filter((a) => humanish(a) && a.team === S && a.alive); }
function zombies(g) { return [...g.actors.values()].filter((a) => humanish(a) && a.team === Z); }
const nameOf = (a) => String(a.name).replace(/</g, '&lt;');

// A free standing spot near p (random jitter, validated).
function near(g, p, rad = 2.5) {
  for (let i = 0; i < 12; i++) {
    const ang = Math.random() * Math.PI * 2, rr = Math.random() * rad;
    const x = p.x + Math.cos(ang) * rr, z = p.z + Math.sin(ang) * rr;
    for (const dy of [0, 1, -1]) {
      const cx = Math.floor(x), cy = Math.floor(p.y) + dy, cz = Math.floor(z);
      if (standable(g.world, cx, cy, cz) && !BLOCKS[g.world.get(cx, cy, cz)].climbable && !BLOCKS[g.world.get(cx, cy, cz)].liquid) return { x: cx + 0.5, y: cy, z: cz + 0.5, yaw: p.yaw };
    }
  }
  return { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
}
const inRoom = (g, a) => (g.map.zombieRooms ?? []).some((q) => a.pos.x >= q.x0 && a.pos.x <= q.x1 + 1 && a.pos.z >= q.z0 && a.pos.z <= q.z1 + 1 && Math.abs(a.pos.y - q.y) < 4);
const protectedNow = (g, a) => a.team === Z && ((a.data.protect ?? 0) > g.tickN || inRoom(g, a));

function zombieHp(g, cls) {
  const s = survivorsLeft(g).length, z = Math.max(1, zombies(g).length);
  // Zombies are tanks next to survivors (100 HP shown): the first zombie ~2000,
  // still ~900 late in the round; Tank class far more.
  return Math.round((200 + 25 * Math.min(12, s / z)) * cls.hp * 1.2 * (1 + 0.25 * (g.data?.rage ?? 0)));
}

const zombieLook = (a, zclass) => {
  const base = { ...(a.data.look0 ?? a.look), outfit: 'zombie', zskin: a.cos?.zombie?.zskin ?? '#6fae4a', zrag: a.cos?.zombie?.zrag ?? '#7a5a3a', zclass };
  if (zclass === 'lurker') { base.zskin = '#3d3452'; base.zrag = '#1c1626'; }
  if (zclass === 'tank') base.zrag = '#4a4f3a';
  return base;
};

// Equip a survivor with their primary + sidearm.
function arm(g, a) {
  const primary = pickGun(g, a, a.data.wantGun ?? (a === g.me ? getProfile().equipped.gun : null));
  a.data.gun = primary;
  const side = pickSide(g, a, a.data.wantSide ?? (a === g.me ? getProfile().equipped.pistol : null));
  a.data.side = side;
  const slots = [{ id: primary, count: 1 }];
  if (side && side !== primary) slots.push({ id: side, count: 1 });
  slots.push({ id: 'golden_apple', count: 2 });
  g.setInventory(a, slots);
  const reserve = {};
  for (const s of slots) { const it = getItem(s.id); if (it?.kind === 'gun') reserve[s.id] = (it.mag ?? 20) * (s.id === primary ? 6 : 10); }
  pushState(g, a, { reserve, jump: 0, zclass: null });
}

// Turn someone into a zombie (or refresh a zombie after a respawn).
function zombify(g, a, { by = null, fresh = true, turning = false } = {}) {
  const cls = ZC[pickClass(g, a, a.data.wantClass ?? (a === g.me ? getProfile().equipped.zclass : null))];
  a.team = Z;
  a.data.rage = g.data?.rage ?? 0;
  a.data.zclass = cls.id;
  a.data.cos0 ??= { ...a.cos };
  const zc = a.cos?.zombie;
  if (zc) a.cos = { ...a.cos, hat: zc.hat, face: zc.face, back: zc.back, cape: zc.cape };
  a.look = zombieLook(a, cls.id);
  a.maxHp = zombieHp(g, cls);
  a.hp = a.maxHp;
  a.speedMul = turning ? 0.05 : zSpeed(a, cls);
  a.data.turnUntil = turning ? g.tickN + TURN : 0;
  a.data.protect = g.tickN + (turning ? TURN + PROTECT : PROTECT);
  a.data.abReady = g.tickN + 2 * TPS;
  a.data.burstUntil = 0; a.data.hideUntil = 0;
  g.setInventory(a, [{ id: 'claws', count: 1 }]);
  pushState(g, a, { jump: cls.jump, zclass: cls.id });
  g.updateActor(a);
  g.syncMe(a);
  if (fresh) {
    g.fxAll({ k: 'burst', x: a.pos.x, y: a.pos.y + 1, z: a.pos.z, rgb: [90, 220, 70], n: 30, o: { spread: 0.6, speed: 5 } });
    g.sound('infect', a.pos);
    if (a.human) g.title(a, turning ? 'YOU ARE PATIENT ZERO' : 'INFECTED!', `${cls.name} · ${cls.ability} on right-click`, 3, '#7cff5a');
    g.fxAll({ k: 'callout', html: `<b class="zc">${ICON.bio} ${by ? `${nameOf(by)} infected ` : ''}${nameOf(a)}</b> <i>${turning ? 'IS PATIENT ZERO' : 'ZOMBIE!'}</i>` });
  }
}

// ------------------------------------------------------------ the mode

// A parkour route to a high lookout: floating jump blocks rising to a railed
// platform. The only way up is the jumps (zombies have to follow them too);
// the way down is a one-way drop. Built in the first clear open spot found.
function parkourCourse(w, r, map) {
  const SX = w.sx ?? 128, SZ = w.sz ?? 128, SY = w.sy ?? 64;
  const air = (x, y, z) => w.get(x, y, z) === B.AIR;
  const ground = (x, z) => { for (let y = SY - 2; y > 1; y--) { const id = w.get(x, y, z); if (id !== B.AIR && BLOCKS[id]?.solid) return y; } return -1; };
  const spawns = [...(map.spawns ?? []), ...(map.zombieSpawns ?? [])];
  const L = 17, H = 12;   // footprint length along the run, clear height
  for (let tries = 0; tries < 400; tries++) {
    const alongX = r() < 0.5;
    const x0 = 6 + Math.floor(r() * (SX - 12 - (alongX ? L : 4))), z0 = 6 + Math.floor(r() * (SZ - 12 - (alongX ? 4 : L)));
    const gy = ground(x0, z0);
    if (gy < 2 || gy + H + 2 >= SY) continue;
    let ok = true;
    for (let i = 0; i < L && ok; i++) for (let j = 0; j < 4 && ok; j++) {
      const x = alongX ? x0 + i : x0 + j, z = alongX ? z0 + j : z0 + i;
      if (ground(x, z) !== gy) ok = false;
      for (let y = gy + 1; y <= gy + H && ok; y++) if (!air(x, y, z)) ok = false;
    }
    if (!ok || spawns.some((s) => Math.hypot(s.x - x0, s.z - z0) < 8)) continue;
    const P = (i, y, j, id) => w.put(alongX ? x0 + i : x0 + j, y, alongX ? z0 + j : z0 + i, id);
    // Jump blocks: one block up each time, gaps of 1 or 2.
    let i = 0;
    const steps = [[0, 1], [2, 2], [4, 3], [6, 4], [8, 5], [10, 6], [12, 7]];
    for (const [k, h] of steps) { P(k, gy + h, 1, B.YELLOW_TRIM); P(k, gy + h, 2, B.YELLOW_TRIM); i = k; }
    // Lookout platform with railings (open on the jump side and the drop side).
    const top = gy + 8;
    for (let a = 14; a <= 16; a++) for (let b = 0; b <= 3; b++) P(a, top, b, B.STONE_TILES);
    for (let b = 0; b <= 3; b++) P(16, top + 1, b, B.FENCE);
    P(14, top + 1, 0, B.FENCE); P(15, top + 1, 0, B.FENCE);
    P(15, top + 1, 3, B.LANTERN);
    const out = [{ x: (alongX ? x0 + 15 : x0 + 1.5) + 0.5, y: top + 1, z: (alongX ? z0 + 1.5 : z0 + 15) + 0.5 }];
    // Stand points on each jump (then the platform), for zombies following a survivor up.
    out.steps = steps.map(([k, h]) => ({ x: (alongX ? x0 + k : x0 + 1.5) + 0.5, y: gy + h + 1, z: (alongX ? z0 + 1.5 : z0 + k) + 0.5 }));
    out.steps.push(out[0]);
    return out;
  }
  return null;
}

export default {
  id: 'infection',
  infiniteAmmo: true,   // reloads still happen, the reserve never runs out
  name: 'Infection',
  world: { size: [128, 48, 128], sky: 'day', fog: [70, 190] },
  players: 14,
  music: 'infection',
  rules: { build: false, hpBar: true, pvp: true, fall: true, respawn: 60, regen: false, armorSlots: false, voidY: -5, killBadge: true, lateJoin: true, totems: false },   // totems: a tag is not a death
  maps: MAPS,

  generate(w, rand, ctx = {}) {
    const g = ctx.game;
    let seed = (ctx.seed ?? 0) >>> 0;
    // Testing hook: startMode('infection', { mapSeed }) rebuilds an exact layout.
    if (g && g.role !== 'client' && Number.isInteger(g.opts?.mapSeed)) { seed = g.opts.mapSeed >>> 0; g.seed = seed; rand = mulberry32(seed); }
    let idx = seed % MAPS.length;
    let want = g?.opts?.map;
    // Map rotation: every map comes up once (in a shuffled order) before any
    // repeats. Kept per browser, so games with bots never get stuck on one map.
    if (!want && g && g.role !== 'client' && !Number.isInteger(g.opts?.mapSeed)) {
      let order = [];
      try { order = JSON.parse(localStorage.getItem('bp-inf-order') || '[]').filter((id) => MAPS.some((m) => m.id === id)); } catch (e) { order = []; }
      if (!order.length) {
        order = MAPS.map((m) => m.id);
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        let last = null; try { last = localStorage.getItem('bp-inf-last'); } catch (e) { /* private mode */ }
        if (order[0] === last && order.length > 1) order.push(order.shift());
      }
      want = order.shift();
      try { localStorage.setItem('bp-inf-order', JSON.stringify(order)); } catch (e) { /* private mode */ }
    }
    if (want && g.role !== 'client') {
      const j = MAPS.findIndex((m) => m.id === want);
      if (j >= 0 && j !== idx) {
        seed = seed - idx + j;
        if (seed >= 2 ** 31) seed -= MAPS.length;
        g.seed = seed;           // joiners get this seed, so they build the same map
        rand = mulberry32(seed);
        idx = j;
      }
    }
    const def = MAPS[idx];
    if (g && g.role !== 'client') { try { localStorage.setItem('bp-inf-last', def.id); } catch (e) { /* private mode */ } }
    this.world.sky = def.sky ?? 'day';
    this.world.fog = def.fog ?? [70, 190];
    const map = def.build(w, rand);
    map.id = def.id;
    map.name = def.name;
    map.lobby ??= map.spawns[0];
    map.posts = [...(map.posts ?? []), ...map.spawns];
    try { const top = parkourCourse(w, rand, map); if (top) { map.posts.push(...top); map.parkour = top[0]; map.pkSteps = top.steps; } } catch (e) { console.warn('[infection] parkour course', e); }
    if (g) {
      g.frameHooks?.push(visualHook(g));
      // Learned bots: record close-range play (/ai record) for the tiny model.
      if (g.tickHooks) installRecorder(g, {
        phase: (gg) => gg.data?.phase,
        roleOf: (a) => (a.team === Z ? 'zombie' : a.team === S ? 'survivor' : null),
        targetOf: (gg, a) => {
          let best = null, bd = 20;
          for (const o of gg.actors.values()) {
            if (!o.alive || o.spectator || o === a || !humanish(o) || o.team === a.team || (o.team !== Z && o.team !== S)) continue;
            const dd = Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z);
            if (dd < bd) { bd = dd; best = o; }
          }
          return best;
        },
      });
      // Clients tell the host which gun/class they picked.
      let sent = false;
      g.tickHooks?.push(() => {
        if (sent || g.role !== 'client' || !g.me || !g.net) return;
        sent = true;
        const p = getProfile();
        g.net.send({ t: 'act', kind: 'inf-loadout', gun: p.equipped.gun, side: p.equipped.pistol, zclass: p.equipped.zclass });
      });
    }
    return map;
  },

  setup(g) {
    g.data = { phase: 'prep', t: PREP, lastStand: null, called: new Set(), stuck: [] };
    // Big multi-level maps: give the bots' path searches more room.
    g.navBudget = Math.max(g.navBudget ?? 2000, 5000);
    g.navTickBudget = Math.max(g.navTickBudget ?? 4000, 9000);
    // Drop posts nobody can walk to (one flood over the whole map, host only).
    const all = flood(g.world, g.map.zombieSpawns[0] ?? g.map.spawns[0], { maxNodes: 250000, parkour: g.rules.botParkour !== false, maxDrop: 3 });
    if (all) {
      const ok = g.map.posts.filter((p) => all.has(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)));
      if (ok.length >= 8) g.map.posts = ok;
    }
    let i = 0;
    const sp = g.map.spawns;
    for (const a of g.actors.values()) {
      if (!humanish(a)) continue;
      a.team = S;
      a.data.look0 = { ...a.look };
      a.maxHp = 20; a.hp = 20; a.speedMul = 1; a.alive = true; a.spectator = false; a.score = 0;
      arm(g, a);
      const p = near(g, sp[i++ % sp.length], 2.5);
      g.teleport(a, p.x, p.y, p.z, p.yaw ?? Math.random() * 6);
      g.updateActor(a);
      g.syncMe(a);
    }
    g.title(null, g.map.name.toUpperCase(), 'Hide and arm up! The infection starts in 20 seconds', 3.5, '#ffd23f');
    g.action(null, 'Press <b>B</b> to pick your gun and zombie class', 6);
  },

  // Host migration: g.data copies generically; the posts the old host found
  // reachable and the bigger path budgets come along too.
  saveState(g) { return { data: packData(g), posts: g.map.posts ?? null }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    if (Array.isArray(s?.posts) && s.posts.length >= 8) g.map.posts = s.posts;
    g.navBudget = Math.max(g.navBudget ?? 2000, 5000);
    g.navTickBudget = Math.max(g.navTickBudget ?? 4000, 9000);
  },

  tick(g) {
    const d = g.data;
    if (!d) return;
    d.t--;
    ladderAssist(g);
    hopTick(g);
    if (d.phase === 'prep') {
      if (d.t % TPS === 0 && d.t <= 5 * TPS && d.t > 0) g.sound('tick');
      if (d.t <= 0) this.startInfection(g);
      return;
    }
    if (d.phase !== 'play') return;
    const left = survivorsLeft(g);
    // Zombie timers: turning, ability effects, roars.
    for (const a of zombies(g)) {
      const cls = ZC[a.data.zclass] ?? ZC.runner;
      if (a.data.turnUntil && g.tickN >= a.data.turnUntil) { a.data.turnUntil = 0; a.speedMul = zSpeed(a, cls); g.syncMe(a); if (a.human) g.title(a, 'HUNT!', 'Catch the survivors', 1.5, '#7cff5a'); }
      if (a.data.burstUntil && g.tickN >= a.data.burstUntil) { a.data.burstUntil = 0; a.speedMul = zSpeed(a, cls); g.syncMe(a); }
      if (a.alive && cls.id !== 'lurker' && Math.random() < 0.002) g.fxAll({ k: 'sound', name: 'roar', at: { x: a.pos.x, y: a.pos.y, z: a.pos.z }, r: 18 });
    }
    // Survivors earn points for staying alive.
    if (d.t % (10 * TPS) === 0) for (const a of left) a.score += 3;
    // Nobody infected left (they quit): pick a new patient zero.
    if (!zombies(g).length && left.length > 1) {
      const a = left[Math.floor(Math.random() * left.length)];
      zombify(g, a, { turning: true });
    }
    // Horde rage: every 20 s without anyone infected, zombies get 10% faster
    // and 25% tougher (up to 3 levels), so a round never stalls with
    // survivors picking off zombies forever.
    d.lastInfect ??= g.tickN;
    if (g.tickN - d.lastInfect >= 20 * TPS && (d.rage ?? 0) < 3) {
      d.lastInfect = g.tickN;
      d.rage = (d.rage ?? 0) + 1;
      g.fxAll({ k: 'callout', html: `<b>THE HORDE GROWS ANGRY</b>${d.rage > 1 ? ` x${d.rage}` : ''}` });
      for (const z of zombies(g)) {
        z.data.rage = d.rage;
        const cls = ZC[z.data.zclass] ?? ZCLASSES[0];
        if (!z.data.turnUntil && !z.data.burstUntil) z.speedMul = zSpeed(z, cls);
        const was = z.maxHp; z.maxHp = zombieHp(g, cls); z.hp = Math.min(z.maxHp, z.hp + Math.max(0, z.maxHp - was));
        g.syncMe(z);
      }
    }
    // Callouts as the survivors thin out.
    for (const n of [5, 3, 2]) if (left.length === n && !d.called.has(n)) { d.called.add(n); g.fxAll({ k: 'callout', html: `<b>${n} SURVIVORS LEFT</b>` }); }
    // Last stand: the final survivor gets a minigun.
    if (left.length === 1 && !d.lastStand && g.actors.size > 2) {
      const a = left[0];
      d.lastStand = a.id;
      a.maxHp = 40; a.speedMul = 1.1;
      g.give(a, 'minigun', 1);
      if (!a.peer) { const k = a.inv.findIndex((s) => s.id === 'minigun'); if (k >= 0) { const tmp = a.inv.slots[0]; a.inv.slots[0] = a.inv.slots[k]; a.inv.slots[k] = tmp; a.inv.selected = 0; a.inv.touch(); } }
      g.heal(a, 40);
      g.syncMe(a);
      pushState(g, a, { reserve: { ...(a.reserve ?? {}), minigun: 600 } });
      g.title(null, 'LAST SURVIVOR!', `${a.name} picked up the LAST STAND MINIGUN`, 3.5, '#ffb03a');
      g.sound('levelup');
    }
    if (left.length === 0) return this.finish(g, false);
    if (d.t <= 0) return this.finish(g, true);
    if (d.t % TPS === 0 && d.t <= 10 * TPS) g.sound('tick');
    if (d.t === 60 * TPS) g.fxAll({ k: 'callout', html: '<b>ONE MINUTE LEFT</b>' });
    // Bots that haven't moved for a long time while trying to: log + unstick.
    if (g.tickN % (5 * TPS) === 0) this.unstick(g);
  },

  startInfection(g) {
    const d = g.data;
    const pool = survivorsLeft(g);
    const n = Math.max(1, Math.round(pool.length / 7));
    // Recording zombie play: you start as one of the first zombies.
    if (g.aiRec?.on && g.aiRec.me && g.aiRec.role === 'zombie' && g.me && pool.includes(g.me)) { pool.splice(pool.indexOf(g.me), 1); pool.unshift(g.me); }
    for (let k = 0; k < n && pool.length > 1; k++) {
      const a = pool.splice(k === 0 && pool[0] === g.me && g.aiRec?.role === 'zombie' ? 0 : Math.floor(Math.random() * pool.length), 1)[0];
      // Patient zero turns right where they stand (the few seconds of turning,
      // frozen and harmless, are everyone else's head start).
      zombify(g, a, { turning: true });
    }
    d.phase = 'play';
    d.t = ROUND;
    g.title(null, 'THE INFECTION HAS BEGUN', 'Survive until the timer runs out!', 3, '#7cff5a');
    g.fxAll({ k: 'music', name: 'boss' });
  },

  unstick(g) {
    const d = g.data;
    for (const a of g.actors.values()) {
      if (!a.brain || !a.alive || !humanish(a)) continue;
      const p = a.pos, last = a.data.prog;
      a.data.prog = { x: p.x, y: p.y, z: p.z };
      if (!last) continue;
      const moved = Math.hypot(p.x - last.x, p.z - last.z) + Math.abs(p.y - last.y);
      const trying = a.input.forward || a.input.strafe;
      a.data.stuckN = moved < 1.2 && trying ? (a.data.stuckN ?? 0) + 1 : 0;
      if (a.data.stuckN >= 3) {
        d.stuck.push({ id: a.id, team: a.team, x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z), t: g.tickN });
        a.data.stuckN = 0;
        a.data.post = null;
        a.data.flatUntil = g.tickN + 20 * TPS;
        if (a.brain) { a.brain.path = null; a.brain.wanderTo = null; a.brain.fleeTo = null; }
        if (a.team === Z && !protectedNow(g, a)) {
          const zs = g.map.zombieSpawns[Math.floor(Math.random() * g.map.zombieSpawns.length)];
          const q = near(g, zs, 2);
          g.teleport(a, q.x, q.y, q.z);
          a.data.protect = g.tickN + PROTECT;
        }
      }
    }
  },

  finish(g, survivorsWon) {
    if (g.data.phase === 'over') return;
    g.data.phase = 'over';
    const all = [...g.actors.values()].filter(humanish);
    const winners = survivorsWon ? all.filter((a) => a.team === S && a.alive) : all.filter((a) => a.team === Z);
    for (const a of winners) a.score += survivorsWon ? 40 : 15;
    for (const a of all) if (a.human) g.tell(a, `Round score <b>${Math.round(a.score)}</b> · ${a.kills} elimination${a.kills === 1 ? '' : 's'}${a.data.infections ? ` · ${a.data.infections} infected` : ''}`);
    g.end({
      winners,
      winTitle: survivorsWon ? 'YOU SURVIVED!' : 'ZOMBIES WIN!',
      loseTitle: survivorsWon ? 'SURVIVORS WIN' : 'EVERYONE GOT INFECTED',
      text: survivorsWon ? `${winners.length} survivor${winners.length === 1 ? '' : 's'} made it out of ${g.map.name}` : `${g.map.name} has fallen`,
    });
  },

  isEnemy(g, a, b) { return g.data?.phase === 'play' && a.team !== b.team && b.alive && !b.spectator && (a.team === S || a.team === Z) && (b.team === S || b.team === Z); },

  onHit(g, a, t, dmg, o) {
    const d = g.data;
    if (d?.phase !== 'play') return false;
    if (a.team === Z) {
      if (a.data.turnUntil) return false;
      a.data.protect = 0;                        // attacking ends spawn protection
      if (a.data.zclass === 'lurker' && shrouds.get(g)?.get(a.id) > performance.now()) g.fxAll({ k: 'infshroud', id: a.id, sec: 0 });
      // Exactly 5 zombie hits turn a full-health survivor (crits and class don't change it).
      return o.melee ? (t.maxHp ?? 20) / 5 + 0.001 : false;
    }
    if (protectedNow(g, t)) {
      if (g.tickN - (t.data.shieldFx ?? 0) > 6) { t.data.shieldFx = g.tickN; g.fxAll({ k: 'burst', x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, rgb: [140, 220, 255], n: 6, o: { spread: 0.5, speed: 2 } }); }
      return false;
    }
    if (o.gun) {
      // Guns slow zombies down more than they kill: modest damage, a small shove,
      // and no single shot takes more than a small slice of a zombie's health.
      const yaw = a.yaw ?? 0;
      g.shove?.(t, -Math.sin(yaw), -Math.cos(yaw), 0.33 + Math.min(0.15, dmg * 0.01));
      // Bots aim better than people, so their shots count for less.
      const k = a.human ? 0.9 : botK(a, DIFF_GUN);
      return Math.min(dmg * k, (t.maxHp ?? 100) * (a.human ? 0.09 : 0.06));
    }
    return dmg * 1.5;
  },

  // Survivors' name tags show through walls for everyone (zombies can hunt,
  // survivors can find each other); zombie tags stay hidden behind walls.
  tagThroughWalls(g, a) { return humanish(a) && a.team === S && a.alive && g.data?.phase === 'play'; },

  // Zombie hits push survivors back half as far as a normal punch.
  meleeKnock(g, a, t) { return a.team === Z && t.team === S ? 0.5 : 1; },

  onDamage(g, t, dmg, cause) {
    if (t.team !== Z) return dmg;
    if (cause === 'fall' && (t.data.zclass === 'leaper' || t.data.turnUntil)) return 0;
    if ((t.data.hideUntil ?? 0) > g.tickN) return dmg * 0.4;
    return dmg;
  },

  onDeath(g, t, by) {
    if (g.data?.phase !== 'play') return { respawn: 20 };
    if (t.team === S) {
      t.data.becomeZombie = true;
      t.data.diedAt = { x: t.pos.x, y: t.pos.y, z: t.pos.z };
      if (by && by.team === Z) { by.score += 15; by.data.infections = (by.data.infections ?? 0) + 1; }
      if (g.data) { g.data.lastInfect = g.tickN; g.data.rage = Math.max(0, (g.data.rage ?? 0) - 1); }   // the horde calms a little
      return { respawn: 50 };
    }
    t.data.diedAt = null;
    if (by && by.team === S) by.score += 4;
    return { respawn: 100 };
  },

  spawnPoint(g, a) {
    if (a.data.becomeZombie && a.data.diedAt) {
      // Rise right where you were caught: the ground under that spot (you may
      // have been knocked into the air), else the nearest standable cell next to it.
      const p = a.data.diedAt;
      const cx = Math.floor(p.x), cz = Math.floor(p.z), y0 = Math.floor(p.y + 0.01);
      const floor = (x, z) => { for (let y = y0; y >= y0 - 8; y--) if (y > (g.map.voidY ?? -5) + 2 && standable(g.world, x, y, z)) return y; return null; };
      for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const y = floor(cx + dx, cz + dz);
        if (y != null) return { x: dx || dz ? cx + dx + 0.5 : p.x, y, z: dx || dz ? cz + dz + 0.5 : p.z };
      }
    }
    if (a.team === Z || a.data.becomeZombie) {
      const list = g.map.zombieSpawns;
      return near(g, list[Math.floor(Math.random() * list.length)], 2.5);
    }
    return near(g, g.map.spawns[Math.floor(Math.random() * g.map.spawns.length)], 2.5);
  },

  onRespawn(g, a) {
    if (a.data.becomeZombie) { a.data.becomeZombie = false; zombify(g, a, { by: a.lastHurtBy?.team === Z ? a.lastHurtBy : null }); }
    else if (a.team === Z) zombify(g, a, { fresh: false });
    else if (a.team === S) arm(g, a);
  },

  onJoin(g, a) {
    a.data.look0 = { ...a.look };
    a.score = 0;
    if (g.data?.phase === 'play') {
      // Late joiners come in as zombies.
      a.maxHp = 20;
      zombify(g, a, { fresh: false });
      const p = this.spawnPoint(g, a);
      g.teleport(a, p.x, p.y, p.z);
      if (a.human) g.title(a, 'YOU JOINED AS A ZOMBIE', 'The infection already started · catch the survivors', 3, '#7cff5a');
    } else {
      a.team = S;
      a.maxHp = 20; a.hp = 20; a.speedMul = 1;
      arm(g, a);
      g.updateActor(a);
    }
  },

  onLeave(g, a) { void a; if (g.data?.phase === 'play' && !survivorsLeft(g).length) this.finish(g, false); },

  joinSpawn(g) { return near(g, g.map.spawns[0], 2); },

  // ---------------------------------------------------------------- abilities

  onUse(g, a, it, first) {
    if (it?.id !== 'claws' || !first) return false;
    if (g.role === 'client') {
      const cls = ZC[a.data.myClass ?? a.look?.zclass];
      if (!cls) return true;
      const now = performance.now();
      if ((a.data.abLocal ?? 0) > now) return true;
      a.data.abLocal = now + cls.cd * 1000;
      if (cls.id === 'leaper') pounce(a, a.yaw);
      g.net.send({ t: 'act', kind: 'zab' });
      return true;
    }
    this.ability(g, a);
    return true;
  },

  ability(g, a, aimYaw = null) {
    const d = g.data;
    if (d?.phase !== 'play' || a.team !== Z || !a.alive || a.data.turnUntil) return false;
    if ((a.data.abReady ?? 0) > g.tickN) return false;
    const cls = ZC[a.data.zclass] ?? ZC.runner;
    a.data.abReady = g.tickN + cls.cd * TPS;
    const at = { x: a.pos.x, y: a.pos.y + 1, z: a.pos.z };
    if (cls.id === 'runner') {
      a.data.burstUntil = g.tickN + 3 * TPS;
      a.speedMul = zSpeed(a, cls) * 1.45;
      g.syncMe(a);
      g.fxAll({ k: 'burst', ...at, rgb: [255, 240, 120], n: 14, o: { spread: 0.4, speed: 3 } });
      g.fxAll({ k: 'sound', name: 'whoosh', at, r: 16 });
    } else if (cls.id === 'tank') {
      a.data.hideUntil = g.tickN + 4 * TPS;
      g.fxAll({ k: 'burst', ...at, rgb: [170, 180, 190], n: 26, o: { spread: 0.8, speed: 2 } });
      g.fxAll({ k: 'sound', name: 'roar', at, r: 24 });
    } else if (cls.id === 'lurker') {
      g.fxAll({ k: 'infshroud', id: a.id, sec: 5 });
      g.fxAll({ k: 'burst', ...at, rgb: [60, 40, 90], n: 18, o: { spread: 0.6, speed: 1.5 } });
    } else if (cls.id === 'leaper') {
      if (!(a.human && a.peer)) pounce(a, aimYaw ?? a.yaw);
      g.fxAll({ k: 'burst', x: a.pos.x, y: a.pos.y + 0.2, z: a.pos.z, rgb: [220, 240, 90], n: 16, o: { spread: 0.5, speed: 3 } });
      g.fxAll({ k: 'sound', name: 'whoosh', at, r: 16 });
    }
    return true;
  },

  onFx(g, fx) {
    if (fx.k === 'infshroud') { const sh = shrouds.get(g); if (sh) sh.set(fx.id, fx.sec ? performance.now() + fx.sec * 1000 : 0); }
  },

  onAction(g, a, m) {
    if (m.kind === 'inf-loadout') this.applyLoadout(g, a, { gun: m.gun, side: m.side, zclass: m.zclass }, m.changed ?? null, false);
    else if (m.kind === 'zab') this.ability(g, a);
  },

  onClientMessage(g, m) {
    if (m.t === 'inf' && g.me) applyState(g.me, m);
  },

  // ---------------------------------------------------------------- B shop (contract with the UI package)

  shop(g, a) {
    const p = getProfile();
    const lvl = p.level ?? 1;
    const me = a ?? g.me;
    const gunItem = (d, sel) => ({
      id: d.id, name: d.name ?? getItem(d.id)?.name ?? d.id, icon: iconURL(d.id), rarity: d.rarity ?? 'common', level: d.level ?? 1,
      owned: (d.level ?? 1) <= lvl, selected: sel === d.id, desc: d.desc ?? '',
    });
    // What is actually in hand right now (falls back when the pick is locked).
    const curGun = me?.data.gun ?? p.equipped.gun, curSide = me?.data.side ?? p.equipped.pistol;
    const guns = primaries().map((d) => gunItem(d, p.equipped.gun === d.id || (!gunDef(p.equipped.gun) && curGun === d.id) ? d.id : null));
    const sides = pistols().map((d) => gunItem(d, (sideDef(p.equipped.pistol) ? p.equipped.pistol : curSide) === d.id ? d.id : null));
    const pct = (v) => `${Math.round(v * 100)}%`;
    const classes = ZCLASSES.map((c) => ({
      id: c.id, name: c.name, icon: classIcon(c), rarity: c.rarity, level: c.level, owned: c.level <= lvl, selected: p.equipped.zclass === c.id,
      desc: c.desc,
      stats: [
        { label: 'Health', value: Math.min(1, c.hp / 2), text: pct(c.hp) },
        { label: 'Speed', value: Math.min(1, (c.speed - 0.75) / 0.5), text: pct(c.speed) },
        { label: 'Jump', value: c.jump ? 1 : 0.3, text: c.jump ? 'Huge' : 'Normal' },
        { label: 'Bite', value: c.dmg / 8, text: String(c.dmg * 5) },
        { label: 'Recharge', value: 1 - c.cd / 20, text: `${c.cd}s` },
      ],
    }));
    const prep = g.data?.phase === 'prep' || !g.data;
    return {
      title: 'Infection Loadout',
      tabs: [
        { id: 'guns', title: 'Primary', items: guns, note: prep ? 'Your main gun as a survivor. Swaps in right away during the countdown.' : 'Your main gun as a survivor. Swaps in right away (keeps your share of ammo, once every 8 seconds).' },
        { id: 'pistol', title: 'Sidearm', items: sides, note: 'Backup pistol in slot 2. Switch to it when your primary runs dry. Swaps in right away.' },
        { id: 'zclass', title: 'Zombie Class', items: classes, note: 'What you turn into when infected. Right-click with your claws to use the class ability.' },
      ],
      select: (gg, aa, tab, id) => this.select(gg ?? g, aa ?? g.me, tab, id),
    };
  },

  select(g, a, tab, id) {
    const p = getProfile();
    const lvl = p.level ?? 1;
    const key = { guns: 'gun', pistol: 'pistol', zclass: 'zclass' }[tab];
    const def = tab === 'guns' ? gunDef(id) : tab === 'pistol' ? sideDef(id) : tab === 'zclass' ? ZC[id] : null;
    if (!key || !def) return false;
    if ((def.level ?? 1) > lvl) return { ok: false, msg: `Reach level ${def.level} to unlock ${def.name}` };
    p.equipped[key] = id;
    saveProfile();
    const want = { gun: p.equipped.gun, side: p.equipped.pistol, zclass: p.equipped.zclass };
    const changed = key === 'pistol' ? 'side' : key;
    if (g.role === 'client') { g.net?.send({ t: 'act', kind: 'inf-loadout', ...want, changed }); return true; }
    const msg = this.applyLoadout(g, g.me, want, changed, true);
    return msg ? { ok: true, msg: msg.replace(/<[^>]+>/g, '') } : true;
  },

  // Host: remember what the player wants and apply it where it makes sense
  // now. `changed` says which pick the player just made ('gun' | 'side' |
  // 'zclass'), or null for the silent sync a client sends when it joins.
  applyLoadout(g, a, want, changed, local) {
    if (!a) return '';
    if (typeof want.gun === 'string') a.data.wantGun = want.gun;
    if (typeof want.side === 'string') a.data.wantSide = want.side;
    if (typeof want.zclass === 'string') a.data.wantClass = want.zclass;
    const d = g.data;
    if (!d || d.phase === 'over') return '';   // lobby: applied at setup
    let msg = '';
    const canArm = a.team === S && a.alive && d.phase === 'prep';
    if ((changed === 'gun' || changed === 'side') && a.team === S) {
      if (canArm) {
        const before = changed === 'gun' ? a.data.gun : a.data.side;
        arm(g, a);
        const now = changed === 'gun' ? a.data.gun : a.data.side;
        if (now !== before) msg = `Equipped <b>${(changed === 'gun' ? gunDef(now) : sideDef(now))?.name ?? now}</b>`;
      } else if (a.alive && d.phase === 'play') msg = swapGun(g, a, changed);
      else msg = `<b>${(changed === 'gun' ? gunDef(want.gun) : sideDef(want.side))?.name ?? 'Gun'}</b> from the next round`;
    } else if ((changed === 'gun' || changed === 'side') && a.team === Z) msg = 'Guns are for survivors. Saved for the next round';
    else if (changed === 'zclass' || (changed === null && a.team === Z)) {
      const pick = pickClass(g, a, want.zclass);
      if (a.team === Z && pick !== a.data.zclass) {
        if (a.alive && protectedNow(g, a) && !a.data.turnUntil) { zombify(g, a, { fresh: false }); msg = `You are now a <b>${ZC[pick].name}</b>`; }
        else msg = `<b>${ZC[pick].name}</b> from your next respawn`;
      } else if (a.team === S && changed) msg = `You will rise as a <b>${ZC[pick].name}</b> if you get infected`;
    } else if (changed === null && canArm) arm(g, a);
    if (msg && !local) g.action(a, msg, 2.5);
    return msg;
  },

  // ---------------------------------------------------------------- HUD

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const all = [...g.actors.values()].filter(humanish);
    const z = all.filter((x) => x.team === Z).length, s = all.filter((x) => x.team === S && x.alive).length;
    const secs = Math.max(0, Math.ceil(d.t / TPS));
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const zf = faceIcon('Zombie', { outfit: 'zombie' }), sf = faceIcon('Survivor', { hairStyle: 'cap', cap: '#3f7bff' });
    const banner = d.phase === 'prep' ? `<div class="start-banner">INFECTION STARTS IN <b>${secs}s</b></div>` : '';
    const objective = banner + `<div class="vs"><div class="va">${d.phase === 'prep' ? 0 : z}<img src="${zf}"></div><div class="vt">${d.phase === 'prep' ? `${ICON.timer}${secs}` : time}</div><div class="vb"><img src="${sf}">${s}</div></div>`;
    const top = [...all].sort((p, q) => q.kills - p.kills || q.score - p.score).slice(0, 6);
    const cls = ZC[a.data.zclass];
    let boss = null;
    if (a.team === Z && cls && d.phase === 'play' && a.alive) {
      const left = Math.max(0, (a.data.abReady ?? 0) - g.tickN);
      boss = a.data.turnUntil ? { name: 'TURNING...', frac: 1 - (a.data.turnUntil - g.tickN) / TURN }
        : left > 0 ? { name: `${cls.ability.toUpperCase()} ${Math.ceil(left / TPS)}s`, frac: 1 - left / (cls.cd * TPS) }
        : { name: `${cls.ability.toUpperCase()} READY · RIGHT-CLICK`, frac: 1 };
    }
    return {
      objective, boss, hpColor: a.team === Z ? 'green' : null, killIcon: a.team === Z ? 'zombie' : 'skull',
      board: {
        title: g.map.name.toUpperCase(),
        rows: [
          `Role <b>${a.team === Z ? `${cls?.name ?? 'Zombie'}` : 'Survivor'}</b>`,
          `Eliminations <b>${a.kills}</b>`,
          ...top.map((x) => `<span${x === a ? ' class="me"' : ''} style="color:${x.team === Z ? '#7cff5a' : '#7fb4ff'}">${String(x.name).slice(0, 12).replace(/</g, '')}</span><b>${x.kills}</b>`),
        ],
      },
    };
  },

  // ---------------------------------------------------------------- bots

  // Zombie bots chase the nearest survivor, but give up on one they have not
  // gained on for a while (holed up somewhere the path search can't solve
  // from here) and hunt someone else for 15 seconds.
  zombieTarget(g, a, bot) {
    const now = g.tickN;
    const skip = a.data.skip ??= new Map();
    // Like a good human zombie: go for the lone or hurt survivor, and don't
    // all pile onto one person (others chasing it count against it).
    let t = null, bs = Infinity;
    // Someone in arm's reach always comes first.
    for (const o of g.actors.values()) {
      if (!this.isEnemy(g, a, o) || !o.alive) continue;
      const dd = Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z);
      if (dd < 3.5 && Math.abs(o.pos.y - a.pos.y) < 2.2 && dd < bs) { bs = dd; t = o; }
    }
    if (t) { if (a.data.chase?.id !== t.id) a.data.chase = { id: t.id, best: bs, t: now }; return t; }
    bs = Infinity;
    const chasers = new Map();
    for (const z of g.actors.values()) if (z !== a && z.alive && z.team === Z && z.data.chase) chasers.set(z.data.chase.id, (chasers.get(z.data.chase.id) ?? 0) + 1);
    const cur = a.data.chase?.id;
    for (const o of g.actors.values()) {
      if (!this.isEnemy(g, a, o) || !o.alive || (skip.get(o.id) ?? 0) > now) continue;
      const dd = Math.hypot(o.pos.x - a.pos.x, (o.pos.y - a.pos.y) * 1.5, o.pos.z - a.pos.z);
      if (dd > 220) continue;
      let friends = 0;
      for (const f of g.actors.values()) if (f !== o && f.alive && f.team === S && Math.hypot(f.pos.x - o.pos.x, f.pos.z - o.pos.z) < 6) friends++;
      const sc = dd + friends * 5 - (1 - o.hp / (o.maxHp || 20)) * 10 + Math.max(0, (chasers.get(o.id) ?? 0) - 1) * 9 - (o.id === cur ? 6 : 0);
      if (sc < bs) { bs = sc; t = o; }
    }
    if (!t) t = bot.nearestEnemy(220);
    if (t && (skip.get(t.id) ?? 0) > now) {
      let bd = Infinity, alt = null;
      for (const o of g.actors.values()) {
        if (!this.isEnemy(g, a, o) || (skip.get(o.id) ?? 0) > now) continue;
        const dd = Math.hypot(o.pos.x - a.pos.x, (o.pos.y - a.pos.y) * 1.5, o.pos.z - a.pos.z);
        if (dd < bd) { bd = dd; alt = o; }
      }
      if (alt) t = alt;
    }
    if (!t) return null;
    const dist = Math.hypot(t.pos.x - a.pos.x, (t.pos.y - a.pos.y) * 1.5, t.pos.z - a.pos.z);
    const c = a.data.chase;
    if (!c || c.id !== t.id) a.data.chase = { id: t.id, best: dist, t: now };
    else if (dist < c.best - 1.5) { c.best = dist; c.t = now; }
    else if (now - c.t > 9 * TPS && dist > 4 && !onCourse(g, t)) {
      skip.set(t.id, now + 15 * TPS);
      a.data.chase = null;
      if (a.brain) a.brain.path = null;
    }
    return t;
  },

  botThink(g, a, bot) {
    const d = g.data;
    if (!d || d.phase === 'over') return { type: 'hold' };
    const posts = g.map.posts;
    const newPost = () => {
      // The reachability flood below is the costliest thing bots do: at most
      // one per tick across all bots (others keep their spot and retry next
      // tick), so several bots re-picking at once can't stall a frame.
      if (g.tickN - (d.floodTick ?? -9) < 3) return;
      d.floodTick = g.tickN;
      // A post a moderate WALK away: flood the move graph from here (bounded)
      // and pick among the posts it reached, so the route always fits the
      // path search budget (straight-line picks sent bots up and down ladders
      // chasing posts in the next building over).
      // Survivors like company (pairs hold a spot better), crowds less so.
      const taken = new Map();
      for (const x of g.actors.values()) if (x !== a && x.alive && x.team === a.team && x.data.postI >= 0) taken.set(x.data.postI, (taken.get(x.data.postI) ?? 0) + 1);
      const crowd = (j) => { const c = taken.get(j) ?? 0; return c >= 2 ? 30 : c === 1 ? 4 : 0; };
      // Spread out over the whole map: each bot has its own preferred
      // distance (some stay close, most head far), and high spots score better.
      a.data.roam ??= 30 + Math.random() * 45;
      // Group style, like real players: some hide alone, most in twos and
      // threes, some in a big crowd. Posts score better near that many friends.
      a.data.group ??= (() => { const r = Math.random(); return r < 0.2 ? 1 : r < 0.75 ? 2 + Math.floor(Math.random() * 2) : 4 + Math.floor(Math.random() * 3); })();
      const want = d.phase === 'prep' ? a.data.roam : 22 + Math.random() * 20;
      // Keep away from zombies: posts near one score much worse.
      const zs = d.phase === 'play' ? [...g.actors.values()].filter((x) => x.alive && x.team === Z) : [];
      const danger = (q) => { let s = 0; for (const z of zs) { const dd = Math.hypot(z.pos.x - q.x, z.pos.z - q.z); if (dd < 18) s += (18 - dd) * 4; } return s; };
      const near = (q) => { let n = 0; for (const x of g.actors.values()) if (x !== a && x.alive && x.team === a.team && x.data.post && Math.hypot(x.data.post.x - q.x, x.data.post.z - q.z) < 7) n++; return n; };
      const fl = flood(g.world, a.body.pos, { maxNodes: 2500, maxCost: want * 2, parkour: g.rules.botParkour !== false, maxDrop: 3 });
      let i = -1, best = Infinity;
      if (fl) {
        for (let j = 0; j < posts.length; j++) {
          const q = posts[j];
          const n = fl.has(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)) ? fl.get(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)) : null;
          if (!n) continue;
          const score = Math.abs(n.g - want) + danger(q) + Math.abs(near(q) - (a.data.group - 1)) * 7 - Math.max(0, q.y - a.pos.y) * 1.2 + (j === a.data.postI ? 40 : 0) + Math.random() * 10;
          if (score < best) { best = score; i = j; }
        }
      }
      // Now and then a bot goes for the parkour lookout instead (at most three up there).
      const pk = g.map.parkour;
      if (pk && Math.random() < 0.3 && Math.hypot(pk.x - a.pos.x, pk.z - a.pos.z) < 90 && near(pk) < 3) {
        a.data.postI = posts.indexOf(pk);
        a.data.post = pk;
      } else if (i >= 0) {
        a.data.postI = i;
        a.data.post = posts[i];
      } else if (fl && fl.nodes.length > 20) {
        // No post in walking range: head for a far reachable floor cell instead.
        let far = fl.nodes[fl.nodes.length - 1];
        for (let k = fl.nodes.length - 1; k > fl.nodes.length * 0.6; k--) {
          const n = fl.nodes[k];
          if (!BLOCKS[g.world.get(n.x, n.y, n.z)]?.climbable && Math.random() < 0.2) { far = n; break; }
        }
        a.data.postI = -1;
        a.data.post = { x: far.x + 0.5, y: far.y, z: far.z + 0.5 };
      } else {
        const j = Math.floor(Math.random() * posts.length);
        a.data.postI = j;
        a.data.post = posts[j];
      }
      a.data.postT = g.tickN;
    };
    // Walk to the post; once there, shuffle around it and look about.
    const atPost = (sprint) => {
      const p = a.data.post;
      if (!p) return { type: 'wander', radius: 6 };     // spot not picked yet (search budget): next tick
      if (p === g.map.parkour) { const c = climbCourse(g, a); if (c) return c; }
      if (Math.hypot(p.x - a.pos.x, p.z - a.pos.z) > 3 || Math.abs(p.y - a.pos.y) > 1.9) return { type: 'goto', x: p.x, y: p.y, z: p.z, near: 1.2, sprint };
      // A zombie nearby: keep still in the hiding spot and watch it.
      if (d.phase === 'play') {
        let zc = null, zd = 22;
        for (const x of g.actors.values()) if (x.alive && x.team === Z) { const dd = Math.hypot(x.pos.x - a.pos.x, x.pos.z - a.pos.z); if (dd < zd) { zd = dd; zc = x; } }
        if (zc) return { type: 'hold', look: { x: zc.pos.x, y: zc.pos.y + 1.4, z: zc.pos.z } };
      }
      const ph = (g.tickN + (a.data.seedT ??= Math.floor(Math.random() * 200))) % 90;
      if (ph < 60 && p !== g.map.parkour) return { type: 'wander', center: { x: p.x, y: p.y, z: p.z }, radius: 3.5 };
      return { type: 'hold', look: { x: a.pos.x + Math.sin(g.tickN / 25 + a.data.seedT) * 8, y: a.pos.y + 1.2 + Math.sin(g.tickN / 13) * 0.8, z: a.pos.z + Math.cos(g.tickN / 25 + a.data.seedT) * 8 } };
    };
    if (d.phase === 'prep' || a.team === S) {
      // Can't get there (stuck or no route): pick another spot right away.
      if (!a.data.post || bot.stuck > 2 || bot.unreachable) { bot.unreachable = null; newPost(); }
    }
    if (d.phase === 'prep') {
      // Get into position, then keep busy like a player: move spots a few
      // times, shuffle and look around (never stand frozen for 20 s).
      a.data.prepLen ??= (6 + Math.random() * 6) * TPS;
      if (g.tickN - (a.data.postT ?? 0) > a.data.prepLen) { a.data.prepLen = (6 + Math.random() * 6) * TPS; newPost(); }
      return atPost(true);
    }
    if (a.team === Z) {
      if (a.data.turnUntil) return { type: 'hold' };
      const t = this.zombieTarget(g, a, bot);
      if (!t) return { type: 'wander', radius: 40 };
      const dist = Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z);
      // Use the class ability now and then.
      if ((a.data.abReady ?? 0) <= g.tickN && Math.random() < 0.08) {
        const sees = bot.sees(t);
        const cls = a.data.zclass;
        const yaw = Math.atan2(-(t.pos.x - a.pos.x), -(t.pos.z - a.pos.z));
        if (cls === 'leaper' && sees && dist > 3 && dist < 9 && a.body.onGround) { a.yaw = yaw; this.ability(g, a, yaw); }
        else if (cls === 'runner' && dist < 18 && dist > 4) this.ability(g, a);
        else if (cls === 'tank' && sees && dist < 14 && a.hp < a.maxHp * 0.8) this.ability(g, a);
        else if (cls === 'lurker' && dist < 16 && dist > 5) this.ability(g, a);
      }
      const climb = parkourChase(g, a, t);
      if (climb) return climb;
      // Never stand around next to a survivor: if this zombie hasn't moved for
      // 2 seconds while its target is out of reach, drop the learned driver and
      // re-plan the chase for a few seconds.
      const st = (a.data.still ??= { x: a.pos.x, z: a.pos.z, t: g.tickN, until: 0 });
      if (Math.hypot(a.pos.x - st.x, a.pos.z - st.z) > 0.8) { st.x = a.pos.x; st.z = a.pos.z; st.t = g.tickN; }
      else if (g.tickN - st.t > 40 && dist > 2.6) { st.until = g.tickN + 80; st.t = g.tickN; if (bot) { bot.path = null; bot.repath = true; } }
      // The learned driver must make progress: if it hasn't got a block
      // closer to its target in 3 seconds, the scripted chase takes over a while.
      const lp = (a.data.lprog ??= { id: null, best: Infinity, t: g.tickN });
      if (lp.id !== t.id) { lp.id = t.id; lp.best = dist; lp.t = g.tickN; }
      else if (dist < lp.best - 1) { lp.best = dist; lp.t = g.tickN; }
      else if (a.brain?.lastGoal?.type === 'learned' && g.tickN - lp.t > 60 && dist > 2.4) { st.until = g.tickN + 100; lp.best = dist; lp.t = g.tickN; }
      const scripted = st.until > g.tickN;
      // Cut them off: run for where a fleeing survivor is heading, not where it is.
      const v = t.body.vel, sp = Math.hypot(v.x, v.z);
      if (dist > 9 && dist < 40 && sp > 0.12 && Math.abs(t.pos.y - a.pos.y) < 3 && bot.sees(t)) {
        const lead = Math.min(1.6, dist / 7.5) * 20;
        const lx = t.pos.x + v.x * lead, lz = t.pos.z + v.z * lead;
        if (g.world.solidAt(Math.floor(lx), Math.floor(t.pos.y - 0.5), Math.floor(lz))) return { type: 'goto', x: lx, y: t.pos.y, z: lz, near: 2, sprint: true };
      }
      // Close up and in plain view: the learned model drives (it moves and
      // aims like the people it learned from); the scripted fight otherwise.
      // (The learned model no longer drives zombies up close: the scripted
      // fight bites far more reliably.)
      // Weave on the way in when they've got a gun on us.
      return { type: 'fight', target: t, noRetreat: true, weave: true, zombie: true };
    }
    // Survivors: hold a post, shoot what they see, run from what gets close.
    if (a.data.hop) return { type: 'hold' };
    const t = bot.nearestEnemy(60);
    if (t) {
      const dist = Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z);
      const close = dist < 3.2 && Math.abs(t.pos.y - a.pos.y) < 2.5;
      // Stand and shoot (backing off) unless it's on top of us while reloading.
      if (bot.sees(t) && dist < 45 && !(close && a.reload > 0)) {
        bot.equipBest('gun');
        // Close up: move like the people the survivor model learned from
        // (strafe, back off, jump); aiming and shooting stay scripted.
        if (learnedOn() && dist < 16 && Math.abs(t.pos.y - a.pos.y) < 3 && !a.body.onLadder) {
          const out = aiAct(g, a, t, 'survivor');
          if (out) return { type: 'shoot', target: t, hold: true, home: a.data.post, move: out };
        }
        return { type: 'shoot', target: t, hold: true, home: a.data.post };
      }
      if (close || (dist < 10 && Math.abs(t.pos.y - a.pos.y) < 3)) return { type: 'flee', from: t };
    }
    // Move spots every 10-18 s (each bot on its own timer) like a real player.
    a.data.postLen ??= (10 + Math.random() * 8) * TPS;
    // ...but stay hidden while a zombie is around (unless it's coming straight here).
    const zNear = [...g.actors.values()].some((x) => x.alive && x.team === Z && Math.hypot(x.pos.x - a.pos.x, x.pos.z - a.pos.z) < 22);
    if (g.tickN - (a.data.postT ?? 0) > a.data.postLen && !zNear) { a.data.postLen = (10 + Math.random() * 8) * TPS; newPost(); }
    // Our spot got overrun while we were away from it: pick a safer one.
    const pp = a.data.post;
    if (pp && Math.hypot(pp.x - a.pos.x, pp.z - a.pos.z) > 3 && g.tickN - (a.data.postT ?? 0) > 60
      && [...g.actors.values()].some((x) => {
        if (!x.alive || x.team !== Z) return false;
        if (Math.hypot(x.pos.x - pp.x, x.pos.z - pp.z) < 8) return true;
        // A zombie close by on the way there: don't walk past it.
        const dz = Math.hypot(x.pos.x - a.pos.x, x.pos.z - a.pos.z), dp = Math.hypot(pp.x - a.pos.x, pp.z - a.pos.z);
        return dz < 12 && dz < dp && ((x.pos.x - a.pos.x) * (pp.x - a.pos.x) + (x.pos.z - a.pos.z) * (pp.z - a.pos.z)) / (dz * dp || 1) > 0.5;
      })) newPost();
    return atPost(false);
  },
};

// The parkour lookout: bots climb it block by block with real jump arcs
// (they can't time these jumps from the path search, so each hop is flown
// along a parabola from block to block - it looks and lands like a jump).
function onCourse(g, t) {
  const st = g.map?.pkSteps;
  if (!st || !t?.pos) return false;
  return t.pos.y >= st[1].y - 0.5 && st.some((q) => Math.hypot(q.x - t.pos.x, q.z - t.pos.z) < 3.2 && Math.abs(q.y - t.pos.y) < 2.5);
}
function hopTo(g, a, q) {
  const p = a.body.pos;
  let tx = q.x, tz = q.z, ty = q.y;
  // Bots are not perfect: some jumps fall short or overshoot and they drop
  // off the course (then walk back and try again), like players do.
  const miss = Math.random() < (a.team === Z ? 0.04 : 0.05);
  if (miss) {
    const ang = Math.random() * Math.PI * 2;
    tx += Math.cos(ang) * 1.15; tz += Math.sin(ang) * 1.15; ty += 0.15;
  } else { tx += (Math.random() - 0.5) * 0.35; tz += (Math.random() - 0.5) * 0.35; }
  a.data.hop = { fx: p.x, fy: p.y, fz: p.z, tx, ty, tz, t0: g.tickN, n: 10 + Math.floor(Math.random() * 3), miss };
  a.yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z));
}
function hopTick(g) {
  for (const a of g.actors.values()) {
    const h = a.data?.hop;
    if (!h) continue;
    if (!a.alive || !a.brain) { a.data.hop = null; continue; }
    const b = a.body, u = Math.min(1, (g.tickN - h.t0) / h.n);
    const x = h.fx + (h.tx - h.fx) * u, z = h.fz + (h.tz - h.fz) * u;
    const y = h.fy + (h.ty - h.fy) * u + 4 * 1.05 * u * (1 - u);
    b.vel.x = x - b.pos.x; b.vel.z = z - b.pos.z; b.vel.y = 0;
    b.pos.x = x; b.pos.y = y; b.pos.z = z;
    b.fallDistance = 0;
    b.onGround = u >= 1;
    if (u >= 1) {
      b.vel.x = h.miss ? (h.tx - h.fx) * 0.04 : 0; b.vel.z = h.miss ? (h.tz - h.fz) * 0.04 : 0;
      b.onGround = false;          // physics settles it (a missed jump just falls)
      a.data.hop = null; a.data.pkT = g.tickN + (h.miss ? 20 : 0);
    }
  }
}
// One step of climbing the course toward its top. Returns a goal, or null
// once on the platform (or if there's no course).
function climbCourse(g, a) {
  const st = g.map?.pkSteps;
  if (!st) return null;
  if (a.data.hop) return { type: 'hold' };
  let at = -1;
  for (let i = st.length - 1; i >= 0; i--) {
    const q = st[i];
    if (Math.hypot(q.x - a.pos.x, q.z - a.pos.z) < 1.3 && Math.abs(q.y - a.pos.y) < 0.7) { at = i; break; }
  }
  const next = at + 1;
  if (next >= st.length) return null;
  const q = st[next];
  if (next === 0) {
    // Walk up to the first block, then jump on.
    if (Math.hypot(q.x - a.pos.x, q.z - a.pos.z) < 2.4 && Math.abs(q.y - 1 - a.pos.y) < 1.2 && a.body.onGround) { hopTo(g, a, q); return { type: 'hold' }; }
    return { type: 'goto', x: q.x, y: q.y - 1, z: q.z, near: 1.5, sprint: true };
  }
  // A short beat between jumps, like a player lining up the next one.
  if (a.body.onGround && g.tickN - (a.data.pkT ?? 0) > (a.data.pkWait ??= 5 + Math.floor(Math.random() * 10))) { a.data.pkWait = null; hopTo(g, a, q); }
  return { type: 'hold' };
}
function parkourChase(g, a, t) {
  if (a.data.hop) return { type: 'hold' };
  if (!onCourse(g, t)) return null;
  return climbCourse(g, a);
}

// Bots on a ladder whose path goes up: face the wall and climb (the bot
// brain walks toward the node centre, which is the ladder cell itself).
function ladderAssist(g) {
  for (const a of g.actors.values()) {
    if (!a.brain || !a.alive || !humanish(a)) continue;
    const b = a.body, p = b.pos;
    const id = g.world.get(Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z));
    if (!BLOCKS[id]?.climbable) continue;
    const path = a.brain.path, n = path?.[a.brain.node];
    if (!n || !(n[1] > p.y - 0.3) || (n[3] !== 'climb' && n[3] !== 'up')) continue;
    if (b.vel.y < 0.2) b.vel.y = 0.2;
    const f = LADDER_FACINGS[id - B.LADDER];
    if (f && n[3] === 'climb') a.yaw = Math.atan2(f[0], f[2]);
  }
}

// Leap forward + up (runs on whoever simulates the body).
function pounce(a, yaw) {
  const v = a.body.vel;
  v.x = -Math.sin(yaw) * 0.85;
  v.z = -Math.cos(yaw) * 0.85;
  v.y = 0.62;
  a.body.onGround = false;
}
