// Station screens for the survival modes, drawn as the side panel of the
// game's inventory screen (the InventoryUI instance is extended in place, so
// the backpack, hotbar, armour slots, cursor and tooltips stay the shared ones):
//
//   grid      2x2 crafting in your inventory (E) or 3x3 at a Crafting Table,
//             with a recipe book that fills the grid for you
//   furnace   input / fuel / result with a burning flame and a progress arrow
//   campfire  raw food in, cooked food out
//   loom      weave fluff and silk: dye fluff, carpets, fluff from silk, rope
//
// Furnace and campfire slots live in game.chests (host-owned, shared); the
// crafting grid and the loom are personal and give their items back when
// closed. Every slot uses data-i="c<n>", so the InventoryUI's own click,
// split, shift-click and tooltip handling work on them.
import { getItem, stackSize } from '../../engine/game/items.js';
import { B } from '../../engine/world/blocks.js';
import { play } from '../../engine/audio.js';
import { esc, iconURL } from '../../game/hud.js';
import { FLUFFS, haveFor, idsOf, layoutOf, LOGS, matchGrid, needsOf } from './crafting.js';
import { SB } from './items.js';

const bi = (id) => `block:${id}`;
const nameOf = (id) => getItem(id)?.name ?? id;

// ------------------------------------------------------------ loom

const DYES = {
  [bi(B.FLOWER_RED)]: 0, [bi(B.ICE)]: 1, [bi(B.CACTUS)]: 2, [bi(B.FLOWER_YELLOW)]: 3, [bi(B.FERN)]: 4,
  bone: 5, [bi(B.MUSHROOM)]: 6, coal: 7, charcoal: 7, flint: 7,
};
const isFluff = (s) => s && FLUFFS.includes(s.id);
export const LOOM_PATTERNS = [
  { id: 'dye', name: 'Dyed Fluff', icon: bi(B.FLUFF + 0), hint: 'Fluff + a dye',
    test(a, b) { if (!isFluff(a) || !b || DYES[b.id] == null) return null; const out = bi(B.FLUFF + DYES[b.id]); return out === a.id ? null : { out: [out, 1], use: [1, 1] }; } },
  { id: 'carpet', name: 'Carpet', icon: bi(B.CARPET), hint: '2 Fluff make 3 Carpet',
    test(a) { return isFluff(a) && a.count >= 2 ? { out: [bi(B.CARPET), 3], use: [2, 0] } : null; } },
  { id: 'wool', name: 'Fluff from Silk', icon: bi(B.FLUFF + 5), hint: '4 Spider Silk',
    test(a) { return a?.id === 'silk' && a.count >= 4 ? { out: [bi(B.FLUFF + 5), 1], use: [4, 0] } : null; } },
  { id: 'rope', name: 'Rope Coil', icon: bi(B.ROPE_COIL), hint: '3 Spider Silk',
    test(a) { return a?.id === 'silk' && a.count >= 3 ? { out: [bi(B.ROPE_COIL), 1], use: [3, 0] } : null; } },
];
export const DYE_IDS = Object.keys(DYES);

function loomResult(s) {
  const [a, b] = s.slots;
  let p = LOOM_PATTERNS.find((x) => x.id === s.pat);
  if (!p?.test(a, b)) p = LOOM_PATTERNS.find((x) => x.test(a, b)) ?? p;
  if (p) s.pat = p.id;
  return p ? p.test(a, b) : null;
}

// ------------------------------------------------------------ html

const ARROW = (frac, cls = '') => `<svg class="st-arrow ${cls}" viewBox="0 0 48 32"><defs><clipPath id="stclip${cls}"><rect x="0" y="0" width="${(48 * Math.max(0, Math.min(1, frac))).toFixed(1)}" height="32"/></clipPath></defs>
  <path d="M3 11h26V4l16 12-16 12v-7H3z" fill="#1b1550" stroke="#0c0826" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M3 11h26V4l16 12-16 12v-7H3z" fill="#fff6c8" clip-path="url(#stclip${cls})"/></svg>`;
