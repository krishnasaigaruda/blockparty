// The game runtime every mode plugs into. One class runs offline games,
// online hosts and online clients:
//  - the host (or offline player) runs the mode, bots, mobs, damage and wins
//  - every player simulates their own movement/inventory locally (instant feel)
//    and tells the host; the host relays block edits and judges hits
//  - the host sends snapshots 10x/s; others are drawn interpolated
//
// Mode modules export default { id, world, rules, players, generate, setup,
// tick, onDeath, hud, botThink, ... } (see modes/README.md).
import { debugHTML, trackFrame } from './debugf3.js';   // the full F3 screen
import { ICON } from '../ui/icons.js';
import * as THREE from 'three';
import { getItem, stackSize } from '../engine/game/items.js';
import { breakTicks, afterArmor, fallDamage, TPS } from '../engine/game/rules.js';
import { play, setMusic } from '../engine/audio.js';
import { Input, IS_WINDOWS } from '../engine/player/controls.js';
import { BlockCursor, Particles } from '../engine/render/effects.js';
import { FirstPerson, applyBobbing } from '../engine/render/firstperson.js';
import { DropRenderer } from '../engine/render/drops.js';
import { B, BLOCKS, dropOf, lookFacing, pairCell, pairMate } from '../engine/world/blocks.js';
import { World } from '../engine/world/world.js';
import { ChunkedWorld } from '../engine/world/chunkworld.js';
import { getAtlas, mulberry32 } from '../engine/world/textures.js';
import { TEAMS } from '../engine/config.js';
import { cosmetics, fullLook, getProfile, reward, save as saveProfile, zombieSkin } from '../profile.js';
import { Actor, ActorView } from './actor.js';
import { Bot } from './bot.js';
import { botName } from './names.js';
import { canSee, shotRay } from './nav.js';
import { GameHUD, esc } from './hud.js';
import { InventoryUI } from './invui.js';
import { MOBS, primeTnt as primeTntGlobal, installMobFx, mobFx as mobFxEvent, tickMobs } from './mobs.js';
import { ClientNet, HostNet, backgroundTicker, openSession } from './net.js';
import { HATS, BACKS, FACES, CAPES, TRAILS, SKINS, ZOMBIES, SHOULDERS, HANDS, BOOTS } from '../cosmetics/catalog.js';
import { PETS } from '../cosmetics/pets.js';
import { runCommand } from './commands.js';
import { updateCamera } from './camera.js';
import { onShotFx, onHitFx } from './shootfx.js';
import { installIngame, renderTabList } from './ingame.js';
import '../engine/game/guns.js';
import { blockChanged, fluidAction, fluidFx, installFluids, tickFluids, useBucket } from '../modes/survival/fluids.js';
import { installGameRecorder } from '../ai/learned.js';
import { farmAt, farmDrops, farmTick, farmUse } from './farming.js';
import { clientMods, prepareMods, relayMods } from '../mods/game.js';   // mods: blocks, items, mobs, scripts
import { FS_ICON, toggleFullscreen } from '../ui/fullscreen.js';   // pause-menu full screen button
import { installInteract, interactBlock, toggleDoor } from './interact.js';   // doors, seats, cabinets: every mode   // hoes, seeds, crops: every mode
import { installThrowables, throwAction, throwClientMessage, throwFx, tickThrowables, useThrowable } from '../modes/survival/throwables.js';
import { MODES as MODE_LIST } from '../modes/catalog.js';
import { modeArt } from '../hub/modeart.js';
import { styleMap } from '../modes/maps/styles.js';
import { installEventFx } from './eventfx.js';
import { clientMigrationMessage, hostMigrationTick, hostRejoin, migrate, watchHost } from './migrate.js';   // host migration (the game goes on when the host leaves)
import { installVoice } from './voice.js';   // proximity voice chat (online games)   // seasonal event touches (cosmetic)
import { installVehicles } from './vehicles.js';   // drivable vehicles (cars, helicopter, plane...): every mode
import { LOOK_OPTIONS } from '../engine/render/models.js';
import { publicCard, sanitize as cleanCard } from '../net/profilecard.js';   // profile cards (B menu)
import { myCode, rememberPlayer } from '../net/friends.js';

const TICK = 1 / TPS;
const DEFAULT_RULES = {
  build: false, breakAll: false, breakPlaced: true, infiniteBlocks: false, fly: false, pvp: true, fall: true, hunger: false,
  respawn: 100, voidY: -10, friendlyFire: false, dropOnDeath: false, keepInventory: true, armorSlots: true, hpBar: false,
  instantBreak: false, botParkour: true, lateJoin: true, regen: true, showNames: true,
  totems: true,   // a Totem of Second Wind in the hotbar cancels a death (off where death is a tag, not a death)
};
// Modes with a world map on M (and the key bar in the top right).
export const MAP_MODES = new Set(['survival', 'dino', 'raid', 'openraid', 'creative']);
export const AIR_MAX = 300;   // ticks of air under water (15 s)
const PETLESS_MODES = new Set(['oneblock', 'skyblock', 'skywars', 'war', 'raid', 'hideseek', 'parkour', 'ctf', 'infection']);
export const NO_BOT_MODES = new Set(['creative', 'oneblock', 'skyblock', 'custom', 'survival']);
const TEAM_COLORS = TEAMS.map((t) => ({ hex: t.hex, css: t.css }));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------ saves (IndexedDB)

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('blockparty', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('saves');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function loadSave(key) {
  try { const db = await idb(); return await new Promise((res) => { const q = db.transaction('saves').objectStore('saves').get(key); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); }); } catch { return null; }
}
export async function writeSave(key, value) {
  try { const db = await idb(); await new Promise((res) => { const t = db.transaction('saves', 'readwrite'); t.objectStore('saves').put(value, key); t.oncomplete = res; t.onerror = res; }); } catch { /* storage blocked */ }
}

// Random appearance for a bot: outfits, hats, wings, pets.
function botLook(rand) {
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const look = {};
  for (const [k, opts] of Object.entries(LOOK_OPTIONS)) if (k !== 'outfit' && rand() < 0.8) look[k] = pick(opts);
  look.outfit = rand() < 0.45 ? pick(SKINS).outfit : 'none';
  const cos = {
    hat: rand() < 0.5 ? pick(HATS.slice(1)).id : null,
    face: rand() < 0.25 ? pick(FACES.slice(1)).id : null,
    back: rand() < 0.3 ? pick(BACKS.slice(1)).id : null,
    shoulder: rand() < 0.15 ? pick(SHOULDERS.slice(1)).id : null,
    hands: rand() < 0.1 ? pick(HANDS.slice(1)).id : null,
    boots: rand() < 0.1 ? pick(BOOTS.slice(1)).id : null,
    cape: rand() < 0.2 ? pick(CAPES.slice(1)).id : null,
    trail: rand() < 0.15 ? pick(TRAILS.slice(1)).id : null,
    pet: rand() < 0.4 ? { kind: pick(Object.keys(PETS)), golden: rand() < 0.05 } : null,
  };
  const z = pick(ZOMBIES);
  cos.zombie = { zskin: z.zskin, zrag: z.zrag, hat: z.hat ?? null, face: z.face ?? null, back: z.back ?? null, cape: z.cape ?? null };
  return { look, cos };
}

export class Game {
  constructor(ctx, mode, opts = {}) {
    this.ctx = ctx;
    this.renderer = ctx.renderer;
    this.scene = ctx.renderer.scene;
    this.mode = mode;
    this.opts = opts;
    this.rules = { ...DEFAULT_RULES, ...(mode.rules ?? {}) };
    this.actors = new Map();
    this.views = new Map();
    this.tickN = 0;
    this.acc = 0;
    this.t = 0;
    this.state = 'loading';     // loading | lobby | playing | ended
    this.role = 'offline';
    this.drops = new Map();
    this.chests = new Map();    // "x,y,z" -> slots[]
    this.dropId = 1;
    this.edits = new Map();     // world index -> id (sent to joiners)
    this.navBudget = 2000;
    this.difficulty = opts.difficulty ?? 'normal';
    this.teamColors = TEAM_COLORS;
    this.cam = 0;               // 0 first person, 1 behind, 2 front
    this.ui = null;             // null | 'inv' | 'pause' | 'chat'
    this.local = { breaking: null, breakDelay: 0, placeDelay: 0, swingT: 0, walked: 0, prevWalked: 0, bob: 0, prevBob: 0, tilt: 0, prevTilt: 0, fall: 0, sendT: 0 };
    this.timeOfDay = null;
    this.keyHooks = new Map();   // code -> fn(e) returning true to consume (in-game menus, emotes)
    this.frameHooks = [];        // fn(dt) each rendered frame
    this.tickHooks = [];         // fn() each simulation tick
    this.aiming = false;
  }

  // ============================================================ lifecycle

  async start() {
    const p = getProfile();
    const status = (txt) => { const el = document.querySelector('.loading-text'); if (el) el.textContent = txt; };
    status('Connecting…');
    // Rooms are matched per team size (Sky Wars duos never mixes with solos).
    const sess = await openSession(this.opts.teamSize ? `${this.mode.id}-t${this.opts.teamSize}` : this.mode.id, this.opts.net, this.opts.code, status, this.opts.slot);
    this.role = sess.role;
    this.sessError = sess.error;
    if (sess.role === 'client') return this.startClient(sess);

    // Offline or host: we create the world.
    this.seed = (Math.random() * 2 ** 31) | 0;
    // Saved worlds: one slot per world (opts.world); '' / none = the original world.
    this.saveKey = this.opts.world ? `${this.mode.id}:${this.opts.world}` : `${this.mode.id}`;
    if (this.mode.persist) this.saveData = await loadSave(this.saveKey);
    // Mods (src/mods): load the enabled ones for this mode and fix up saved mod block ids.
    try { status('Loading mods…'); await prepareMods(this); } catch (e) { console.warn('[mods]', e); }
    status('Building the world…');
    this.buildWorld();
    this.setupView();

    const me = this.addActor(new Actor({ id: sess.role === 'host' ? `p-${sess.peer.id}` : 'me', name: p.name, kind: 'player', look: fullLook(p), cos: this.myCos(), human: true, level: p.level }));
    this.me = me;
    this.myId = me.id;
    me.prof = publicCard(myCode());   // my profile card, for the Players tab
    me.tag = me.prof.tag;
    this.views.get(me.id).isMe = true;
    this.views.get(me.id).rebuild();

    if (sess.role === 'host') {
      this.peer = sess.peer;
      this.roomCode = sess.code;
      this.roomSlot = sess.slot ?? null;   // Quick Play slot (friends can join by it)
      this.net = new HostNet(sess.peer, {
        info: () => ({ t: 'info', state: this.joinable() ? 'waiting' : 'in-game', players: this.humanCount(), max: this.maxPlayers(), mode: this.mode.id }),
        join: (link, m) => this.hostJoin(link, m),
        message: (link, m) => this.hostMessage(link, m),
        leave: (link) => this.hostLeave(link),
      });
      this.stopBg = this.startBgTicker();
      this.lobby(sess.code ? 'private' : 'quick');
    } else {
      this.begin();
    }
    this.afterStart();
  }

  // Browsers throttle hidden tabs: a worker timer keeps the host simulating.
  startBgTicker() { return backgroundTicker(50, () => { if (document.hidden) this.step(TICK); }); }

  // A client that becomes the host hands joiners the mods it got (data only).
  relayMods() { return this.joinMods ? relayMods(this, this.joinMods) : null; }

  myCos() {
    const c = cosmetics(getProfile());
    const z = zombieSkin();
    return { hat: c.hat, face: c.face, back: c.back, shoulder: c.shoulder, hands: c.hands, boots: c.boots, cape: c.cape?.id ?? null, trail: c.trail?.id ?? null, pet: c.pet ? { kind: c.pet.kind, golden: c.pet.golden } : null,
      zombie: { zskin: z.zskin, zrag: z.zrag, hat: z.hat ?? null, face: z.face ?? null, back: z.back ?? null, cape: z.cape ?? null } };
  }

  buildWorld() {
    const [sx, sy, sz] = this.mode.world?.size ?? [128, 64, 128];
    // Open worlds (Survival) can be endless: chunks generate as players move.
    const inf = this.mode.world?.infinite;
    this.world = (typeof inf === 'function' ? inf(this.saveData) : inf) ? new ChunkedWorld(sy) : new World(sx, sy, sz);
    this.rand = mulberry32(this.seed);
    this.map = this.mode.generate(this.world, mulberry32(this.seed), { save: this.saveData, seed: this.seed, game: this }) ?? {};
    // Per-map style: decoration pass and lighting (modes/maps/styles.js).
    try { this.atmosphere = styleMap(this); } catch (e) { console.warn('[styles] decorate failed', e); this.atmosphere = null; }
    // Water and lava flow, sand and gravel fall, buckets work: in every mode.
    if (!this.fluids) installFluids(this);
    if (!this.interactInstalled) { this.interactInstalled = true; installInteract(this); }
    if (!this.aiRecInstalled) { this.aiRecInstalled = true; try { installGameRecorder(this); } catch (e) { console.warn('[ai] recorder', e); } }   // learned bots: every game
    // Thrown things (fireballs, pearls, snowballs, eggs, potions), fishing rods
    // and crossbows work in every mode too.
    if (!this.thr) installThrowables(this);
    this.world.placed.clear();
    // Track edits after generation so joiners get only the changes.
    const set = this.world.set.bind(this.world);
    this.world.set = (x, y, z, id, placed) => {
      const ok = set(x, y, z, id, placed);
      if (ok) {
        const i = this.world.idx(x, y, z);
        this.edits.set(i, id);
        // Host: every block change reaches the clients in one batch per tick
        // (flushBlocks), so no mode or system can forget to send one. The
        // player whose own place/break this is already has it (editFrom).
        if (this.role === 'host') this.queueBlock(i, x, y, z, this.editFrom?.i === i ? this.editFrom.peer : null);
      }
      return ok;
    };
    if (this.saveData?.edits) for (const [i, id] of this.saveData.edits) { this.world.applyEdit(i, id); this.edits.set(i, id); }
  }

