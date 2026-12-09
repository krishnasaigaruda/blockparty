// The home screen: top bar (level, friends, coins, Party Bucks), your name
// card, the Play / Shop / Pets / Wardrobe panels and Custom Games over the 3D
// island, a spotlight card cycling through the games, the friends drawer and
// every game's play window (online, with bots, private rooms, room browser).
import { IS_WINDOWS } from '../engine/player/controls.js';
import { LANGS, setLang } from '../i18n.js';
import { ICON } from '../ui/icons.js';
import { play } from '../engine/audio.js';
import { blockIcon } from '../engine/render/sprites.js';
import { faceIcon } from '../engine/render/models.js';
import { CAPES, CATEGORIES, EGGS, RARITY, TRAILS, rescalePrices, rollEgg } from '../cosmetics/catalog.js';
import { EMOTES } from '../cosmetics/emotes.js';
import { PETS } from '../cosmetics/pets.js';
import { MODES, modeById } from '../modes/catalog.js';
import { COURSES } from '../modes/parkour/courses.js';
import { countPlaying, listRooms } from '../net/matchmaking.js';
import * as F from '../net/friends.js';
import {
  SLOT_OF, RATE, BUY_PER_DAY, exchange, addPet, claimDaily, dailyCoins, dailyStatus, emoteSlots, fullLook, fusePets, getProfile, onChange, onWheel, petBonus, randomName,
  save, sellPet, spend, toggleWheel, xpForLevel,
  localDayKey,
} from '../profile.js';
import { setThumbPoser, thumb } from './thumbs.js';
import { artImg, modeArt, setModeMeta } from './modeart.js';
import { emoteStill, setEmotePoser } from './stage.js';
import { renderWardrobe, setLook } from './wardrobe.js';
import { FriendsPanel } from './friendsui.js';
import { openProfileEditor } from './profileui.js';   // PROFILE window (bio, location, ...)
import { HUB_ICON as I } from './hubicons.js';
import { EVENT_ITEMS } from '../events.js';
import { FS_ICON, isFullscreen, toggleFullscreen } from '../ui/fullscreen.js';   // event items share the try-on cart
import { eventButtonHtml, refreshEventBits, renderEventsPanel, resultsEventHtml } from './eventui.js';   // seasonal events

// Shown small in the bottom-left corner of the hub.
export const VERSION = '1.0.1';