const FLAME = (frac) => `<svg class="st-flame" viewBox="0 0 32 32"><defs><clipPath id="stflame"><rect x="0" y="${(32 * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1)}" width="32" height="32"/></clipPath></defs>
  <path d="M16 3c2 6 9 9 9 17a9 9 0 0 1-18 0c0-5 3-7 4-11 1 3 3 4 4 5 1-4 0-7 1-11z" fill="#241c46" stroke="#0c0826" stroke-width="2.2" stroke-linejoin="round"/>
  <g clip-path="url(#stflame)"><path d="M16 3c2 6 9 9 9 17a9 9 0 0 1-18 0c0-5 3-7 4-11 1 3 3 4 4 5 1-4 0-7 1-11z" fill="#ff8a2a"/><path d="M16 15c1 3 5 5 5 9a5 5 0 0 1-10 0c0-3 2-4 3-6 1 1 1 2 2 3z" fill="#ffd23f"/></g></svg>`;

const slot = (st, k, cls = '', extra = '') => `<div class="islot ${cls}" data-i="${k}" ${extra}>${st ? `<img src="${iconURL(st.id, st.tint)}"><span>${st.count > 1 ? st.count : ''}</span>` : ''}</div>`;
const outSlot = (o, k = '') => `<div class="islot st-out ${o ? 'ready' : ''}" data-res="${k}">${o ? `<img src="${iconURL(o[0])}"><span>${o[1] > 1 ? o[1] : ''}</span>` : ''}</div>`;

function gridHTML(ui, s) {
  const game = ui.game, inv = game.me.inv, n = s.n;
  const r = matchGrid(s.recipes, s.slots, n);
  s.result = r;
  if (r) s.ghost = null;
  const ghost = new Map();
  if (s.ghost) for (const [k, i] of layoutOf(s.ghost, n) ?? []) ghost.set(i, idsOf(k)[0]);
  // Ghost slots (a picked recipe you can't fully fill): red where you don't
  // have that item, plain where you do (counting what the grid already holds).
  const left = new Map();
  const haveCount = (id) => { if (!left.has(id)) left.set(id, inv.count(id)); return left.get(id); };
  const missing = new Set();
  for (const [i, id] of ghost) { if (s.slots[i]) continue; const n = haveCount(id); if (n > 0) left.set(id, n - 1); else missing.add(i); }
  const cells = s.slots.map((st, i) => (st || !ghost.has(i) ? slot(st, `c${i}`) : `<div class="islot st-ghost ${missing.has(i) ? 'st-miss' : 'st-have'}" data-i="c${i}" data-gid="${ghost.get(i)}"><img src="${iconURL(ghost.get(i))}"></div>`)).join('');
  // Grid contents count as owned for the book.
  const inGrid = new Map();
  for (const st of s.slots) if (st) inGrid.set(st.id, (inGrid.get(st.id) ?? 0) + st.count);
  const haveLog = LOGS.some((l) => inv.count(bi(l)) + (inGrid.get(bi(l)) ?? 0) > 0);
  const book = s.recipes.map((rec, i) => ({ rec, i, fits: !!layoutOf(rec, n), can: haveFor(inv, rec, inGrid) }))
    .filter(({ rec }) => !rec.log || inv.count(bi(rec.log)) + (inGrid.get(bi(rec.log)) ?? 0) > 0 || (!haveLog && rec.log === B.OAK_LOG))
    .filter(({ rec }) => !s.search || nameOf(rec.out[0]).toLowerCase().includes(s.search))
    .filter(({ fits }) => fits || !!s.search);   // the hand grid lists what fits; a search also finds 3x3 recipes (marked: they need a table)
  book.sort((a, b) => (b.can && b.fits) - (a.can && a.fits) || b.fits - a.fits || a.i - b.i);
  const btns = book.map(({ rec, i, fits, can }) => `<button class="st-rec ${can && fits ? 'can' : can ? 'big' : ''} ${fits ? '' : 'nofit'}" data-book="${i}"><img src="${iconURL(rec.out[0])}">${rec.out[1] > 1 ? `<b>${rec.out[1]}</b>` : ''}${fits ? '' : '<small>3x3</small>'}</button>`).join('');
  const title = n === 3 ? 'Crafting Table' : 'Crafting';
  const sub = n === 3 ? 'Arrange items in the grid, or pick a recipe below' : 'Bigger recipes (3x3) need a Crafting Table';
  return `<div class="inv-side st-panel st-gridpanel">
    <div class="panel-title small">${title}</div>
    <div class="st-sub">${sub}</div>
    <div class="st-row"><div class="st-grid n${n}">${cells}</div>${ARROW(r ? 1 : 0, 'g')}${outSlot(r?.out)}</div>
    <div class="st-name">${r ? esc(nameOf(r.out[0])) : s.ghost ? `Missing items for <b>${esc(nameOf(s.ghost.out[0]))}</b>` : '&nbsp;'}</div>
    <div class="st-booktop"><span>Recipe book</span><input class="input st-search" placeholder="Search" value="${esc(s.search ?? '')}"></div>
    <div class="st-book">${btns || '<div class="st-empty">No recipes match</div>'}</div>
    <div class="st-tip">Click a recipe to fill the grid · Shift-click to craft all you can</div>
  </div>`;
}