  setupView() {
    const r = this.renderer;
    r.setWorld(this.world);
    if (this.atmosphere) r.setAtmosphere(this.atmosphere);
    else r.setSky(this.mode.world?.sky ?? 'day', ...(this.mode.world?.fog ?? [90, 240]));
    r.showHand = true;
    r.camera.fov = getProfile().settings.fov ?? 75;
    r.camera.updateProjectionMatrix();
    this.particles = new Particles(this.scene, this.world);
    if (this.renderer.flames) this.renderer.flames.particles = this.particles;   // campfire smoke
    this.cursor = new BlockCursor(this.scene);
    this.dropView = new DropRenderer(this.scene);
    this.fp = new FirstPerson(r.handScene);
    this.fx = new THREE.Group();
    this.scene.add(this.fx);
    this.tracers = [];
    this.input = new Input(this.ctx.canvas);
    this.input.raw = true;
    this.input.onLockChange = (locked) => {
      // The "Click to play" card always follows the real mouse lock.
      if (locked) { this.hud.resume.classList.add('hidden'); if (this.ui === 'pause') { this.hud.pause.classList.add('hidden'); this.ui = null; } }
      else if (this.state !== 'ended' && !this.ui) this.openPause();
    };
    this.input.onLockError = () => { if (!this.ui && this.state !== 'ended' && !this.disposed) this.hud.resume.classList.remove('hidden'); };
    // Ctrl is sprint, and on Windows/Linux Ctrl+W closes the tab (the page
    // can't block that outside fullscreen): ask before leaving a running game.
    this.onBeforeUnload = (e) => { if (!this.disposed && this.state !== 'ended') { if (this.mode.persist && this.role !== 'client') this.persist(); e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', this.onBeforeUnload);
    this.hud = new GameHUD(this.ctx.root);
    this.ctx.root.classList.remove('hidden');
    this.invUI = new InventoryUI(this.ctx.invRoot, this);
    this.onKey = (e) => this.keyDown(e);
    window.addEventListener('keydown', this.onKey);
    this.ctx.canvas.addEventListener('click', this.onCanvasClick = () => { if (!this.ui && !this.input.locked && this.state !== 'ended') this.input.lock(); });
    this.hud.resume.addEventListener('click', () => this.closeUI());
    installIngame(this);
    try { installEventFx(this); } catch (e) { console.warn('[events]', e); }   // seasonal decorations, particles, collectibles
    try { installVehicles(this); } catch (e) { console.warn('[vehicles]', e); }   // vehicles: g.veh (vehicles.js)
  }

  afterStart() {
    try {
      if (installVoice(this)) this.keyHooks.set('KeyG', (e) => { if (e.repeat) return true; e.preventDefault?.(); if (e.shiftKey) this.voice.toggleDeaf(); else this.voice.toggleMic(); return true; });
    } catch (e) { console.warn('[voice]', e); }
    this.startTick = this.tickN;   // how long you played (Party Buck for long games)
    setMusic(this.mode.music ?? 'game');
    this.hud.setHotbar(this.me.inv);
    if (this.sessError) this.hud.showTip(`Online wasn't available, so this is an offline game with bots.`, 6);
    this.hud.resume.classList.remove('hidden');
    // One bad chunk (e.g. a texture still being painted) must never abort the
    // game start: mesh what we can and let the rest retry next frame.
    try { this.renderer.buildAll?.(this.me?.body?.pos ?? null); } catch (e) { console.warn('[runtime] buildAll', e); }
    // Re-mesh the whole map a little after the start and again after spawn
    // cages / lobbies usually open, so no chunk keeps a stale mesh.
    for (const ms of [3000, 12500]) setTimeout(() => { if (!this.disposed) try { this.renderer?.remeshAll?.(); } catch (e) { /* renderer gone */ } }, ms);
    this.input.lock();
  }

  // Waiting room (online): up to `lobbyTime` seconds for people to join, then
  // bots fill the empty places and the game starts.
  lobby(kind) {
    this.state = 'lobby';
    this.lobbyKind = kind;
    this.lobbyLeft = kind === 'private' ? 120 * TPS : (this.mode.lobbyTime ?? 15) * TPS;
    const sp = this.lobbySpawn();
    this.teleport(this.me, sp.x, sp.y, sp.z, sp.yaw ?? 0);
    this.me.body.canFly = true;
    if (kind === 'private') this.hud.showTip(`Room code <b>${this.roomCode}</b> · share it with friends · press <b>Enter</b> to start`, 30);
    else this.hud.showTip('Looking for players… bots will fill empty spots when the countdown ends', 8);
  }

  lobbySpawn() {
    const s = this.map.lobby ?? this.map.spawns?.[0] ?? { x: this.world.sx / 2, y: this.world.sy - 4, z: this.world.sz / 2 };
    return { x: s.x + (Math.random() - 0.5) * 3, y: s.y, z: s.z + (Math.random() - 0.5) * 3, yaw: s.yaw };
  }

  maxPlayers() { return this.mode.players ?? 12; }
  humanCount() { let n = 0; for (const a of this.actors.values()) if (a.human) n++; return n; }
  // maxHumans: how many real players may join (a mode can run far more bots than that).
  joinable() { const cap = this.mode.maxHumans ?? this.maxPlayers(); return (this.state === 'lobby' && this.humanCount() < cap) || (this.state === 'playing' && this.rules.lateJoin && this.humanCount() < cap); }

  // Lobby over: fill with bots and run the mode's setup.
  begin() {
    this.state = 'playing';
    this.me.body.canFly = false;
    this.me.body.flying = false;
    const want = this.maxPlayers() - this.humanCount();
    // Bots only in Play-with-Bots games, private rooms with bots turned on, or
    // when the host starts an empty room early (Enter).
    const allowBots = this.botsAllowed();
    const bots = this.mode.bots === false || !allowBots ? 0 : Math.max(0, Math.min(want, this.mode.bots ?? want));
    for (let i = 0; i < bots; i++) this.spawnBot(i);
    this.mode.setup?.(this);
    if (this.net) this.net.broadcast({ t: 'state', state: 'playing' });
    this.hud.showTip('', 0.01);
  }

  // Sandbox/solo modes never get bots: you play them alone or with real people.
  botsAllowed() {
    if (NO_BOT_MODES.has(this.mode.id) || this.mode.bots === false) return false;
    return this.role === 'offline' || !!this.opts.bots || !!this.forceBots;
  }

  spawnBot(i = this.actors.size) {
    const r = Math.random;
    const { look, cos } = botLook(r);
    const skill = this.botSkill(i);
    const level = { easy: 1, normal: 4, hard: 10, insane: 20 }[skill] + Math.floor(r() * { easy: 5, normal: 12, hard: 25, insane: 40 }[skill]);
    const a = this.addActor(new Actor({ id: `b${Date.now().toString(36)}${i}${Math.floor(r() * 1e4)}`, name: botName(i, r, this.usedNames ??= new Set([...this.actors.values()].map((x) => x.name.toLowerCase()))), kind: 'bot', look, cos, level }));
    a.brain = new Bot(this, a, skill);
    const sp = this.lobbySpawn();
    this.teleport(a, sp.x, sp.y, sp.z);
    return a;
  }

  // Mixed skills feel more human: mostly the chosen level, some a step off.
  botSkill(i) {
    const order = ['easy', 'normal', 'hard', 'insane'];
    const k = order.indexOf(this.difficulty);
    const roll = (i * 37 % 10) / 10;
    return order[clamp(k + (roll < 0.2 ? -1 : roll > 0.85 ? 1 : 0), 0, 3)];
  }

  spawnMob(kind, x, y, z, extra = {}) {
    const a = this.addActor(new Actor({ id: `m${this.mobSeq = (this.mobSeq ?? 0) + 1}`, name: MOBS[kind].name, kind: 'mob', mob: kind }));
    Object.assign(a.data, extra);
    a.brain = new Bot(this, a, extra.skill ?? 'normal');
    this.teleport(a, x, y, z);
    if (MOBS[kind].fly) { a.body.canFly = true; a.body.flying = true; }
    return a;
  }

  addActor(a) {
    this.actors.set(a.id, a);
    this.views.set(a.id, new ActorView(this.scene, a, { isMe: a.id === this.myId, teamColors: this.teamColors }));
    if (this.role === 'host' && this.state !== 'loading') this.net.broadcast({ t: 'actor', info: a.info(), inv: this.invSummary(a) });
    return a;
  }

  removeActor(a) {
    this.actors.delete(a.id);
    this.views.get(a.id)?.dispose();
    this.views.delete(a.id);
    if (this.role === 'host') this.net.broadcast({ t: 'gone', id: a.id });
  }

  // Appearance changed (team, skin, disguise...): redraw and tell everyone.
  updateActor(a) {
    if (this.role === 'host') this.net.broadcast({ t: 'actor', info: a.info() });
  }

  dispose() {
    try { this.aiFlush?.(); } catch (e) { /* recordings: best effort */ }
    for (const id of ['coords', 'interact-hint', 'speedlines', 'underwater', 'fire-fx', 'worldmap', 'keybar', 'reload-ring', 'effects-hud']) document.getElementById(id)?.remove();
    this.disposed = true;
    try { this.voice?.dispose(); } catch (e) { /* gone */ }
    document.body.classList.remove('igm-open');   // B menu flag (ingame.js)
    try { this.mods?.dispose(); } catch (e) { console.warn('[mods]', e); }
    if (this.mode.persist && this.role !== 'client') this.persist();
    try { this.veh?.dispose(); } catch (e) { /* best effort */ }
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    this.ctx.canvas.removeEventListener('click', this.onCanvasClick);
    this.input?.unlock();
    this.input.enabled = false;
    this.input.dispose();
    this.stopBg?.();
    clearInterval(this.hostWatch);
    document.getElementById('hm-overlay')?.remove();
    this.net?.close();
    try { this.clientPeer?.destroy(); } catch { /* gone */ }
    for (const v of this.views.values()) v.dispose();
    for (const o of [this.particles?.mesh, this.cursor?.group ?? this.cursor?.mesh, this.dropView?.group, this.fx]) if (o) this.scene.remove(o);
    if (this.cursor) for (const k of Object.keys(this.cursor)) { const o = this.cursor[k]; if (o?.isObject3D) this.scene.remove(o); }
    this.renderer.handScene.remove(this.fp.root);
    this.ctx.root.innerHTML = '';
    this.ctx.root.classList.add('hidden');
    this.invUI.hide();
    this.invUI.dispose();
    this.ctx.invRoot.innerHTML = '';
    this.renderer.setDaylight(1);
    this.renderer.shadowFocus = null;
    // Shared renderer back to normal (left underwater / at night otherwise).
    if (this.renderer.sky) this.renderer.sky.visible = true;
    if (this.dryFog) { const f = this.renderer.scene.fog; if (f) { f.color.setHex(this.dryFog.c); f.near = this.dryFog.n; f.far = this.dryFog.far; } this.dryFog = null; }
    if (!this.renderer.scene.background?.isColor) this.renderer.scene.background = new THREE.Color('#bfe7ff');
    this.renderer.dayLook = null; this.renderer.nightK = null;
    clearInterval(this.deathTimer);
    this.mode.dispose?.(this);
  }

  persist() {
    if (this.migrated) return;   // a migrated host never overwrites its own saves with the old host's world
    const data = { ...(this.mode.save?.(this) ?? {}), edits: [...this.edits.entries()], vehicles: this.veh?.save() ?? [] };
    if (this.mods) data.modIds = this.mods.idTable();   // which mod block each reserved id was (remapped on load)
    writeSave(this.saveKey ?? this.mode.id, data);
  }

  // ============================================================ networking: host

  hostJoin(link, m) {
    if (this.bans?.has(String(m.name))) { link.send({ t: 'reject', why: 'You are banned from this room' }); return false; }
    // Back after a host switch: keeps their player (migrate.js).
    if (m.rejoin && hostRejoin(this, link, m)) return true;
    if (!this.joinable()) { link.send({ t: 'reject', why: this.humanCount() >= (this.mode.maxHumans ?? this.maxPlayers()) ? 'Game is full' : 'Game already started' }); return false; }
    // Make room by removing a bot.
    if (this.humanCount() + this.botCount() >= this.maxPlayers()) {
      const bot = [...this.actors.values()].find((a) => a.kind === 'bot');
      if (bot) this.removeActor(bot);
    }
    // Profile card from the hello (cleaned, length-capped); others ask for it on demand.
    const prof = cleanCard(m.prof);
    // No two people in a room share a name: a clash gets a number (Name2, Name3...).
    let nm = String(m.name ?? 'Player').slice(0, 16);
    const taken = new Set([...this.actors.values()].map((x) => String(x.name).toLowerCase()));
    if (taken.has(nm.toLowerCase())) { let k = 2; while (taken.has(`${nm.slice(0, 14)}${k}`.toLowerCase())) k++; nm = `${nm.slice(0, 14)}${k}`; }
    const a = new Actor({ id: `p-${link.id}`, name: nm, kind: 'player', look: m.look ?? {}, cos: m.cos ?? {}, human: true, peer: link.id, level: Math.max(1, Math.min(999, m.level | 0)), tag: prof?.tag ?? '' });
    a.joinSeq = this.joinSeq = (this.joinSeq ?? 0) + 1;   // successor order (migrate.js)
    this.hmDirty = true;
    if (prof) { prof.name = a.name; prof.level = a.level; a.prof = prof; rememberPlayer(prof); }
    this.addActor(a);
    const sp = this.state === 'lobby' ? this.lobbySpawn() : (this.mode.joinSpawn?.(this, a) ?? this.lobbySpawn());
    this.teleport(a, sp.x, sp.y, sp.z);
    this.mods?.sendTo(link);   // mod data (no scripts) first, so the joiner has the same blocks
    link.send({
      t: 'welcome', seed: this.seed, you: a.id, state: this.state, mode: this.mode.id, code: this.roomCode, slot: this.roomSlot, room: this.peer?.id ?? null,
      actors: [...this.actors.values()].map((x) => x.info()), edits: [...this.edits.entries()],
      save: this.mode.persist ? this.saveData : null, time: this.timeOfDay,
      // The map can depend on the team size and a forced map (Sky Wars, Bed
      // Wars): a player joining by code builds the same one.
      teamSize: this.opts.teamSize ?? null, map: this.opts.map ?? null,
    });
    link.send({ t: 'tp', x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw ?? 0, fly: this.state === 'lobby' });
    this.sendInv(a);
    this.systemChat(`<b>${esc(a.name)}</b> joined the game`);
    if (this.state === 'playing') this.mode.onJoin?.(this, a);
    return true;
  }

  botCount() { let n = 0; for (const a of this.actors.values()) if (a.kind === 'bot') n++; return n; }

  hostLeave(link) {
    const a = this.actors.get(`p-${link.id}`);
    if (!a) return;
    this.hmDirty = true;
    this.removeActor(a);
    this.systemChat(`<b>${esc(a.name)}</b> left the game`);
    this.mode.onLeave?.(this, a);
    // Keep the game full: a bot takes their place.
    if (this.state === 'playing' && this.mode.bots !== false && this.mode.refillBots !== false && this.botsAllowed()) {
      const b = this.spawnBot();
      this.mode.onJoin?.(this, b);
    }
  }

  hostMessage(link, m) {
    const a = this.actors.get(`p-${link.id}`);
    if (!a) return;
    switch (m.t) {
      case 'st': {
        const b = a.body;
        b.prev.x = b.pos.x; b.prev.y = b.pos.y; b.prev.z = b.pos.z;
        b.pos.x = m.p[0]; b.pos.y = m.p[1]; b.pos.z = m.p[2];
        b.vel.x = m.v[0]; b.vel.y = m.v[1]; b.vel.z = m.v[2];
        a.yaw = m.r[0]; a.pitch = m.r[1];
        b.sneaking = !!(m.f & 1); b.sprinting = !!(m.f & 2); b.flying = !!(m.f & 4); b.onGround = !!(m.f & 8);
        if (m.f & 16) a.swing = 1;
        a.netHeld = m.h ?? null;
        a.netArmor = m.a ?? null;
        a.food = m.food ?? a.food;
        b.fallDistance = m.fd ?? 0;
        break;
      }
      case 'hit': { const t = this.actors.get(m.id); if (t) this.attack(a, t, { crit: m.crit, remote: true }); break; }
      case 'shot': this.fireGun(a, m.yaw, m.pitch, { remote: true, item: m.item, hits: m.hits }); break;
      case 'place': this.editFrom = { peer: link.id, i: this.world.idx(m.x, m.y, m.z) }; if (!this.placeBlock(a, m.x, m.y, m.z, m.id, { remote: true })) {
        link.send({ t: 'blk', x: m.x, y: m.y, z: m.z, id: this.world.get(m.x, m.y, m.z) });
        const f = pairCell(m.x, m.y, m.z, m.id);   // a refused bed: undo its foot too
        if (f) link.send({ t: 'blk', x: f[0], y: f[1], z: f[2], id: this.world.get(f[0], f[1], f[2]) });
      } break;
      case 'brk': this.editFrom = { peer: link.id, i: this.world.idx(m.x, m.y, m.z) }; if (!this.breakBlock(a, m.x, m.y, m.z, true, { remote: true })) {
        const id = this.world.get(m.x, m.y, m.z), f = pairMate(this.world, m.x, m.y, m.z, id);   // a bed that stays: send its other half back too
        link.send({ t: 'blk', x: m.x, y: m.y, z: m.z, id });
        if (f) link.send({ t: 'blk', x: f[0], y: f[1], z: f[2], id: f[3] });
      } break;
      case 'chat': this.say(a, String(m.text).slice(0, 200)); break;
      case 'swing': a.swing = 1; break;
      case 'inv': a.inv.slots = m.slots; a.inv.armor = m.armor; a.inv.selected = m.sel ?? 0; a.inv.touch(); break;
      case 'drop': this.spawnDrop(m.id, m.n, a.pos.x - Math.sin(a.yaw) * 0.8, a.pos.y + 1.2, a.pos.z - Math.cos(a.yaw) * 0.8, { vx: -Math.sin(a.yaw) * 0.3, vz: -Math.cos(a.yaw) * 0.3, by: a.id }); break;
      case 'chest': this.hostChestEdit(a, m.key, m.slots); break;
      case 'chestOpen': this.chestViewers(m.key).add(a.id); link.send({ t: 'chest', key: m.key, slots: this.chestSlots(m.key) }); break;
      case 'chestClose': this.chestViews?.get(m.key)?.delete(a.id); break;
      case 'act': if (m.kind === 'iblock') { if (Math.hypot(m.x + 0.5 - a.body.pos.x, m.z + 0.5 - a.body.pos.z) < 7) toggleDoor(this, m.x | 0, m.y | 0, m.z | 0); break; }
        if (m.kind === 'farm') { farmAt(this, a, m.x, m.y, m.z); break; }
        if (m.kind === 'ammo') { if (a.inv?.count('ammo') > 0) { a.inv.remove('ammo', 1); this.sendInv(a); } break; }   // a joiner opened an Ammo Box
        if (m.kind === 'lightTnt') { if (a.inv?.heldId() === 'spark_striker' && this.world.get(m.x, m.y, m.z) === B.TNT) this.lightTnt(m.x, m.y, m.z, a); break; }
        if (!this.mode.onAction?.(this, a, m)) { if (m.kind === 'shield') a.data.blocking = !!m.on; else fluidAction(this, a, m) || throwAction(this, a, m) || this.veh?.action(a, m); } break;
      case 'craft': break;
      case 'profReq': { const t = this.actors.get(m.id); link.send({ t: 'prof', id: m.id, prof: t?.prof ?? null }); break; }
      default: this.mode.onHostMessage?.(this, a, m, link); break;   // a mode's own messages (Raid's helpers)
    }
    this.editFrom = null;
  }

  // Client: ask the host for a player's profile card (once; again with force).
  askProfile(id, force = false) {
    const a = this.actors.get(id);
    if (!a || a === this.me || this.role !== 'client' || (a.profAsked && !force)) return;
    a.profAsked = true;
    this.net?.send({ t: 'profReq', id });
  }

  sendTo(a, msg) {
    if (a === this.me) { this.clientMessage(msg); return; }
    if (a.peer && this.net) this.net.send(a.peer, msg);
  }

  invSummary(a) { return a.inv ? { held: a.inv.heldId() } : null; }

  sendInv(a) {
    if (a === this.me) { a.inv.touch(); return; }
    if (a.peer) this.net.send(a.peer, { t: 'inv', slots: a.inv.slots, armor: a.inv.armor, sel: a.inv.selected });
  }

  snapshot() {
    const list = [];
    for (const a of this.actors.values()) {
      const p = a.body.pos;
      const f = (a.body.sneaking ? 1 : 0) | (a.body.sprinting ? 2 : 0) | (a.body.flying ? 4 : 0) | (a.body.onGround ? 8 : 0) | (a.swing > 0.9 ? 16 : 0) | (a.alive ? 32 : 0) | (a.hurtTime > 0 ? 64 : 0) | (a.data.solid ? 128 : 0);
      list.push([a.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +a.yaw.toFixed(2), +a.pitch.toFixed(2), f, this.heldOf(a), Math.ceil(a.hp), this.armorOf(a)]);
    }
    return { t: 'snap', n: this.tickN, a: list };
  }

  heldOf(a) { return a.human && a !== this.me ? a.netHeld ?? null : a.inv?.heldId() ?? null; }
  armorOf(a) {
    if (a.human && a !== this.me) return a.netArmor ?? null;
    const ar = a.inv?.armor;
    if (!ar || !ar.some(Boolean)) return null;
    const tier = (s) => (s ? getItem(s.id)?.mat : null);
    return { top: tier(ar[1]) ?? tier(ar[0]) ?? 'leather', legs: tier(ar[2]) ?? tier(ar[3]) ?? 'leather' };
  }

  // ============================================================ networking: client

  async startClient(sess) {
    try { await prepareMods(this); } catch (e) { console.warn('[mods]', e); }   // a joiner drops its own mods and waits for the host's
    this.peer = sess.peer;
    this.attachClientLink(sess.link);
    const p = getProfile();
    const welcome = await new Promise((res, rej) => {
      this.welcomeWait = res;
      this.welcomeFail = rej;   // the host refused us (full, started, banned)
      setTimeout(() => rej(new Error('The host did not answer')), 12000);
      this.net.send({ t: 'hello', name: p.name, look: fullLook(p), cos: this.myCos(), level: p.level, prof: publicCard(myCode()) });
    });
    if (this.modsLoading) await this.modsLoading;   // the host's mod blocks exist before the world is built
    this.seed = welcome.seed;
    this.saveData = welcome.save;
    if (welcome.teamSize != null) this.opts.teamSize = welcome.teamSize;
    if (welcome.map != null) this.opts.map = welcome.map;
    this.buildWorld();
    // Kept in the edit list too: a client that becomes the host knows every change.
    for (const [i, id] of welcome.edits) { this.world.applyEdit(i, id); this.edits.set(i, id); }
    this.hmRoom = welcome.room ?? null;
    this.setupView();
    for (const info of welcome.actors) {
      const a = this.addActor(new Actor(info));
      if (info.id === welcome.you) this.me = a;
    }
    this.myId = welcome.you;
    this.me.prof = publicCard(myCode());
    for (const a of this.actors.values()) if (a.human && a !== this.me) this.askProfile(a.id);   // so "recently played with" knows them
    this.views.get(this.myId).isMe = true;
    this.views.get(this.myId).rebuild();
    this.state = welcome.state;
    this.roomCode = welcome.code;
    this.roomSlot = welcome.slot ?? this.opts.slot ?? null;
    this.snaps = [];
    if (welcome.time != null) this.setTime(welcome.time);
    for (const m of this.pending ?? []) this.clientMessage(m);
    this.pending = null;
    this.afterStart();
    watchHost(this);
  }

  // The link to the host (again after a host switch). Only the current
  // link's closing counts: an old one may report its end much later.
  attachClientLink(link) {
    this.net = new ClientNet(this.peer, link, { message: (m) => this.clientMessage(m), closed: (why) => { if (this.net?.link === link) this.lostHost(why); } });
    if (this.hud) watchHost(this);
  }

  lostHost(why) {
    if (this.disposed || this.state === 'ended') return;
    // Still joining (no game screen yet): fail the start instead.
    if (!this.hud) { this.welcomeFail?.(Object.assign(new Error(why || 'Lost connection to the host'), { userMessage: true })); return; }
    if (this.kickedWhy) { this.endWith({ title: 'KICKED', text: this.kickedWhy, won: false, noReward: true }); return; }
    if (this.role !== 'client' || this.migrating) return;
    // Someone takes over as host (migrate.js); only if that fails, the game ends.
    migrate(this, why).then((ok) => { if (!ok && this.role === 'client') this.disconnected(why); }, (e) => { console.warn('[migrate]', e); this.disconnected(why); });
  }

  disconnected(why) {
    if (this.disposed || this.state === 'ended') return;
    this.endWith({ title: 'DISCONNECTED', text: `Lost connection to the host${why ? ` (${why})` : ''}.`, won: false, noReward: true });
  }

  clientMessage(m) {
    if (m.t === 'mods') { clientMods(this, m); return; }   // the host's mods arrive before the welcome
    if (m.t === 'welcome') { this.welcomeWait?.(m); return; }
    if (clientMigrationMessage(this, m)) return;   // successor order, backups (migrate.js)
    // Refused before we even had a world: fail the start with the host's reason.
    if (m.t === 'reject' && !this.world) { this.welcomeFail?.(Object.assign(new Error(String(m.why ?? 'The host refused the connection').slice(0, 120)), { userMessage: true })); return; }
    if (!this.world && this.role === 'client') { (this.pending ??= []).push(m); return; }
    switch (m.t) {
      case 'snap': if (this.role === 'client') { this.snaps.push({ time: performance.now(), ...m }); if (this.snaps.length > 30) this.snaps.shift(); } break;
      case 'actor': {
        const a = this.actors.get(m.info.id);
        if (a) { Object.assign(a, { name: m.info.name, team: m.info.team, look: m.info.look, cos: m.info.cos, color: m.info.color, disguise: m.info.disguise, spectator: m.info.spectator }); }
        else if (this.role === 'client') { this.addActor(new Actor(m.info)); if (m.info.human) this.askProfile(m.info.id); }
        break;
      }
      case 'gone': { const a = this.actors.get(m.id); if (a && this.role === 'client') this.removeActor(a); break; }
      case 'tp': this.teleport(this.me, m.x, m.y, m.z, m.yaw, true); if (m.fly !== undefined) { this.me.body.canFly = m.fly; this.me.body.flying = m.fly; } break;
      case 'kb': { const v = this.me.body.vel;
        if (m.flat) { v.x = v.x * 0.6 + m.v[0]; v.z = v.z * 0.6 + m.v[2]; const h = Math.hypot(v.x, v.z); if (h > 1.0) { v.x *= 1.0 / h; v.z *= 1.0 / h; } this.me.body.kbT = Math.max(this.me.body.kbT ?? 0, 8); break; }
        v.x = v.x * 0.5 + m.v[0]; v.y = Math.min(0.42, v.y * 0.5 + m.v[1]); v.z = v.z * 0.5 + m.v[2]; this.me.body.kbT = 8; break; }
      case 'me': {
        const me = this.me;
        if (m.hp < me.hp - 0.01) { this.hud.hurt(); play('hurt'); me.hurtTime = 10; }
        me.hp = m.hp; me.maxHp = m.max ?? me.maxHp;
        if (m.alive !== undefined && m.alive !== me.alive) { me.alive = m.alive; if (!m.alive) this.onLocalDeath(m.why, +m.secs || 0); else this.hud.setDeath(false); }
        if (m.spec !== undefined) { me.spectator = m.spec; me.body.canFly = m.spec || this.rules.fly; if (m.spec) me.body.flying = true; }
        if (m.speed !== undefined) me.speedMul = m.speed;
        if (m.food !== undefined) me.food = m.food;
        break;
      }
      case 'inv': { const inv = this.me.inv; inv.slots = m.slots; inv.armor = m.armor; if (m.sel != null) inv.selected = m.sel; inv.touch(); break; }
      case 'give': this.me.inv.add(m.id, m.n, m.extra ?? {}); break;
      case 'blk': if (this.role === 'client') this.world.set(m.x, m.y, m.z, m.id, m.placed); break;
      case 'blks': if (this.role === 'client') { const b = m.b; for (let i = 0; i + 4 < b.length; i += 5) this.world.set(b[i], b[i + 1], b[i + 2], b[i + 3], !!b[i + 4]); } break;
      case 'fx': this.playFx(m.fx); break;
      case 'hud': this.hudData = m.d; break;
      case 'state': this.state = m.state; break;
      case 'chest':
        if (!m.live) { this.openChestUI(m.key, m.slots); break; }
        // Someone else changed the chest we have open: show their change.
        if (this.invUI?.open && this.invUI.side?.key === m.key && this.invUI.side.kind === 'chest') { this.invUI.side.slots = m.slots; this.invUI.render(); }
        break;
      case 'drops': this.drops = new Map(m.d.map((d) => [d.id, d])); break;
      case 'time': this.setTime(m.v); break;
      case 'end': this.showEnd(m.r); break;
      case 'rules': Object.assign(this.rules, m.r); if (m.r.fly !== undefined && this.me?.body) { this.me.body.canFly = !!m.r.fly || !!this.me.spectator; if (!m.r.fly) this.me.body.flying = false; } break;
      case 'reject': this.disconnected(m.why); break;   // (before the welcome it is handled above)
      case 'prof': {   // a profile card we asked for (cleaned again here: never trust the wire)
        const c = cleanCard(m.prof), a = this.actors.get(m.id);
        if (a && c) { c.name = a.name; c.level = a.level ?? c.level; a.prof = c; rememberPlayer(c); }
        if (a) a.profAsked = 'done';
        this.ingame?.onProfile?.(m.id);
        break;
      }
      case 'kicked': this.kickedWhy = String(m.why ?? 'The host removed you from the room').slice(0, 120); break;
      default: if (!this.mode.onClientMessage?.(this, m) && !this.veh?.clientMessage(m)) throwClientMessage(this, m);
    }
  }

  // Apply interpolated snapshots to everyone except me (client only).
  applySnaps() {
    if (!this.snaps?.length) return;
    const renderAt = performance.now() - 110;
    let a = null, b = null;
    for (let i = this.snaps.length - 1; i >= 0; i--) {
      if (this.snaps[i].time <= renderAt) { a = this.snaps[i]; b = this.snaps[i + 1] ?? a; break; }
    }
    if (!a) { a = b = this.snaps[0]; }
    const k = b === a ? 0 : clamp((renderAt - a.time) / (b.time - a.time), 0, 1);
    const bm = new Map(b.a.map((r) => [r[0], r]));
    for (const ra of a.a) {
      const act = this.actors.get(ra[0]);
      if (!act || act === this.me) {
        if (act === this.me) this.me.netHp = ra[8];
        continue;
      }
      const rb = bm.get(ra[0]) ?? ra;
      // A bot this machine runs for the host (helpers.js): only its health comes from here.
      if (act.hxLocal) { act.alive = !!(rb[6] & 32); act.hp = rb[8]; continue; }
      const L = (i) => ra[i] + (rb[i] - ra[i]) * k;
      const body = act.body;
      body.prev.x = body.pos.x; body.prev.y = body.pos.y; body.prev.z = body.pos.z;
      body.pos.x = L(1); body.pos.y = L(2); body.pos.z = L(3);
      let dy = rb[4] - ra[4]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      act.yaw = ra[4] + dy * k; act.pitch = L(5);
      const f = rb[6];
      body.sneaking = !!(f & 1); body.sprinting = !!(f & 2); body.flying = !!(f & 4); body.onGround = !!(f & 8);
      if (f & 16) act.swing = Math.max(act.swing, 0.95);
      act.alive = !!(f & 32);
      act.hurtTime = f & 64 ? 5 : 0;
      act.data.solid = !!(f & 128);
      act.netHeld = rb[7]; act.hp = rb[8]; act.netArmor = rb[9];
      act.speedEst = Math.hypot(rb[1] - ra[1], rb[3] - ra[3]) / Math.max(0.05, (b.time - a.time) / 1000 || 0.1);
    }
  }

  // ============================================================ effects

  // Visual/sound event: plays here and (host) goes to every client.
  fxAll(fx) { this.playFx(fx); if (this.role === 'host') this.net.broadcast({ t: 'fx', fx }); }

  playFx(fx) {
    switch (fx.k) {
      case 'hit': this.particles?.burst(fx.x, fx.y, fx.z, fx.crit ? [255, 230, 120] : [255, 80, 80], fx.crit ? 14 : 6, { spread: 0.3, speed: 3 }); play(fx.crit ? 'crit' : 'hit'); onHitFx(this, fx); break;
      // shootfx draws the tracer from the gun's muzzle (no second line from the eye).
      case 'shot': if (this.near(fx.a, 24)) play('shoot'); onShotFx(this, fx); break;
      case 'splat': this.particles?.burst(fx.x, fx.y, fx.z, fx.rgb ?? [120, 255, 120], 8, { spread: 0.2, speed: 2 }); onHitFx(this, fx); break;
      case 'burst': this.particles?.burst(fx.x, fx.y, fx.z, fx.rgb, fx.n ?? 12, fx.o ?? {}); break;
      case 'block': this.particles?.blockBurst(fx.x, fx.y, fx.z, fx.id); if (this.near(fx, 20)) play('break'); break;
      case 'weather': import('./commands.js').then((m) => m.setWeather(this, fx.w)).catch(() => {}); break;
      case 'sound': if (!fx.at || this.near(fx.at, fx.r ?? 24)) play(fx.name); break;
      case 'kill': this.hud.kill(fx.html); break;
      case 'chat': this.hud.chat(fx.html); break;
      case 'title': if (!fx.to || fx.to === this.myId) this.hud.showTitle(fx.main, fx.sub ?? '', fx.sec ?? 2.5, fx.color ?? '#fff'); break;
      case 'action': if (!fx.to || fx.to === this.myId) this.hud.showAction(fx.html, fx.sec ?? 2); break;
      case 'callout': this.hud.callout(fx.html); break;
      case 'boom': this.particles?.burst(fx.x, fx.y, fx.z, [255, 160, 60], 40, { spread: 1.2, speed: 8 }); play('boom'); break;
      case 'music': setMusic(fx.name); break;
      default:
        if (fx.k === 'tnt' && !this.mobFx) installMobFx(this);   // lit TNT in a mode without creatures
        if (!this.mode.onFx?.(this, fx) && !this.veh?.fx(fx)) fluidFx(this, fx) || throwFx(this, fx) || mobFxEvent(this, fx);
    }
  }

  near(p, r) { const m = this.me.body.pos; return Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) < r; }

  tracer(a, b, color) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    this.fx.add(line);
    this.tracers.push({ obj: line, life: 0.12 });
    this.particles?.burst(b.x, b.y, b.z, [(color >> 16) & 255, (color >> 8) & 255, color & 255], 3, { spread: 0.08, speed: 1.2, size: 0.07 });
  }

