// Inventory screen: backpack + hotbar + armor, plus an optional side panel
// that is either a container (chest), a crafting list or the creative
// palette. Click a slot to pick up / put down / swap; right click splits;
// shift-click moves between hotbar, backpack and the container.
import { getItem, stackSize } from '../engine/game/items.js';
import { esc, iconURL } from './hud.js';
import { BLOCKS } from '../engine/world/blocks.js';

// Creative palette tabs. Blocks of the building set carry a `cat`; older
// blocks fall into Building (full blocks) or Decor (shaped ones).
const CR_TABS = [['all', 'All'], ['build', 'Building'], ['stone', 'Stone'], ['wood', 'Wood'], ['colour', 'Colours'], ['furniture', 'Furniture'], ['decor', 'Decor'], ['light', 'Lights'], ['industrial', 'Industrial'], ['items', 'Items'], ['mods', 'Mods']];   // mods: src/mods
function crCat(id) {
  if (!id.startsWith('block:')) return id.includes(':') ? 'mods' : 'items';   // mod items are "modid:key"
  const b = BLOCKS[Number(id.slice(6))];
  if (!b) return 'items';
  if (b.cat) return b.cat;
  if (b.render === 'cross' || b.render === 'cutout') return 'build';
  return b.render === 'shape' ? 'decor' : 'build';
}

// A Mac without a right button right-clicks with Ctrl+click.
const IS_MAC = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');

const slotHTML = (st, i, cls = '') => `<div class="islot ${cls}" data-i="${i}">${st ? `<img src="${iconURL(st.id, st.tint)}"><span>${st.count > 1 ? st.count : ''}</span>` : ''}</div>`;

// Armour slots in item order (items.js: helmet, chestplate, leggings, boots).
const ARMOR_SLOTS = ['helmet', 'chest', 'legs', 'boots'];
const ARMOR_NAMES = ['Helmet', 'Chestplate', 'Leggings', 'Boots'];