function furnaceHTML(ui, s) {
  const info = s.info ?? {};
  const camp = s.station === 'campfire';
  const cooking = info.prog > 0;
  if (s.station === 'brew') {
    const st = cooking ? `Brewing ${Math.round(info.prog * 100)}%` : !s.slots[1] ? 'Add a water bottle (bottom slot)' : s.slots[0] ? 'That ingredient does nothing' : 'Put an ingredient in the top slot';
    return `<div class="inv-side st-panel st-furnace">
    <div class="panel-title small">Brewing Stand</div>
    <div class="st-row">
      <div class="st-col">${slot(s.slots[0], 'c0', 'st-in')}${FLAME(info.burn ?? 0)}${slot(s.slots[1], 'c1', 'st-fuel')}</div>
      ${ARROW(info.prog ?? 0, 'f')}
      ${slot(s.slots[2], 'c2', 'st-out big')}
    </div>
    <div class="st-name">${st}</div>
    <div class="st-tip">Melon: Healing · Berries: Regeneration · Bone or raw meat: Strength · Coal: Fire Resistance · Carrot: Night Vision · Apple: Speed · Drumstick: Jump · Mushroom: Invisibility</div>
  </div>`;
  }
  const status = camp
    ? (cooking ? `Cooking ${Math.round(info.prog * 100)}%` : s.slots[0] ? 'Only raw food cooks here' : 'Put raw meat in the top slot')
    : info.burn > 0 ? (cooking ? `Smelting ${Math.round(info.prog * 100)}%` : 'Burning') : s.slots[0] ? 'Add fuel: coal, charcoal, logs or planks' : 'Put ore, raw food, sand or logs in the top slot';
  return `<div class="inv-side st-panel st-furnace ${camp ? 'camp' : ''}">
    <div class="panel-title small">${camp ? 'Campfire' : 'Furnace'}</div>
    <div class="st-row">
      <div class="st-col">${slot(s.slots[0], 'c0', 'st-in')}${FLAME(camp ? 1 : info.burn ?? 0)}${camp ? '' : slot(s.slots[1], 'c1', 'st-fuel')}</div>
      ${ARROW(info.prog ?? 0, 'f')}
      ${slot(s.slots[2], 'c2', 'st-out big')}
    </div>
    <div class="st-name">${status}</div>
    <div class="st-tip">${camp ? 'Cooks raw meat, drumsticks and dino meat · no fuel needed' : 'Raw iron/gold into ingots · raw food into cooked · sand into glass · logs into charcoal'}</div>
  </div>`;
}

function loomHTML(ui, s) {
  const res = loomResult(s);
  const [a, b] = s.slots;
  const pats = LOOM_PATTERNS.map((p) => `<button class="st-pat ${p.id === s.pat ? 'sel' : ''} ${p.test(a, b) ? 'can' : ''}" data-pat="${p.id}" title="${esc(p.hint)}"><img src="${iconURL(p.icon)}"><span>${esc(p.name)}</span></button>`).join('');
  const dyeRow = DYE_IDS.filter((id) => getItem(id)).filter((id, i, arr) => arr.findIndex((x) => DYES[x] === DYES[id]) === i)
    .map((id) => `<i title="${esc(nameOf(id))}"><img src="${iconURL(id)}"><img src="${iconURL(bi(B.FLUFF + DYES[id]))}"></i>`).join('');
  return `<div class="inv-side st-panel st-loom">
    <div class="panel-title small">Loom</div>
    <div class="st-row">
      <div class="st-col">${slot(a, 'c0', 'st-thread')}<em>thread</em>${slot(b, 'c1', 'st-dye')}<em>dye</em></div>
      <div class="st-pats">${pats}</div>
      ${ARROW(res ? 1 : 0, 'l')}${outSlot(res?.out)}
    </div>
    <div class="st-name">${res ? `${esc(nameOf(res.out[0]))}${res.out[1] > 1 ? ` x${res.out[1]}` : ''}` : 'Put Fluff or Spider Silk in the thread slot'}</div>
    <div class="st-dyes">${dyeRow}</div>
    <div class="st-tip">Dyes: flowers, cactus, fern, ice, mushroom, bone, coal</div>
  </div>`;
}

