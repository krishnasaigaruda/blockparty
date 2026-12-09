// HIDE & SEEK: one or two seekers wait locked in the map's seeker room while
// everyone else gets 30 seconds to hide. Hiders are props: they start as a
// common prop from the map, copy any prop they look at (right-click), cycle
// through the props around them (C) or pick one from the B menu. Standing
// still for 2.5 seconds (or locking with F) turns them into a real-looking,
// grid-snapped block that no longer turns with the mouse. X taunts: a silly
// sound that gives points, louder (more points) when a seeker is close.
// Seekers then have 4 minutes: three hits find a hider, and found hiders join
// the seekers. Every 60 seconds every hider glows for a few seconds. Hitting
// a real prop costs a seeker health and a point (at zero health they are
// dazed for a moment), so whacking every crate in sight is a bad plan. Last
// hiders standing when the clock runs out win.
//
// The maps live in ./maps/hideseek (picked by the seed, like Infection's):
// Lanternfall Estate plus smaller, denser builds made for prop hiding.
import * as THREE from 'three';
import { ICON } from '../ui/icons.js';
import { B, BLOCKS } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { esc, iconURL } from '../game/hud.js';
import { play } from '../engine/audio.js';
import { findSpot, nodeFloor } from '../game/nav.js';
import { TPS } from '../game/runtime.js';
import { mulberry32 } from '../engine/world/textures.js';
import { packData, unpackData } from '../game/migrate.js';   // host migration
import { lvlOf } from './rankguns.js';
import MAPS from './maps/hideseek/index.js';

const SX = 112, SY = 48, SZ = 112;
const SEEK = 0, HIDE = 4;                 // teams: red seekers, aqua hiders
const HIDE_T = 30 * TPS;
const SEEK_T = 240 * TPS;
const HINT_EVERY = 60 * TPS;
const HINT_SEC = 4;
const SOLID_T = Math.round(2.5 * TPS);
const HITS = 3;
const MAX_CHANGES = 3;    // disguise swaps a hider may make once the hunt is on (free while hiding)
const HIT_DMG = 7;                        // 20 hp: three hits find a hider
const WHACK_CD = 6;
const TAUNT_CD = 12 * TPS;
const TAUNTS = ['taunt_whistle', 'taunt_squeak', 'taunt_horn', 'taunt_giggle'];

// Props a hider can turn into: every facing of these blocks counts.
const PROP_BASES = [
  B.CRATE, B.CRATE_SMALL, B.BARREL, B.BOOKSHELF, B.PUMPKIN, B.MELON, B.HAY, B.LANTERN, B.LAMP, B.CRAFTING, B.FURNACE,
  B.TABLE, B.SHELF, B.ROPE_COIL, B.HEDGE, B.CHEST_SMALL, B.OAK_LOG, B.CHAIR,
  B.CRATE_DARK, B.CRATE_STEEL, B.CRATE_SUPPLY, B.CRATE_FRUIT, B.CRATE_RED, B.CRATE_RIBBED, B.BARREL_DARK, B.BASKET, B.SANDBAGS,
  B.DRUM_RED, B.DRUM_BLUE, B.DRUM_YELLOW, B.DRUM_GREEN, B.DRUM_GRAY, B.TRASH_CAN, B.BIN_GREEN, B.BIN_BLUE, B.MAILBOX_RED, B.MAILBOX_BLUE,
  B.PANTRY_SHELF, B.POT_RED, B.POT_YELLOW, B.POT_FERN, B.POT_CACTUS, B.POT_TREE, B.POT_TULIP, B.TABLE_LAMP, B.FLOOR_LAMP,
  B.COUNTER, B.COUNTER_SINK, B.OVEN, B.FRIDGE, B.FRIDGE_STEEL, B.MICROWAVE, B.TV_FLAT, B.TV_RETRO, B.DESK_COMPUTER, B.LAPTOP, B.GAME_CABINET,
  B.TRAFFIC_CONE, B.HYDRANT, B.PLANTER, B.ANVIL_BLOCK, B.WELL_BUCKET, B.METAL_BENCH,
  ...['OAK', 'DARK', 'CHERRY', 'ACACIA', 'MANGROVE', 'BAMBOO', 'PINE', 'WALNUT', 'ASHWOOD'].flatMap((k) => [B[`CHAIR_${k}`], B[`TABLE_${k}`], B[`STOOL_${k}`], B[`CUPBOARD_${k}`]]),
  ...['WHITE', 'LIGHT_GRAY', 'GRAY', 'BLACK', 'BROWN', 'RED', 'ORANGE', 'YELLOW', 'LIME', 'GREEN', 'CYAN', 'LIGHT_BLUE', 'BLUE', 'PURPLE', 'MAGENTA', 'PINK'].flatMap((c) => [B[`FLUFF_${c}`], B[`LAMP_${c}`], B[`SOFA_${c}`]]),
].filter((id) => id != null && BLOCKS[id]);
const PROPS = new Set();
for (const id of PROP_BASES) { PROPS.add(id); if (BLOCKS[id].facing >= 0) for (let f = 1; f < 4; f++) if (BLOCKS[id + f]?.variantOf === id) PROPS.add(id + f); }
const STARTERS = [B.CRATE, B.CRATE_SMALL, B.BARREL, B.HAY, B.PUMPKIN, B.BOOKSHELF];
const baseOf = (id) => (PROPS.has(id) ? BLOCKS[id].variantOf ?? id : id);
const propName = (id) => BLOCKS[id]?.name ?? 'Prop';
// Disguises unlock with your level: the starter props and the props the map
// is full of are always free (so everyone can blend in); the rest open up
// one by one from level 2 to 50. Bots can be anything.
const PROP_LEVEL = new Map(STARTERS.map((id) => [id, 1]));
{ const rest = PROP_BASES.filter((id) => !PROP_LEVEL.has(id)); rest.forEach((id, i) => PROP_LEVEL.set(id, 2 + Math.floor((i * 49) / rest.length))); }
const propLevel = (g, id) => { const b = baseOf(id); return (g.map?.palette ?? []).some((p) => baseOf(p) === b) ? 1 : PROP_LEVEL.get(b) ?? 1; };
const propOpen = (g, a, id) => !a?.human || propLevel(g, id) <= lvlOf(g, a);

const fmt = (ticks) => { const s = Math.max(0, Math.ceil(ticks / TPS)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const pickR = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Places to hide (host): open floor cells next to props, scored by how well a
// copy of that prop would blend in there.
function findNooks(w, map) {
  const out = [];
  const D = { hw: 0.4, h: 1, step: 0.6, jump: 1.2 };
  const C = map.cell, bd = map.bounds ?? { x0: 5, z0: 5, x1: SX - 6, z1: SZ - 6 };
  const inCell = (x, y, z) => x >= C.x0 - 1 && x <= C.x1 + 1 && z >= C.z0 - 1 && z <= C.z1 + 1 && Math.abs(y - C.y) < 3;
  for (let y = 2; y < SY - 6; y++) for (let z = bd.z0; z <= bd.z1; z++) for (let x = bd.x0; x <= bd.x1; x++) {
    const here = w.get(x, y, z);
    if (here !== B.AIR && here !== B.CARPET && BLOCKS[here].render !== 'cross') continue;
    if (here === B.COBWEB || inCell(x, y, z)) continue;
    const below = BLOCKS[w.get(x, y - 1, z)];
    if (!below.solid && here !== B.CARPET) continue;
    if (below.liquid) continue;
    if (BLOCKS[w.get(x, y + 1, z)].solid) continue;
    const s = nodeFloor(w, x, y, z, D);
    if (Number.isNaN(s) || Math.abs(s - y) > 0.1) continue;
    const count = new Map();
    let walls = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const id = w.get(x + dx, y, z + dz);
      if (PROPS.has(id)) count.set(id, (count.get(id) ?? 0) + 2);
      else if (BLOCKS[id].solid && BLOCKS[id].render !== 'shape') walls++;
    }
    if (!count.size) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dz && !dy) continue;
      const id = w.get(x + dx, y + dy, z + dz);
      if (count.has(id)) count.set(id, count.get(id) + 0.5);
    }
    let best = 0, bs = -1;
    for (const [id, n] of count) if (n > bs) { bs = n; best = id; }
    out.push({ x, y, z, prop: best, fit: bs + walls * 0.6 });
  }
  return out;
}

// Decoys: extra copies of the map's own props in believable places (against
// a wall or next to a matching prop), so a disguised hider isn't the only odd
// barrel or hay bale around. Seeded, so every machine builds the same ones.
function scatterDecoys(w, rand, map, n = 60) {
  const bd = map.bounds ?? { x0: 5, z0: 5, x1: SX - 6, z1: SZ - 6 }, C = map.cell;
  const freq = new Map();
  for (let y = 1; y < w.sy - 1; y++) for (let z = bd.z0; z <= bd.z1; z++) for (let x = bd.x0; x <= bd.x1; x++) {
    const id = w.get(x, y, z);
    if (PROPS.has(id)) freq.set(id, (freq.get(id) ?? 0) + 1);
  }
  const kinds = [...freq.entries()].filter(([, c]) => c >= 2);
  if (!kinds.length) return;
  const total = kinds.reduce((t, [, c]) => t + c, 0);
  const pickKind = () => { let r = rand() * total; for (const [id, c] of kinds) { if ((r -= c) <= 0) return id; } return kinds[0][0]; };
  const solid = (x, y, z) => BLOCKS[w.get(x, y, z)].solid;
  let placed = 0;
  for (let tries = 0; tries < n * 40 && placed < n; tries++) {
    const x = bd.x0 + Math.floor(rand() * (bd.x1 - bd.x0 + 1)), z = bd.z0 + Math.floor(rand() * (bd.z1 - bd.z0 + 1));
    if (C && x >= C.x0 - 1 && x <= C.x1 + 1 && z >= C.z0 - 1 && z <= C.z1 + 1) continue;
    // Any floor in this column: indoors (a ceiling within 8) or on the ground.
    const ys = [];
    for (let y = 2; y < w.sy - 3; y++) {
      if (w.get(x, y, z) !== B.AIR || w.get(x, y + 1, z) !== B.AIR || !solid(x, y - 1, z) || BLOCKS[w.get(x, y - 1, z)].liquid) continue;
      if (w.get(x, y - 1, z) === B.BARRIER) continue;
      let roofed = false;
      for (let k = 2; k <= 8 && !roofed; k++) if (w.get(x, y + k, z) !== B.AIR) roofed = true;
      if (roofed || y === 9) ys.push(y);
    }
    if (!ys.length) continue;
    const y = ys[Math.floor(rand() * ys.length)];
    let walls = 0, next = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const id = w.get(x + dx, y, z + dz);
      if (PROPS.has(id)) next = id;
      else if (BLOCKS[id].solid) walls++;
    }
    if (!next && walls === 0) continue;                    // never alone in the open
    if (walls >= 3) continue;                              // don't block a corridor end
    const sol = (dx, dz) => solid(x + dx, y, z + dz);
    if ((sol(1, 0) && sol(-1, 0)) || (sol(0, 1) && sol(0, -1))) continue;   // a doorway or corridor
    w.put(x, y, z, next && rand() < 0.6 ? next : pickKind());
    placed++;
  }
}

