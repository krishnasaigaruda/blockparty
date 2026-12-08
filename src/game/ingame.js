// In-game menus (owned by the in-game UI package):
//   B   = the Locker: SHOP (from mode.shop) / PLAYERS / SKINS / EMOTES
//   Q   = emote wheel (hold, aim with the mouse, release; or tap and click)
//   Tab = player list with ranks, levels, K/D and ping (renderTabList)
// installIngame(game) runs once per game after the HUD exists.
import * as THREE from 'three';
import { getProfile, save, fullLook, xpForLevel } from '../profile.js';
import { SKINS, HATS, FACES, BACKS, CAPES, TRAILS, ZOMBIES, RARITY } from '../cosmetics/catalog.js';
import { EMOTES, emoteById, ownsEmote, wheelEmotes, equipEmote, buyEmote, WHEEL_SLOTS } from '../cosmetics/emotes.js';
import { createAvatar } from '../cosmetics/avatar.js';
import { getItem } from '../engine/game/items.js';
import { BLOCKS } from '../engine/world/blocks.js';
import { play } from '../engine/audio.js';
import { faceIcon } from '../engine/render/models.js';
import { TEAMS } from '../engine/config.js';
import { ICON } from '../ui/icons.js';
import { thumb } from '../hub/thumbs.js';
import { applyEmotePose } from './actor.js';
import { iconURL, esc, rankOf, levelBadge, rankChip } from './hud.js';
import { allowed, runCommand } from './commands.js';
import { cardHTML } from '../hub/profileui.js';   // profile cards (click a player)
import * as F from '../net/friends.js';

const now = () => performance.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const S = 'stroke="#0c0826" stroke-width="2" stroke-linejoin="round"';
const svg = (body) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const IC = {
  shop: svg(`<path d="M4.5 8.5h15l-1.4 12h-12.2z" fill="#ffd23f" ${S}/><path d="M9 8.5V6.5a3 3 0 0 1 6 0v2" fill="none" stroke="#0c0826" stroke-width="2.4" stroke-linecap="round"/><path d="M8 13h8" stroke="#c98a10" stroke-width="2" stroke-linecap="round"/>`),
  players: svg(`<circle cx="15.5" cy="8.5" r="3.2" fill="#ff8ad8" ${S}/><path d="M11 20c.3-3.6 2.3-5.7 4.5-5.7S20.7 16.4 21 20z" fill="#ff8ad8" ${S}/><circle cx="8.5" cy="8" r="3.6" fill="#7cf7ff" ${S}/><path d="M2.5 20.5c.3-4.2 2.8-6.5 6-6.5s5.7 2.3 6 6.5z" fill="#7cf7ff" ${S}/>`),
  skins: svg(`<path d="M8 3.5 3 6.3l2 4.9 2.2-1V20.5h9.6V10.2l2.2 1 2-4.9-5-2.8c-.6 1.7-2.1 2.8-4 2.8s-3.4-1.1-4-2.8z" fill="#8af25a" ${S}/><path d="M12 9v11" stroke="#3faa2a" stroke-width="1.6"/>`),
  emotes: svg(`<circle cx="12" cy="12" r="9.2" fill="#ffb03a" ${S}/><circle cx="8.8" cy="10" r="1.5" fill="#0c0826"/><circle cx="15.2" cy="10" r="1.5" fill="#0c0826"/><path d="M7.4 13.6c1.3 3 7.9 3 9.2 0z" fill="#0c0826"/><path d="M9 15.4c1.6 1 4.4 1 6 0" stroke="#ff6b8a" stroke-width="1.6" fill="none"/>`),
  lock: svg(`<rect x="4.5" y="10" width="15" height="11" rx="2.5" fill="#d8dae4" ${S}/><path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="#0c0826" stroke-width="2.6"/><rect x="11" y="13.5" width="2" height="4" rx="1" fill="#0c0826"/>`),
  plus: svg(`<path d="M12 5v14M5 12h14" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".55"/>`),
};
const TABS = [
  { id: 'shop', title: 'SHOP', icon: IC.shop },
  { id: 'players', title: 'PLAYERS', icon: IC.players },
  { id: 'skins', title: 'SKINS', icon: IC.skins },
  { id: 'emotes', title: 'EMOTES', icon: IC.emotes },
];
const LOOK_TABS = [
  { id: 'skins', title: 'Outfits', list: SKINS, slot: 'skin' },
  { id: 'hats', title: 'Hats', list: HATS, slot: 'hat' },
  { id: 'faces', title: 'Face', list: FACES, slot: 'face' },
  { id: 'backs', title: 'Back', list: BACKS, slot: 'back' },
  { id: 'capes', title: 'Capes', list: CAPES, slot: 'cape' },
  { id: 'trails', title: 'Trails', list: TRAILS, slot: 'trail' },
  { id: 'zombies', title: 'Zombie', list: ZOMBIES, slot: 'zombie' },
];
const rar = (r) => RARITY[r] ?? RARITY.common;
const IG_FX = new Set(['emote', 'igstats']);
const IG_ACT = new Set(['emote', 'look', 'igping']);

// ------------------------------------------------------------ 3D previews
// One small offscreen renderer shared by every game (never one per game, so
// WebGL contexts don't pile up). Draws an avatar, optionally mid-emote.
const PV = { gl: null, scene: null, cam: null, models: new Map(), W: 240, H: 280 };
function pvSetup() {
  PV.gl = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  PV.gl.setPixelRatio(1);
  PV.gl.setSize(PV.W, PV.H, false);
  PV.scene = new THREE.Scene();
  PV.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 2.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(1.5, 2.2, -2);
  PV.scene.add(sun);
  PV.cam = new THREE.PerspectiveCamera(30, PV.W / PV.H, 0.05, 50);
}
function pvModel(spec) {
  const key = JSON.stringify(spec);
  let m = PV.models.get(key);
  if (!m) {
    m = createAvatar({ name: spec.name ?? 'player', look: spec.look, hat: spec.hat, face: spec.face, back: spec.back, cape: spec.cape, shoulder: spec.shoulder, hands: spec.hands, boots: spec.boots, showName: false });
    m.shadow.visible = false;
    PV.models.set(key, m);
    if (PV.models.size > 8) {
      const [k0, old] = PV.models.entries().next().value;
      PV.models.delete(k0);
      old.root.traverse((o) => { if (o.geometry) o.geometry.dispose?.(); });
    }
  }
  return m;
}
// Render spec (avatar) with emote `emote` at time t; yaw turns the camera.
function pvRender(spec, { emote = null, t = 0, yaw = 0.42, dt = 0.016, frame = 'full' } = {}) {
  if (!PV.gl) pvSetup();
  const m = pvModel(spec);
  m.animate(dt, { speed: 0 });
  m.body.position.set(0, 0, 0); m.body.rotation.set(0, 0, 0);
  if (emote) applyEmotePose(m, emote, t, 1);
  PV.scene.add(m.root);
  const target = new THREE.Vector3(0, { tall: 1.25, full: 1.0, thumb: 1.05 }[frame] ?? 1, 0);
  const dist = { tall: 6.4, full: 5.2, thumb: 4.1 }[frame] ?? 5.2;
  PV.cam.position.set(Math.sin(yaw) * -dist, target.y + dist * 0.16, Math.cos(yaw) * -dist);
  PV.cam.lookAt(target);
  PV.gl.clear();
  PV.gl.render(PV.scene, PV.cam);
  PV.scene.remove(m.root);
  return PV.gl.domElement;
}
const poseCache = new Map();
const poseQueue = [];
let posePumping = false;
// <img> of `spec` frozen in emote `id`'s card pose; fills in when rendered.
function poseThumb(spec, id, cls = 'igc-ico') {
  const key = `${id}|${JSON.stringify(spec)}`;
  const url = poseCache.get(key);
  if (!url && !poseQueue.some((q) => q.key === key)) {
    poseQueue.push({ key, spec, id });
    if (!posePumping) {
      posePumping = true;
      const step = () => {
        const t0 = now();
        while (poseQueue.length && now() - t0 < 10) {
          const q = poseQueue.shift();
          const def = emoteById(q.id);
          const cv = pvRender(q.spec, { emote: q.id, t: def?.thumbT ?? 0.5, yaw: 0.38, frame: 'thumb' });
          const u = cv.toDataURL('image/png');
          poseCache.set(q.key, u);
          for (const el of document.querySelectorAll(`img[data-pose="${CSS.escape(q.key)}"]`)) { el.src = u; el.classList.remove('pending'); }
        }
        if (poseQueue.length) requestAnimationFrame(step); else posePumping = false;
      };
      requestAnimationFrame(step);
    }
  }
  return `<img class="${cls}${url ? '' : ' pending'}" data-pose="${esc(key)}" src="${url ?? 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='}" alt="" draggable="false">`;
}

// Shop icons: item id (3D icon via iconURL), image URL, inline SVG, or an
// avatar spec object ({ kind: 'avatar', look, ... }) rendered by thumbs.js.
function iconHTML(icon, id, cls = 'igc-ico') {
  if (icon && typeof icon === 'object') return thumb(icon, cls);
  const s = icon ?? id;
  if (typeof s === 'string' && s.trimStart().startsWith('<')) return `<span class="${cls} svgi">${s}</span>`;
  const src = typeof s === 'string' && /^(data:|https?:|\.{0,2}\/|assets\/|blob:)/.test(s) ? s : iconURL(s);
  return src ? `<img class="${cls}" src="${src}" alt="" draggable="false">` : `<span class="${cls}"></span>`;
}