// ------------------------------------------------------------ actions

function giveBack(game, st) {
  if (!st) return;
  const left = game.me.inv.add(st.id, st.count, st.tint ? { tint: st.tint } : {});
  if (left) game.dropItem(game.me, st.id, left);
}

function consume(s, use = null) {
  for (let i = 0; i < s.slots.length; i++) {
    const st = s.slots[i];
    if (!st) continue;
    const n = use ? use[i] ?? 0 : 1;
    if (!n) continue;
    st.count -= n;
    if (st.count <= 0) s.slots[i] = null;
  }
}

// Click the result slot of a grid or the loom.
function takeResult(ui, s, shift) {
  const game = ui.game, inv = game.me.inv;
  const current = () => (s.station === 'loom' ? loomResult(s) : matchGrid(s.recipes, s.slots, s.n));
  const r = current();
  if (!r) return;
  const [id, n] = r.out;
  if (shift) {
    for (let k = 0; k < 64; k++) {
      const now = current();
      if (!now || now.out[0] !== id) break;
      consume(s, now.use);
      const left = inv.add(id, n);
      if (left) game.dropItem(game.me, id, left);
    }
  } else {
    const c = ui.cursor;
    if (c && (c.id !== id || c.count + n > stackSize(id))) { play('deny'); return; }
    consume(s, r.use);
    ui.cursor = c ? { ...c, count: c.count + n } : { id, count: n };
  }
  inv.touch();
  play('pop');
  game.hud.flashCraft?.(id);
}

// Recipe book click: fill the grid with one set (again = one more set).
function bookFill(ui, s, r, shift) {
  const game = ui.game, inv = game.me.inv;
  const lay = layoutOf(r, s.n);
  if (!lay) { play('deny'); game.hud.showTip?.(`<b>${esc(nameOf(r.out[0]))}</b> needs the 3x3 grid of a <b>Crafting Table</b>`, 3); return; }
  if (shift) {
    // Straight from the backpack: as many as you can make.
    for (const st of s.slots) giveBack(game, st);
    s.slots.fill(null);
    let made = 0;
    for (; made < 64 && haveFor(inv, r); made++) {
      for (const { ids, n } of needsOf(r)) { let left = n; for (const id of ids) { const k = Math.min(left, inv.count(id)); if (k) { inv.remove(id, k); left -= k; } } }
      const left = inv.add(r.out[0], r.out[1]);
      if (left) game.dropItem(game.me, r.out[0], left);
    }
    if (made) { play('pop'); s.ghost = null; } else { play('deny'); s.ghost = r; }
    return;
  }
  const same = matchGrid(s.recipes, s.slots, s.n) === r && lay.every(([, i]) => s.slots[i]);
  if (same) {
    // One more of each, if you have them and the stacks have room.
    const ok = lay.every(([, i]) => inv.count(s.slots[i].id) >= lay.filter(([, j]) => s.slots[j].id === s.slots[i].id).length && s.slots[i].count < stackSize(s.slots[i].id));
    if (!ok) { play('deny'); return; }
    for (const [, i] of lay) { inv.remove(s.slots[i].id, 1); s.slots[i].count++; }
    play('click');
    return;
  }
  for (const st of s.slots) giveBack(game, st);
  s.slots.fill(null);
  if (!haveFor(inv, r)) { s.ghost = r; play('deny'); return; }
  s.ghost = null;
  for (const [k, i] of lay) {
    const ids = idsOf(k);
    const id = ids.reduce((best, x) => (inv.count(x) > inv.count(best) ? x : best), ids[0]);
    inv.remove(id, 1);
    s.slots[i] = { id, count: 1 };
  }
  play('click');
}

