// CUSTOM GAMES screen (opened from the hub): play the example games, your own
// games (kept in this browser), make a new one, import / export .json files,
// host a game online for friends or join one with a room code.
//
// Everything about the games themselves lives in modes/custom.js; this file is
// only the menu around them.
import { ICON } from '../ui/icons.js';
import { play } from '../engine/audio.js';
import { BLOCKS } from '../engine/world/blocks.js';
import { getAtlas } from '../engine/world/textures.js';
import { getProfile } from '../profile.js';
import { HUB_ICON as I } from './hubicons.js';
import {
  BASES, TEMPLATES, blankDef, decodeWorldFor, deleteGame, exportGame, gameFileText, listGames, parseGameFile, putGame,
} from '../modes/custom.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const newId = () => `g${Date.now().toString(36)}${Math.floor(Math.random() * 1e8).toString(36)}`;

// Small drawn icons for this screen (same outlined style as the rest of the UI).
const svg = (body) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const S = 'stroke="#0c0826" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const CI = {
  plus: svg(`<path d="M12 4v16M4 12h16" stroke="#0c0826" stroke-width="6" stroke-linecap="round"/><path d="M12 4v16M4 12h16" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>`),
  upload: svg(`<path ${S} fill="#ffffff" d="M4 15v4.5h16V15"/><path ${S} fill="#7cf7ff" d="M12 3.5l5 5.5h-3v5.5h-4V9H7z"/>`),
  download: svg(`<path ${S} fill="#ffffff" d="M4 15v4.5h16V15"/><path ${S} fill="#ffd23f" d="M12 15.5l5-5.5h-3V4.5h-4V10H7z"/>`),
  pencil: svg(`<path ${S} fill="#ffd23f" d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/><path ${S} fill="#ff8fb0" d="M16 4.5l3.5 3.5 1.2-1.2a1.5 1.5 0 0 0 0-2.1l-1.4-1.4a1.5 1.5 0 0 0-2.1 0z"/>`),
  trash: svg(`<path ${S} fill="#ffffff" d="M6 7.5h12l-1 13H7z"/><path ${S} fill="#ff6b5a" d="M4.5 7.5h15M9.5 7.5V4.5h5v3"/>`),
  dup: svg(`<rect x="8" y="8" width="12" height="12" rx="2" fill="#ffffff" ${S}/><path ${S} fill="#b49aff" d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>`),
  back: svg(`<path d="M15 5l-7 7 7 7" fill="none" stroke="#0c0826" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 5l-7 7 7 7" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`),
  globe: I.globe, users: I.users, play: I.play, key: I.key, cube: I.cube,
  block: svg(`<path ${S} fill="#ff9a3f" d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path ${S} fill="#ffc06b" d="M12 3l8 4.5-8 4.5-8-4.5z"/><path ${S} fill="none" d="M12 12v9"/><path d="M9 14.5l-1.6 1 1.6 1M12.5 13.5l1.6 1-1.6 1" stroke="#0c0826" stroke-width="1.4" fill="none"/>`),
};

// ------------------------------------------------------------ map thumbnails

// A top-down picture of a game's world: the colour of the highest block in
// every column, lit by its height. Cached per game version.
const thumbCache = new Map();
let colorOf = null;
function blockColors() {
  if (colorOf) return colorOf;
  colorOf = new Array(BLOCKS.length).fill(null);
  let atlas = null;
  try { atlas = getAtlas(); } catch { atlas = null; }
  for (let id = 1; id < BLOCKS.length; id++) {
    const b = BLOCKS[id];
    if (!b || !b.tiles || b.render === 'none') continue;
    const t = typeof b.tiles === 'string' ? b.tiles : b.tiles.top ?? b.tiles.all ?? b.tiles.side ?? Object.values(b.tiles)[0];
    let c = [150, 150, 160];
    try { if (atlas && t) c = atlas.avg(t).map((v) => Math.round(v)); } catch { /* tile still painting */ }
    colorOf[id] = c;
  }
  return colorOf;
}

