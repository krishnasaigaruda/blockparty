// In-game HUD: crosshair, hotbar, hearts, hunger, objective bar, scoreboard,
// kill feed, chat, titles, death screen and pause menu. Plain DOM.
import { IS_WINDOWS } from '../engine/player/controls.js';
import { ICON } from '../ui/icons.js';
import { getItem, itemHint } from '../engine/game/items.js';
import { itemIcon } from '../engine/render/sprites.js';

const el = (tag, cls, parent, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
};

const icons = new Map();
// Packages can supply nicer icons (e.g. 3D renders of guns): id -> dataURL.
export const iconOverrides = new Map();
export function iconURL(id, tint) {
  if (iconOverrides.has(id)) return iconOverrides.get(id);
  const k = `${id}|${tint ?? ''}`;
  if (!icons.has(k)) { const c = itemIcon(id, tint); icons.set(k, c ? c.toDataURL() : ''); }
  return icons.get(k);
}

// ------------------------------------------------------------ levels & ranks
// Rank tiers by player level, used on name tags, the Tab list and the B menu.
export const RANKS = [
  { id: 'bronze', name: 'Bronze', min: 1, max: 9, color: '#e0965a', dark: '#7a4620' },
  { id: 'silver', name: 'Silver', min: 10, max: 19, color: '#d4dce8', dark: '#5c6878' },
  { id: 'gold', name: 'Gold', min: 20, max: 34, color: '#ffd23f', dark: '#9a6a08' },
  { id: 'diamond', name: 'Diamond', min: 35, max: 49, color: '#5ef0ff', dark: '#14788c' },
  { id: 'legend', name: 'Legend', min: 50, max: 74, color: '#c07bff', dark: '#5a1e9a' },
  { id: 'mythic', name: 'Mythic', min: 75, max: Infinity, color: '#ff5fae', dark: '#8a1050' },
];
const ROMAN = ['I', 'II', 'III'];
// { id, name, color, dark, div: 'I'|'II'|'III'|'', label: 'Gold II', level }
export function rankOf(level = 1) {
  const lv = Math.max(1, level | 0);
  const r = RANKS.find((t) => lv <= t.max) ?? RANKS[RANKS.length - 1];
  const span = r.max === Infinity ? 0 : r.max - r.min + 1;
  const div = span ? ROMAN[Math.min(2, Math.floor((lv - r.min) / (span / 3)))] : '';
  return { ...r, div, label: div ? `${r.name} ${div}` : r.name, level: lv };
}
// Small chunky level badge (CSS in game.css): <span class="lvb r-gold"><b>23</b></span>
export function levelBadge(level = 1, cls = '') {
  const r = rankOf(level);
  return `<span class="lvb r-${r.id} ${cls}" title="${r.label}"><b>${r.level}</b></span>`;
}
// Badge + rank name, for lists.
export function rankChip(level = 1) {
  const r = rankOf(level);
  return `<span class="rkc r-${r.id}">${levelBadge(level)}<span>${r.label}</span></span>`;
}