// Furnace output (c2) and other take-only slots.
function takeOnly(ui, s, k, shift) {
  const i = Number(k.slice(1));
  const st = s.slots[i];
  if (!st) return;
  const inv = ui.game.me.inv;
  if (shift) { const left = inv.add(st.id, st.count); s.slots[i] = left ? { ...st, count: left } : null; }
  else if (!ui.cursor) { ui.cursor = st; s.slots[i] = null; }
  else if (ui.cursor.id === st.id) { const n = Math.min(st.count, stackSize(st.id) - ui.cursor.count); ui.cursor.count += n; st.count -= n; if (st.count <= 0) s.slots[i] = null; }
  else return;
  inv.touch();
  play('click');
  s.onChange?.();
}

// ------------------------------------------------------------ extend the InventoryUI

export function patchInventoryUI(ui) {
  if (!ui || ui._stations) return;
  ui._stations = true;
  injectCSS();
  const render = ui.render.bind(ui), onDown = ui.onDown.bind(ui), quickMove = ui.quickMove.bind(ui), hover = ui.hover.bind(ui);
  ui.render = function () {
    const s = this.side;
    if (!s?.station) return render();
    render();   // kind 'station' is unknown to the stock renderer: no side panel from it
    const html = s.station === 'grid' ? gridHTML(this, s) : s.station === 'loom' ? loomHTML(this, s) : furnaceHTML(this, s);
    const wrap = this.root.querySelector('.inv-wrap');
    wrap?.insertAdjacentHTML('afterbegin', html);
    const q = this.root.querySelector('.st-search');
    if (q && s.focusSearch) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  };
  ui.onDown = function (e) {
    const s = this.side;
    if (!s?.station) return onDown(e);
    if (e.target.closest('.st-search')) return;
    // Clicking anywhere else stops typing in the search, so E closes again.
    const q = this.root.querySelector('.st-search');
    if (q && document.activeElement === q) q.blur();
    e.preventDefault();
    s.focusSearch = false;
    const res = e.target.closest('[data-res]');
    if (res) { takeResult(this, s, e.shiftKey); this.render(); return; }
    const bk = e.target.closest('[data-book]');
    if (bk) { bookFill(this, s, s.recipes[Number(bk.dataset.book)], e.shiftKey); this.render(); return; }
    const pat = e.target.closest('[data-pat]');
    if (pat) { s.pat = pat.dataset.pat; play('click'); this.render(); return; }
    const cell = e.target.closest('[data-i]');
    if (cell && s.takeOnly?.includes(cell.dataset.i)) { takeOnly(this, s, cell.dataset.i, e.shiftKey); this.render(); return; }
    if (cell?.classList.contains('st-ghost') && !this.cursor) { s.ghost = null; this.render(); return; }
    return onDown(e);
  };
  ui.quickMove = function (k, st) {
    const s = this.side;
    const key = String(k);
    if (s?.station && !key.startsWith('c') && !key.startsWith('a') && s.quickTarget) {
      const t = s.quickTarget(st);
      if (t != null && t >= 0) {
        const cur = s.slots[t];
        if (!cur || (cur.id === st.id && cur.count < stackSize(st.id))) {
          const n = cur ? Math.min(st.count, stackSize(st.id) - cur.count) : st.count;
          s.slots[t] = cur ? { ...cur, count: cur.count + n } : { ...st, count: n };
          this.set(k, st.count - n > 0 ? { ...st, count: st.count - n } : null);
          s.onChange?.();
          return;
        }
      }
    }
    return quickMove(k, st);
  };
  ui.hover = function (e) {
    hover(e);
    const s = this.side;
    if (!s?.station) return;
    const t = this.root.querySelector('.inv-tooltip');
    if (!t || this.cursor) return;
    let text = '';
    const bk = e.target.closest('[data-book]');
    const res = e.target.closest('[data-res]');
    const gh = e.target.closest('[data-gid]');
    if (bk) {
      const r = s.recipes[Number(bk.dataset.book)];
      text = `${nameOf(r.out[0])}${r.out[1] > 1 ? ` x${r.out[1]}` : ''}  ·  ${needsOf(r).map(({ ids, n }) => `${n} ${ids.length > 1 && ids.every((id) => FLUFFS.includes(id)) ? 'Fluff (any)' : ids.map(nameOf).join(' / ')}`).join(', ')}${layoutOf(r, s.n) ? '' : '  ·  needs a Crafting Table'}`;
    } else if (res) {
      const o = s.station === 'loom' ? loomResult(s)?.out : s.result?.out;
      if (o) text = `${nameOf(o[0])}${o[1] > 1 ? ` x${o[1]}` : ''}  ·  click to take, shift-click for all`;
    } else if (gh) text = `Needs ${nameOf(gh.dataset.gid)}`;
    if (!text) return;
    t.textContent = text;
    t.classList.remove('hidden');
  };
  // Typing in the recipe search must not trigger game keys (E closes the screen).
  ui.root.addEventListener('keydown', (e) => {
    if (!e.target.matches?.('.st-search')) return;
    if (e.code === 'Enter' || e.code === 'Escape') { e.target.blur(); if (ui.side) ui.side.focusSearch = false; e.stopPropagation(); return; }
    e.stopPropagation();
  }, { signal: ui.ac?.signal });
  ui.root.addEventListener('input', (e) => {
    const s = ui.side;
    if (!s?.station || !e.target.matches('.st-search')) return;
    s.search = e.target.value.toLowerCase();
    s.focusSearch = true;
    ui.render();
  }, { signal: ui.ac?.signal });   // goes with the game's inventory screen
}