export function mapThumb(def, px = 128, aspect = 1) {
  const key = `${def.id}:${def.updated}:${px}:${aspect}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  let url = '';
  try {
    const [sx, sy, sz] = def.size;
    const data = decodeWorldFor(def);
    const cols = blockColors();
    const cv = document.createElement('canvas');
    cv.width = sx; cv.height = sz;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(sx, sz);
    const heights = new Int16Array(sx * sz).fill(-1);
    const layer = sx * sz;
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      for (let y = sy - 1; y >= 0; y--) {
        const id = data[y * layer + z * sx + x];
        if (id && cols[id] && BLOCKS[id]?.render !== 'cross') { heights[z * sx + x] = y; break; }
        if (id && cols[id] && y > 0 && !data[(y - 1) * layer + z * sx + x]) { heights[z * sx + x] = y; break; }
      }
    }
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      const i = z * sx + x, h = heights[i], o = i * 4;
      if (h < 0) {
        // Empty sky: a soft checker of night blue so islands stand out.
        const v = ((x >> 3) + (z >> 3)) & 1 ? 34 : 40;
        img.data[o] = v * 0.7; img.data[o + 1] = v * 0.6; img.data[o + 2] = v * 1.9; img.data[o + 3] = 255;
        continue;
      }
      const id = data[h * layer + i];
      const c = cols[id] ?? [150, 150, 160];
      const west = x > 0 ? heights[i - 1] : h, north = z > 0 ? heights[i - sx] : h;
      const relief = (h - Math.max(west, north)) * 0.09 + (h - Math.min(west, north) < 0 ? -0.08 : 0);
      const lit = Math.max(0.55, Math.min(1.35, 0.72 + h / sy * 0.55 + relief));
      img.data[o] = Math.min(255, c[0] * lit); img.data[o + 1] = Math.min(255, c[1] * lit); img.data[o + 2] = Math.min(255, c[2] * lit); img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // Frame what was built (sky maps are mostly empty), with a margin.
    let x0 = sx, x1 = -1, z0 = sz, z1 = -1;
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) if (heights[z * sx + x] >= 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (x1 < 0) { x0 = 0; x1 = sx - 1; z0 = 0; z1 = sz - 1; }
    let w = x1 - x0 + 9, h = z1 - z0 + 9;
    if (w / h < aspect) w = h * aspect; else h = w / aspect;
    w = Math.min(w, sx); h = Math.min(h, sz);
    if (w / h < aspect) h = w / aspect; else w = h * aspect;
    const cx = (x0 + x1 + 1) / 2, cz = (z0 + z1 + 1) / 2;
    const sx0 = Math.max(0, Math.min(sx - w, cx - w / 2)), sz0 = Math.max(0, Math.min(sz - h, cz - h / 2));
    const out = document.createElement('canvas');
    out.width = px; out.height = Math.round(px / aspect);
    const o2 = out.getContext('2d');
    o2.imageSmoothingEnabled = false;
    o2.drawImage(cv, sx0, sz0, w, h, 0, 0, out.width, out.height);
    url = out.toDataURL('image/png');
  } catch (e) { console.warn('[custom games] thumbnail', e); }
  thumbCache.set(key, url);
  return url;
}

// ------------------------------------------------------------ the screen

const S0 = { view: 'list', sel: null, games: [], confirm: null, base: 'flat', name: '' };
let state = { ...S0 };
let listening = false;

function fmtDate(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) return `today ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function allEntries() {
  const tpl = TEMPLATES.map((t) => ({ kind: 'tpl', id: t.id, t, color: t.color }));
  const mine = state.games.map((g) => ({ kind: 'mine', id: g.id, def: g }));
  return { tpl, mine };
}
const defOf = (e) => (e.kind === 'tpl' ? e.t.make() : e.def);
function findEntry(id) {
  const { tpl, mine } = allEntries();
  return [...tpl, ...mine].find((e) => e.id === id) ?? null;
}

function chips(def) {
  const s = def.settings ?? {};
  const n = Object.keys(def.scripts ?? {}).length;
  const out = [
    `<span class="cgh-chip">${CI.block}${n} command block${n === 1 ? '' : 's'}</span>`,
    `<span class="cgh-chip">${CI.users}up to ${s.maxPlayers ?? 8}</span>`,
  ];
  if (s.pvp) out.push('<span class="cgh-chip red">PvP</span>');
  if (s.build) out.push('<span class="cgh-chip green">Building</span>');
  if (s.respawn === -1) out.push('<span class="cgh-chip">One life</span>');
  return out.join('');
}

function cardHTML(e) {
  const def = defOf(e);
  const sel = state.sel === e.id;
  const sub = e.kind === 'tpl' ? 'Example game' : `Edited ${fmtDate(def.updated)}`;
  return `<button class="cgh-card ${sel ? 'on' : ''} ${e.kind}" data-sel="${esc(e.id)}" style="--c:${e.color ?? '#7a5cff'}">
    <span class="cgh-thumb"><img alt="" src="${mapThumb(def, 96)}"></span>
    <span class="cgh-ctext"><b>${esc(def.name)}</b><small>${esc(sub)}</small></span>
    ${e.kind === 'tpl' ? '<i class="cgh-tag">EXAMPLE</i>' : ''}
  </button>`;
}

function listHTML() {
  const { tpl, mine } = allEntries();
  return `<div class="cgh-sec">Examples <small>ready to play, or copy one to change it</small></div>
    <div class="cgh-cards">${tpl.map(cardHTML).join('')}</div>
    <div class="cgh-sec">My games <small>${mine.length ? `${mine.length} saved in this browser` : 'saved in this browser'}</small></div>
    <div class="cgh-cards">${mine.length ? mine.map(cardHTML).join('') : `<div class="cgh-empty">${CI.cube}<span>No games yet. Press <b>CREATE NEW</b> to build one, or <b>IMPORT</b> a .json game file a friend sent you.</span></div>`}</div>`;
}

function detailHTML() {
  const e = state.sel ? findEntry(state.sel) : null;
  if (!e) {
    return `<div class="cgh-hello">
      <div class="cgh-hello-art">${CI.block}</div>
      <div class="panel-title small">Make it. Play it. Share it.</div>
      <p>A custom game is a world plus <b>command blocks</b>: little programs you write that run the game. Show titles, give items, open doors, keep score, pick a winner.</p>
      <ol><li><b>Create</b> a game and build its world with every block.</li><li>Place a <b>Command Block</b> and right-click it to write its code.</li><li>Press <kbd>G</kbd> and <b>TEST</b> it, then <b>host it online</b> or <b>export</b> the file.</li></ol>
      <p class="cgh-dim">Pick a game on the left to see more.</p>
    </div>`;
  }
  const def = defOf(e);
  const mine = e.kind === 'mine';
  const scripts = Object.values(def.scripts ?? {});
  const confirm = state.confirm === e.id;
  return `<div class="cgh-detail" style="--c:${e.color ?? '#7a5cff'}">
    <div class="cgh-big"><img alt="Map of ${esc(def.name)}" src="${mapThumb(def, 320, 2)}"><span class="cgh-big-tag">${mine ? 'MY GAME' : 'EXAMPLE'}</span></div>
    <div class="cgh-dtitle">${esc(def.name)}</div>
    <div class="cgh-by">${def.author ? `by <b>${esc(def.author)}</b>` : 'by you'}${mine ? ` · edited ${fmtDate(def.updated)}` : ''}</div>
    <p class="cgh-desc">${esc(def.desc) || '<i>No description yet. Add one in the game menu (G) while editing.</i>'}</p>
    <div class="cgh-chips">${chips(def)}</div>
    ${scripts.length ? `<div class="cgh-scripts">${scripts.slice(0, 6).map((s) => `<span><i class="cgh-cbdot"></i>${esc(s.name)}</span>`).join('')}${scripts.length > 6 ? `<span>+${scripts.length - 6} more</span>` : ''}</div>` : ''}
    <div class="cgh-acts">
      <button class="btn btn-green cgh-play" data-go="solo">${CI.play}PLAY SOLO</button>
      <div class="cgh-row2">
        <button class="btn btn-blue" data-go="host" title="Opens a private room: friends join with its code">${CI.key}HOST ONLINE</button>
        <button class="btn btn-purple" data-go="quick" title="Opens a public room anyone in Custom Games can join">${CI.globe}PLAY ONLINE</button>
      </div>
      <div class="cgh-row3">
        ${mine
          ? `<button class="btn btn-yellow" data-go="edit">${CI.pencil}EDIT</button>
             <button class="btn btn-wood" data-go="edithost" title="Build together: friends join your editing room with its code">${CI.users}EDIT TOGETHER</button>`
          : `<button class="btn btn-yellow" data-go="copy" title="Saves a copy in My Games and opens it for editing">${CI.pencil}EDIT A COPY</button>`}
      </div>
      <div class="cgh-tools">
        <button class="cgh-tool" data-go="export">${CI.download}Export file</button>
        <button class="cgh-tool" data-go="send">${CI.download}Send to a player</button>
        ${mine ? `<button class="cgh-tool" data-go="dup">${CI.dup}Duplicate</button>
        <button class="cgh-tool danger ${confirm ? 'sure' : ''}" data-go="delete">${CI.trash}${confirm ? 'Click again to delete' : 'Delete'}</button>` : ''}
      </div>
    </div>
  </div>`;
}

function createHTML() {
  const tiles = BASES.map((b) => {
    const def = baseDef(b.id);
    return `<button class="cgh-base ${state.base === b.id ? 'on' : ''}" data-base="${b.id}"><img alt="" src="${mapThumb(def, 192, 1.6)}"><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></button>`;
  }).join('');
  const tpls = TEMPLATES.map((t) => `<button class="cgh-base tpl" data-copy="${t.id}" style="--c:${t.color}"><img alt="" src="${mapThumb(t.make(), 192, 1.6)}"><b>${esc(t.name)}</b><small>Start from this example</small></button>`).join('');
  return `<div class="cgh-create">
    <div class="cgh-ctop"><button class="cgh-back" data-back>${CI.back}<span>Back</span></button><div class="panel-title small left">Create a new game</div></div>
    <div class="cgh-namerow">
      <label class="cgh-field"><span class="field-label">Name</span><input class="input cgh-name" maxlength="40" spellcheck="false" placeholder="My Awesome Game" value="${esc(state.name)}"></label>
      <button class="btn btn-green btn-big" data-create>${CI.pencil}CREATE &amp; BUILD</button>
    </div>
    <div class="cgh-sec">Start with <small>you can change everything later; it saves itself while you build</small></div>
    <div class="cgh-bases">${tiles}</div>
    <div class="cgh-sec">Or copy an example <small>its world and its command blocks, ready to change</small></div>
    <div class="cgh-bases">${tpls}</div>
  </div>`;
}

const baseCache = new Map();
function baseDef(id) {
  if (!baseCache.has(id)) { const d = blankDef('', id); d.id = `base-${id}`; d.updated = 0; baseCache.set(id, d); }
  return baseCache.get(id);
}

function render(hub, el) {
  const body = el.querySelector('.cgh-body');
  if (state.view === 'create') {
    body.innerHTML = createHTML();
    body.classList.add('creating');
    setTimeout(() => body.querySelector('.cgh-name')?.focus(), 30);
    return;
  }
  body.classList.remove('creating');
  const listEl = body.querySelector('.cgh-list');
  const keep = listEl?.scrollTop ?? 0;
  body.innerHTML = `<div class="cgh-list">${listHTML()}</div><div class="cgh-side">${detailHTML()}</div>`;
  body.querySelector('.cgh-list').scrollTop = keep;
}

async function refresh(hub, el) {
  state.games = await listGames();
  if (state.sel && !findEntry(state.sel)) state.sel = null;
  if (el.isConnected) render(hub, el);
}

function start(hub, def, net, edit = false) {
  play('go');
  hub.closeModal();
  const opts = { net, save: def, difficulty: hub.difficulty?.() ?? 'normal' };
  if (edit) opts.edit = true;
  hub.start('custom', opts);
}

async function saveCopy(src, name) {
  const def = JSON.parse(JSON.stringify(src));
  def.id = newId();
  def.name = (name || `${src.name} (copy)`).slice(0, 40);
  def.author = getProfile().name ?? '';
  def.created = def.updated = Date.now();
  delete def.template;
  await putGame(def);
  return def;
}

function pickFile(hub, el) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.addEventListener('change', async () => {
    const f = inp.files?.[0];
    inp.remove();
    if (!f) return;
    if (f.size > 12e6) { play('deny'); hub.toast('That file is too big to be a game'); return; }
    try {
      const def = parseGameFile(await f.text());
      // Same name as one you have: keep both, tell them apart.
      const names = new Set(state.games.map((g) => g.name));
      if (names.has(def.name)) { let k = 2; while (names.has(`${def.name} (${k})`)) k++; def.name = `${def.name} (${k})`.slice(0, 40); }
      await putGame(def);
      state.sel = def.id;
      state.view = 'list';
      play('ding');
      hub.toast(`Imported <b>${esc(def.name)}</b> into My Games`);
      await refresh(hub, el);
    } catch (e) {
      play('deny');
      hub.toast(esc(e.message || 'That file could not be read'));
    }
  }, { once: true });
  inp.click();
}

