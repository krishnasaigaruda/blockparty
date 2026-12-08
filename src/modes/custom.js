// CUSTOM GAMES: make a game, then play it with friends.
//
// A custom game is a world plus command blocks (little JavaScript programs,
// see game/commandblock.js) plus a few settings. It is one JSON object:
//   { format: 'blockparty-custom', v: 1, id, name, author, desc, created, updated,
//     size: [128, 64, 128], world: '<run-length base64>', settings: {...},
//     scripts: { 'x,y,z': { name, code } } }
// saved in this browser (IndexedDB) and exported/imported as a .json file.
//
// The mode runs it two ways (opts from the Custom Games screen):
//   startMode('custom', { net, save: game, edit: true })   making it: creative
//     tools, command blocks open a code editor, G opens the game menu (settings,
//     TEST, save, export). TEST plays it on the spot; G again puts everything back.
//   startMode('custom', { net, save: game })               playing it: the host
//     runs the scripts; joiners get the world, settings and scripts from the host.
import { modIdTable, remapper, remapWorldString } from '../mods/game.js';   // mod block ids in saved games
import { B, BLOCKS } from '../engine/world/blocks.js';
import { World } from '../engine/world/world.js';
import { getItem } from '../engine/game/items.js';
import { TPS } from '../engine/game/rules.js';
import { TEAMS } from '../engine/config.js';
import { ICON } from '../ui/icons.js';
import { ScriptHost, openCodeEditor, DEFAULT_SCRIPT, blockNameOf } from '../game/commandblock.js';
import {
  creativePalette, primeTnt, tickTnt, useSpawnEgg, encodeWorld, decodeWorld, loadWorldString, fixFacing, installWorldSync, takeWorldChunk, applyWorld, applyBlockList,
  fillRegion, box, hollow, oakTree, rng, installCreatures, creatureHooks, summonAction,
} from './creative.js';

export const SIZE = [128, 64, 128];
export const FORMAT = 'blockparty-custom';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const clampNum = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const newId = () => `g${Date.now().toString(36)}${Math.floor(Math.random() * 1e8).toString(36)}`;
const BOT_DO = ['fight', 'follow', 'wander', 'flee', 'idle'];
const humans = (g) => [...g.actors.values()].filter((a) => a.human);
const keyOf = (x, y, z) => `${x},${y},${z}`;
const TIME_OF = { day: 0.42, sunset: 0.73, night: 0.9 };

export const DEFAULT_SETTINGS = {
  maxPlayers: 8, pvp: false, build: false, breakBlocks: false, fall: true, respawn: 3, time: 'day', voidY: -6, lateJoin: true,
  spawn: [64.5, 11, 64.5, 0], bots: 0, botDo: 'fight',
};

// ------------------------------------------------------------ storage (this browser)

const DB_NAME = 'bp-custom-games';
let dbP = null;
function db() {
  dbP ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbP = null; rej(r.error); };
  });
  return dbP;
}
const req = (mode, fn) => db().then((d) => new Promise((res, rej) => {
  const t = d.transaction('games', mode);
  const q = fn(t.objectStore('games'));
  t.oncomplete = () => res(q?.result);
  t.onerror = () => rej(t.error);
}));
export async function listGames() {
  try { return ((await req('readonly', (s) => s.getAll())) ?? []).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)); } catch (e) { console.warn('[custom] list', e); return []; }
}
export const getGame = (id) => req('readonly', (s) => s.get(id)).catch(() => null);
export const putGame = (def) => req('readwrite', (s) => s.put(def));
export const deleteGame = (id) => req('readwrite', (s) => s.delete(id));

// ------------------------------------------------------------ game files

function validSpawn(sp, fallback = DEFAULT_SETTINGS.spawn) {
  if (!Array.isArray(sp) || sp.length < 3 || !sp.slice(0, 3).every((v) => Number.isFinite(Number(v)))) return [...fallback];
  return [clampNum(sp[0], 0, 256, 64.5), clampNum(sp[1], -10, 200, 11), clampNum(sp[2], 0, 256, 64.5), clampNum(sp[3] ?? 0, -10, 10, 0)];
}

// Checks and cleans a game (files from other people are never trusted).
export function normalizeDef(raw, { keepId = true } = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('This is not a BlockParty game file');
  if (raw.format !== FORMAT) throw new Error('This file is not a BlockParty custom game');
  const s = { ...DEFAULT_SETTINGS, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) };
  const settings = {
    maxPlayers: Math.round(clampNum(s.maxPlayers, 1, 16, 8)),
    pvp: !!s.pvp, build: !!s.build, breakBlocks: !!s.breakBlocks, fall: !!s.fall,
    respawn: s.respawn === false || Number(s.respawn) < 0 ? -1 : clampNum(s.respawn, 0.5, 30, 3),
    time: TIME_OF[s.time] != null ? s.time : 'day',
    voidY: Math.round(clampNum(s.voidY, -20, 100, -6)),
    lateJoin: s.lateJoin !== false,
    spawn: validSpawn(s.spawn),
    bots: Math.round(clampNum(s.bots, 0, 12, 0)),
    botDo: BOT_DO.includes(s.botDo) ? s.botDo : 'fight',
  };
  const scripts = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw.scripts && typeof raw.scripts === 'object' ? raw.scripts : {})) {
    if (!/^\d{1,3},\d{1,3},\d{1,3}$/.test(k) || !v || typeof v !== 'object') continue;
    if (++n > 64) break;
    scripts[k] = { name: str(v.name, 32) || 'Command Block', code: String(v.code ?? '').slice(0, 20000) };
  }
  const okSize = Array.isArray(raw.size) && raw.size.length === 3 && raw.size.every((v) => Number.isInteger(v) && v >= 16 && v % 16 === 0)
    && raw.size[0] <= 256 && raw.size[1] <= 128 && raw.size[2] <= 256;
  if (typeof raw.world !== 'string' || raw.world.length > 8e6 || !/^(w2:)?[A-Za-z0-9+/]*={0,2}$/.test(raw.world)) throw new Error('The world in this file is damaged');
  const now = Date.now();
  return {
    format: FORMAT, v: 1,
    id: keepId && typeof raw.id === 'string' && /^[\w-]{4,48}$/.test(raw.id) ? raw.id : newId(),
    name: str(raw.name, 40) || 'Untitled Game', author: str(raw.author, 24), desc: str(raw.desc, 200),
    created: Number.isFinite(raw.created) ? raw.created : now, updated: Number.isFinite(raw.updated) ? raw.updated : now,
    template: typeof raw.template === 'string' ? raw.template.slice(0, 40) : undefined,
    size: okSize ? [...raw.size] : [...SIZE], settings, scripts, world: raw.world,
    // Which mod block each reserved id was (src/mods), so the world can be remapped.
    ...(raw.modIds && typeof raw.modIds === 'object' ? { modIds: Object.fromEntries(Object.entries(raw.modIds).filter(([k, v]) => typeof k === 'string' && k.length < 64 && Number.isInteger(v)).slice(0, 2048)) } : {}),
  };
}

// A file someone gave you: always saved as a new game of yours.
export function parseGameFile(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('This file is not valid JSON'); }
  const def = normalizeDef(raw, { keepId: false });
  try { decodeWorld(def.world, def.size[0] * def.size[1] * def.size[2]); } catch { throw new Error('The world in this file is damaged'); }
  delete def.template;
  def.updated = Date.now();
  return def;
}

// The cells of a game's world (for previews).
export function decodeWorldFor(def) { return decodeWorld(def.world, def.size[0] * def.size[1] * def.size[2]); }

export function gameFileText(def) { return JSON.stringify({ ...def, template: undefined }, null, 2); }

