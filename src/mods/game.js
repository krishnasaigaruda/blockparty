// Mods inside a running game (game.mods). Host or offline:
//  - prepareMods: load the enabled mods for this mode (store.js MOD_MODES),
//    then remap mod block ids in the saved world to this machine's ids
//  - mod scripts run in the command-block Web Worker sandbox (ScriptHost),
//    ONLY on the host, with the mod hooks onUse / onBreak / onPlace /
//    onMobDeath plus everything command blocks have
//  - mod mobs with a "spawn" rule appear on their own in Survival World
//  - joiners get the mods as data (manifests without scripts) and the host's
//    id table before the welcome message, so everyone has the same blocks
import { BLOCKS, MOD_BASE, MOD_END } from '../engine/world/blocks.js';
import { getItem } from '../engine/game/items.js';
import { MOBS, skyExposed } from '../game/mobs.js';
import { ScriptHost, blockNameOf } from '../game/commandblock.js';
import { applyMods, activeIds, modIdTable, remapper, unapplyMods } from './registry.js';
import { MOD_MODES, enabledManifests } from './store.js';
import { validateMod } from './schema.js';
import { utf8ToB64, b64ToUtf8, decodeWorld, encodeWorld } from '../modes/creative.js';
import { esc } from '../game/hud.js';

const PIECE = 12000;                       // one network message stays well under 16 KB
const SPAWN_MODES = new Set(['survival']);
const MAX_MOD_MOBS = 30;

export async function prepareMods(game) {
  if (game.role === 'client') { unapplyMods(); game.mods = null; return; }
  if (!MOD_MODES.has(game.mode.id)) { unapplyMods(); game.mods = null; return; }
  const manifests = enabledManifests();
  const { errors } = await applyMods(manifests, { renderer: game.renderer });
  for (const e of errors) console.warn('[mods]', e);
  await remapSave(game.saveData);
  game.mods = new ModController(game, manifests, errors);
}

// Saved worlds store which "modId:key" every reserved id was (modIds).
// Walk the save and swap ids where this machine numbers them differently.
async function remapSave(save) {
  if (!save?.modIds) return;
  const fn = remapper(save.modIds);
  if (!fn) return;
  const fixStr = (s) => s.replace(/^block:(\d+)$/, (m, n) => `block:${fn(Number(n))}`);
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 8) return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === 'string' && v.startsWith('block:')) o[k] = fixStr(v);
      else if (typeof v === 'object') walk(v, depth + 1);
    }
  };
  if (Array.isArray(save.edits)) for (const e of save.edits) if (Array.isArray(e)) e[1] = fn(e[1]);
  if (typeof save.world === 'string' && Array.isArray(save.size)) save.world = remapWorldString(save.world, save.size, fn);
  for (const k of Object.keys(save)) if (k !== 'edits' && k !== 'world') walk(save[k], 0);
}

export function remapWorldString(str, size, fn) {
  const cells = size[0] * size[1] * size[2];
  const data = decodeWorld(str, cells);
  let changed = false;
  for (let i = 0; i < data.length; i++) { const id = data[i]; if (id > MOD_BASE && id < MOD_END) { const n = fn(id); if (n !== id) { data[i] = n; changed = true; } } }
  return changed ? encodeWorld(data) : str;
}
export { remapper, modIdTable };

// ------------------------------------------------------------ joiners

// Client: collect the host's mod pieces, then load them (data only).
export function clientMods(game, m) {
  if (typeof m.d !== 'string' || !Number.isInteger(m.n) || m.n < 1 || m.n > 200) return;
  const st = (game.modParts ??= { id: m.id, n: m.n, parts: [], got: 0 });
  if (st.id !== m.id) return;
  if (st.parts[m.i] == null) { st.parts[m.i] = m.d; st.got++; }
  if (st.got < st.n) return;
  game.modParts = null;
  let payload = null;
  try { payload = JSON.parse(b64ToUtf8(st.parts.join(''))); } catch (e) { console.warn('[mods] bad payload', e); return; }
  const mods = [];
  for (const raw of payload?.mods ?? []) {
    const r = validateMod({ ...raw, script: '' });   // data only: never run a script from the network
    if (r.ok) mods.push(r.mod); else console.warn('[mods] host sent a bad mod', r.errors);
  }
  const ids = {};
  for (const [k, v] of Object.entries(payload?.ids ?? {})) if (typeof k === 'string' && Number.isInteger(v) && v > MOD_BASE && v < MOD_END) ids[k] = v;
  if (!mods.length) return;
  game.joinMods = mods;   // kept: if this player becomes the host, joiners get them from here (relayMods)
  game.modsLoading = askJoinMods(mods).then((ok) => {
    if (!ok) throw Object.assign(new Error('you chose not to load the mods this world needs'), { userMessage: true });
    return applyMods(mods, { forced: ids, renderer: game.renderer });
  }).then(({ errors }) => {
    for (const e of errors) console.warn('[mods]', e);
    if (mods.length) game.hud?.showTip?.(`The host's mods are on: ${mods.map((x) => esc(x.name)).join(', ')}`, 4);
    // Anything meshed before the blocks existed gets drawn again.
    const w = game.world;
    if (w?.dirtyAll) w.dirtyAll(); else if (w?.dirty && w.ncx) for (let cz = 0; cz < w.ncz; cz++) for (let cy = 0; cy < w.ncy; cy++) for (let cx = 0; cx < w.ncx; cx++) w.dirty.add(w.chunkKey(cx, cy, cz));
  });
  game.modsLoading.catch(() => {});   // startClient awaits it and handles a "no"
}