// A heart container: an empty heart shape always shows (so you see what
// you've lost); the red fill covers all of it, half of it, or none.
const HEART_D = 'M1 0h2v1h1v1h1V1h1V0h2v1h1v3H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V1h1z';
const HEART = (cls) => `<svg class="heart ${cls}" viewBox="0 0 9 9"><path class="hb" d="${HEART_D}"/>${cls === 'empty' ? '' : `<path class="hf" d="${HEART_D}"${cls === 'half' ? ' clip-path="inset(0 50% 0 0)" style="clip-path:inset(0 50% 0 0)"' : ''}/>`}<path class="hs" d="M2 1h1v1H2z"/></svg>`;
const FOOD = (cls) => `<svg class="drum ${cls}" viewBox="0 0 9 9"><path d="M5 0h3v1h1v3H8v1H6v1H5v1H4v1H2v1H0V7h1V6h1V5h1V3h1V1h1z"/></svg>`;
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class GameHUD {
  constructor(root) {
    this.root = root;
    root.innerHTML = '';
    this.cross = el('div', 'crosshair', root);
    this.hitmark = el('div', 'hitmark', root);
    this.hurtFx = el('div', 'hurt-fx', root);
    this.vignette = el('div', 'vignette hidden', root);
    this.objective = el('div', 'objective', root);
    this.board = el('div', 'board hidden', root);
    this.feed = el('div', 'killfeed', root);
    this.chatBox = el('div', 'chat', root);
    this.title = el('div', 'title', root);
    this.titleMain = el('div', 'title-main', this.title);
    this.titleSub = el('div', 'title-sub', this.title);
    this.actionEl = el('div', 'actionbar', root);
    this.itemName = el('div', 'item-name', root);
    this.tip = el('div', 'tip', root);
    this.prompt = el('div', 'prompt hidden', root);
    this.bossbar = el('div', 'bossbar hidden', root, '<span></span><div><i></i></div>');
    const bottom = el('div', 'bottom', root);
    const stats = el('div', 'stats', bottom);
    this.hearts = el('div', 'hearts', stats);
    this.food = el('div', 'foodbar', stats);
    this.air = el('div', 'airbar hidden', stats);   // bubbles while the head is under water
    this.xpbar = el('div', 'xpbar hidden', bottom, '<i></i><span></span>');
    this.hpbar = el('div', 'hpbar hidden', bottom, '<span>HP</span><i></i><b></b>');
    this.ammo = el('div', 'ammo hidden', root, '<img class="ammo-gun"><div><b></b><small></small></div><i class="reload"></i>');
    this.killBadge = el('div', 'kill-badge hidden', root, '<span></span><b>0</b>');
    this.calloutEl = el('div', 'callouts', root);
    this.hotbar = el('div', 'hotbar', bottom);
    this.slots = [];
    for (let i = 0; i < 9; i++) {
      const s = el('div', 'slot', this.hotbar);
      el('span', 'slot-key', s, String(i + 1));
      const icon = el('img', 'slot-icon', s);
      icon.draggable = false;
      const count = el('span', 'slot-count', s);
      this.slots.push({ s, icon, count, key: null });
    }
    // 3D gun icons arrive after the HUD may have drawn: redraw slots and ammo.
    window.addEventListener('bp:item-icons', () => {
      for (const ui of this.slots) ui.key = null;
      this.invVersion = -1;
      this.ammoKey = null;
    });
    this.death = el('div', 'death hidden', root, '<div class="death-title">YOU DIED!</div><div class="death-sub"></div>');
    this.tab = el('div', 'tablist hidden', root);
    this.resume = el('div', 'resume hidden', root, `<div class="resume-card"><b>Click to play</b><small>Esc for menu</small>${IS_WINDOWS ? '<small class="resume-tip">On a touchpad? Windows ignores taps while you type. Press the pad down until it clicks, or set Touchpad sensitivity to Most sensitive in Windows Settings.</small>' : ''}</div>`);
    this.pause = el('div', 'pause hidden', root);
    this.timers = { title: 0, action: 0, item: 0, tip: 0, hit: 0 };
    this.invVersion = -1;
    this.hpKey = '';
    this.foodKey = '';
  }

  setHotbar(inv) {
    if (!inv) { this.hotbar.classList.add('hidden'); return; }
    this.hotbar.classList.remove('hidden');
    if (inv.version === this.invVersion && this.selected === inv.selected) return;
    const changedSel = this.selected !== inv.selected;
    this.invVersion = inv.version;
    this.selected = inv.selected;
    for (let i = 0; i < 9; i++) {
      const st = inv.slots[i];
      const ui = this.slots[i];
      const key = st ? `${st.id}|${st.tint ?? ''}` : '';
      if (ui.key !== key) {
        ui.key = key;
        if (st) ui.icon.src = iconURL(st.id, st.tint);
      }
      // Empty slots hide the <img> (never-filled slots showed a broken-image frame).
      ui.icon.style.display = st ? '' : 'none';
      ui.count.textContent = st && st.count > 1 ? st.count : '';
      ui.s.classList.toggle('selected', i === inv.selected);
    }
    // Name label: on slot change, or when the item in the selected slot changes
    // (Infection swaps your gun in place).
    const selId = inv.slots[inv.selected]?.id;
    if (changedSel || selId !== this.shownSelId) { this.shownSelId = selId; this.showItemName(selId); }
  }

  showItemName(id) {
    const item = getItem(id);
    if (!item) { this.itemName.classList.remove('show'); return; }
    const hint = itemHint(id);
    this.itemName.innerHTML = `${esc(item.name)}${hint ? `<small>${esc(hint)}</small>` : ''}`;
    this.itemName.classList.add('show');
    this.timers.item = hint ? 2.6 : 1.4;
  }

  setHealth(hp, max = 20, show = true) {
    this.hearts.classList.toggle('hidden', !show);
    if (!show) return;
    const key = `${Math.ceil(hp)}|${max}`;
    if (this.hpKey === key) return;
    const dropped = this.hpKey && Math.ceil(hp) < Number(this.hpKey.split('|')[0]);
    this.hpKey = key;
    let html = '';
    const h = Math.ceil(hp);
    const n = Math.ceil(max / 2);
    for (let i = 0; i < n; i++) { const v = h - i * 2; html += HEART(v >= 2 ? 'full' : v === 1 ? 'half' : 'empty'); }
    this.hearts.innerHTML = html;
    this.hearts.classList.toggle('low', h <= 6);
    if (dropped) { this.hearts.classList.remove('shake'); void this.hearts.offsetWidth; this.hearts.classList.add('shake'); }
  }

  setHpBar(hp, max, color) {
    this.hpbar.classList.remove('hidden');
    this.hpbar.classList.toggle('green', color === 'green');
    const f = Math.max(0, hp) / max;
    this.hpbar.querySelector('i').style.width = `${f * 100}%`;
    this.hpbar.querySelector('b').textContent = Math.ceil(Math.max(0, hp) * 5);
    this.hpbar.classList.toggle('low', f < 0.3);
  }

  setAmmo(a) {
    this.ammo.classList.toggle('hidden', !a);
    if (!a) return;
    const key = `${a.cur}|${a.max}|${a.reload != null}|${a.id}`;
    if (key !== this.ammoKey) {
      if (a.id) this.ammo.querySelector('.ammo-gun').src = iconURL(a.id);
      this.ammoKey = key;
      this.ammo.querySelector('b').textContent = a.reload != null ? 'RELOADING' : a.cur;
      this.ammo.querySelector('small').textContent = a.reload != null ? '' : `/${a.max}`;
    }
    this.ammo.querySelector('.reload').style.width = a.reload != null ? `${a.reload * 100}%` : '0';
    this.ammo.classList.toggle('empty', a.cur === 0);
  }

  setKills(n, icon) {
    this.killBadge.classList.toggle('hidden', n == null);
    this.root.classList.toggle('has-kb', n != null);
    if (n == null) return;
    this.killBadge.querySelector('b').textContent = n;
    this.killBadge.classList.toggle('green', icon === 'zombie');
    this.killBadge.querySelector('span').innerHTML = icon === 'zombie' ? ICON.bio : ICON.skull;
  }

  callout(html) {
    const m = el('div', 'callout', this.calloutEl, html);
    while (this.calloutEl.children.length > 3) this.calloutEl.firstChild.remove();
    setTimeout(() => { m.classList.add('out'); setTimeout(() => m.remove(), 400); }, 3200);
  }

  // Air left under water, 0..1 (null hides the bubbles). Ten bubbles that
  // pop one by one; drowning starts when the last one goes.
  setAir(f) {
    const key = f == null ? '' : String(Math.ceil(f * 10));
    if (key === this.airKey) return;
    this.airKey = key;
    this.air.classList.toggle('hidden', f == null);
    if (f == null) return;
    const n = Math.ceil(f * 10);
    let html = '';
    for (let i = 0; i < 10; i++) html += `<i class="bub${i < n ? '' : ' pop'}"></i>`;
    this.air.innerHTML = html;
  }

  setFood(food) {
    this.food.classList.toggle('hidden', food == null);
    if (food == null) return;
    const key = String(Math.ceil(food));
    if (key === this.foodKey) return;
    this.foodKey = key;
    let html = '';
    for (let i = 9; i >= 0; i--) { const v = Math.ceil(food) - i * 2; html += FOOD(v >= 2 ? 'full' : v === 1 ? 'half' : 'empty'); }
    this.food.innerHTML = html;
  }

  setXp(level, frac) {
    this.xpbar.classList.toggle('hidden', level == null);
    if (level == null) return;
    this.xpbar.querySelector('i').style.width = `${frac * 100}%`;
    this.xpbar.querySelector('span').textContent = level > 0 ? level : '';
  }

  setBoss(name, frac) {
    this.bossbar.classList.toggle('hidden', name == null);
    if (name == null) return;
    this.bossbar.querySelector('span').textContent = name;
    this.bossbar.querySelector('i').style.width = `${Math.max(0, frac) * 100}%`;
  }

  hurt() { this.hurtFx.classList.remove('on'); void this.hurtFx.offsetWidth; this.hurtFx.classList.add('on'); }
  hit(crit) { this.hitmark.className = `hitmark on${crit ? ' crit' : ''}`; this.timers.hit = 0.15; }

  showTitle(main, sub = '', seconds = 2.5, color = '#fff') {
    this.titleMain.textContent = main;
    this.titleMain.style.color = color;
    this.titleSub.innerHTML = sub;
    this.title.classList.remove('show'); void this.title.offsetWidth;
    this.title.classList.add('show');
    this.timers.title = seconds;
  }

  showAction(html, seconds = 2) {
    this.actionEl.innerHTML = html;
    this.actionEl.classList.add('show');
    this.timers.action = seconds;
  }

  showTip(html, seconds = 8) {
    this.tip.innerHTML = html;
    this.tip.classList.add('show');
    this.timers.tip = seconds;
  }

  setPrompt(html) { this.prompt.classList.toggle('hidden', !html); if (html) this.prompt.innerHTML = html; }

  setObjective(html) { if (this.objHTML !== html) { this.objHTML = html; this.objective.innerHTML = html; this.objective.classList.toggle('hidden', !html); } }

  setBoard(title, rows) {
    if (!rows) { this.board.classList.add('hidden'); return; }
    const html = `<div class="board-title">${title}</div>${rows.map((r) => `<div class="board-row">${r}</div>`).join('')}`;
    if (html !== this.boardHTML) { this.boardHTML = html; this.board.innerHTML = html; }
    this.board.classList.remove('hidden');
  }

  kill(html) {
    const m = el('div', 'kf', this.feed, html);
    // Names in the feed are bold; they never get translated.
    for (const b of m.querySelectorAll('b')) b.classList.add('no-tr');
    const mine = this.myName && html.includes(`>${esc(this.myName)}<`);
    if (mine) m.classList.add(html.indexOf(`>${esc(this.myName)}<`) < html.indexOf('<i') ? 'mine' : 'me-dead');
    while (this.feed.children.length > 5) this.feed.firstChild.remove();
    setTimeout(() => { m.classList.add('out'); setTimeout(() => m.remove(), 400); }, 5000);
  }

  // Lines fade after a while but the last few stay in the box, so they come
  // back while you type (the in-game UI adds .open to the box then).
  // decorateChat(html) -> html lets the in-game UI add level badges.
  chat(html) {
    if (this.decorateChat) { try { html = this.decorateChat(html) ?? html; } catch { /* keep the plain line */ } }
    const m = el('div', 'chat-msg', this.chatBox, html);
    // What players type stays as typed; only system lines get translated.
    if (!m.querySelector('.sys')) m.classList.add('no-tr');
    while (this.chatBox.children.length > 12) this.chatBox.firstChild.remove();
    setTimeout(() => m.classList.add('out'), 9000);
  }

  setDeath(show, sub = '') {
    this.death.classList.toggle('hidden', !show);
    if (show) this.death.querySelector('.death-sub').innerHTML = sub;
  }

  setTab(html) {
    this.tab.classList.toggle('hidden', !html);
    if (html && html !== this.tabHTML) this.tab.innerHTML = html;
    this.tabHTML = html || '';
  }

  update(dt) {
    for (const k of Object.keys(this.timers)) {
      if (this.timers[k] <= 0) continue;
      this.timers[k] -= dt;
      if (this.timers[k] > 0) continue;
      if (k === 'title') this.title.classList.remove('show');
      if (k === 'action') this.actionEl.classList.remove('show');
      if (k === 'item') this.itemName.classList.remove('show');
      if (k === 'tip') this.tip.classList.remove('show');
      if (k === 'hit') this.hitmark.className = 'hitmark';
    }
  }
}
