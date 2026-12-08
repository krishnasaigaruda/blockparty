// Seasonal events: one table, driven by the local date. Each event has its
// own dates, colours, music track, hub decorations, map decorations, falling
// particles, a themed map collectible (candy, snowflakes...) and its
// cosmetics. While an event is live players can earn Party Bucks (the
// premium currency) from the daily event gift, the collectibles and wins;
// the event shop sells the event's cosmetics for Party Bucks or coins.
//
// No imports on purpose: profile.js, catalog.js, the hub and the game all
// read this table (profile.js keeps the daily event counters).
//
// Preview any event: localStorage['bp-event'] = 'spooky' ('winter-newyear'
// for the New Year phase, 'off' for none, '' / removed for the calendar), ?event=spooky in the URL, or the /event
// command in game. The 3D models are in assets/event (tools/blender/events.py).

const SVG = (body, vb = '0 0 24 24') => `<svg class="ev-ico" viewBox="${vb}" aria-hidden="true">${body}</svg>`;

// Collectible icons (simple original vector shapes).
const ICONS = {
  candy: SVG('<path d="M3 7l4 3-4 4zM21 7l-4 3 4 4z" fill="#ffd23f" stroke="#7a4a00" stroke-width="1.2" stroke-linejoin="round"/><rect x="6.5" y="6.5" width="11" height="11" rx="5" fill="#ff5aa8" stroke="#7a1a4a" stroke-width="1.3"/><path d="M9 7.5v9M12 6.8v10.4M15 7.5v9" stroke="#fff" stroke-width="1.3"/>'),
  acorn: SVG('<path d="M6 11h12c0 6-3 10-6 10s-6-4-6-10z" fill="#d88a3a" stroke="#5a3010" stroke-width="1.3"/><path d="M4.5 11c0-4 3-6 7.5-6s7.5 2 7.5 6z" fill="#7a4a22" stroke="#3a2008" stroke-width="1.3"/><path d="M12 5V2.5l2-1" stroke="#3a2008" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
  pie: SVG('<path d="M3 15l9-10 9 10z" fill="#e8b05a" stroke="#6a3a10" stroke-width="1.3" stroke-linejoin="round"/><path d="M3 15h18v3H3z" fill="#c8502a" stroke="#6a3a10" stroke-width="1.3"/><circle cx="12" cy="9" r="2" fill="#fff"/>'),
  flake: SVG('<g stroke="#e8f8ff" stroke-width="2.4" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/></g><g stroke="#4aa8e8" stroke-width="1" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/></g><circle cx="12" cy="12" r="2.4" fill="#fff" stroke="#4aa8e8"/>'),
  shell: SVG('<path d="M12 3c5 0 9 4 9 9l-4 6H7l-4-6c0-5 4-9 9-9z" fill="#ffb8a0" stroke="#a8402a" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 4v14M8 5l1.5 13M16 5l-1.5 13M4.5 9L7 18M19.5 9L17 18" stroke="#d8705a" stroke-width="1"/><rect x="9" y="18" width="6" height="3" rx="1" fill="#f8a088" stroke="#a8402a"/>'),
  petal: SVG('<g fill="#ff8ac0" stroke="#a83a6a" stroke-width="1.1"><circle cx="12" cy="6" r="4"/><circle cx="17.7" cy="10.2" r="4"/><circle cx="15.5" cy="17" r="4"/><circle cx="8.5" cy="17" r="4"/><circle cx="6.3" cy="10.2" r="4"/></g><circle cx="12" cy="12" r="3" fill="#ffd23f" stroke="#a87a00"/>'),
  heart: SVG('<path d="M12 21C5 15.5 2.5 12 2.5 8.4 2.5 5.4 4.8 3.5 7.4 3.5c2 0 3.6 1.1 4.6 2.8 1-1.7 2.6-2.8 4.6-2.8 2.6 0 4.9 1.9 4.9 4.9 0 3.6-2.5 7.1-9.5 12.6z" fill="#ff4b6b" stroke="#8a1a2a" stroke-width="1.3"/><ellipse cx="7.5" cy="7.5" rx="1.6" ry="1.1" fill="#ffb8c8"/>'),
};
// Real pictures of each collectible (rendered from its 3D model, assets/event/icons).
const PIC = (id) => `<img class="ev-ico ev-pic" src="${new URL(`../assets/event/icons/${id}.png`, import.meta.url).href}" alt="" draggable="false">`;
for (const k of Object.keys(ICONS)) ICONS[k] = PIC(k);

// from / to: [month 1-12, day]. An event whose `to` is before its `from`
// runs over New Year. Colours: main (banner), accent, dark (text shadow).
// cur: the themed map collectible (not money: 10 of them make a Party Buck).
// particles: falling things in the hub and the games ([r, g, b] colours).
// sky: the hub's sky preset + tint; tint: a gentle colour pushed into every
// game's horizon and fog. props: models (assets/event/<id>.glb) for the hub
// and the maps; token: the collectible pickup. items: the event shop
// (hats and buddies cost Party Bucks, capes and trails coins; set below).
// hub: block makeover key for stage.js.
export const EVENTS = [
  {
    id: 'hearts', name: 'Hearts Week', from: [2, 7], to: [2, 16],
    blurb: 'Balloons, roses and sweet tunes all over the island.',
    colors: { main: '#ff4b7a', accent: '#ffd0dc', dark: '#7a1030' },
    cur: { id: 'heart', name: 'Heart', plural: 'Hearts', icon: ICONS.heart, rgb: [255, 75, 107] },
    music: 'ev_hearts', sky: { sky: 'day', horizon: '#ffd8e4', zenith: '#ff9ac0', fog: [70, 190] }, tint: '#ffc8dc',
    particles: { kind: 'petals', colors: [[255, 90, 130], [255, 160, 190], [255, 220, 230]], rate: 10, fall: 1.2 },
    props: ['ev_heart_balloons', 'ev_heart_box', 'ev_rosepot'], token: 'tok_heart', hub: 'hearts',
    items: [
      { cat: 'hats', id: 'ev_hat_hearts', name: 'Heart Boppers', rarity: 'epic', model: 'hat_hearts' },
      { cat: 'shoulders', id: 'ev_sh_lovebug', name: 'Love Bug', rarity: 'legendary', model: 'sh_lovebug' },
      { cat: 'capes', id: 'ev_cape_hearts', name: 'Sweetheart Cape', rarity: 'rare', pattern: 'split', c1: 0xff4b7a, c2: 0xffd0dc },
      { cat: 'trails', id: 'ev_trail_hearts', name: 'Heart Flutter', rarity: 'rare', colors: [[255, 75, 120], [255, 190, 210]], float: true },
    ],
  },
  {
    id: 'spring', name: 'Spring Bloom', from: [3, 20], to: [4, 30],
    blurb: 'Flowers wake up, birds are back and petals drift on the wind.',
    colors: { main: '#ff8ac0', accent: '#d8ffb0', dark: '#6a2a5a' },
    cur: { id: 'petal', name: 'Petal', plural: 'Petals', icon: ICONS.petal, rgb: [255, 138, 192] },
    music: 'ev_spring', sky: { sky: 'day', horizon: '#e0f8ff', zenith: '#7ac8ff', fog: [80, 210] }, tint: '#f4e0ff',
    particles: { kind: 'petals', colors: [[255, 150, 200], [255, 220, 235], [255, 255, 255]], rate: 12, fall: 1.0 },
    props: ['ev_flowerbed', 'ev_birdhouse', 'ev_eggbasket'], token: 'tok_petal', hub: 'spring',
    items: [
      { cat: 'hats', id: 'ev_hat_nest', name: 'Nest Hat', rarity: 'epic', model: 'hat_nest' },
      { cat: 'shoulders', id: 'ev_sh_chirp', name: 'Chirp', rarity: 'legendary', model: 'sh_chirp' },
      { cat: 'capes', id: 'ev_cape_bloom', name: 'Bloom Cape', rarity: 'rare', pattern: 'stripes', c1: 0x7ad84a, c2: 0xffb8dc },
      { cat: 'trails', id: 'ev_trail_petals', name: 'Petal Breeze', rarity: 'rare', colors: [[255, 150, 200], [255, 240, 120]], float: true },
    ],
  },
  {
    id: 'summer', name: 'Summer Splash', from: [6, 15], to: [8, 31],
    blurb: 'Beach day on the island: umbrellas, sandcastles and sunshine.',
    colors: { main: '#ffb21a', accent: '#5ae0ff', dark: '#7a4000' },
    cur: { id: 'shell', name: 'Shell', plural: 'Shells', icon: ICONS.shell, rgb: [255, 184, 160] },
    music: 'ev_summer', sky: { sky: 'day', horizon: '#c8f4ff', zenith: '#1a9aff', sun: '#fff0b0', fog: [90, 230] }, tint: '#d8f8ff',
    particles: { kind: 'sparkle', colors: [[255, 240, 160], [200, 250, 255]], rate: 5, fall: -0.4 },
    props: ['ev_umbrella', 'ev_beachball', 'ev_sandcastle', 'ev_palm'], token: 'tok_shell', hub: 'summer',
    items: [
      { cat: 'hats', id: 'ev_hat_sunhat', name: 'Beach Sunhat', rarity: 'epic', model: 'hat_sunhat' },
      { cat: 'shoulders', id: 'ev_sh_crab', name: 'Pinchy', rarity: 'legendary', model: 'sh_crab' },
      { cat: 'capes', id: 'ev_cape_wave', name: 'Wave Towel', rarity: 'rare', pattern: 'stripes', c1: 0x3ab0ff, c2: 0xffe06a },
      { cat: 'trails', id: 'ev_trail_splash', name: 'Splash', rarity: 'rare', colors: [[90, 200, 255], [220, 250, 255]], float: true },
    ],
  },
  {
    id: 'harvest', name: 'Harvest Festival', from: [9, 15], to: [10, 14],
    blurb: 'Hay bales, scarecrows and piles of crunchy leaves.',
    colors: { main: '#e8722a', accent: '#ffd36a', dark: '#5a2a08' },
    cur: { id: 'acorn', name: 'Acorn', plural: 'Acorns', icon: ICONS.acorn, rgb: [200, 130, 58] },
    music: 'ev_harvest', sky: { sky: 'day', horizon: '#ffe6b8', zenith: '#5aa0e8', sun: '#ffd8a0', fog: [75, 200] }, tint: '#ffe0b0',
    particles: { kind: 'leaves', colors: [[232, 114, 42], [216, 64, 42], [240, 176, 58], [184, 86, 42]], rate: 12, fall: 1.4 },
    props: ['ev_haybale', 'ev_scarecrow', 'ev_leafpile'], token: 'tok_acorn', hub: 'harvest',
    items: [
      { cat: 'hats', id: 'ev_hat_acorn', name: 'Acorn Cap', rarity: 'epic', model: 'hat_acorn' },
      { cat: 'shoulders', id: 'ev_sh_squirrel', name: 'Nutkin', rarity: 'legendary', model: 'sh_squirrel' },
      { cat: 'capes', id: 'ev_cape_autumn', name: 'Autumn Cape', rarity: 'rare', pattern: 'check', c1: 0xc8502a, c2: 0xf0b03a },
      { cat: 'trails', id: 'ev_trail_leaves', name: 'Leaf Swirl', rarity: 'rare', colors: [[232, 114, 42], [240, 190, 60]] },
    ],
  },
  {
    id: 'spooky', name: 'Spooky Nights', from: [10, 15], to: [11, 2],
    blurb: 'Halloween on the island: carved pumpkins, bubbling cauldrons and candy everywhere.',
    colors: { main: '#ff8a1f', accent: '#b07aff', dark: '#2a0a3a' },
    cur: { id: 'candy', name: 'Candy', plural: 'Candy', icon: ICONS.candy, rgb: [255, 90, 168] },
    music: 'ev_spooky', sky: { sky: 'night', horizon: '#6a3a8a', zenith: '#140a30', bottom: '#0a0518', sun: '#ffb070', fog: [55, 170], light: 0.62, stars: 0.8, fill: ['#b89aff', '#5a3a4a'] }, tint: '#8a6ab0',
    particles: { kind: 'embers', colors: [[255, 138, 31], [176, 122, 255], [120, 255, 120]], rate: 6, fall: -0.5 },
    props: ['ev_pumpkin', 'ev_cauldron', 'ev_grave'], token: 'tok_candy', hub: 'spooky',
    items: [
      { cat: 'hats', id: 'ev_hat_haunt', name: 'Haunt Hat', rarity: 'epic', model: 'hat_haunt' },
      { cat: 'shoulders', id: 'ev_sh_boo', name: 'Little Boo', rarity: 'legendary', model: 'sh_boo' },
      { cat: 'capes', id: 'ev_cape_night', name: 'Midnight Cape', rarity: 'rare', pattern: 'flame', c1: 0x2a1450, c2: 0xff8a1f },
      { cat: 'trails', id: 'ev_trail_spooky', name: 'Wisp Trail', rarity: 'rare', colors: [[176, 122, 255], [120, 255, 140]], float: true },
    ],
  },
  {
    id: 'feast', name: 'Feast Week', from: [11, 3], to: [11, 30],
    blurb: 'A long table, a golden roast and pies for everyone. Thanks for playing!',
    colors: { main: '#c8642a', accent: '#ffe0a0', dark: '#4a1e08' },
    cur: { id: 'pie', name: 'Pie', plural: 'Pies', icon: ICONS.pie, rgb: [232, 176, 90] },
    music: 'ev_feast', sky: { sky: 'day', horizon: '#ffd8b0', zenith: '#6a90d8', sun: '#ffc890', fog: [75, 200] }, tint: '#ffd8b8',
    particles: { kind: 'leaves', colors: [[200, 100, 42], [232, 160, 60], [160, 80, 40]], rate: 7, fall: 1.4 },
    props: ['ev_feast_table', 'ev_pie', 'ev_gourds'], token: 'tok_pie', hub: 'feast',
    items: [
      { cat: 'hats', id: 'ev_hat_pie', name: 'Fresh Pie Hat', rarity: 'epic', model: 'hat_pie' },
      { cat: 'shoulders', id: 'ev_sh_gobbler', name: 'Gobbles', rarity: 'legendary', model: 'sh_gobbler' },
      { cat: 'capes', id: 'ev_cape_feast', name: 'Tablecloth Cape', rarity: 'rare', pattern: 'check', c1: 0xc8423a, c2: 0xf4ecd8 },
      { cat: 'trails', id: 'ev_trail_crumbs', name: 'Pie Crumbs', rarity: 'rare', colors: [[232, 176, 90], [200, 80, 42]] },
    ],
  },
  {
    id: 'winter', name: 'Frostfall Holidays', from: [12, 1], to: [1, 6],
    blurb: 'Snow on the island, a glowing pine, presents and snow pals. Fireworks for the New Year!',
    colors: { main: '#3a9aff', accent: '#e8f6ff', dark: '#0a2a5a' },
    cur: { id: 'flake', name: 'Snowflake', plural: 'Snowflakes', icon: ICONS.flake, rgb: [190, 234, 255] },
    music: 'ev_winter', sky: { sky: 'day', horizon: '#e8f4ff', zenith: '#6aa8e8', sun: '#fff4e8', fog: [65, 190], clouds: 0.8 }, tint: '#e0eeff',
    particles: { kind: 'snow', colors: [[255, 255, 255], [230, 242, 255]], rate: 22, fall: 1.1 },
    props: ['ev_pine', 'ev_present', 'ev_snowman'], token: 'tok_flake', hub: 'winter',
    // New Year Sparkle: the last days of the holidays add fireworks and a party banner.
    phases: [{ id: 'newyear', name: 'New Year Sparkle', from: [12, 30], to: [1, 3], fireworks: true }],
    items: [
      { cat: 'hats', id: 'ev_hat_frost', name: 'Frost Crown', rarity: 'epic', model: 'hat_frost' },
      { cat: 'shoulders', id: 'ev_sh_snowpal', name: 'Snow Pal', rarity: 'legendary', model: 'sh_snowpal' },
      { cat: 'capes', id: 'ev_cape_frost', name: 'Frostfall Cape', rarity: 'rare', pattern: 'star', c1: 0x1a4a9a, c2: 0xe8f6ff },
      { cat: 'trails', id: 'ev_trail_snow', name: 'Snow Dust', rarity: 'rare', colors: [[255, 255, 255], [190, 230, 255]], float: true },
    ],
  },
];

export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
// Every event cosmetic, tagged with its event and priced in its currency.
// Prices are final (already in the shop's scale): Party Bucks for the 3D hat
// and buddy, coins for the cape and trail.
const PRICE = { hats: [10, 'gems'], shoulders: [14, 'gems'], capes: [9000, 'coins'], trails: [6000, 'coins'] };
export const EVENT_ITEMS = EVENTS.flatMap((e) => e.items.map((it) => ({ ...it, event: e.id, price: PRICE[it.cat][0], currency: PRICE[it.cat][1], priceScaled: true })));
// Models the cosmetics need (loaded at boot so anyone's event hat shows up).
export const COSMETIC_MODELS = EVENT_ITEMS.map((it) => it.model).filter(Boolean);

// Party Bucks during an event (they stay rare: about 2-5 a day for an active
// player, never more than 1 + 3 + 2 = 6). Daily counters are in profile.evDay.
export const EARN = {
  giftBucks: 1, giftCoins: 300,          // daily event gift
  pickupsPerMap: 10, picksPerBuck: 10,   // collectibles on each map; 10 found = 1 Party Buck
  pickBucksPerDay: 3,                    // at most 3 Party Bucks a day from collectibles
  winChance: 0.25, winBucksPerDay: 2,    // a win may add 1 more (at most 2 a day)
};

const DAY = 864e5;
const at = (y, [m, d]) => new Date(y, m - 1, d);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const localDay = (d = new Date()) => ymd(d);

// The window of an event that contains `now` (or the next one). Returns
// { start, end } as local dates; end is the last day (inclusive).
function windowFor(e, now) {
  const y = now.getFullYear();
  for (const yy of [y - 1, y, y + 1]) {
    const start = at(yy, e.from);
    const end = at(e.to[0] < e.from[0] ? yy + 1 : yy, e.to);
    const endExcl = new Date(end.getTime() + DAY);
    if (now < endExcl && now >= start) return { start, end, live: true };
  }
  // Next start.
  for (const yy of [y - 1, y, y + 1]) {
    const start = at(yy, e.from);
    if (start > now) return { start, end: at(e.to[0] < e.from[0] ? yy + 1 : yy, e.to), live: false };
  }
  return null;
}

const daysBetween = (a, b) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);

