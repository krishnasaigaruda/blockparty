// Wardrobe panel: tabs for body, face, hair, top, bottom, shoes and extras.
// Every color has preset swatches plus a custom color picker; the 3D
// character on the island updates live while you pick.
import { ICON } from '../ui/icons.js';
import { play } from '../engine/audio.js';
import { COLOR_FIELDS, LOOK_OPTIONS, resolveLook } from '../engine/render/models.js';
import { getProfile, save } from '../profile.js';
import { CATEGORIES, RARITY } from '../cosmetics/catalog.js';

const TABS = [
  { id: 'body', label: 'Body', fields: [['skin', 'Skin tone'], ['color', 'Favorite color (your shirt)']] },
  { id: 'face', label: 'Face', fields: [['eyeStyle', 'Eyes'], ['eyes', 'Eye color'], ['brows', 'Eyebrows'], ['mouth', 'Mouth'], ['beard', 'Facial hair'], ['blush', 'Blush'], ['freckles', 'Freckles']] },
  { id: 'hair', label: 'Hair', fields: [['hairStyle', 'Hair style'], ['hair', 'Hair color'], ['highlight', 'Highlights'], ['cap', 'Cap color (Cap style)']] },
  { id: 'top', label: 'Top', fields: [['shirt', 'Top'], ['pattern', 'Pattern'], ['accent', 'Accent color'], ['color', 'Top color']] },
  { id: 'bottom', label: 'Bottom', fields: [['pantsStyle', 'Bottoms'], ['pants', 'Color']] },
  { id: 'shoes', label: 'Shoes', fields: [['shoeStyle', 'Shoes'], ['shoes', 'Color']] },
  { id: 'extras', label: 'Extras', fields: [['gloves', 'Gloves'], ['wristband', 'Wristband'], ['belt', 'Belt'], ['necklace', 'Necklace']] },
  { id: 'gear', label: 'Accessories', gear: true },
];
// Accessory slots: [shop category, equipped key, label].
const GEAR = [['hats', 'hat', 'Hat'], ['faces', 'face', 'Glasses'], ['backs', 'back', 'Back'], ['shoulders', 'shoulder', 'Shoulders'], ['hands', 'hands', 'Hands'], ['boots', 'boots', 'Boots'], ['capes', 'cape', 'Cape']];

function gearRows() {
  const p = getProfile();
  return GEAR.map(([cat, slot, label]) => {
    const list = CATEGORIES[cat] ?? [];
    const owned = list.filter((it) => it.id === 'none' || p.owned[cat]?.includes(it.id));
    const cur = p.equipped[slot] ?? 'none';
    const chips = owned.map((it) => `<button class="chip ${cur === it.id ? 'active' : ''}" data-gear="${slot}" data-v="${it.id}" style="${it.id !== 'none' ? `box-shadow:inset 0 -3px 0 ${(RARITY[it.rarity] ?? RARITY.common).color}` : ''}">${it.id === 'none' ? 'None' : it.name}</button>`).join('');
    const more = list.length - owned.length;
    return `<div class="wr-row"><span class="field-label">${label}</span><div class="wr-choices">${chips}${more > 0 ? `<button class="chip" data-gearshop="${cat}">+${more} in Shop</button>` : ''}</div></div>`;
  }).join('');
}

const NAMES = {
  short: 'Short', fringe: 'Fringe', side: 'Side part', long: 'Long', cap: 'Cap', spiky: 'Spiky', buzz: 'Buzz cut', mohawk: 'Mohawk',
  ponytail: 'Ponytail', bun: 'Bun', curly: 'Curly', afro: 'Afro', bald: 'Bald', emo: 'Emo', pigtails: 'Pigtails', bob: 'Bob', quiff: 'Quiff',
  hoodie: 'Hoodie', tee: 'T-shirt', jacket: 'Jacket', tank: 'Tank top', sweater: 'Sweater', polo: 'Polo', overalls: 'Overalls',
  plain: 'Plain', stripes: 'Stripes', star: 'Star', heart: 'Heart', lightning: 'Lightning', number: 'Number', checker: 'Checker', flame: 'Flames',
  jeans: 'Jeans', shorts: 'Shorts', skirt: 'Skirt', cargo: 'Cargo', joggers: 'Joggers',
  sneakers: 'Sneakers', boots: 'Boots', hightops: 'High-tops', sandals: 'Sandals',
  round: 'Round', big: 'Big', sleepy: 'Sleepy', happy: 'Happy ^^', angry: 'Angry', wink: 'Wink', sparkle: 'Sparkle',
  thin: 'Thin', thick: 'Thick', none: 'None', layered: 'Layered',
  smile: 'Smile', grin: 'Grin', open: 'Open', flat: 'Flat', tongue: 'Tongue', smirk: 'Smirk', braces: 'Braces',
  stubble: 'Stubble', mustache: 'Mustache', goatee: 'Goatee', full: 'Full beard', on: 'On', off: 'Off',
};

let tab = 'body';
let pending = null;   // throttled live preview while dragging a color picker

function currentLook() {
  const p = getProfile();
  return resolveLook(p.name, p.look ?? {});
}