export class InventoryUI {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.cursor = null;
    this.open = false;
    this.side = null;    // { kind: 'chest', slots, title } | { kind: 'craft', recipes } | { kind: 'creative', items }
    // The #inv element outlives the game: dispose() takes these off again (an
    // old game's inventory used to keep answering clicks in the next game).
    this.ac = new AbortController();
    const signal = this.ac.signal;
    root.addEventListener('mousedown', (e) => this.onDown(e), { signal });
    root.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    root.addEventListener('mousemove', (e) => this.moveCursor(e), { signal });
    root.addEventListener('mouseover', (e) => this.hover(e), { signal });
    // Clicking anywhere but the search box (or pressing Esc / Enter in it)
    // stops typing, so E closes the inventory again.
    root.addEventListener('mousedown', (e) => { const s = this.root.querySelector('.cr-search'); if (s && document.activeElement === s && !e.target.closest('.cr-search')) s.blur(); }, { signal });
    root.addEventListener('keydown', (e) => { if (e.target.matches?.('.cr-search') && (e.key === 'Escape' || e.key === 'Enter')) { e.target.blur(); e.stopPropagation(); } }, { signal });
    root.addEventListener('input', (e) => { if (e.target.matches('.cr-search')) { this.search = e.target.value.toLowerCase(); this.render(); const s = this.root.querySelector('.cr-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, { signal });
  }

  dispose() { this.ac.abort(); }

  show(side = null) {
    this.side = side;
    this.open = true;
    this.search = '';
    this.root.classList.remove('hidden');
    this.render();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.taking = null;
    // Whatever is on the cursor goes back into the inventory.
    if (this.cursor) { const left = this.game.me.inv.add(this.cursor.id, this.cursor.count, this.cursor.tint ? { tint: this.cursor.tint } : {}); if (left) this.game.dropItem(this.game.me, this.cursor.id, left); this.cursor = null; }
    this.root.classList.add('hidden');
    this.side?.onClose?.();
    this.side = null;
  }

  render() {
    const inv = this.game.me.inv;
    const main = [];
    for (let i = 9; i < 36; i++) main.push(slotHTML(inv.slots[i], i));
    const hot = [];
    for (let i = 0; i < 9; i++) hot.push(slotHTML(inv.slots[i], i, i === inv.selected ? 'sel' : ''));
    const armor = this.game.rules.armorSlots === false ? '' : `<div class="inv-armor">${inv.armor.map((st, i) => slotHTML(st, `a${i}`, `armor ${ARMOR_SLOTS[i]}${st ? ' filled' : ''}`).replace('<div ', `<div title="${ARMOR_NAMES[i]}" `)).join('')}</div>`;
    let side = '';
    const s = this.side;
    if (s?.kind === 'chest') {
      side = `<div class="inv-side"><div class="panel-title small">${esc(s.title ?? 'Chest')}</div><div class="inv-grid">${s.slots.map((st, i) => slotHTML(st, `c${i}`)).join('')}</div></div>`;
    } else if (s?.kind === 'craft') {
      const rows = s.recipes.map((r, i) => {
        const can = r.in.every(([id, n]) => inv.count(id) >= n) && (!r.station || this.game.nearBlock?.(r.station));
        return `<button class="recipe ${can ? '' : 'no'}" data-recipe="${i}" title="${esc(r.name ?? getItem(r.out[0])?.name ?? '')}">
          <img src="${iconURL(r.out[0])}"><b>${r.out[1] > 1 ? `×${r.out[1]}` : ''}</b>
          <span class="rin">${r.in.map(([id, n]) => `<i class="${inv.count(id) >= n ? '' : 'miss'}"><img src="${iconURL(id)}">${n}</i>`).join('')}</span>
          ${r.station ? '<small>needs table</small>' : ''}</button>`;
      }).join('');
      side = `<div class="inv-side"><div class="panel-title small">Crafting</div><div class="recipes">${rows}</div></div>`;
    } else if (s?.kind === 'creative') {
      const tab = this.crTab ?? 'all';
      const items = s.items.filter((id) => (this.search ? (getItem(id)?.name ?? '').toLowerCase().includes(this.search) : tab === 'all' || crCat(id) === tab));
      const tabs = `<div class="cr-tabs">${CR_TABS.filter(([k]) => k !== 'mods' || s.items.some((id) => crCat(id) === 'mods')).map(([k, l]) => `<button class="cr-tab${k === tab ? ' on' : ''}" data-crtab="${k}">${l}</button>`).join('')}</div>`;
      // The palette is big (1000+ icons): build its DOM once per tab/search and
      // move the same node back in on every re-render (clicks re-render the
      // inventory; rebuilding the palette each time made opening and clicking lag).
      const ck = `${tab}|${this.search}|${items.length}`;
      if (this.crKey !== ck || !this.crNode) {
        this.crKey = ck;
        const wrap = document.createElement('div');
        wrap.innerHTML = `<div class="inv-side wide"><div class="panel-title small">All Blocks & Items <small>${items.length}</small></div>${tabs}<input class="input cr-search" placeholder="Search…" value="${esc(this.search ?? '')}"><div class="inv-grid creative">${items.map((id) => `<div class="islot" data-give="${id}"><img loading="lazy" decoding="async" src="${iconURL(id)}"></div>`).join('')}</div></div>`;
        this.crNode = wrap.firstElementChild;
      }
      side = '<div class="cr-holder"></div>';
    } else this.crNode = this.crNode ?? null;
    // Re-rendering must not jump the scrollable lists back to the top.
    const keep = [...this.root.querySelectorAll('.inv-grid, .inv-side, .st-panel')].map((e) => e.scrollTop);
    this.root.innerHTML = `<div class="inv-wrap">${side}<div class="panel inv-panel">
      <div class="panel-title small">Inventory</div>
      <div class="inv-top">${armor}<div class="inv-tip">Click to move · Right-click to split · Shift-click quick move · E to close</div></div>
      <div class="inv-grid">${main.join('')}</div>
      <div class="inv-grid hot">${hot.join('')}</div></div></div>
      <div class="cursor-stack ${this.cursor ? '' : 'hidden'}">${this.cursor ? `<img src="${iconURL(this.cursor.id, this.cursor.tint)}"><span>${this.cursor.count > 1 ? this.cursor.count : ''}</span>` : ''}</div>
      <div class="inv-tooltip hidden"></div>`;
    const holder = this.root.querySelector('.cr-holder');
    if (holder && this.crNode) holder.replaceWith(this.crNode);
    [...this.root.querySelectorAll('.inv-grid, .inv-side, .st-panel')].forEach((e, k) => { if (keep[k]) e.scrollTop = keep[k]; });
    if (this.lastMouse) this.moveCursor(this.lastMouse);
    // The progress ring on the chest slot being taken (timed looting).
    if (this.taking && this.side?.timed) {
      const el = this.root.querySelector(`[data-i="c${this.taking.i}"]`);
      if (el) { el.classList.add('taking'); el.insertAdjacentHTML('beforeend', `<i class="loot-ring" style="--p:${this.takeFrac().toFixed(3)}"></i>`); }
    }
  }

  // ---- timed looting: side.timed = { dur (seconds), take(i), put(i, stack) -> left over, cancel(), check() }.
  // Putting things in is instant; taking one out fills a ring for `dur`
  // seconds, then the host moves it into the bag (or cancels it).
  takeFrac() { const t = this.taking; return t ? Math.min(1, (performance.now() - t.t0) / t.dur) : 0; }

  timedClick(k, st, e) {
    const T = this.side.timed, i = Number(String(k).slice(1));
    const right = e.button === 2 || (IS_MAC && e.ctrlKey && e.button === 0);
    const c = this.cursor;
    if (c && (!st || (st.id === c.id && st.tint === c.tint && st.count < stackSize(st.id)))) {
      const n = right ? 1 : c.count;
      const left = T.put(i, { ...c, count: n });
      c.count -= n - left;
      if (c.count <= 0) this.cursor = null;
    } else if (st) this.startTake(i, st);
    this.game.sound('click');
    this.render();
  }

  startTake(i, st) {
    const T = this.side.timed;
    if (this.taking?.i === i) return;
    if (this.taking) T.cancel();
    this.taking = { i, id: st.id, t0: performance.now(), dur: T.dur * 1000 };
    T.take(i);
    const step = () => {
      const t = this.taking;
      if (!t || !this.open || !this.side?.timed) return;
      const cur = this.side.slots[t.i];
      const el = this.root.querySelector('.loot-ring');
      if (el) el.style.setProperty('--p', this.takeFrac().toFixed(3));
      // Gone (taken, or someone else got it first), too far / looking away, or no answer.
      const late = performance.now() - t.t0 > t.dur + 2500;
      if (!cur || cur.id !== t.id || this.side.timed.check?.() === false || late) {
        if (cur && cur.id === t.id) this.side.timed.cancel();
        this.taking = null;
        this.render();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // The host finished (or refused) the take.
  takeDone() { if (this.taking) { this.taking = null; if (this.open) this.render(); } }

  moveCursor(e) {
    this.lastMouse = { clientX: e.clientX, clientY: e.clientY };
    const c = this.root.querySelector('.cursor-stack');
    if (c) { c.style.left = `${e.clientX - 22}px`; c.style.top = `${e.clientY - 22}px`; }
    const t = this.root.querySelector('.inv-tooltip');
    if (t && !t.classList.contains('hidden')) { t.style.left = `${e.clientX + 16}px`; t.style.top = `${e.clientY + 10}px`; }
  }

  hover(e) {
    const t = this.root.querySelector('.inv-tooltip');
    if (!t) return;
    const s = e.target.closest('[data-i],[data-give]');
    const st = s ? (s.dataset.give ? { id: s.dataset.give } : this.get(s.dataset.i)) : null;
    if (!st || this.cursor) { t.classList.add('hidden'); return; }
    t.textContent = getItem(st.id)?.name ?? st.id;
    t.classList.remove('hidden');
  }

  get(k) {
    const inv = this.game.me.inv;
    if (String(k).startsWith('a')) return inv.armor[Number(k.slice(1))];
    if (String(k).startsWith('c')) return this.side.slots[Number(k.slice(1))];
    return inv.slots[Number(k)];
  }

  set(k, st) {
    const inv = this.game.me.inv;
    st = st && st.count > 0 ? st : null;
    if (String(k).startsWith('a')) { inv.armor[Number(k.slice(1))] = st; this.game.onArmorChange?.(this.game.me); }
    else if (String(k).startsWith('c')) { this.side.slots[Number(k.slice(1))] = st; this.side.onChange?.(); }
    else inv.slots[Number(k)] = st;
    inv.touch();
  }

  onDown(e) {
    // Text boxes (the block search) need the click to focus them.
    if (e.target.closest?.('input, textarea, select')) return;
    e.preventDefault();
    const inv = this.game.me.inv;
    const rec = e.target.closest('[data-recipe]');
    if (rec) { this.game.craft(this.side.recipes[Number(rec.dataset.recipe)], e.shiftKey ? 8 : 1); this.render(); return; }
    const ct = e.target.closest('[data-crtab]');
    if (ct) { this.crTab = ct.dataset.crtab; this.search = ''; this.render(); const g = this.root.querySelector('.inv-grid.creative'); if (g) g.scrollTop = 0; return; }
    const give = e.target.closest('[data-give]');
    if (give) {
      const id = give.dataset.give;
      if (e.shiftKey) inv.add(id, stackSize(id)); else this.cursor = { id, count: e.button === 2 || (IS_MAC && e.ctrlKey) ? 1 : stackSize(id) };
      this.game.sound('click');
      this.render();
      return;
    }
    const s = e.target.closest('[data-i]');
    if (!s) {
      // Click outside the panels: throw the cursor stack.
      if (this.cursor && !e.target.closest('.panel,.inv-side')) { this.game.dropItem(this.game.me, this.cursor.id, this.cursor.count); this.cursor = null; this.render(); }
      return;
    }
    const k = s.dataset.i;
    const st = this.get(k);
    if (this.side?.timed && String(k).startsWith('c')) { this.timedClick(k, st, e); return; }
    if (e.shiftKey && st) { this.quickMove(k, st); this.render(); return; }
    const isArmor = String(k).startsWith('a');
    if (isArmor && this.cursor) {
      const it = getItem(this.cursor.id);
      if (it?.kind !== 'armor' || `a${it.slot}` !== k) return;
    }
    if (e.button === 2 || (IS_MAC && e.ctrlKey && e.button === 0)) {
      if (!this.cursor && st) { const half = Math.ceil(st.count / 2); this.cursor = { ...st, count: half }; this.set(k, { ...st, count: st.count - half }); }
      else if (this.cursor && (!st || (st.id === this.cursor.id && st.count < stackSize(st.id)))) {
        this.set(k, st ? { ...st, count: st.count + 1 } : { ...this.cursor, count: 1 });
        this.cursor.count--; if (this.cursor.count <= 0) this.cursor = null;
      }
    } else if (!this.cursor) { if (st) { this.cursor = st; this.set(k, null); } }
    else if (st && st.id === this.cursor.id && st.tint === this.cursor.tint) {
      const room = stackSize(st.id) - st.count;
      const n = Math.min(room, this.cursor.count);
      this.set(k, { ...st, count: st.count + n });
      this.cursor.count -= n; if (this.cursor.count <= 0) this.cursor = null;
    } else { const c = this.cursor; this.cursor = st; this.set(k, c); }
    this.game.sound('click');
    this.render();
  }

  quickMove(k, st) {
    const inv = this.game.me.inv;
    if (String(k).startsWith('c')) {
      const left = inv.add(st.id, st.count, st.tint ? { tint: st.tint } : {});
      this.set(k, left ? { ...st, count: left } : null);
      return;
    }
    if (this.side?.timed) { const left = this.side.timed.put(-1, st); this.set(k, left ? { ...st, count: left } : null); return; }
    if (this.side?.kind === 'chest') {
      let left = st.count;
      const slots = this.side.slots;
      for (let i = 0; i < slots.length && left; i++) if (slots[i]?.id === st.id && slots[i].count < stackSize(st.id)) { const n = Math.min(left, stackSize(st.id) - slots[i].count); slots[i].count += n; left -= n; }
      for (let i = 0; i < slots.length && left; i++) if (!slots[i]) { slots[i] = { ...st, count: left }; left = 0; }
      this.set(k, left ? { ...st, count: left } : null);
      this.side.onChange?.();
      return;
    }
    const it = getItem(st.id);
    if (it?.kind === 'armor' && !inv.armor[it.slot] && !String(k).startsWith('a')) { inv.armor[it.slot] = st; this.set(k, null); this.game.onArmorChange?.(this.game.me); return; }
    const i = Number(k);
    const [a, b] = String(k).startsWith('a') ? [0, 36] : i < 9 ? [9, 36] : [0, 9];
    for (let j = a; j < b; j++) if (!inv.slots[j]) { inv.slots[j] = st; this.set(k, null); return; }
  }
}