function override() {
  try {
    const q = typeof location !== 'undefined' && /[?&]event=([\w-]+)/.exec(location.search);
    if (q) return q[1];
    return localStorage.getItem('bp-event') || '';
  } catch { return ''; }
}

// Set ('spooky'), turn off ('off') or clear ('') the preview override.
export function setEventOverride(id) {
  try { if (id) localStorage.setItem('bp-event', id); else localStorage.removeItem('bp-event'); } catch { /* storage blocked */ }
  cache = null;
}

let cache = null;
// The live event: { ...event, start, end, daysLeft, season, phase, preview }
// or null. season = the start year of this run (keys the once-per-event Buck).
export function currentEvent(now = new Date()) {
  const key = `${ymd(now)}|${override()}`;
  if (cache?.key === key) return cache.ev;
  let ev = null;
  // 'winter-newyear' previews an event's phase too.
  const [ov, ovPhase] = override().split('-');
  if (ov === 'off') ev = null;
  else if (ov && EVENT_BY_ID[ov]) {
    const e = EVENT_BY_ID[ov];
    const w = windowFor(e, now);
    const start = w?.live ? w.start : now, end = w?.live ? w.end : new Date(now.getTime() + 6 * DAY);
    ev = { ...e, start, end, preview: !w?.live };
  } else {
    for (const e of EVENTS) {
      const w = windowFor(e, now);
      if (w?.live) { ev = { ...e, start: w.start, end: w.end, preview: false }; break; }
    }
  }
  if (ev) {
    ev.daysLeft = Math.max(0, daysBetween(now, ev.end)) + 1;   // today counts
    ev.season = `${ev.id}-${ev.start.getFullYear()}`;
    ev.phase = null;
    for (const ph of ev.phases ?? []) {
      const w = windowFor(ph, now);
      if ((w?.live && !ev.preview) || ovPhase === ph.id) ev.phase = ph;
    }
  }
  cache = { key, ev };
  return ev;
}

// All events in calendar order from today: [{ event, start, end, live, daysUntil }].
export function upcomingEvents(now = new Date()) {
  return EVENTS.map((e) => {
    const w = windowFor(e, now);
    return { event: e, start: w.start, end: w.end, live: w.live, daysUntil: w.live ? 0 : daysBetween(now, w.start) };
  }).sort((a, b) => a.daysUntil - b.daysUntil || a.start - b.start);
}

export const fmtDate = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// The hub's music: the live event's theme, else the normal menu song.
export const menuTrack = () => currentEvent()?.music ?? 'menu';