export function exportGame(def) {
  const blob = new Blob([gameFileText(def)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(def.name || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game'}.blockparty.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ------------------------------------------------------------ starting worlds

export const BASES = [
  { id: 'flat', name: 'Grass Field', desc: 'Flat grass to build on.' },
  { id: 'island', name: 'Sky Island', desc: 'A floating island. Fall off and you are out.' },
  { id: 'void', name: 'Empty Sky', desc: 'One small platform in the sky.' },
];

function buildBase(w, base) {
  const cx = 64, cz = 64;
  if (base === 'island') {
    const r = rng(7);
    for (let z = cz - 16; z <= cz + 16; z++) for (let x = cx - 16; x <= cx + 16; x++) {
      const d = Math.hypot(x - cx, z - cz) + r() * 1.2;
      if (d > 14.5) continue;
      const depth = Math.round((14.5 - d) * 0.7) + 1;
      w.put(x, 30, z, B.TURF);
      for (let k = 1; k <= depth; k++) w.put(x, 30 - k, z, k < 3 ? B.LOAM : B.STONE);
    }
    oakTree(w, cx - 7, 31, cz + 4, r); oakTree(w, cx + 6, 31, cz - 6, r);
    box(w, cx - 2, 30, cz - 2, cx + 2, 30, cz + 2, B.STONE_TILES);
    w.put(cx, 31, cz - 4, B.COMMAND_BLOCK);
    return { spawn: [cx + 0.5, 31, cz + 0.5, 0], voidY: 12, cmd: keyOf(cx, 31, cz - 4) };
  }
  if (base === 'void') {
    box(w, cx - 4, 30, cz - 4, cx + 4, 30, cz + 4, B.STONE_TILES);
    hollow(w, cx - 4, 30, cz - 4, cx + 4, 30, cz + 4, B.YELLOW_TRIM);
    w.put(cx, 31, cz - 3, B.COMMAND_BLOCK);
    return { spawn: [cx + 0.5, 31, cz + 0.5, 0], voidY: 12, cmd: keyOf(cx, 31, cz - 3) };
  }
  for (let z = 0; z < w.sz; z++) for (let x = 0; x < w.sx; x++) {
    w.put(x, 0, z, B.BEDROCK);
    for (let y = 1; y <= 6; y++) w.put(x, y, z, B.STONE);
    for (let y = 7; y <= 9; y++) w.put(x, y, z, B.LOAM);
    w.put(x, 10, z, B.TURF);
  }
  box(w, cx - 2, 10, cz - 2, cx + 2, 10, cz + 2, B.STONE_TILES);
  w.put(cx, 11, cz - 4, B.COMMAND_BLOCK);
  return { spawn: [cx + 0.5, 11, cz + 0.5, 0], voidY: -6, cmd: keyOf(cx, 11, cz - 4) };
}

export function blankDef(name, base = 'flat', author = '') {
  const w = new World(...SIZE);
  const info = buildBase(w, base);
  const now = Date.now();
  return {
    format: FORMAT, v: 1, id: newId(), name: str(name, 40) || 'My Game', author: str(author, 24), desc: '',
    created: now, updated: now, size: [...SIZE],
    settings: { ...DEFAULT_SETTINGS, spawn: info.spawn, voidY: info.voidY },
    scripts: { [info.cmd]: { name: 'Welcome', code: DEFAULT_SCRIPT } },
    world: encodeWorld(w.data),
  };
}

// ------------------------------------------------------------ example games

const OBSTACLE_RULES = `// OBSTACLE DASH
// The first player to step on the gold FINISH pad wins.
// Cyan checkpoints save where you come back after a fall.

const reached = {};
board('Checkpoints');

onStart(() => {
  // Count down, then open the glass gate at the start.
  title(null, '3', 'Get ready', 0.9, '#ffd23f');
  after(1, () => title(null, '2', 'Get ready', 0.9, '#ffd23f'));
  after(2, () => title(null, '1', 'Get ready', 0.9, '#ffd23f'));
  after(3, () => {
    fill(15, 31, 60, 15, 33, 68, 'air');
    title(null, 'GO!', 'Reach the finish pad', 1.5, '#5bd23c');
    sound('go');
  });
});

onJoin((p) => {
  p.setScore(0);
  p.setSpawn(10.5, 31, 64.5, -1.57);
  p.title('Obstacle Dash', 'First to the finish pad wins', 3, '#ffd23f');
  p.msg('Checkpoints save your progress. Fall off and you go back to the last one.');
});

onStep((p, x, y, z, block) => {
  if (block === 'checkpoint') {
    const key = p.id + '@' + Math.round(x / 10);
    if (!reached[key]) {
      reached[key] = true;
      p.addScore(1);
      p.setSpawn(x + 0.5, y + 1, z + 0.5, -1.57);
      p.actionbar('Checkpoint saved!');
      sound('ding');
      burst(x + 0.5, y + 1.2, z + 0.5, '#3fe0e0', 24);
    }
  }
  if (block === 'finish') {
    burst(x + 0.5, y + 1.5, z + 0.5, '#ffd23f', 60);
    win(p, p.name + ' crossed the finish line first!');
  }
});
`;

const OBSTACLE_BRIDGE = `// BLINKING BRIDGE
// Four glass segments: odd ones and even ones take turns,
// with a short moment where both are there. Time your run!

let t = 0;
let shown = [true, true, true, true];

function seg(i, on) {
  if (shown[i] === on) return;
  shown[i] = on;
  fill(60 + i * 4, 30, 63, 63 + i * 4, 30, 65, on ? 'prism' : 'air');
}

every(0.5, () => {
  t = (t + 1) % 6;
  const odd = t <= 3;
  const even = t >= 3 || t === 0;
  seg(0, odd); seg(2, odd);
  seg(1, even); seg(3, even);
});
`;

const OBSTACLE_CLOCK = `// RACE CLOCK: the time at the top of the screen.

let s = 0;
onStart(() => {
  status('Get ready...');
  after(3, () => {
    every(1, () => {
      s++;
      status('Time ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '  ·  reach the gold FINISH pad');
    });
  });
});
`;

const KING_RULES = `// HILLTOP KING
// Stand on the gold crown at the top of the hill to score a point
// every second. Nobody scores while two or more share it.
// First to 45 points wins. Knock rivals off with your stick!

const GOAL = 45;
board('Crown points');

onJoin((p) => {
  p.setScore(0);
  p.clear();
  p.give('kb_stick', 1);
  p.give('wood_sword', 1);
  p.title('Hilltop King', 'Hold the gold crown! First to ' + GOAL, 4, '#ffd23f');
});

every(1, () => {
  const kings = players().filter((p) => p.alive && p.block === 'gold_block');
  if (kings.length === 1) {
    const k = kings[0];
    k.addScore(1);
    status(k.name + ' holds the crown  ·  ' + k.score + ' / ' + GOAL);
    burst(64.5, 18.5, 64.5, '#ffd23f', 10);
    if (k.score === GOAL - 10) title(null, k.name + ' is close!', '10 points to go', 2, '#ff9a3f');
    if (k.score >= GOAL) win(k, k.name + ' is the Hilltop King!');
  } else if (kings.length > 1) {
    status('The crown is contested! Knock them off!');
  } else {
    status('Climb the hill and stand on the gold crown');
  }
});
`;

const KING_SPAWNS = `// SPAWN PADS: everyone starts and comes back on one of
// the four coloured pads around the arena.

const pads = [
  [42.5, 13, 64.5, -1.57],
  [86.5, 13, 64.5, 1.57],
  [64.5, 13, 42.5, 3.14],
  [64.5, 13, 86.5, 0],
];

function sendToPad(p) {
  const s = random(pads);
  p.setSpawn(s[0], s[1], s[2], s[3]);
  p.tp(s[0], s[1], s[2], s[3]);
}

onJoin(sendToPad);
onRespawn(sendToPad);

onDeath((p, killer) => {
  if (killer) killer.actionbar('You knocked out ' + p.name + '!');
});
`;

function buildObstacle(w) {
  const r = rng(42);
  const pad = (x0, z0, x1, z1, y, id, rim = null) => { box(w, x0, y, z0, x1, y, z1, id); if (rim) hollow(w, x0, y, z0, x1, y, z1, rim); };
  // Start pad, gate and the command blocks on a little stand.
  pad(5, 59, 14, 69, 30, B.STONE_TILES, B.YELLOW_TRIM);
  w.put(10, 30, 64, B.START);
  for (let z = 60; z <= 68; z++) for (let y = 31; y <= 33; y++) w.put(15, y, z, B.GLASS);
  for (let y = 31; y <= 35; y++) { w.put(15, y, 59, B.LAVENDER_BRICKS); w.put(15, y, 69, B.LAVENDER_BRICKS); }
  for (let z = 59; z <= 69; z++) w.put(15, 35, z, z % 2 ? B.FLUFF + 6 : B.FLUFF + 3);
  box(w, 15, 30, 60, 15, 30, 68, B.STONE_TILES);
  for (const z of [62, 64, 66]) { w.put(6, 31, z, B.COMMAND_BLOCK); }
  w.put(6, 31, 61, B.LANTERN); w.put(6, 31, 67, B.LANTERN);
  // 1. Stepping pads.
  [[16, 63], [20, 64], [24, 63], [28, 64], [32, 63]].forEach(([x, z], i) => box(w, x, 30, z, x + 1, 30, z + 1, B.FLUFF + [0, 3, 2, 4, 1][i]));
  // Checkpoint 1.
  pad(36, 61, 40, 67, 30, B.STONE_TILES, B.WHITE_BRICKS);
  box(w, 37, 30, 63, 39, 30, 65, B.CHECKPOINT);
  // 2. Jump pad up to a high ledge, then stairs back down.
  box(w, 41, 30, 63, 43, 30, 65, B.JUMP_PAD);
  pad(46, 61, 52, 67, 36, B.STONE_TILES, B.RED_BRICK);
  for (let x = 46; x <= 52; x++) for (let y = 31; y < 36; y++) if (x === 46 || x === 52) { w.put(x, y, 61, B.PILLAR); w.put(x, y, 67, B.PILLAR); }
  for (let i = 0; i < 6; i++) for (let z = 63; z <= 65; z++) w.put(53 + i, 35 - i, z, B.STAIRS_STONE + 1);
  pad(58, 62, 59, 66, 30, B.STONE_TILES);
  // 3. The blinking bridge (scripted).
  box(w, 60, 30, 63, 75, 30, 65, B.PRISM);
  // Checkpoint 2.
  pad(76, 61, 82, 67, 30, B.STONE_TILES, B.WHITE_BRICKS);
  box(w, 78, 30, 63, 80, 30, 65, B.CHECKPOINT);
  // 4. Ladder tower.
  for (let y = 31; y <= 42; y++) for (let z = 62; z <= 66; z++) for (let x = 85; x <= 89; x++) if (x === 85 || x === 89 || z === 62 || z === 66) w.put(x, y, z, Math.floor((y - 31) / 3) % 2 ? B.WHITE_BRICKS : B.TERRACOTTA_BRICKS);
  box(w, 83, 30, 62, 84, 30, 66, B.STONE_TILES);
  for (let y = 31; y <= 42; y++) w.put(84, y, 64, B.LADDER + 1);
  box(w, 85, 42, 62, 89, 42, 66, B.STONE_TILES);
  for (let x = 85; x <= 89; x++) { w.put(x, 43, 62, B.RAIL); w.put(x, 43, 66, B.RAIL); }
  // 5. Slab hops down to the finish.
  [[92, 41], [95, 40], [98, 39], [101, 38]].forEach(([x, y], i) => { w.put(x, y, 64 + (i % 2 ? 1 : -1) * 0, B.SLAB_STONE); w.put(x, y, 63 + (i % 2), B.SLAB_STONE); });
  // Finish.
  pad(104, 58, 116, 70, 36, B.QUARTZ, B.GOLD_BLOCK);
  box(w, 109, 36, 63, 111, 36, 65, B.FINISH);
  for (let y = 37; y <= 42; y++) { w.put(108, y, 61, B.GOLD_BLOCK); w.put(108, y, 67, B.GOLD_BLOCK); }
  for (let z = 61; z <= 67; z++) w.put(108, 43, z, z % 2 ? B.FLUFF + 0 : B.FLUFF + 5);
  for (const [x, z] of [[105, 59], [115, 59], [105, 69], [115, 69]]) { w.put(x, 37, z, B.FENCE); w.put(x, 38, z, B.LANTERN); }
  // Scenery: little floating islands below the course.
  for (let i = 0; i < 9; i++) {
    const x = 12 + Math.floor(r() * 104), z = (i % 2 ? 40 : 82) + Math.floor(r() * 10) - 5, y = 16 + Math.floor(r() * 8), rad = 2 + Math.floor(r() * 3);
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > rad + 0.3) continue;
      w.put(x + dx, y, z + dz, B.TURF);
      for (let k = 1; k <= Math.round((rad - d) + 1); k++) w.put(x + dx, y - k, z + dz, k < 2 ? B.LOAM : B.STONE);
    }
    if (rad >= 3) oakTree(w, x, y + 1, z, r, 4);
  }
}

function buildKing(w) {
  const r = rng(99);
  const cx = 64, cz = 64, R = 30;
  for (let z = 0; z < w.sz; z++) for (let x = 0; x < w.sx; x++) {
    w.put(x, 0, z, B.BEDROCK);
    for (let y = 1; y <= 8; y++) w.put(x, y, z, B.STONE);
    for (let y = 9; y <= 11; y++) w.put(x, y, z, B.LOAM);
    w.put(x, 12, z, B.TURF);
  }
  // Arena wall.
  for (let z = cz - R - 2; z <= cz + R + 2; z++) for (let x = cx - R - 2; x <= cx + R + 2; x++) {
    const d = Math.hypot(x - cx, z - cz);
    if (d >= R && d < R + 1.5) {
      for (let y = 13; y <= 14; y++) w.put(x, y, z, B.STONE_TILES);
      w.put(x, 15, z, (x + z) % 6 === 0 ? B.LANTERN : B.HEDGE);
    } else if (d < R && d > R - 3) w.put(x, 12, z, B.PATH);
  }
  // The hill: terraces with stone rims, the gold crown on top.
  const tiers = [[10, B.MOSS], [7.5, B.TURF], [5, B.MOSS], [2.9, B.STONE_TILES]];
  tiers.forEach(([rad, top], i) => {
    const y = 13 + i;
    for (let z = cz - 11; z <= cz + 11; z++) for (let x = cx - 11; x <= cx + 11; x++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d > rad) continue;
      for (let k = 13; k < y; k++) w.put(x, k, z, B.LOAM);
      w.put(x, y, z, d > rad - 1 ? B.STONE_TILES : top);
    }
  });
  box(w, cx - 2, 16, cz - 2, cx + 2, 16, cz + 2, B.GOLD_BLOCK);
  box(w, cx - 1, 16, cz - 1, cx + 1, 16, cz + 1, B.GOLD_BLOCK);
  // Ramps up each side.
  const ramp = [[0, -1, 2], [0, 1, 3], [-1, 0, 0], [1, 0, 1]];
  for (const [dx, dz, f] of ramp) for (let i = 0; i < 3; i++) {
    const dist = 10 - i * 2.5;
    const x = Math.round(cx + dx * (dist + 0.5)), z = Math.round(cz + dz * (dist + 0.5));
    for (let s = -1; s <= 1; s++) w.put(x + (dz ? s : 0), 13 + i, z + (dx ? s : 0), B.STAIRS_STONE + f);
  }
  // Cover: crates, barrels, little walls, hedges.
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, d = 14 + r() * 12;
    const x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d);
    if (Math.abs(x - cx) < 3 || Math.abs(z - cz) < 3) continue;
    const k = r();
    if (k < 0.3) { w.put(x, 13, z, B.CRATE); if (r() < 0.5) w.put(x, 14, z, B.CRATE_SMALL); }
    else if (k < 0.55) { w.put(x, 13, z, B.BARREL); w.put(x + 1, 13, z, B.BARREL); }
    else if (k < 0.8) for (let s = -2; s <= 2; s++) w.put(x + (Math.abs(Math.cos(a)) > 0.7 ? 0 : s), 13, z + (Math.abs(Math.cos(a)) > 0.7 ? s : 0), B.WHITE_BRICKS);
    else for (let s = -1; s <= 1; s++) w.put(x + s, 13, z, B.HEDGE);
  }
  // Spawn pads (team colours) with lamp posts.
  [[42, 64, 0], [86, 64, 1], [64, 42, 2], [64, 86, 3]].forEach(([x, z, c]) => {
    box(w, x - 1, 12, z - 1, x + 1, 12, z + 1, B.CLAY + c);
    w.put(x - 2, 13, z - 2, B.FENCE); w.put(x - 2, 14, z - 2, B.LANTERN);
  });
  // The command blocks sit on a small desk by the north wall.
  box(w, 61, 12, 37, 67, 12, 38, B.POLISHED);
  w.put(63, 13, 37, B.COMMAND_BLOCK); w.put(65, 13, 37, B.COMMAND_BLOCK);
  w.put(62, 13, 37, B.LAMP); w.put(66, 13, 37, B.LAMP);
  // Trees outside the wall.
  for (let i = 0; i < 40; i++) {
    const x = 3 + Math.floor(r() * 122), z = 3 + Math.floor(r() * 122);
    if (Math.hypot(x - cx, z - cz) < R + 5) continue;
    oakTree(w, x, 13, z, r);
  }
}