// A client that took over as host (migrate.js): the mods it got from the old
// host, data only (their scripts only ever ran on the old host).
export function relayMods(game, mods) {
  if (!mods?.length) return null;
  return new ModController(game, mods, []);
}

// Joining a world with mods: ask first. The mods load for this game only
// (blocks, items, mobs as data; their scripts only ever run on the host).
function askJoinMods(mods) {
  return new Promise((res) => {
    const el = document.createElement('div');
    el.className = 'modal mod-ask-wrap';
    el.style.zIndex = '60';
    el.innerHTML = `<div class="modal-card panel mod-ask">
      <div class="panel-title">Load this world's mods?</div>
      <p class="modal-small">The host plays with ${mods.length === 1 ? 'a mod' : `${mods.length} mods`}. You need ${mods.length === 1 ? 'it' : 'them'} to join.</p>
      <ul>${mods.map((m) => `<li><b>${esc(m.name)}</b>${m.description ? ` <span>${esc(String(m.description).slice(0, 90))}</span>` : ''}</li>`).join('')}</ul>
      <p class="modal-small">Only for this game. Mod code runs on the host's computer, not yours.</p>
      <div class="fs-ask-btns"><button class="btn btn-green" data-m="1">LOAD &amp; JOIN</button><button class="btn btn-red" data-m="0">LEAVE</button></div>
    </div>`;
    document.exitPointerLock?.();
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      el.remove();
      res(b.dataset.m === '1');
    });
    document.body.appendChild(el);
  });
}

// ------------------------------------------------------------ the controller

class ModController {
  constructor(game, manifests, errors) {
    this.g = game;
    this.manifests = manifests;
    this.errors = errors;
    this.host = null;
    this.started = false;
    this.log = [];
    game.tickHooks.push(() => this.tick());
  }

  idTable() { return modIdTable(); }

  sendTo(link) {
    if (!this.manifests.length) return;
    const mods = this.manifests.map((m) => ({ ...m, script: '' }));
    const payload = utf8ToB64(JSON.stringify({ mods, ids: activeIds() }));
    const id = Math.random().toString(36).slice(2, 9);
    const n = Math.max(1, Math.ceil(payload.length / PIECE));
    for (let i = 0; i < n; i++) link.send({ t: 'mods', id, i, n, d: payload.slice(i * PIECE, (i + 1) * PIECE) });
  }