export async function importGameText(text) {
  const def = parseGameFile(text);
  await putGame(def);
  return def;
}

export function openCustomGames(hub, o = {}) {
  if (!listening) {
    listening = true;
    // Back here after editing (with that game picked).
    window.addEventListener('bp:custom-closed', (e) => {
      if (!e.detail?.edit) return;
      setTimeout(() => openCustomGames(hub, { select: e.detail.id }), 80);
    });
  }
  state.view = 'list';
  state.confirm = null;
  if (o.select) state.sel = o.select;
  hub.modal(`<div class="cgh-head">
      <div class="cgh-logo">${CI.block}</div>
      <div class="cgh-titles"><div class="panel-title left">Custom Games</div><div class="cgh-tagline">Play games built with command blocks, or make your own</div></div>
      <button class="icon-btn cgh-x" data-close title="Close">${ICON.close}</button>
    </div>
    <div class="cgh-bar">
      <button class="btn btn-green" data-top="create">${CI.plus}CREATE NEW</button>
      <button class="btn btn-blue" data-top="import">${CI.upload}IMPORT</button>
      <div class="cgh-join"><span>Friend's room</span><input class="input code-input cgh-code" maxlength="5" placeholder="CODE" spellcheck="false" aria-label="Room code"><button class="btn btn-yellow" data-top="join">JOIN</button></div>
    </div>
    <div class="cgh-body"><div class="cgh-list"></div><div class="cgh-side"></div></div>`, (el) => {
    el.classList.add('cgh');
    el.parentElement?.classList.add('cgh-modal');
    const prevClose = hub.onModalClose;
    hub.onModalClose = () => { el.parentElement?.classList.remove('cgh-modal'); prevClose?.(); };
    render(hub, el);
    refresh(hub, el);
    const code = el.querySelector('.cgh-code');
    code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    el.addEventListener('keydown', (e) => {
      if (e.target === code && e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-top="join"]').click(); }
      if (e.target.classList?.contains('cgh-name') && e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-create]')?.click(); }
      if (e.key !== 'Escape') e.stopPropagation();
    });
    el.addEventListener('input', (e) => { if (e.target.classList.contains('cgh-name')) state.name = e.target.value; });
    el.addEventListener('click', async (e) => {
      const t = e.target;
      const top = t.closest('[data-top]');
      if (top) {
        const k = top.dataset.top;
        if (k === 'create') { play('click'); state.view = 'create'; state.name = ''; render(hub, el); }
        else if (k === 'import') { play('click'); pickFile(hub, el); }
        else if (k === 'join') {
          const c = code.value.trim().toUpperCase();
          if (!/^[A-Z]{5}$/.test(c)) { play('deny'); hub.toast('Room codes are 5 letters'); code.focus(); return; }
          play('go');
          hub.closeModal();
          hub.start('custom', { net: 'join', code: c, difficulty: hub.difficulty?.() ?? 'normal' });
        }
        return;
      }
      const sel = t.closest('[data-sel]');
      if (sel) {
        play('click');
        state.sel = sel.dataset.sel;
        state.confirm = null;
        render(hub, el);
        return;
      }
      if (t.closest('[data-back]')) { play('click'); state.view = 'list'; render(hub, el); return; }
      const base = t.closest('[data-base]');
      if (base) { play('click'); state.base = base.dataset.base; el.querySelectorAll('[data-base]').forEach((b) => b.classList.toggle('on', b === base)); return; }
      const copyTpl = t.closest('[data-copy]');
      if (copyTpl) {
        const tp = TEMPLATES.find((x) => x.id === copyTpl.dataset.copy);
        if (!tp) return;
        const def = await saveCopy(tp.make(), state.name.trim() || `My ${tp.name}`);
        start(hub, def, 'offline', true);
        return;
      }
      if (t.closest('[data-create]')) {
        const name = (el.querySelector('.cgh-name')?.value ?? '').trim() || 'My Game';
        const def = blankDef(name, state.base, getProfile().name ?? '');
        try { await putGame(def); } catch (err) { console.warn(err); hub.toast('Could not save here (storage is blocked). Your game still opens.'); }
        start(hub, def, 'offline', true);
        return;
      }
      const go = t.closest('[data-go]');
      if (!go) return;
      const entry = state.sel ? findEntry(state.sel) : null;
      if (!entry) return;
      const def = defOf(entry);
      const k = go.dataset.go;
      if (k === 'solo') start(hub, def, 'offline');
      else if (k === 'host') start(hub, def, 'host');
      else if (k === 'quick') start(hub, def, 'quick');
      else if (k === 'edit') start(hub, def, 'offline', true);
      else if (k === 'edithost') start(hub, def, 'host', true);
      else if (k === 'copy') { const c = await saveCopy(def, `My ${def.name}`); start(hub, c, 'offline', true); }
      else if (k === 'send') {
        // Send to any player name; it waits until you are both online.
        const to = await askPlayer(def.name);
        if (!to) return;
        hub.toast(`Looking for <b class="no-tr">${esc(to)}</b>...`);
        const F = await import('../net/friends.js');
        const r = await F.sendMail(to, { kind: 'game', title: def.name, data: gameFileText(def) });
        if (r.ok && r.now) { play('ding'); hub.toast(`Sent <b>${esc(def.name)}</b> to <b class="no-tr">${esc(to)}</b>`); }
        else if (r.ok) { play('pop'); hub.toast(`<b class="no-tr">${esc(to)}</b> is offline. <b>${esc(def.name)}</b> will be delivered the next time you are both online.`); }
        else { play('deny'); hub.toast(esc(r.why)); }
      }
      else if (k === 'export') { play('click'); exportGame(def); hub.toast(`Saved <b>${esc(def.name)}</b> as a .json file`); }
      else if (k === 'dup') { play('pop'); const c = await saveCopy(def); state.sel = c.id; await refresh(hub, el); hub.toast('Duplicated'); }
      else if (k === 'delete') {
        if (state.confirm !== entry.id) { play('click'); state.confirm = entry.id; render(hub, el); return; }
        play('deny');
        await deleteGame(entry.id);
        state.sel = null; state.confirm = null;
        hub.toast(`Deleted <b>${esc(def.name)}</b>`);
        await refresh(hub, el);
      }
    });
  });
}