  // Helpers for modes.
  title(to, main, sub = '', sec = 2.5, color = '#fff') { this.fxAll({ k: 'title', to: to?.id ?? null, main, sub, sec, color }); }
  action(to, html, sec = 2) { this.fxAll({ k: 'action', to: to?.id ?? null, html, sec }); }
  sound(name, at = null) { if (at) this.fxAll({ k: 'sound', name, at }); else play(name); }
  systemChat(html) { this.fxAll({ k: 'chat', html: `<span class="sys">${html}</span>` }); }
  chat(a, text) {
    const col = a.team >= 0 ? TEAMS[a.team]?.css : '#ffe066';
    this.fxAll({ k: 'chat', html: `<b style="color:${col}">${esc(a.name)}</b> ${esc(text)}` });
  }
  // Chat line or /command from a player (host).
  say(a, text) {
    if (text.startsWith('/')) { runCommand(this, a, text); return; }
    this.chat(a, text.slice(0, 120));
  }

  // A private system message to one player.
  tell(a, html) {
    const fx = { k: 'chat', html: `<span class="sys">${html}</span>` };
    if (a === this.me) this.playFx(fx); else if (a.peer && this.net) this.net.send(a.peer, { t: 'fx', fx });
  }

  // Per-player rule changes from commands (fly, creative...).
  setPlayerRules(a, rules) {
    if (a === this.me) Object.assign(this.rules, rules);
    else if (a.peer) this.net.send(a.peer, { t: 'rules', r: rules });
    if (rules.fly !== undefined && a === this.me && this.me.body) { this.me.body.canFly = !!rules.fly || !!this.me.spectator; if (!rules.fly) this.me.body.flying = false; }
  }

  // Queued into the per-tick block batch (also covers raw world.put edits).
  broadcastBlock(x, y, z) { if (this.role === 'host') this.queueBlock(this.world.idx(x, y, z), x, y, z, null); }
  queueBlock(i, x, y, z, from) {
    const q = (this.outBlocks ??= new Map()), prev = q.get(i);
    q.set(i, [x, y, z, from != null && (!prev || prev[3] === from) ? from : null]);
  }
  // Host, end of every tick: send the queued block changes as one 'blks'
  // message [x, y, z, id, placed, ...] (skipping a player's own edit for them).
  flushBlocks() {
    const q = this.outBlocks;
    if (!q?.size || !this.net) return;
    this.outBlocks = new Map();
    const w = this.world, all = [], own = new Map();
    for (const [, [x, y, z, from]] of q) {
      const row = [x, y, z, w.get(x, y, z), w.isPlaced(x, y, z) ? 1 : 0];
      all.push(row);
      if (from != null) { if (!own.has(from)) own.set(from, new Set()); own.get(from).add(row); }
    }
    if (this.relayBlocks?.(all)) return;   // big Raid games: one copy through the helpers (helpers.js)
    for (const [id, link] of this.net.links) {
      const skip = own.get(id);
      const list = skip ? all.filter((r) => !skip.has(r)) : all;
      if (list.length) link.send({ t: 'blks', b: list.flat() });
    }
  }
  syncMe(a) { if (a.peer && this.net) this.net.send(a.peer, { t: 'me', hp: a.hp, speed: a.speedMul }); }

  killFeed(killer, victim, how = '') {
    const c = (a) => (a.team >= 0 ? TEAMS[a.team]?.css : '#fff');
    this.fxAll({ k: 'kill', html: killer ? `<b style="color:${c(killer)}">${esc(killer.name)}</b> <i>${how || ICON.sword}</i> <b style="color:${c(victim)}">${esc(victim.name)}</b>` : `<i>${ICON.skull}</i> <b style="color:${c(victim)}">${esc(victim.name)}</b> ${how}` });
  }

  // ============================================================ simulation

  frame(dt) {
    if (!this.world) return;
    this.t += dt;
    this.acc += dt;
    let n = 0;
    while (this.acc >= TICK && n++ < 5) { this.acc -= TICK; this.step(TICK); }
    if (this.acc > TICK * 5) this.acc = 0;
    this.lookInput();
    if (this.role === 'client') this.applySnaps();
    this.render(dt, this.acc / TICK);
    // Clicks and key presses are read by the 20 Hz ticks, but frames come
    // faster: only clear them once a tick has seen them (clearing every frame
    // lost about 2 of 3 clicks at 60 fps, so melee hits often did nothing).
    // Mouse movement is read every frame (lookInput), so that always resets.
    if (n > 0) this.input.endFrame();
    else this.input.mouse.dx = this.input.mouse.dy = 0;
  }

  step() {
    if (this.disposed) return;
    this.tickN++;
    const me = this.me;
    const host = this.role !== 'client';

    if (!this.ui && this.state !== 'ended') this.localControls();
    else { me.input.forward = me.input.strafe = 0; me.input.jump = me.input.sneak = me.input.sprint = false; if (me.alive && !me.spectator) this.gunTick(me); }   // a reload carries on behind the inventory / menu

    // My own body always runs here.
    this.simBody(me);

    if (host) {
      if (this.state === 'lobby') {
        const need = this.botsAllowed() || NO_BOT_MODES.has(this.mode.id) ? 1 : (this.mode.minPlayers ?? 2);
        if (this.humanCount() < need) this.lobbyLeft = Math.max(this.lobbyLeft, (this.lobbyKind === 'private' ? 120 : (this.mode.lobbyTime ?? 15)) * TPS);
        if (--this.lobbyLeft <= 0 || (this.lobbyKind === 'quick' && this.humanCount() >= this.maxPlayers())) this.begin();
        else if (this.lobbyLeft % 20 === 0) this.hudData = null;
      }
      for (const a of this.actors.values()) {
        if (a === me || (a.human && a.peer)) continue;
        // Far-away bots can sleep (no thinking, no physics) so big worlds can hold many.
        if (a.kind === 'bot' && this.mode.botAsleep?.(this, a)) continue;
        this.gunTick(a);
        // A helper's machine thinks for and moves this bot (helpers.js, big Raid games).
        if (a.hxBy) { this.tickEffects(a); continue; }
        a.brain?.tick();
        this.simBody(a);
      }
      for (const a of this.actors.values()) this.lifeTick(a);
      this.dropTick();
      if (this.state === 'playing') this.mode.tick?.(this);
      if (this.state === 'playing' || this.mode.buildInLobby) { tickFluids(this); tickThrowables(this); farmTick(this); }
      if (this.role === 'host') {
        if (this.tickN % 2 === 0) this.net.broadcastFast(this.snapshot());
        if (this.tickN % 10 === 0) this.sendHuds();
        if (this.tickN % 20 === 0 && this.drops.size) this.net.broadcast({ t: 'drops', d: [...this.drops.values()] });
      }
      if (this.mode.persist && this.tickN % (TPS * 60) === 0) this.persist();
    } else {
      this.localLifeTick();
      if (this.tickN % 1 === 0) this.sendState();
    }
    for (const fn of this.tickHooks) fn();
    if (this.role === 'host') { this.flushBlocks(); this.watchChests(); hostMigrationTick(this); }   // block changes of this tick in one message; open chests stay in sync
    for (const a of this.actors.values()) { if (a.swing > 0) a.swing = Math.max(0, a.swing - 1 / 6); if (a.hurtTime > 0) a.hurtTime--; if (a.invuln > 0) a.invuln--; }
  }

  simBody(a) {
    this.tickEffects(a);
    if (!a.alive && !a.spectator) return;
    const b = a.body;
    a.input.yaw = a.yaw;
    const speed = a.speedMul * (a.def?.speed ?? 1) * (a.effects?.speed ? 1 + 0.2 * a.effects.speed.lv : 1)
      * (a.effects?.slow ? Math.max(0.3, 1 - 0.15 * a.effects.slow.lv) : 1) * (a.moveK ?? 1);   // slowness potion, raised shield
    if (a.spectator) { b.canFly = true; b.flying = true; }
    // Mobs that steer their own body (Survival's dragon, wisps, shellboxes):
    // the mode moves them, no physics here.
    if (a.def?.selfMoved) { a.walkedTick = 0; return; }
    // Survival dimensions: Glider Wings in the chest slot, levitation effect.
    b.glider = !!getItem(a.inv?.armor?.[1]?.id)?.glide;
    b.levitate = !!a.effects?.levitate;
    if (a.def?.fly && a.alive) this.flyMob(a);
    const before = b.pos.y;
    b.tick(this.world, a.input, speed, Math.max(a.jumpBoost ?? 0, a.effects?.jump?.lv ?? 0));
    // Jump pads.
    if (b.onGround) {
      const under = BLOCKS[this.world.get(Math.floor(b.pos.x), Math.floor(b.pos.y - 0.1), Math.floor(b.pos.z))];
      if (under.bounce) { b.vel.y = under.bounce; b.onGround = false; if (a === this.me) play('whoosh'); }
    }
    // Trampolines (the physics did the bounce): a boing and a puff of colour.
    if (b.bounced) {
      const p = b.pos, big = b.bounced > 4;
      if (a === this.me) play('boing', { vol: big ? 0.9 : 0.6 });
      else if (this.role !== 'client' && this.me && Math.hypot(p.x - this.me.pos.x, p.y - this.me.pos.y, p.z - this.me.pos.z) < 18) this.fxAll({ k: 'sound', name: 'boing', at: { x: p.x, y: p.y, z: p.z }, r: 18 });
      this.particles?.burst(p.x, p.y + 0.05, p.z, [[255, 90, 180], [255, 210, 63], [43, 184, 188]][b.bounceN % 3], big ? 10 : 6, { spread: 0.45, speed: 2.2, size: 0.12 });
    }
    a.walkedTick = b.walked;
    if (b.landedFrom > 0 && a === this.me && b.landedFrom > 1.5) play('land');
    void before;
  }

  flyMob(a) {
    // Hover a few blocks above the ground (or the target) and swoop down to bite.
    const b = a.body, w = this.world;
    const ground = w.surface(Math.floor(b.pos.x), Math.floor(b.pos.z), Math.min(w.sy - 1, Math.floor(b.pos.y + 4)));
    const target = a.brain?.seen;
    let want = ground + 6;
    if (target && Math.hypot(target.x - b.pos.x, target.z - b.pos.z) < 5) want = target.y + 1;
    a.input.jump = b.pos.y < want - 0.5;
    a.input.sneak = b.pos.y > want + 0.8;
  }