  // Scripts start once the world exists (first tick).
  startScripts() {
    this.started = true;
    const list = this.manifests.filter((m) => m.script?.trim()).map((m) => ({ key: `mod:${m.id}`, name: m.name, code: m.script, x: 0, y: 0, z: 0 }));
    if (!list.length) return;
    const g = this.g;
    const note = (txt) => { this.log.push(txt); if (this.log.length > 50) this.log.shift(); };
    this.host = new ScriptHost(g, {
      onError: (e) => {
        const name = this.manifests.find((m) => `mod:${m.id}` === e.k)?.name ?? 'A mod';
        const msg = `${name}${e.line ? ` (line ${e.line})` : ''}: ${e.msg}`;
        console.warn('[mod script]', msg); note(msg);
        if (g.me && (this.errN = (this.errN ?? 0) + 1) <= 5) g.tell(g.me, `<span style="color:#ff9a8a">Mod error: ${esc(msg)}</span>`);
      },
      onLog: (l) => { console.log('[mod log]', l.text); note(l.text); },
      validItem: (id) => !!getItem(id),
      fill: (x0, y0, z0, x1, y1, z1, id) => {
        const w = g.world;
        for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
          if (w.get(x, y, z) === id) continue;
          w.set(x, y, z, id, false);
          if (g.role === 'host') g.net?.broadcast({ t: 'blk', x, y, z, id });
        }
      },
    });
    this.host.sendBlocks = (list2) => { if (g.role !== 'host') return; for (let i = 0; i + 3 < list2.length; i += 4) g.net?.broadcast({ t: 'blk', x: list2[i], y: list2[i + 1], z: list2[i + 2], id: list2[i + 3] }); };
    this.host.start(list).catch((e) => console.warn('[mods] scripts could not start', e));
    this.host.event('start');
    for (const a of g.actors.values()) if (a.human || a.kind === 'bot') this.host.event('join', a.id);
    this.joined = new Set([...g.actors.values()].filter((a) => a.human || a.kind === 'bot').map((a) => a.id));
  }

  // From the runtime: 'place' / 'break' (a, x, y, z, id), 'use' (a, itemId),
  // 'mobDeath' (killer, kind, x, y, z), 'totem' (a).
  event(name, a, ...rest) {
    const h = this.host;
    if (!h || this.g.role === 'client') return;
    if (name === 'place' || name === 'break') { const [x, y, z, id] = rest; h.event(name, a?.id ?? null, blockNameOf(id), x, y, z); h.blockChanged(x, y, z, name === 'break' ? 0 : id); }
    else if (name === 'use') h.event('use', a?.id ?? null, rest[0]);
    else if (name === 'mobDeath') { const [kind, x, y, z] = rest; h.event('mobDeath', a && !a.mob ? a.id : null, kind, Math.floor(x), Math.floor(y), Math.floor(z)); }
  }

  tick() {
    const g = this.g;
    if (g.disposed || g.role === 'client' || !g.world) return;
    if (!this.started && g.state === 'playing') this.startScripts();
    if (this.host) {
      // Players who arrive later still get onJoin.
      if (g.tickN % 20 === 0) for (const a of g.actors.values()) if ((a.human || a.kind === 'bot') && !this.joined.has(a.id)) { this.joined.add(a.id); this.host.event('join', a.id); }
      this.host.tick();
    }
    if (g.tickN % 100 === 37 && SPAWN_MODES.has(g.mode.id) && g.state === 'playing') this.spawnTick();
  }

  // Mod mobs with a "spawn" rule, near players (host).
  spawnTick() {
    const g = this.g, kinds = Object.entries(MOBS).filter(([, d]) => d.modSpawn);
    if (!kinds.length) return;
    const alive = new Map();
    let total = 0;
    for (const a of g.actors.values()) if (a.mob && a.alive && MOBS[a.mob]?.modSpawn) { alive.set(a.mob, (alive.get(a.mob) ?? 0) + 1); total++; }
    const night = g.isNight?.() ?? false;
    for (const h of g.actors.values()) {
      if (!h.human || !h.alive || h.spectator) continue;
      for (const [kind, d] of kinds) {
        const sp = d.modSpawn;
        if ((alive.get(kind) ?? 0) >= sp.max || total >= MAX_MOD_MOBS) continue;
        if ((sp.time === 'night' && !night) || (sp.time === 'day' && night)) continue;
        if (Math.random() > sp.chance) continue;
        const spot = this.findSpot(sp.where, h.body.pos, d);
        if (!spot) continue;
        const n = sp.group[0] + Math.floor(Math.random() * (sp.group[1] - sp.group[0] + 1));
        for (let i = 0; i < n && (alive.get(kind) ?? 0) < sp.max; i++) {
          const m = g.spawnMob(kind, spot.x + (i ? (Math.random() - 0.5) * 2 : 0), spot.y + 0.05, spot.z + (i ? (Math.random() - 0.5) * 2 : 0));
          m.data.range = 18;
          if (d.swims) m.data.pool = { x: spot.x, y: spot.y, z: spot.z };
          alive.set(kind, (alive.get(kind) ?? 0) + 1); total++;
        }
      }
    }
  }

  findSpot(where, p, d) {
    const w = this.g.world, hh = Math.ceil(d.height);
    const free = (x, y, z) => { for (let k = 0; k < hh; k++) { const b = BLOCKS[w.get(x, y + k, z)]; if (!b || b.solid || b.liquid) return false; } return true; };
    for (let t = 0; t < 10; t++) {
      const ang = Math.random() * Math.PI * 2, dist = 10 + Math.random() * 26;
      const x = Math.floor(p.x + Math.cos(ang) * dist), z = Math.floor(p.z + Math.sin(ang) * dist);
      if (w.hasColumn && !w.hasColumn(x >> 4, z >> 4)) continue;
      if (!w.chunked && (x < 2 || z < 2 || x >= w.sx - 2 || z >= w.sz - 2)) continue;
      const y0 = Math.min(w.sy - 3, Math.floor(p.y) + 16), y1 = Math.max(1, Math.floor(p.y) - 24);
      for (let y = y0; y >= y1; y--) {
        const b = BLOCKS[w.get(x, y, z)], below = BLOCKS[w.get(x, y - 1, z)];
        if (where === 'water' || where === 'lava') {
          if (b?.liquid && b.fluid === where && b.flow === 0) return { x: x + 0.5, y, z: z + 0.5 };
          continue;
        }
        if (!below?.solid || below.liquid || below.damage || !free(x, y, z)) continue;
        const sky = skyExposed(w, x, y, z);
        if (where === 'surface' && !sky) continue;
        if (where === 'cave' && sky) continue;
        return { x: x + 0.5, y, z: z + 0.5 };
      }
    }
    return null;
  }

  dispose() { this.host?.stop(); this.host = null; }
}