// Our own "send to which player?" window (instead of the browser's prompt box).
// Friends are listed as one-click picks; any name or Name#1234 can be typed.
async function askPlayer(title) {
  const F = await import('../net/friends.js');
  const friends = F.friends();
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'send-ask';
    wrap.innerHTML = `<div class="send-card panel">
      <div class="panel-title">Send to a player</div>
      <p class="modal-small">Sending <b class="no-tr">${esc(title)}</b>. They get it the next time you are both online.</p>
      <input class="send-input" maxlength="40" placeholder="Player name or Name#1234" spellcheck="false" autocomplete="off">
      <div class="send-err"></div>
      ${friends.length ? `<div class="send-label">FRIENDS</div><div class="send-friends">${friends.map((f) => `<button class="send-friend" data-to="${esc(f.tag ? `${f.name}#${f.tag}` : f.name)}"><b class="no-tr">${esc(f.name)}</b>${f.tag ? `<i>#${esc(f.tag)}</i>` : ''}</button>`).join('')}</div>` : ''}
      <div class="send-btns"><button class="btn btn-blue" data-send="no">CANCEL</button><button class="btn btn-green" data-send="yes">SEND</button></div>
    </div>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector('.send-input');
    const done = (v) => { wrap.remove(); resolve(v); };
    const go = () => {
      const v = input.value.trim();
      if (!v) { play('deny'); wrap.querySelector('.send-err').textContent = 'Type a player name'; input.focus(); return; }
      done(v);
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) { done(null); return; }
      const f = e.target.closest('[data-to]');
      if (f) { play('click'); input.value = f.dataset.to; wrap.querySelectorAll('.send-friend').forEach((x) => x.classList.toggle('on', x === f)); return; }
      const b = e.target.closest('[data-send]');
      if (b) { play('click'); if (b.dataset.send === 'yes') go(); else done(null); }
    });
    wrap.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') go();
      else if (e.key === 'Escape') done(null);
    });
    setTimeout(() => input.focus(), 30);
  });
}