// How out of place a solid hider looks (bigger = easier to spot).
function oddness(w, a) {
  const x = Math.floor(a.body.pos.x), y = Math.round(a.body.pos.y), z = Math.floor(a.body.pos.z);
  const id = a.disguise;
  let same = 0, near = 0, walls = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const b = w.get(x + dx, y + dy, z + dz);
    if (baseOf(b) === baseOf(id)) same += Math.abs(dx) + Math.abs(dz) + Math.abs(dy) <= 1 ? 2 : 1;
    if (PROPS.has(b)) near++;
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (BLOCKS[w.get(x + dx, y, z + dz)].solid) walls++;
  let k = same >= 3 ? 0.45 : same >= 1 ? 0.75 : near >= 2 ? 1.3 : 2.2;
  if (walls === 0) k *= 1.35;
  if (walls >= 2) k *= 0.8;
  return k;
}

// ------------------------------------------------------------ visuals (every machine)

const EYE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M1.5 12C4.5 6.5 8 4.5 12 4.5s7.5 2 10.5 7.5C19.5 17.5 16 19.5 12 19.5S4.5 17.5 1.5 12z" fill="#fff" stroke="#0c0826" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="4.2" fill="#0c0826"/><circle cx="13.4" cy="10.6" r="1.4" fill="#fff"/></svg>';
const CUBE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l8.5 4.6v9.8L12 21.5l-8.5-4.6V7.1z" fill="#fff" stroke="#0c0826" stroke-width="2" stroke-linejoin="round"/><path d="M3.5 7.1L12 11.7l8.5-4.6M12 11.7v9.8" fill="none" stroke="#0c0826" stroke-width="2" stroke-linejoin="round"/></svg>';
const FOUND = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="#fff" stroke-width="3"/><path d="M15 15l6 6" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg>';

const CSS = `
.hs-vs .va { background: linear-gradient(#ff9a6a, #e0482a) !important; }
.hs-vs .vb { background: linear-gradient(#cf9bff, #7a3ad8) !important; }
.hs-vs .ico { width: 24px; height: 24px; }
.hs-blind { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(34,16,70,.95), rgba(8,5,20,.99)); color: #fff; }
.hs-blind.on { display: flex; }
.hs-blind .hs-eye { width: 76px; height: 76px; opacity: .9; }
.hs-blind .hs-eye svg { width: 100%; height: 100%; }
.hs-blind h2 { margin: 0; font-size: 40px; letter-spacing: 2px; color: #ff9a6a; -webkit-text-stroke: 4px #0c0826; paint-order: stroke fill; }
.hs-blind b { font-size: 72px; line-height: 1; color: #ffd23f; -webkit-text-stroke: 5px #0c0826; paint-order: stroke fill; }
.hs-blind p { margin: 0; font-size: 17px; color: #e8ddff; text-shadow: 0 2px 0 #0c0826; }
.hs-prompt { position: absolute; left: 50%; top: calc(50% + 30px); transform: translateX(-50%); display: none; padding: 5px 12px; border-radius: 10px;
  background: rgba(12,8,38,.78); border: 2px solid #0c0826; box-shadow: 0 3px 0 #0c0826; color: #fff; font-size: 14px; white-space: nowrap; pointer-events: none; }
.hs-prompt.on { display: block; }
.hs-prompt kbd { display: inline-block; padding: 0 6px; margin-right: 6px; border-radius: 5px; background: #ffd23f; color: #0c0826; font: inherit; font-weight: 800; }
.hs-prompt b { color: #cf9bff; }
.hs-keys { position: absolute; left: 50%; bottom: 128px; transform: translateX(-50%); display: none; gap: 6px; pointer-events: none; }
.hs-keys.on { display: flex; }
.hs-keys > div { display: flex; align-items: center; gap: 6px; padding: 4px 10px 4px 5px; border-radius: 10px; background: rgba(12,8,38,.72); border: 2px solid #0c0826; box-shadow: 0 3px 0 #0c0826; color: #fff; font-size: 13px; white-space: nowrap; }
.hs-keys kbd { display: inline-block; min-width: 18px; text-align: center; padding: 1px 5px; border-radius: 5px; background: #cf9bff; color: #0c0826; font: inherit; font-weight: 800; }
.hs-keys .off { opacity: .5; }
.hs-keys .lit kbd { background: #ffd23f; }
.hs-keys i { font-style: normal; color: #ffd23f; font-weight: 700; }
.hs-role { position: absolute; left: 50%; top: 108px; transform: translateX(-50%); display: none; padding: 3px 14px; border-radius: 999px; border: 2px solid #0c0826; box-shadow: 0 3px 0 #0c0826;
  color: #fff; font-size: 14px; font-weight: 800; letter-spacing: 1.5px; pointer-events: none; text-shadow: 0 2px 0 #0c0826; }
.hs-role.on { display: block; }
.hs-role.seek { background: linear-gradient(#ff9a6a, #e0482a); }
.hs-role.hide { background: linear-gradient(#cf9bff, #7a3ad8); }
`;

function ensureStyle() {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('hs-style');
  if (!el) { el = document.createElement('style'); el.id = 'hs-style'; document.head.appendChild(el); }
  el.textContent = CSS;
}

// Per-machine state: phase (from fx), glows, overlays, forced camera.
function view(g) {
  if (g.hsView) return g.hsView;
  const v = g.hsView = { phase: 'lobby', until: 0, glows: new Map(), glowMat: null, glowGeo: null, forced: false, blind: null, prompt: null, promptKey: '', partT: 0,
    keys: null, keysKey: '', role: null, roleKey: '', locked: false, tauntAt: 0 };
  g.frameHooks.push((dt) => frameView(g, dt));
  // Hider keys: C cycles the disguise, F locks in place, X taunts.
  const hiderKey = (fn) => (e) => {
    const me = g.me;
    if (!me || me.team !== HIDE || !me.alive || !me.disguise || (v.phase !== 'hide' && v.phase !== 'seek')) return false;
    if (!e.repeat) fn(me);
    return true;
  };
  const act = (kind, extra = {}) => {
    if (g.role === 'client') g.net?.send({ t: 'act', kind, ...extra });
    else g.mode.onAction(g, g.me, { kind, ...extra });
  };
  g.keyHooks?.set('KeyC', hiderKey((me) => { const id = g.mode.nextDisguise(g, me, v.cycleFrom); if (id) { v.cycleFrom = id; act('hs-dis', { id }); } }));
  g.keyHooks?.set('KeyF', hiderKey(() => act('hs-lock')));
  g.keyHooks?.set('KeyX', hiderKey(() => act('hs-taunt')));
  // Body size follows the disguise on every machine (hit boxes, movement).
  g.tickHooks.push(() => {
    for (const a of g.actors.values()) {
      if (a.kind === 'mob') continue;
      const hw = a.disguise ? 0.4 : 0.3, h = a.disguise ? 0.98 : 1.8;
      if (a.body.hw !== hw || a.body.h !== h) { a.body.hw = hw; a.body.h = h; }
    }
    // Clients don't get their own solid flag in snapshots: mirror the host's
    // rule so my own block stops turning with the mouse once it is solid.
    const me = g.me;
    if (g.role === 'client' && me) {
      const p = me.body.pos, an = v.anchor;
      if (v.locked && me.disguise) me.data.solid = true;
      else if (!me.disguise || !an || Math.hypot(p.x - an.x, p.z - an.z) > 0.14 || Math.abs(p.y - an.y) > 0.3) { v.anchor = { x: p.x, y: p.y, z: p.z }; v.still = 0; me.data.solid = false; }
      else if (++v.still >= SOLID_T && me.body.onGround) me.data.solid = true;
    }
  });
  // Seekers whacking the wrong block (host checks it).
  v.onDown = (e) => {
    if (e.button !== 0 || !g.input?.locked || g.ui || g.disposed) return;
    const me = g.me, t = g.target;
    if (!me?.alive || me.team !== SEEK || v.phase !== 'seek' || !t || g.aimActor || !PROPS.has(t.id)) return;
    if (g.role === 'client') g.net?.send({ t: 'act', kind: 'hs-whack', x: t.x, y: t.y, z: t.z });
    else g.mode.whack(g, me, t.x, t.y, t.z);
  };
  g.ctx?.canvas?.addEventListener('mousedown', v.onDown);
  return v;
}