// ------------------------------------------------------------ opening

function openSide(game, side) {
  patchInventoryUI(game.invUI);
  play('click');
  game.input.unlock();
  game.ui = 'inv';
  game.hud.resume.classList.add('hidden');
  game.invUI.show({ kind: 'station', ...side });
}

// Personal crafting grid: n = 2 (inventory) or 3 (table at `at`).
export function openGrid(game, n, at = null) {
  const recipes = game.data.recipes ?? [];
  const side = {
    station: 'grid', n, at, recipes, slots: new Array(n * n).fill(null), ghost: null, search: '',
    onClose() { for (const st of side.slots) giveBack(game, st); side.slots.fill(null); },
  };
  openSide(game, side);
}

export function openLoom(game, at) {
  const side = {
    station: 'loom', at, slots: [null, null], pat: null,
    quickTarget: (st) => (isFluff(st) || st.id === 'silk' ? 0 : DYES[st.id] != null ? 1 : -1),
    onClose() { for (const st of side.slots) giveBack(game, st); side.slots.fill(null); },
  };
  openSide(game, side);
}

// Furnace / campfire view over shared slots. opts: { kind, slots, info, smelts(id), fuel(id), onChange, onClose }
export function openFurnaceUI(game, key, o) {
  const camp = o.kind === 'campfire';
  const side = {
    station: o.kind, key, at: key.split(',').map(Number), slots: o.slots, info: o.info, takeOnly: ['c2'],
    quickTarget: (st) => (o.smelts(st.id) ? 0 : !camp && o.fuel(st.id) ? 1 : -1),
    onChange: o.onChange, onClose: o.onClose,
  };
  openSide(game, side);
}

// Close a station screen when its block is gone or you walk away.
export function stationWatch(game) {
  const ui = game.invUI, s = ui?.side;
  if (!ui?.open || !s?.station || !s.at || game.ui !== 'inv') return;
  const p = game.me.body.pos, [x, y, z] = s.at;
  const want = { grid: B.CRAFTING, loom: SB.LOOM, furnace: B.FURNACE, campfire: SB.CAMPFIRE }[s.station];
  if ((want && game.world.get(x, y, z) !== want) || Math.hypot(p.x - x - 0.5, p.y - y, p.z - z - 0.5) > 7 || !game.me.alive) game.closeUI();
}

// ------------------------------------------------------------ css