function templateDef(o, build) {
  const w = new World(...SIZE);
  build(w);
  return {
    format: FORMAT, v: 1, id: o.id, template: o.id, name: o.name, author: 'BlockParty', desc: o.desc,
    created: 0, updated: 0, size: [...SIZE], settings: { ...DEFAULT_SETTINGS, ...o.settings }, scripts: o.scripts, world: encodeWorld(w.data),
  };
}

const TEMPLATE_SPECS = [
  {
    id: 'tpl-obstacle-dash', name: 'Obstacle Dash', color: '#3fe0e0',
    desc: 'A sky race: stepping pads, a jump pad, a blinking glass bridge and a ladder tower. First to the gold finish pad wins.',
    settings: { maxPlayers: 8, pvp: false, fall: false, respawn: 1, voidY: 6, spawn: [10.5, 31, 64.5, -1.57], time: 'day' },
    scripts: { '6,31,62': { name: 'Race Rules', code: OBSTACLE_RULES }, '6,31,64': { name: 'Blinking Bridge', code: OBSTACLE_BRIDGE }, '6,31,66': { name: 'Race Clock', code: OBSTACLE_CLOCK } },
    build: buildObstacle,
  },
  {
    id: 'tpl-hilltop-king', name: 'Hilltop King', color: '#ffd23f',
    desc: 'Hold the gold crown on top of the hill to score. Knock rivals off with your stick. First to 45 points wins.',
    settings: { maxPlayers: 8, pvp: true, fall: true, respawn: 3, voidY: -6, spawn: [64.5, 13, 86.5, 0], time: 'sunset' },
    scripts: { '63,13,37': { name: 'Crown Rules', code: KING_RULES }, '65,13,37': { name: 'Spawn Pads', code: KING_SPAWNS } },
    build: buildKing,
  },
];
const templateCache = new Map();
export const TEMPLATES = TEMPLATE_SPECS.map((t) => ({
  id: t.id, name: t.name, desc: t.desc, color: t.color,
  make() { if (!templateCache.has(t.id)) templateCache.set(t.id, templateDef(t, t.build)); return templateCache.get(t.id); },
}));