function row(key, label, L) {
  const opts = LOOK_OPTIONS[key];
  const cur = L[key];
  const isColor = COLOR_FIELDS.has(key);
  const items = opts.map((v) => {
    if (v.startsWith('#')) return `<button class="swatch ${cur === v ? 'on' : ''}" data-look="${key}" data-v="${v}" style="background:${v}" title="${v}"></button>`;
    return `<button class="chip ${cur === v ? 'active' : ''}" data-look="${key}" data-v="${v}">${NAMES[v] ?? v}</button>`;
  }).join('');
  const custom = isColor && typeof cur === 'string' && cur.startsWith('#') && !opts.includes(cur);
  const picker = isColor ? `<label class="wr-pick ${custom ? 'on' : ''}" title="Pick any color" style="--c:${cur?.startsWith?.('#') ? cur : '#ffffff'}"><input type="color" data-pick="${key}" value="${cur?.startsWith?.('#') ? cur : '#ffffff'}"><span>+</span></label>` : '';
  return `<div class="wr-row"><span class="field-label">${label}</span><div class="wr-choices">${items}${picker}</div></div>`;
}

export function renderWardrobe(hub) {
  const L = currentLook();
  const t = TABS.find((x) => x.id === tab) ?? TABS[0];
  const p = getProfile();
  const outfitNote = p.equipped?.skin && p.equipped.skin !== 'default'
    ? '<div class="wr-note">Your shop outfit is drawn on top of some of these. Equip <b>Classic</b> in the Shop to see everything.</div>' : '';
  hub.panel.innerHTML = `<div class="panel-head"><div class="panel-title">Wardrobe</div><button class="icon-btn" data-close>${ICON.close}</button></div>
    <div class="tabs wr-tabs">${TABS.map((x) => `<button class="tab ${x.id === tab ? 'active' : ''}" data-wrtab="${x.id}">${x.label}</button>`).join('')}</div>
    ${outfitNote}
    <div class="wardrobe">${t.gear ? gearRows() : t.fields.map(([k, label]) => row(k, label, L)).join('')}</div>
    ${t.gear ? '<div class="wr-note">Equip the accessories you own. Buy more in the Shop.</div>' : `<div class="row wr-bottom"><button class="btn btn-blue" data-look="random">${ICON.dice} Random</button><button class="btn btn-wood" data-look="randomtab">Shuffle ${t.label}</button><button class="btn btn-wood" data-look="reset">Reset</button></div>`}`;
  // Accessories: equip what you own, or jump to the shop for more.
  for (const b of hub.panel.querySelectorAll('[data-gear]')) {
    b.onclick = (e) => {
      e.stopPropagation();
      const prof = getProfile();
      prof.equipped[b.dataset.gear] = b.dataset.v;
      save(); play('pop');
      hub.stage.setPreview(null);
      renderWardrobe(hub);
    };
  }
  for (const b of hub.panel.querySelectorAll('[data-gearshop]')) {
    b.onclick = (e) => { e.stopPropagation(); hub.shopTab = b.dataset.gearshop; hub.selected = null; hub.open('shop'); };
  }

  // Tabs (hub.js doesn't know about data-wrtab, so handle it here).
  for (const b of hub.panel.querySelectorAll('[data-wrtab]')) {
    b.onclick = () => { tab = b.dataset.wrtab; play('click'); renderWardrobe(hub); };
  }
  // Custom color pickers: live preview while dragging, commit on change.
  for (const inp of hub.panel.querySelectorAll('[data-pick]')) {
    inp.addEventListener('input', () => {
      const k = inp.dataset.pick, v = inp.value;
      inp.parentElement.style.setProperty('--c', v);
      const prof = getProfile();
      prof.look = { ...(prof.look ?? {}), [k]: v };
      if (!pending) pending = requestAnimationFrame(() => { pending = null; hub.stage.rebuild(); });
    });
    inp.addEventListener('change', () => setLook(hub, inp.dataset.pick, inp.value));
    inp.addEventListener('click', (e) => e.stopPropagation());
  }
}

const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

function randomFor(keys) {
  const out = {};
  for (const k of keys) {
    const opts = LOOK_OPTIONS[k];
    // Keep extras and beards rarer so random looks stay cute.
    if (['gloves', 'wristband', 'belt', 'necklace', 'beard', 'highlight'].includes(k) && Math.random() < 0.65) out[k] = 'none';
    else if (k === 'freckles') out[k] = Math.random() < 0.2 ? 'on' : 'off';
    else if (k === 'pattern' && Math.random() < 0.4) out[k] = 'plain';
    else out[k] = pickOne(opts);
  }
  return out;
}

export function setLook(hub, k, v) {
  const p = getProfile();
  if (k === 'random') {
    p.look = randomFor(Object.keys(LOOK_OPTIONS).filter((key) => key !== 'outfit'));
    play('pop');
  } else if (k === 'randomtab') {
    const t = TABS.find((x) => x.id === tab) ?? TABS[0];
    p.look = { ...(p.look ?? {}), ...randomFor(t.fields.map(([key]) => key)) };
    play('pop');
  } else if (k === 'reset') { p.look = {}; play('click'); } else { p.look = { ...(p.look ?? {}), [k]: v }; play('click'); }
  save();
  hub.stage.rebuild();
  renderWardrobe(hub);
}