  // Health, hazards, regen, hunger (host-side for everyone it simulates).
  lifeTick(a) {
    if (!a.alive || a.spectator) return;
    const remote = a.human && a.peer;
    const b = a.body;
    // Knocked off / knocked into a deadly fall: the last attacker gets the kill.
    const knocker = a.lastHurtBy && this.tickN - a.lastHurtAt < 200 ? a.lastHurtBy : null;
    if (b.pos.y < (this.map.voidY ?? this.rules.voidY)) { this.damage(a, 1000, 'void', knocker); return; }
    if (!remote) {
      if (b.landedFrom > 0 && this.rules.fall && !a.mob) {
        const d = fallDamage(b.landedFrom);
        if (d > 0) this.damage(a, d, 'fall', knocker);
      }
    } else if (b.onGround && a.lastFall > 3.5 && this.rules.fall) {
      this.damage(a, fallDamage(a.lastFall), 'fall', knocker);
    }
    if (remote) a.lastFall = b.onGround ? 0 : Math.max(a.lastFall ?? 0, b.fallDistance);
    // Touching lava / cactus.
    if (this.tickN % 10 === 0) {
      const ids = [this.world.get(Math.floor(b.pos.x), Math.floor(b.pos.y + 0.2), Math.floor(b.pos.z)), this.world.get(Math.floor(b.pos.x), Math.floor(b.pos.y - 0.2), Math.floor(b.pos.z))];
      // (mod liquids: burns false = hurts without fire, e.g. acid; src/mods)
      // (burns on a solid block, e.g. a lit campfire: weaker fire that sets you alight)
      for (const id of ids) { const bl = BLOCKS[id]; if (bl.damage || bl.burns) { if (bl.damage) this.damage(a, bl.damage, bl.liquid ? (bl.burns === false ? 'acid' : 'lava') : bl.burns ? 'fire' : 'cactus'); if (bl.liquid && bl.burns !== false) a.data.burnUntil = this.tickN + 80; else if (bl.burns && !bl.liquid) a.data.burnUntil = Math.max(a.data.burnUntil ?? 0, this.tickN + 50); break; } }
      // Still on fire after leaving lava (water puts it out).
      if (a.data.burnUntil > this.tickN) {
        if (b.inWater && !BLOCKS[ids[0]]?.damage) a.data.burnUntil = 0;
        else if (this.tickN % 20 === 0 && !BLOCKS[ids[0]]?.damage && !BLOCKS[ids[1]]?.damage) this.damage(a, 1, 'burn');
      }
    }
    // Drowning (modes with hunger, or rules.drown): 15 s of air with the
    // head under water, then 2 damage a second. Air comes back fast above.
    if (!a.mob && (this.rules.drown ?? this.rules.hunger) && !b.flying) {
      const head = BLOCKS[this.world.get(Math.floor(b.pos.x), Math.floor(b.pos.y + 1.62), Math.floor(b.pos.z))];
      const wet = !!head?.liquid && head.fluid !== 'lava' && !head.damage;
      a.air = wet ? Math.max(0, (a.air ?? AIR_MAX) - 1) : Math.min(AIR_MAX, (a.air ?? AIR_MAX) + 5);
      if (wet && a.air <= 0 && this.tickN % 20 === 0 && !a.effects?.water_breathing) this.damage(a, 2, 'drown');
    }
    // Natural regen.
    if (this.rules.regen && a.hp < a.maxHp && this.tickN % (this.rules.hunger ? 80 : 50) === 0 && (!this.rules.hunger || a.food >= 18) && this.tickN - a.lastHurtAt > 100) {
      this.heal(a, 1);
    }
    if (this.rules.hunger && !a.mob && !remote && !a.data?.creative) {
      a.exh = (a.exh ?? 0) + (b.sprinting ? 0.016 : 0.004) + (b.jumped ? 0.05 : 0);
      if (a.exh > 4) { a.exh = 0; if (a.saturation > 0) a.saturation = Math.max(0, a.saturation - 1); else a.food = Math.max(0, a.food - 1); }
      if (a.food <= 0 && this.tickN % 80 === 0 && a.hp > 1) this.damage(a, 1, 'starve');
    }
    // Eating (bots and the local player).
    if (a.eating >= 0) {
      const it = getItem(a.inv?.heldId());
      if (!it || (it.kind !== 'food' && it.kind !== 'potion')) a.eating = -1;
      else if (++a.eating >= 24) { if (it.kind === 'potion') this.drink(a, it); else this.finishEating(a, it); a.eating = -1; }
    }
    // Burning in daylight (night monsters).
    if (a.def?.burnsInDay && this.timeOfDay != null && this.timeOfDay > 0.3 && this.timeOfDay < 0.7 && this.tickN % 20 === 0) this.damage(a, 2, 'sun');
  }

  // Client: the parts of life we simulate for ourselves (hunger, eating).
  localLifeTick() {
    const a = this.me;
    if (!a.alive) return;
    if (this.rules.hunger) {
      const b = a.body;
      a.exh = (a.exh ?? 0) + (b.sprinting ? 0.016 : 0.004) + (b.jumped ? 0.05 : 0);
      if (a.exh > 4) { a.exh = 0; if (a.saturation > 0) a.saturation--; else a.food = Math.max(0, a.food - 1); }
    }
    if (a.eating >= 0) {
      const it = getItem(a.inv.heldId());
      if (!it || (it.kind !== 'food' && it.kind !== 'potion')) a.eating = -1;
      else if (it.kind === 'potion') { if (++a.eating >= 24) a.eating = -1; }   // the host pours it in
      else if (++a.eating >= 24) { a.food = Math.min(20, a.food + it.food); a.saturation = Math.min(a.food, a.saturation + it.saturation); a.inv.removeAt(a.inv.selected, 1); play('burp'); a.eating = -1; }
    }
  }

  sendState() {
    const me = this.me, b = me.body;
    const f = (b.sneaking ? 1 : 0) | (b.sprinting ? 2 : 0) | (b.flying ? 4 : 0) | (b.onGround ? 8 : 0) | (me.swing > 0.9 ? 16 : 0);
    const msg = { t: 'st', p: [+b.pos.x.toFixed(3), +b.pos.y.toFixed(3), +b.pos.z.toFixed(3)], v: [b.vel.x, b.vel.y, b.vel.z], r: [me.yaw, me.pitch], f, h: me.inv.heldId(), a: this.armorOf(me), food: me.food, fd: b.fallDistance };
    this.net.sendFast(msg);
    if (me.inv.version !== this.sentInv) { this.sentInv = me.inv.version; this.net.send({ t: 'inv', slots: me.inv.slots, armor: me.inv.armor, sel: me.inv.selected }); }
  }

  sendHuds() {
    for (const a of this.actors.values()) {
      if (!a.human || a === this.me) continue;
      const d = this.mode.hud?.(this, a) ?? null;
      this.net.send(a.peer, { t: 'hud', d });
      this.net.send(a.peer, { t: 'me', hp: a.hp, max: a.maxHp, alive: a.alive, spec: a.spectator, speed: a.speedMul });
    }
  }

  // ============================================================ combat (host)

  isEnemy(a, b) {
    if (a === b || !b.alive || b.spectator || !a.alive) return false;
    if (this.mode.isEnemy) return this.mode.isEnemy(this, a, b);
    if (a.mob && b.mob) return false;
    if (a.mob) { const h = a.def.hostile; return h === 'always' || (h === 'provoked' && a.lastHurtBy === b && this.tickN - a.lastHurtAt < 400) || (h === 'night' && this.isNight()); }
    if (b.mob) return true;
    if (!this.rules.pvp) return false;
    return a.team < 0 || a.team !== b.team || this.rules.friendlyFire;
  }

  isNight() { return this.timeOfDay != null && (this.timeOfDay < 0.22 || this.timeOfDay > 0.78); }

  // Melee: returns true if it landed. On clients, asks the host.
  attack(a, t, o = {}) {
    if (this.role === 'client' && a === this.me) {
      if (!t.alive || t.spectator) return false;
      this.net.send({ t: 'hit', id: t.id, crit: o.crit });
      a.swing = 1;
      return true;
    }
    if (!t.alive || !this.isEnemy(a, t) || this.state !== 'playing') return false;
    const ex = a.body.pos.x, ey = a.body.pos.y + 1.62, ez = a.body.pos.z;
    const cx = clamp(ex, t.body.pos.x - t.body.hw, t.body.pos.x + t.body.hw);
    const cy = clamp(ey, t.body.pos.y, t.body.pos.y + t.body.h);
    const cz = clamp(ez, t.body.pos.z - t.body.hw, t.body.pos.z + t.body.hw);
    const reach = (a.mob ? (a.def.reach ?? 1.8) + 1 : 3.2) + (o.remote ? 1.2 : 0);
    // o.ray: the local player's crosshair ray already reached the target
    // before any block (updateTarget), so the click counts as it looked: no
    // second guess from the eye to a box corner (that missed villagers in
    // doorways and under roofs).
    const byRay = o.ray != null && o.ray <= 3.5;
    if (!byRay && Math.hypot(cx - ex, cy - ey, cz - ez) > reach) return false;
    // No hitting through walls: the eye must see some part of the target
    // (the nearest point, or the head, chest or legs).
    if (!byRay) {
      const P = t.body.pos, H = t.body.h;
      const seen = canSee(this.world, ex, ey, ez, cx, cy, cz) || [0.9, 0.6, 0.3].some((f) => canSee(this.world, ex, ey, ez, P.x, P.y + H * f, P.z));
      if (!seen) return false;
    }
    a.swing = 1;
    if (t.invuln > 0) return false;
    const item = getItem(a.mob ? null : (a.human && a.peer ? a.netHeld : a.inv?.heldId()));
    let dmg = a.mob ? a.def.damage : 1;
    if (item?.kind === 'sword') dmg = item.damage;
    else if (item?.kind === 'axe') dmg = 3 + item.tier;
    else if (item?.kind === 'pickaxe' || item?.kind === 'shovel') dmg = 2 + item.tier * 0.5;
    const crit = o.crit ?? (!a.body.onGround && a.body.vel.y < 0 && !a.body.inWater);
    if (crit) dmg *= 1.5;
    if (a.effects?.strength) dmg += 3 * a.effects.strength.lv;
    dmg = this.mode.onHit ? this.mode.onHit(this, a, t, dmg, { melee: true, item }) : dmg;
    if (dmg === false || dmg == null) return false;
    t.invuln = 10;
    const kb = (item?.knockback ?? 0) + (a.body.sprinting ? 1 : 0);
    this.damage(t, dmg, 'melee', a);
    const d = Math.hypot(a.body.pos.x - t.body.pos.x, a.body.pos.z - t.body.pos.z) || 1;
    this.knock(t, (t.body.pos.x - a.body.pos.x) / d, (t.body.pos.z - a.body.pos.z) / d, 0.4 + kb * 0.5, kb ? 0.1 : 0, this.mode.meleeKnock?.(this, a, t) ?? 1);
    if (a.body.sprinting) a.body.sprinting = false;   // sprint reset, like 1.8 (W-tap to sprint again)
    this.fxAll({ k: 'hit', x: t.body.pos.x, y: t.body.pos.y + 1.1, z: t.body.pos.z, crit, dmg, by: a.id, target: t.id });
    if (a === this.me) this.hud.hit(crit);
    else if (a.peer) this.net.send(a.peer, { t: 'fx', fx: { k: 'action', html: '', sec: 0 } });
    return true;
  }

  // Push away horizontally and up (Minecraft knockBack()).
  knock(t, dx, dz, strength = 0.4, extraUp = 0, scale = 1) {
    const kbRes = (t.def?.boss ? 0.2 : 1) * scale;
    const vx = dx * strength * kbRes, vz = dz * strength * kbRes, vy = (0.4 + extraUp) * kbRes;
    if (t.human && t.peer) { this.net.send(t.peer, { t: 'kb', v: [vx, vy, vz] }); return; }
    const v = t.body.vel;
    v.x = v.x * 0.5 + vx; v.z = v.z * 0.5 + vz;
    v.y = Math.min(0.42, v.y * 0.5 + vy);
    t.body.kbT = Math.max(t.body.kbT ?? 0, 4);   // short: a sword hit pushes you, it shouldn't fling you off an island
    if (t === this.me && this.role === 'client') return;
    t.body.onGround = false;
  }

  // Host: remove a player (or bot) from the room; ban keeps them out.
  kick(t, why = '', ban = false) {
    if (!t || t === this.me || this.role === 'client') return false;
    if (ban && t.human) (this.bans ??= new Set()).add(t.name);
    this.systemChat(`<b>${esc(t.name)}</b> was ${ban ? 'banned' : 'kicked'} by the host${why ? `: ${esc(why)}` : ''}`);
    if (t.human && t.peer) {
      const peer = t.peer;
      this.net.send(peer, { t: 'kicked', why: `${ban ? 'You were banned from this room' : 'The host kicked you'}${why ? `: ${why}` : ''}` });
      setTimeout(() => this.net.links?.get(peer)?.close(), 300);
    } else this.removeActor(t);
    return true;
  }

  // A raised shield (hold right-click) stops melee hits and arrows from the front.
  shieldBlocks(by, t) {
    if (!by || !t?.data?.blocking || t.mob) return false;
    const held = getItem(t.human && t.peer ? t.netHeld : t.inv?.heldId());
    if (held?.kind !== 'shield') return false;
    const lx = -Math.sin(t.yaw), lz = -Math.cos(t.yaw);
    const dx = by.body.pos.x - t.body.pos.x, dz = by.body.pos.z - t.body.pos.z, d = Math.hypot(dx, dz) || 1;
    if ((dx * lx + dz * lz) / d < 0.15) return false;
    this.fxAll({ k: 'sound', name: 'impact', at: { x: t.body.pos.x, y: t.body.pos.y, z: t.body.pos.z }, r: 16 });
    this.fxAll({ k: 'burst', x: t.body.pos.x + lx * 0.6, y: t.body.pos.y + 1.2, z: t.body.pos.z + lz * 0.6, rgb: [220, 220, 230], n: 6, o: { spread: 0.2, speed: 1.5 } });
    return true;
  }

  // Bullet shove: a small push along the shot, never upward, and it doesn't
  // stack past a light stagger (rapid fire used to launch people into the air).
  shove(t, dx, dz, strength = 0.2) {
    const s = Math.min(1.0, strength) * (t.def?.boss ? 0.2 : 1);
    if (t.human && t.peer) { this.net.send(t.peer, { t: 'kb', v: [dx * s, 0, dz * s], flat: 1 }); return; }
    const v = t.body.vel;
    // Cancel any speed toward the shooter first (a charging zombie used to
    // just stop dead), then push back along the shot.
    const along = v.x * dx + v.z * dz;
    if (along < 0) { v.x -= along * dx; v.z -= along * dz; }
    v.x += dx * s; v.z += dz * s;
    const h = Math.hypot(v.x, v.z), cap = 1.0;
    if (h > cap) { v.x *= cap / h; v.z *= cap / h; }
    t.body.kbT = Math.max(t.body.kbT ?? 0, 8);   // a short stagger so their own steering doesn't cancel it at once
  }

  damage(t, amount, cause = 'generic', by = null) {
    if (this.role === 'client') return;
    if (!t.alive || t.spectator || amount <= 0 || (this.state !== 'playing' && cause !== 'void')) {
      if (cause === 'void' && t.alive) this.respawnLobby(t);
      return;
    }
    if (t.data.godMode) return;
    if ((cause === 'melee' || cause === 'arrow') && this.shieldBlocks(by, t)) return;
    let dmg = amount;
    if (t.effects?.fire_res && /lava|fire|burn|sun/.test(cause)) return;
    if (t.def?.fireImmune && /lava|fire|burn/.test(cause)) { t.data.burnUntil = 0; return; }   // mod mobs that live in lava
    if (cause === 'melee' || cause === 'gun' || cause === 'arrow') dmg = afterArmor(dmg, t.armorPoints?.() ?? 0);
    dmg = this.mode.onDamage ? this.mode.onDamage(this, t, dmg, cause, by) ?? dmg : dmg;
    if (dmg <= 0) return;
    // Absorption (from a totem): spare hearts that soak damage first.
    if (t.absorbHp > 0 && t.effects?.absorb) { const s = Math.min(t.absorbHp, dmg); t.absorbHp -= s; dmg -= s; if (dmg <= 0) { t.hurtTime = 10; if (t === this.me) play('hurt'); return; } }
    t.hp -= dmg;
    t.hurtTime = 10;
    if (by) { t.lastHurtBy = by; t.lastHurtAt = this.tickN; }
    if (t === this.me) { this.hud.hurt(); play('hurt'); }
    else if (t.human && t.peer) this.net.send(t.peer, { t: 'me', hp: Math.max(0, t.hp), max: t.maxHp });
    if (t.hp <= 0 && this.tryTotem(t, cause)) return;
    if (t.hp <= 0) this.kill(t, by, cause);
  }

  // Totem of Second Wind: a player or bot with one in the hotbar (there is no
  // offhand) cheats death once. Not from the void, admin/script kills, or in
  // modes where dying is a tag (rules.totems === false).
  tryTotem(t, cause) {
    if (!this.rules.totems || t.mob || !t.inv || cause === 'void' || cause === 'command' || cause === 'script') return false;
    if (this.mode.allowTotem && !this.mode.allowTotem(this, t, cause)) return false;
    const slot = t.inv.slots.findIndex((s, i) => i < 9 && s?.id === 'totem_second_wind');
    if (slot < 0) return false;
    t.inv.removeAt(slot, 1);
    t.inv.touch?.();
    t.hp = 2;                                  // one heart
    t.data.burnUntil = 0;                      // fire out
    t.effects = {};                            // bad effects gone, then the totem's own
    this.addEffect(t, 'regen', 20 * 12, 2);
    this.addEffect(t, 'absorb', 20 * 20, 1);
    this.addEffect(t, 'fire_res', 20 * 10, 1);
    t.absorbHp = 8;                            // four spare hearts
    t.invuln = Math.max(t.invuln ?? 0, 10);
    const p = t.body.pos;
    this.fxAll({ k: 'burst', x: p.x, y: p.y + 1.1, z: p.z, rgb: [255, 214, 74], n: 60, o: { spread: 0.9, speed: 6 } });
    this.fxAll({ k: 'burst', x: p.x, y: p.y + 1.4, z: p.z, rgb: [63, 224, 160], n: 40, o: { spread: 0.7, speed: 4.5, gravity: -3 } });
    this.fxAll({ k: 'sound', name: 'levelup', at: { x: p.x, y: p.y, z: p.z }, r: 32 });
    this.action(t.human ? t : null, '<b style="color:#ffd84a">Totem used!</b> You cheated death', 2.5);
    if (!t.human) this.systemChat(`<b>${esc(t.name)}</b> was saved by a Totem of Second Wind`);
    if (t === this.me) this.hud.setHotbar?.(t.inv);
    else if (t.human && t.peer) { this.net.send(t.peer, { t: 'me', hp: t.hp, max: t.maxHp }); this.sendInv(t); }
    this.mods?.event('totem', t);
    return true;
  }

  heal(t, n) {
    t.hp = Math.min(t.maxHp, t.hp + n);
    if (t.human && t.peer) this.net.send(t.peer, { t: 'me', hp: t.hp, max: t.maxHp });
  }

  kill(t, by, cause) {
    t.hp = 0;
    t.alive = false;
    t.deaths++;
    if (by && by !== t) { by.kills++; }
    const how = { void: 'knocked into the void', fall: 'fell too far', lava: 'tried to swim in lava', burn: 'burned to a crisp', fire: 'stood in a campfire', drown: 'drowned', starve: 'starved', sun: 'burned', cactus: 'hugged a cactus', vehicle: 'got run over', crash: 'crashed', explosion: 'blew up' }[cause];
    if (!t.mob) this.killFeed(by && by !== t ? by : null, t, by && by !== t ? (cause === 'void' ? ICON.fall : cause === 'gun' ? ICON.bullet : ICON.sword) : how ?? 'died');
    this.fxAll({ k: 'burst', x: t.body.pos.x, y: t.body.pos.y + 1, z: t.body.pos.z, rgb: t.mob ? [200, 60, 60] : [255, 255, 255], n: 24, o: { spread: 0.5, speed: 4 } });
    if (this.rules.dropOnDeath && t.inv) {
      for (const s of t.inv.slots) if (s) this.spawnDrop(s.id, s.count, t.body.pos.x, t.body.pos.y + 1, t.body.pos.z, { scatter: true });
      for (const s of t.inv.armor) if (s) this.spawnDrop(s.id, 1, t.body.pos.x, t.body.pos.y + 1, t.body.pos.z, { scatter: true });
      t.inv.clear(); t.inv.armor = [null, null, null, null]; this.sendInv(t);
    }
    if (t.mob && t.def.rareDrops) for (const [id, p] of t.def.rareDrops) if (Math.random() < p) this.spawnDrop(id, 1, t.body.pos.x, t.body.pos.y + 0.5, t.body.pos.z, { scatter: true });   // e.g. a Hexer's totem
    if (t.mob && t.def.drops) for (const [id, lo, hi] of t.def.drops) { const n = lo + Math.floor(Math.random() * (hi - lo + 1)); if (n) this.spawnDrop(id, n, t.body.pos.x, t.body.pos.y + 0.5, t.body.pos.z, { scatter: true }); }
    if (by?.brain && !t.mob) by.brain.say('kill');
    if (t.brain && !t.mob) t.brain.say('death');
    const res = this.mode.onDeath?.(this, t, by, cause) ?? {};
    if (t.mob) this.mods?.event('mobDeath', by, t.mob, t.body.pos.x, t.body.pos.y, t.body.pos.z);
    if (t.mob) { setTimeout(() => this.actors.has(t.id) && this.removeActor(t), 600); return; }
    const respawn = res.respawn !== undefined ? res.respawn : this.rules.respawn;
    if (t === this.me) this.onLocalDeath(respawn === false ? 'You are out! Spectating…' : `Respawning in ${Math.ceil(respawn / TPS)}…`, respawn === false ? 0 : respawn / TPS);
    if (t.human && t.peer) this.net.send(t.peer, { t: 'me', hp: 0, alive: false, why: respawn === false ? 'You are out! Spectating…' : `Respawning in ${Math.ceil(respawn / TPS)}…`, secs: respawn === false ? 0 : respawn / TPS });
    if (respawn === false) { this.setSpectator(t, true); return; }
    t.respawnAt = this.tickN + respawn;
    this.scheduleRespawn(t);
  }