function setHTML(el, html) { if (el && el._html !== html) { el._html = html; el.innerHTML = html; return true; } return false; }

// ------------------------------------------------------------ mode hook chaining
// runtime forwards unknown fx kinds to mode.onFx, 'act' messages to
// mode.onAction and unknown client messages to mode.onClientMessage. Wrap each
// once per mode object and hand ours to game.ingame.
const chained = new WeakSet();
function chainMode(mode) {
  if (!mode || chained.has(mode)) return;
  chained.add(mode);
  const prevFx = mode.onFx, prevAct = mode.onAction, prevMsg = mode.onClientMessage;
  mode.onFx = function (g, fx) { if (fx && IG_FX.has(fx.k) && g.ingame) return g.ingame.onFx(fx); return prevFx?.call(this, g, fx); };
  mode.onAction = function (g, a, m) { if (m && IG_ACT.has(m.kind) && g.ingame) return g.ingame.onAction(a, m); return prevAct?.call(this, g, a, m); };
  mode.onClientMessage = function (g, m) { if (m?.t === 'igpong' && g.ingame) return g.ingame.onPong(m); return prevMsg?.call(this, g, m); };
}

// Room-owner tools (TP, bring, heal, kill, time, rules) only where they can't
// spoil a fair game: private rooms (a room code) and sandbox worlds (Survival,
// One Block, Sky Block, Creative, Custom Games). Kick: private rooms only.
const SANDBOX = new Set(['survival', 'oneblock', 'skyblock', 'creative', 'custom']);
const privateRoom = (g) => g.role === 'host' && !!g.roomCode;
const ownerTools = (g) => privateRoom(g) || SANDBOX.has(g.mode.id) || !!g.mode.persist;

export function installIngame(game) {
  chainMode(game.mode);
  const ui = new IngameUI(game);
  game.ingame = ui;
  game.keyHooks.set('KeyB', (e) => ui.toggleMenu(e));
  game.keyHooks.set('KeyV', (e) => ui.qDown(e));   // emote wheel (Q is drop)
  game.keyHooks.set('Enter', (e) => ui.enterChat(e));
  game.hud.decorateChat = (html) => ui.decorateChat(html);
  game.frameHooks.push((dt) => ui.frame(dt));
  game.tickHooks.push(() => ui.tick());
}

// Return HTML for the Tab list, or null to use the runtime's default list.
export function renderTabList(game) { return game.ingame ? game.ingame.tabList() : null; }

// ============================================================ the UI

class IngameUI {
  constructor(g) {
    this.g = g;
    this.root = g.hud.root;
    this.isOpen = false;
    this.tab = null;
    this.sub = { shop: null, skins: 'skins' };
    this.hover = null;
    this.pick = {};
    this.slot = 0;
    this.wheel = null;
    this.ecam = null;          // emote camera (see emoteCamFrame)
    this.lastEmoteAt = 0;
    this.rtt = null;
    this.toastUntil = 0;
    this.refreshT = 0;
    this.dock = document.createElement('div');
    this.dock.className = 'igdock';
    this.root.appendChild(this.dock);
    this.onKeyCap = (e) => this.keyCap(e);
    window.addEventListener('keydown', this.onKeyCap, true);
  }

  get me() { return this.g.me; }
  myLevel() { return getProfile().level ?? this.me?.level ?? 1; }

  // ------------------------------------------------------------ per frame / tick