// ------------------------------------------------------------ rules

const EDIT_RULES = {
  build: true, breakAll: true, breakPlaced: true, infiniteBlocks: true, instantBreak: true, fly: true, pvp: false, fall: false, hunger: false, noHealth: true,
  respawn: 20, dropOnDeath: false, keepInventory: true, regen: true, lateJoin: true, showNames: true,
};
function playRules(s) {
  return {
    build: !!s.build, breakAll: !!s.breakBlocks, breakPlaced: !!s.build || !!s.breakBlocks, infiniteBlocks: false, instantBreak: false, fly: false,
    pvp: !!s.pvp, fall: !!s.fall, hunger: false, respawn: s.respawn < 0 ? false : Math.max(1, Math.round(s.respawn * TPS)),
    dropOnDeath: false, keepInventory: true, regen: true, lateJoin: s.lateJoin !== false, showNames: true,
  };
}

const metaOf = (def, edit) => ({ name: def.name, author: def.author, desc: def.desc, settings: { ...def.settings }, edit: !!edit, id: def.id, template: def.template ?? null });
// What a joiner gets besides the world (scripts included, so a copy can be kept).
const shareDef = (def) => ({ ...def, world: '' });

// The game picked last time, for Play Again / Another Room.
let lastPlayed = null;

function pickDef(opts) {
  if (opts.save) { try { return normalizeDef(opts.save); } catch (e) { console.warn('[custom] bad game, playing an example', e); } }
  return lastPlayed ?? TEMPLATES[0].make();
}

// ------------------------------------------------------------ edit kit, spawns

const EDIT_KIT = [B.COMMAND_BLOCK, B.STONE_TILES, B.PLANKS, B.GLASS, B.CHECKPOINT, B.FINISH, B.JUMP_PAD, B.TRAMPOLINE, B.LAMP, B.STAIRS_STONE];
function giveEditKit(g, a) {
  if (!a.inv || a.inv.slots.some(Boolean)) return;
  g.setInventory(a, EDIT_KIT.map((id) => ({ id: `block:${id}`, count: 64 })));
}

function spawnOf(meta) {
  const [x, y, z, yaw] = meta.settings.spawn;
  return { x, y, z, yaw };
}
function spawnFor(g, a) {
  const d = g.data;
  const s = (!d.edit || d.testing) && a.data.cgSpawn ? a.data.cgSpawn : spawnOf(d.meta);
  const j = a.data.cgSpawn ? 0 : 0.8;
  return { x: s.x + (Math.random() - 0.5) * j, y: s.y, z: s.z + (Math.random() - 0.5) * j, yaw: s.yaw ?? 0 };
}

// ------------------------------------------------------------ scripts at play time

function noteError(g, e) {
  const d = g.data;
  const key = e.k;
  if (key) { (d.errors[key] ??= []).push({ line: e.line, msg: e.msg }); if (d.errors[key].length > 5) d.errors[key].shift(); }
  if (d.editor?.open && d.editorKey === key) d.editor.setErrors(d.errors[key]);
  const now = performance.now();
  const rk = `${key}|${e.msg}`;
  if (!e.fatal && (d.errShown.get(rk) ?? -1e9) > now - 4000) return;
  d.errShown.set(rk, now);
  const name = key ? d.def?.scripts?.[key]?.name ?? 'Command block' : 'Command blocks';
  if (g.me && g.role !== 'client') g.tell(g.me, `<span class="cb-err"><b>${esc(name)}</b>${e.line ? ` line ${e.line}` : ''}: ${esc(e.msg)}</span>`);
}

function noteLog(g, l) {
  const d = g.data;
  if ((d.logN = (d.logN ?? 0) + 1) > 400) return;
  const name = l.k ? d.def?.scripts?.[l.k]?.name ?? 'log' : 'log';
  if (g.me && g.role !== 'client') g.tell(g.me, `<span class="cb-log">[${esc(name)}] ${esc(l.text)}</span>`);
}

function broadcastRules(g, r) {
  Object.assign(g.rules, r);
  if (g.role === 'host') g.net?.broadcast({ t: 'rules', r });
}

function setRule(g, name, value) {
  const r = {};
  if (name === 'pvp' || name === 'fall' || name === 'showNames') r[name] = !!value;
  else if (name === 'build') { r.build = !!value; r.breakPlaced = !!value; }
  else if (name === 'breakBlocks') r.breakAll = !!value;
  else if (name === 'respawn') r.respawn = value === false || Number(value) < 0 ? false : Math.max(1, Math.round(clampNum(value, 0.05, 60, 3) * TPS));
  else if (name === 'fly') {
    r.fly = !!value;
    if (!value && g.me) { g.me.body.flying = false; g.me.body.canFly = false; }
    if (g.role === 'host') g.net?.broadcast({ t: 'cgfly', on: !!value });
  }
  broadcastRules(g, r);
}

function winGame(g, winners, text, team) {
  const d = g.data;
  const names = winners.map((a) => a.name);
  const who = team != null && team >= 0 ? `Team ${TEAMS[team]?.name ?? ''}` : names.length ? names.join(', ') : 'Nobody';
  if (d.testing) {
    if (d.testEnding) return;
    d.testEnding = true;
    g.title(null, `${who} wins!`, esc(text || 'Test over · back to editing soon'), 3, '#ffd23f');
    g.fxAll({ k: 'sound', name: 'win' });
    const run = d.testRun;
    d.host?.stop();
    setTimeout(() => { if (!g.disposed && d.testing && d.testRun === run) stopTest(g, 'won'); }, 3200);
    return;
  }
  d.host?.stop();
  g.end({ winners, winTitle: 'YOU WIN!', loseTitle: `${who.toUpperCase()} WIN${names.length === 1 && team == null ? 'S' : ''}`, text: text || `${who} won ${d.meta.name}` });
}

function endGame(g, text) {
  const d = g.data;
  if (d.testing) { g.title(null, 'GAME OVER', esc(text || 'Test over'), 3, '#ff6b5a'); const run = d.testRun; d.host?.stop(); setTimeout(() => { if (!g.disposed && d.testing && d.testRun === run) stopTest(g, 'ended'); }, 3200); return; }
  d.host?.stop();
  g.end({ winners: [], loseTitle: 'GAME OVER', text: text || d.meta.name });
}

// ------------------------------------------------------------ bots