  // Brings a dead actor back once the tick count reaches its respawnAt.
  scheduleRespawn(t) {
    const id = setInterval(() => {
      if (this.disposed || !this.actors.has(t.id) || this.role === 'client') { clearInterval(id); return; }
      if (t.alive) { clearInterval(id); return; }
      if (this.tickN >= t.respawnAt) { clearInterval(id); this.respawn(t); }
    }, 100);
  }

  respawn(t, pos = null) {
    if (this.state === 'ended') return;
    t.alive = true;
    t.hp = t.maxHp;
    t.food = 20;
    t.spectator = false;
    t.eating = -1;
    const sp = pos ?? this.mode.spawnPoint?.(this, t) ?? this.lobbySpawn();
    this.teleport(t, sp.x, sp.y, sp.z, sp.yaw);
    t.invuln = 40;
    this.mode.onRespawn?.(this, t);
    if (t === this.me) this.hud.setDeath(false);
    if (t.human && t.peer) this.net.send(t.peer, { t: 'me', hp: t.hp, alive: true, spec: false });
  }

  respawnLobby(t) {
    const sp = this.lobbySpawn();
    this.teleport(t, sp.x, sp.y, sp.z);
  }

  setSpectator(t, on) {
    t.spectator = on;
    t.hidden = on;
    if (on) { t.alive = false; t.body.canFly = true; t.body.flying = true; }
    if (t.human && t.peer) this.net.send(t.peer, { t: 'me', hp: t.hp, alive: !on && t.alive, spec: on });
    if (t === this.me && on) { this.me.body.canFly = true; this.me.body.flying = true; this.hud.setDeath(true, 'You are out! Fly around and watch · <b>Esc</b> to leave'); setTimeout(() => this.hud.setDeath(false), 3000); }
    this.updateActor(t);
  }

  teleport(a, x, y, z, yaw = null, local = false) {
    a.body.teleport(x, y, z);
    if (yaw != null) { a.yaw = yaw; a.pitch = 0; }
    if (!local && a.human && a.peer && this.role === 'host') this.net.send(a.peer, { t: 'tp', x, y, z, yaw });
  }

  onLocalDeath(text, secs = 0) {
    this.hud.setDeath(true, text ?? '');
    // Count the respawn down on the death screen (it used to stay on the first number).
    clearInterval(this.deathTimer);
    if (secs > 0) {
      const until = performance.now() + secs * 1000;
      this.deathTimer = setInterval(() => {
        if (this.disposed || this.me?.alive) { clearInterval(this.deathTimer); return; }
        const left = Math.max(1, Math.ceil((until - performance.now()) / 1000));
        this.hud.setDeath(true, `Respawning in ${left}…`);
      }, 200);
    }
    this.local.breaking = null;
    play('hurt');
  }

  // ============================================================ items (host + local)

  give(a, id, n = 1, extra = {}) {
    if (!a.inv) return 0;
    if (a.human && a.peer) { this.net.send(a.peer, { t: 'give', id, n, extra }); return 0; }
    const left = a.inv.add(id, n, extra);
    if (a === this.me) this.hud.setHotbar(a.inv);
    return left;
  }

  setInventory(a, slots, armor = null) {
    a.inv.slots = Array.from({ length: 36 }, (_, i) => slots[i] ?? null);
    if (armor) a.inv.armor = armor;
    a.inv.selected = 0;
    a.inv.touch();
    this.sendInv(a);
  }

  clearInventory(a) { this.setInventory(a, [], [null, null, null, null]); }

  // Right click with an item: eat, drink, shoot, deploy.
  useItem(a, first = true) {
    const it = getItem(a.inv?.heldId());
    if (!it) return false;
    if (it.kind === 'food') { if (a.eating < 0 && (a.food < 20 || it.golden || a.isBot || a.hp < (a.maxHp ?? 20))) a.eating = 0; return true; }   // hurt? you can always eat
    if (it.kind === 'gun') { this.tryShoot(a); return true; }
    if (it.kind === 'potion') { if (a.eating < 0) a.eating = 0; return true; }   // drunk over 1.2 s (see the eating tick)
    if (it.kind === 'armor') {
      const slot = it.slot;
      const cur = a.inv.armor[slot];
      a.inv.armor[slot] = { id: it.id, count: 1 };
      a.inv.slots[a.inv.selected] = cur;
      a.inv.touch();
      play('click');
      return true;
    }
    if (first !== false && it.modId) this.mods?.event('use', a, it.id);   // mod item used (scripts' onUse)
    const used = this.mode.onUse?.(this, a, it, first);
    if (used) return used;
    if (it.kind === 'shield') return true;
    if ((it.kind === 'bucket' || it.kind === 'drink') && first !== false && useBucket(this, a, it)) return true;
    if ((it.kind === 'throw' || it.kind === 'rod' || it.kind === 'crossbow') && first !== false && useThrowable(this, a, it)) return true;
    if (it.kind === 'vehicle' && first !== false && this.veh?.useKey(a, it)) return true;   // vehicle keys park a vehicle
    return used ?? false;
  }

  finishEating(a, it) {
    const fullBefore = a.food >= 20;
    a.food = Math.min(20, a.food + it.food);
    a.saturation = Math.min(a.food, (a.saturation ?? 0) + it.saturation);
    if (it.golden) this.heal(a, 10);   // golden apple: 5 hearts
    if (!this.rules.hunger || fullBefore) this.heal(a, it.food / 2);   // full stomach: the food heals instead
    if (it.effect && it.ticks) this.addEffect(a, it.effect, it.ticks, it.level ?? 1);   // mod foods can give an effect
    a.inv.removeAt(a.inv.selected, 1);
    if (a === this.me) play('burp');
  }

  drink(a, it) {
    a.inv.removeAt(a.inv.selected, 1);
    if (it.effect === 'heal') this.heal(a, 8);
    else if (it.effect === 'milk') a.effects = {};
    else this.addEffect(a, it.effect, it.ticks, it.level ?? 1);
    if (a === this.me) play('drink');
  }

  // Potion effects: { name: { t: ticks left, lv } }, ticked in step().
  addEffect(a, name, ticks, lv = 1) {
    a.effects ??= {};
    const cur = a.effects[name];
    a.effects[name] = { t: Math.max(cur?.t ?? 0, ticks), lv: Math.max(cur?.lv ?? 0, lv), max: Math.max(cur?.max ?? 0, ticks) };
  }

  tickEffects(a) {
    const fx = a.effects;
    if (!fx) return;
    for (const [k, e] of Object.entries(fx)) {
      if (--e.t <= 0) { delete fx[k]; continue; }
      if (k === 'regen' && e.t % 25 === 0 && this.role !== 'client') this.heal(a, 1);
    }
  }

  // ------------------------------------------------------------ guns

  tryShoot(a) {
    const it = getItem(a.inv.heldId());
    if (!it || it.kind !== 'gun' || a.gunCd > 0 || a.reload > 0) return false;
    if (this.mode.canShoot && !this.mode.canShoot(this, a, it)) return false;
    const key = it.id;
    a.ammo[key] ??= it.mag;
    a.reserve ??= {};
    a.reserve[key] ??= it.reserve ?? it.mag * 3;
    if (a.ammo[key] <= 0) { this.startReload(a, it); return false; }
    a.ammo[key]--;
    a.gunCd = it.cooldown;
    a.swing = 0.6;
    this.recoil = (this.recoil ?? 0) + (it.damage > 10 ? 0.06 : 0.015);
    this.fireGun(a, a.yaw, a.pitch, { item: it.id });
    if (a === this.me) this.shotFlash = 0.05;
    if (a.ammo[key] <= 0) this.startReload(a, it);
    return true;
  }

  startReload(a, it) {
    if (a.reload > 0) return;
    a.reserve ??= {};
    a.reserve[it.id] ??= it.reserve ?? it.mag * 3;
    if ((a.ammo[it.id] ?? it.mag) >= it.mag) return;
    if (a.reserve[it.id] <= 0 && !this.mode.infiniteAmmo) {
      // Out of spare ammo: open an Ammo Box from the bag, if there is one.
      if (!(a.inv?.count('ammo') > 0)) { if (a === this.me && !this.noAmmoT) { this.noAmmoT = 1; this.action?.(a, 'Out of ammo · find an <b>Ammo Box</b>', 1.8); setTimeout(() => { this.noAmmoT = 0; }, 2500); } return; }
      a.reserve[it.id] = it.reserve ?? it.mag * 3;
      if (this.role === 'client' && a === this.me) { a.inv.remove('ammo', 1); a.inv.touch?.(); this.net.send({ t: 'act', kind: 'ammo' }); }
      else { a.inv.remove('ammo', 1); this.sendInv(a); }
      if (a === this.me) this.action?.(a, `Opened an <b>Ammo Box</b> · ${a.reserve[it.id]} rounds`, 1.6);
    }
    a.reload = it.reloadTicks;
    if (a === this.me) play('click');
    a.reloadItem = it.id;
  }

  gunTick(a) {
    if (a.gunCd > 0) a.gunCd--;
    if (a.reload > 0 && --a.reload === 0) {
      const it = getItem(a.reloadItem);
      if (it) {
        const have = a.ammo[it.id] ?? 0, need = it.mag - have;
        const take = this.mode.infiniteAmmo ? need : Math.min(need, a.reserve?.[it.id] ?? need);
        a.ammo[it.id] = have + take;
        if (a.reserve) a.reserve[it.id] = (a.reserve[it.id] ?? 0) - take;
      }
      if (a === this.me) play('click');
    }
  }