function injectCSS() {
  if (document.getElementById('st-css')) return;
  const el = document.createElement('style');
  el.id = 'st-css';
  el.textContent = `
.st-panel { display: flex; flex-direction: column; align-items: center; gap: 8px; min-width: 300px; color: #fff; }
.st-panel .st-sub, .st-panel .st-tip { font: 600 12px Rubik, sans-serif; color: #b9b2ff; text-align: center; max-width: 330px; }
.st-panel .st-tip { color: #8f88d8; font-size: 11px; }
.st-row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 16px; background: rgba(12,8,38,.35); border: 2px solid rgba(120,110,255,.25); }
.st-grid { display: grid; gap: 5px; }
.st-grid.n2 { grid-template-columns: repeat(2, 46px); }
.st-grid.n3 { grid-template-columns: repeat(3, 46px); }
.st-arrow { width: 48px; height: 32px; flex: none; }
.st-flame { width: 32px; height: 32px; display: block; margin: 4px auto; }
.st-col { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.st-col em { font: 600 10px Rubik, sans-serif; color: #8f88d8; font-style: normal; margin-bottom: 4px; }
.islot.st-out { width: 58px; height: 58px; background: linear-gradient(#4a3fb0, #2e2580); box-shadow: inset 0 0 0 2px rgba(124,247,255,.25); }
.islot.st-out.ready, .st-furnace .islot.st-out:not(:empty) { box-shadow: inset 0 0 0 2px #ffd23f, 0 0 14px rgba(255,210,63,.45); }
.islot.st-out img { width: 40px; height: 40px; }
.islot.st-ghost img { opacity: .32; filter: grayscale(.4); }
.islot.st-ghost { background: linear-gradient(#5a2a50, #3a1c46); }
.st-name { font: 400 16px 'Lilita One', sans-serif; letter-spacing: .3px; min-height: 20px; text-align: center; -webkit-text-stroke: 3px #0c0826; paint-order: stroke fill; }
.st-name b { color: #ffd23f; font-weight: 400; }
.st-booktop { display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 8px; font: 400 15px 'Lilita One', sans-serif; }
.islot.st-ghost.st-miss { background: rgba(232, 52, 63, 0.38) !important; border-color: #ff5a5a !important; box-shadow: inset 0 0 0 2px rgba(255, 90, 90, 0.55); }
.islot.st-ghost.st-have { background: rgba(80, 200, 120, 0.22) !important; border-color: #6fe08a !important; }
.st-booktop .st-search { width: 150px; padding: 4px 10px; font-size: 13px; height: 28px; }
.st-book { display: grid; grid-template-columns: repeat(7, 42px); gap: 5px; max-height: 236px; overflow-y: auto; padding: 4px; border-radius: 12px; background: rgba(12,8,38,.3); }
.st-rec { position: relative; width: 42px; height: 42px; border-radius: 9px; border: 2px solid #0c0826; background: linear-gradient(#3a3160, #241c46); display: grid; place-items: center; cursor: pointer; padding: 0; opacity: .55; }
.st-rec.can { background: linear-gradient(#3f8a3f, #276227); opacity: 1; }
.st-rec.big { background: linear-gradient(#7a6a2a, #4e4216); opacity: .9; }
.st-rec:hover { border-color: #7cf7ff; opacity: 1; }
.st-rec img { width: 30px; height: 30px; pointer-events: none; }
.st-rec b { position: absolute; right: 2px; bottom: -1px; font: 400 12px 'Lilita One'; color: #fff; -webkit-text-stroke: 3px #0c0826; paint-order: stroke fill; pointer-events: none; }
.st-rec small { position: absolute; left: 1px; top: 0; font: 700 8px Rubik, sans-serif; color: #ffd23f; pointer-events: none; }
.st-empty { grid-column: 1 / -1; font: 600 12px Rubik; color: #8f88d8; padding: 10px; text-align: center; }
.st-pats { display: flex; flex-direction: column; gap: 4px; }
.st-pat { display: flex; align-items: center; gap: 6px; width: 150px; padding: 3px 8px 3px 4px; border-radius: 9px; border: 2px solid #0c0826; background: linear-gradient(#3a3160, #241c46); color: #b9b2ff; font: 600 12px Rubik, sans-serif; cursor: pointer; text-align: left; }
.st-pat img { width: 24px; height: 24px; pointer-events: none; }
.st-pat span { pointer-events: none; }
.st-pat.can { color: #fff; background: linear-gradient(#3f6a8a, #274a62); }
.st-pat.sel { border-color: #ffd23f; box-shadow: 0 0 0 2px rgba(255,210,63,.35); }
.st-dyes { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; max-width: 330px; }
.st-dyes i { display: flex; align-items: center; gap: 1px; padding: 2px 4px; border-radius: 8px; background: rgba(12,8,38,.4); }
.st-dyes img { width: 18px; height: 18px; }
`;
  document.head.appendChild(el);
}