// Play with bots: the game's Bots setting adds them when a game (or a test)
// starts; scripts can add more (addBot) and steer them (p.botDo / p.botGoto).
function addCustomBot(g, name = null, what = null) {
  if (g.role === 'client') return null;
  if ([...g.actors.values()].filter((a) => a.kind === 'bot').length >= 16) return null;
  const a = g.spawnBot();
  if (name) a.name = String(name).slice(0, 16);
  a.data.cgDo = BOT_DO.includes(what) ? what : null;
  a.data.cgBot = true;
  const s = spawnFor(g, a);
  g.teleport(a, s.x + (Math.random() - 0.5) * 3, s.y, s.z + (Math.random() - 0.5) * 3, s.yaw);
  g.updateActor?.(a);
  if (g.data.host?.started ?? g.data.host) g.data.host?.event?.('join', a.id);
  return a;
}
function spawnCustomBots(g) {
  const n = g.data.meta.settings.bots ?? 0;
  for (let i = 0; i < n; i++) addCustomBot(g);
}
function removeCustomBots(g) {
  for (const a of [...g.actors.values()]) if (a.kind === 'bot') g.removeActor(a);
}
function customBotGoal(g, a, bot) {
  const d = g.data;
  if (d.edit && !d.testing) return { type: 'hold' };
  const to = a.data.cgGoto;
  if (to) {
    if (Math.hypot(to.x - a.pos.x, to.z - a.pos.z) > 1.5) return { type: 'goto', x: to.x, y: to.y, z: to.z, near: 1, sprint: true };
    return { type: 'hold' };
  }
  const what = a.data.cgDo ?? d.meta.settings.botDo ?? 'fight';
  const people = [...g.actors.values()].filter((x) => x !== a && x.alive && !x.spectator && (x.human || x.kind === 'bot'));
  const nearest = (list) => { let b = null, bd = Infinity; for (const x of list) { const dd = Math.hypot(x.pos.x - a.pos.x, x.pos.z - a.pos.z); if (dd < bd) { bd = dd; b = x; } } return b; };
  if (what === 'fight') {
    const t = g.rules.pvp ? bot.nearestEnemy(60) : null;
    if (t) { bot.equipBest?.('gun'); return { type: 'fight', target: t }; }
    return { type: 'wander', radius: 25 };
  }
  if (what === 'follow') {
    const t = nearest(people.filter((x) => x.human)) ?? nearest(people);
    if (t && Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z) > 3) return { type: 'goto', x: t.pos.x, y: t.pos.y, z: t.pos.z, near: 2.5, sprint: true };
    return { type: 'wander', radius: 3 };
  }
  if (what === 'flee') {
    const t = nearest(people);
    if (t && Math.hypot(t.pos.x - a.pos.x, t.pos.z - a.pos.z) < 14) return { type: 'flee', from: t };
    return { type: 'wander', radius: 10 };
  }
  if (what === 'wander') return { type: 'wander', radius: 30 };
  return { type: 'hold' };
}

function startScripts(g) {
  const d = g.data;
  d.host?.stop();
  d.host = null;
  d.logN = 0;
  const list = Object.entries(d.def.scripts ?? {}).map(([key, s]) => { const [x, y, z] = key.split(',').map(Number); return { key, name: s.name, code: s.code, x, y, z }; });
  if (!list.length) return;
  const host = new ScriptHost(g, {
    onError: (e) => noteError(g, e),
    onLog: (l) => noteLog(g, l),
    onWin: (winners, text, team) => winGame(g, winners, text, team),
    onEnd: (text) => endGame(g, text),
    validItem: (id) => !!getItem(id),
    setRule: (name, value) => setRule(g, name, value),
    addBot: (name, what) => addCustomBot(g, name, what),
    fill: (x0, y0, z0, x1, y1, z1, id) => {
      fillRegion(g.world, x0, y0, z0, x1, y1, z1, id);
      if (g.role === 'host') g.net?.broadcast({ t: 'cgfill', b: [x0, y0, z0, x1, y1, z1, id] });
    },
  });
  d.host = host;
  host.start(list).catch((e) => noteError(g, { k: null, line: null, msg: `Scripts could not start: ${e.message ?? e}`, fatal: true }));
  host.event('start');
  for (const a of g.actors.values()) if (a.human || a.kind === 'bot') host.event('join', a.id);
}

// Players stepping onto a new block (onStep).
function stepEvents(g) {
  const d = g.data;
  for (const a of g.actors.values()) {
    if (!a.human || !a.alive || a.spectator) continue;
    const p = a.body.pos;
    if (!a.body.onGround) continue;
    const x = Math.floor(p.x), y = Math.floor(p.y - 0.08), z = Math.floor(p.z);
    const k = `${x},${y},${z}`;
    if (d.lastStep.get(a.id) === k) continue;
    d.lastStep.set(a.id, k);
    const id = g.world.get(x, y, z);
    if (id) d.host.event('step', a.id, x, y, z, blockNameOf(id));
  }
}

function hostClick(g, a, x, y, z) {
  const d = g.data;
  if (!d.host || !a) return;
  const now = g.tickN;
  if (now - (a.data.cgClickAt ?? -99) < 4) return;
  a.data.cgClickAt = now;
  const id = g.world.get(x, y, z);
  d.host.event('blockClick', a.id, x, y, z, blockNameOf(id));
  if (id === B.COMMAND_BLOCK) d.host.event('click', keyOf(x, y, z), a.id);
}

// ------------------------------------------------------------ test play (edit mode)

function startTest(g) {
  const d = g.data;
  if (!d.edit || d.testing || g.role === 'client') return;
  closePanels(g);
  d.snapshot = g.world.data.slice();
  d.testRun = (d.testRun ?? 0) + 1;
  d.testEnding = false;
  d.saved = new Map();
  for (const a of humans(g)) {
    d.saved.set(a.id, { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z, yaw: a.yaw, slots: JSON.parse(JSON.stringify(a.inv.slots)), armor: JSON.parse(JSON.stringify(a.inv.armor)) });
    a.data.cgSpawn = null;
    a.team = -1; a.score = 0; a.kills = 0; a.deaths = 0;
    g.updateActor(a);
  }
  d.testing = true;
  d.peacefulWas = d.peaceful;
  d.peaceful = false;
  d.lastStep = new Map();
  d.errors = {};
  broadcastRules(g, playRules(d.meta.settings));
  if (g.me) { g.me.body.flying = false; g.me.body.canFly = false; }
  if (g.role === 'host') g.net?.broadcast({ t: 'cgtest', on: true });
  g.setTime(TIME_OF[d.meta.settings.time] ?? 0.42);
  for (const a of humans(g)) {
    g.clearInventory(a);
    if (!a.alive) g.respawn(a, spawnFor(g, a));
    const s = spawnFor(g, a);
    g.teleport(a, s.x, s.y, s.z, s.yaw);
  }
  spawnCustomBots(g);
  g.title(null, 'TEST PLAY', 'Press G to stop and go back to editing', 2.5, '#5bd23c');
  startScripts(g);
  // The menu/editor that started the test closed with 'test': nothing is open now.
  if (g.ui === 'cg') g.ui = null;
  g.hud.resume?.classList.add('hidden');
  g.input?.lock();
}

function stopTest(g, why = 'stopped') {
  const d = g.data;
  if (!d.testing) return;
  d.host?.stop();
  d.host = null;
  d.testing = false;
  d.peaceful = d.peacefulWas ?? true;
  for (const a of [...g.actors.values()]) if (a.mob) g.removeActor(a);
  removeCustomBots(g);
  // Put the world back exactly as it was.
  const w = g.world, snap = d.snapshot;
  const changed = [];
  if (snap) {
    for (let i = 0; i < snap.length; i++) {
      if (w.data[i] === snap[i]) continue;
      const x = i % w.sx, z = Math.floor(i / w.sx) % w.sz, y = Math.floor(i / (w.sx * w.sz));
      w.set(x, y, z, snap[i], false);
      changed.push(x, y, z, snap[i]);
    }
  }
  d.snapshot = null;
  if (g.role === 'host' && changed.length) {
    if (changed.length > 4 * 60000) { d.synced.clear(); }   // a huge difference: send everyone the whole world again
    else for (let i = 0; i < changed.length; i += 2800) g.net?.broadcast({ t: 'cgblk', b: changed.slice(i, i + 2800) });
  }
  broadcastRules(g, EDIT_RULES);
  if (g.role === 'host') g.net?.broadcast({ t: 'cgtest', on: false });
  for (const a of humans(g)) {
    a.team = -1; a.score = 0; a.speedMul = 1; a.data.cgSpawn = null;
    if (a.spectator) g.setSpectator(a, false);
    const s = d.saved?.get(a.id);
    if (!a.alive) g.respawn(a, s ?? spawnOf(d.meta));
    if (s) { g.teleport(a, s.x, s.y, s.z, s.yaw); g.setInventory(a, s.slots, s.armor); }
    else giveEditKit(g, a);
    g.syncMe?.(a);
    g.updateActor(a);
  }
  if (g.me) { g.me.body.canFly = true; g.me.body.flying = true; }
  d.saved = null;
  g.title(null, 'EDITING', why === 'won' || why === 'ended' ? 'The test finished · everything is back' : 'Test stopped · everything is back', 2, '#7a5cff');
}