  frame(dt) {
    const g = this.g, me = this.me;
    if (g.disposed) return;
    if (me && g.hud.myName !== me.name) g.hud.myName = me.name;
    this.updateDock();
    if (this.isOpen) {
      if (g.state === 'ended') { this.closeMenu(); return; }
      if ((this.refreshT -= dt) <= 0) { this.refreshT = 0.5; this.render(); }
      this.previewFrame(dt);
      if (this.toastUntil && now() > this.toastUntil) { this.toastUntil = 0; this.el.toast.classList.remove('show'); }
    }
    if (this.wheel) this.wheelFrame();
    // My emote: cancel on input; the emote camera follows it.
    if (me?.emote && !this.wheel && !this.isOpen && !g.ui && now() - me.emote.at > 150) {
      const inp = g.input;
      const moved = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => inp.keys.has(k) && inp.pressed.has(k)) || inp.mouse.leftPressed || inp.mouse.rightPressed;
      if (moved) this.stopMyEmote();
    }
    this.emoteCamFrame(dt);
    this.root.classList.toggle('ig-ecam', !!this.ecam);
    // Old chat lines come back while typing.
    g.hud.chatBox.classList.toggle('open', g.ui === 'chat');
  }

  tick() {
    const g = this.g;
    if (g.disposed) return;
    const host = g.role !== 'client';
    if (host) {
      // Bots: the odd emote while idle and out of danger; never mid-fight.
      if (g.tickN % 10 === 0) {
        for (const a of g.actors.values()) {
          if (a.kind !== 'bot') continue;
          if (a.emote && (a.gunCd > 0 || a.swing > 0.5)) { a.emote = null; this.sendEmote(a, null); continue; }
          const v = a.body.vel;
          const still = a.alive && !a.spectator && a.body.onGround && Math.hypot(v.x, v.z) < 0.02;
          a.data.igIdle = still ? (a.data.igIdle ?? 0) + 10 : 0;
          if (a.emote || a.data.igIdle < 50 || Math.random() > 0.035) continue;
          if (g.state === 'playing' && a.brain?.nearestEnemy?.(28)) continue;
          const pool = EMOTES.filter((e) => e.rarity !== 'mythic' || Math.random() < 0.3);
          const e = pool[Math.floor(Math.random() * pool.length)];
          a.emote = { id: e.id, at: now() };
          a.data.igIdle = -200;
          this.sendEmote(a, e.id);
        }
      }
      // Clients don't run the simulation: send them levels, K/D and ping.
      if (g.role === 'host' && g.tickN % 20 === 0 && g.net) {
        const s = [];
        for (const a of g.actors.values()) if (a.kind !== 'mob') s.push([a.id, a.kills | 0, a.deaths | 0, a.level | 0, a === g.me ? -1 : (a.data.igPing ?? null)]);
        g.net.broadcast({ t: 'fx', fx: { k: 'igstats', s } });
      }
    } else if (g.tickN % 60 === 0 && g.net) {
      g.net.send({ t: 'act', kind: 'igping', ts: now(), rtt: this.rtt });
    }
  }

  // ------------------------------------------------------------ network

  onFx(fx) {
    const g = this.g;
    if (fx.k === 'emote') {
      const a = g.actors.get(fx.id);
      if (!a) return;
      if (!fx.emote) { if (a !== g.me) a.emote = null; return; }
      if (!emoteById(fx.emote)) return;
      if (a === g.me && a.emote?.id === fx.emote && now() - a.emote.at < 2000) return;  // my own echo
      a.emote = { id: fx.emote, at: now() };
    } else if (fx.k === 'igstats' && g.role === 'client') {
      for (const [id, k, d, lv, ping] of fx.s ?? []) {
        const a = g.actors.get(id);
        if (!a) continue;
        a.kills = k; a.deaths = d;
        if (lv) a.level = lv;
        a.data.igPing = ping;
      }
    }
  }

  onAction(a, m) {
    const g = this.g;
    if (!a) return;
    if (m.kind === 'emote') {
      if (m.emote && !emoteById(m.emote)) return;
      if (m.emote && now() - (a.data.igEmoteAt ?? 0) < 400) return;
      a.data.igEmoteAt = now();
      a.emote = m.emote ? { id: m.emote, at: now() } : null;
      if (g.net) g.net.broadcast({ t: 'fx', fx: { k: 'emote', id: a.id, emote: m.emote ?? null } });
    } else if (m.kind === 'look') {
      if (m.look && typeof m.look === 'object') a.look = m.look;
      if (m.cos && typeof m.cos === 'object') a.cos = m.cos;
      if (m.look0 && typeof m.look0 === 'object') a.data.look0 = m.look0;
      g.updateActor(a);
    } else if (m.kind === 'igping') {
      if (typeof m.rtt === 'number') a.data.igPing = Math.round(clamp(m.rtt, 0, 9999));
      g.sendTo(a, { t: 'igpong', ts: m.ts });
    }
  }

  onPong(m) { if (typeof m.ts === 'number') this.rtt = Math.round(now() - m.ts); }

  // Tell everyone else that `a` started (or stopped, id null) an emote.
  sendEmote(a, id) {
    const g = this.g;
    if (g.role === 'client') { if (a === g.me) g.net?.send({ t: 'act', kind: 'emote', emote: id }); }
    else if (g.role === 'host') g.net?.broadcast({ t: 'fx', fx: { k: 'emote', id: a.id, emote: id } });
  }

  // ------------------------------------------------------------ keys

  keyCap(e) {
    const g = this.g;
    if (g.disposed) { window.removeEventListener('keydown', this.onKeyCap, true); return; }
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e === this.ownEvent) return;   // the key press that just opened a menu
    const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
    if (typing && e.code !== 'Escape') return;
    if (this.isOpen) {
      if (e.code === 'KeyB' || e.code === 'Escape') { stop(); if (!e.repeat) this.closeMenu(); return; }
      if (e.code === 'Tab') { stop(); return; }
      return;
    }
    if (this.wheel?.shown) {
      if (/^Digit[1-8]$/.test(e.code)) { stop(); const i = Number(e.code.slice(5)) - 1; this.closeWheel(); this.playSlot(i); return; }
      if (e.code === 'KeyV') { stop(); if (!e.repeat && this.wheel.sticky) { const h = this.wheel.hover; this.closeWheel(); if (h >= 0) this.playSlot(h); } return; }
      if (e.code === 'Escape') { stop(); this.closeWheel(); }
    }
  }

  // ------------------------------------------------------------ chat

  // Enter opens chat too (T and / already do), except in the lobby where the
  // host's Enter starts the game.
  enterChat() {
    const g = this.g;
    if (g.state === 'ended' || g.state === 'loading' || !g.openChat) return false;
    if (g.state === 'lobby' && g.role !== 'client') return false;
    g.openChat();
    return true;
  }

  // Player lines arrive as `<b style="color:..">Name</b> text`: add the
  // speaker's level badge and split name and text for styling.
  decorateChat(html) {
    const m = /^<b style="color:([^"<>]*)">([^<]*)<\/b>\s?/.exec(html);
    if (!m) return html;
    let who = null;
    for (const a of this.g.actors.values()) if (a.kind !== 'mob' && esc(a.name) === m[2]) { who = a; break; }
    if (!who) return html;
    const me = who === this.g.me ? ' me' : '';
    return `<span class="cm-who${me}">${levelBadge(who.level)}<b style="color:${m[1]}">${m[2]}</b></span><span class="cm-txt">${html.slice(m[0].length)}</span>`;
  }

  // ------------------------------------------------------------ dock (HUD key hints)

  updateDock() {
    const lv = this.myLevel();
    const shop = !!this.g.mode.shop;
    setHTML(this.dock, `${levelBadge(lv, 'big')}<span class="igdock-keys"><span><kbd>B</kbd>${shop ? 'Shop' : 'Menu'}</span><span><kbd>V</kbd>Emotes</span><span><kbd>Tab</kbd>Players</span>${this.g.voice ? `<span class="vc-chip ${this.g.voice.live() ? 'live' : ''}${this.g.voice.deafened ? ' deaf' : ''}"><kbd>G</kbd>${this.g.voice.live() ? 'Mic on' : this.g.voice.deafened ? 'Muted' : 'Talk'}</span>` : ''}</span>`);
    this.dock.classList.toggle('hidden', this.g.state === 'ended' || !!this.g.ui && this.g.ui !== 'emote');
  }

  // ============================================================ B menu

  toggleMenu(e) {
    const g = this.g;
    if (g.state === 'ended' || g.state === 'loading' || !this.me) return false;
    this.ownEvent = e;
    if (this.isOpen) this.closeMenu(); else this.openMenu();
    return true;
  }

  build() {
    const box = document.createElement('div');
    box.className = 'igm hidden';
    box.innerHTML = `<div class="igm-panel">
      <nav class="igm-rail"></nav>
      <section class="igm-main">
        <header class="igm-head"><div class="igm-titles"><h2 class="igm-title"></h2><div class="igm-subs"></div></div><div class="igm-me"></div></header>
        <div class="igm-body"><div class="igm-scroll"><div class="igm-strip"></div><div class="igm-grid"></div></div><aside class="igm-detail"></aside></div>
        <footer class="igm-foot"><span><kbd>B</kbd> or <kbd>Esc</kbd> close</span><span class="igm-tip"></span></footer>
      </section>
      <button class="igm-x" data-close="1" aria-label="Close">${ICON.close}</button>
      <div class="igm-toast"></div>
    </div>`;
    this.root.appendChild(box);
    const q = (s) => box.querySelector(s);
    this.el = { box, panel: q('.igm-panel'), rail: q('.igm-rail'), title: q('.igm-title'), subs: q('.igm-subs'), me: q('.igm-me'), body: q('.igm-body'), scroll: q('.igm-scroll'), strip: q('.igm-strip'), grid: q('.igm-grid'), detail: q('.igm-detail'), tip: q('.igm-tip'), toast: q('.igm-toast') };
    this.pvCanvas = document.createElement('canvas');
    this.pvCanvas.width = PV.W; this.pvCanvas.height = PV.H;
    this.pvCanvas.className = 'igd-canvas';
    box.addEventListener('click', (e) => this.onClick(e));
    box.addEventListener('mouseover', (e) => {
      const c = e.target.closest('[data-card]');
      const id = c ? c.dataset.card : null;
      if (id !== this.hover) { this.hover = id; this.renderDetail(); }
    });
    box.addEventListener('mousedown', (e) => { if (e.target === box) e.preventDefault(); });
  }

  openMenu() {
    const g = this.g;
    if (!this.el) this.build();
    if (this.wheel) this.closeWheel();
    if (this.me?.emote) this.stopMyEmote();
    g.ui = 'locker';            // before unlocking, so the pause menu stays shut
    g.input.unlock();
    g.hud.resume.classList.add('hidden');
    this.isOpen = true;
    document.body.classList.add('igm-open');   // hides the map-mode key bar that sat over the close button
    this.hover = null;
    this.pick = {};
    if (!this.tab || (this.tab === 'shop' && !this.shopData())) this.tab = this.shopData() ? 'shop' : 'players';
    this.el.box.classList.remove('hidden');
    this.el.panel.classList.remove('pop'); void this.el.panel.offsetWidth; this.el.panel.classList.add('pop');
    play('click');
    this.render(true);
  }

  closeMenu() {
    const g = this.g;
    if (!this.isOpen) return;
    this.isOpen = false;
    document.body.classList.remove('igm-open');
    this.closeCard();
    this.el.box.classList.add('hidden');
    if (g.ui === 'locker') g.ui = null;
    play('click');
    if (g.state === 'ended' || g.disposed) return;
    g.input.lock();
    // Esc doesn't count as a user gesture for pointer lock: offer a click.
    setTimeout(() => { if (!g.disposed && !g.input.locked && !g.ui && g.state !== 'ended') g.hud.resume.classList.remove('hidden'); }, 150);
  }

  toast(msg, bad = false) {
    const t = this.el.toast;
    t.textContent = msg;
    t.classList.toggle('bad', bad);
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
    this.toastUntil = now() + 2200;
  }

  shopData() {
    const g = this.g;
    if (!g.mode.shop || !this.me) return null;
    try { const d = g.mode.shop(g, this.me); return d?.tabs?.length ? d : null; } catch (err) { console.warn('mode.shop failed', err); return null; }
  }

  onClick(e) {
    const t = e.target;
    if (t === this.el.box || t.closest('[data-close]')) { this.closeMenu(); return; }
    const tab = t.closest('[data-tab]');
    if (tab) { if (this.tab !== tab.dataset.tab) { this.tab = tab.dataset.tab; this.hover = null; play('click'); this.render(true); } return; }
    const sub = t.closest('[data-sub]');
    if (sub) { this.sub[this.tab] = sub.dataset.sub; this.hover = null; play('click'); this.render(true); return; }
    const slot = t.closest('[data-wslot]');
    if (slot) { this.slot = Number(slot.dataset.wslot); play('click'); this.render(true); return; }
    // Profile card overlay: its own buttons, and a click outside closes it.
    if (this.cardId && t.closest('.igpc-wrap')) {
      const pc = t.closest('[data-pc]');
      if (pc) { this.cardAction(pc.dataset.pc); return; }
      if (!t.closest('.pcard, .igpc-host')) { this.closeCard(); return; }
    }
    const act = t.closest('[data-act]');
    if (act) { this.action(act.dataset.act, act.dataset.id); if (this.cardId && act.dataset.act === 'host') this.closeCard(); return; }
    const prow = t.closest('[data-pcard]');
    if (prow) { this.openCard(prow.dataset.pcard); return; }
    const card = t.closest('[data-card]');
    if (card) this.cardClick(card.dataset.card, card);
  }

  // ------------------------------------------------------------ rendering

  render(force = false) {
    if (!this.el) return;
    const shop = this.shopData();
    if (this.tab === 'shop' && !shop) this.tab = 'players';
    this.shop = shop;
    setHTML(this.el.rail, TABS.filter((t) => t.id !== 'shop' || shop).map((t) => `<button class="igm-tab ${t.id === this.tab ? 'on' : ''}" data-tab="${t.id}">${t.icon}<span>${t.title}</span></button>`).join(''));
    setHTML(this.el.me, this.meHTML());
    this.el.box.dataset.view = this.tab;
    const fn = { shop: () => this.renderShop(shop), players: () => this.renderPlayers(), skins: () => this.renderSkins(), emotes: () => this.renderEmotes() }[this.tab];
    fn();
    this.renderDetail();
    const key = `${this.tab}|${this.sub[this.tab] ?? ''}`;
    if (this.el.scroll._tab !== key) { this.el.scroll._tab = key; this.el.scroll.scrollTop = 0; }
  }

  meHTML() {
    const p = getProfile();
    const r = rankOf(p.level);
    const need = xpForLevel(p.level);
    const f = clamp(p.xp / need, 0, 1);
    return `<div class="igm-lvl">${levelBadge(p.level, 'huge')}<div class="igm-xp"><b class="rk-${r.id}">${r.label.toUpperCase()}</b><div class="igm-xpbar"><i style="width:${(f * 100).toFixed(1)}%"></i></div><small>${p.xp} / ${need} XP</small></div></div>
      <div class="igm-money"><span title="Coins"><i class="cur coin"></i>${p.coins.toLocaleString()}</span><span title="Party Bucks"><i class="cur buck"></i>${p.gems.toLocaleString()}</span></div>`;
  }

  card({ id, name, iconHTML: ico, rarity = 'common', level = 0, owned = true, selected = false, price = 0, currency = 'coins', tag = '', hub = false, poor = false }) {
    const lv = this.myLevel();
    const locked = level > lv;
    const R = rar(rarity);
    let foot;
    if (locked) foot = `<span class="igc-foot lock">LEVEL ${level}</span>`;
    else if (hub) foot = `<span class="igc-foot price hubp"><i class="cur ${currency === 'gems' ? 'buck' : 'coin'}"></i>${price.toLocaleString()}</span>`;
    else if (selected) foot = `<span class="igc-foot on">${ICON.check}EQUIPPED</span>`;
    else if (!owned && price) foot = `<span class="igc-foot price"><i class="cur ${currency === 'gems' ? 'buck' : 'coin'}"></i>${price.toLocaleString()}</span>`;
    else foot = `<span class="igc-foot">${tag || 'OWNED'}</span>`;
    const isPick = this.pick[this.tab] === id;
    return `<button class="igc ${locked ? 'locked' : ''} ${selected ? 'sel' : ''} ${owned ? 'owned' : 'buy'} ${hub ? 'hub' : ''} ${isPick ? 'pick' : ''} ${poor && !selected && !locked ? 'poor' : ''}" data-card="${esc(id)}" style="--rc:${R.color}">
      <span class="igc-rar">${R.name}</span>${level > 1 && !locked ? `<span class="igc-lv">LV ${level}</span>` : ''}${hub ? '<span class="igc-hub">HUB SHOP</span>' : ''}${ico}<span class="igc-name">${esc(name)}</span>${foot}
      ${locked ? `<span class="igc-lock">${IC.lock}<b>LEVEL ${level}</b><small>NEEDED</small></span>` : ''}</button>`;
  }

  // ---------------------------------------------------------- SHOP

  renderShop(shop) {
    const tabs = shop.tabs;
    if (!tabs.some((t) => t.id === this.sub.shop)) this.sub.shop = tabs[0].id;
    const cur = tabs.find((t) => t.id === this.sub.shop);
    setHTML(this.el.title, esc((shop.title ?? `${this.g.mode.name ?? ''} Shop`).toUpperCase()));
    setHTML(this.el.subs, tabs.length > 1 ? tabs.map((t) => `<button class="igm-sub ${t.id === cur.id ? 'on' : ''}" data-sub="${esc(t.id)}">${esc(t.title)}</button>`).join('') : '');
    setHTML(this.el.strip, cur.note ? `<div class="igm-note">${cur.note}</div>` : '');
    // Unlock order: lowest level first (rarity breaks ties), when items have levels.
    const RANK = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };
    const items = new Set(cur.items.map((i) => i.level ?? 0)).size > 1
      ? [...cur.items].sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || (RANK[a.rarity] ?? 0) - (RANK[b.rarity] ?? 0))
      : cur.items;
    setHTML(this.el.grid, items.map((it) => this.card({ ...it, iconHTML: iconHTML(it.icon, it.id) })).join('') || '<div class="igm-empty">Nothing here right now.</div>');
    setHTML(this.el.tip, 'Click to equip. Locked items open as you level up.');
  }

  shopItem(id) { return this.shop?.tabs.find((t) => t.id === this.sub.shop)?.items.find((i) => i.id === id) ?? null; }

  // ---------------------------------------------------------- PLAYERS

  renderPlayers() {
    const g = this.g;
    const list = this.sortedPlayers();
    setHTML(this.el.title, 'PLAYERS');
    const humans = list.filter((a) => a.human).length;
    setHTML(this.el.subs, `<span class="igm-count">${list.length} in this room${humans > 1 ? ` · ${humans} real players` : ''}${g.roomCode ? ` · Room <b>${esc(g.roomCode)}</b>` : ''}</span>`);
    // Room owner: build switches for everyone, plus kick / build / op per player.
    const host = g.role !== 'client' && g.me && allowed(g, g.me, 'kick') && ownerTools(g);
    const priv = privateRoom(g);
    const P = g.perms ?? { build: true, break: true, allow: new Set(), deny: new Set() };
    const sw = (k, label, on) => `<button class="igh-sw ${on ? 'on' : 'off'}" data-act="host" data-id="${k}">${label} <b>${on ? 'ON' : 'OFF'}</b></button>`;
    setHTML(this.el.strip, host ? `<div class="igh-bar"><span>ROOM RULES</span>${sw('build', 'Placing', P.build !== false)}${sw('break', 'Breaking', P.break !== false)}${sw('pvp', 'PvP', !!g.rules.pvp)}${['day:DAY', 'night:NIGHT', 'healall:HEAL ALL', 'mobs:CLEAR MOBS'].map((x) => { const [k, l] = x.split(':'); return `<button class="igh-sw" data-act="host" data-id="${k}">${l}</button>`; }).join('')}</div>` : '');
    const rows = list.map((a, i) => {
      const team = a.team >= 0 ? this.teamInfo(a.team) : null;
      const ctl = host && a !== g.me ? `<span class="igh-row">${a.human ? `<button class="igh-b ${P.deny.has(a.name) ? 'bad' : ''}" data-act="host" data-id="deny|${esc(a.id)}">${P.deny.has(a.name) ? 'NO BUILD' : P.allow.has(a.name) ? 'CAN BUILD' : 'BUILD'}</button><button class="igh-b ${a.data?.op ? 'good' : ''}" data-act="host" data-id="op|${esc(a.id)}">${a.data?.op ? 'OP' : 'MAKE OP'}</button>` : ''}<button class="igh-b" data-act="host" data-id="tpto|${esc(a.id)}" title="Teleport to them">TP TO</button><button class="igh-b" data-act="host" data-id="bring|${esc(a.id)}" title="Bring them to you">BRING</button><button class="igh-b good" data-act="host" data-id="heal|${esc(a.id)}">HEAL</button><button class="igh-b bad" data-act="host" data-id="killp|${esc(a.id)}">KILL</button>${priv && a.human ? `<button class="igh-b kick" data-act="host" data-id="kick|${esc(a.id)}">KICK</button>` : ''}</span>` : '';
      return `<div class="igp click ${a === g.me ? 'me' : ''}" data-pcard="${esc(a.id)}" title="View profile">
        <span class="igp-pos">${i + 1}</span>
        <span class="igp-face" data-i="${esc(String(a.name).charAt(0).toUpperCase())}"><img src="${faceIcon(a.name, a.look)}" alt=""></span>
        <span class="igp-name"><b class="no-tr" style="color:${team?.css ?? '#fff'}">${esc(a.name)}${a.tag ? `<i class="igp-tagno">#${esc(a.tag)}</i>` : ''}</b>${a === g.me ? '<em>YOU</em>' : ''}${team ? `<small style="--tc:${team.css}">${esc(team.name)}</small>` : ''}</span>
        ${rankChip(a.level)}
        <span class="igp-stat"><small>KILLS</small><b>${a.kills | 0}</b></span>
        <span class="igp-stat"><small>DEATHS</small><b>${a.deaths | 0}</b></span>
        ${this.pingHTML(a, 'igp-tag')}${ctl}
      </div>`;
    }).join('');
    setHTML(this.el.grid, `<div class="igp-list">${rows}</div>`);
    setHTML(this.el.tip, 'Click a player to see their profile and add them as a friend.');
  }

  // ---------------------------------------------------------- PROFILE CARD (click a player)

  openCard(id) {
    const a = this.g.actors.get(id);
    if (!a) return;
    play('click');
    this.cardId = id;
    if (a.human && !a.prof) this.g.askProfile?.(id, true);   // cards come on demand from the host
    this.renderCard();
  }

  closeCard() { this.cardId = null; this.el?.panel.querySelector('.igpc-wrap')?.remove(); }

  // The runtime got a card we asked for.
  onProfile(id) { if (this.cardId === id && this.isOpen) this.renderCard(); }

  renderCard() {
    const g = this.g, a = g.actors.get(this.cardId);
    if (!a || !this.el) { this.closeCard(); return; }
    let wrap = this.el.panel.querySelector('.igpc-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'igpc-wrap'; this.el.panel.appendChild(wrap); }
    const host = g.role !== 'client' && g.me && allowed(g, g.me, 'kick') && a !== g.me && ownerTools(g);
    const hb = (k, label, cls = '') => `<button class="mini-btn ${cls}" data-act="host" data-id="${k}|${esc(a.id)}">${label}</button>`;
    const hostBtns = host ? `<div class="igpc-host"><span>ROOM OWNER</span>${hb('tpto', 'TP TO')}${hb('bring', 'BRING')}${hb('heal', 'HEAL', 'go')}${hb('killp', 'KILL')}${privateRoom(g) && a.human ? hb('kick', 'KICK') : ''}</div>` : '';
    const close = '<button class="mini-btn ghost" data-pc="close">Close</button>';
    if (!a.human) { wrap.innerHTML = cardHTML({ name: a.name, level: a.level ?? 1 }, { bot: true, look: a.look, buttons: close }) + hostBtns; return; }
    const card = a === g.me ? (a.prof ?? null) : a.prof;
    const st = card?.code ? F.friendState(card.code) : 'none';
    const fb = a === g.me ? '' : !card?.code ? '' : st === 'friend' ? '<span class="mini-btn ghost" aria-disabled="true">FRIENDS</span>'
      : st === 'pending' ? '<span class="mini-btn ghost" aria-disabled="true">PENDING</span>'
      : st === 'incoming' ? '<button class="mini-btn go" data-pc="accept">ACCEPT REQUEST</button>'
      : '<button class="mini-btn go" data-pc="friend">ADD FRIEND</button>';
    wrap.innerHTML = cardHTML(card, { name: a.name, look: a.look, you: a === g.me, buttons: fb + close }) + hostBtns;
  }

  async cardAction(k) {
    const a = this.g.actors.get(this.cardId);
    if (k === 'close' || !a) { play('click'); this.closeCard(); return; }
    const c = a.prof;
    if (!c?.code) return;
    if (k === 'accept') { await F.acceptRequest(c.code); play('ding'); this.toast(`You and ${a.name} are now friends`); this.renderCard(); return; }
    if (k === 'friend') {
      const btn = this.el.panel.querySelector('[data-pc="friend"]');
      if (btn) { btn.disabled = true; btn.textContent = 'SENDING…'; }
      const r = await F.requestFriend({ code: c.code, name: c.name, tag: c.tag });
      play(r.ok ? 'ding' : 'deny');
      this.toast(r.ok ? (r.pending ? `Friend request sent to ${a.name}` : `You and ${a.name} are now friends`) : r.why, !r.ok);
      if (this.cardId) this.renderCard();
    }
  }

  // Room-owner buttons in the Players tab: they run the same chat commands.
  hostAction(id) {
    const g = this.g, me = g.me;
    if (!me || g.role === 'client' || !ownerTools(g)) return;
    if (String(id).startsWith('kick|') && !privateRoom(g)) return;
    const P = g.perms ?? { build: true, break: true, allow: new Set(), deny: new Set() };
    const [k, aid] = String(id).split('|');
    const t = aid ? g.actors.get(aid) : null;
    const cmd = (c) => runCommand(g, me, c);
    if (k === 'build') cmd(`/build ${P.build === false ? 'on' : 'off'}`);
    else if (k === 'break') cmd(`/break ${P.break === false ? 'on' : 'off'}`);
    else if (k === 'pvp') cmd(`/pvp ${g.rules.pvp ? 'off' : 'on'}`);
    else if (k === 'day') cmd('/day');
    else if (k === 'night') cmd('/night');
    else if (k === 'mobs') cmd('/kill mobs');
    else if (k === 'healall') { for (const o of g.actors.values()) if (!o.mob && o.alive) g.heal(o, 100); g.systemChat?.('Everyone healed'); }
    else if (!t) return;
    // Player build button cycles: normal -> no build -> can always build -> normal.
    else if (k === 'deny') {
      const P2 = (g.perms ??= { build: true, break: true, allow: new Set(), deny: new Set() });
      if (P2.deny.has(t.name)) cmd(`/allow ${t.name}`);
      else if (P2.allow.has(t.name)) cmd(`/pardon ${t.name}`);
      else cmd(`/deny ${t.name}`);
    } else if (k === 'op') cmd(`/${t.data?.op ? 'deop' : 'op'} ${t.name}`);
    else if (k === 'kick') { g.kick(t); }
    else if (k === 'tpto') g.teleport(me, t.body.pos.x, t.body.pos.y, t.body.pos.z);           // go to them
    else if (k === 'bring') g.teleport(t, me.body.pos.x, me.body.pos.y, me.body.pos.z);         // bring them here
    else if (k === 'heal') { g.heal(t, 100); g.tell?.(me, `Healed ${t.name}`); }
    else if (k === 'killp') { g.damage(t, 10000, 'command'); }
    play('click');
    this.render(true);
  }

  sortedPlayers() {
    return [...this.g.actors.values()].filter((a) => a.kind !== 'mob').sort((a, b) => (b.kills - a.kills) || (a.deaths - b.deaths) || (b.level - a.level));
  }

  teamInfo(team) {
    const g = this.g;
    const col = g.teamColors?.[team]?.css ?? TEAMS[team]?.css ?? '#fff';
    let name = g.mode.teamName?.(g, team);
    let plural = g.mode.teamName?.(g, team, true) ?? name;
    if (!name) {
      if (g.mode.id === 'infection') { name = team === 2 ? 'Infected' : 'Survivor'; plural = team === 2 ? 'Infected' : 'Survivors'; }
      else { name = TEAMS[team]?.name ?? 'Team'; plural = `${name} Team`; }
    }
    return { css: col, name, plural };
  }

  pingHTML(a, cls) {
    const g = this.g;
    if (a.kind === 'bot') return `<span class="${cls} bot">BOT</span>`;
    let ms = null, label = '';
    if (a === g.me) {
      if (g.role === 'host') label = 'HOST';
      else if (g.role === 'client') ms = this.rtt;
      else label = 'YOU';
    } else if (a.data.igPing === -1) label = 'HOST';
    else ms = a.data.igPing ?? null;
    if (label) return `<span class="${cls} human">${label}</span>`;
    if (ms == null) return `<span class="${cls} human">PLAYER</span>`;
    const q = ms < 90 ? 'good' : ms < 180 ? 'ok' : 'bad';
    return `<span class="${cls} ping ${q}"><i></i><i></i><i></i>${ms}ms</span>`;
  }

  // ---------------------------------------------------------- SKINS

  lookTab() { return LOOK_TABS.find((t) => t.id === this.sub.skins) ?? LOOK_TABS[0]; }

  lookSpec(cat, item) {
    const p = getProfile();
    const base = fullLook(p);
    const c = (id) => (id && id !== 'none' ? id : null);
    const eq = p.equipped;
    const capeObj = (id) => CAPES.find((x) => x.id === id && x.id !== 'none') ?? null;
    const spec = { kind: 'avatar', name: p.name, look: base, hat: c(eq.hat), face: c(eq.face), back: c(eq.back), cape: capeObj(eq.cape) };
    switch (cat) {
      case 'skins': spec.look = { ...(item.look ?? {}), ...p.look, outfit: item.outfit }; break;
      case 'hats': spec.hat = c(item.id); spec.view = 'head'; break;
      case 'faces': spec.face = c(item.id); spec.view = 'head'; break;
      case 'backs': spec.back = c(item.id); spec.view = 'back'; break;
      case 'capes': spec.cape = capeObj(item.id); spec.view = 'back'; break;
      case 'zombies': Object.assign(spec, { look: { ...base, outfit: 'zombie', zskin: item.zskin, zrag: item.zrag }, hat: item.hat ?? null, face: item.face ?? null, back: item.back ?? null, cape: capeObj(item.cape) }); break;
      default: break;
    }
    return spec;
  }

  trailSwatch(t) {
    const cols = t.rainbow ? [[255, 80, 80], [255, 200, 60], [80, 220, 100], [80, 160, 255], [190, 100, 255]] : (t.colors ?? []);
    if (!cols.length) return `<span class="igc-ico swatch none">${ICON.close}</span>`;
    return `<span class="igc-ico swatch">${Array.from({ length: 9 }, (_, i) => { const c = cols[i % cols.length]; return `<i style="background:rgb(${c.join(',')});--d:${i}"></i>`; }).join('')}</span>`;
  }

  renderSkins() {
    const p = getProfile();
    const lt = this.lookTab();
    setHTML(this.el.title, 'SKINS');
    setHTML(this.el.subs, LOOK_TABS.map((t) => `<button class="igm-sub ${t.id === lt.id ? 'on' : ''}" data-sub="${t.id}">${t.title}</button>`).join(''));
    const mine = lt.list.filter((x) => this.ownsLook(lt.id, x));
    const rest = lt.list.filter((x) => !this.ownsLook(lt.id, x) && !x.event);   // event items: hub Events panel only
    const note = lt.id === 'zombies' ? 'Your look when you get infected.' : '';
    setHTML(this.el.strip, `<div class="igm-note">${note ? `${note} ` : ''}You own <b>${mine.length}</b> of ${lt.list.length}. The rest are in the hub shop.</div>`);
    setHTML(this.el.grid, [...mine, ...rest].map((it) => {
      const own = mine.includes(it);
      return this.card({
        id: it.id, name: it.name, rarity: it.rarity, selected: own && p.equipped[lt.slot] === it.id,
        owned: own, hub: !own, price: it.price, currency: it.currency ?? 'coins',
        iconHTML: lt.id === 'trails' ? this.trailSwatch(it) : thumb(this.lookSpec(lt.id, it), 'igc-ico'),
      });
    }).join(''));
    setHTML(this.el.tip, 'Changes show on your character right away.');
  }

  ownsLook(cat, item) { return !item.price || (getProfile().owned[cat] ?? []).includes(item.id); }

  equipLook(cat, id) {
    const lt = LOOK_TABS.find((t) => t.id === cat);
    const p = getProfile();
    const it = lt?.list.find((x) => x.id === id);
    if (!lt || !it || !this.ownsLook(cat, it) || p.equipped[lt.slot] === id) return;
    const prevBase = fullLook(p);
    p.equipped[lt.slot] = id;
    save();
    this.applyLook(prevBase);
    play('pop');
  }

  // Push the profile's look onto my actor, then tell everyone. Fields a mode
  // added to the look (zombie class, colours it overrides...) are kept: only
  // what came from the wardrobe (prevBase) is swapped for the new wardrobe.
  applyLook(prevBase = {}) {
    const g = this.g, me = this.me;
    if (!me) return;
    const p = getProfile();
    const cos = g.myCos();
    const base = fullLook(p);
    const rebase = (look) => {
      const out = { ...base };
      for (const [k, v] of Object.entries(look ?? {})) if (!(k in prevBase)) out[k] = v;
      return out;
    };
    const zombie = me.data.zombie || me.look?.outfit === 'zombie';
    if (me.data.look0) me.data.look0 = rebase(me.data.look0);
    if (zombie) {
      const z = cos.zombie, oz = me.cos?.zombie ?? {};
      const look = { ...rebase(me.look), outfit: 'zombie' };
      // Only recolour what still shows the old zombie skin (a class may tint it).
      if (look.zskin == null || look.zskin === oz.zskin) look.zskin = z.zskin;
      if (look.zrag == null || look.zrag === oz.zrag) look.zrag = z.zrag;
      me.look = look;
      me.data.cos0 = { ...(me.data.cos0 ?? me.cos), hat: cos.hat, face: cos.face, back: cos.back, cape: cos.cape, trail: cos.trail };
      me.cos = { ...me.cos, zombie: z, hat: z.hat ?? null, face: z.face ?? null, back: z.back ?? null, cape: z.cape ?? null, trail: cos.trail, pet: cos.pet };
    } else {
      me.look = rebase(me.look);
      me.cos = { ...me.cos, ...cos };
    }
    if (g.role === 'client') g.net?.send({ t: 'act', kind: 'look', look: me.look, cos: me.cos, look0: me.data.look0 ?? null });
    else g.updateActor(me);
  }

  // ---------------------------------------------------------- EMOTES

  mySpec() {
    const me = this.me, p = getProfile();
    const cape = me?.cos?.cape ? CAPES.find((c) => c.id === me.cos.cape) ?? null : null;
    return { name: p.name, look: me?.look ?? fullLook(p), hat: me?.cos?.hat ?? null, face: me?.cos?.face ?? null, back: me?.cos?.back ?? null, cape };
  }

  renderEmotes() {
    const p = getProfile();
    const spec = this.mySpec();
    const wheel = wheelEmotes(p);
    setHTML(this.el.title, 'EMOTES');
    setHTML(this.el.subs, `<span class="igm-count">${EMOTES.filter((e) => ownsEmote(e.id, p)).length} / ${EMOTES.length} owned · press <kbd>V</kbd> in game</span>`);
    setHTML(this.el.strip, `<div class="igw-strip"><span class="igw-lbl">WHEEL</span>${wheel.map((id, i) => {
      const e = emoteById(id);
      return `<button class="igw-slot ${i === this.slot ? 'on' : ''}" data-wslot="${i}" title="${e ? esc(e.name) : 'Empty'}"><kbd>${i + 1}</kbd>${e ? poseThumb(spec, id, 'igw-img') : IC.plus}</button>`;
    }).join('')}<span class="igw-hint">Pick a slot, then click an emote</span></div>`);
    setHTML(this.el.grid, EMOTES.map((e) => this.card({
      id: e.id, name: e.name, rarity: e.rarity, owned: ownsEmote(e.id, p), price: e.price, currency: e.currency ?? 'coins',
      selected: wheel[this.slot] === e.id, tag: wheel.includes(e.id) ? `SLOT ${wheel.indexOf(e.id) + 1}` : 'OWNED',
      iconHTML: poseThumb(spec, e.id),
    })).join(''));
    setHTML(this.el.tip, 'Owned emotes go into the selected wheel slot.');
  }

  // ---------------------------------------------------------- detail pane

  detailId() {
    if (this.tab === 'players') return null;
    if (this.hover) return this.hover;
    if (this.pick[this.tab]) return this.pick[this.tab];
    const p = getProfile();
    if (this.tab === 'shop') return this.shop?.tabs.find((t) => t.id === this.sub.shop)?.items.find((i) => i.selected)?.id ?? null;
    if (this.tab === 'skins') { const lt = this.lookTab(); return p.equipped[lt.slot] ?? null; }
    if (this.tab === 'emotes') return wheelEmotes(p)[this.slot] ?? EMOTES[0].id;
    return null;
  }

  renderDetail() {
    if (!this.el) return;
    const id = this.detailId();
    const d = this.el.detail;
    this.pvSpec = null;
    let html = '';
    if (this.tab === 'shop') html = this.shopDetail(id);
    else if (this.tab === 'skins') html = this.skinDetail(id);
    else if (this.tab === 'emotes') html = this.emoteDetail(id);
    d.classList.toggle('hidden', !html);
    if (setHTML(d, html)) {
      const st = d.querySelector('.igd-stage.live');
      if (st) st.appendChild(this.pvCanvas);
    }
  }

  actionBtn({ locked, level, owned, price, currency, selected, id, verbOwned = 'EQUIP', doneText = 'EQUIPPED', hub = false }) {
    if (locked) return `<button class="igd-btn lock" disabled>${IC.lock} LEVEL ${level} NEEDED</button>`;
    if (hub) return `<div class="igd-hub"><b><i class="cur ${currency === 'gems' ? 'buck' : 'coin'}"></i>${(price ?? 0).toLocaleString()}</b><small>Buy it in the hub shop, then equip it here</small></div>`;
    if (selected) return `<button class="igd-btn done" disabled>${ICON.check} ${doneText}</button>`;
    if (!owned && price) {
      const p = getProfile();
      const cur = currency === 'gems' ? 'gems' : 'coins';
      const can = p[cur] >= price;
      return `<button class="igd-btn buy ${can ? '' : 'poor'}" data-act="buy" data-id="${esc(id)}">BUY <i class="cur ${cur === 'gems' ? 'buck' : 'coin'}"></i>${price.toLocaleString()}</button>`;
    }
    return `<button class="igd-btn go" data-act="equip" data-id="${esc(id)}">${verbOwned}</button>`;
  }

  shopDetail(id) {
    const it = id ? this.shopItem(id) : null;
    if (!it) return '';
    const R = rar(it.rarity);
    const locked = (it.level ?? 0) > this.myLevel();
    const gun = getItem(it.id);
    let stats = '';
    if (Array.isArray(it.stats)) stats = it.stats.map((s) => this.statBar(s.label, s.value, s.text)).join('');
    else if (gun?.kind === 'gun') {
      const shot = (gun.damage ?? 0) * (gun.pellets ?? 1);
      const rate = 20 / Math.max(1, gun.cooldown ?? 10);
      stats = this.statBar('Damage', shot / 18, shot % 1 ? shot.toFixed(1) : shot)
        + this.statBar('Fire rate', Math.sqrt(rate / 20), `${rate.toFixed(rate < 2 ? 1 : 0)}/s`)
        + this.statBar('Magazine', Math.min(1, (gun.mag ?? 0) / 40), gun.mag)
        + this.statBar('Range', Math.min(1, (gun.range ?? 0) / 120), `${gun.range}m`)
        + this.statBar('Accuracy', 1 - Math.min(1, (gun.spread ?? 0) / 0.12), `${Math.round((1 - Math.min(1, (gun.spread ?? 0) / 0.12)) * 100)}%`);
    }
    return `<div class="igd-stage" style="--rc:${R.color}">${iconHTML(it.icon, it.id, 'igd-ico')}</div>
      <div class="igd-name">${esc(it.name)}</div>
      <div class="igd-tags"><span class="igd-rar" style="--rc:${R.color}">${R.name}</span>${it.level > 1 ? `<span class="igd-lv">${levelBadge(it.level)} Level ${it.level}</span>` : ''}</div>
      ${it.desc ? `<p class="igd-desc">${esc(it.desc)}</p>` : ''}
      ${stats ? `<div class="igd-stats">${stats}</div>` : ''}
      ${this.actionBtn({ locked, level: it.level, owned: it.owned !== false, price: it.price, currency: it.currency, selected: it.selected, id: it.id, verbOwned: it.verb ?? 'EQUIP', doneText: it.doneText ?? 'EQUIPPED' })}`;
  }

  statBar(label, v, text) {
    return `<div class="igd-stat"><span>${esc(label)}</span><div><i style="width:${(clamp(v, 0.04, 1) * 100).toFixed(0)}%"></i></div><b>${esc(String(text ?? ''))}</b></div>`;
  }

  skinDetail(id) {
    const lt = this.lookTab();
    const it = lt.list.find((x) => x.id === id);
    if (!it) return '';
    const R = rar(it.rarity);
    const p = getProfile();
    const spec = this.lookSpec(lt.id, it);
    this.pvSpec = { spec: { ...spec, view: undefined, kind: undefined }, emote: null, spin: true };
    const own = this.ownsLook(lt.id, it);
    const selected = own && p.equipped[lt.slot] === id;
    return `<div class="igd-stage live" style="--rc:${R.color}"></div>
      <div class="igd-name">${esc(it.name)}</div>
      <div class="igd-tags"><span class="igd-rar" style="--rc:${R.color}">${R.name}</span><span class="igd-lv">${lt.title}${own ? '' : ' · not owned yet'}</span></div>
      ${this.actionBtn({ owned: own, selected, id, hub: !own, price: it.price, currency: it.currency })}`;
  }

  emoteDetail(id) {
    const e = emoteById(id);
    if (!e) return '';
    const R = rar(e.rarity);
    const p = getProfile();
    const owned = ownsEmote(e.id, p);
    const wheel = wheelEmotes(p);
    this.pvSpec = { spec: this.mySpec(), emote: e.id, spin: false };
    if (this.pvEmote !== e.id) { this.pvEmote = e.id; this.pvT = 0; }
    return `<div class="igd-stage live" style="--rc:${R.color}"></div>
      <div class="igd-name">${esc(e.name)}</div>
      <div class="igd-tags"><span class="igd-rar" style="--rc:${R.color}">${R.name}</span>${e.loop ? '<span class="igd-lv">Loops</span>' : ''}</div>
      <p class="igd-desc">${esc(e.desc ?? '')}</p>
      ${this.actionBtn({ owned, price: e.price, currency: e.currency, selected: wheel[this.slot] === e.id, id: e.id, verbOwned: `PUT IN SLOT ${this.slot + 1}`, doneText: `IN SLOT ${this.slot + 1}` })}`;
  }

  // Live 3D preview in the detail pane.
  previewFrame(dt) {
    const pv = this.pvSpec;
    if (!pv || !this.pvCanvas.isConnected) return;
    this.pvT = (this.pvT ?? 0) + dt;
    let t = 0;
    if (pv.emote) {
      const e = emoteById(pv.emote);
      const len = e.loop ? Math.min(e.dur, 4) : e.dur;
      t = (this.pvT % (len + 0.6));
      if (t > len) t = len - 0.001;
    }
    const yaw = pv.spin ? 0.42 + Math.sin(this.pvT * 0.8) * 0.6 : 0.38;
    const cv = pvRender(pv.spec, { emote: pv.emote, t, yaw, dt, frame: pv.emote === 'supernova' || pv.emote === 'cheer' || pv.emote === 'jacks' ? 'tall' : 'full' });
    const ctx = this.pvCanvas.getContext('2d');
    ctx.clearRect(0, 0, PV.W, PV.H);
    ctx.drawImage(cv, 0, 0);
  }

  // ------------------------------------------------------------ actions

  cardClick(id, el) {
    const tab = this.tab;
    if (tab === 'shop') {
      const it = this.shopItem(id);
      if (!it) return;
      this.pick.shop = id;
      if ((it.level ?? 0) > this.myLevel()) { this.deny(el, `Reach level ${it.level} to unlock ${it.name}`); this.render(); return; }
      if (it.owned === false && it.price) { play('click'); this.render(); return; }   // BUY lives in the detail pane
      this.shopSelect(id);
    } else if (tab === 'skins') {
      const lt = this.lookTab();
      const it = lt.list.find((x) => x.id === id);
      this.pick.skins = id;
      if (it && !this.ownsLook(lt.id, it)) { this.deny(el, `${it.name} is sold in the hub shop`); this.render(); return; }
      this.equipLook(lt.id, id);
      this.render();
    } else if (tab === 'emotes') {
      this.pick.emotes = id;
      if (ownsEmote(id)) { equipEmote(id, this.slot); play('pop'); this.slot = (this.slot + 1) % WHEEL_SLOTS; }
      else play('click');
      this.render();
    }
  }

  action(kind, id) {
    if (kind === 'host') { this.hostAction(id); return; }
    if (this.tab === 'shop') { if (kind === 'equip' || kind === 'buy') this.shopSelect(id, kind === 'buy'); return; }
    if (this.tab === 'skins' && kind === 'equip') { this.equipLook(this.lookTab().id, id); this.render(); return; }
    if (this.tab === 'emotes') {
      if (kind === 'buy') {
        const e = emoteById(id);
        if (buyEmote(id)) { play('coin'); this.toast(`${e.name} unlocked!`); } else { play('deny'); this.toast(`Not enough ${e.currency === 'gems' ? 'Party Bucks' : 'coins'}`, true); }
      } else if (kind === 'equip') { equipEmote(id, this.slot); play('pop'); }
      this.render();
    }
  }

  // The mode decides what selecting (or buying) an item means.
  shopSelect(id, buying = false) {
    const g = this.g, shop = this.shop;
    if (!shop?.select) return;
    const before = getProfile()[this.shopItem(id)?.currency === 'gems' ? 'gems' : 'coins'];
    let r;
    try { r = shop.select(g, this.me, this.sub.shop, id); } catch (err) { console.warn('shop.select failed', err); r = false; }
    const msg = typeof r === 'string' ? r : r?.msg;
    const ok = r !== false && r?.ok !== false;
    if (!ok) { play('deny'); this.toast(msg ?? (buying ? 'Not enough money' : 'Not available'), true); }
    else {
      const spent = before !== getProfile()[this.shopItem(id)?.currency === 'gems' ? 'gems' : 'coins'];
      play(spent || buying ? 'coin' : 'pop');
      if (msg) this.toast(msg);
    }
    this.render();
  }

  deny(el, msg) {
    play('deny');
    el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake');
    if (msg) this.toast(msg, true);
  }

  // ============================================================ emote wheel

  qDown(e) {
    const g = this.g, me = this.me;
    if (this.wheel) return true;
    if (e.ctrlKey || !me || g.state === 'loading') return false;           // Ctrl+Q drops the stack
    this.ownEvent = e;
    const dropMode = false;   // V is emotes only (Q drops)
    this.wheel = { at: now(), dropMode, shown: false, sticky: false, hover: -1, vx: 0, vy: 0, locked: g.input.locked };
    if (!dropMode) this.showWheel();
    return true;
  }

  buildWheel() {
    const box = document.createElement('div');
    box.className = 'emw hidden';
    const R1 = 92, R2 = 214, C = 230, gap = 1.6;
    const pt = (r, deg) => { const a = (deg * Math.PI) / 180; return `${(C + Math.cos(a) * r).toFixed(1)} ${(C + Math.sin(a) * r).toFixed(1)}`; };
    let segs = '';
    for (let i = 0; i < WHEEL_SLOTS; i++) {
      const a0 = -90 + i * 45 - 22.5 + gap, a1 = -90 + i * 45 + 22.5 - gap;
      segs += `<path class="emw-seg" data-i="${i}" d="M${pt(R2, a0)} A${R2} ${R2} 0 0 1 ${pt(R2, a1)} L${pt(R1, a1)} A${R1} ${R1} 0 0 0 ${pt(R1, a0)}Z"/>`;
    }
    box.innerHTML = `<div class="emw-ring"><svg class="emw-svg" viewBox="0 0 460 460">${segs}<circle class="emw-hubc" cx="230" cy="230" r="84"/></svg><div class="emw-slots"></div><div class="emw-hub"><b></b><small></small></div><div class="emw-pointer"></div></div>`;
    this.root.appendChild(box);
    this.wel = { box, slots: box.querySelector('.emw-slots'), name: box.querySelector('.emw-hub b'), hint: box.querySelector('.emw-hub small'), segs: [...box.querySelectorAll('.emw-seg')], pointer: box.querySelector('.emw-pointer') };
    box.addEventListener('mouseover', (e) => { const s = e.target.closest('[data-ws]'); if (s && this.wheel) this.setHover(Number(s.dataset.ws)); });
    box.addEventListener('click', (e) => { const s = e.target.closest('[data-ws]'); const i = s ? Number(s.dataset.ws) : -1; this.closeWheel(); if (i >= 0) this.playSlot(i); });
  }

  showWheel() {
    const g = this.g;
    if (!this.wel) this.buildWheel();
    const w = this.wheel;
    w.shown = true;
    g.ui = 'emote';
    const spec = this.mySpec();
    this.wheelIds = wheelEmotes();
    setHTML(this.wel.slots, this.wheelIds.map((id, i) => {
      const e = emoteById(id);
      const a = (-90 + i * 45) * Math.PI / 180;
      return `<button class="emw-slot ${e ? '' : 'empty'}" data-ws="${i}" style="left:${(50 + Math.cos(a) * 33.5).toFixed(2)}%;top:${(50 + Math.sin(a) * 33.5).toFixed(2)}%;--rc:${rar(e?.rarity).color}">
        ${e ? poseThumb(spec, id, 'emw-img') : IC.plus}<span>${e ? esc(e.name) : 'Empty'}</span><kbd>${i + 1}</kbd></button>`;
    }).join(''));
    this.setHover(-1);
    this.wel.box.classList.remove('hidden', 'out');
    play('click');
  }

  setHover(i) {
    const w = this.wheel;
    if (!w || !this.wel) return;
    if (w.hover !== i) { w.hover = i; if (i >= 0) play('click'); }
    this.wel.segs.forEach((s, k) => s.classList.toggle('on', k === i));
    [...this.wel.slots.children].forEach((s, k) => s.classList.toggle('on', k === i));
    const e = i >= 0 ? emoteById(this.wheelIds?.[i]) : null;
    this.wel.name.textContent = e ? e.name : 'EMOTES';
    this.wel.hint.textContent = e ? (w.sticky ? 'Click to play' : 'Release Q to play') : (w.sticky ? 'Move the mouse, then click' : 'Aim with the mouse');
  }

  wheelFrame() {
    const g = this.g, w = this.wheel, inp = g.input;
    const held = inp.keys.has('KeyV');
    const age = now() - w.at;
    if (w.locked && !inp.locked) { this.closeWheel(); if (!g.ui && g.state !== 'ended') g.openPause(); return; }   // Esc
    if (!w.shown) {
      if (!held) { this.closeWheel(); this.dropOne(); return; }
      if (age > 200) this.showWheel(); else return;
    }
    // Virtual cursor from mouse movement (the pointer stays locked).
    w.vx += inp.mouse.dx; w.vy += inp.mouse.dy;
    const len = Math.hypot(w.vx, w.vy);
    if (len > 130) { w.vx *= 130 / len; w.vy *= 130 / len; }
    if (len > 34) {
      const ang = Math.atan2(w.vy, w.vx) * 180 / Math.PI + 90;
      this.setHover(((Math.round(ang / 45) % 8) + 8) % 8);
    }
    if (this.wel) {
      const a = Math.atan2(w.vy, w.vx);
      this.wel.pointer.style.transform = `translate(-50%, -50%) rotate(${a}rad) translateX(${Math.min(70, len * 0.55)}px)`;
      this.wel.pointer.style.opacity = len > 34 ? '1' : '0';
    }
    if (!held && !w.sticky) {
      if (age < 260 && w.hover < 0) { w.sticky = true; this.setHover(-1); }
      else { const h = w.hover; this.closeWheel(); if (h >= 0) this.playSlot(h); return; }
    }
    if (w.sticky && inp.mouse.leftPressed) { const h = w.hover; this.closeWheel(); if (h >= 0) this.playSlot(h); return; }
    if (w.sticky && inp.mouse.rightPressed) this.closeWheel();
  }

  closeWheel() {
    const g = this.g;
    this.wheel = null;
    if (this.wel) { this.wel.box.classList.add('hidden'); }
    if (g.ui === 'emote') g.ui = null;
  }

  // Q tapped in a building mode: drop one of the held item as before.
  dropOne() {
    const g = this.g, me = this.me;
    const s = me?.inv?.held();
    if (!s) return;
    me.inv.removeAt(me.inv.selected, 1);
    g.dropItem(me, s.id, 1);
  }

  playSlot(i) { const id = (this.wheelIds ?? wheelEmotes())[i]; if (id) this.playEmote(id); }

  // ------------------------------------------------------------ playing emotes

  playEmote(id) {
    const g = this.g, me = this.me;
    const e = emoteById(id);
    if (!e || !me) return false;
    if (!ownsEmote(id)) { play('deny'); return false; }
    if (!me.alive || me.spectator || me.disguise || me.body.flying) { play('deny'); g.hud.showAction('You can\'t emote right now', 1.4); return false; }
    if (now() - this.lastEmoteAt < 400) return false;
    this.lastEmoteAt = now();
    me.emote = { id, at: now() };
    this.startEmoteCam();
    this.sendEmote(me, id);
    play('pop');
    return true;
  }

  stopMyEmote() {
    const me = this.me;
    if (!me?.emote) return;
    me.emote = null;
    this.sendEmote(me, null);
  }

  // ------------------------------------------------------------ emote camera
  // While I emote the camera swings out of my head to a spot in front of me
  // (the most open side, never inside a wall), drifts gently, and the mouse
  // orbits it without turning my character. It glides back when the emote
  // ends. Runs after camera.js each frame, so it only overrides the result.

  startEmoteCam() {
    const g = this.g, me = this.me;
    if (this.ecam) { this.ecam.out = false; return; }
    const front = Math.atan2(-Math.sin(me.yaw), -Math.cos(me.yaw));
    const target = this.ecamTarget();
    // Prefer straight in front; else the nearest angle with room to stand back.
    let off = 0, best = -1;
    for (const o of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0, 2.6, -2.6, Math.PI]) {
      const room = this.ecamRoom(target, front + o, 3.4);
      if (room >= 2.6) { off = o; best = room; break; }
      if (room > best + 0.2) { best = room; off = o; }
    }
    this.ecam = { cam0: g.cam, k: 0, out: false, t: 0, front, off, yaw0: me.yaw, pitch0: me.pitch, dist: Math.min(best, 3.4), tilt: 0 };
    g.cam = 1;   // draws my avatar and hides the first-person hand
  }

  ecamTarget() {
    const v = this.g.views?.get(this.me.id);
    const p = v?.group?.position ?? this.me.body.pos;
    return new THREE.Vector3(p.x, p.y + 1.15, p.z);
  }

  // How far the camera can stand back from `target` at angle `ang` (radians,
  // 0 = towards -z like yaw) before something solid is in the way.
  ecamRoom(target, ang, max) {
    const h = 0.32;
    const dx = Math.sin(ang), dz = Math.cos(ang);
    const len = Math.hypot(dx, h, dz);
    const ux = dx / len, uy = h / len, uz = dz / len, far = max * len;
    // Plants, water and ladders don't block the view: step past them.
    let t0 = 0;
    for (let i = 0; i < 6; i++) {
      const hit = this.g.world.raycast(target.x + ux * t0, target.y + uy * t0, target.z + uz * t0, ux, uy, uz, far - t0);
      if (!hit) return max;
      const d = t0 + hit.dist;
      if (BLOCKS[hit.id]?.solid !== false) return Math.max(0.55, d / len - 0.35);
      t0 = d + 0.05;
      if (t0 >= far) return max;
      // Jump to the far side of that cell along the ray.
      const ex = ux > 0 ? hit.x + 1 : hit.x, ey = uy > 0 ? hit.y + 1 : hit.y, ez = uz > 0 ? hit.z + 1 : hit.z;
      const ts = [ux ? (ex - target.x) / ux : Infinity, uy ? (ey - target.y) / uy : Infinity, uz ? (ez - target.z) / uz : Infinity].filter((v) => v > t0 - 0.05);
      if (ts.length) t0 = Math.min(...ts) + 0.01;
    }
    return max;
  }

  emoteCamFrame(dt) {
    const ec = this.ecam;
    if (!ec) return;
    const g = this.g, me = this.me, cam = g.renderer?.camera;
    if (!cam || !me || g.disposed) { this.ecam = null; return; }
    if (!me.alive || me.spectator || g.state === 'ended') { if (g.cam === 1) g.cam = ec.cam0; this.ecam = null; return; }
    if (!me.emote && !ec.out) ec.out = true;
    dt = Math.min(0.1, dt);
    ec.k = clamp(ec.k + (ec.out ? -dt / 0.3 : dt / 0.45), 0, 1);
    if (ec.out && ec.k <= 0) {
      g.cam = ec.cam0;
      this.ecam = null;
      // camera.js already drew the 3rd-person view this frame: show the eye pose instead.
      const e = g.eye();
      cam.position.set(e.x, e.y, e.z);
      cam.rotation.set(-me.pitch, me.yaw, 0);
      return;
    }
    // Mouse movement orbits the camera; my character keeps facing the same way.
    if (!ec.out && g.input.locked) {
      ec.off += me.yaw - ec.yaw0;
      ec.tilt = clamp(ec.tilt + (me.pitch - ec.pitch0) * 0.8, -0.5, 0.9);
      me.yaw = ec.yaw0; me.pitch = ec.pitch0;
    }
    ec.t += dt;
    const target = this.ecamTarget();
    const ang = ec.front + ec.off + Math.sin(ec.t * 0.55) * 0.22;
    const want = this.ecamRoom(target, ang, 3.4);
    ec.dist += (want - ec.dist) * Math.min(1, dt * (want < ec.dist ? 14 : 3));
    const h = 0.32 + ec.tilt * 1.2;
    const orbit = new THREE.Vector3(target.x + Math.sin(ang) * ec.dist, target.y + h * (ec.dist / 3.4), target.z + Math.cos(ang) * ec.dist);
    const look = new THREE.Matrix4().lookAt(orbit, target.clone().add(new THREE.Vector3(0, -0.1, 0)), new THREE.Vector3(0, 1, 0));
    const qOrbit = new THREE.Quaternion().setFromRotationMatrix(look);
    // Blend from the first-person eye to the orbit spot.
    const e = g.eye();
    const eye = new THREE.Vector3(e.x, e.y, e.z);
    const qEye = new THREE.Quaternion().setFromEuler(new THREE.Euler(-me.pitch, me.yaw, 0, 'YXZ'));
    const k = ec.k * ec.k * (3 - 2 * ec.k);
    cam.position.copy(eye.lerp(orbit, k));
    cam.quaternion.copy(qEye.slerp(qOrbit, k));
  }

  // ============================================================ Tab list

  tabList() {
    const t = now();
    if (this.tabCache && t - this.tabAt < 250) return this.tabCache;
    this.tabAt = t;
    const g = this.g;
    const list = this.sortedPlayers();
    const humans = list.filter((a) => a.human).length;
    const teams = [...new Set(list.map((a) => a.team).filter((x) => x >= 0))].sort((a, b) => a - b);
    const row = (a, i) => {
      const team = a.team >= 0 ? this.teamInfo(a.team) : null;
      return `<div class="tl-row ${a === g.me ? 'me' : ''} ${a.alive === false ? 'dead' : ''}"><span class="tl-pos">${i + 1}</span>${rankChip(a.level)}<span class="tl-name" style="color:${team?.css ?? '#fff'}"><span class="no-tr">${esc(a.name)}</span>${a === g.me ? '<em>YOU</em>' : ''}</span><b class="tl-k">${a.kills | 0}</b><b class="tl-d">${a.deaths | 0}</b>${this.pingHTML(a, 'tl-ping')}</div>`;
    };
    let body = '';
    if (teams.length > 1) {
      for (const tm of teams) {
        const ti = this.teamInfo(tm);
        const members = list.filter((a) => a.team === tm);
        body += `<div class="tl-team" style="--tc:${ti.css}"><span>${esc(ti.plural.toUpperCase())}</span><i>${members.length}</i></div>${members.map(row).join('')}`;
      }
      const rest = list.filter((a) => a.team < 0);
      if (rest.length) body += `<div class="tl-team" style="--tc:#9aa0c8"><span>NO TEAM</span><i>${rest.length}</i></div>${rest.map(row).join('')}`;
    } else body = list.map(row).join('');
    this.tabCache = `<div class="tl">
      <div class="tl-head"><b>${esc((g.mode.name ?? '').toUpperCase())}</b><span>${list.length} players${humans > 1 ? ` · ${humans} online` : ''}${g.roomCode ? ` · Room <b>${esc(g.roomCode)}</b>` : ''}</span></div>
      <div class="tl-cols"><span>#</span><span>RANK</span><span class="tl-name">PLAYER</span><span class="tl-k">K</span><span class="tl-d">D</span><span class="tl-ping">PING</span></div>
      <div class="tl-body">${body}</div></div>`;
    return this.tabCache;
  }
}