  // Hitscan: client computes hits from what it sees and sends them; the host
  // checks they're plausible. Bots/host shoot directly.
  fireGun(a, yaw, pitch, o = {}) {
    const it = getItem(o.item ?? a.inv?.heldId());
    if (!it) return;
    const eye = { x: a.body.pos.x, y: a.body.pos.y + (a.body.sneaking ? 1.36 : 1.62), z: a.body.pos.z };
    const pellets = it.pellets ?? 1;
    const hits = [];
    for (let i = 0; i < pellets; i++) {
      // Aiming down sights tightens spread (snipers become pinpoint).
      const ads = a === this.me && this.aiming ? (it.cls === 'sniper' ? 0.15 : 0.5) : 1;
      const sp = (it.spread ?? 0.02) * (a.body.onGround ? 1 : 1.8) * (a.isBot ? 1.2 : 1) * ads;
      const yw = yaw + (Math.random() - 0.5) * sp * 2, pt = pitch + (Math.random() - 0.5) * sp * 2;
      const dir = { x: -Math.sin(yw) * Math.cos(pt), y: -Math.sin(pt), z: -Math.cos(yw) * Math.cos(pt) };
      const range = it.range ?? 40;
      const blockHit = this.shotRay(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, range);
      const maxD = blockHit ? blockHit.dist : range;
      const target = o.remote ? null : this.rayActor(a, eye, dir, maxD);
      const d = target ? target.dist : maxD;
      const end = { x: eye.x + dir.x * d, y: eye.y + dir.y * d, z: eye.z + dir.z * d };
      const start = { x: eye.x + dir.x * 0.6 - Math.cos(yw) * 0.25, y: eye.y - 0.2, z: eye.z + dir.z * 0.6 + Math.sin(yw) * 0.25 };
      if (target) hits.push(target.actor.id);
      const shotFx = { k: 'shot', a: start, b: end, c: it.mat === 'fire' ? 0xffb03a : it.mat === 'goo' ? 0x7cff6a : 0x7cf7ff, by: a.id, item: it.id, hitBlock: !target && !!blockHit, n: blockHit && !target ? [blockHit.nx, blockHit.ny, blockHit.nz] : null };
      if (this.role === 'client') this.playFx(shotFx);
      else this.fxAll(shotFx);
    }
    if (this.role !== 'client') this.veh?.onShot(a, eye, yaw, pitch, it);   // bullets dent vehicles (host)
    if (this.role === 'client' && a === this.me) { this.net.send({ t: 'shot', yaw, pitch, item: it.id, hits }); return; }
    const list = o.remote ? (o.hits ?? []) : hits;
    for (const id of list) {
      const t = this.actors.get(id);
      if (!t || !this.isEnemy(a, t) || this.state !== 'playing') continue;
      if (Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.z - a.body.pos.z) > (it.range ?? 40) + 4) continue;
      let dmg = this.mode.onHit ? this.mode.onHit(this, a, t, it.damage, { gun: true, item: it }) : it.damage;
      if (dmg === false || dmg == null) continue;
      t.invuln = 0;
      this.damage(t, dmg, 'gun', a);
      if (it.knock) { const d = Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.z - a.body.pos.z) || 1; this.shove(t, (t.body.pos.x - a.body.pos.x) / d, (t.body.pos.z - a.body.pos.z) / d, it.knock * 0.2); }
      this.fxAll({ k: 'splat', x: t.body.pos.x, y: t.body.pos.y + 1.2, z: t.body.pos.z, rgb: it.mat === 'goo' ? [120, 255, 100] : [255, 90, 90], dmg, by: a.id, target: t.id, head: !!o.head });
      if (a === this.me) this.hud.hit(false);
    }
  }

  // Blocks that stop a bullet: solid ones only (shots used to stop at tall
  // grass, flowers and ladders). Bots aim with the same ray.
  shotRay(ox, oy, oz, dx, dy, dz, maxD) { return shotRay(this.world, ox, oy, oz, dx, dy, dz, maxD); }

  // Closest actor hit by a ray (simple AABB test).
  // Air bubbles: the HUD meter (host: the real air; a client counts its own
  // the same way) and small bubbles rising from heads under water, a few at
  // a time from the shared particles.
  waterFx(dt) {
    const me = this.me;
    if (!me) return;
    const drown = (this.rules.drown ?? this.rules.hunger) && me.alive && !me.spectator;
    const p = me.body.pos;
    const head = BLOCKS[this.world.get(Math.floor(p.x), Math.floor(p.y + 1.62), Math.floor(p.z))];
    const wet = !!head?.liquid && head.fluid !== 'lava' && !head.damage;
    if (this.role === 'client') this.localAir = wet ? Math.max(0, (this.localAir ?? AIR_MAX) - dt * 20) : Math.min(AIR_MAX, (this.localAir ?? AIR_MAX) + dt * 100);
    const air = this.role === 'client' ? this.localAir : (me.air ?? AIR_MAX);
    this.hud.setAir?.(drown && air < AIR_MAX ? air / AIR_MAX : null);
    if ((this.bubbleT = (this.bubbleT ?? 0) - dt) > 0 || !this.particles) return;
    this.bubbleT = 0.3;
    let n = 0;
    for (const a of this.actors.values()) {
      if (!a.alive || a.mob || a.spectator || n >= 4) continue;
      const q = a === me ? p : a.body.pos;
      if (a !== me && !this.near(q, 24)) continue;
      const hb = BLOCKS[this.world.get(Math.floor(q.x), Math.floor(q.y + 1.62), Math.floor(q.z))];
      if (!hb?.liquid || hb.fluid === 'lava' || hb.damage || Math.random() < 0.35) continue;
      n++;
      // From the mouth: a little in front of the face.
      const fx = q.x - Math.sin(a.yaw) * 0.3, fz = q.z - Math.cos(a.yaw) * 0.3;
      this.particles.burst(fx, q.y + 1.5, fz, [210, 235, 255], 1 + (Math.random() < 0.4 ? 1 : 0), { spread: 0.08, speed: 0.3, dir: { x: 0, y: 1, z: 0 }, cone: 0.3, gravity: -3, drag: 1.5, size: 0.06, life: [0.9, 1.6] });
    }
  }

  // Half width of the box clicks and shots aim at: the body plus a margin,
  // and for mob models wider than their body (villager shoulders, horses)
  // the model's own width, measured once it has loaded (capped).
  hitHalfWidth(t) {
    const b = t.body, base = b.hw + 0.1;
    if (!t.mob) return base;
    if (t._hitR != null) return t._hitR;
    const v = this.views?.get(t.id), root = v?.mobModel?.root;
    if (!root) return base;
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return base;   // model still loading
    const s = box.getSize(new THREE.Vector3());
    // Average of the x and z spans (the model turns with its yaw).
    t._hitR = Math.max(base, Math.min(b.hw + 0.5, (s.x + s.z) / 4 + 0.05));
    return t._hitR;
  }

  rayActor(from, eye, dir, maxD) {
    let best = null;
    for (const t of this.actors.values()) {
      if (t === from || !t.alive || t.spectator) continue;
      const b = t.body, p = b.pos;
      const r = this.hitHalfWidth(t);
      const box = [p.x - r, p.y, p.z - r, p.x + r, p.y + b.h, p.z + r];
      let tmin = 0, tmax = maxD;
      for (let i = 0; i < 3; i++) {
        const o = [eye.x, eye.y, eye.z][i], d = [dir.x, dir.y, dir.z][i];
        if (Math.abs(d) < 1e-6) { if (o < box[i] || o > box[i + 3]) { tmin = Infinity; break; } continue; }
        let t1 = (box[i] - o) / d, t2 = (box[i + 3] - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) break;
      }
      if (tmin <= tmax && tmin < (best?.dist ?? Infinity)) best = { actor: t, dist: tmin };
    }
    return best;
  }

  // ============================================================ blocks

  // Host build controls (/build, /break, /allow, /deny): the room owner and
  // bots are never limited; a player on the allow list ignores the switches.
  permOk(a, kind) {
    if (a?.data?.scriptPerm?.[kind] === false) return false;   // a custom game's script said no
    const P = this.perms;
    if (!P || !a?.human || (a === this.me && this.role !== 'client') || a.data?.op) return true;
    if (P.deny.has(a.name)) return false;
    if (P.allow.has(a.name)) return true;
    return P[kind] !== false;
  }
  permDenied(a, what) {
    if (!a?.human || (a.data.permMsg ?? 0) > this.tickN) return;
    a.data.permMsg = this.tickN + 40;
    this.action(a, `<b style="color:#ff6b5a">The host turned off ${what}</b>`, 2);
  }

  canBuildAt(a, x, y, z) {
    if (!this.world.inBounds(x, y, z)) return false;
    if (!this.permOk(a, 'build')) { this.permDenied(a, 'placing blocks'); return false; }
    if (this.map.buildLimit && y > this.map.buildLimit) return false;
    if (this.mode.canBuild && !this.mode.canBuild(this, a, x, y, z)) return false;
    return true;
  }

  placeBlock(a, x, y, z, id, o = {}) {
    if (!this.rules.build || this.state !== 'playing' && !this.mode.buildInLobby) return false;
    // Blocks go against another block (bots used to place them in mid-air;
    // players can only aim at a block face anyway).
    if (a?.brain && !o.free) {
      const F6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      const backed = (cx, cy, cz) => F6.some(([dx, dy, dz]) => { const nb = BLOCKS[this.world.get(cx + dx, cy + dy, cz + dz)]; return nb && nb.id !== B.AIR && !nb.liquid; });
      if (!backed(x, y, z)) {
        // Diagonal bridging: put the connecting side block down first, like a
        // player would, instead of a block touching only by its corner.
        const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => [x + dx, y, z + dz])
          .find(([cx, cy, cz]) => this.world.get(cx, cy, cz) === B.AIR && backed(cx, cy, cz));
        if (!side || !this.placeBlock(a, side[0], side[1], side[2], id, { ...o, free: true })) return false;
      }
    }
    const cur = BLOCKS[this.world.get(x, y, z)];
    if (cur.solid && !cur.liquid && cur.render !== 'cross') return false;
    if (cur.render === 'cross' && BLOCKS[id]?.render === 'cross') return false;   // no plant-on-plant stacking
    if (!this.canBuildAt(a, x, y, z)) return false;
    // Two-cell blocks (beds): the item becomes the head for the way the player
    // looks, and the foot goes one cell further on, on solid ground.
    if (BLOCKS[id].pairItem !== undefined) id = BLOCKS[id].pairItem + lookFacing(a.yaw);
    let foot = null;
    if (BLOCKS[id].pair) {
      if (BLOCKS[id].pair.foot) return false;
      foot = pairCell(x, y, z, id);
      const fb = BLOCKS[this.world.get(foot[0], foot[1], foot[2])];
      const fits = (fb.id === B.AIR || fb.render === 'cross') && BLOCKS[this.world.get(foot[0], y - 1, foot[2])].solid
        && BLOCKS[this.world.get(x, y - 1, z)].solid && this.canBuildAt(a, foot[0], foot[1], foot[2]);
      if (!fits) { if (a === this.me) this.playFx({ k: 'action', to: a.id, html: 'A bed needs two free blocks of floor', sec: 1.5 }); return false; }
    }
    // Not inside anyone.
    const inside = (cx, cy, cz) => {
      for (const t of this.actors.values()) {
        if (!t.alive || t.spectator) continue;
        const p = t.body.pos;
        if (cx + 1 > p.x - t.body.hw && cx < p.x + t.body.hw && cz + 1 > p.z - t.body.hw && cz < p.z + t.body.hw && cy + 1 > p.y && cy < p.y + t.body.h) return true;
      }
      return false;
    };
    if (BLOCKS[id].solid && (inside(x, y, z) || foot && inside(foot[0], foot[1], foot[2]))) return false;
    if (this.role === 'client' && a === this.me) {
      this.world.set(x, y, z, id, true);
      if (foot) this.world.set(foot[0], foot[1], foot[2], foot[3], true);
      this.net.send({ t: 'place', x, y, z, id });
    } else {
      this.world.set(x, y, z, id, true);
      if (foot) this.world.set(foot[0], foot[1], foot[2], foot[3], true);
      if (!o.remote && !this.rules.infiniteBlocks && a.inv && !a.data.infinite) a.inv.removeAt(a.inv.selected, 1);
    }
    if (a === this.me) { play('place'); if (!this.rules.infiniteBlocks && this.role === 'client') a.inv.removeAt(a.inv.selected, 1); }
    this.mode.onPlace?.(this, a, x, y, z, id);
    this.mods?.event('place', a, x, y, z, id);   // mod scripts (src/mods/game.js)
    if (this.role !== 'client') { blockChanged(this, x, y, z); if (foot) blockChanged(this, foot[0], foot[1], foot[2]); }
    return true;
  }

  canBreak(a, x, y, z) {
    const id = this.world.get(x, y, z);
    const b = BLOCKS[id];
    if (!id || !Number.isFinite(b.hardness) && !this.rules.instantBreak) return false;
    if (id === B.BEDROCK || id === B.BARRIER) return this.rules.instantBreak && this.mode.breakBedrock;
    if (!this.permOk(a, 'break')) { this.permDenied(a, 'breaking blocks'); return false; }
    if (this.mode.canBreak) return this.mode.canBreak(this, a, x, y, z, id);
    if (this.rules.breakAll) return true;
    return this.rules.breakPlaced && this.world.isPlaced(x, y, z);
  }

  // TNT waits until you light it: right-click it holding a Spark Striker
  // (Bed Wars TNT still lights itself when placed, as its shop says).
  lightTntAt(a, t) {
    if (t.id === B.OBSIDIAN && a.inv?.heldId() === 'spark_striker' && !this.world.chunked) { this.action?.(a, 'Portals only open in Survival World and Raid (the worlds with the Ember Depths)', 2.5); return true; }
    if (t.id !== B.TNT || a.inv?.heldId() !== 'spark_striker') return false;
    if (this.role === 'client') this.net.send({ t: 'act', kind: 'lightTnt', x: t.x, y: t.y, z: t.z });
    else this.lightTnt(t.x, t.y, t.z, a);
    a.swing = 1;
    return true;
  }
  lightTnt(x, y, z, a) {
    if (this.mode.lightTnt) return this.mode.lightTnt(this, x, y, z, a);
    // Modes without creatures have no fuse system: add it now (the fuse and
    // blast run here; clients draw the lit TNT from its fx).
    if (!this.mobFx) { installMobFx(this); this.tickHooks.push(() => tickMobs(this)); }
    primeTntGlobal(this, x, y, z, { by: a });
  }

  breakBlock(a, x, y, z, instant = false, o = {}) {
    if (this.state !== 'playing' && !this.mode.buildInLobby) return false;
    const id = this.world.get(x, y, z);
    if (!this.canBreak(a, x, y, z)) return false;
    // Breaking either half of a bed takes the other half too (one item drops).
    const mate = pairMate(this.world, x, y, z, id);
    if (this.role === 'client' && a === this.me) {
      this.world.set(x, y, z, B.AIR);
      if (mate) this.world.set(mate[0], mate[1], mate[2], B.AIR);
      this.net.send({ t: 'brk', x, y, z });
      this.playFx({ k: 'block', x, y, z, id });
      this.dropFor(a, id, x, y, z, true);
      return true;
    }
    this.world.set(x, y, z, B.AIR);
    if (mate) { this.world.set(mate[0], mate[1], mate[2], B.AIR); this.fxAll({ k: 'block', x: mate[0], y: mate[1], z: mate[2], id: mate[3] }); blockChanged(this, mate[0], mate[1], mate[2]); }
    this.fxAll({ k: 'block', x, y, z, id });
    if (!o.remote) this.dropFor(a, id, x, y, z);
    // Plants on top fall off.
    const above = this.world.get(x, y + 1, z);
    if (BLOCKS[above].render === 'cross') this.breakBlock(a, x, y + 1, z, true, { remote: true });
    this.mode.onBreak?.(this, a, x, y, z, id);
    this.mods?.event('break', a, x, y, z, id);
    if (this.role !== 'client') blockChanged(this, x, y, z);
    return true;
  }

  dropFor(a, id, x, y, z, localOnly = false) {
    if (this.rules.infiniteBlocks || (typeof this.mode.noDrops === 'function' ? this.mode.noDrops(this) : this.mode.noDrops)) return;
    const held = a.inv?.heldId();
    const b = BLOCKS[id];
    const harvest = this.mode.harvestAll || !b.needsTool || (getItem(held)?.kind === b.tool && (!b.minTier || getItem(held).tier >= b.minTier));
    if (!harvest) return;
    // Crops drop food and seeds; tall grass sometimes drops seeds (farming.js).
    const fd = farmDrops(id);
    if (fd) {
      for (const [item, n] of fd) { if (this.mode.directDrops || localOnly) a.inv?.add(item, n); else this.spawnDrop(item, n, x + 0.5, y + 0.3, z + 0.5, { scatter: true, delay: 5 }); }
      if (BLOCKS[id].crop) return;
    }
    const drop = this.mode.dropOf?.(this, id) ?? dropOf(id);
    if (!drop) return;
    if (this.mode.directDrops || localOnly) { if (a.inv) a.inv.add(drop, 1); return; }
    this.spawnDrop(drop, 1, x + 0.5, y + 0.3, z + 0.5, { scatter: true, delay: 5 });
  }

  // ------------------------------------------------------------ drops

  spawnDrop(item, count, x, y, z, o = {}) {
    if (this.role === 'client') return;
    const id = this.dropId++;
    const ang = Math.random() * Math.PI * 2;
    this.drops.set(id, { id, item, count, x, y, z, vx: o.vx ?? (o.scatter ? Math.cos(ang) * 0.1 : 0), vy: o.vy ?? 0.2, vz: o.vz ?? (o.scatter ? Math.sin(ang) * 0.1 : 0), age: 0, delay: o.delay ?? 20, by: o.by });
  }

  dropTick() {
    for (const d of this.drops.values()) {
      d.age++;
      d.vy -= 0.04;
      d.x += d.vx; d.z += d.vz;
      const ny = d.y + d.vy;
      if (this.world.solidAt(Math.floor(d.x), Math.floor(ny - 0.01), Math.floor(d.z))) { d.y = Math.floor(ny) + 1; d.vy = 0; d.vx *= 0.6; d.vz *= 0.6; } else d.y = ny;
      d.vx *= 0.92; d.vz *= 0.92;
      if (d.age > 6000 || d.y < -20) { this.drops.delete(d.id); continue; }
      if (d.age < d.delay) continue;
      for (const a of this.actors.values()) {
        if (!a.alive || !a.inv || a.spectator) continue;
        const p = a.body.pos;
        if (Math.abs(p.x - d.x) < 1.2 && Math.abs(p.z - d.z) < 1.2 && d.y > p.y - 0.6 && d.y < p.y + 2) {
          if (a.human && a.peer) { this.net.send(a.peer, { t: 'give', id: d.item, n: d.count }); }
          else { const left = a.inv.add(d.item, d.count); if (left === d.count) continue; d.count = left; }
          if (a === this.me) play('pop');
          if (a.human && a.peer) d.count = 0;
          if (d.count <= 0) { this.drops.delete(d.id); break; }
        }
      }
    }
  }

  dropItem(a, id, n) {
    if (this.role === 'client' && a === this.me) { this.net.send({ t: 'drop', id, n }); return; }
    this.spawnDrop(id, n, a.body.pos.x - Math.sin(a.yaw) * 0.8, a.body.pos.y + 1.3, a.body.pos.z - Math.cos(a.yaw) * 0.8, { vx: -Math.sin(a.yaw) * 0.3, vz: -Math.cos(a.yaw) * 0.3, vy: 0.15, delay: 40 });
  }

  // ------------------------------------------------------------ chests & crafting

  chestKey(x, y, z) { return `${x},${y},${z}`; }
  chestSlots(key) {
    if (!this.chests.has(key)) this.chests.set(key, (String(key).startsWith('ender:') ? null : this.mode.fillChest?.(this, key)) ?? new Array(27).fill(null));
    return this.chests.get(key);
  }

  openChest(x, y, z) {
    // Ender chests: one personal inventory per player, shared by all of them.
    const ender = this.world.get(x, y, z) === B.ENDER_CHEST;
    const key = ender ? `ender:${this.me.name}` : this.chestKey(x, y, z);
    this.chestTitle = ender ? null : BLOCKS[this.world.get(x, y, z)]?.name ?? 'Chest';
    if (this.role === 'client') { this.net.send({ t: 'chestOpen', key }); return; }
    this.openChestUI(key, this.chestSlots(key));
  }

  openChestUI(key, slots) {
    play('click');
    this.input.unlock();
    this.ui = 'inv';
    this.hud.resume.classList.add('hidden');
    // side.slots may be swapped for a newer copy while open (live updates), so
    // the handlers always read side.slots.
    const side = { kind: 'chest', key, title: String(key).startsWith('ender:') ? 'Ender Chest (only you can see this)' : (this.chestTitle ?? 'Chest'), slots,
      onChange: () => { if (this.role === 'client') this.net.send({ t: 'chest', key, slots: side.slots }); else this.hostChestEdit(this.me, key, side.slots); },
      onClose: () => { if (this.role === 'client') this.net.send({ t: 'chestClose', key }); else this.chestViews?.get(key)?.delete(this.me.id); } };
    if (this.role !== 'client') this.chestViewers(key).add(this.me.id);
    // A mode can change how the chest window works (Sky Wars: taking an item takes time).
    this.mode.chestSide?.(this, side);
    this.invUI.show(side);
  }

  // ---- chests shared live: everyone looking into the same chest sees every change.
  chestViewers(key) { const v = (this.chestViews ??= new Map()); if (!v.has(key)) v.set(key, new Set()); return v.get(key); }
  // Host: a player changed a chest. Copy into the existing slot list (other
  // code and open windows hold that same array), then show the others.
  hostChestEdit(a, key, slots) {
    if (typeof key !== 'string' || !Array.isArray(slots)) return;
    // A mode that handles chest edits itself (timed looting) refuses whole-chest
    // copies from players: send the real contents back instead.
    if (this.mode.chestEdit && this.mode.chestEdit(this, a, key, slots) === false) {
      const cur = this.chests.get(key);
      if (cur && a?.peer) this.net?.send(a.peer, { t: 'chest', key, slots: cur, live: 1 });
      return;
    }
    const cur = this.chests.get(key);
    if (Array.isArray(cur) && cur !== slots) { cur.length = slots.length; for (let i = 0; i < slots.length; i++) cur[i] = slots[i] ?? null; }
    else if (cur !== slots) this.chests.set(key, slots);
    this.pushChest(key, a);
  }
  // Host: send a chest's slots to everyone viewing it (except `skip`).
  pushChest(key, skip = null) {
    const vs = this.chestViews?.get(key), slots = this.chests.get(key);
    if (!vs?.size || !slots) return;
    (this.chestSig ??= new Map()).set(key, JSON.stringify(slots));
    for (const id of vs) {
      const v = this.actors.get(id);
      if (!v) { vs.delete(id); continue; }
      if (v === skip) continue;
      if (v === this.me) { const ui = this.invUI; if (ui?.open && ui.side?.key === key) { ui.side.slots = slots; ui.render(); } }
      else if (v.peer) this.net?.send(v.peer, { t: 'chest', key, slots, live: 1 });
    }
  }
  // Host, every few ticks: chests changed by the game itself (refills, hoppers, modes).
  watchChests() {
    if (!this.chestViews?.size || this.tickN % 5) return;
    for (const [key, vs] of this.chestViews) {
      if (!vs.size) continue;
      const slots = this.chests.get(key);
      if (slots && JSON.stringify(slots) !== this.chestSig?.get(key)) this.pushChest(key);
    }
  }

  craft(recipe, times = 1) {
    const inv = this.me.inv;
    let made = 0;
    for (let k = 0; k < times; k++) {
      if (!recipe.in.every(([id, n]) => inv.count(id) >= n)) break;
      for (const [id, n] of recipe.in) inv.remove(id, n);
      inv.add(recipe.out[0], recipe.out[1]);
      made++;
    }
    if (made) play('pop'); else play('deny');
  }

  nearBlock(id, r = 4) {
    const p = this.me.body.pos;
    for (let y = -2; y <= 2; y++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (this.world.get(Math.floor(p.x) + x, Math.floor(p.y) + y, Math.floor(p.z) + z) === id) return true;
    return false;
  }

  // ------------------------------------------------------------ time of day

  // f: 0..1 (0 = midnight, 0.5 = noon), or null for no cycle.
  setTime(f) {
    this.timeOfDay = f;
    if (f == null) return;
    // A mode can give the local view its own fixed look (Survival's Nether
    // and End dimensions): no day cycle while it applies.
    // Every 5 s, and straight away on a jump (/time, /day, a mode skipping the night).
    if (this.role === 'host' && (this.tickN % 100 === 0 || Math.abs(f - (this.sentTime ?? -1)) > 0.02)) { this.sentTime = f; this.net.broadcast({ t: 'time', v: f }); }
    const dim = this.mode.atmosphereAt?.(this);
    if (dim) {
      if (this.dimLook !== dim) { this.dimLook = dim; this.skyBased = false; this.renderer.setAtmosphere(dim); this.renderer.setDaylight(1); }
      return;
    }
    if (this.dimLook) { this.dimLook = null; this.skyBased = false; }
    const day = clamp(Math.sin((f - 0.25) * Math.PI * 2) * 0.5 + 0.5, 0, 1);
    const light = 0.18 + 0.82 * Math.pow(day, 0.7);
    // Smooth: the sky blends day -> sunset -> night as the sun goes down
    // (it used to snap from one preset to the other).
    if (!this.skyBased) {
      this.skyBased = true;
      if (this.atmosphere) this.renderer.setAtmosphere(this.atmosphere);
      else this.renderer.setSky(this.mode.world?.sky ?? 'day', ...(this.mode.world?.fog ?? [90, 240]));
      this.renderer.captureDayLook();
    }
    const nk = clamp((0.62 - day) / 0.5, 0, 1);
    this.renderer.setNightBlend(nk * nk * (3 - 2 * nk));
    this.renderer.setDaylight(light);
    const ang = (f - 0.25) * Math.PI * 2;
    this.renderer.setSunDirection(new THREE.Vector3(Math.cos(ang) * 0.6, Math.max(0.15, Math.sin(ang)), 0.4));
  }

  // ============================================================ local controls

  keyDown(e) {
    if (this.disposed) return;
    // Typing in a text box (inventory search, editors) never triggers game keys.
    const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
    if (typing && this.ui !== 'chat' && e.code !== 'Escape') return;
    if (this.ui === 'chat') {
      if (e.code === 'Enter') { const v = this.chatInput.value.trim(); if (v) { if (this.role === 'client') this.net.send({ t: 'chat', text: v }); else this.say(this.me, v); } this.closeChat(); }
      if (e.code === 'Escape') this.closeChat();
      return;
    }
    if (!this.ui && this.keyHooks.get(e.code)?.(e)) return;
    if (e.code === 'KeyE' && this.state !== 'ended') {
      if (this.ui) { this.closeUI(); return; }
      // E interacts with what you look at (chests, furnaces, mode objects), else opens the inventory.
      const t = this.target, me = this.me;
      if (t && me.alive && !me.spectator && BLOCKS[t.id]?.chest && t.id !== B.CHEST_SMALL) { this.openChest(t.x, t.y, t.z); return; }
      if (t && me.alive && !me.spectator && this.lightTntAt(me, t)) return;
      if (t && me.alive && !me.spectator && this.mode.onInteract?.(this, me, t)) return;
      if (t && me.alive && !me.spectator && interactBlock(this, me, t)) return;   // doors, seats, cabinets
      // Small chests are the mode's to open (Survival); anywhere else they open like any chest.
      if (t && me.alive && !me.spectator && BLOCKS[t.id]?.chest) { this.openChest(t.x, t.y, t.z); return; }
      if (t && !this.mode.stations && this.isStation(t.id)) return;   // decoration here: E does nothing
      // Survival-only blocks placed in other worlds (Creative...): say why they don't open.
      const sname = BLOCKS[t?.id]?.name;
      if (t && !this.mode.stations && sname === 'Private Chest') { this.openChest(t.x, t.y, t.z); return; }   // just a chest here
      if (t && !this.mode.stations && /^(Private Block|Trad)/.test(sname ?? '')) { this.action(me, `<b>${esc(sname)}</b> only works in Survival World`, 2.2); return; }
      this.openInventory();
      return;
    }
    if (this.ui) { if (e.code === 'Escape' && this.ui === 'inv') this.closeUI(); return; }
    if (e.code === 'KeyT' || e.code === 'Slash') { e.preventDefault(); this.openChat(); return; }
    if (e.code === 'KeyM' && MAP_MODES.has(this.mode.id) && !e.repeat) { e.preventDefault(); this.toggleMap(); return; }
    // F3 cycles: off -> coordinates -> full details -> off.
    if (e.code === 'F3') { e.preventDefault(); const lvl = this.f3Level ?? (['creative', 'custom'].includes(this.mode.id) ? 1 : 0); this.f3Level = (lvl + 1) % 3; this.showCoords = this.f3Level > 0; return; }
    if (e.code === 'F5' || (e.code === 'KeyP' && !e.repeat)) { e.preventDefault(); this.cam = (this.cam + 1) % 3; return; }
    if (e.code === 'Enter' && this.state === 'lobby' && this.role !== 'client') { if (this.humanCount() < (this.mode.minPlayers ?? 2) && !NO_BOT_MODES.has(this.mode.id)) this.forceBots = true; this.begin(); return; }
    if (e.code === 'KeyR') { const it = getItem(this.me.inv.heldId()); if (it?.kind === 'gun') this.startReload(this.me, it); return; }
    if (e.code === 'KeyQ') { const s = this.me.inv.held(); if (s) { const n = e.ctrlKey ? s.count : 1; this.me.inv.removeAt(this.me.inv.selected, n); this.dropItem(this.me, s.id, n); } return; }
    if (/^Digit[1-9]$/.test(e.code)) { this.me.inv.selected = Number(e.code.slice(5)) - 1; this.me.inv.touch(); this.local.breaking = null; }
  }

  openInventory() {
    this.ui = 'inv';
    this.input.unlock();
    this.hud.resume.classList.add('hidden');
    // /gamemode creative in another world: the all-blocks panel instead of crafting.
    const pal = this.mode.palette ? () => this.mode.palette(this) : this.me.data?.creative && this.creativePalette ? () => this.creativePalette() : null;
    const side = (this.rules.infiniteBlocks || this.me.data?.creative) && pal ? { kind: 'creative', items: pal() } : this.mode.recipes ? { kind: 'craft', recipes: this.mode.recipes } : null;
    this.invUI.show(side);
  }

  closeUI() {
    if (this.ui === 'inv') this.invUI.hide();
    if (this.ui === 'pause') this.hud.pause.classList.add('hidden');
    this.ui = null;
    this.hud.resume.classList.add('hidden');
    this.input.lock();
  }

  openChat() {
    this.ui = 'chat';
    this.input.unlock();
    if (!this.chatInput) {
      this.chatInput = document.createElement('input');
      this.chatInput.className = 'chat-input';
      this.chatInput.maxLength = 120;
      this.chatInput.placeholder = 'Say something… (Enter to send)';
      this.ctx.root.appendChild(this.chatInput);
    }
    this.chatInput.value = '';
    this.chatInput.classList.remove('hidden');
    setTimeout(() => this.chatInput.focus(), 0);
  }

  closeChat() { this.chatInput.classList.add('hidden'); this.chatInput.blur(); this.ui = null; this.input.lock(); }

  openPause() {
    this.ui = 'pause';
    const humans = [...this.actors.values()].filter((x) => x.human);
    const key = (k, label, wide = '') => `<div class="ctl"><div class="key ${wide}">${k}</div><span>${label}</span></div>`;
    const mouse = (side, label) => `<div class="ctl"><div class="mouse ${side}"><i></i></div><span>${label}</span></div>`;
    const gun = getItem(this.me.inv.heldId())?.kind === 'gun';
    const cards = MODE_LIST.filter((m) => !m.external).map((m) => `<button class="pm-card ${m.id === this.mode.id ? 'here' : ''}" data-m="${m.id}" style="--c:${m.color}"><img src="${modeArt(m.id)}"><b>${m.name}</b></button>`).join('');
    this.hud.pause.innerHTML = `<div class="pm">
      <div class="pm-left">
        <div class="pm-online"><b>${humans.length}</b><i class="dot"></i>${humans.slice(0, 5).map((x) => `<span>${esc(x.name)}</span>`).join('')}${this.roomCode ? `<em>Room <b>${this.roomCode}</b></em>` : ''}</div>
        <div class="pm-btns">
          <button class="btn btn-yellow" data-p="resume">PLAY</button>
          ${this.state === 'lobby' && this.role !== 'client' ? '<button class="btn btn-green" data-p="start">START NOW</button>' : ''}
          <button class="btn btn-yellow" data-p="another">ANOTHER ROOM</button>
          <button class="btn btn-red" data-p="leave">LEAVE</button>
          <button class="btn btn-purple" data-p="friends">FRIENDS</button>
          <button class="btn btn-blue pm-gear" data-p="fullscreen" title="Full screen">${FS_ICON}</button>
          <button class="btn btn-blue pm-gear" data-p="settings">${ICON.gear}</button>
        </div>
        <div class="pm-grid">${cards}</div>
      </div>
      <div class="pm-right">
        <div class="pm-ctl">
          ${key('Esc', 'RESUME')}${mouse('l', gun ? 'SHOOT' : 'HIT / BREAK')}${mouse('r', gun ? 'AIM' : 'PLACE / USE')}
          <div class="ctl wasd"><div class="keys"><div class="key">W</div><div class="row"><div class="key">A</div><div class="key">S</div><div class="key">D</div></div></div><span>MOVE</span></div>
          ${key('SPACE', 'JUMP', 'wide')}${key('SHIFT', 'CROUCH', 'mid')}
          ${key('E', 'BAG')}${key('ENTER', 'CHAT')}${key(gun ? 'R' : 'Q', gun ? 'RELOAD' : 'DROP')}${key('V', 'EMOTES')}
          ${key('P', 'CAMERA')}${key('TAB', 'PLAYERS', 'mid')}${this.rules.fly ? key('2×␣', 'FLY', 'mid') : key('CTRL', 'SPRINT', 'mid')}${this.voice ? key('G', this.voice.live() ? 'MIC ON' : 'TALK') : ''}
        </div>
      </div>
      <button class="pm-close" data-p="resume">${ICON.close}</button>
    </div>`;
    this.hud.pause.classList.remove('hidden');
    this.hud.pause.onclick = (e) => {
      const m = e.target.closest('[data-m]');
      if (m) { if (m.dataset.m === this.mode.id) this.closeUI(); else this.ctx.onSwitch?.(m.dataset.m); return; }
      const b = e.target.closest('[data-p]');
      if (!b) return;
      if (b.dataset.p === 'resume') this.closeUI();
      if (b.dataset.p === 'start') { this.begin(); this.closeUI(); }
      if (b.dataset.p === 'another') this.ctx.onSwitch?.(this.mode.id);
      if (b.dataset.p === 'leave') this.leave();
      if (b.dataset.p === 'settings') this.ctx.openSettings?.();
      if (b.dataset.p === 'fullscreen') toggleFullscreen();
      if (b.dataset.p === 'friends') this.ctx.openFriends?.();
    };
  }

  leave() {
    if (this.state !== 'ended' && this.mode.persist && this.role !== 'client') this.persist();
    this.ctx.onExit(this.endResult ?? null);
  }

  lookInput() {
    if (!this.input.locked || this.ui) return;
    const s = getProfile().settings.sensitivity ?? 1;
    const me = this.me;
    me.yaw -= this.input.mouse.dx * 0.0022 * s;
    me.pitch = clamp(me.pitch + this.input.mouse.dy * 0.0022 * s, -1.55, 1.55);
    if (this.recoil > 0) { me.pitch -= this.recoil; this.recoil *= 0.6; if (this.recoil < 0.001) this.recoil = 0; }
    if (this.input.mouse.wheel) { me.inv.selected = (me.inv.selected + Math.sign(this.input.mouse.wheel) + 9) % 9; me.inv.touch(); this.local.breaking = null; }
  }

  localControls() {
    const me = this.me, inp = this.input, i = me.input, L = this.local;
    const k = (c) => inp.down(c);
    i.forward = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
    i.strafe = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    i.jump = k('Space');
    i.sneak = k('ShiftLeft') || k('ShiftRight');
    // Sprint: Ctrl, Left Alt or double-tap W (Ctrl+click is right-click on Macs).
    i.sprint = k('ControlLeft') || k('ControlRight') || k('AltLeft') || (k('KeyW') && L.sprintTap);
    i.pitch = me.pitch;
    if (inp.doubleTapped('KeyW')) L.sprintTap = true;
    if (!k('KeyW')) L.sprintTap = false;
    if (inp.doubleTapped('Space') && (me.body.canFly || this.rules.fly || me.spectator)) { me.body.flying = !me.body.flying; }
    if (this.rules.fly) me.body.canFly = true;
    if (me.eating >= 0) { i.sprint = false; i.forward *= 0.3; i.strafe *= 0.3; }
    if (!me.alive && !me.spectator) { i.forward = i.strafe = 0; i.jump = false; return; }
    if (me.spectator) return;
    if (this.veh?.isDriving(me)) return;   // the driver's hands are on the wheel
    this.gunTick(me);
    // Letting go of right-click for a moment doesn't cancel the bite (4 ticks of grace).
    if (inp.mouse.right) this.local.eatGrace = 0;
    else if (me.eating >= 0 && (this.local.eatGrace = (this.local.eatGrace ?? 0) + 1) > 4) me.eating = -1;
    this.updateTarget();
    if (L.placeDelay > 0) L.placeDelay--;
    if (L.breakDelay > 0) L.breakDelay--;

    const held = getItem(me.inv.heldId());
    // Left: attack / shoot / break.
    if (inp.mouse.leftPressed && this.aimActor && held?.kind !== 'gun') {
      const crit = !me.body.onGround && me.body.vel.y < 0 && !me.body.inWater;
      if (this.attack(me, this.aimActor, { crit, ray: this.aimDist })) this.hud.hit(crit);
      me.swing = 1;
      L.breaking = null;
    } else if (held?.kind === 'gun' && (held.auto ? inp.mouse.left : inp.mouse.leftPressed)) {
      this.tryShoot(me);
    } else if (inp.mouse.leftPressed && !this.target && !this.aimActor && me.alive && held?.kind !== 'gun') {
      // Swinging at nothing still swings (the sword used to just sit there).
      me.swing = 1;
      if (this.role === 'client') this.net.send({ t: 'swing' });
    } else if (IS_WINDOWS && inp.mouse.left && held?.kind === 'block' && this.ghost && !this.aimActor && me.alive) {
      // Windows only: left click places when you hold a block (break with a
      // tool or empty hand). Windows touchpads ignore right click while keys
      // are held. Mac keeps left = break, right = place.
      L.breaking = null;
      if (L.placeDelay <= 0 && this.placeBlock(me, this.ghost.x, this.ghost.y, this.ghost.z, held.block)) { me.swing = 1; L.placeDelay = 4; }
    } else if (inp.mouse.left && this.target && !this.aimActor) {
      this.mine();
    } else {
      L.breaking = null;
      if (inp.mouse.leftPressed) me.swing = 1;
    }
    // Right: place / use / open (right-clicking a vehicle gets in).
    if (inp.mouse.rightPressed && this.veh?.clickEnter()) return;
    if (inp.mouse.right) {
      const t = this.target;
      if (t && inp.mouse.rightPressed && this.useBlockAt(t)) { /* chest / TNT / farm / mode / door / seat */ }
      else if (held?.kind === 'block' && this.ghost && L.placeDelay <= 0) {
        if (this.placeBlock(me, this.ghost.x, this.ghost.y, this.ghost.z, held.block)) { me.swing = 1; L.placeDelay = 4; }
      } else if (held && held.kind !== 'block' && held.kind !== 'gun' && (inp.mouse.rightPressed || held.kind === 'food' || held.kind === 'potion')) this.useItem(me, inp.mouse.rightPressed);
    }
    this.aiming = !!(inp.mouse.right && held?.kind === 'gun' && me.alive && me.reload <= 0);
    // Shield: hold right-click to raise it (slower walk while up).
    const blk = !!(inp.mouse.right && held?.kind === 'shield' && me.alive);
    if (blk !== !!me.data.blocking) {
      me.data.blocking = blk;
      me.moveK = blk ? 0.45 : 1;
      if (this.role === 'client') this.net.send({ t: 'act', kind: 'shield', on: blk });
    }
  }

  // Right-click on block t (local player). True when something used it.
  // Also the entry point the multiplayer tests drive.
  isStation(id) { return id === B.FURNACE || id === B.CRAFTING || (B.LOOM != null && id === B.LOOM); }

  useBlockAt(t) {
    const me = this.me, sneak = me.input.sneak;
    if (BLOCKS[t.id]?.chest && t.id !== B.CHEST_SMALL && !sneak) { this.openChest(t.x, t.y, t.z); return true; }
    if (this.lightTntAt(me, t)) return true;
    if (farmUse(this, me, t)) return true;   // tilled / planted / grown
    if (this.mode.onInteract?.(this, me, t)) return true;
    if (!sneak && interactBlock(this, me, t)) return true;   // door / seat / cabinet
    if (BLOCKS[t.id]?.chest && !sneak) { this.openChest(t.x, t.y, t.z); return true; }
    return false;
  }

  mine() {
    const me = this.me, L = this.local, t = this.target;
    me.swing = Math.max(me.swing, 0.7);
    if (!this.rules.build && !this.rules.breakAll && !this.mode.canBreak) return;
    if (L.breakDelay > 0) return;
    if (!L.breaking || L.breaking.x !== t.x || L.breaking.y !== t.y || L.breaking.z !== t.z) {
      if (!this.canBreak(me, t.x, t.y, t.z)) { L.breaking = null; return; }
      const ticks = this.rules.instantBreak ? 0 : breakTicks(t.id, me.inv.heldId());
      L.breaking = { x: t.x, y: t.y, z: t.z, id: t.id, need: ticks, done: 0 };
    }
    L.breaking.done++;
    if (L.breaking.done % 4 === 0) play('dig');
    if (L.breaking.done >= L.breaking.need) {
      this.breakBlock(me, t.x, t.y, t.z, true);
      L.breaking = null;
      L.breakDelay = this.rules.instantBreak ? 4 : 5;
    }
  }

  eye(alpha = 1) {
    const p = this.me.body.lerp(alpha);
    return { x: p.x, y: p.y + (this.me.body.sneaking ? 1.36 : 1.62), z: p.z };
  }

  lookDir() {
    const me = this.me;
    return { x: -Math.sin(me.yaw) * Math.cos(me.pitch), y: -Math.sin(me.pitch), z: -Math.cos(me.yaw) * Math.cos(me.pitch) };
  }

  updateTarget() {
    const e = this.eye(), d = this.lookDir();
    const reach = this.rules.fly && this.rules.infiniteBlocks ? 7 : 4.6;
    let hit = this.world.raycast(e.x, e.y, e.z, d.x, d.y, d.z, reach);
    // Skip liquids for targeting.
    if (hit && BLOCKS[hit.id].liquid) hit = null;
    const act = this.rayActor(this.me, e, d, 3.3);
    // Grass, flowers and other see-through plants don't block hitting a mob behind them.
    const soft = hit && (BLOCKS[hit.id].render === 'cross' || !BLOCKS[hit.id].solid);
    this.aimActor = act && (!hit || act.dist < hit.dist || soft) ? act.actor : null;
    this.aimDist = this.aimActor ? act.dist : null;
    this.target = this.aimActor && soft ? null : hit;
    this.ghost = null;
    if (hit) {
      // Placing into grass/a flower replaces it, but a plant can't replace a
      // plant (that let you stack endless ferns into one block).
      const heldDef = getItem(this.me.inv.heldId());
      const heldBlock = heldDef?.kind === 'block' ? BLOCKS[heldDef.block ?? heldDef.id] : null;
      const intoPlant = BLOCKS[hit.id].render === 'cross' && !(heldBlock && heldBlock.render === 'cross');
      const g = intoPlant ? { x: hit.x, y: hit.y, z: hit.z } : BLOCKS[hit.id].render === 'cross' ? null : { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz };
      this.ghost = g;
    } else if (getItem(this.me.inv.heldId())?.kind === 'block' && this.rules.build && !this.me.body.flying) {
      // Bridge assist (as in Bed Wars): looking past an edge into the void,
      // place on the layer under your feet in the first air cell that touches a block.
      const w = this.world, layer = Math.floor(this.me.body.pos.y + 1e-3) - 1;
      for (let t = 0.6; t <= reach; t += 0.08) {
        const x = Math.floor(e.x + d.x * t), y = Math.floor(e.y + d.y * t), z = Math.floor(e.z + d.z * t);
        if (y > layer) continue;
        if (y < layer || w.get(x, y, z) !== B.AIR) break;
        if ([[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]].some(([dx, dy, dz]) => BLOCKS[w.get(x + dx, y + dy, z + dz)].solid)) { this.ghost = { x, y, z, assist: true }; break; }
      }
    }
  }

  // Translucent preview of where the held block will go.
  updateGhostMesh() {
    const held = getItem(this.me.inv.heldId());
    const g = this.ghost;
    const show = !!(g && held?.kind === 'block' && this.rules.build && this.me.alive && !this.me.spectator && !this.ui && this.state === 'playing');
    if (!this.ghostMesh) {
      const geo = new THREE.BoxGeometry(1.002, 1.002, 1.002);
      this.ghostMesh = new THREE.Group();
      this.ghostMesh.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })));
      this.ghostMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })));
      this.renderer.scene.add(this.ghostMesh);
    }
    this.ghostMesh.visible = show;
    if (!show) return;
    this.ghostMesh.position.set(g.x + 0.5, g.y + 0.5, g.z + 0.5);
    const tint = g.assist ? 0x7cf7ff : 0xffffff;
    this.ghostMesh.children[0].material.color.setHex(tint);
    this.ghostMesh.children[1].material.color.setHex(tint);
    this.ghostMesh.children[0].material.opacity = 0.16 + Math.sin(performance.now() / 180) * 0.05;
  }

  // ============================================================ rendering

  render(dt, alpha) {
    const r = this.renderer, me = this.me;
    const cam = r.camera;
    // Camera (game/camera.js: position, bobbing, FOV, aim zoom, shake).
    updateCamera(this, dt, alpha);
    if ((this.mapFrame = (this.mapFrame ?? 0) + 1) % 3 === 0) this.updateMap();
    try { this.updateGhostMesh(); } catch (e) { /* preview only */ }
    // On fire / in lava: flames licking up the screen edges while burning,
    // and a thick wall of fire (nothing else visible) with the head in lava.
    {
      const me = this.me, p = me?.body?.pos;
      const cellAt = (y) => BLOCKS[this.world.get(Math.floor(p.x), Math.floor(y), Math.floor(p.z))];
      const hot = (bl) => bl && bl.damage && bl.burns !== false && (bl.liquid || bl.burns);
      const lava = p && me.alive && [p.y + 0.2, p.y + 1.2].some((y) => cellAt(y)?.liquid && hot(cellAt(y)));
      const fire = p && me.alive && !lava && [p.y + 0.2, p.y - 0.2].some((y) => hot(cellAt(y)));   // campfires
      if (lava) this.localBurn = performance.now() + 4000;
      else if (fire) this.localBurn = Math.max(this.localBurn ?? 0, performance.now() + 2500);
      if (me?.body?.inWater && !lava) this.localBurn = 0;
      if (this.role !== 'client' && me) {
        if (me.data.burnUntil > this.tickN) this.localBurn = Math.max(this.localBurn ?? 0, performance.now() + (me.data.burnUntil - this.tickN) * 50);
        else if (!lava && !fire) this.localBurn = Math.min(this.localBurn ?? 0, performance.now());
      }
      const c = this.renderer.camera.position;
      const headBl = BLOCKS[this.world.get(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z))];
      this.headInLava = !!(me?.alive && headBl?.liquid && hot(headBl));
      const burning = !!(me?.alive && (lava || (this.localBurn ?? 0) > performance.now()));
      const state = this.headInLava ? 'lava' : burning ? 'fire' : '';
      if (state !== this.fireFx) {
        this.fireFx = state;
        let el = document.getElementById('fire-fx');
        if (!el) { el = document.createElement('div'); el.id = 'fire-fx'; el.innerHTML = '<i></i><i></i><i></i><i></i><i></i><b></b><u></u>'; document.body.appendChild(el); }
        // Head in lava: the lava block's own texture fills the view (style.css #fire-fx.lava).
        if (state === 'lava' && !el.dataset.tex) { try { el.style.setProperty('--lava-tex', `url(${getAtlas().tile('lava').toDataURL()})`); el.dataset.tex = '1'; } catch { /* the gradient alone */ } }
        el.className = state;
      }
    }
    // Underwater: blue tint and short fog while the camera is in water. In
    // lava: a short orange-red fog, so only the lava right around you shows.
    {
      const c = this.renderer.camera.position;
      const headBl = BLOCKS[this.world.get(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z))];
      const inLava = !!headBl?.liquid && this.headInLava;
      const wet = !!headBl?.liquid && !inLava;
      if (wet !== this.underwater) {
        this.underwater = wet;
        let el = document.getElementById('underwater');
        if (!el) { el = document.createElement('div'); el.id = 'underwater'; document.body.appendChild(el); }
        el.classList.toggle('on', wet);
        if (wet) play('splash', { vol: 0.5 });
      }
      const f = this.renderer.scene.fog;
      if (f && (wet || inLava)) {
        if (!this.dryFog) this.dryFog = { c: f.color.getHex(), n: f.near, far: f.far, bg: this.renderer.scene.background?.getHex?.() };
        if (inLava) { f.color.set('#b8360a'); f.near = 0.05; f.far = 1.8; }
        else {
          // Deeper = darker; the sky dome isn't fogged, so hide it under water.
          const depth = Math.max(0, this.me?.body?.liquidSurface ? this.me.body.liquidSurface(this.world) - c.y : 1);
          f.color.set('#1d5fa8').multiplyScalar(Math.max(0.35, 1 - depth * 0.06)); f.near = 0.3; f.far = Math.max(7, 14 - depth * 0.6);
        }
        if (this.renderer.sky) this.renderer.sky.visible = false;
        this.renderer.scene.background?.copy?.(f.color);      // copy, never replace: the renderer keeps using this Color
      } else if (f && this.dryFog) {
        f.color.setHex(this.dryFog.c); f.near = this.dryFog.n; f.far = this.dryFog.far;
        if (this.renderer.sky) this.renderer.sky.visible = true;
        if (this.dryFog?.bg != null) this.renderer.scene.background?.setHex?.(this.dryFog.bg);
        this.dryFog = null;
      }
    }
    // Air under water: bubbles in the HUD and a few rising from the mouth.
    this.waterFx(dt);
    const L = this.local;

    // Actors.
    // Pets get in the way in combat and small-map modes: hidden there.
    const pets = this.rules.pets ?? !PETLESS_MODES.has(this.mode.id);
    const ctx = { firstPerson: this.cam === 0, world: this.world, particles: this.particles, showNames: this.rules.showNames, pets, tagXray: this.mode.tagThroughWalls ? (a) => this.mode.tagThroughWalls(this, a) : null };
    for (const a of this.actors.values()) {
      const v = this.views.get(a.id);
      if (!v) continue;
      // Sleeping far-away bots (big worlds): not drawn or animated.
      if (a.data?.asleep) { if (v.group.visible) v.group.visible = false; continue; }
      if (!v.group.visible && a.alive) v.group.visible = true;
      const remote = this.role === 'client' && a !== me;
      const pos = remote ? a.body.pos : a.body.lerp(alpha);
      const speed = remote ? (a.speedEst ?? 0) : Math.hypot(a.body.vel.x, a.body.vel.z) * 20;
      v.update(dt, pos, {
        alive: a.alive && !a.spectator, yaw: a.yaw, pitch: a.pitch, speed, sneak: a.body.sneaking, flying: a.body.flying, onGround: a.body.onGround,
        swing: a.swing, hurt: a.hurtTime > 0, held: this.role === 'client' ? (a === me ? me.inv.heldId() : a.netHeld) : this.heldOf(a),
        armor: this.role === 'client' && a !== me ? a.netArmor : this.armorOf(a), solid: a.data.solid,
        swim: !a.body.flying && !!BLOCKS[this.world.get(Math.floor(pos.x), Math.floor(pos.y + 0.6), Math.floor(pos.z))]?.liquid,
      }, ctx);
    }

    // Hand.
    const held = me.inv.held();
    this.fp.setPlayer(-1, me.name, me.look, me.color);
    this.fp.update({ id: held?.id ?? null, tint: held?.tint, block: !!me.data.blocking, swing: me.swing > 0 ? 1 - me.swing : 0, eat: me.eating >= 0 ? me.eating / 24 : -1, walked: L.walked * 0.6, bob: L.bob, tilt: 0, dt, firing: me.gunCd > 0, shot: (this.shotFlash = Math.max(0, (this.shotFlash ?? 0) - dt)) > 0,
      reload: me.reload > 0 && getItem(me.reloadItem) ? 1 - me.reload / getItem(me.reloadItem).reloadTicks : null });
    // Block cursor and cracks.
    if (this.target && !this.aimActor && me.alive && !me.spectator) {
      this.cursor.show(this.target);
      const br = L.breaking;
      this.cursor.setProgress(this.target, br && br.need > 0 ? br.done / br.need : 0);
    } else this.cursor.show(null);

    this.particles.update(dt);
    this.dropView.sync(this.drops, this.t, dt);
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.obj.material.opacity = Math.max(0, tr.life / 0.12);
      if (tr.life <= 0) { this.fx.remove(tr.obj); tr.obj.geometry.dispose(); this.tracers.splice(i, 1); }
    }
    for (const fn of this.frameHooks) fn(dt);
    this.updateHUD(dt);
    try { r.update(dt); } catch (e) { if (!this.warnedMesh) { this.warnedMesh = true; console.warn('[runtime] renderer.update', e); } }
    r.render();
  }

  // "E / Right-click" prompt under the crosshair for things you can use.
  updateInteractHint() {
    const t = this.target, me = this.me;
    let text = '';
    const va = this.aimActor;
    if (va?.mob && va.alive && va.def?.villager && me.alive && !this.ui && this.state === 'playing') text = 'trade';
    else if (t && me.alive && !me.spectator && !this.ui && this.state === 'playing') {
      const id = t.id, names = { [B.CHEST]: 'open chest', [B.ENDER_CHEST]: 'open ender chest', [B.CRAFTING]: 'craft', [B.FURNACE]: 'use furnace', [B.COMMAND_BLOCK]: 'edit command block', [B.GOLD_CHEST]: 'open gold chest', [B.DIAMOND_CHEST]: 'open diamond chest' };
      if (B.CHEST_SMALL != null) names[B.CHEST_SMALL] = 'open chest';
      if (B.LOOM != null) names[B.LOOM] = 'use loom';
      // Furnaces / crafting tables / looms only work in modes with stations;
      // elsewhere they're decoration (no prompt).
      if (!this.mode.stations && this.isStation(id)) delete names[id];
      text = this.mode.interactHint?.(this, me, t) ?? names[id] ?? '';
    }
    if (text === this.lastHint) return;
    this.lastHint = text;
    let el = document.getElementById('interact-hint');
    if (!el) { el = document.createElement('div'); el.id = 'interact-hint'; document.body.appendChild(el); }
    el.innerHTML = text ? `<kbd>E</kbd> ${esc(text)}` : '';
    el.classList.toggle('on', !!text);
  }

  // M: a top-down map of the area around you (players marked).
  toggleMap() {
    let el = document.getElementById('worldmap');
    if (el?.classList.contains('on')) { el.classList.remove('on'); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'worldmap';
      const key = [['#326edc', 'Water'], ['#ff6e1e', 'Lava'], ['#5aaa46', 'Grass'], ['#347830', 'Trees'], ['#decd8c', 'Sand'], ['#ebf2fa', 'Snow / ice'], ['#80848c', 'Stone'], ['#8c6038', 'Wood / buildings'], ['#826040', 'Dirt / paths'],
        ['#ffd23f', 'You', 1], ['#7cf7ff', 'Players', 1], ['#ff4b4b', 'Monsters', 1], ['#5affb0', 'Supply drop', 1]];
      el.innerHTML = `<div class="wm-card"><div class="wm-title">MAP <small>M to close · follows you</small></div><canvas width="384" height="384"></canvas><div class="wm-key">${key.map(([c, l, dot]) => `<span><i style="background:${c}${dot ? ';border-radius:50%' : ''}"></i>${l}</span>`).join('')}</div></div>`;
      document.body.appendChild(el);
    }
    el.classList.add('on');
    this.mapImg = null;
    this.drawMap(el.querySelector('canvas'));
  }

  // While the map is open it follows you: the ground is redrawn when you've
  // moved a few blocks, the markers (you, your heading, players) every frame.
  updateMap() {
    const el = document.getElementById('worldmap');
    if (!el?.classList.contains('on')) return;
    this.drawMap(el.querySelector('canvas'));
  }

  drawMap(cv) {
    const ctx = cv.getContext('2d'), w = this.world, R = 96, S = cv.width / (R * 2);
    const pos = this.me.body.pos;
    // Ground image: rebuilt only after moving 3+ blocks (it's the costly part).
    const M = this.mapImg;
    if (M && Math.hypot(M.x - pos.x, M.z - pos.z) < 3 && performance.now() - M.t < 4000) { this.drawMapMarks(ctx, cv, M, R, S); return; }
    const me = { x: Math.floor(pos.x), y: pos.y, z: Math.floor(pos.z) };
    const img = ctx.createImageData(cv.width, cv.height);
    const color = (id, y) => {
      const b = BLOCKS[id], n = (b?.name ?? '').toLowerCase();
      let c = b?.liquid ? (n.includes('lava') ? [255, 110, 30] : [50, 110, 220])
        : n.includes('snow') || n.includes('ice') ? [235, 242, 250]
        : n.includes('sand') ? [222, 205, 140]
        : n.includes('leaf') || n.includes('hedge') ? [52, 120, 48]
        : n.includes('turf') || n.includes('grass') || n.includes('moss') ? [90, 170, 70]
        : n.includes('log') || n.includes('plank') || n.includes('wood') || n.includes('timber') ? [140, 96, 56]
        : n.includes('mud') || n.includes('loam') || n.includes('dirt') || n.includes('path') ? [130, 96, 64]
        : [128, 132, 140];
      const shade = 0.75 + Math.min(0.4, Math.max(-0.2, (y - me.y) * 0.02));
      return c.map((v) => Math.max(0, Math.min(255, v * shade)));
    };
    for (let py = 0; py < cv.height; py += 2) for (let px = 0; px < cv.width; px += 2) {
      const x = Math.floor(me.x - R + px / S), z = Math.floor(me.z - R + py / S);
      let y = Math.min(w.sy - 2, Math.floor(me.y) + 24), id = 0;
      for (; y > 0; y--) { id = w.get(x, y, z); if (id && (BLOCKS[id]?.solid || BLOCKS[id]?.liquid)) break; }
      const c = id ? color(id, y) : [20, 18, 40];
      for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = ((py + oy) * cv.width + px + ox) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; }
    }
    this.mapImg = { x: me.x, z: me.z, img, t: performance.now() };
    this.drawMapMarks(ctx, cv, this.mapImg, R, S);
  }

  drawMapMarks(ctx, cv, M, R, S) {
    // Keep the ground image centred on you as you walk (shifted, not rebuilt).
    const pos = this.me.body.pos;
    ctx.fillStyle = '#141228'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.putImageData(M.img, Math.round((M.x - pos.x) * S), Math.round((M.z - pos.z) * S));
    const me = pos;
    for (const m of this.mode.mapMarkers?.(this) ?? []) {
      const x = (m.x - me.x + R) * S, z = (m.z - me.z + R) * S;
      if (x < 0 || z < 0 || x > cv.width || z > cv.height) continue;
      ctx.fillStyle = m.color; ctx.beginPath(); ctx.rect(x - 5, z - 5, 10, 10); ctx.fill(); ctx.strokeStyle = '#0c0826'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const a of this.actors.values()) {
      if (!a.alive || a.spectator || a.data?.asleep) continue;
      if (a.mob) continue;   // a map shows people, not every animal and monster
      const x = (a.body.pos.x - me.x + R) * S, z = (a.body.pos.z - me.z + R) * S;
      if (x < 0 || z < 0 || x > cv.width || z > cv.height) continue;
      const mine = a === this.me, foe = a.mob;
      ctx.fillStyle = mine ? '#ffd23f' : foe ? '#ff4b4b' : '#7cf7ff';
      ctx.beginPath(); ctx.arc(x, z, mine ? 6 : 4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#0c0826'; ctx.lineWidth = 2; ctx.stroke();
      if (mine) { ctx.beginPath(); ctx.moveTo(x, z); ctx.lineTo(x - Math.sin(a.yaw) * 14, z - Math.cos(a.yaw) * 14); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.stroke(); }
    }
  }

  // Active potion effects (top left) and night vision.
  updateEffectsHUD() {
    const fx = this.me.effects ?? {};
    const keys = Object.keys(fx);
    const sig = keys.map((k) => `${k}${Math.ceil(fx[k].t / TPS)}`).join('|');
    if (sig === this.fxSig) return;
    this.fxSig = sig;
    let el = document.getElementById('effects-hud');
    if (!el) { el = document.createElement('div'); el.id = 'effects-hud'; document.body.appendChild(el); }
    const NAMES = { speed: ['Speed', '#47c8ff'], jump: ['Jump Boost', '#5fe04a'], invis: ['Invisible', '#b6bccb'], regen: ['Regeneration', '#ff7ab8'], strength: ['Strength', '#ff6a3a'], fire_res: ['Fire Resistance', '#ffa62b'], night: ['Night Vision', '#7c8cff'], slow: ['Slowness', '#6a7a9a'], absorb: ['Absorption', '#ffd84a'], poison: ['Poison', '#6aa83a'], levitate: ['Levitation', '#c8a8ff'] };
    el.innerHTML = keys.map((k) => { const [n, c] = NAMES[k] ?? [k, '#fff']; const s = Math.ceil(fx[k].t / TPS); return `<span style="--c:${c}"><i></i>${n}${fx[k].lv > 1 ? ' ' + 'I'.repeat(fx[k].lv) : ''} <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b></span>`; }).join('');
    this.renderer.gl?.domElement?.style && (this.renderer.gl.domElement.style.filter = fx.night ? 'brightness(1.45) saturate(1.1)' : '');
  }

  // Reload ring around the crosshair, so a reload never feels like lag.
  updateReloadRing() {
    const me = this.me, it = getItem(me.inv.heldId());
    const p = it?.kind === 'gun' && me.reload > 0 && me.alive ? 1 - me.reload / (it.reloadTicks || 30) : -1;
    let el = document.getElementById('reload-ring');
    if (!el) { el = document.createElement('div'); el.id = 'reload-ring'; el.innerHTML = '<i></i><b>RELOADING</b>'; document.body.appendChild(el); }
    el.classList.toggle('on', p >= 0);
    if (p >= 0) el.style.setProperty('--p', `${Math.round(p * 360)}deg`);
  }

  // Top-right key bar (map modes): which keys do what, plus your level.
  updateKeyBar() {
    const show = MAP_MODES.has(this.mode.id) && !this.me.spectator;
    let el = document.getElementById('keybar');
    if (!el) { el = document.createElement('div'); el.id = 'keybar'; document.body.appendChild(el); }
    el.classList.toggle('on', show);
    if (!show || el.dataset.lv === String(this.me.level)) return;
    el.dataset.lv = String(this.me.level);
    const k = (key, label) => `<span><kbd>${key}</kbd>${label}</span>`;
    el.innerHTML = `<b class="kb-lv">LV ${this.me.level ?? 1}</b>${k('M', 'Map')}${k('E', 'Bag')}${k('F3', 'Info')}${k('V', 'Emotes')}`;
  }

  // Endless (chunked) worlds start at 16384 16384 internally; players see that spot as 0 0.
  coordOffset() { return this.world?.chunked ? 16384 : 0; }

  // Coordinates box: on in building modes, F3 toggles it anywhere.
  updateCoords() {
    const show = this.showCoords ?? ['creative', 'custom'].includes(this.mode.id);
    let el = document.getElementById('coords');
    if (!el) { el = document.createElement('div'); el.id = 'coords'; document.body.appendChild(el); }
    el.classList.toggle('on', show && !this.me.spectator);
    el.classList.toggle('f3-full', show && this.f3Level === 2);
    if (show && this.f3Level === 2) { if ((this.coordT = (this.coordT ?? 0) + 1) % 10 === 0) el.innerHTML = debugHTML(this); return; }
    if (!show || (this.coordT = (this.coordT ?? 0) + 1) % 6) return;
    const P = this.me.body.pos, t0 = this.target, o = this.coordOffset();
    const p = { x: P.x - o, y: P.y, z: P.z - o }, t = t0 ? { ...t0, x: t0.x - o, z: t0.z - o } : null;
    const dirs = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
    const yawDeg = ((this.me.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const facing = dirs[Math.round(yawDeg / 45) % 8];
    el.innerHTML = `<b>X</b> ${p.x.toFixed(1)} <b>Y</b> ${p.y.toFixed(1)} <b>Z</b> ${p.z.toFixed(1)} <i>facing ${facing}</i>`
      + (t ? `<br><b>Looking at</b> ${t.x} ${t.y} ${t.z} <i>${esc(BLOCKS[t.id]?.name ?? '')}</i>` : '');
  }

  updateHUD(dt) {
    const me = this.me, hud = this.hud;
    trackFrame(dt);
    try { this.updateInteractHint(); this.updateCoords(); this.updateKeyBar(); this.updateReloadRing(); this.updateEffectsHUD(); } catch (e) { /* hint only */ }
    hud.update(dt);
    // Spectators: no hotbar, HP bar or ammo.
    if (me.spectator) { hud.setHotbar(null); hud.hpbar?.classList.add('hidden'); hud.setHealth(0, 20, false); hud.setAmmo(null); }
    else hud.setHotbar(me.inv);
    if (me.spectator) { /* hidden above */ } else if (this.rules.hpBar) {
      hud.setHealth(0, 20, false);
      hud.setHpBar(me.hp, me.maxHp, (this.role === 'client' ? this.hudData : this.myHud)?.hpColor);
    } else if (this.rules.noHealth || me.data?.creative) hud.setHealth(0, 20, false);   // Creative / editing (or /gamemode creative): no hearts
    else hud.setHealth(Math.max(0, me.hp), me.maxHp, !me.spectator);
    hud.setFood(this.rules.hunger && !me.spectator && !me.data?.creative ? me.food : null);
    const it = me.spectator ? null : getItem(me.inv.heldId());
    hud.setAmmo(it?.kind === 'gun' ? { cur: me.ammo[it.id] ?? it.mag, max: this.mode.infiniteAmmo ? '∞' : me.reserve?.[it.id] ?? (it.reserve ?? it.mag * 3), reload: me.reload > 0 ? 1 - me.reload / it.reloadTicks : null, name: it.name, id: it.id } : null);
    hud.setKills(this.rules.killBadge ? me.kills : null, this.myHud?.killIcon ?? this.hudData?.killIcon);
    // Mode HUD: objective bar and scoreboard.
    if (this.state === 'lobby') {
      const left = Math.ceil(this.lobbyLeft / TPS);
      const human = this.humanCount();
      hud.setObjective(this.role === 'client'
        ? `<div class="obj-pill">Waiting for the host to start…</div>`
        : `<div class="obj-pill">${this.lobbyKind === 'private' ? `Room <b>${this.roomCode}</b> · ` : ''}${human} player${human > 1 ? 's' : ''} here · starting in <b>${left}s</b> · <kbd>Enter</kbd> start now</div>`);
      hud.setBoard(null);
    } else {
      const d = this.role === 'client' ? this.hudData : (this.tickN % 5 === 0 || !this.myHud ? (this.myHud = this.mode.hud?.(this, me) ?? null) : this.myHud);
      hud.setObjective(d?.objective ?? '');
      hud.setBoard(d?.board?.title ?? '', d?.board?.rows ?? null);
      hud.setBoss(d?.boss?.name ?? null, d?.boss?.frac ?? 0);
    }
    // Tab list.
    if (this.input.keys.has('Tab') && !this.ui && renderTabList(this)) {
      hud.setTab(renderTabList(this));
    } else if (this.input.keys.has('Tab') && !this.ui) {
      const rows = [...this.actors.values()].filter((a) => a.kind !== 'mob').sort((a, b) => b.kills - a.kills)
        .map((a) => `<div class="tab-row"><span style="color:${a.team >= 0 ? TEAMS[a.team].css : '#fff'}">${esc(a.name)}</span><small>${a.kind === 'bot' ? 'BOT' : a.human ? 'PLAYER' : ''}</small><b>${a.kills}</b></div>`).join('');
      hud.setTab(`<div class="tab-title">${esc(this.mode.name ?? '')}</div>${rows}`);
    } else hud.setTab(null);
  }

  // ============================================================ ending

  // Called by modes (host): result per actor via mode.result(game, actor).
  end(summary = {}) {
    if (this.state === 'ended') return;
    this.state = 'ended';
    for (const a of this.actors.values()) {
      if (!a.human) { if (summary.winners?.includes(a) && a.brain) a.brain.say('win'); continue; }
      const won = summary.winners ? summary.winners.includes(a) : !!summary.won;
      const r = { mode: this.mode.id, won, title: won ? (summary.winTitle ?? 'VICTORY!') : (summary.loseTitle ?? 'GAME OVER'), text: summary.text ?? '', kills: a.kills, score: a.score ?? 0 };
      if (a === this.me) this.showEnd(r);
      else this.net.send(a.peer, { t: 'end', r });
    }
  }

  showEnd(r) {
    if (this.shownEnd) return;
    this.shownEnd = true;
    this.state = 'ended';
    setMusic(r.won ? 'victory' : null);
    this.hud.showTitle(r.title, r.text, 5, r.won ? '#ffd23f' : '#ff6b5a');
    play(r.won ? 'win' : 'lose');
    const rw = r.noReward ? { coins: 0, bonus: 0, xp: 0, gems: 0, levels: [] } : reward(this.mode.id, { won: r.won, kills: r.kills ?? this.me.kills, score: r.score ?? 0, seconds: (this.tickN - (this.startTick ?? 0)) / TPS });
    this.endResult = { ...r, reward: rw };
    setTimeout(() => { if (!this.disposed) this.leave(); }, 4500);
  }

  endWith(r) { this.showEnd(r); }
}

export { TPS, TICK, TEAMS };