const CAPES_BY_ID = Object.fromEntries(CAPES.map((c) => [c.id, c]));
// Modes that are about building or racing on your own: "Solo" instead of
// "With Bots", and no bot options.
const NO_BOT_MODE_IDS = new Set(['creative', 'oneblock', 'skyblock', 'custom', 'survival']);
const pkBests = () => { try { return JSON.parse(localStorage.getItem('bp-parkour-best') || '{}') || {}; } catch { return {}; } };
const pkTime = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const COIN = '<i class="cur coin"></i>';
const GEM = '<i class="cur buck"></i>';
const cur = (c) => (c === 'gems' ? GEM : COIN);
const fmt = (n) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));
const SKILLS = ['easy', 'normal', 'hard', 'insane'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
// Team modes: how many players per team the player wants (1 = solo).
export const roomKey = (id, size) => (size ? `${id}-t${size}` : id);
const TEAM_SIZES = { skywars: [1, 2, 4, 10], bedwars: [1, 2, 4], war: [1, 2, 4, 6], ctf: [2, 4, 8], raid: [1, 2, 4] };
const BW_SIZES = [['solo', 'Solo'], ['doubles', 'Doubles'], ['squads', 'Squads']];   // (Trios was removed)

setModeMeta(modeById);
// Emotes use the same price scale as the rest of the shop (coins x3, Party
// Bucks small). rescalePrices marks what it touched, and emote lists already
// written in the new scale (Bucks prices of 16 or less) are left alone.
if (EMOTES.some((e) => e.currency === 'gems' && e.price > 16 && !e.priceScaled)) rescalePrices(EMOTES);

const blockURL = new Map();
export function blockImg(id, size = 48) {
  const k = `${id}|${size}`;
  if (!blockURL.has(k)) blockURL.set(k, blockIcon(id, size).toDataURL());
  return blockURL.get(k);
}

const TABS = [
  { id: 'play', label: 'PLAY', cls: 'btn-green', icon: I.play },
  { id: 'shop', label: 'SHOP', cls: 'btn-yellow', icon: I.bag },
  { id: 'pets', label: 'PETS', cls: 'btn-pink', icon: I.paw },
  { id: 'wardrobe', label: 'WARDROBE', cls: 'btn-blue', icon: I.hanger },
];

const SHOP_TABS = [
  ['skins', 'Skins'], ['hats', 'Hats'], ['faces', 'Glasses'], ['backs', 'Back'], ['shoulders', 'Shoulders'], ['hands', 'Hands'], ['boots', 'Boots'], ['capes', 'Capes'], ['trails', 'Trails'], ['emotes', 'Emotes'], ['zombies', 'Zombie Skins'],
];

// Games the spotlight card cycles through on the home screen.
const SPOTLIGHT = ['infection', 'bedwars', 'skywars', 'dino', 'raid', 'hideseek', 'parkour', 'oneblock'];
const SPOT_MS = 6500;

export class Hub {
  constructor(root, stage, handlers) {
    this.root = root;
    this.stage = stage;
    this.handlers = handlers;
    this.tab = 'home';
    this.shopTab = 'skins';
    this.selected = null;
    this.lastStart = null;
    this.spot = 0;
    root.innerHTML = `
      <div class="hub-version no-tr">BlockParty ${VERSION}</div>
      <div class="hub-top">
        <div class="logo-small">${'BLOCKPARTY'.split('').map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</div>
        <div class="lvl" title="Level"><div class="lvl-badge"></div><div class="lvl-bar"><i></i><span></span></div></div>
        <div class="money">
          <button class="pill friends-pill" data-act="friends" title="Friends">${I.friends}<b data-fcount>0</b><span class="fp-dot"></span></button>
          <button class="pill" data-act="exchange" title="Coins"><i class="cur coin"></i><b data-coins></b><span class="plus">+</span></button>
          <button class="pill gem-pill" data-act="exchange" title="Party Bucks"><i class="cur buck"></i><b data-gems></b><span class="plus">+</span></button>
          <button class="icon-btn" data-act="fullscreen" title="Full screen">${FS_ICON}</button>
          <button class="icon-btn" data-act="settings" title="Settings">${ICON.gear}</button>
        </div>
        <div class="mini-row">${eventButtonHtml()}<button class="btn docs-btn mini-btn" title="Guides for every game, block and item" data-act="docs"><span class="nav-ico"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="#fff" d="M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a2 2 0 0 0-2 1 2 2 0 0 0-2-1H4zm2 2v11h4a4 4 0 0 1 1 .2V7a1 1 0 0 0-1-1zm12 0h-4a1 1 0 0 0-1 1v10.2a4 4 0 0 1 1-.2h4z"/></svg></span>DOCS</button><button class="btn docs-btn mini-btn mods-btn" title="Add blocks, items and creatures made by players" data-act="mods"><span class="nav-ico"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="#fff" d="M10 2h4v3.1a7 7 0 0 1 2.2.9l2.2-2.2 2.8 2.8-2.2 2.2c.4.7.7 1.4.9 2.2H23v4h-3.1a7 7 0 0 1-.9 2.2l2.2 2.2-2.8 2.8-2.2-2.2a7 7 0 0 1-2.2.9V22h-4v-3.1a7 7 0 0 1-2.2-.9l-2.2 2.2-2.8-2.8 2.2-2.2a7 7 0 0 1-.9-2.2H1v-4h3.1c.2-.8.5-1.5.9-2.2L2.8 4.6l2.8-2.8L7.8 4a7 7 0 0 1 2.2-.9zm2 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg></span>MODS</button><button class="btn docs-btn mini-btn news-btn" title="What's new in Update 1.0" data-act="news"><span class="nav-ico"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="#fff" d="M3 5h15v13a1 1 0 0 0 2 0V8h2v10a3 3 0 0 1-3 3H5a2 2 0 0 1-2-2zm3 3v4h5V8zm7 0v2h3V8zm0 4v2h3v-2zm-7 3v2h10v-2z"/></svg></span>NEWS</button><button class="btn docs-btn mini-btn rules-btn" title="Game rules" data-act="rules"><span class="nav-ico"><svg viewBox="0 0 24 24" width="24" height="24"><path fill="#fff" d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5zm-1 13.2l6-6-1.4-1.4-4.6 4.6-2.1-2.1L7.5 11.7z"/></svg></span>RULES</button></div>
      </div>
      <div class="hub-body">
        <div class="hub-left">
          <div class="name-card">
            <img class="me-face" alt="">
            <div class="name-main">
              <span class="field-label name-lbl">YOUR NAME<button class="mini-btn prof-btn" data-act="profile" title="Edit your public profile">PROFILE</button></span>
              <div class="name-edit"><input class="input" maxlength="16" spellcheck="false" data-name><button class="icon-btn small" data-act="dice" title="Random name">${ICON.dice}</button></div>
              <div class="pet-line"></div>
            </div>
          </div>
          <div class="nav">${TABS.map((t, i) => `<button class="btn ${t.cls} nav-btn" data-tab="${t.id}" style="--d:${i}"><span class="nav-ico">${t.icon}</span>${t.label}</button>`).join('')}</div>
          <button class="btn btn-purple custom-btn" data-act="custom" style="--d:4"><span class="nav-ico">${I.cube}</span>CUSTOM GAMES<small>Play or make your own</small></button>

          <button class="btn btn-wood daily-btn" data-act="daily"></button>
        </div>
        <div class="hub-panel hidden"></div>
        <div class="hub-drag"></div>
        <button class="spotlight" data-act="spot" aria-label="Featured game"></button>
      </div>
      <div class="hub-hint">Drag to spin your character</div>
      <div class="friends-drawer hidden"></div>
      <div class="modal hidden"></div>
      <div class="toast"></div>`;
    this.panel = root.querySelector('.hub-panel');
    this.modalEl = root.querySelector('.modal');
    this.nameInput = root.querySelector('[data-name]');
    this.spotEl = root.querySelector('.spotlight');
    stage.bindDrag(root.querySelector('.hub-drag'));
    this.friends = new FriendsPanel(this);
    // Emote previews use the same animations as the game (loaded in the background).
    import('../game/actor.js').then((m) => {
      if (typeof m.applyEmotePose !== 'function') return;
      setEmotePoser(m.applyEmotePose, (id) => EMOTES.find((e) => e.id === id)?.dur ?? 0);
      setThumbPoser(m.applyEmotePose);
      this.emotePoses = true;
      if (this.tab === 'shop' && this.shopTab === 'emotes') this.renderShop();
    }).catch((e) => console.warn('[hub] emote poses not loaded', e?.message ?? e));

    this.nameInput.addEventListener('change', () => this.setName(this.nameInput.value));
    // Someone online already had your name when you came online: ask for a new one.
    F.on('change', () => { if (F.nameIsTaken() && !this.takenWarned) { this.takenWarned = true; this.toast(`Another player is already called <b>${esc(getProfile().name)}</b>. Pick a new name so nobody gets you two mixed up.`); this.nameInput.classList.add('name-taken'); } else if (!F.nameIsTaken()) this.nameInput.classList.remove('name-taken'); });
    this.nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.nameInput.blur(); e.stopPropagation(); });
    root.addEventListener('click', (e) => this.onClick(e));
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || root.classList.contains('hidden') || root.classList.contains('modal-only')) return;
      if (!this.modalEl.classList.contains('hidden')) this.closeModal();
      else if (this.friends.isOpen) this.friends.close();
      else if (this.tab !== 'home') this.open('home');
    });
    onChange(() => this.refreshTop());
    this.refreshTop();
    // A new local day (midnight in your own timezone) unlocks the daily reward even if the page stayed open.
    setInterval(() => { if (!this.root.classList.contains('hidden')) this.refreshTop(); }, 60000);
    this.renderSpotlight();
    // The spotlight moves on every 6.5 s of being looked at (not while hovered).
    this.spotT = 0;
    this.spotTimer = setInterval(() => {
      if (this.tab !== 'home' || root.classList.contains('hidden') || document.visibilityState !== 'visible' || this.spotEl.matches(':hover')) return;
      this.spotT += 250;
      if (this.spotT < SPOT_MS) return;
      this.spot = (this.spot + 1) % SPOTLIGHT.length;
      this.renderSpotlight();
    }, 250);
    // Cards lean toward the pointer and catch the light.
    const tilt = (e) => {
      const c = e.target.closest?.('.mode-card, .spotlight');
      if (!c) return;
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(2)}deg`);
      c.style.setProperty('--rx', `${((0.5 - y) * 7).toFixed(2)}deg`);
      c.style.setProperty('--gx', `${Math.round(x * 100)}%`);
      c.style.setProperty('--gy', `${Math.round(y * 100)}%`);
    };
    const untilt = (e) => {
      const c = e.target.closest?.('.mode-card, .spotlight');
      if (c && !c.contains(e.relatedTarget)) for (const k of ['--rx', '--ry']) c.style.removeProperty(k);
    };
    for (const el of [this.panel, this.spotEl]) { el.addEventListener('pointermove', tilt); el.addEventListener('pointerout', untilt); }
  }

  show() { this.root.classList.remove('hidden'); this.refreshTop(); if (this.tab !== 'home') this.open(this.tab); }
  hide() { this.root.classList.add('hidden'); this.friends.close(); this.stage.playEmote?.(null); }

  toast(html) {
    const t = this.root.querySelector('.toast');
    t.innerHTML = html;
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  }

  difficulty() { return getProfile().settings.difficulty ?? 'normal'; }

  // Start a game (remembering how, for Play Again).
  start(id, opts) {
    this.lastStart = { id, opts };
    this.askFullscreen(() => this.handlers.startMode(id, opts));
  }

  // Before a game: offer full screen (once per visit, unless turned off).
  askFullscreen(go) {
    const p = getProfile();
    if (isFullscreen() || this.fsAsked || p.settings.fsNever || !document.documentElement.requestFullscreen) { go(); return; }
    this.fsAsked = true;
    let done = false;
    const finish = (full) => {
      if (done) return;
      done = true;
      if (this.modalEl.querySelector('[data-fsnever]')?.checked) { p.settings.fsNever = true; save(); }
      this.onModalClose = null;
      this.closeModal();
      if (full) toggleFullscreen();
      go();
    };
    this.modal(`<div class="fs-ask">
      <div class="fs-ask-ico">${FS_ICON}</div>
      <div class="panel-title">Play in full screen?</div>
      <p class="modal-small">Hides the browser bars so you see more of the game. Press Esc to leave full screen any time.</p>
      <div class="fs-ask-btns"><button class="btn btn-green" data-fs="yes">FULL SCREEN</button><button class="btn btn-blue" data-fs="no">NOT NOW</button></div>
      <label class="fs-ask-never"><input type="checkbox" data-fsnever checked> Don't ask again</label>
    </div>`, (el) => {
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-fs]'); if (b) { play('click'); finish(b.dataset.fs === 'yes'); } });
    });
    this.onModalClose = () => finish(false);
  }

  // A poster right now (used by small pickers): the cached one, or a quick card.
  posterNow(id) { return modeArt(id); }

  // Names are unique: a name another player online is using can't be taken.
  async setName(v) {
    const name = v.replace(/[^\w\- ]/g, '').trim().slice(0, 16);
    const p = getProfile();
    if (name.length >= 2 && name.toLowerCase() !== p.name.toLowerCase()) {
      this.nameInput.disabled = true;
      let ok = true;
      try { ok = await F.claimName(name); } catch { ok = true; }
      this.nameInput.disabled = false;
      if (!ok) { this.toast(`<b>${esc(name)}</b> is already taken by another player. Pick a different name.`); play('click'); this.nameInput.value = p.name; return false; }
      p.name = name; save(); this.stage.rebuild(); play('pop');
    } else if (name.length >= 2 && name !== p.name) { p.name = name; save(); }
    this.nameInput.value = p.name;
    return true;
  }

  refreshTop() {
    const p = getProfile();
    for (const [el, v] of [[this.root.querySelector('[data-coins]'), p.coins], [this.root.querySelector('[data-gems]'), p.gems]]) {
      const s = fmt(v);
      if (el.textContent && el.textContent !== s) { const pill = el.closest('.pill'); pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump'); }
      el.textContent = s;
    }
    this.root.querySelector('.lvl-badge').textContent = p.level;
    const need = xpForLevel(p.level);
    this.root.querySelector('.lvl-bar i').style.width = `${Math.min(100, (p.xp / need) * 100)}%`;
    this.root.querySelector('.lvl-bar span').textContent = `${p.xp} / ${need} XP`;
    if (document.activeElement !== this.nameInput) this.nameInput.value = p.name;
    try { this.root.querySelector('.me-face').src = faceIcon(p.name, fullLook(p)); } catch { /* look still loading */ }
    const pet = p.pets.find((x) => x.uid === p.equipped.pet);
    this.root.querySelector('.pet-line').innerHTML = pet
      ? `<span style="color:${RARITY[PETS[pet.kind].rarity].color}">${pet.golden ? 'Golden ' : ''}${PETS[pet.kind].name}</span> · +${Math.round(petBonus(p) * 100)}% coins`
      : '<span class="muted">No pet yet. Hatch one in Pets!</span>';
    const d = dailyStatus();
    const db = this.root.querySelector('.daily-btn');
    db.innerHTML = d.ready ? `${ICON.gift} DAILY REWARD <small>Day ${d.streak + 1}</small>` : `${ICON.check} Daily claimed <small>${d.streak} day streak</small>`;
    db.classList.toggle('ready', d.ready);
    for (const b of this.root.querySelectorAll('[data-tab]')) b.classList.toggle('active', b.dataset.tab === this.tab);
    refreshEventBits(this);   // Events button, currency pill, big event title
    this.refreshFriendsBadge();
  }

  refreshFriendsBadge() {
    const n = F.onlineCount() + F.requests().length;   // friends online + requests waiting
    const pill = this.root.querySelector('.friends-pill');
    pill.querySelector('[data-fcount]').textContent = n;
    pill.classList.toggle('has-online', n > 0);
    pill.classList.toggle('offline', F.presenceState() === 'offline');
  }

  onClick(e) {
    const t = e.target.closest('[data-tab],[data-act],[data-mode],[data-shoptab],[data-item],[data-buy],[data-equip],[data-egg],[data-pet],[data-look],[data-close]');
    if (!t || t.closest('.friends-drawer')) return;
    if (t.dataset.tab) { play('click'); this.open(this.tab === t.dataset.tab ? 'home' : t.dataset.tab); return; }
    if (t.dataset.close !== undefined) { play('click'); if (t.closest('.modal')) this.closeModal(); else this.open('home'); return; }
    const a = t.dataset.act;
    if (a === 'dice') { this.setName(randomName()); return; }
    if (a === 'profile') { openProfileEditor(this); return; }
    if (a === 'daily') return this.daily();
    if (a === 'settings') return this.settings();
    if (a === 'fullscreen') { play('click'); toggleFullscreen(); return; }
    if (a === 'exchange') return this.exchange();
    if (a === 'friends') { play('click'); this.friends.toggle(); return; }
    if (a === 'custom') return this.openCustom();
    if (a === 'mods') { play('click'); import('./mods.js').then((m) => m.openMods()).catch((err) => console.warn('[mods]', err)); return; }
    if (a === 'news' || a === 'rules') { play('click'); import('./news.js').then((m) => (a === 'news' ? m.openNews(this) : m.openRules(this))).catch((err) => console.warn('[news]', err)); return; }
    if (a === 'docs') { play('click'); import('./docs.js').then((m) => m.openDocs()).catch((err) => console.warn('[docs]', err)); return; }
    if (a === 'spot') {
      const dot = e.target.closest('[data-spoti]');
      if (dot) { play('click'); this.spot = Number(dot.dataset.spoti); this.renderSpotlight(); return; }
      return this.modeDetails(SPOTLIGHT[this.spot]);
    }
    if (t.dataset.mode) return this.modeDetails(t.dataset.mode);
    // Switching shop tabs keeps everything you tried on (see tryOn).
    if (t.dataset.shoptab) { play('click'); this.shopTab = t.dataset.shoptab; this.selected = this.tryOn?.[this.shopTab] ?? null; this.applyTryOn(); this.renderShop(); return; }
    if (t.dataset.buyall) return this.buyAll();
    if (t.dataset.clearall) { play('click'); this.tryOn = {}; this.selected = null; this.applyTryOn(); this.renderShop(); return; }
    if (t.dataset.item) return this.selectItem(t.dataset.item);
    if (t.dataset.buy) return this.buy(t.dataset.buy);
    if (t.dataset.equip) return this.equip(t.dataset.equip);
    if (t.dataset.egg) return this.eggDetails(t.dataset.egg);
    if (t.dataset.pet) return this.petAction(t.dataset.pet, t.dataset.do);
    if (t.dataset.look) return this.setLook(t.dataset.look, t.dataset.v);
  }

  open(tab) {
    this.tab = tab;
    this.tryOn = {};
    this.stage.setPreview(null);
    this.stage.camMode = tab === 'play' ? 'wide' : tab === 'shop' || tab === 'wardrobe' || tab === 'events' ? 'shop' : tab === 'pets' ? 'pets' : 'home';
    this.panel.classList.toggle('hidden', tab === 'home');
    this.panel.classList.toggle('play-panel', tab === 'play');
    this.root.classList.toggle('panel-open', tab !== 'home');
    if (tab === 'play') this.renderPlay();
    if (tab === 'shop') this.renderShop();
    if (tab === 'pets') this.renderPets();
    if (tab === 'wardrobe') this.renderWardrobe();
    if (tab === 'events') { this.evState = { sel: null }; renderEventsPanel(this); }
    if (tab === 'home') this.renderSpotlight();
    this.refreshTop();
  }

  // ------------------------------------------------------------ home spotlight

  renderSpotlight() {
    const m = modeById(SPOTLIGHT[this.spot]);
    if (!m) return;
    this.spotEl.style.setProperty('--c', m.color);
    this.spotEl.innerHTML = `${artImg(m.id, 'wide', 'spot-art')}
      <span class="spot-kicker">${I.sparkle} FEATURED</span>
      <span class="spot-name" style="${m.name.length > 12 ? 'font-size:23px' : ''}">${m.name}</span>
      <span class="spot-go">${I.play} PLAY</span>
      <span class="spot-glare"></span>
      <span class="spot-dots">${SPOTLIGHT.map((_, i) => `<i class="${i === this.spot ? 'on' : ''}" data-spoti="${i}" style="--dur:${SPOT_MS}ms"></i>`).join('')}</span>`;
    this.spotT = 0;
    this.spotEl.classList.remove('swap'); void this.spotEl.offsetWidth; this.spotEl.classList.add('swap');
  }

  // ------------------------------------------------------------ play

  renderPlay() {
    const p = getProfile();
    const cards = MODES.map((m, i) => {
      const st = p.stats[m.id];
      const wide = !!m.featured;
      const info = m.hubScreen ? 'Made by players' : m.saved ? 'Saved world' : `Up to ${m.size} players`;
      return `<button class="mode-card ${wide ? 'wide' : ''}" data-mode="${m.id}" style="--c:${m.color};--a:${m.accent ?? '#fff'};--i:${i}">
        ${artImg(m.id, wide ? 'wide' : 'tall')}
        <i class="card-glare"></i>
        ${m.tag ? `<span class="mode-tag">${m.tag}</span>` : ''}
        ${m.external ? `<span class="mode-ext" title="Opens in a new tab">${I.external}</span>` : ''}
        ${m.hubScreen || m.saved || m.external ? '' : `<span class="mode-live ${this.playing?.counts?.[m.id] ? 'on' : ''}" data-live="${m.id}">${this.liveLabel(m.id)}</span>`}
        <span class="mode-info">
          <span class="mode-name">${m.name}</span>
          <span class="mode-sub">${info}${st?.wins ? ` · <b>${st.wins}</b> win${st.wins > 1 ? 's' : ''}` : ''}</span>
        </span>
      </button>`;
    }).join('');
    this.keepScroll(() => {
      this.panel.innerHTML = `<div class="panel-head"><div class="panel-title">Pick a Game</div>
          <div class="head-acts"><button class="btn btn-purple head-btn" data-act="custom">${I.cube} CUSTOM GAMES</button><button class="icon-btn" data-close>${ICON.close}</button></div></div>
        <div class="mode-grid">${cards}</div>`;
    });
    this.loadPlaying();
  }

  // "N playing": people in public rooms of each game, checked at most every 45 s.
  liveLabel(id) {
    const n = this.playing?.counts?.[id];
    return n == null ? '' : `<i></i>${n} playing`;
  }
  async loadPlaying(force) {
    const now = Date.now();
    if (this.playingBusy || (!force && this.playing && now - this.playing.at < 45000)) return;
    this.playingBusy = true;
    const ids = MODES.filter((m) => !m.hubScreen && !m.saved && !m.external).map((m) => m.id);
    const keys = ids.flatMap((id) => (TEAM_SIZES[id] ?? [0]).map((sz) => [id, roomKey(id, sz)]));
    try {
      const got = await countPlaying(keys.map((k) => k[1]));
      const counts = {};
      for (const [id, key] of keys) counts[id] = (counts[id] ?? 0) + (got[key] ?? 0);
      this.playing = { at: Date.now(), counts };
    } catch (e) {
      console.warn('[hub] playing counts', e);
    } finally {
      this.playingBusy = false;
    }
    for (const el of this.panel?.querySelectorAll?.('[data-live]') ?? []) { el.innerHTML = this.liveLabel(el.dataset.live); el.classList.toggle('on', !!this.playing?.counts?.[el.dataset.live]); }
  }

  teamSize(id) {
    const opts = TEAM_SIZES[id];
    let v = getProfile().settings.teamSize?.[id];
    if (id === 'bedwars' && v === 3) v = 2;   // Trios was removed: old saves get Doubles
    const def = { war: 1 }[id];   // War defaults to Solo (free-for-all)
    return opts?.includes(v) ? v : (def ?? opts?.[opts.length > 2 ? 1 : 0] ?? 1);
  }

  modeDetails(id) {
    const m = modeById(id);
    if (!m) return;
    if (m.hubScreen === 'custom') return this.openCustom();
    play('click');
    if (m.external) return this.bedwarsDetails(m);
    const p = getProfile();
    const diff = this.difficulty();
    const st = p.stats[m.id];
    const solo = NO_BOT_MODE_IDS.has(m.id);
    const skill = `<div class="skill-chips">${SKILLS.map((d) => `<button class="chip ${d === diff ? 'active' : ''}" data-diff="${d}">${cap(d)}</button>`).join('')}</div>`;
    const facts = [
      `${I.users}${m.saved ? 'Saved world' : `Up to ${m.size} players`}`,
      st ? `Played <b>${st.played}</b>` : 'New to you',
      st?.wins ? `Wins <b>${st.wins}</b>` : '',
      st?.kills ? `Eliminations <b>${st.kills}</b>` : '',
      m.id === 'parkour' ? `<b>${COURSES.length}</b> courses` : '',
    ].filter(Boolean).map((x) => `<span>${x}</span>`).join('');
    const firstPane = m.saved
      ? `<div class="mm-pane" data-pane="bots">
          <div class="worlds" data-worlds><p class="mm-note">Loading your worlds…</p></div>
          <div class="new-world"><input class="input world-name" maxlength="24" placeholder="New world name"><button class="btn btn-blue" data-newworld>CREATE NEW WORLD</button></div>
        </div>`
      : solo
      ? `<div class="mm-pane" data-pane="bots">
          <button class="btn btn-blue mm-go" data-go="offline">START SOLO</button>
          <p class="mm-note">Just you${m.saved ? ', in your own saved world' : ''}. No internet needed.</p>
        </div>`
      : m.id === 'parkour'
      ? `<div class="mm-pane" data-pane="bots">
          <div class="mm-row"><span class="field-label">COURSE</span><div class="skill-chips pk-courses">${[{ id: 'random', name: 'Random' }, ...COURSES].map((c) => { const b = pkBests()[c.id]; return `<button class="chip ${c.id === (p.settings.pkCourse ?? 'random') ? 'active' : ''}" data-course="${c.id}" title="${esc(c.sub ?? 'Any course')}"${c.color ? ` style="--cc:${c.color}"` : ''}>${esc(c.name)}${b != null ? ` <small>${pkTime(b)}</small>` : ''}</button>`; }).join('')}</div></div>
          <div class="mm-row"><span class="field-label">BOT SKILL</span>${skill}</div>
          <div class="mm-split"><button class="btn btn-blue mm-go" data-go="offline">RACE BOTS</button><button class="btn btn-yellow mm-go" data-go="offline" data-solo="1">SOLO TIME TRIAL</button></div>
          <p class="mm-note">Race up to five bots, or run alone against your best time and ghost.</p>
        </div>`
      : `<div class="mm-pane" data-pane="bots">
          <div class="mm-row"><span class="field-label">BOT SKILL</span>${skill}</div>
          <button class="btn btn-blue mm-go" data-go="offline">START WITH BOTS</button>
          <p class="mm-note">Just you and bots, no internet needed.</p>
        </div>`;
    this.modal(`<div class="mm" style="--c:${m.color};--a:${m.accent ?? '#fff'}">
      <div class="mm-banner">${artImg(m.id, 'wide', 'mm-art')}<div class="mm-shade"></div>
        <div class="mm-title">${m.tag ? `<span class="mm-tag">${m.tag}</span>` : ''}<div class="mm-logo">${m.name}</div></div>
        <button class="icon-btn small mm-x" data-close>${ICON.close}</button></div>
      <div class="mm-body">
        <p class="mm-blurb">${m.blurb}</p>
        <div class="mm-facts">${facts}</div>
        ${TEAM_SIZES[m.id] ? `<div class="mm-row mm-team"><span class="field-label">TEAM SIZE</span><div class="skill-chips team-chips">${TEAM_SIZES[m.id].map((n) => `<button class="chip ${n === this.teamSize(m.id) ? 'active' : ''}" data-ts="${n}">${m.id === 'bedwars' ? ({ 1: 'Solo', 2: 'Doubles', 4: 'Squads' })[n] : n === 1 ? 'Solo' : n === 2 ? 'Duos' : `Teams of ${n}`}</button>`).join('')}</div></div>` : ''}
        <button class="btn btn-green mm-play" data-go="quick"><span class="pb-title">PLAY</span><span class="pb-sub"><i class="live-dot"></i>Online · real players only</span></button>
        <div class="mm-seg">
          <button class="on" data-seg="bots">${I.bot}<span>${solo ? 'SOLO' : 'WITH BOTS'}</span></button>
          <button data-seg="private">${I.key}<span>PRIVATE ROOM</span></button>
          <button data-seg="browse">${I.list}<span>BROWSE ROOMS</span></button>
        </div>
        ${firstPane}
        <div class="mm-pane hidden" data-pane="private">
          <div class="mm-split">
            <div class="mm-box">
              <b>Create a room</b>
              ${solo ? '' : `<label class="toggle-row"><span class="toggle"><input type="checkbox" data-addbots><i></i></span>Add bots</label><div class="mm-skill hidden">${skill}</div>`}
              <button class="btn btn-yellow" data-go="host">CREATE ROOM</button>
              <small>You get a 5-letter code for friends</small>
            </div>
            <div class="mm-box">
              <b>Join with a code</b>
              <input class="input code-input" maxlength="5" placeholder="ABCDE" spellcheck="false" autocomplete="off">
              <button class="btn btn-green" data-go="join">JOIN</button>
              <small>Ask the host for their code</small>
            </div>
          </div>
        </div>
        <div class="mm-pane hidden" data-pane="browse">
          <div class="rooms-head"><span>Public rooms</span><button class="mini-btn" data-refresh>${I.refresh} Refresh</button></div>
          <div class="rooms"></div>
        </div>
      </div></div>`, (el) => {
      el.classList.add('mode-modal');
      const go = (net, extra = {}) => {
        play('go');
        this.closeModal();
        const pkc = getProfile().settings.pkCourse;
        this.start(m.id, { difficulty: this.difficulty(), net, ...(TEAM_SIZES[m.id] ? { teamSize: this.teamSize(m.id) } : {}), ...(m.id === 'parkour' && pkc && pkc !== 'random' ? { map: pkc } : {}), ...extra });
      };
      // Saved-world modes: list worlds (play / delete) and create new ones.
      const W = () => { const p = getProfile(); p.worlds ??= {}; return (p.worlds[m.id] ??= []); };
      const drawWorlds = () => {
        const box = el.querySelector('[data-worlds]');
        if (!box) return;
        const list = W();
        box.innerHTML = list.length ? list.map((w, i) => `<div class="world-row"><div class="world-info"><b>${esc(w.name)}</b><small>${w.played ? `Last played ${new Date(w.played).toLocaleDateString()}` : 'New'}</small></div>
          <button class="btn btn-green" data-playworld="${i}">PLAY</button><button class="icon-btn small" data-delworld="${i}" title="Delete world">${ICON.close}</button></div>`).join('')
          : '<p class="mm-note">No worlds yet. Make your first one below.</p>';
      };
      if (m.saved) (async () => {
        // The original single save (from before world slots) shows up as "My World".
        const list = W();
        if (!list.some((w) => w.id === '')) {
          try { const { loadSave } = await import('../game/runtime.js'); if (await loadSave(m.id)) { list.unshift({ id: '', name: 'My World', played: null }); save(); } } catch (e) { /* no storage */ }
        }
        drawWorlds();
      })();
      el.addEventListener('click', async (e) => {
        const pw = e.target.closest('[data-playworld]');
        if (pw) { const w = W()[Number(pw.dataset.playworld)]; if (!w) return; w.played = Date.now(); save(); go('offline', { world: w.id }); return; }
        const dw = e.target.closest('[data-delworld]');
        if (dw) {
          const i = Number(dw.dataset.delworld), w = W()[i];
          if (!w) return;
          if (dw.dataset.sure !== '1') { dw.dataset.sure = '1'; dw.classList.add('danger'); dw.title = 'Click again to delete'; this.toast(`Click the X again to delete "${w.name}" for good`); return; }
          try { const { writeSave } = await import('../game/runtime.js'); await writeSave(w.id ? `${m.id}:${w.id}` : m.id, null); } catch (err) { /* storage blocked */ }
          W().splice(i, 1); save(); play('click'); drawWorlds(); return;
        }
        if (e.target.closest('[data-newworld]')) {
          const name = (el.querySelector('.world-name')?.value ?? '').trim() || `World ${W().length + 1}`;
          const id = Date.now().toString(36);
          W().unshift({ id, name, played: Date.now() }); save();
          go('offline', { world: id });
          return;
        }
      });
      el.querySelector('.world-name')?.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') el.querySelector('[data-newworld]').click(); });
      el.addEventListener('click', (e) => {
        const pc = e.target.closest('[data-course]');
        if (pc) {
          getProfile().settings.pkCourse = pc.dataset.course; save();
          el.querySelectorAll('[data-course]').forEach((x) => x.classList.toggle('active', x === pc));
          play('click');
          return;
        }
        const c = e.target.closest('[data-diff]');
        if (c) {
          getProfile().settings.difficulty = c.dataset.diff; save();
          el.querySelectorAll('[data-diff]').forEach((x) => x.classList.toggle('active', x.dataset.diff === c.dataset.diff));
          play('click');
          return;
        }
        const ts = e.target.closest('[data-ts]');
        if (ts) {
          const s = getProfile().settings; (s.teamSize ??= {})[m.id] = Number(ts.dataset.ts); save();
          el.querySelectorAll('[data-ts]').forEach((x) => x.classList.toggle('active', x === ts));
          play('click');
          if (el.dataset.browsed) this.loadRooms(el, m);
          return;
        }
        const sg = e.target.closest('[data-seg]');
        if (sg) {
          play('click');
          el.querySelectorAll('[data-seg]').forEach((x) => x.classList.toggle('on', x === sg));
          el.querySelectorAll('[data-pane]').forEach((x) => x.classList.toggle('hidden', x.dataset.pane !== sg.dataset.seg));
          if (sg.dataset.seg === 'private') setTimeout(() => el.querySelector('.code-input')?.focus({ preventScroll: true }), 50);
          if (sg.dataset.seg === 'browse' && !el.dataset.browsed) { el.dataset.browsed = '1'; this.loadRooms(el, m); }
          return;
        }
        if (e.target.closest('[data-refresh]')) { play('click'); this.loadRooms(el, m); return; }
        const slot = e.target.closest('[data-slot]');
        if (slot) { go('slot', { slot: Number(slot.dataset.slot) }); return; }
        const g = e.target.closest('[data-go]');
        if (!g) return;
        const what = g.dataset.go;
        if (what === 'join') {
          const code = el.querySelector('.code-input').value.trim().toUpperCase();
          if (!/^[A-Z]{5}$/.test(code)) { play('deny'); this.toast('Room codes are 5 letters'); el.querySelector('.code-input').focus(); return; }
          go('join', { code });
          return;
        }
        if (what === 'host') { go('host', { bots: !!el.querySelector('[data-addbots]')?.checked }); return; }
        go(what, g.dataset.solo ? { solo: true } : {});
      });
      el.querySelector('[data-addbots]')?.addEventListener('change', (e) => { el.querySelector('.mm-skill').classList.toggle('hidden', !e.target.checked); play('click'); });
      const ci = el.querySelector('.code-input');
      ci.addEventListener('input', () => { ci.value = ci.value.toUpperCase().replace(/[^A-Z]/g, ''); });
      ci.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') el.querySelector('[data-go="join"]').click(); });
    });
  }

  // Room browser: asks each of the mode's public room slots how it's doing.
  async loadRooms(el, m) {
    const box = el.querySelector('.rooms');
    const btn = el.querySelector('[data-refresh]');
    box.innerHTML = '<div class="rooms-empty"><div class="spinner small"></div><p>Looking for rooms…</p></div>';
    btn.disabled = true;
    let rooms;
    try {
      rooms = await listRooms(`bp-${roomKey(m.id, TEAM_SIZES[m.id] ? this.teamSize(m.id) : 0)}`);
    } catch (e) {
      console.warn('[hub] rooms', e);
      rooms = null;
    }
    if (!el.isConnected) return;
    btn.disabled = false;
    if (!rooms) { box.innerHTML = `<div class="rooms-empty">${I.globe}<p>Couldn't reach the room server. Check your internet and try again.</p></div>`; return; }
    if (!rooms.length) { box.innerHTML = `<div class="rooms-empty">${I.globe}<p>No public rooms right now. Press <b>PLAY</b> to open one and others can join you.</p></div>`; return; }
    const label = { waiting: 'In lobby', countdown: 'Starting', 'in-game': 'In game', unreachable: "Can't connect" };
    box.innerHTML = rooms.map((r) => {
      const frac = r.max ? Math.min(1, r.players / r.max) : 0;
      const why = r.state === 'unreachable' ? 'N/A' : r.open ? 'JOIN' : r.players >= r.max ? 'FULL' : 'BUSY';
      return `<div class="room ${r.open ? 'open' : 'closed'}">
        <div class="room-n">Room ${r.slot + 1}</div>
        <div class="room-meter"><i style="width:${Math.round(frac * 100)}%"></i></div>
        <div class="room-p">${r.players == null ? '?' : `${r.players}/${r.max}`}</div>
        <span class="room-state ${r.state}">${label[r.state] ?? r.state}</span>
        <button class="btn btn-green room-join" data-slot="${r.slot}" ${r.open ? '' : 'disabled'}>${why}</button>
      </div>`;
    }).join('');
  }

  // Bed Wars is its own game: it opens in a new tab and goes straight in.
  bedwarsDetails(m) {
    const p = getProfile();
    const size = p.settings.bwMode === 'trios' ? 'doubles' : (p.settings.bwMode ?? 'solo');
    this.modal(`<div class="mm" style="--c:${m.color};--a:${m.accent ?? '#fff'}">
      <div class="mm-banner">${artImg(m.id, 'wide', 'mm-art')}<div class="mm-shade"></div>
        <div class="mm-title">${m.tag ? `<span class="mm-tag">${m.tag}</span>` : ''}<div class="mm-logo">${m.name}</div></div>
        <button class="icon-btn small mm-x" data-close>${ICON.close}</button></div>
      <div class="mm-body">
        <p class="mm-blurb">${m.blurb}</p>
        <div class="mm-facts"><span>${I.external}Opens in a new tab</span><span>${I.users}Your name and look come along</span></div>
        <div class="mm-row"><span class="field-label">TEAM SIZE</span><div class="skill-chips">${BW_SIZES.map(([k, l]) => `<button class="chip ${k === size ? 'active' : ''}" data-bw="${k}">${l}</button>`).join('')}</div></div>
        <button class="btn btn-green mm-play" data-bwgo="quick"><span class="pb-title">PLAY</span><span class="pb-sub"><i class="live-dot"></i>Online · real players</span></button>
        <div class="mm-seg two">
          <button class="on" data-seg="bots">${I.bot}<span>WITH BOTS</span></button>
          <button data-seg="private">${I.key}<span>PRIVATE ROOM</span></button>
        </div>
        <div class="mm-pane" data-pane="bots">
          <button class="btn btn-blue mm-go" data-bwgo="bots">START WITH BOTS</button>
          <p class="mm-note">Practice against bots, no internet needed.</p>
        </div>
        <div class="mm-pane hidden" data-pane="private">
          <div class="mm-split">
            <div class="mm-box"><b>Create a room</b><button class="btn btn-yellow" data-bwgo="host">CREATE ROOM</button><small>Share the code it gives you</small></div>
            <div class="mm-box"><b>Join with a code</b><input class="input code-input" maxlength="5" placeholder="ABCDE" spellcheck="false" autocomplete="off"><button class="btn btn-green" data-bwgo="join">JOIN</button></div>
          </div>
        </div>
      </div></div>`, (el) => {
      el.classList.add('mode-modal');
      el.addEventListener('click', (e) => {
        const c = e.target.closest('[data-bw]');
        if (c) { p.settings.bwMode = c.dataset.bw; save(); el.querySelectorAll('[data-bw]').forEach((x) => x.classList.toggle('active', x === c)); play('click'); return; }
        const sg = e.target.closest('[data-seg]');
        if (sg) {
          play('click');
          el.querySelectorAll('[data-seg]').forEach((x) => x.classList.toggle('on', x === sg));
          el.querySelectorAll('[data-pane]').forEach((x) => x.classList.toggle('hidden', x.dataset.pane !== sg.dataset.seg));
          return;
        }
        const g = e.target.closest('[data-bwgo]');
        if (!g) return;
        const what = g.dataset.bwgo;
        const mode = p.settings.bwMode === 'trios' ? 'doubles' : (p.settings.bwMode ?? 'solo');
        let url = `${m.external}?go=${what}&mode=${mode}`;
        if (what === 'join') {
          const code = el.querySelector('.code-input').value.trim().toUpperCase();
          if (!/^[A-Z]{5}$/.test(code)) { play('deny'); this.toast('Room codes are 5 letters'); return; }
          url = `${m.external}?room=${code}`;
        }
        save();
        play('go');
        const w = window.open(url, '_blank');
        if (!w) { location.href = url; return; }
        this.closeModal();
        this.toast('Bed Wars opened in a new tab');
      });
      const ci = el.querySelector('.code-input');
      ci.addEventListener('input', () => { ci.value = ci.value.toUpperCase().replace(/[^A-Z]/g, ''); });
      ci.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') el.querySelector('[data-bwgo="join"]').click(); });
    });
  }

  // Custom Games lives in its own module (made by the custom games package).
  async openCustom() {
    play('click');
    let mod = null;
    try { mod = await import('./customgames.js'); } catch (e) { console.warn('[hub] custom games not available yet', e?.message ?? e); }
    if (typeof mod?.openCustomGames !== 'function') { this.toast('Custom Games is still being built. Check back soon!'); return; }
    this.closeModal();
    try { mod.openCustomGames(this); } catch (e) { console.error(e); this.toast('Custom Games hit a snag. Try again!'); }
  }

  // ------------------------------------------------------------ shop

  // Seasonal event items live in the Events panel, not the normal shop tabs.
  listFor(cat) { return cat === 'emotes' ? EMOTES : CATEGORIES[cat]?.filter((it) => !it.event); }

  itemThumb(cat, it) {
    const p = getProfile();
    if (cat === 'skins') return thumb({ kind: 'avatar', look: { ...(it.look ?? {}), ...p.look, outfit: it.outfit }, name: p.name });
    if (cat === 'hats') return thumb({ kind: 'avatar', view: 'head', look: { outfit: 'none' }, hat: it.id === 'none' ? null : it.id, name: 'shop' });
    if (cat === 'faces') return thumb({ kind: 'avatar', view: 'head', look: { outfit: 'none' }, face: it.id === 'none' ? null : it.id, name: 'shop' });
    if (cat === 'backs') return thumb({ kind: 'avatar', view: 'back', look: { outfit: 'none' }, back: it.id === 'none' ? null : it.id, name: 'shop' });
    if (cat === 'shoulders') return thumb({ kind: 'avatar', view: 'shoulder', look: { outfit: 'none' }, shoulder: it.id === 'none' ? null : it.id, name: 'shop' });
    if (cat === 'hands') return thumb({ kind: 'avatar', view: 'hands', look: { outfit: 'none' }, hands: it.id === 'none' ? null : it.id, name: 'shop' });
    if (cat === 'boots') return thumb({ kind: 'avatar', view: 'feet', look: { outfit: 'none' }, boots: it.id === 'none' ? null : it.id, name: 'shop' });
    if (cat === 'capes') return thumb({ kind: 'avatar', view: 'back', look: { outfit: 'none' }, cape: it.id === 'none' ? null : it, name: 'shop' });
    if (cat === 'zombies') return thumb({ kind: 'avatar', look: { outfit: 'zombie', zskin: it.zskin, zrag: it.zrag }, hat: it.hat, face: it.face, back: it.back, cape: it.cape ? CAPES_BY_ID[it.cape] : null, name: 'zombie' });
    if (cat === 'emotes') return `<span class="emote-thumb">${thumb({ kind: 'avatar', look: fullLook(p), emote: it.id, t: it.thumbT ?? 0.5, v: this.emotePoses ? 2 : 1, pose: emoteStill(it.id, it.name), name: p.name })}<i class="emote-badge">${I.sparkle}</i></span>`;
    if (cat === 'trails') {
      const cols = it.rainbow ? [[255, 80, 80], [255, 210, 60], [80, 220, 100], [80, 140, 255]] : (it.colors ?? [[200, 200, 200]]);
      return `<div class="trail-thumb">${[0, 1, 2, 3, 4, 5].map((i) => { const c = cols[i % cols.length]; return `<i style="--x:${i};background:rgb(${c})"></i>`; }).join('')}</div>`;
    }
    return '';
  }

  // Re-rendering a panel resets its scroll; keep every scroller where it was.
  keepScroll(fn) {
    const sel = '.item-grid, .pets-grid, .wardrobe, .mode-grid, .hub-panel, .egg-grid, .wr-scroll';
    const before = [...this.panel.querySelectorAll(sel)].map((e) => [e.className, e.scrollTop]);
    const top = this.panel.scrollTop;
    fn();
    const after = [...this.panel.querySelectorAll(sel)];
    for (const [cls, st] of before) { const e = after.find((x) => x.className === cls); if (e) e.scrollTop = st; }
    this.panel.scrollTop = top;
  }

  isOwned(cat, id) {
    const p = getProfile();
    if (cat === 'emotes') return (p.owned.emotes ?? []).includes(id) || (EMOTES.find((e) => e.id === id)?.price ?? 1) === 0;
    return p.owned[cat]?.includes(id);
  }

  isOn(cat, id) { return cat === 'emotes' ? onWheel(id) : getProfile().equipped[SLOT_OF[cat]] === id; }

  renderShop() { this.keepScroll(() => this.renderShopNow()); }

  renderShopNow() {
    const cat = this.shopTab;
    const list = this.listFor(cat) ?? [];
    const items = list.map((it, i) => {
      const owned = this.isOwned(cat, it.id);
      const on = this.isOn(cat, it.id);
      const r = RARITY[it.rarity] ?? RARITY.common;
      const price = !it.price ? 'FREE' : `${cur(it.currency)}${fmt(it.price)}`;
      return `<button class="item ${this.selected === it.id ? 'sel' : ''} ${on ? 'on' : ''}" data-item="${it.id}" style="--r:${r.color};--i:${i}">
        ${this.itemThumb(cat, it)}
        <span class="item-name">${esc(it.name)}</span>
        <span class="item-price">${on ? (cat === 'emotes' ? 'ON WHEEL' : 'EQUIPPED') : owned ? 'OWNED' : price}</span>
      </button>`;
    }).join('');
    const sel = list.find((x) => x.id === this.selected);
    let action = `<div class="shop-hint">${cat === 'emotes' ? 'Tap an emote to see it. Put up to 8 on your wheel (Q in game).' : 'Tap an item to try it on'}</div>`;
    if (sel) {
      const owned = this.isOwned(cat, sel.id);
      const on = this.isOn(cat, sel.id);
      const r = RARITY[sel.rarity] ?? RARITY.common;
      let btn;
      if (cat === 'emotes') {
        const used = emoteSlots().filter(Boolean).length;
        btn = owned ? (on ? `<button class="btn btn-wood" data-equip="${sel.id}">TAKE OFF WHEEL</button>` : `<button class="btn btn-green" data-equip="${sel.id}">ADD TO WHEEL <small>${used}/8</small></button>`)
          : `<button class="btn btn-yellow" data-buy="${sel.id}">BUY ${cur(sel.currency)}${fmt(sel.price)}</button>`;
      } else {
        btn = on ? '<button class="btn btn-wood" disabled>Equipped</button>' : owned ? `<button class="btn btn-green" data-equip="${sel.id}">EQUIP</button>`
          : `<button class="btn btn-yellow" data-buy="${sel.id}">BUY ${cur(sel.currency)}${fmt(sel.price)}</button>`;
      }
      action = `<div class="shop-sel"><div><b>${esc(sel.name)}</b><span class="rarity" style="color:${r.color}">${r.name}</span></div>${btn}</div>`;
    }
    // Everything tried on across tabs that you don't own yet: buy it all at once.
    const cart = this.cartItems();
    if (cart.length > 1 || (cart.length === 1 && cart[0].cat !== cat)) {
      const tot = {};
      for (const c of cart) tot[c.it.currency ?? 'coins'] = (tot[c.it.currency ?? 'coins'] ?? 0) + (c.it.price ?? 0);
      const price = Object.entries(tot).map(([c, n]) => `${cur(c)}${fmt(n)}`).join(' + ');
      action += `<div class="shop-cart"><span>Trying on <b>${cart.length}</b>: ${cart.map((c) => esc(c.it.name)).join(', ')}</span><button class="btn btn-wood" data-clearall="1">CLEAR</button><button class="btn btn-yellow" data-buyall="1">BUY ALL ${price}</button></div>`;
    }
    this.panel.innerHTML = `<div class="panel-head"><div class="panel-title">Shop</div><button class="icon-btn" data-close>${ICON.close}</button></div>
      <div class="tabs">${SHOP_TABS.map(([k, l]) => `<button class="tab ${k === cat ? 'active' : ''}" data-shoptab="${k}">${l}</button>`).join('')}</div>
      <div class="item-grid ${cat === 'emotes' ? 'emote-grid' : ''}">${items || '<div class="empty">Nothing here yet. Check back soon!</div>'}</div>
      <div class="shop-bar">${action}</div>`;
  }

  selectItem(id) {
    play('click');
    this.selected = id;
    const cat = this.shopTab;
    this.tryOn ??= {};
    if (cat === 'emotes') { const e = EMOTES.find((x) => x.id === id); this.stage.setPreview(null); this.stage.playEmote?.(id, e?.name); this.renderShop(); return; }
    this.tryOn[cat] = id;
    if (cat === 'zombies') { const z = CATEGORIES.zombies.find((x) => x.id === id); this.stage.setPreview({ look: { outfit: 'zombie', zskin: z.zskin, zrag: z.zrag }, hat: z.hat ?? 'none', face: z.face ?? 'none', back: z.back ?? 'none', cape: z.cape ?? 'none' }); }
    else this.applyTryOn();
    this.renderShop();
  }

  // The stage avatar wears every item tried on so far (all tabs at once).
  applyTryOn() {
    const pv = {};
    for (const [cat, id] of Object.entries(this.tryOn ?? {})) if (cat !== 'zombies' && cat !== 'trails' && cat !== 'emotes' && SLOT_OF[cat]) pv[SLOT_OF[cat]] = id;
    this.stage.setPreview(Object.keys(pv).length ? pv : null);
  }

  // Tried-on items not owned yet.
  cartItems() {
    const out = [];
    for (const [cat, id] of Object.entries(this.tryOn ?? {})) {
      if (this.isOwned(cat, id)) continue;
      const it = this.listFor(cat)?.find((x) => x.id === id) ?? EVENT_ITEMS.find((x) => x.id === id && x.cat === cat);
      if (it && it.price) out.push({ cat, id, it });
    }
    return out;
  }

  buyAll() {
    const cart = this.cartItems();
    if (!cart.length) return;
    const p = getProfile(), tot = {};
    for (const c of cart) tot[c.it.currency ?? 'coins'] = (tot[c.it.currency ?? 'coins'] ?? 0) + (c.it.price ?? 0);
    const short = Object.entries(tot).find(([c, n]) => (p[c] ?? 0) < n);
    if (short) { play('deny'); this.toast(`Not enough ${short[0] === 'gems' ? 'Party Bucks' : 'coins'} for all of them. Remove some or play games to earn more.`); return; }
    for (const [c, n] of Object.entries(tot)) spend(n, c);
    // Buy and wear everything tried on (owned ones get equipped too).
    for (const [cat, id] of Object.entries(this.tryOn)) {
      if (!SLOT_OF[cat] || cat === 'emotes') continue;
      p.owned[cat] ??= [];
      if (!p.owned[cat].includes(id)) p.owned[cat].push(id);
      p.equipped[SLOT_OF[cat]] = id;
    }
    save();
    this.tryOn = {};
    this.selected = null;
    this.stage.setPreview(null);
    play('ding');
    this.stage.celebrate?.('#ffd23f');
    this.toast(`Unlocked <b>${cart.length}</b> items!`);
    this.renderShop();
  }

  buy(id) {
    const cat = this.shopTab;
    const it = this.listFor(cat).find((x) => x.id === id);
    if (!it) return;
    if (!spend(it.price ?? 0, it.currency ?? 'coins')) {
      play('deny');
      this.toast(`Not enough ${it.currency === 'gems' ? 'Party Bucks' : 'coins'}! Play games to earn more.`);
      return;
    }
    const p = getProfile();
    if (cat === 'emotes') {
      p.owned.emotes ??= [];
      if (!p.owned.emotes.includes(id)) p.owned.emotes.push(id);
      save();
      if (!onWheel(id) && emoteSlots().includes(null)) toggleWheel(id);
    } else {
      p.owned[cat].push(id);
      p.equipped[SLOT_OF[cat]] = id;
      save();
      if (this.tryOn) delete this.tryOn[cat];
      this.applyTryOn();
    }
    play('ding');
    this.stage.celebrate?.((RARITY[it.rarity] ?? RARITY.common).color);
    this.toast(`Unlocked <b>${esc(it.name)}</b>!`);
    this.renderShop();
  }

  equip(id) {
    const cat = this.shopTab;
    if (cat === 'emotes') {
      const now = toggleWheel(id);
      play(now ? 'pop' : 'click');
      this.toast(now ? 'Added to your emote wheel' : 'Taken off your emote wheel');
      this.renderShop();
      return;
    }
    const p = getProfile();
    p.equipped[SLOT_OF[cat]] = id;
    save();
    play('pop');
    if (this.tryOn) delete this.tryOn[cat];
    this.applyTryOn();
    this.renderShop();
  }

  // ------------------------------------------------------------ pets

  renderPets() { this.keepScroll(() => this.renderPetsNow()); }

  renderPetsNow() {
    const p = getProfile();
    const eggs = EGGS.map((e) => `<button class="egg-card" data-egg="${e.id}">
      <div class="egg" style="--c:${e.color};--s:${e.spots}"></div>
      <span class="item-name">${e.name}</span>
      <span class="item-price">${cur(e.currency)}${fmt(e.price)}</span>
      <span class="odds">${Object.entries(e.weights).map(([k, w]) => `<i style="color:${RARITY[k].color}">${w}%</i>`).join(' ')}</span>
      <span class="egg-peek">What's inside</span>
    </button>`).join('');
    const sorted = [...p.pets].sort((a, b) => (RARITY[PETS[b.kind].rarity].order - RARITY[PETS[a.kind].rarity].order) || (b.golden - a.golden));
    const counts = {};
    for (const x of p.pets) if (!x.golden) counts[x.kind] = (counts[x.kind] ?? 0) + 1;
    const pets = sorted.map((x) => {
      const def = PETS[x.kind];
      const r = RARITY[def.rarity];
      const on = p.equipped.pet === x.uid;
      return `<div class="item pet-item ${on ? 'on' : ''} ${x.golden ? 'golden' : ''}" style="--r:${r.color}">
        ${thumb({ kind: 'pet', pet: x.kind, golden: x.golden })}
        <span class="item-name">${x.golden ? ICON.star : ''}${def.name}</span>
        <span class="rarity" style="color:${r.color}">${r.name} · +${Math.round(r.bonus * (x.golden ? 200 : 100))}%</span>
        <div class="pet-btns">
          <button class="mini ${on ? 'on' : ''}" data-pet="${x.uid}" data-do="equip">${on ? 'Unequip' : 'Equip'}</button>
          ${!x.golden && counts[x.kind] >= 3 ? `<button class="mini gold" data-pet="${x.kind}" data-do="fuse">Fuse 3 ${ICON.star}</button>` : ''}
          <button class="mini sell" data-pet="${x.uid}" data-do="sell">Sell</button>
        </div>
      </div>`;
    }).join('');
    this.panel.innerHTML = `<div class="panel-head"><div class="panel-title">Pets</div><button class="icon-btn" data-close>${ICON.close}</button></div>
      <div class="sub-title">Hatch an egg</div>
      <div class="egg-grid">${eggs}</div>
      <div class="sub-title">Your pets <small>${p.pets.length} · pets boost the coins you earn · fuse 3 of the same into a Golden pet (double boost)</small></div>
      <div class="item-grid pets-grid">${pets || '<div class="empty">No pets yet. Hatch an egg above!</div>'}</div>`;
  }

  petAction(arg, what) {
    const p = getProfile();
    if (what === 'equip') { p.equipped.pet = p.equipped.pet === arg ? null : arg; save(); play('pop'); this.stage.rebuild(); }
    if (what === 'fuse') {
      const pet = fusePets(arg);
      if (pet) { play('ding'); this.toast(`Fused a <b>Golden ${PETS[pet.kind].name}</b>!`); p.equipped.pet = pet.uid; save(); this.stage.rebuild(); }
    }
    if (what === 'sell') {
      const v = sellPet(arg);
      play('pop');
      this.toast(`Sold for ${COIN}${v}`);
      this.stage.rebuild();
    }
    this.renderPets();
  }

  // Egg card -> what's inside: every pet with its chance, then buy & hatch.
  eggDetails(id) {
    const egg = EGGS.find((e) => e.id === id);
    play('click');
    const groups = Object.entries(egg.weights).filter(([, w]) => w > 0).map(([rar, w]) => {
      const kinds = Object.entries(PETS).filter(([, d]) => d.rarity === rar).map(([k]) => k);
      const each = w / Math.max(1, kinds.length);
      return `<div class="egg-group" style="--r:${RARITY[rar].color}"><div class="egg-group-head"><b>${RARITY[rar].name}</b><span>${w}% total</span></div>
        <div class="egg-pets">${kinds.map((k) => `<div class="egg-pet">${thumb({ kind: 'pet', pet: k, golden: false })}<span>${PETS[k].name}</span><em>${each < 1 ? each.toFixed(2) : each.toFixed(1)}%</em></div>`).join('')}</div></div>`;
    }).join('');
    this.modal(`<div class="egg-detail-top"><div class="egg big-ish" style="--c:${egg.color};--s:${egg.spots}"></div>
        <div><div class="panel-title left">${egg.name}</div><div class="modal-small">Hatch it to get one of these pets. Rarer pets give a bigger coin boost.</div></div></div>
      <div class="egg-groups">${groups}</div>
      <div class="row"><button class="btn btn-yellow btn-big" data-act="hatchbuy">HATCH ${cur(egg.currency)}${fmt(egg.price)}</button><button class="btn btn-wood" data-close>Back</button></div>`, (el) => {
      el.querySelector('[data-act="hatchbuy"]').onclick = () => this.buyEgg(id);
    });
  }

  buyEgg(id) {
    const egg = EGGS.find((e) => e.id === id);
    if (!spend(egg.price, egg.currency ?? 'coins')) {
      play('deny');
      this.toast(`Not enough ${egg.currency === 'gems' ? 'Party Bucks' : 'coins'}!`);
      return;
    }
    const kind = rollEgg(egg);
    this.hatch(egg, kind);
  }

  hatch(egg, kind) {
    const def = PETS[kind];
    const r = RARITY[def.rarity];
    play('click');
    this.modal(`<div class="hatch" style="--r:${r.color}">
      <div class="hatch-stage">
        <div class="hatch-tap">TAP THE EGG!</div>
        <div class="hatch-glow"></div>
        <canvas class="egg-cv top" width="240" height="300"></canvas>
        <canvas class="egg-cv bottom" width="240" height="300"></canvas>
        <div class="chips"></div>
      </div>
      <div class="hatch-reveal hidden">
        <div class="rays"></div>
        ${thumb({ kind: 'pet', pet: kind, golden: false }, 'hatch-pet')}
        <div class="panel-title">${def.name}!</div>
        <div class="rarity big" style="color:${r.color}">${r.name}</div>
        <div class="modal-small">+${Math.round(r.bonus * 100)}% coins from every game</div>
        <div class="row"><button class="btn btn-green" data-act="equipnew">EQUIP</button><button class="btn btn-wood" data-close>Nice!</button></div>
      </div></div>`, (el) => {
      const stage = el.querySelector('.hatch-stage');
      const cvTop = el.querySelector('.egg-cv.top'), cvBot = el.querySelector('.egg-cv.bottom');
      const glow = el.querySelector('.hatch-glow');
      const chips = el.querySelector('.chips');
      const W = 240, H = 300, cx = 120, cy = 160;
      // Seeded crack network: a zigzag ring around the middle plus branches.
      let seed = kind.length * 977 + egg.id.length * 131;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const ring = [];
      for (let i = 0; i <= 14; i++) ring.push([28 + (i / 14) * 184, 150 + (i % 2 ? -12 : 10) + (rnd() - 0.5) * 8]);
      const branches = Array.from({ length: 9 }, () => {
        const s = ring[1 + Math.floor(rnd() * 12)];
        const up = rnd() < 0.5 ? -1 : 1;
        const pts = [s];
        let [x, y] = s;
        for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 30; y += up * (10 + rnd() * 16); pts.push([x, y]); }
        return pts;
      });
      const eggPath = (ctx) => {
        ctx.beginPath();
        ctx.moveTo(cx, 22);
        ctx.bezierCurveTo(cx + 78, 24, cx + 104, 160, cx + 98, 205);
        ctx.bezierCurveTo(cx + 90, 262, cx + 48, 286, cx, 286);
        ctx.bezierCurveTo(cx - 48, 286, cx - 90, 262, cx - 98, 205);
        ctx.bezierCurveTo(cx - 104, 160, cx - 78, 24, cx, 22);
        ctx.closePath();
      };
      const shellClip = (ctx, half) => {
        // Split line = the crack ring; top half above it, bottom half below.
        ctx.beginPath();
        if (half === 'top') { ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, ring.at(-1)[1]); for (let i = ring.length - 1; i >= 0; i--) ctx.lineTo(...ring[i]); ctx.lineTo(0, ring[0][1]); }
        else { ctx.moveTo(0, H); ctx.lineTo(W, H); ctx.lineTo(W, ring.at(-1)[1]); for (let i = ring.length - 1; i >= 0; i--) ctx.lineTo(...ring[i]); ctx.lineTo(0, ring[0][1]); }
        ctx.closePath();
        ctx.clip();
      };
      const draw = (ctx, half, taps) => {
        ctx.clearRect(0, 0, W, H);
        ctx.save();
        shellClip(ctx, half);
        eggPath(ctx);
        const g = ctx.createRadialGradient(cx - 34, 90, 10, cx, cy, 170);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, egg.color); g.addColorStop(1, egg.spots);
        ctx.fillStyle = g; ctx.fill();
        ctx.save(); eggPath(ctx); ctx.clip();
        ctx.fillStyle = egg.spots;
        for (const [sx, sy, sr] of [[150, 110, 16], [92, 210, 20], [168, 228, 12], [80, 120, 9], [130, 260, 10], [176, 170, 9]]) { ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill(); }
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(cx - 40, 86, 16, 26, -0.4, 0, 7); ctx.fill();
        // Cracks: dark groove + rarity light glowing through.
        const lines = [];
        if (taps >= 1) lines.push(ring.slice(4, 10));
        if (taps >= 2) { lines.push(ring); lines.push(...branches.slice(0, 4)); }
        if (taps >= 3) lines.push(...branches);
        for (const pts of lines) {
          ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.strokeStyle = '#1a0f22'; ctx.lineWidth = 6; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
          ctx.shadowColor = r.color; ctx.shadowBlur = 8 + taps * 6;
          ctx.strokeStyle = r.color; ctx.lineWidth = 2.2; ctx.stroke();
          ctx.shadowBlur = 0;
        }
        ctx.restore();
        ctx.lineWidth = 6; ctx.strokeStyle = '#0c0826'; eggPath(ctx); ctx.stroke();
        ctx.restore();
      };
      let taps = 0;
      const redraw = () => { draw(cvTop.getContext('2d'), 'top', taps); draw(cvBot.getContext('2d'), 'bottom', taps); };
      redraw();
      const burstChips = (n, power) => {
        for (let i = 0; i < n; i++) {
          const c = document.createElement('i');
          const a = Math.random() * Math.PI * 2, d = power * (0.6 + Math.random() * 0.8);
          c.style.cssText = `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--rot:${(Math.random() - 0.5) * 720}deg;background:${Math.random() < 0.5 ? egg.color : egg.spots}`;
          chips.appendChild(c);
          setTimeout(() => c.remove(), 900);
        }
      };
      const crack = () => {
        if (taps >= 3) return;
        taps++;
        play(taps === 3 ? 'boom' : 'dig');
        stage.style.setProperty('--wob', `${4 + taps * 5}deg`);
        stage.classList.remove('wobble'); void stage.offsetWidth; stage.classList.add('wobble');
        glow.style.opacity = String(0.25 + taps * 0.25);
        redraw();
        burstChips(4 + taps * 4, 60 + taps * 30);
        if (taps >= 3) {
          setTimeout(() => {
            stage.classList.add('split');
            burstChips(26, 170);
            play(def.rarity === 'legendary' || def.rarity === 'mythic' ? 'levelup' : 'ding');
            setTimeout(() => {
              stage.classList.add('hidden');
              el.querySelector('.hatch-reveal').classList.remove('hidden');
              this.stage.celebrate?.(r.color);
            }, 650);
          }, 380);
        }
      };
      stage.addEventListener('click', crack);
      const timer = setInterval(() => { if (taps >= 3 || !el.isConnected) clearInterval(timer); else crack(); }, 1300);
      const pet = addPet(kind);
      el.querySelector('[data-act="equipnew"]').onclick = () => { const p = getProfile(); p.equipped.pet = pet.uid; save(); this.stage.rebuild(); this.closeModal(); this.renderPets(); };
      this.onModalClose = () => { this.stage.rebuild(); if (this.tab === 'pets') this.renderPets(); };
    });
  }

  // ------------------------------------------------------------ wardrobe (see wardrobe.js)

  renderWardrobe() { this.keepScroll(() => renderWardrobe(this)); }
  setLook(k, v) { setLook(this, k, v); }

  // ------------------------------------------------------------ exchange

  exchange() {
    play('click');
    const render = (el) => {
      const p = getProfile();
      el.querySelector('.ex-bal').innerHTML = `${COIN}<b>${fmt(p.coins)}</b> &nbsp; ${GEM}<b>${fmt(p.gems)}</b>`;
    };
    this.modal(`<div class="panel-title">Exchange</div>
      <div class="ex-bal"></div>
      <p class="modal-small">Party Bucks buy the rarest skins, wings and eggs. Earn one by winning a game, or by playing 10+ minutes of a long game. Day 7 of your daily streak gives 2. Or swap coins here.</p>
      <div class="ex-grid">
        <div class="ex-label">BUY Party Bucks with coins <small>(max ${BUY_PER_DAY} a day · ${Math.max(0, BUY_PER_DAY - ((getProfile().bucksBought?.day === localDayKey()) ? getProfile().bucksBought.n : 0))} left today)</small></div>${[1, 2].map((n) => `<button class="btn btn-green ex-btn" data-ex="buy" data-n="${n}"><span class="ex-get">Get ${GEM}${n}</span><span class="ex-pay">pay ${COIN}${(n * RATE.buy).toLocaleString()}</span></button>`).join('')}
        <div class="ex-label">SELL Party Bucks for coins <small>(same price as buying)</small></div>${[1, 2].map((n) => `<button class="btn btn-yellow ex-btn" data-ex="sell" data-n="${n}"><span class="ex-get">Get ${COIN}${(n * RATE.sell).toLocaleString()}</span><span class="ex-pay">pay ${GEM}${n}</span></button>`).join('')}
      </div>
      <div class="row"><button class="btn btn-wood" data-close>Done</button></div>`, (el) => {
      render(el);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ex]');
        if (!b) return;
        if (exchange(b.dataset.ex, Number(b.dataset.n))) { play('coin'); render(el); } else { play('deny'); this.toast(b.dataset.ex === 'buy' ? (getProfile().coins < Number(b.dataset.n) * RATE.buy ? `Not enough coins: ${(Number(b.dataset.n) * RATE.buy).toLocaleString()} needed` : `Only ${BUY_PER_DAY} Party Bucks a day from coins. Daily rewards give more.`) : `Not enough Party Bucks: ${b.dataset.n} needed`); }
      });
    });
  }

  // ------------------------------------------------------------ daily, settings, modal

  daily() {
    const st = dailyStatus();
    if (!st.ready) { this.toast('Come back tomorrow for your next reward!'); return; }
    const wk = Math.floor(st.streak / 7) * 7;   // the current week of an endless streak
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => `<div class="day ${i < st.streak % 7 ? 'done' : i === st.streak % 7 ? 'today' : ''}"><small>Day ${wk + i + 1}</small>${COIN}<b>${dailyCoins(wk + i)}</b></div>`).join('');
    this.modal(`<div class="panel-title">Daily Reward</div><div class="days">${days}</div>
      <p class="modal-small">Come back every day to keep your streak. It never ends: every 7th day gives 2 Party Bucks, and each new week pays more.</p>
      <button class="btn btn-green btn-big" data-act="claim">CLAIM ${COIN}${st.coins}${st.gems ? ` + ${GEM}${st.gems}` : ''}</button>`, (el) => {
      el.querySelector('[data-act="claim"]').onclick = () => {
        const got = claimDaily();
        if (got) { play('ding'); this.stage.celebrate?.('#ffd23f'); this.toast(`+${got.coins} coins${got.gems ? `, +${got.gems} Party Bucks` : ''}!`); }
        this.closeModal();
      };
    });
  }

  settings() {
    const p = getProfile();
    const s = p.settings;
    const game = this.handlers.gameInfo?.();
    const slider = (k, label, min, max, step) => `<label class="set-row"><span class="field-label">${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${s[k]}" data-set="${k}"><b data-val="${k}">${s[k]}</b></label>`;
    this.modal(`<div class="panel-title">Settings</div>
      ${game?.room && game.role !== 'client' ? this.friends.inviteListHtml(game) : ''}
      ${slider('sensitivity', 'Mouse sensitivity', 0.2, 3, 0.1)}
      ${slider('fov', 'Field of view', 55, 110, 1)}
      ${slider('volume', 'Sound volume', 0, 1, 0.05)}
      ${slider('music', 'Music volume', 0, 1, 0.05)}
      <label class="set-row"><span class="field-label">Swap mouse buttons (left click places)</span><input type="checkbox" data-set="swapMouse" ${(s.swapMouse ?? IS_WINDOWS) ? 'checked' : ''}></label>
      <label class="set-row"><span class="field-label">View bobbing</span><input type="checkbox" data-set="bobbing" ${s.bobbing ? 'checked' : ''}></label>
      <label class="set-row"><span class="field-label">Language</span><select class="input lang-sel no-tr" data-lang>${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${(s.lang ?? 'en') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="row"><button class="btn btn-wood" data-close>Done</button></div>
      <p class="modal-small">Controls: WASD move · Space jump · Shift sneak · Ctrl/double-tap W sprint · Mouse to look · Left click hit/break · Right click place/use · 1-9 hotbar · E inventory · F5 camera · Esc pause</p>
      <p class="modal-small">BlockParty ${VERSION} · Contact: <a href="mailto:orbixstudiodev@outlook.com" style="color:#ffd23f">orbixstudiodev@outlook.com</a></p>`, (el) => {
      el.querySelector('[data-lang]')?.addEventListener('change', (e) => { s.lang = e.target.value; save(); setLang(s.lang).then(() => this.refreshTop()); play('click'); });
      el.addEventListener('input', (e) => {
        const k = e.target.dataset.set;
        if (!k) return;
        s[k] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
        const v = el.querySelector(`[data-val="${k}"]`);
        if (v) v.textContent = s[k];
        save();
        this.handlers.applySettings?.();
      });
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-sinvite]');
        if (!b || !game) return;
        b.disabled = true;
        b.textContent = '…';
        const ok = await this.friends.sendInvite(b.dataset.sinvite, game.mode, game.room);
        b.textContent = ok ? 'SENT' : 'RETRY';
        b.disabled = ok;
      });
    });
  }

  modal(html, onReady) {
    this.modalEl.innerHTML = `<div class="modal-card panel">${html}</div>`;
    this.modalEl.classList.remove('hidden');
    this.modalEl.onclick = (e) => { if (e.target === this.modalEl) this.closeModal(); };
    onReady?.(this.modalEl.querySelector('.modal-card'));
  }

  closeModal() {
    this.modalEl.classList.add('hidden');
    this.modalEl.innerHTML = '';
    const fn = this.onModalClose;
    this.onModalClose = null;
    fn?.();
  }

  // After a game: what you earned.
  results(r) {
    const reward = r.reward ?? { coins: 0, xp: 0 };
    const lv = reward.levels?.length ? `<div class="levelup">LEVEL UP! ${reward.levels.at(-1)}</div>` : '';
    if (r.won || reward.levels?.length) setTimeout(() => this.stage.celebrate?.(r.won ? '#ffd23f' : '#5bd23c'), 300);
    this.modal(`<div class="panel-title" style="color:${r.won ? '#ffd23f' : '#fff'}">${r.title ?? (r.won ? 'VICTORY!' : 'GAME OVER')}</div>
      <p class="modal-text">${r.text ?? ''}</p>
      ${lv}
      <div class="rewards">
        <div class="rw">${COIN}<b>+${reward.coins}</b>${reward.bonus ? `<small>+${reward.bonus} pet</small>` : ''}</div>
        <div class="rw"><i class="cur xp">XP</i><b>+${reward.xp}</b></div>
        ${reward.gems ? `<div class="rw">${GEM}<b>+${reward.gems}</b></div>` : ''}
        ${resultsEventHtml(reward)}
      </div>
      <div class="row"><button class="btn btn-green" data-act="again">PLAY AGAIN</button><button class="btn btn-wood" data-close>Home</button></div>`, (el) => {
      el.querySelector('[data-act="again"]').onclick = (e) => {
        e.stopPropagation();
        this.closeModal();
        // Same kind of game as last time; a room you joined by code has
        // probably ended, so that goes back to online play.
        const last = this.lastStart?.id === r.mode ? this.lastStart.opts : null;
        const net = last?.net === 'offline' || last?.net === 'host' ? last.net : 'quick';
        this.start(r.mode, { difficulty: this.difficulty(), net, bots: net === 'host' ? !!last?.bots : undefined });
      };
    });
  }

  refreshArt() { /* posters refresh themselves (modeart.js); kept for older callers */ }
}

export { TRAILS };