// ------------------------------------------------------------ saving (edit mode)

async function saveEdit(g, quiet = false) {
  const d = g.data;
  if (!d?.edit || g.role === 'client' || !d.def) return false;
  d.def.world = encodeWorld(d.testing && d.snapshot ? d.snapshot : g.world.data);
  d.def.modIds = modIdTable();   // mod block ids in this world (src/mods)
  d.def.updated = Date.now();
  d.def.settings = { ...d.meta.settings };
  d.def.name = d.meta.name; d.def.desc = d.meta.desc;
  delete d.def.template;
  try {
    await putGame(d.def);
    d.savedAt = Date.now();
    d.dirty = false;
    if (!quiet && !g.disposed) g.hud.showAction('Saved to <b>My Games</b>', 2);
    return true;
  } catch (e) {
    console.warn('[custom] save failed', e);
    if (!g.disposed) g.hud.showAction('Could not save (storage is blocked)', 3);
    return false;
  }
}
function saveSoon(g) {
  const d = g.data;
  d.dirty = true;
  clearTimeout(d.saveT);
  d.saveT = setTimeout(() => { if (!g.disposed) saveEdit(g, true); }, 1500);
}

function pushMeta(g) {
  const d = g.data;
  if (g.role === 'host') g.net?.broadcast({ t: 'cgmeta', meta: d.meta });
}

// ------------------------------------------------------------ panels (edit mode)

function closePanels(g) {
  const d = g.data;
  d.editor?.close('code');
  d.menu?.close('code');
}

function openPanel(g) {
  g.ui = 'cg';
  g.input.unlock();
  g.hud.resume?.classList.add('hidden');
}
function panelClosed(g, how) {
  if (g.disposed) return;
  g.ui = null;
  if (how === 'esc') g.hud.resume?.classList.remove('hidden');
  else if (how !== 'code') g.input.lock();
}

function openEditor(g, x, y, z) {
  const d = g.data;
  if (d.editor?.open || d.menu?.open) return;
  const key = keyOf(x, y, z);
  let sc = d.def.scripts[key];
  if (!sc) {
    sc = d.def.scripts[key] = d.removed.get(key) ?? { name: nextName(d.def), code: DEFAULT_SCRIPT };
    saveSoon(g);
  }
  openPanel(g);
  d.editorKey = key;
  d.editor = openCodeEditor(g, {
    key, name: sc.name, code: sc.code, pos: { x, y, z }, errors: d.errors[key] ?? [],
    onSave: ({ name, code }) => { sc.name = name; sc.code = code; saveSoon(g); },
    onTest: () => startTest(g),
    onClose: (how) => { d.editor = null; d.editorKey = null; if (how !== 'test') panelClosed(g, how); },
  });
}

function nextName(def) {
  const used = new Set(Object.values(def.scripts).map((s) => s.name));
  for (let i = 1; ; i++) if (!used.has(`Command Block ${i}`)) return `Command Block ${i}`;
}