function frameView(g, dt) {
  const v = g.hsView;
  if (!v || g.disposed) return;
  const me = g.me;
  const root = g.ctx?.root;
  // Hiders always see themselves from behind.
  const hider = me && me.team === HIDE && me.disguise && me.alive;
  if (hider && g.cam === 0) { g.cam = 1; v.forced = true; }
  else if (!hider && v.forced) { v.forced = false; if (g.cam === 1) g.cam = 0; }
  if (root) {
    // Blindfold for seekers while the hiders hide.
    if (!v.blind || !v.blind.isConnected) {
      v.blind = document.createElement('div'); v.blind.className = 'hs-blind';
      v.blind.innerHTML = `<div class="hs-eye">${EYE}</div><h2>YOU ARE A SEEKER</h2><b>30</b><p>The hiders are turning into props. Find every fake block when the door opens!</p>`;
      root.prepend(v.blind);           // under the rest of the HUD (and the pause menu)
    }
    const blind = me && me.team === SEEK && v.phase === 'hide' && g.state === 'playing';
    v.blind.classList.toggle('on', !!blind);
    if (blind) { const s = String(Math.max(0, Math.ceil((v.until - performance.now()) / 1000))); const b = v.blind.querySelector('b'); if (b.textContent !== s) b.textContent = s; }
    // "Right-click: become X" when a hider looks at a prop.
    if (!v.prompt || !v.prompt.isConnected) { v.prompt = document.createElement('div'); v.prompt.className = 'hs-prompt'; root.prepend(v.prompt); }
    const t = g.target;
    const show = hider && !g.ui && t && PROPS.has(t.id) && t.id !== me.disguise && (v.phase === 'hide' || v.phase === 'seek');
    const need = show && !propOpen(g, me, t.id) ? propLevel(g, t.id) : 0;
    const key = show ? `${t.id}:${need}` : '';
    if (key !== v.promptKey) { v.promptKey = key; v.prompt.innerHTML = !show ? '' : need ? `<b>${esc(propName(t.id))}</b> unlocks at <b>level ${need}</b>` : `<kbd>RIGHT-CLICK</kbd>become <b>${esc(propName(t.id))}</b>`; v.prompt.classList.toggle('on', !!show); }
    // Role pill and the controls bar (hider keys, seeker reminder).
    const live = g.state === 'playing' && (v.phase === 'hide' || v.phase === 'seek') && me && me.alive && !me.spectator;
    if (!v.role || !v.role.isConnected) { v.role = document.createElement('div'); v.role.className = 'hs-role'; root.prepend(v.role); }
    const rk = live ? (me.team === SEEK ? 'seek' : me.team === HIDE ? 'hide' : '') : '';
    if (rk !== v.roleKey) { v.roleKey = rk; v.role.className = `hs-role ${rk}${rk ? ' on' : ''}`; v.role.textContent = rk === 'seek' ? 'Seeker' : rk === 'hide' ? 'Hider' : ''; }
    if (!v.keys || !v.keys.isConnected) { v.keys = document.createElement('div'); v.keys.className = 'hs-keys'; root.prepend(v.keys); }
    let kk = '';
    if (live && !g.ui && hider) {
      const cd = Math.max(0, Math.ceil((v.tauntAt - performance.now()) / 1000));
      kk = `h${v.locked ? 1 : 0}${cd}${v.phase}`;
      if (kk !== v.keysKey) {
        v.keys.innerHTML = `<div><kbd>C</kbd><span>Next disguise</span></div>`
          + `<div class="${v.locked ? 'lit' : ''}"><kbd>F</kbd><span>${v.locked ? 'Unlock' : 'Lock in place'}</span></div>`
          + `<div class="${cd ? 'off' : 'lit'}"><kbd>X</kbd><span>Taunt</span>${cd ? `<i>${cd}</i>` : ''}</div>`
          + `<div><kbd>B</kbd><span>Disguises</span></div>`;
      }
    } else if (live && !g.ui && me.team === SEEK && v.phase === 'seek') {
      kk = 's';
      if (kk !== v.keysKey) v.keys.innerHTML = `<div><kbd>LMB</kbd><span>Hit suspicious props</span></div><div class="off"><span>Wrong guesses cost health</span></div>`;
    }
    if (kk !== v.keysKey) { v.keysKey = kk; v.keys.classList.toggle('on', !!kk); }
  }
  // Hint glows.
  if (v.glows.size) {
    const now = performance.now();
    if (!v.glowMat) {
      v.glowGeo = new THREE.BoxGeometry(1.16, 1.16, 1.16);
      v.glowMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      v.beamGeo = new THREE.BoxGeometry(0.34, 7, 0.34);
      v.beamGeo.translate(0, 4.6, 0);
      v.beamMat = new THREE.MeshBasicMaterial({ color: 0xffe68a, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    }
    v.glowMat.opacity = 0.5 + Math.sin(now / 80) * 0.25;
    v.beamMat.opacity = 0.32 + Math.sin(now / 80) * 0.12;
    v.partT += dt;
    const puff = v.partT > 0.18;
    if (puff) v.partT = 0;
    for (const [id, gl] of v.glows) {
      const a = g.actors.get(id), vw = g.views.get(id);
      if (!a || !vw || now > gl.until || !a.disguise || !a.alive) {
        gl.mesh?.parent?.remove(gl.mesh);
        v.glows.delete(id);
        continue;
      }
      if (!gl.mesh) {
        gl.mesh = new THREE.Group();
        const box = new THREE.Mesh(v.glowGeo, v.glowMat); box.position.y = 0.5; box.renderOrder = 7;
        const beam = new THREE.Mesh(v.beamGeo, v.beamMat); beam.renderOrder = 7;
        gl.mesh.add(box, beam);
      }
      if (gl.mesh.parent !== vw.group) vw.group.add(gl.mesh);
      if (puff) { const p = vw.group.position; g.particles?.burst(p.x, p.y + 1.2, p.z, [255, 225, 90], 6, { spread: 0.45, speed: 2.2, gravity: -4, size: 0.16 }); }
    }
  }
}

// ------------------------------------------------------------ helpers (host)

function players(g) { return [...g.actors.values()].filter((a) => a.kind !== 'mob'); }
function hidersAlive(g) { return players(g).filter((a) => a.team === HIDE && a.alive && !a.spectator); }
function seekers(g) { return players(g).filter((a) => a.team === SEEK && !a.spectator); }
const nameOf = (a) => esc(String(a.name).slice(0, 16));

function setHp(g, a, hp) {
  a.hp = Math.max(0, Math.min(a.maxHp, hp));
  if (a.human && a.peer) g.net?.send(a.peer, { t: 'me', hp: a.hp, max: a.maxHp });
}

function setSpeed(g, a, s) { a.speedMul = s; g.syncMe(a); }

function freeSpot(g, x, y, z) {
  const s = findSpot(g.world, x, y, z) ?? findSpot(g.world, x, y + 1, z, undefined, 6);
  return s ?? { x, y, z };
}

// ------------------------------------------------------------ the mode

export default {
  id: 'hideseek',
  name: 'Hide & Seek',
  world: { size: [SX, SY, SZ], sky: 'day', fog: [60, 170] },
  players: 12,
  minPlayers: 2,
  music: 'hideseek',
  lobbyTime: 15,
  rules: { build: false, pvp: true, fall: false, hunger: false, regen: false, respawn: 40, hpBar: true, armorSlots: false, lateJoin: true, voidY: -5, killBadge: true, showNames: true, dropOnDeath: false, totems: false },   // totems: being found is not a death

  maps: MAPS,

  generate(w, rand, ctx = {}) {
    const g = ctx.game;
    let seed = (ctx.seed ?? 0) >>> 0;
    let idx = seed % MAPS.length;
    let want = g?.opts?.map;
    // Map rotation: every map comes up once (in a shuffled order) before any
    // repeats. Kept per browser, so bot games don't get stuck on one map.
    if (!want && g && g.role !== 'client') {
      let order = [];
      try { order = JSON.parse(localStorage.getItem('bp-hs-order') || '[]').filter((id) => MAPS.some((m) => m.id === id)); } catch (e) { order = []; }
      if (!order.length) {
        order = MAPS.map((m) => m.id);
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        let last = null; try { last = localStorage.getItem('bp-hs-last'); } catch (e) { /* private mode */ }
        if (order[0] === last && order.length > 1) order.push(order.shift());
      }
      want = order.shift();
      try { localStorage.setItem('bp-hs-order', JSON.stringify(order)); } catch (e) { /* private mode */ }
    }
    if (want && g && g.role !== 'client') {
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
    if (g && g.role !== 'client') { try { localStorage.setItem('bp-hs-last', def.id); } catch (e) { /* private mode */ } }
    this.world.sky = def.sky ?? 'day';
    this.world.fog = def.fog ?? [60, 170];
    const map = def.build(w, rand);
    map.id = def.id;
    map.name = def.name;
    map.lobby ??= map.spawns[0];
    scatterDecoys(w, rand, map, def.decoys ?? 40);
    if (g && typeof document !== 'undefined') { ensureStyle(); view(g); }
    return map;
  },

  // Hiding spots and the map's prop palette (most common first). Host only.
  survey(g) {
    g.map.nooks = findNooks(g.world, g.map);
    const freq = new Map();
    for (const n of g.map.nooks) freq.set(n.prop, (freq.get(n.prop) ?? 0) + 1);
    g.map.palette = [...freq.entries()].sort((p, q) => q[1] - p[1]).map(([id]) => id);
  },

  setup(g) {
    const list = players(g);
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const nSeek = list.length >= 7 ? 2 : 1;
    this.survey(g);
    g.data = { phase: 'hide', t: HIDE_T, start: list.length, hiders0: Math.max(0, list.length - nSeek), called: new Set() };
    list.forEach((a, i) => {
      a.maxHp = 20; a.hp = 20; a.alive = true; a.spectator = false; a.hidden = false; a.score = 0; a.speedMul = 1;
      a.data.hs = null; a.data.solid = false; a.data.locked = false; a.data.hits = 0; a.data.changes = 0; a.data.tauntT = -TAUNT_CD; a.data.taunts = 0;
      if (i < nSeek) this.makeSeeker(g, a, true);
      else this.makeHider(g, a, i - nSeek);
    });
    for (const a of list) {
      if (!a.human) continue;
      if (a.team === SEEK) g.title(a, 'YOU ARE A SEEKER', 'Wait in the seeker room. Then find every fake prop!', 3.5, '#ff9a6a');
      else g.title(a, 'HIDE!', 'C or right-click to change prop · F to lock in place · X to taunt', 4, '#cf9bff');
    }
    g.action(null, `${nSeek > 1 ? 'Two seekers' : 'One seeker'} · ${list.length - nSeek} hiders · seekers released in 30 seconds`, 5);
    g.fxAll({ k: 'hs_phase', phase: 'hide', sec: HIDE_T / TPS });
  },

  makeSeeker(g, a, start = false) {
    const wasProp = !!a.disguise;
    a.team = SEEK;
    a.disguise = 0;
    if (a.data.locked) this.lock(g, a, false);
    if (wasProp && !start) {
      // Grow back to full size somewhere with headroom.
      a.body.hw = 0.3; a.body.h = 1.8;
      const sp = freeSpot(g, a.body.pos.x, a.body.pos.y, a.body.pos.z);
      g.teleport(a, sp.x, sp.y, sp.z);
    }
    a.data.solid = false; a.data.hs = null; a.data.dazed = 0; a.data.whackT = 0; a.data.joinT = 0;
    a.hp = a.maxHp;
    g.setInventory(a, [{ id: getItem('seeker_sword') ? 'seeker_sword' : 'iron_sword', count: 1 }]);
    const cs = g.map.cellSpawn;
    if (start) g.teleport(a, cs.x + (Math.random() - 0.5) * 1.5, cs.y, cs.z + (Math.random() - 0.5) * 1.5, cs.yaw ?? 0);
    g.updateActor(a); g.syncMe(a);
  },

  makeHider(g, a, i = 0) {
    a.team = HIDE;
    // Start as one of the map's most common props.
    const pal = (g.map.palette ?? []).slice(0, 6);
    a.disguise = pickR(pal.length ? pal : STARTERS);
    a.data.solid = false; a.data.locked = false; a.data.hits = 0; a.data.stillT = 0; a.data.anchor = null; a.data.hs = null; a.data.changes = 0;
    g.clearInventory(a);
    const sp = g.map.spawns[i % g.map.spawns.length];
    g.teleport(a, sp.x + (Math.random() - 0.5), sp.y, sp.z + (Math.random() - 0.5), Math.random() * 6.28);
    g.updateActor(a); g.syncMe(a);
  },

  // Host migration: g.data copies generically (minus the bots' big snapshot of
  // where props stood, which is rebuilt on demand); actor data (locks, taunt
  // timers, hits) travels with the actors. The hiding nooks (found once at the
  // start on the host only) are looked up again on the new host, and locked
  // hiders are pinned in place again.
  stateSkip: ['propSet'],
  saveState(g) { return { data: packData(g, this.stateSkip) }; },
  loadState(g, s) {
    unpackData(g, s?.data);
    if (!g.map.nooks) this.survey(g);
    for (const a of players(g)) {
      if (a.team === HIDE && a.data.locked && a.alive) { a.data.solid = true; setSpeed(g, a, 0); this.sendState(g, a); }
      else if (a.data.locked) a.data.locked = false;
    }
  },

  // Tell one player their lock / taunt state (drives the controls bar).
  sendState(g, a) {
    if (!a.human) return;
    const left = Math.max(0, TAUNT_CD - (g.tickN - (a.data.tauntT ?? -TAUNT_CD)));
    g.fxAll({ k: 'hs_state', id: a.id, locked: !!a.data.locked, taunt: left / TPS });
  },

  tick(g) {
    const d = g.data;
    if (!d || d.phase === 'over') return;
    d.t--;
    if (g.tickN % 100 === 0) g.fxAll({ k: 'hs_phase', phase: d.phase, sec: d.t / TPS });
    this.solidTick(g);
    if (d.phase === 'hide') {
      // Seekers stay in their room.
      const C = g.map.cell, cs = g.map.cellSpawn;
      for (const a of seekers(g)) {
        const p = a.body.pos;
        if (p.x < C.x0 + 0.2 || p.x > C.x1 + 0.8 || p.z < C.z0 + 0.2 || p.z > C.z1 + 0.8 || p.y > C.y + 2.5 || p.y < C.y - 1) g.teleport(a, cs.x, cs.y, cs.z);
      }
      const s = d.t / TPS;
      if (d.t % TPS === 0 && s > 0 && s <= 5) { g.sound('tick'); g.title(null, String(s), '', 0.9, '#ffd23f'); }
      if (d.t === 10 * TPS) g.fxAll({ k: 'callout', html: '<b>SEEKERS RELEASED IN 10 SECONDS</b> <i>find a spot!</i>' });
      if (d.t <= 0) this.release(g);
      this.checkWin(g);
      return;
    }
    // Seek.
    const el = SEEK_T - d.t;
    if (el > 0 && el % HINT_EVERY === 0 && d.t > 2 * TPS) this.hint(g);
    if (d.t === HINT_EVERY / 2 && d.t > 0) g.fxAll({ k: 'callout', html: '<b>30 SECONDS LEFT</b>' });
    // Seekers: slow health regen, dazed timer.
    for (const a of seekers(g)) {
      if (a.data.dazed > 0 && --a.data.dazed === 0) { setSpeed(g, a, 1); if (a.human) g.action(a, 'Back on your feet', 1.2); }
      if (a.data.joinT > 0 && --a.data.joinT === 0) { setSpeed(g, a, 1); if (a.human) g.action(a, 'Go and find them!', 1.2); }
      if (g.tickN % (3 * TPS) === 0 && a.hp < a.maxHp && g.tickN - (a.data.whackT ?? 0) > 4 * TPS) setHp(g, a, a.hp + 1);
    }
    for (const a of hidersAlive(g)) if (a.data.boostT > 0 && --a.data.boostT === 0 && !a.data.locked) setSpeed(g, a, 1);
    // Hiders score for staying hidden (a little more while solid).
    if (el % (10 * TPS) === 0) for (const a of hidersAlive(g)) a.score += a.data.solid ? 3 : 2;
    if (d.t <= 0) { this.finish(g, 'hiders'); return; }
    this.checkWin(g);
  },

  // Standing still for 2.5 s turns a hider into a solid, grid-snapped block.
  solidTick(g) {
    for (const a of hidersAlive(g)) {
      if (!a.disguise) continue;
      const p = a.body.pos, an = a.data.anchor;
      if (a.data.locked) {
        // Locked: stays solid until it is moved (a jump, a push) or unlocked.
        if (an && (Math.hypot(p.x - an.x, p.z - an.z) > 0.3 || Math.abs(p.y - an.y) > 0.4)) this.lock(g, a, false);
        else { a.data.solid = true; continue; }
      }
      if (!an || Math.hypot(p.x - an.x, p.z - an.z) > 0.14 || Math.abs(p.y - an.y) > 0.3) {
        a.data.anchor = { x: p.x, y: p.y, z: p.z };
        a.data.stillT = 0;
        if (a.data.solid) a.data.solid = false;
        continue;
      }
      if (a.data.solid) continue;
      const flat = Math.abs(p.y - Math.round(p.y)) < 0.08;
      if (++a.data.stillT >= SOLID_T && a.body.onGround && flat) {
        const x = Math.floor(p.x) + 0.5, z = Math.floor(p.z) + 0.5, y = Math.round(p.y);
        g.teleport(a, x, y, z);
        a.data.anchor = { x, y, z };
        a.data.solid = true;
        a.data.odd = oddness(g.world, a);
        if (a.human) g.action(a, `You are a solid <b>${esc(propName(a.disguise))}</b> · don't move`, 1.6);
      }
    }
  },

  release(g) {
    const d = g.data;
    d.phase = 'seek'; d.t = SEEK_T;
    for (const [x, y, z] of g.map.door) { g.world.set(x, y, z, B.AIR); g.broadcastBlock(x, y, z); }
    g.fxAll({ k: 'hs_phase', phase: 'seek', sec: SEEK_T / TPS });
    g.title(null, 'READY OR NOT!', 'The seekers are out · 4 minutes to find every hider', 2.6, '#ff9a6a');
    g.sound('roar');
    g.fxAll({ k: 'music', name: 'boss' });
    const rp = g.map.release;
    g.fxAll({ k: 'burst', x: rp.x, y: rp.y + 1, z: rp.z, rgb: [255, 200, 120], n: 30, o: { spread: 0.8, speed: 4 } });
  },

  // F: lock in place (instantly solid, can't be nudged by the mouse) or unlock.
  lock(g, a, on) {
    if (on) {
      const d = g.data;
      if (!d || (d.phase !== 'hide' && d.phase !== 'seek') || a.team !== HIDE || !a.alive || !a.disguise) return false;
      if (!a.body.onGround) { if (a.human) g.action(a, 'Land first, then lock', 1.2); return false; }
      const p = a.body.pos;
      const flat = Math.abs(p.y - Math.round(p.y)) < 0.08;
      const x = Math.floor(p.x) + 0.5, z = Math.floor(p.z) + 0.5, y = flat ? Math.round(p.y) : p.y;
      g.teleport(a, x, y, z);
      a.data.anchor = { x, y, z };
      a.data.locked = true; a.data.solid = true; a.data.stillT = SOLID_T;
      a.data.odd = oddness(g.world, a);
      setSpeed(g, a, 0);
      g.fxAll({ k: 'sound', name: 'click', at: { x, y, z }, r: 6 });
      if (a.human) g.action(a, `Locked as a <b>${esc(propName(a.disguise))}</b> · F to move again`, 1.6);
    } else {
      if (!a.data.locked) return false;
      a.data.locked = false; a.data.solid = false; a.data.stillT = 0; a.data.anchor = null;
      setSpeed(g, a, 1);
    }
    this.sendState(g, a);
    return true;
  },

  // X: taunt. A silly sound everyone nearby hears; points, more when a seeker is close.
  taunt(g, a) {
    const d = g.data;
    if (!d || d.phase !== 'seek' && d.phase !== 'hide' || a.team !== HIDE || !a.alive || !a.disguise) return false;
    if (g.tickN - (a.data.tauntT ?? -TAUNT_CD) < TAUNT_CD) return false;
    a.data.tauntT = g.tickN;
    a.data.taunts = (a.data.taunts ?? 0) + 1;
    const p = a.body.pos, at = { x: p.x, y: p.y + 0.5, z: p.z };
    let near = Infinity;
    for (const s of seekers(g)) if (s.alive) near = Math.min(near, Math.hypot(s.body.pos.x - p.x, s.body.pos.y - p.y, s.body.pos.z - p.z));
    // Taunting while the seekers are still locked up is worth little.
    const pts = d.phase === 'hide' ? 1 : near < 8 ? 8 : near < 16 ? 5 : 3;
    a.score += pts;
    g.fxAll({ k: 'hs_taunt', id: a.id, at, name: TAUNTS[Math.floor(Math.random() * TAUNTS.length)] });
    if (a.human) g.action(a, `Taunt! <b style="color:#ffd23f">+${pts}</b>${pts >= 5 ? ' · a seeker is close' : ''}`, 1.4);
    // Seeker bots that hear it go and look around there (roughly).
    if (d.phase === 'seek') for (const s of seekers(g)) {
      if (!s.brain) continue;
      const dd = Math.hypot(s.body.pos.x - p.x, s.body.pos.z - p.z);
      if (dd > 30) continue;
      const m = s.data.hs ??= this.seekMem();
      const err = dd / 6;
      m.hints.push({ x: p.x + (Math.random() - 0.5) * err, y: p.y, z: p.z + (Math.random() - 0.5) * err, t: g.tickN });
      m.hints = m.hints.slice(-4);
    }
    this.sendState(g, a);
    return true;
  },

  // C: the next prop to turn into. Props close by first (nearest first), then
  // the map's common props; `from` is where the last press got to.
  nextDisguise(g, a, from = 0) {
    const w = g.world, p = a.body.pos;
    const x0 = Math.floor(p.x), y0 = Math.floor(p.y + 0.2), z0 = Math.floor(p.z);
    const seen = new Map();
    for (let dy = -1; dy <= 2; dy++) for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const id = w.get(x0 + dx, y0 + dy, z0 + dz);
      if (!PROPS.has(id)) continue;
      const dist = Math.hypot(dx, dz) + Math.abs(dy);
      if (!seen.has(id) || seen.get(id) > dist) seen.set(id, dist);
    }
    const list = [...seen.entries()].sort((u, v) => u[1] - v[1]).map(([id]) => id).filter((id) => propOpen(g, a, id));
    for (const id of g.map.palette ?? []) if (list.length < 24 && !list.includes(id)) list.push(id);
    if (!list.length) return 0;
    const cur = list.indexOf(from || a.disguise);
    let next = list[(cur + 1) % list.length];
    if (next === a.disguise && list.length > 1) next = list[(cur + 2) % list.length];
    return next === a.disguise ? 0 : next;
  },

  hint(g) {
    const list = hidersAlive(g).filter((a) => a.disguise);
    if (!list.length) return;
    g.fxAll({ k: 'hs_glow', ids: list.map((a) => a.id), sec: HINT_SEC });
    for (const a of list) {
      a.data.glowT = g.tickN;
      g.fxAll({ k: 'sound', name: 'ding', at: { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z }, r: 30 });
      if (a.human) g.action(a, '<b style="color:#ffe14a">You are glowing!</b> Seekers can spot you for a few seconds', 2.5);
    }
    g.fxAll({ k: 'callout', html: '<b style="color:#ffe14a">HINT!</b> <i>every hider is glowing</i>' });
    // Seeker bots that see a glow (or are close enough to hear it) go and look.
    for (const s of seekers(g)) {
      if (!s.brain) continue;
      const m = s.data.hs ??= this.seekMem();
      for (const h of list) {
        const dd = Math.hypot(h.body.pos.x - s.body.pos.x, h.body.pos.z - s.body.pos.z);
        if (dd < 34 && s.brain.sees(h)) { if (!m.chase || Math.random() < 0.5) { m.chase = h.id; m.chaseT = g.tickN; } }
        else if (dd < 55) m.hints.push({ x: h.body.pos.x, y: h.body.pos.y, z: h.body.pos.z, t: g.tickN });
      }
      m.hints = m.hints.slice(-4);
    }
  },

  // A hider took its third hit: it joins the seekers.
  found(g, t, by) {
    const d = g.data;
    const at = { x: t.body.pos.x, y: t.body.pos.y, z: t.body.pos.z };
    const prop = t.disguise;
    t.data.solid = false;
    this.makeSeeker(g, t);
    t.hp = t.maxHp; t.invuln = 20;
    setHp(g, t, t.maxHp);
    if (by) { by.kills++; by.score += 10; by.brain?.say('kill'); if (by.human) g.action(by, `Found <b>${nameOf(t)}</b> hiding as a ${esc(propName(prop))}!`, 2.5); }
    t.brain?.say('death');
    g.killFeed(by ?? null, t, by ? FOUND : 'was found');
    g.fxAll({ k: 'burst', x: at.x, y: at.y + 0.6, z: at.z, rgb: [207, 155, 255], n: 30, o: { spread: 0.6, speed: 5 } });
    g.fxAll({ k: 'sound', name: 'kill', at, r: 30 });
    if (t.human) g.title(t, 'FOUND!', `${by ? `${nameOf(by)} found you` : 'You were found'} · now help seek!`, 3, '#ff6b5a');
    // Count to three before joining the hunt (no instant pile-ups next to the others).
    t.data.joinT = 3 * TPS;
    setSpeed(g, t, 0);
    const left = hidersAlive(g).length;
    if (left > 0 && left <= 3 && !d.called.has(left) && d.hiders0 > left) { d.called.add(left); g.fxAll({ k: 'callout', html: `<b>${left} HIDER${left > 1 ? 'S' : ''} LEFT</b>` }); }
    this.checkWin(g);
  },

  // Seeker hit a prop that was just a prop.
  whack(g, a, x, y, z) {
    const d = g.data;
    if (!d || d.phase !== 'seek' || a.team !== SEEK || !a.alive || (a.data.dazed ?? 0) > 0 || (a.data.joinT ?? 0) > 0) return;
    if (g.tickN - (a.data.whackT ?? -99) < WHACK_CD) return;
    const id = g.world.get(x, y, z);
    if (!PROPS.has(id)) return;
    if (Math.hypot(x + 0.5 - a.body.pos.x, z + 0.5 - a.body.pos.z) > 6) return;
    a.data.whackT = g.tickN;
    a.data.misses = (a.data.misses ?? 0) + 1;
    a.score = Math.max(0, a.score - 1);
    a.swing = 1;
    g.fxAll({ k: 'burst', x: x + 0.5, y: y + 0.6, z: z + 0.5, rgb: [200, 190, 170], n: 6, o: { spread: 0.3, speed: 1.5 } });
    if (a.hp - 1 <= 0.5) {
      a.data.dazed = 3 * TPS;
      setSpeed(g, a, 0.35);
      setHp(g, a, 10);
      g.fxAll({ k: 'sound', name: 'deny', at: { x, y, z }, r: 16 });
      if (a.human) g.title(a, 'DAZED', 'Too many wrong props! Slowed for 3 seconds', 2, '#ff6b5a');
      return;
    }
    setHp(g, a, a.hp - 1);
    if (a.human) g.action(a, `Just a ${esc(propName(id))} · <b style="color:#ff6b5a">-1 health</b>`, 1.2);
    g.fxAll({ k: 'sound', name: 'dig', at: { x, y, z }, r: 12 });
  },

  checkWin(g) {
    const d = g.data;
    if (!d || d.phase === 'over') return;
    if (d.start >= 2 && hidersAlive(g).length === 0) { this.finish(g, 'seekers'); return; }
    // Every seeker left: a hider takes over.
    if (!seekers(g).length) {
      const h = hidersAlive(g);
      if (h.length >= 2) { const a = pickR(h); this.makeSeeker(g, a); if (a.human) g.title(a, 'YOU ARE A SEEKER', 'The seeker left, so it is your turn', 3, '#ff9a6a'); }
    }
  },

  finish(g, side) {
    const d = g.data;
    if (d.phase === 'over') return;
    d.phase = 'over';
    g.fxAll({ k: 'hs_phase', phase: 'over', sec: 0 });
    const hid = hidersAlive(g);
    const seek = seekers(g);
    for (const a of hid) a.score += 25;
    const winners = side === 'hiders' ? hid : seek;
    for (const a of players(g)) if (a.human) g.tell(a, `${a.team === HIDE ? 'You stayed hidden!' : `${a.kills} hider${a.kills === 1 ? '' : 's'} found`} · score <b>${Math.round(a.score)}</b>`);
    g.end({
      winners,
      winTitle: side === 'hiders' ? 'YOU STAYED HIDDEN!' : 'ALL HIDERS FOUND!',
      loseTitle: side === 'hiders' ? 'HIDERS WIN' : 'SEEKERS WIN',
      text: side === 'hiders' ? `${hid.length} hider${hid.length === 1 ? '' : 's'} made it: ${hid.slice(0, 4).map((a) => a.name).join(', ')}` : 'Every fake block was found',
    });
  },

  isEnemy(g, a, b) {
    return g.data?.phase === 'seek' && a !== b && a.team === SEEK && b.team === HIDE && b.alive && !b.spectator;
  },

  onHit(g, a, t, dmg, o) {
    if (g.data?.phase !== 'seek' || a.team !== SEEK || t.team !== HIDE || !o.melee || (a.data.joinT ?? 0) > 0) return false;
    if (t.data.locked) this.lock(g, t, false);
    t.data.solid = false;
    t.data.anchor = null;
    t.data.stillT = 0;
    t.data.hitT = g.tickN;
    t.data.hits = (t.data.hits ?? 0) + 1;
    // A burst of speed to get away (and a fair chance to hide again).
    t.data.boostT = Math.round(2.5 * TPS);
    setSpeed(g, t, 1.4);
    if (t.human) g.action(t, `<b style="color:#ff6b5a">You were hit!</b> ${Math.max(0, HITS - t.data.hits)} hit${HITS - t.data.hits === 1 ? '' : 's'} left · run!`, 1.8);
    return HIT_DMG;
  },

  onDamage(g, t, dmg, cause, by) {
    if (cause === 'void') return dmg;
    if (t.team === HIDE && by && by.team === SEEK) {
      if (t.hp - dmg <= 0.01) { this.found(g, t, by); return 0; }
      return dmg;
    }
    return 0;
  },

  onDeath(g, t) {
    // Only the void kills (shouldn't happen inside the hedge): come back.
    return { respawn: 20 };
  },

  spawnPoint(g, a) {
    if (a.team === SEEK && g.data?.phase === 'hide') return g.map.cellSpawn;
    const sp = pickR(g.map.spawns);
    return { ...sp, yaw: Math.random() * 6.28 };
  },

  onRespawn(g, a) {
    if (a.team === HIDE) { a.data.solid = false; a.data.anchor = null; g.updateActor(a); }
  },

  onJoin(g, a) {
    const d = g.data;
    if (!d || d.phase === 'over') return;
    a.maxHp = 20; a.hp = 20; a.score = 0;
    a.data.tauntT = -TAUNT_CD; a.data.locked = false;
    if (d.phase === 'hide') { this.makeHider(g, a, Math.floor(Math.random() * 12)); d.hiders0++; if (a.human) g.title(a, 'HIDE!', 'C or right-click to change prop · F to lock in place · X to taunt', 3, '#cf9bff'); }
    else {
      this.makeSeeker(g, a);
      const rp = g.map.release;
      const sp = freeSpot(g, rp.x, rp.y, rp.z);
      g.teleport(a, sp.x, sp.y, sp.z);
      if (a.human) g.title(a, 'YOU ARE A SEEKER', 'The hunt is on · find the fake blocks', 3, '#ff9a6a');
    }
    d.start++;
  },

  onLeave(g) { if (g.data && g.data.phase !== 'over') this.checkWin(g); },

  joinSpawn(g) { return g.map.lobby; },

  // Right-click a prop to become it (hiders).
  onInteract(g, a, hit) {
    const v = g.hsView;
    if (!hit || !PROPS.has(hit.id) || a.team !== HIDE || !a.alive || !a.disguise) return false;
    if (v && v.phase !== 'hide' && v.phase !== 'seek') return false;
    if (hit.id === a.disguise) return true;
    if (g.role === 'client') {
      g.net?.send({ t: 'act', kind: 'hs-dis', id: hit.id, x: hit.x, y: hit.y, z: hit.z });
      g.playFx({ k: 'sound', name: 'pop' });
    } else this.disguise(g, a, hit.id, hit);
    return true;
  },

  disguise(g, a, id, at = null) {
    const d = g.data;
    if (!d || (d.phase !== 'hide' && d.phase !== 'seek') || a.team !== HIDE || !a.alive || !PROPS.has(id)) return false;
    if (!propOpen(g, a, id)) { if (a.human) g.action(a, `Reach <b>level ${propLevel(g, id)}</b> to become a <b>${esc(propName(id))}</b>`, 1.8); return false; }
    if (at && Math.hypot(at.x + 0.5 - a.body.pos.x, at.y + 0.5 - (a.body.pos.y + 0.8), at.z + 0.5 - a.body.pos.z) > 7) return false;
    if (a.disguise === id) return true;
    // Free while hiding; only 3 changes once the hunt is on.
    a.data.changes ??= 0;
    const free = d.phase === 'hide';
    if (!free && a.data.changes >= MAX_CHANGES) { if (a.human) g.action(a, '<b>No disguise changes left</b> this round', 1.6); return false; }
    if (!free) a.data.changes++;
    a.disguise = id;
    if (a.data.locked) a.data.odd = oddness(g.world, a);      // stays locked, just looks different
    else { a.data.solid = false; a.data.anchor = null; a.data.stillT = 0; }
    g.updateActor(a);
    const p = a.body.pos;
    g.fxAll({ k: 'burst', x: p.x, y: p.y + 0.5, z: p.z, rgb: [207, 155, 255], n: 14, o: { spread: 0.45, speed: 2.5 } });
    g.fxAll({ k: 'sound', name: 'pop', at: { x: p.x, y: p.y, z: p.z }, r: 10 });
    if (a.human) g.action(a, free ? `You are now a <b>${esc(propName(id))}</b> · free changes while hiding` : `You are now a <b>${esc(propName(id))}</b> · ${MAX_CHANGES - a.data.changes} change${MAX_CHANGES - a.data.changes === 1 ? '' : 's'} left`, 1.8);
    return true;
  },

  onAction(g, a, m) {
    if (m.kind === 'hs-dis') this.disguise(g, a, m.id | 0, Number.isFinite(m.x) ? { x: m.x, y: m.y, z: m.z } : null);
    else if (m.kind === 'hs-whack') this.whack(g, a, m.x | 0, m.y | 0, m.z | 0);
    else if (m.kind === 'hs-lock') this.lock(g, a, !a.data.locked);
    else if (m.kind === 'hs-taunt') this.taunt(g, a);
  },

  onFx(g, fx) {
    const v = view(g);
    if (fx.k === 'hs_phase') { v.phase = fx.phase; v.until = performance.now() + (fx.sec ?? 0) * 1000; }
    else if (fx.k === 'hs_state') { if (fx.id === g.myId) { v.locked = !!fx.locked; v.tauntAt = performance.now() + (fx.taunt ?? 0) * 1000; } }
    else if (fx.k === 'hs_taunt') {
      const at = fx.at, me = g.me;
      if (!at || !g.near(at, 36)) return;
      play(fx.name);
      g.particles?.burst(at.x, at.y + 0.8, at.z, [255, 225, 90], 8, { spread: 0.35, speed: 2.4, gravity: -3, size: 0.14 });
      // Seekers get told roughly where it came from.
      if (me && me.team === SEEK && fx.id !== me.id && v.phase === 'seek') {
        const dx = at.x - me.body.pos.x, dz = at.z - me.body.pos.z;
        const rel = angleDiff(yawTo(dx, dz), me.yaw);
        const where = Math.abs(rel) < 0.8 ? 'ahead of you' : Math.abs(rel) > 2.35 ? 'behind you' : rel > 0 ? 'to your left' : 'to your right';
        g.hud?.showAction?.(`A hider taunted ${where}`, 1.6);
      }
    }
    else if (fx.k === 'hs_glow') { const until = performance.now() + (fx.sec ?? HINT_SEC) * 1000; for (const id of fx.ids ?? []) { const gl = v.glows.get(id); if (gl) gl.until = until; else v.glows.set(id, { until, mesh: null }); } }
  },

  dispose(g) {
    const v = g.hsView;
    if (!v) return;
    g.ctx?.canvas?.removeEventListener('mousedown', v.onDown);
    for (const gl of v.glows.values()) gl.mesh?.parent?.remove(gl.mesh);
    v.glowGeo?.dispose(); v.glowMat?.dispose(); v.beamGeo?.dispose(); v.beamMat?.dispose();
    v.blind?.remove(); v.prompt?.remove(); v.keys?.remove(); v.role?.remove();
    for (const k of ['KeyC', 'KeyF', 'KeyX']) g.keyHooks?.delete(k);
    g.hsView = null;
  },

  // ---------------------------------------------------------------- B menu: pick a disguise

  shop(g, a) {
    const free = [...new Set([...STARTERS, ...(g.map.palette ?? [])].map(baseOf))].filter((id) => PROPS.has(id)).slice(0, 30);
    const more = PROP_BASES.filter((id) => !free.includes(id)).sort((u, v) => propLevel(g, u) - propLevel(g, v));
    const list = [...free, ...more];
    const hider = a?.team === HIDE && a.alive;
    const locked = !!(a?.data?.locked || (a === g.me && g.hsView?.locked));
    return {
      tabs: [{
        id: 'disguise', title: 'Disguise',
        items: list.map((id) => ({
          id: String(id), name: propName(id), icon: iconURL(`block:${id}`), rarity: propLevel(g, id) >= 35 ? 'epic' : propLevel(g, id) >= 12 || id === B.CHEST_SMALL || id === B.LANTERN ? 'rare' : 'common', level: propLevel(g, id),
          owned: true, selected: hider && baseOf(a.disguise) === id, verb: 'BECOME', doneText: 'CURRENT',
          desc: hider ? 'Turn into this prop right now. Hide next to real ones so you blend in.' : 'Only hiders can wear a disguise.',
        })),
      }, {
        id: 'moves', title: 'Lock & Taunt',
        items: [
          { id: 'lock', name: locked ? 'Unlock' : 'Lock in place', icon: iconURL(`block:${B.CHEST_SMALL}`), rarity: 'common', level: 1, owned: true, selected: false, verb: locked ? 'UNLOCK' : 'LOCK', doneText: '',
            desc: 'Snap to the grid as a solid prop that no longer turns with the mouse. Key: F.' },
          { id: 'taunt', name: 'Taunt', icon: iconURL(`block:${B.LAMP_YELLOW ?? B.LAMP}`), rarity: 'rare', level: 1, owned: true, selected: false, verb: 'TAUNT', doneText: '',
            desc: 'Make a silly sound for points: more when a seeker is close. Every 12 seconds. Key: X.' },
        ],
      }],
      select: (gg, aa, tab, id) => {
        const G = gg ?? g, me = aa ?? G.me;
        if (tab === 'moves' && me?.team === HIDE) {
          const kind = id === 'lock' ? 'hs-lock' : id === 'taunt' ? 'hs-taunt' : null;
          if (!kind) return false;
          if (G.role === 'client') { G.net?.send({ t: 'act', kind }); return true; }
          this.onAction(G, me, { kind });
          return true;
        }
        const bid = Number(id);
        if (tab !== 'disguise' || !PROPS.has(bid) || me.team !== HIDE) return false;
        if (G.role === 'client') { G.net?.send({ t: 'act', kind: 'hs-dis', id: bid }); return true; }
        return this.disguise(G, me, bid);
      },
    };
  },

  // ---------------------------------------------------------------- HUD

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const hid = hidersAlive(g).length, sk = seekers(g).length;
    const secs = Math.max(0, Math.ceil(d.t / TPS));
    const time = d.phase === 'hide' ? `${ICON.timer}${secs}` : fmt(d.t);
    const objective = `<div class="vs hs-vs"><div class="va">${EYE}${sk}</div><div class="vt">${time}</div><div class="vb">${CUBE}${hid}</div></div>`;
    const el = SEEK_T - d.t;
    const toHint = d.phase === 'seek' ? HINT_EVERY - (el % HINT_EVERY) : 0;
    let boss = null;
    if (a.team === HIDE && a.alive && d.phase === 'hide') {
      boss = { name: `HIDE! SEEKERS RELEASED IN ${secs}s`, frac: d.t / HIDE_T };
    } else if (a.team === HIDE && a.alive) {
      boss = a.data.locked ? { name: `LOCKED AS ${String(propName(a.disguise)).toUpperCase()} · F TO MOVE`, frac: 1 }
        : a.data.solid ? { name: `SOLID ${String(propName(a.disguise)).toUpperCase()} · STAY STILL`, frac: 1 }
        : { name: 'HOLD STILL OR PRESS F TO GO SOLID', frac: Math.min(1, (a.data.stillT ?? 0) / SOLID_T) };
    } else if (a.team === SEEK && d.phase === 'seek') {
      boss = (a.data.dazed ?? 0) > 0 ? { name: 'DAZED', frac: a.data.dazed / (3 * TPS) } : { name: `HINT GLOW IN ${fmt(toHint)}`, frac: 1 - toHint / HINT_EVERY };
    }
    const top = players(g).filter((x) => x.team === SEEK && x.kills > 0).sort((p, q) => q.kills - p.kills).slice(0, 4);
    const rows = [
      `Role <b style="color:${a.team === SEEK ? '#ff9a6a' : '#cf9bff'}">${a.team === SEEK ? 'Seeker' : 'Hider'}</b>`,
      a.team === HIDE ? `Disguise <b>${esc(propName(a.disguise))}</b>` : `Found <b>${a.kills}</b>`,
      a.team === HIDE ? `Hits left <b>${Math.max(0, HITS - (a.data.hits ?? 0))}</b>` : `Health <b>${Math.ceil(a.hp)}</b>`,
      ...(a.team === HIDE ? [d.phase === 'hide' ? 'Changes <b>free</b>' : `Changes left <b>${Math.max(0, MAX_CHANGES - (a.data.changes ?? 0))}</b>`] : [`Wrong hits <b>${a.data.misses ?? 0}</b>`]),
      `Score <b>${Math.round(a.score)}</b>`,
      `Hiders left <b>${hid} / ${d.hiders0}</b>`,
      d.phase === 'seek' ? `Next hint <b>${fmt(toHint)}</b>` : `Hunt starts <b>${secs}s</b>`,
      ...top.map((x) => `<span${x === a ? ' class="me"' : ''} style="color:#ff9a6a">${nameOf(x)}</span><b>${x.kills}</b>`),
    ];
    return { objective, boss, board: { title: String(g.map.name ?? 'Hide & Seek').toUpperCase(), rows } };
  },

  // ---------------------------------------------------------------- bots

  seekMem() { return { visited: new Map(), room: null, searchUntil: 0, chase: null, chaseT: 0, hints: [], probe: null, probeT: 0, probed: new Set() }; },

  botThink(g, a, bot) {
    const d = g.data;
    if (!d || d.phase === 'over') return { type: 'hold' };
    return a.team === SEEK ? this.seekerBot(g, a, bot, d) : this.hiderBot(g, a, bot, d);
  },

  hiderBot(g, a, bot, d) {
    const m = a.data.hs ??= { spot: null, run: false, decided: 0, relocate: 0, tries: 0 };
    const p = a.body.pos;
    const near = seekers(g).map((s) => ({ s, d: Math.hypot(s.body.pos.x - p.x, s.body.pos.z - p.z), dy: Math.abs(s.body.pos.y - p.y) })).sort((u, v) => u.d - v.d)[0];
    const smart = bot.d.smart ?? 0.7;
    if (d.phase === 'seek') {
      // Just got hit: run for it (good bots always do).
      if (a.data.hitT && g.tickN - a.data.hitT < 4 && !m.run) { m.spot = this.pickSpot(g, a, near?.s, 16); m.run = true; m.tries = 0; }
      // A seeker is right next to us and looking our way: bluff or bolt.
      if (near && near.d < 3.6 && near.dy < 2 && !m.run && g.tickN > m.decided) {
        m.decided = g.tickN + 30;
        const watching = Math.abs(angleDiff(yawTo(p.x - near.s.body.pos.x, p.z - near.s.body.pos.z), near.s.yaw)) < 0.6;
        const odd = a.data.odd ?? 1.5;
        // Good hiders hold their nerve when they blend in (moving gives them away).
        const nerve = a.data.locked ? (odd > 1.2 ? 0.3 : 0.03) : odd > 1.2 ? 0.55 : 0.12;
        const bolt = watching && Math.random() < nerve * (1.2 - smart * 0.6) + (a.data.solid ? 0 : 0.3);
        if (bolt) { m.spot = this.pickSpot(g, a, near.s, 14); m.run = true; m.tries = 0; }
      }
      // Seen glowing: maybe move.
      if (a.data.glowT && g.tickN - a.data.glowT === 70 && near && near.d < 26 && near.s.brain?.sees?.(a) !== false && Math.random() < 0.35 + smart * 0.2) { m.spot = this.pickSpot(g, a, near.s, 14); m.run = true; m.tries = 0; }
      // Last 25 seconds: nobody moves unless they must.
      if (d.t < 25 * TPS && !m.run && m.spot && a.data.solid) return { type: 'hold' };
    }
    if (!m.spot) m.spot = this.pickSpot(g, a, near?.s ?? null, d.phase === 'hide' ? 0 : 10);
    const s = m.spot;
    if (!s) return { type: 'wander', radius: 8 };
    const dd = Math.hypot(s.x + 0.5 - p.x, s.z + 0.5 - p.z);
    if (dd > 0.34 || Math.abs(s.y - p.y) > 0.7) {
      if (a.data.locked) this.lock(g, a, false);
      m.lockAt = null;
      if (bot.stuck > 6 || (bot.unreachable && g.tickN - bot.unreachable.t < 5)) { bot.stuck = 0; bot.unreachable = null; if (++m.tries > 4) m.tries = 0; m.spot = this.pickSpot(g, a, near?.s ?? null, 0); return { type: 'hold' }; }
      // Pick up the disguise of the spot when passing a real one close by.
      if (dd < 3 && a.disguise !== s.prop) this.disguise(g, a, s.prop);
      return { type: 'goto', x: s.x + 0.5, y: s.y, z: s.z + 0.5, near: 0.25, sprint: m.run || d.phase === 'hide' || dd > 12 };
    }
    m.run = false;
    if (a.disguise !== s.prop) this.disguise(g, a, s.prop);
    // Settle in: lock after a moment (no wobble), then taunt now and then when it feels safe.
    if (!a.data.locked && a.body.onGround) {
      m.lockAt ??= g.tickN + 8 + Math.floor(Math.random() * 30);
      if (g.tickN >= m.lockAt && this.lock(g, a, true)) m.lockAt = null;
    }
    if (d.phase === 'seek' && g.tickN - (a.data.tauntT ?? -TAUNT_CD) >= TAUNT_CD) {
      const dist = near ? near.d : 99;
      const rate = dist > 18 ? 0.0025 : dist > 10 ? 0.001 * (0.3 + smart * 0.6) : 0;
      if (Math.random() < rate) this.taunt(g, a);
    }
    return { type: 'hold' };
  },

  // A hiding spot: blends in, unclaimed, away from seekers (and reachable soon).
  pickSpot(g, a, threat, minFrom = 0) {
    const nooks = g.map.nooks ?? [];
    if (!nooks.length) return null;
    const p = a.body.pos;
    const claimed = [];
    for (const o of g.actors.values()) if (o !== a && o.team === HIDE && o.data.hs?.spot) claimed.push(o.data.hs.spot);
    const smart = a.brain?.d?.smart ?? 0.7;
    const sk = seekers(g);
    let best = null, bs = -Infinity;
    for (let i = 0; i < 160; i++) {
      const n = nooks[Math.floor(Math.random() * nooks.length)];
      const dist = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 2;
      if (dist > (g.data?.phase === 'hide' ? 75 : 40)) continue;
      if (claimed.some((c) => Math.abs(c.x - n.x) + Math.abs(c.z - n.z) < 3 && Math.abs(c.y - n.y) < 2)) continue;
      let s = Math.min(n.fit, 7) * (0.5 + smart) - dist * 0.04 + Math.random() * 4;
      // Spread out: a find next door shouldn't give the others away.
      for (const c of claimed) { const e = Math.hypot(c.x - n.x, c.z - n.z) + Math.abs(c.y - n.y) * 2; if (e < 12) s -= (12 - e) / 1.2; }
      for (const k of sk) {
        const e = Math.hypot(k.body.pos.x - n.x, k.body.pos.z - n.z);
        if (e < minFrom) s -= 20;
        else s += Math.min(e, 40) * 0.05;
      }
      if (threat) {
        // Don't run past the seeker to get there.
        const tx = threat.body.pos.x - p.x, tz = threat.body.pos.z - p.z, nx = n.x - p.x, nz = n.z - p.z;
        if ((tx * nx + tz * nz) / ((Math.hypot(tx, tz) || 1) * (Math.hypot(nx, nz) || 1)) > 0.5) s -= 10;
      }
      if (s > bs) { bs = s; best = n; }
    }
    return best;
  },

  seekerBot(g, a, bot, d) {
    const m = a.data.hs ??= this.seekMem();
    const p = a.body.pos;
    d.propSet ??= propSnapshot(g);   // taken at the start, before hiders settle
    if (d.phase === 'hide') { const rp = g.map.release; return { type: 'hold', look: { x: rp.x + Math.sin(g.tickN * 0.01 + bot.slot) * 3, y: rp.y + 1, z: rp.z } }; }
    if ((a.data.joinT ?? 0) > 0) return { type: 'hold' };
    if ((a.data.dazed ?? 0) > 0) return { type: 'wander', center: { x: p.x, y: p.y, z: p.z }, radius: 3 };
    if ((g.tickN + bot.slot) % 6 === 0) this.scan(g, a, bot, m);
    // Chase what we spotted.
    if (m.chase) {
      const t = g.actors.get(m.chase);
      if (!t || t.team !== HIDE || !t.alive) m.chase = null;
      else if (bot.stuck > 8) { m.giveUp = { id: t.id, until: g.tickN + 15 * TPS }; m.chase = null; bot.stuck = 0; }   // can't get there
      else {
        // Still in view (a disguised hider counts too)? keep after it.
        const e = bot.eye(), tp = t.body.pos, ddx = tp.x - e.x, ddy = tp.y + 0.5 - e.y, ddz = tp.z - e.z, dd = Math.hypot(ddx, ddy, ddz);
        const hit = dd < 24 ? g.world.raycast(e.x, e.y, e.z, ddx / dd, ddy / dd, ddz / dd, dd) : { dist: 0 };
        if ((bot.sees(t) || !hit || hit.dist > dd - 0.9) && dd < 24) { m.chaseT = g.tickN; bot.remember(t, true); }
        if (g.tickN - m.chaseT > 120) m.chase = null;
        else return { type: 'fight', target: t, noRetreat: true, noGun: true };
      }
    }
    // Look around like a person: a prop that wasn't part of the map at the
    // start stands out (more so on ice / water or when it moves).
    if ((g.tickN + bot.slot) % 10 === 0 && !m.chase && !m.probe) {
      const set = d.propSet ??= propSnapshot(g);
      const e = bot.eye();
      for (const h of hidersAlive(g)) {
        if (!h.disguise || m.giveUp?.id === h.id && g.tickN < m.giveUp.until) continue;
        const hp = h.body.pos, dx = hp.x - e.x, dy = hp.y + 0.5 - e.y, dz = hp.z - e.z, dist = Math.hypot(dx, dy, dz);
        if (dist > 16) continue;
        const hit = g.world.raycast(e.x, e.y, e.z, dx / dist, dy / dist, dz / dist, dist);
        if (hit && hit.dist < dist - 0.9) continue;                        // behind a wall
        const fx = Math.floor(hp.x), fy = Math.round(hp.y), fz = Math.floor(hp.z);
        const native = set.has(`${fx},${fy},${fz}`);
        const below = BLOCKS[g.world.get(fx, fy - 1, fz)];
        const odd = native ? 0.12 : 1;
        const weird = (below?.slip ?? 0.6) > 0.7 || below?.liquid || !below?.solid ? 2.2 : 1;
        const moving = Math.hypot(h.body.vel.x, h.body.vel.z) > 0.02 ? 3 : 1;
        const smart = bot.d?.smart ?? 0.7;
        // A still, solid prop is much harder to pick out than one that moves.
        const still = h.data.solid ? (h.data.locked ? 0.1 : 0.18) : 1;
        if (Math.random() < smart * 0.3 * (1 - dist / 18) * odd * weird * moving * still) { m.chase = h.id; m.chaseT = g.tickN; m.seen = g.tickN; bot.lookAt(fx + 0.5, fy + 0.5, fz + 0.5); break; }
      }
    }
    // Poke a suspicious prop now and then (sometimes it is just a prop).
    if (m.probe) {
      const pr = m.probe;
      if (g.tickN - pr.t > 14) {
        m.probe = null;
        const h = hidersAlive(g).find((x) => Math.floor(x.body.pos.x) === pr.x && Math.floor(x.body.pos.z) === pr.z && Math.abs(Math.round(x.body.pos.y) - pr.y) < 1);
        if (h) { m.chase = h.id; m.chaseT = g.tickN; }
        else if (g.world.get(pr.x, pr.y, pr.z) !== B.AIR) this.whack(g, a, pr.x, pr.y, pr.z);
      } else return { type: 'hold', look: { x: pr.x + 0.5, y: pr.y + 0.5, z: pr.z + 0.5 } };
    }
    if (g.tickN > m.probeT && a.hp > 6) {
      m.probeT = g.tickN + 50 + Math.floor(Math.random() * 90);
      const pr = this.findProbe(g, a, bot, m);
      if (pr) { m.probe = { ...pr, t: g.tickN }; return { type: 'hold', look: { x: pr.x + 0.5, y: pr.y + 0.5, z: pr.z + 0.5 } }; }
    }
    // Go where a glow chimed.
    while (m.hints.length && g.tickN - m.hints[0].t > 30 * TPS) m.hints.shift();
    if (m.hints.length) {
      const h = m.hints[0];
      if (Math.hypot(h.x - p.x, h.z - p.z) < 3 && Math.abs(h.y - p.y) < 3) { m.hints.shift(); m.searchUntil = g.tickN + 5 * TPS; m.room = { name: 'hint', x: h.x, y: h.y, z: h.z, r: 5 }; }
      else return { type: 'goto', x: h.x, y: h.y, z: h.z, near: 2, sprint: true };
    }
    // Search rooms: walk around in one for a while, then pick the next.
    if (m.room && g.tickN < m.searchUntil) return { type: 'wander', center: { x: m.room.x, y: m.room.y, z: m.room.z }, radius: m.room.r };
    if (m.room && m.room.name !== 'hint' && m.searchUntil > 0) { m.visited.set(m.room.name, g.tickN); m.room = null; m.searchUntil = 0; }
    if (!m.room) m.room = this.pickRoom(g, a, m);
    if (!m.room) return { type: 'wander', radius: 20 };
    const R = m.room;
    if (Math.hypot(R.x - p.x, R.z - p.z) < Math.max(2.5, R.r * 0.5) && Math.abs(R.y - p.y) < 3) {
      m.searchUntil = g.tickN + (5 + Math.random() * 6) * TPS;
      return { type: 'wander', center: { x: R.x, y: R.y, z: R.z }, radius: R.r };
    }
    if (bot.stuck > 7) { m.visited.set(R.name, g.tickN); m.room = null; bot.stuck = 0; return { type: 'hold' }; }
    return { type: 'goto', x: R.x, y: R.y, z: R.z, near: 2, sprint: true };
  },

  pickRoom(g, a, m) {
    const p = a.body.pos;
    const others = new Map();
    for (const o of g.actors.values()) if (o !== a && o.team === SEEK && o.data.hs?.room) others.set(o.data.hs.room.name, true);
    let best = null, bs = Infinity;
    for (const R of g.map.rooms) {
      const last = m.visited.get(R.name);
      let s = Math.hypot(R.x - p.x, R.z - p.z) * 0.8 + Math.abs(R.y - p.y) * 3 + Math.random() * 18;
      if (last != null) s += Math.max(0, 90 * TPS - (g.tickN - last)) / TPS;
      if (others.has(R.name)) s += 25;
      if (s < bs) { bs = s; best = R; }
    }
    return best;
  },

  // Look over the hiders this seeker can see and maybe notice one.
  scan(g, a, bot, m) {
    const p = a.body.pos;
    const base = { easy: 0.018, normal: 0.035, hard: 0.06, insane: 0.095 }[bot.diffName] ?? 0.035;
    for (const h of hidersAlive(g)) {
      if (m.giveUp && m.giveUp.id === h.id && g.tickN < m.giveUp.until) continue;
      const dx = h.body.pos.x - p.x, dz = h.body.pos.z - p.z, dd = Math.hypot(dx, dz, h.body.pos.y - p.y);
      if (dd > 24) continue;
      if (Math.abs(angleDiff(yawTo(dx, dz), a.yaw)) > 1.25 && dd > 2.5) continue;
      if (!bot.sees(h)) continue;
      let pr;
      const glowing = h.data.glowT && g.tickN - h.data.glowT < HINT_SEC * TPS;
      if (glowing) pr = dd < 12 ? 0.4 : 0.22;
      else if (h.data.hitT && g.tickN - h.data.hitT < 50) pr = 1;
      else if (!h.data.solid) {
        const moving = Math.hypot(h.body.vel.x, h.body.vel.z) > 0.03;
        pr = (moving ? 0.5 : 0.18) * (dd < 8 ? 1 : dd < 15 ? 0.55 : 0.25);
      } else pr = base * (dd < 3 ? 1.2 : dd < 6 ? 0.6 : dd < 10 ? 0.25 : 0.08) * (h.data.odd ?? 1) * (h.data.locked ? 0.6 : 1);
      if (Math.random() < pr) { m.chase = h.id; m.chaseT = g.tickN; bot.remember(h, true); return; }
      // Close and a bit odd: poke it.
      if (h.data.solid && dd < 3.5 && !m.probe && Math.random() < base * (h.data.odd ?? 1)) {
        m.probe = { x: Math.floor(h.body.pos.x), y: Math.round(h.body.pos.y), z: Math.floor(h.body.pos.z), t: g.tickN };
        return;
      }
    }
  },

  // A real prop within reach to poke (wastes a little health if it's real).
  findProbe(g, a, bot, m) {
    const p = a.body.pos, w = g.world;
    const x0 = Math.floor(p.x), y0 = Math.floor(p.y), z0 = Math.floor(p.z);
    const cand = [];
    for (let dy = 0; dy <= 1; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = x0 + dx, y = y0 + dy, z = z0 + dz;
      if (!PROPS.has(w.get(x, y, z)) || m.probed.has(`${x},${y},${z}`)) continue;
      if (Math.hypot(dx, dz) > 3.2 || Math.abs(angleDiff(yawTo(dx, dz), a.yaw)) > 1.2) continue;
      cand.push({ x, y, z });
    }
    if (!cand.length || Math.random() < 0.55) return null;
    const c = cand[Math.floor(Math.random() * cand.length)];
    m.probed.add(`${c.x},${c.y},${c.z}`);
    return c;
  },
};

// Where the map's own props stand at the start (hiders are the extras).
function propSnapshot(g) {
  const w = g.world, set = new Set();
  for (let y = 1; y < w.sy - 1; y++) for (let z = 0; z < w.sz; z++) for (let x = 0; x < w.sx; x++) if (PROPS.has(w.get(x, y, z))) set.add(`${x},${y},${z}`);
  return set;
}