function openGameMenu(g) {
  const d = g.data;
  if (d.editor?.open || d.menu?.open) return;
  openPanel(g);
  const s = d.meta.settings;
  const el = document.createElement('div');
  el.className = 'cg-menu';
  const opt = (v, label, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
  const tog = (k, label, hint) => `<label class="cg-tog"><span class="toggle"><input type="checkbox" data-s="${k}" ${s[k] ? 'checked' : ''}><i></i></span><span><b>${label}</b><small>${hint}</small></span></label>`;
  const renderList = () => {
    const rows = Object.entries(d.def.scripts).map(([k, sc]) => {
      const errs = d.errors[k]?.length;
      const lines = sc.code.split('\n').length;
      return `<div class="cg-row ${errs ? 'bad' : ''}"><i class="cg-cb"></i><span class="cg-rn"><b>${esc(sc.name)}</b><small>${k.replace(/,/g, ' · ')} · ${lines} lines${errs ? ` · ${errs} error${errs > 1 ? 's' : ''}` : ''}</small></span>
        <button class="cg-mini" data-edit="${k}">EDIT</button><button class="cg-mini ghost" data-go="${k}">GO</button></div>`;
    }).join('');
    return rows || '<div class="cg-empty">No command blocks yet. Take one from your hotbar (or the bag, E), place it, then right-click it.</div>';
  };
  const savedTxt = () => (d.savedAt ? `Saved ${new Date(d.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Not saved yet');
  el.innerHTML = `<div class="cg-card" role="dialog" aria-label="Game menu">
    <div class="cg-head">
      <div class="cg-htitle"><span class="cg-kicker">MAKING</span><input class="cg-name" data-s="name" maxlength="40" spellcheck="false" value="${esc(d.meta.name)}" aria-label="Game name"></div>
      <button class="cb-x" data-m="close" title="Close (Esc)">${ICON.close}</button>
    </div>
    <div class="cg-body">
      <div class="cg-col">
        <div class="cg-sub">About</div>
        <textarea class="cg-desc" data-s="desc" maxlength="200" placeholder="What is your game about? How do you win?" spellcheck="false">${esc(d.meta.desc)}</textarea>
        <div class="cg-sub">Rules</div>
        <div class="cg-grid">
          <label class="cg-sel"><span>Max players</span><select data-s="maxPlayers">${[2, 4, 6, 8, 10, 12, 16].map((n) => opt(n, n, s.maxPlayers)).join('')}</select></label>
          <label class="cg-sel"><span>Respawn</span><select data-s="respawn">${[[0.5, 'Right away'], [1, '1 second'], [3, '3 seconds'], [5, '5 seconds'], [10, '10 seconds'], [-1, 'Never (out)']].map(([v, l]) => opt(v, l, s.respawn)).join('')}</select></label>
          <label class="cg-sel"><span>Time</span><select data-s="time">${[['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night']].map(([v, l]) => opt(v, l, s.time)).join('')}</select></label>
          <label class="cg-sel"><span>Out below height</span><input type="number" data-s="voidY" min="-20" max="100" value="${s.voidY}"></label>
          <label class="cg-sel"><span>Bots</span><select data-s="bots">${[0, 1, 2, 3, 4, 6, 8, 10, 12].map((n) => opt(n, n === 0 ? 'None' : n, s.bots ?? 0)).join('')}</select></label>
          <label class="cg-sel"><span>Bots do</span><select data-s="botDo">${[['fight', 'Fight players'], ['follow', 'Follow players'], ['wander', 'Walk around'], ['flee', 'Run away'], ['idle', 'Stand still']].map(([v, l]) => opt(v, l, s.botDo ?? 'fight')).join('')}</select></label>
        </div>
        <div class="cg-togs">
          ${tog('pvp', 'PvP', 'Players can hit each other')}
          ${tog('build', 'Building', 'Players can place blocks')}
          ${tog('breakBlocks', 'Break the map', 'Not just blocks players placed')}
          ${tog('fall', 'Fall damage', 'Big drops hurt')}
          ${tog('lateJoin', 'Join late', 'People can join a game in progress')}
        </div>
        <div class="cg-spawn"><span>Spawn <b data-spawn>${s.spawn.slice(0, 3).map((v) => Math.floor(v)).join(' · ')}</b></span><button class="cg-mini" data-m="spawn">SET TO WHERE I STAND</button></div>
      </div>
      <div class="cg-col">
        <div class="cg-sub">Command blocks <small data-count>${Object.keys(d.def.scripts).length}</small></div>
        <div class="cg-list">${renderList()}</div>
        <div class="cg-how">
          <b>How it works</b>
          <p>Each command block holds a small JavaScript program. When the game is played, every block's code runs: <code>onJoin</code>, <code>onStep</code>, <code>onTick</code> and friends react to what players do, and <code>title</code>, <code>give</code>, <code>tp</code>, <code>fill</code>, <code>win</code> make things happen.</p>
          <p>Press <b>TEST GAME</b> to play it right here. Press <kbd>G</kbd> to stop: the world and your inventory go back to how they were.</p>
        </div>
      </div>
    </div>
    <div class="cg-foot">
      <span class="cg-saved">${savedTxt()}</span>
      <button class="btn btn-wood cb-btn" data-m="exit">SAVE &amp; EXIT</button>
      <button class="btn btn-blue cb-btn" data-m="export">EXPORT FILE</button>
      <button class="btn btn-yellow cb-btn" data-m="save">SAVE</button>
      <button class="btn btn-green cb-btn" data-m="test">TEST GAME</button>
    </div>
  </div>`;
  g.ctx.root.appendChild(el);
  let closed = false;
  const close = (how) => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey, true);
    el.remove();
    d.menu = null;
    if (how !== 'test' && how !== 'edit') panelClosed(g, how);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close('esc'); return; }
    if (e.code === 'KeyG' && !e.target.closest?.('input, textarea, select')) { e.preventDefault(); e.stopImmediatePropagation(); close('button'); }
  };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('keyup', (e) => e.stopPropagation());
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  const changed = (t) => {
    const k = t.dataset.s;
    if (k === 'name') d.meta.name = str(t.value, 40) || 'Untitled Game';
    else if (k === 'desc') d.meta.desc = str(t.value, 200);
    else if (t.type === 'checkbox') s[k] = t.checked;
    else if (k === 'maxPlayers') s.maxPlayers = Math.round(clampNum(t.value, 1, 16, 8));
    else if (k === 'respawn') s.respawn = Number(t.value);
    else if (k === 'bots') s.bots = Math.round(clampNum(t.value, 0, 12, 0));
    else if (k === 'botDo') s.botDo = BOT_DO.includes(t.value) ? t.value : 'fight';
    else if (k === 'time') { s.time = t.value; g.setTime(TIME_OF[s.time] ?? 0.42); }
    else if (k === 'voidY') { s.voidY = Math.round(clampNum(t.value, -20, 100, -6)); g.map.voidY = Math.min(s.voidY, -20); }
    pushMeta(g);
    saveSoon(g);
    el.querySelector('.cg-saved').textContent = 'Saving…';
    setTimeout(() => { if (!closed) el.querySelector('.cg-saved').textContent = savedTxt(); }, 1800);
  };
  el.addEventListener('input', (e) => { if (e.target.dataset?.s) changed(e.target); });
  el.addEventListener('change', (e) => { if (e.target.dataset?.s) changed(e.target); });
  el.addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { const [x, y, z] = ed.dataset.edit.split(',').map(Number); close('edit'); openEditor(g, x, y, z); return; }
    const go = e.target.closest('[data-go]');
    if (go) {
      const [x, y, z] = go.dataset.go.split(',').map(Number);
      close('button');
      g.me.body.flying = true;
      g.teleport(g.me, x + 0.5, y + 1.2, z + 2.6, 0);
      g.me.pitch = 0.5;
      return;
    }
    const b = e.target.closest('[data-m]');
    if (!b) return;
    const m = b.dataset.m;
    if (m === 'close') close('button');
    else if (m === 'spawn') {
      const p = g.me.body.pos;
      s.spawn = [+(Math.floor(p.x) + 0.5).toFixed(2), Math.ceil(p.y - 0.01), +(Math.floor(p.z) + 0.5).toFixed(2), +g.me.yaw.toFixed(2)];
      el.querySelector('[data-spawn]').textContent = s.spawn.slice(0, 3).map((v) => Math.floor(v)).join(' · ');
      g.map.spawns = [spawnOf(d.meta)]; g.map.lobby = spawnOf(d.meta);
      pushMeta(g);
      saveSoon(g);
    } else if (m === 'save') { await saveEdit(g); if (!closed) el.querySelector('.cg-saved').textContent = savedTxt(); }
    else if (m === 'export') { await saveEdit(g, true); exportGame(d.def); if (!closed) el.querySelector('.cg-saved').textContent = 'Exported a .json file'; }
    else if (m === 'test') { close('test'); startTest(g); }
    else if (m === 'exit') { close('code'); await saveEdit(g, true); g.leave(); }
  });
  d.menu = { close, get open() { return !closed; } };
}

// ------------------------------------------------------------ the mode

export default {
  id: 'custom',
  name: 'Custom Games',
  world: { size: SIZE, sky: 'day', fog: [110, 260] },
  players: 16,
  bots: false,
  music: 'build',
  persist: true,           // so the host can hand joiners the game (welcome.save); the real saving is ours
  buildInLobby: true,
  breakBedrock: true,
  // Broken blocks drop (and can be picked up) when the game is played or tested; not while editing.
  harvestAll: true,        // no tools needed for a block to drop
  directDrops: true,       // a broken block goes straight into your inventory (play / test)
  noDrops(g) { const d = g.data; return !d || (d.edit && !d.testing); },
  lobbyTime: 20,
  rules: { ...EDIT_RULES },

  generate(world, rand, { save, game }) {
    const host = game.role !== 'client';
    let def = null, meta, edit = false;
    if (host) {
      edit = !!game.opts.edit;
      def = pickDef(game.opts);
      const fix = def.modIds ? remapper(def.modIds) : null;   // mod blocks numbered differently here (src/mods)
      loadWorldString(world, fix ? remapWorldString(def.world, def.size, fix) : def.world, def.size);
      meta = metaOf(def, edit);
      // Joiners get this small part in the welcome; the world and scripts follow in pieces.
      game.saveData = { cg: 1, meta };
      if (!edit) lastPlayed = def;
    } else {
      meta = save?.meta ?? metaOf({ name: 'Custom Game', author: '', desc: '', settings: { ...DEFAULT_SETTINGS } }, false);
      edit = !!meta.edit;
      const [sx, sy, sz] = meta.settings.spawn.map(Math.floor);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) world.put(sx + dx, sy - 1, sz + dz, B.GLASS);
    }
    game.data = {
      def, meta, edit, testing: false, host: null, loaded: host, errors: {}, errShown: new Map(), lastStep: new Map(), removed: new Map(),
      savedAt: 0, startTick: 0, synced: new Set(),
    };
    Object.assign(game.rules, edit ? EDIT_RULES : playRules(meta.settings));
    game.maxPlayers = () => game.data?.meta?.settings?.maxPlayers ?? 8;
    // Anyone can script a win, so custom games never pay out coins, XP or Party Bucks.
    const showEnd = game.showEnd.bind(game);
    game.showEnd = (r) => showEnd({ ...r, noReward: true, text: `${r.text ?? ''}${r.text ? ' · ' : ''}Custom games are just for fun (no coins)` });
    // Creatures: summoned with M while making the game, or by scripts (spawn).
    installCreatures(game, { canSummon: () => !!game.data?.edit && !game.data.testing });
    game.data.peaceful = edit;

    if (host) {
      // Chat reaches onChat; block changes keep the scripts' copy of the world current.
      const say = game.say.bind(game);
      game.say = (a, text) => {
        const d = game.data;
        if (d?.host && typeof text === 'string' && !text.startsWith('/')) d.host.event('chat', a.id, text.slice(0, 120));
        return say(a, text);
      };
      const set = world.set.bind(world);
      world.set = (x, y, z, id, placed) => {
        const ok = set(x, y, z, id, placed);
        if (ok) game.data?.host?.blockChanged(x, y, z, id);
        return ok;
      };
    }
    installWorldSync(game, { extra: () => ({ def: game.data.def ? shareDef(game.data.def) : null, meta: game.data.meta, testing: game.data.testing }), loadingText: 'Downloading the game…' });
    game.tickHooks.push(() => {
      const d = game.data;
      if (!d || game.disposed) return;
      if (d.edit && game.role !== 'client' && !d.testing && d.dirty && game.tickN % (TPS * 30) === 0) saveEdit(game, true);
    });
    game.keyHooks.set('KeyG', (e) => {
      const d = game.data;
      if (e.repeat || !d?.edit) return false;
      if (game.role === 'client') { game.hud.showAction('Only the host can open the game menu', 2); return true; }
      if (d.testing) stopTest(game, 'stopped');
      else openGameMenu(game);
      return true;
    });
    const sp = spawnOf(meta);
    return { spawns: [sp], lobby: sp, voidY: edit ? Math.min(meta.settings.voidY, -20) : meta.settings.voidY };
  },

  setup(g) {
    const d = g.data;
    d.startTick = g.tickN;
    g.setTime(TIME_OF[d.meta.settings.time] ?? 0.42);
    for (const a of humans(g)) {
      const s = spawnFor(g, a);
      g.teleport(a, s.x, s.y, s.z, s.yaw);
      if (d.edit) giveEditKit(g, a);
    }
    if (d.edit) {
      if (g.me) { g.me.body.canFly = true; g.me.body.flying = true; }
      g.hud.showTip('<b>G</b> game menu (settings, TEST, save) · right-click a <b>Command Block</b> to write its script · <b>E</b> every block · <b>M</b> summon', 10);
    } else { spawnCustomBots(g); startScripts(g); }
  },

  tick(g) {
    const d = g.data;
    creatureHooks.tick(g);
    tickTnt(g);
    if (!d?.host) return;
    stepEvents(g);
    d.host.tick();
  },

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const pill = (html) => `<div class="obj-pill cg-pill">${html}</div>`;
    if (d.edit && !d.testing) {
      return { objective: a === g.me ? pill(`MAKING <b>${esc(d.meta.name)}</b> · <kbd>G</kbd> game menu · right-click a command block to script it`) : pill(`Building <b>${esc(d.meta.name)}</b> with ${esc(g.me?.name ?? 'the host')}`) };
    }
    const h = d.host;
    const fresh = g.tickN - d.startTick < 8 * TPS;
    let objective = '';
    if (d.testing) objective = pill(`TEST PLAY · <kbd>G</kbd> stop${h?.status ? ` · ${esc(h.status)}` : ''}`);
    else if (h?.status) objective = pill(esc(h.status));
    else if (fresh) objective = pill(`<b>${esc(d.meta.name)}</b>${d.meta.author ? ` · by ${esc(d.meta.author)}` : ''}`);
    let board = null;
    if (h?.scoresUsed) {
      const list = humans(g).sort((x, y) => (y.score | 0) - (x.score | 0)).slice(0, 10);
      board = { title: esc(h.boardTitle ?? d.meta.name), rows: list.map((x) => `<span style="color:${x.team >= 0 ? TEAMS[x.team]?.css : '#fff'}">${esc(x.name)}</span> <b>${x.score | 0}</b>`) };
    }
    return { objective, board };
  },

  onJoin(g, a) {
    const d = g.data;
    if (d.edit && !d.testing) { giveEditKit(g, a); return; }
    d.host?.event('join', a.id);
  },
  onLeave(g, a) { g.data?.host?.event('leave', a.id); g.data?.lastStep.delete(a.id); },
  onRespawn(g, a) { g.data?.host?.event('respawn', a.id); },
  onDeath(g, victim, killer, cause) {
    const d = g.data;
    if (victim.mob) return {};
    d.host?.event('death', victim.id, killer && killer !== victim && killer.human ? killer.id : null, cause);
    d.lastStep.delete(victim.id);
    if (d.edit && !d.testing) return { respawn: 10 };
    return {};
  },
  spawnPoint(g, a) { return spawnFor(g, a); },
  joinSpawn(g, a) { return spawnFor(g, a); },

  palette(g) { return creativePalette({ command: !!g.data?.edit }); },

  canBuild(g, a) {
    const d = g.data;
    if (!d?.loaded) return false;
    if (d.edit && !d.testing) return true;
    if (g.state !== 'playing') return false;
    void a;
    return !!g.rules.build;
  },
  canBreak(g, a, x, y, z, id) {
    const d = g.data;
    if (!d?.loaded) return false;
    if (d.edit && !d.testing) return true;
    if (g.state !== 'playing' || id === B.COMMAND_BLOCK || id === B.BEDROCK || id === B.BARRIER) return false;
    // "Break the map" works on its own; with only Building on you can break what players placed.
    return !!g.rules.breakAll || (!!g.rules.build && g.world.isPlaced(x, y, z));
  },
  lightTnt(g, x, y, z) { primeTnt(g, x, y, z); },
  onPlace(g, a, x, y, z, id) {
    fixFacing(g, a, x, y, z, id);
    // TNT waits for a Spark Striker (see lightTnt).
    const d = g.data;
    if (id === B.COMMAND_BLOCK && d?.edit && !d.testing && g.role !== 'client') {
      const k = keyOf(x, y, z);
      if (!d.def.scripts[k]) { d.def.scripts[k] = d.removed.get(k) ?? { name: nextName(d.def), code: DEFAULT_SCRIPT }; d.removed.delete(k); }
      if (a === g.me) g.hud.showAction('Right-click the command block to write its script', 2.5);
      saveSoon(g);
    } else if (d?.edit && !d.testing && g.role !== 'client') saveSoon(g);
  },
  onBreak(g, a, x, y, z, id) {
    const d = g.data;
    if (!d?.edit || d.testing || g.role === 'client') return;
    if (id === B.COMMAND_BLOCK) {
      const k = keyOf(x, y, z);
      // Kept until the game closes: place a command block here again to get it back.
      if (d.def.scripts[k]) { d.removed.set(k, d.def.scripts[k]); delete d.def.scripts[k]; }
      if (a === g.me) g.hud.showAction('Command block removed · place one here again to get its script back', 3);
    }
    saveSoon(g);
  },

  onInteract(g, a, t) {
    const d = g.data;
    if (!d?.loaded) return false;
    if (d.edit && !d.testing) {
      if (t.id !== B.COMMAND_BLOCK || a.input.sneak) return false;
      if (g.role === 'client') { g.hud.showAction('Only the host can edit command blocks', 2); return true; }
      openEditor(g, t.x, t.y, t.z);
      return true;
    }
    if (g.role === 'client') g.net?.send({ t: 'act', kind: 'cbclick', x: t.x, y: t.y, z: t.z });
    else hostClick(g, a, t.x, t.y, t.z);
    return t.id === B.COMMAND_BLOCK;
  },

  botThink(g, a, bot) { return a.mob ? creatureHooks.botThink(g, a, bot) : customBotGoal(g, a, bot); },
  isEnemy: creatureHooks.isEnemy,
  onFx: creatureHooks.onFx,
  onDamage: creatureHooks.onDamage,

  onUse(g, a, it, first) { return useSpawnEgg(g, a, it, first); },

  onAction(g, a, m) {
    if (summonAction(g, a, m)) return;
    if (m?.kind !== 'cbclick' || !a) return;
    const x = m.x | 0, y = m.y | 0, z = m.z | 0;
    const p = a.body.pos;
    if (Math.hypot(p.x - x - 0.5, p.y + 1.6 - y - 0.5, p.z - z - 0.5) > 8) return;
    hostClick(g, a, x, y, z);
  },

  onClientMessage(g, m) {
    const d = g.data;
    if (!d || !m) return;
    if (creatureHooks.clientMessage(g, m)) return;
    if (m.t === 'wsync') {
      const p = takeWorldChunk(g, m);
      if (!p) return;
      applyWorld(g, p);
      d.loaded = true;
      if (p.extra?.def) d.def = p.extra.def;
      if (p.extra?.meta) d.meta = p.extra.meta;
      if (p.extra?.testing != null) d.testing = !!p.extra.testing;
      g.hud.showAction(`<b>${esc(d.meta.name)}</b> loaded`, 2);
      return;
    }
    if (m.t === 'cgblk' && Array.isArray(m.b)) { applyBlockList(g.world, m.b); return; }
    if (m.t === 'cgfill' && Array.isArray(m.b) && m.b.length === 7 && BLOCKS[m.b[6]]) { fillRegion(g.world, ...m.b.map((v) => v | 0)); return; }
    if (m.t === 'cgmeta' && m.meta?.settings) { d.meta = m.meta; return; }
    if (m.t === 'cgtest') {
      d.testing = !!m.on;
      if (g.me) { g.me.body.canFly = !m.on; g.me.body.flying = !m.on && g.me.body.flying; }
      return;
    }
    if (m.t === 'cgfly' && g.me) { g.me.body.canFly = !!m.on; if (!m.on) g.me.body.flying = false; }
  },

  save() { return {}; },

  dispose(g) {
    creatureHooks.dispose(g);
    const d = g.data;
    if (!d) return;
    d.host?.stop();
    d.host = null;
    clearTimeout(d.saveT);
    const edit = d.edit && g.role !== 'client';
    if (edit) {
      if (d.testing && d.snapshot) g.world.data.set(d.snapshot);
      saveEdit(g, true);
    }
    window.dispatchEvent(new CustomEvent('bp:custom-closed', { detail: { edit, id: d.def?.id ?? null } }));
  },
};
