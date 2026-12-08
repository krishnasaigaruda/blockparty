// Sky Wars maps. Every machine builds the same map from the game seed (no
// Math.random here). Five themes, one picked per game:
//  - Sunspire Sanctum (temple): white and jade shrines around a stepped sky
//    temple with a golden spire.
//  - Millbrook Hollow (village): timber cottages around an old windmill with
//    a gallery and turning-sail look, and a little market square.
//  - Amethyst Deep (crystal): basalt grottos around a crystal spire with a
//    giant amethyst on top and two geode caves.
//  - Emberleaf Orchard (orchard): red barns around a giant autumn tree with
//    two treehouse decks.
//  - Sugarcloud Keep (candy): gingerbread cottages around a pink candy castle
//    with turrets and a lollipop tower.
//
// Each theme has a layout per team size (SW_LAYOUTS, names in SW_NAMES):
//  - solo: 20 small islands on a ring, one player spot each.
//  - duos: 8 islands with two player spots side by side.
//  - squads: 4 big islands, four spots round a plaza with a big theme tree.
//  - tens: 4 team islands (40 players), ten spots round a plaza with a team
//    armory pavilion (two more chests), and a bigger middle with 4 more
//    Diamond chests on its lawn.
// A player spot is a glass cage (the spawn), a 'spawn' chest in the yard and
// an 'island' chest inside its themed hut (with a crafting table and a
// furnace), so the loot on an island grows with the players on it. Then:
//  - satellites at different heights between the islands and the middle,
//    each with one Gold chest (gazebo, watchtower or lantern arch).
//  - The middle island with the theme's landmark: the altar chest at the top
//    and four Diamond chests in interesting spots (ladders lead everywhere a
//    chest is; jump pads are shortcuts onto balconies).
//  - Small stepping rocks between the rings (still a gap to bridge).
import { B } from '../../engine/world/blocks.js';
import { island as rockIsland } from '../../game/worldgen.js';
import { blob, faceOf, yawTo, lampPost } from './bwkit.js';

export const C = 112;                   // world centre (x and z): a big 224x224 sky
export const TOP = 40;                  // top surface of every player island
export const RING = 80, ISL = 7;        // player islands: ring radius, island radius
export const N_ISL = 20;                // player islands around the ring
export const SATR = 46, SAT = 6;        // satellites
export const MIDR = 18;                 // middle island
export const BUILD_LIMIT = TOP + 22;
export const VOID_Y = TOP - 34;

// Satellite heights (relative to TOP): one above the ring or a few below
// (any higher and bridging bots run into the side of the rock).
const SAT_DY = [1, -2, 0, -3, 1, -1, 0, 1, -3, -1];

// Crystal blocks: a glowing core and see-through points.
const CRY = B.LAMP_PURPLE, CRY2 = B.GLASS_PURPLE;
const ckey = (x, y, z) => `${x},${y},${z}`;
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

// ------------------------------------------------------------ themes

// Ground, building palette (wall, post, trim, roof) plus one or two
// accents, the hut style and the bridge block in the island chest.
export const SW_THEMES = {
  temple: {
    id: 'temple', name: 'Sunspire Sanctum',
    top: B.TURF, soil: B.LOAM, rock: B.LIMESTONE, path: B.CHALK_TILES, pad: B.CHALK_CHISELED,
    wall: B.CHALK_BRICKS, post: B.PILLAR, trim: B.CHALK_CHISELED, floor: B.CHALK_TILES,
    stair: B.STAIRS_JADE_BRICK, roofBlock: B.JADE_BRICKS, eave: B.STAIRS_CHALK_BRICK, cap: B.GOLD_BLOCK,
    fence: B.WALL_CHALK, window: B.WINDOW_ARCH, lamp: B.LANTERN, glow: B.AMBER_LAMP, accent: B.GOLD_BLOCK,
    hang: B.VINE, plants: [B.FLOWER_YELLOW, B.TALL_GRASS, B.TALL_GRASS], block: B.CHALK_BRICKS,
    hut: 'shrine', roof: 'hip',
  },
  village: {
    id: 'village', name: 'Millbrook Hollow',
    top: B.TURF, soil: B.LOAM, rock: B.STONE, path: B.PATH, pad: B.COBBLE,
    wall: B.PLASTER + 5, post: B.OAK_LOG, trim: B.PLANKS_DARK, floor: B.PLANKS,
    stair: B.STAIRS_DARK, roofBlock: B.PLANKS_DARK, eave: B.STAIRS_DARK, cap: B.PLANKS_DARK,
    fence: B.FENCE, window: B.WINDOW_WOOD, lamp: B.LANTERN, glow: B.LANTERN, accent: B.COBBLE,
    hang: B.VINE, plants: [B.TALL_GRASS, B.TALL_GRASS, B.FLOWER_RED, B.FLOWER_YELLOW], block: B.PLANKS,
    hut: 'cottage', roof: 'gable',
  },
  crystal: {
    id: 'crystal', name: 'Amethyst Deep',
    top: B.MYCELIUM, soil: B.DARK_STONE, rock: B.BASALT, path: B.BASALT_TILES, pad: B.BASALT_POLISHED,
    wall: B.BASALT_BRICKS, post: B.BASALT_POLISHED, trim: B.DUSK_BRICKS, floor: B.BASALT_TILES,
    stair: B.STAIRS_BASALT_BRICK, roofBlock: B.BASALT_BRICKS, eave: B.STAIRS_DUSK_BRICK, cap: B.LAMP_PURPLE,
    fence: B.WALL_BASALT, window: B.GLASS_PURPLE, lamp: B.SEA_LAMP, glow: B.SEA_LAMP, accent: B.LAMP_PURPLE,
    hang: B.GLASS_PURPLE, plants: [B.FERN, B.MUSHROOM, B.TALL_GRASS], block: B.BASALT,
    hut: 'grotto', roof: 'hip',
  },
  orchard: {
    id: 'orchard', name: 'Emberleaf Orchard',
    top: B.TURF, soil: B.LOAM, rock: B.STONE, path: B.PATH, pad: B.PODZOL,
    wall: B.TERRA_RED, post: B.WHITE_PLANKS, trim: B.WHITE_PLANKS, floor: B.WALNUT_PLANKS,
    stair: B.STAIRS_WALNUT, roofBlock: B.WALNUT_PLANKS, eave: B.STAIRS_WALNUT, cap: B.WALNUT_PLANKS,
    fence: B.FENCE_WALNUT, window: B.WINDOW_WOOD, lamp: B.LANTERN, glow: B.LANTERN, accent: B.PUMPKIN,
    hang: B.VINE, plants: [B.TALL_GRASS, B.TALL_GRASS, B.FLOWER_RED, B.DEAD_BUSH], block: B.WALNUT_PLANKS,
    hut: 'barn', roof: 'gable',
  },
  candy: {
    id: 'candy', name: 'Sugarcloud Keep',
    top: B.TERRA_PINK, soil: B.TERRA_BROWN, rock: B.FLUFF_WHITE, path: B.CONCRETE_WHITE, pad: B.CONCRETE_PINK,
    wall: B.TERRA_BROWN, post: B.CONCRETE_RED, trim: B.CONCRETE_WHITE, floor: B.CHERRY_PLANKS,
    stair: B.STAIRS_CONCRETE_PINK, roofBlock: B.CONCRETE_PINK, eave: B.STAIRS_CONCRETE_WHITE, cap: B.CONCRETE_WHITE,
    fence: B.PICKET_FENCE, window: B.GLASS_PINK, lamp: B.LAMP_YELLOW, glow: B.LAMP_YELLOW, accent: B.CONCRETE_LIGHT_BLUE,
    hang: B.FLUFF_PINK, plants: [B.FLOWER_RED, B.FLOWER_YELLOW], block: B.TERRA_PINK,
    hut: 'ginger', roof: 'gable',
  },
};
export const SW_THEME_IDS = Object.keys(SW_THEMES);
// Map names by layout: every theme has its own layout for each team size.
export const SW_NAMES = {
  temple: { solo: 'Sunspire Sanctum', duos: 'Sunspire Shrines', squads: 'Sunspire Terraces', tens: 'Sunspire Citadels' },
  village: { solo: 'Millbrook Hollow', duos: 'Millbrook Farms', squads: 'Millbrook Greens', tens: 'Millbrook Townships' },
  crystal: { solo: 'Amethyst Deep', duos: 'Amethyst Twins', squads: 'Amethyst Grottos', tens: 'Amethyst Caverns' },
  orchard: { solo: 'Emberleaf Orchard', duos: 'Emberleaf Barns', squads: 'Emberleaf Homesteads', tens: 'Emberleaf Estates' },
  candy: { solo: 'Sugarcloud Keep', duos: 'Sugarcloud Cottages', squads: 'Sugarcloud Villages', tens: 'Sugarcloud Kingdoms' },
};

// ------------------------------------------------------------ frames and shapes

// A rotated frame centred at (cx, cz): u along (dx, dz), v to its side, y
// relative to `base`. face(du, dv) is the facing variant of a local direction.
// flip mirrors v (a module mirrored left-right; facings stay correct because
// face() works in world directions).
function frame(w, cx, cz, dx, dz, base, flip = false) {
  const px = flip ? dz : -dz, pz = flip ? -dx : dx;
  const at = (u, v) => [cx + dx * u + px * v, cz + dz * u + pz * v];
  const put = (u, y, v, id) => { const [x, z] = at(u, v); w.put(x, base + y, z, id); };
  const get = (u, y, v) => { const [x, z] = at(u, v); return w.get(x, base + y, z); };
  const face = (du, dv) => faceOf(dx * du + px * dv, dz * du + pz * dv);
  return { at, put, get, face, base, cx, cz, dx, dz, px, pz };
}

function box(f, u0, y0, v0, u1, y1, v1, id) {
  for (let y = y0; y <= y1; y++) for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) f.put(u, y, v, id);
}

// Gable roof over walls u0..u1 x v0..v1: eaves at height y with a one-block
// overhang all round, the ridge along u, gable ends filled with `end`.
function gable(f, u0, u1, v0, v1, y, stair, ridge, end, eave = stair) {
  for (let k = 0; ; k++) {
    const va = v0 - 1 + k, vb = v1 + 1 - k;
    if (va > vb) break;
    for (let u = u0 - 1; u <= u1 + 1; u++) {
      if (va === vb) { f.put(u, y + k, va, ridge); continue; }
      f.put(u, y + k, va, (k ? stair : eave) + f.face(0, 1));
      f.put(u, y + k, vb, (k ? stair : eave) + f.face(0, -1));
    }
    if (end) for (let v = va + 1; v <= vb - 1; v++) for (const u of [u0, u1]) f.put(u, y + k, v, end);
  }
}

// Hip roof over walls u0..u1 x v0..v1 (one-block overhang), capped on top.
function hip(f, u0, u1, v0, v1, y, stair, cap, eave = stair) {
  for (let k = 0; ; k++) {
    const a0 = u0 - 1 + k, a1 = u1 + 1 - k, b0 = v0 - 1 + k, b1 = v1 + 1 - k;
    if (a0 > a1 || b0 > b1) break;
    for (let u = a0; u <= a1; u++) for (let v = b0; v <= b1; v++) {
      if (u !== a0 && u !== a1 && v !== b0 && v !== b1) continue;
      if (a0 === a1 || b0 === b1) { f.put(u, y + k, v, cap); continue; }
      const fu = u === a0 ? 1 : u === a1 ? -1 : 0, fv = v === b0 ? 1 : v === b1 ? -1 : 0;
      f.put(u, y + k, v, (k ? stair : eave) + (fu ? f.face(fu, 0) : f.face(0, fv)));
    }
  }
}

// A ladder column whose front points (fu, fv) (the wall is behind it).
function ladder(f, u, v, y0, y1, fu, fv) {
  for (let y = y0; y <= y1; y++) f.put(u, y, v, B.LADDER + f.face(fu, fv));
}

// Railing on the outline of the square |u|,|v| <= n (skipping `gaps`).
function railRing(f, n, y, id, gaps = [], cu = 0, cv = 0) {
  for (let u = -n; u <= n; u++) for (let v = -n; v <= n; v++) {
    if (Math.max(Math.abs(u), Math.abs(v)) !== n) continue;
    if (gaps.some(([gu, gv]) => gu === u + cu && gv === v + cv)) continue;
    f.put(cu + u, y, cv + v, id);
  }
}

// ------------------------------------------------------------ island bodies

// A floating rock under the cells: a smooth tapered underside (deeper
// towards the middle), a short pointed drip under the deepest part, hanging
// roots or crystals under the rim.
function rockUnder(w, r, cells, top, T, depthK = 1.35) {
  const key = (x, z) => `${x},${z}`;
  // Distance to the outside (BFS from the rim).
  const dist = new Map();
  let frontier = [];
  for (const k of cells.keys()) {
    const [x, z] = k.split(',').map(Number);
    let rim = false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (!cells.has(key(x + dx, z + dz))) { rim = true; break; }
    if (rim) { dist.set(k, 1); frontier.push([x, z]); }
  }
  for (let d = 2; frontier.length; d++) {
    const next = [];
    for (const [x, z] of frontier) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(x + dx, z + dz);
      if (cells.has(k) && !dist.has(k)) { dist.set(k, d); next.push([x + dx, z + dz]); }
    }
    frontier = next;
  }
  let deep = null, dd = -1;
  for (const [k, id] of cells) {
    const [x, z] = k.split(',').map(Number);
    const dk = dist.get(k) ?? 1;
    // Smooth wobble from the position (no lone spikes).
    const wob = (Math.sin(x * 0.9 + z * 0.4) + Math.sin(z * 1.1 - x * 0.3)) * 0.6;
    const depth = Math.max(1, Math.min(18, Math.round(1 + dk * depthK + wob + r() * 0.8)));
    w.put(x, top, z, id);
    for (let y = top - 1; y >= top - depth; y--) {
      const k2 = top - y;
      w.put(x, y, z, k2 <= 2 ? T.soil : T.rock);
    }
    if (depth > dd) { dd = depth; deep = [x, top - depth - 1, z]; }
    // Rim: roots / vines / crystals hanging from the underside.
    if (dk <= 2 && r() < 0.2) {
      const len = 1 + Math.floor(r() * 3);
      for (let i = 0; i < len; i++) w.put(x, top - depth - 1 - i, z, T.hang);
    }
  }
  // A short pointed drip under the deepest column.
  if (deep) {
    const [x, y, z] = deep;
    const len = 2 + Math.floor(r() * 3);
    for (let i = 0; i < len; i++) {
      w.put(x, y - i, z, T.rock);
      if (i < len - 1) for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (i === 0 || r() < 0.4) w.put(x + ax, y - i, z + az, T.rock);
    }
    if (T.id === 'crystal') w.put(x, y - len, z, CRY);
  }
}

function tufts(w, r, cells, top, T, p = 0.08) {
  for (const k of cells.keys()) {
    const [x, z] = k.split(',').map(Number);
    if (w.get(x, top, z) === T.top && !w.get(x, top + 1, z) && r() < p) w.put(x, top + 1, z, pick(r, T.plants));
  }
}

// A tree with a round canopy and a few hanging leaves (y = the first air block).
function roundTree(w, r, x, y, z, log, leaf, h, rad) {
  for (let i = 0; i < h; i++) w.put(x, y + i, z, log);
  const cy = y + h - 1, R = Math.ceil(rad);
  for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const d = Math.hypot(dx, dy * 1.35, dz);
    if (d > rad || (d > rad - 0.8 && r() < 0.35)) continue;
    if (!w.get(x + dx, cy + dy, z + dz)) w.put(x + dx, cy + dy, z + dz, leaf);
  }
  for (let n = 0; n < 4; n++) {
    const dx = Math.round((r() - 0.5) * rad * 1.6), dz = Math.round((r() - 0.5) * rad * 1.6);
    let yy = cy;
    while (yy > y && w.get(x + dx, yy, z + dz) === leaf) yy--;
    if (yy > y + 1 && !w.get(x + dx, yy, z + dz)) w.put(x + dx, yy, z + dz, leaf);
  }
}

// Little themed tree / feature (absolute coords, y = the first air block).
function themeTree(w, r, T, x, y, z, big = false) {
  switch (T.id) {
    case 'temple': roundTree(w, r, x, y, z, B.CHERRY_LOG, B.CHERRY_LEAF, big ? 6 : 4, big ? 3.6 : 2.5); break;
    case 'village': roundTree(w, r, x, y, z, B.OAK_LOG, B.OAK_LEAF, big ? 6 : 4 + Math.floor(r() * 2), big ? 3.6 : 2.5); break;
    case 'orchard': roundTree(w, r, x, y, z, B.OAK_LOG, r() < 0.8 ? B.LEAF_AUTUMN : B.LEAF, big ? 6 : 4, big ? 3.6 : 2.5); break;
    case 'candy': {
      // Cotton candy tree: a candy-stripe stick and a round pink puff.
      const h = big ? 5 : 3;
      for (let i = 0; i < h; i++) w.put(x, y + i, z, i % 2 ? B.CONCRETE_WHITE : B.CONCRETE_RED);
      const rr = big ? 2.6 : 1.8, puff = r() < 0.5 ? B.FLUFF_PINK : B.FLUFF_LIGHT_BLUE;
      for (let dy = -2; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (Math.hypot(dx, dy * 1.2, dz) <= rr && !w.get(x + dx, y + h + dy, z + dz)) w.put(x + dx, y + h + dy, z + dz, puff);
      }
      break;
    }
    default: crystal(w, x, y, z, big ? 5 : 3, r);
  }
}

// An amethyst cluster: a tall point and a few short ones around it.
function crystal(w, x, y, z, h, r) {
  for (let i = 0; i < h; i++) w.put(x, y + i, z, CRY);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (r() < 0.35) continue;
    const hh = Math.max(1, Math.floor(h / 2 - r() * 1.5));
    for (let i = 0; i < hh; i++) if (!w.get(x + dx, y + i, z + dz)) w.put(x + dx, y + i, z + dz, CRY2);
  }
}

// ------------------------------------------------------------ player islands

// The cage the player spawns in: glass, floating three blocks over the yard.
function cage(w, x, z) {
  const cells = [];
  const put = (cx, cy, cz) => { w.put(cx, cy, cz, B.GLASS); cells.push([cx, cy, cz]); };
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    put(x + dx, TOP + 3, z + dz);
    put(x + dx, TOP + 7, z + dz);
    if (dx || dz) for (let y = TOP + 4; y <= TOP + 6; y++) put(x + dx, y, z + dz);
  }
  return cells;
}

// The hut at the back of every player island (u -6..-2, v -2..2), open
// towards the cage. Inside: the island chest at the back wall between a
// crafting table and a furnace. Styles:
//  shrine  - chalk pavilion, pillars, open front, jade hip roof, gold cap
//  cottage - plaster and oak frame, dark gable roof, chimney
//  grotto  - basalt cell with a dusk-brick hip roof studded with amethyst
//  barn    - red barn with white trim, a walnut gable roof and a hay door
//  ginger  - gingerbread house: candy-cane posts, icing trim, pink roof
function hut(f, r, T, addChest, i) {
  const U0 = -6, U1 = -2, V = 2;
  for (let u = U0 - 1; u <= U1 + 1; u++) for (let v = -V - 1; v <= V + 1; v++) for (let y = 1; y <= 9; y++) f.put(u, y, v, B.AIR);
  for (let u = U0; u <= U1; u++) for (let v = -V; v <= V; v++) f.put(u, 0, v, T.floor);
  const st = T.hut;
  const candy = st === 'ginger';
  const post = (y) => (candy ? (y % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE) : T.post);
  for (let y = 1; y <= 3; y++) for (let u = U0; u <= U1; u++) for (let v = -V; v <= V; v++) {
    const eu = u === U0 || u === U1, ev = Math.abs(v) === V;
    if (!eu && !ev) continue;
    let id = T.wall;
    if (eu && ev) id = post(y);
    else if (u === U1 && v === 0 && y <= 2) id = B.AIR;                      // door
    else if (y === 2 && ((ev && u === -4) || (u === U0 && v === 0) || (u === U1 && Math.abs(v) === 1))) id = T.window;
    if (st === 'shrine' && u === U1 && !ev) id = B.AIR;                       // open pavilion front
    if (st === 'shrine' && ev && u === -4) id = T.post;                       // side pillars
    if (st === 'barn' && u === U1 && v === 0 && y === 3) id = T.trim;
    f.put(u, y, v, id);
  }
  // Top plate.
  for (let u = U0; u <= U1; u++) for (let v = -V; v <= V; v++) if (u === U0 || u === U1 || Math.abs(v) === V) f.put(u, 4, v, T.trim);
  if (T.roof === 'gable') gable(f, U0, U1, -V, V, 4, T.stair, T.cap, st === 'barn' ? T.wall : st === 'ginger' ? T.wall : T.trim, T.eave);
  else hip(f, U0, U1, -V, V, 4, T.stair, T.cap, T.eave);
  // Inside: crafting table, island chest, furnace.
  f.put(-5, 1, -1, B.CRAFTING);
  f.put(-5, 1, 1, B.FURNACE);
  const [x, z] = f.at(-5, 0);
  const chest = addChest(x, TOP + 1, z, 'island', i);
  // Style extras.
  if (st === 'cottage') {
    // Chimney through the back of the roof, window boxes under the side windows.
    for (let y = 1; y <= 8; y++) f.put(-7, y, 1, y >= 7 ? B.BRICKS : B.COBBLE);
    for (const s of [-1, 1]) { f.put(-4, 1, s * 3, B.HEDGE); f.put(-4, 2, s * 3, s < 0 ? B.FLOWER_RED : B.FLOWER_YELLOW); }
    f.put(-3, 1, -1, B.BARREL);
  } else if (st === 'shrine') {
    f.put(-4, 0, 0, T.glow);
    for (const s of [-1, 1]) f.put(-3, 1, s, B.POT_YELLOW);
    f.put(-1, 0, 0, T.pad);
  } else if (st === 'grotto') {
    f.put(-4, 0, 0, T.glow);
    // Amethyst points growing out of the corners.
    for (const [u, v, h] of [[-7, -2, 3], [-7, 2, 2], [-1, -3, 2], [-3, 3, 1]]) for (let y = 1; y <= h; y++) f.put(u, y, v, CRY);
    f.put(-4, 7, 0, CRY);
  } else if (st === 'barn') {
    // Hay door in the front gable, hay bales and a pumpkin by the door.
    f.put(-2, 5, 0, B.HAY); f.put(-2, 6, 0, T.trim);
    f.put(-1, 1, 2, B.HAY); f.put(-1, 2, 2, B.HAY); f.put(0, 1, 2, B.HAY);
    f.put(-1, 1, -2, B.PUMPKIN);
    f.put(-3, 1, 1, B.BASKET);
  } else if (st === 'ginger') {
    f.put(-4, 7, 0, B.CONCRETE_WHITE);
    for (const s of [-1, 1]) f.put(-1, 1, s * 2, s < 0 ? B.CONCRETE_LIME : B.CONCRETE_ORANGE);
    f.put(-3, 1, -1, B.CRATE_SMALL);
  }
  return chest;
}

// Yard props around the spawn chest (u 0..2, v 2..4) and the side feature
// (u 1, v -4), themed.
function yard(w, f, r, T) {
  const P = f.put;
  const [tx, tz] = f.at(1, -4);
  switch (T.id) {
    case 'temple':
      themeTree(w, r, T, tx, TOP + 1, tz);
      for (const s of [-1, 1]) { P(6, 1, s * 2, T.wall); P(6, 2, s * 2, T.trim); P(6, 3, s * 2, T.lamp); }
      P(0, 1, 4, T.trim); P(0, 2, 4, B.POT_YELLOW);
      break;
    case 'village': {
      themeTree(w, r, T, tx, TOP + 1, tz);
      // A fenced vegetable bed next to the chest.
      for (let u = -1; u <= 1; u++) { P(u, 0, 4, B.FARMLAND); P(u, 1, 4, u ? B.CARROTS_3 : B.WHEAT_3); P(u, 1, 5, T.fence); }
      P(-2, 1, 4, T.fence); P(-2, 1, 5, T.fence); P(2, 1, 5, T.fence);
      lampPost(w, ...lampAt(f, 6, 2), 3, B.FENCE, B.LANTERN);
      break;
    }
    case 'crystal':
      crystal(w, tx, TOP + 1, tz, 4, r);
      { const [x, z] = f.at(5, 3); crystal(w, x, TOP + 1, z, 2, r); }
      P(0, 0, 4, T.glow); P(0, 1, 4, B.MUSHROOM);
      P(6, 1, -2, T.post); P(6, 2, -2, T.glow);
      break;
    case 'orchard':
      themeTree(w, r, T, tx, TOP + 1, tz);
      P(0, 1, 4, B.PUMPKIN); P(-1, 1, 4, B.PUMPKIN); P(0, 1, 5, B.CRATE_FRUIT);
      lampPost(w, ...lampAt(f, 6, 2), 2, B.FENCE_WALNUT, B.LANTERN);
      break;
    case 'candy': {
      themeTree(w, r, T, tx, TOP + 1, tz);
      // A lollipop and a candy cane by the gate.
      for (let y = 1; y <= 3; y++) P(6, y, 2, B.FENCE);
      for (const [dy, dv] of [[4, 2], [5, 2], [4, 1], [4, 3], [5, 1], [5, 3]]) P(6, dy, dv, dv === 2 && dy === 4 ? B.CONCRETE_YELLOW : B.CONCRETE_MAGENTA);
      for (let y = 1; y <= 4; y++) P(6, y, -2, y % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE);
      P(5, 4, -2, B.CONCRETE_RED); P(5, 3, -2, B.CONCRETE_WHITE);
      P(0, 1, 4, B.CONCRETE_LIGHT_BLUE); P(-1, 1, 4, B.CONCRETE_LIME);
      break;
    }
  }
}
const lampAt = (f, u, v) => { const [x, z] = f.at(u, v); return [x, TOP + 1, z]; };

// ------------------------------------------------------------ team islands

// One player's spot on an island (a "module"), in the frame f: the hut at
// the back, the yard with the spawn chest, the path to the gate and the cage.
// Every island is made of modules: one for solo, two for duos, four for
// squads and ten for teams of ten, so the chests (one spawn chest and one
// hut chest per player) grow with the number of players on the island.
function moduleFootprint(f, cells, id) {
  const solid = (u0, u1, v0, v1) => { for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) { const [x, z] = f.at(u, v); cells.set(`${x},${z}`, id); } };
  solid(-6, 5, -4, 4); solid(-5, 6, -3, 3); solid(6, 7, -1, 1);
}

function buildModule(w, r, T, f, i, addChest0, slot) {
  // (Its chests remember the slot: bots leave a teammate's own chests alone.)
  const addChest = (x, y, z, kind, owner) => addChest0(x, y, z, kind, owner, slot);
  // Path from the hut door, under the cage, to the gate.
  for (let u = -1; u <= 7; u++) f.put(u, 0, 0, T.path);
  for (let u = 2; u <= 4; u++) for (let v = -1; v <= 1; v++) f.put(u, 0, v, u === 3 && v === 0 ? T.path : T.pad);
  const chestHut = hut(f, r, T, addChest, i);
  const [ax, az] = f.at(1, 3);
  const spawnChest = addChest(ax, TOP + 1, az, 'spawn', i);
  yard(w, f, r, T);
  const [sx, sz] = f.at(3, 0);
  for (let y = 1; y <= 7; y++) w.put(sx, TOP + y, sz, B.AIR);
  const cells = cage(w, sx, sz);
  return { spawn: { x: sx + 0.5, y: TOP + 4, z: sz + 0.5, yaw: yawTo(C - sx, C - sz) }, cage: cells, chests: [spawnChest, chestHut] };
}

// Island layouts by team size. Islands sit on a ring; in each island's frame
// u points at the middle and v to the side. A module is [u, v, facing, flip]
// with facing 'in' (towards the middle), 'l' (+v) or 'r' (-v). body: 'blob'
// [ru, rv] or a rounded 'rect' [u0, u1, v0, v1]. plaza: the square the side
// modules face (squads and tens). sats: [degrees, radius, height]. rocks:
// stepping rocks [degrees, radius, height, size].
const ring = (n, a0 = 0) => Array.from({ length: n }, (_, k) => a0 + (k * 360) / n);
export const SW_LAYOUTS = {
  1: {
    id: 'solo', count: 20, ring: 80, body: { blob: [ISL, ISL] }, depth: 1.35, midR: MIDR,
    modules: [[0, 0, 'in', false]],
    sats: ring(10, 18).map((a, k) => [a, SATR, SAT_DY[k]]),
    rocks: ring(10).flatMap((a, k) => [[a, 56, [1, -1, 0, -2, 1][k % 5], 2.4], [a, 33, [1, 0, -2, 1, -1][k % 5], 2.4], [a + 18, 29, [1, -2, 0, 1, -1][k % 5], 2.2]]),
  },
  2: {
    id: 'duos', count: 8, ring: 80, body: { blob: [8, 12.5] }, depth: 1.25, midR: MIDR,
    modules: [[0, -6, 'in', false], [0, 6, 'in', true]],
    sats: ring(8, 22.5).map((a, k) => [a, 48, [1, -2, 0, -1, 1, -3, 0, -1][k]]),
    rocks: ring(8).flatMap((a, k) => [[a, 59, [1, -1, 0, -2][k % 4], 2.6], [a, 33, [0, 1, -1, 1][k % 4], 2.4], [a + 22.5, 30, [1, -2, 0, -1][k % 4], 2.2]]),
  },
  4: {
    id: 'squads', count: 4, ring: 78, body: { rect: [-16, 15, -21, 21] }, depth: 0.95, midR: MIDR,
    modules: [[-8, -6, 'in', false], [-8, 6, 'in', true], [6, -14, 'l', true], [6, 14, 'r', false]],
    plaza: { u0: -1, u1: 14, v0: -7, v1: 7, centre: [6, 0], front: 15 },
    sats: [...ring(4).map((a, k) => [a, 40, [1, -1, 0, -2][k]]), ...ring(4, 45).map((a, k) => [a, 54, [-1, 1, -2, 0][k]])],
    rocks: [...ring(4).flatMap((a, k) => [[a, 55, [0, 1, -1, 1][k], 2.6], [a, 27, [1, -1, 0, 1][k], 2.4]]), ...ring(4, 45).flatMap((a, k) => [[a, 36, [1, 0, -2, 1][k], 2.4]])],
  },
  // Teams of ten: 4 team islands (40 players), each a little smaller than
  // the old two-base layout: a row of four spots at the back and three down
  // each side of the plaza, with the team armory in the middle.
  10: {
    id: 'tens', count: 4, ring: 84, body: { rect: [-20, 27, -28, 28] }, depth: 0.85, midR: 23,
    modules: [
      [-12, -15, 'in', false], [-12, -5, 'in', false], [-12, 5, 'in', true], [-12, 15, 'in', true],
      [-1, -21, 'l', true], [10, -21, 'l', true], [21, -21, 'l', true],
      [-1, 21, 'r', false], [10, 21, 'r', false], [21, 21, 'r', false],
    ],
    plaza: { u0: -4, u1: 25, v0: -12, v1: 12, centre: [10, 0], front: 27, armory: true, trees: [19, 7] },
    sats: [...ring(4).map((a, k) => [a, 41, [1, -1, 0, -2][k]]), ...ring(4, 45).map((a, k) => [a, 57, [-1, 1, -2, 0][k]])],
    rocks: [...ring(4).flatMap((a, k) => [[a, 29, [1, -1, 0, 1][k], 2.4], [a, 52, [0, 1, -1, 1][k], 2.4]]), ...ring(4, 45).flatMap((a, k) => [[a, 38, [1, 0, -2, 1][k], 2.2]])],
  },
};
export const swLayout = (ts) => SW_LAYOUTS[ts] ?? SW_LAYOUTS[ts >= 10 ? 10 : ts >= 4 ? 4 : ts >= 2 ? 2 : 1];

// A rounded rectangle (u0..u1 x v0..v1) with a wobbly rim, in frame f.
function rectBody(f, r, [u0, u1, v0, v1], id) {
  const cells = new Map();
  const R = 7;
  for (let u = u0 - 1; u <= u1 + 1; u++) for (let v = v0 - 1; v <= v1 + 1; v++) {
    const cu = Math.max(u0 + R - u, u - (u1 - R), 0), cv = Math.max(v0 + R - v, v - (v1 - R), 0);
    const wob = Math.sin(u * 0.7 + v * 0.3) * 0.6 + Math.sin(v * 0.9 - u * 0.4) * 0.6;
    if (Math.hypot(cu, cv) > R + wob - 0.3) continue;
    const [x, z] = f.at(u, v);
    cells.set(`${x},${z}`, id);
  }
  return cells;
}

// An open pavilion over spots (u0, v0) +-2 in frame f: posts, a hip roof, a
// lantern; with two chests inside for the tens' team armory.
function pavilion(f, T, cu, cv, top) {
  const P = (u, y, v, id) => f.put(cu + u, y, cv + v, id);
  for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { P(u, 0, v, Math.max(Math.abs(u), Math.abs(v)) === 2 ? T.trim : T.floor); for (let y = 1; y <= 5; y++) P(u, y, v, B.AIR); }
  for (const [u, v] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let y = 1; y <= 3; y++) P(u, y, v, T.id === 'candy' ? (y % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE) : T.post);
  for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) if (Math.max(Math.abs(u), Math.abs(v)) === 2) P(u, 4, v, T.trim);
  hip(f, cu - 2, cu + 2, cv - 2, cv + 2, 4, T.stair, T.cap, T.eave);
  P(0, 0, 0, T.glow);
  P(0, 4, 0, B.LANTERN_HANG);
}

// Island i of the layout L: the body, then every module, the plaza and its
// centrepiece (squads and tens), and a path out to the front edge.
function teamIsland(w, r, T, L, i, addChest) {
  const ang = (i / L.count) * Math.PI * 2;
  const cx = Math.round(C + Math.cos(ang) * L.ring), cz = Math.round(C + Math.sin(ang) * L.ring);
  const tdx = C - cx, tdz = C - cz;
  const [dx, dz] = Math.abs(tdx) > Math.abs(tdz) ? [Math.sign(tdx), 0] : [0, Math.sign(tdz)];
  const F = frame(w, cx, cz, dx, dz, TOP);
  // Module frames: centred at (u, v) of the island, facing in or sideways.
  const mods = L.modules.map(([u, v, face, flip]) => {
    const [x, z] = F.at(u, v);
    const [fu, fv] = face === 'in' ? [1, 0] : face === 'l' ? [0, 1] : [0, -1];
    return frame(w, x, z, dx * fu + F.px * fv, dz * fu + F.pz * fv, TOP, flip);
  });
  let cells;
  if (L.body.blob) {
    const [ru, rv] = L.body.blob;
    cells = blob(cx, cz, dx ? ru : rv, dx ? rv : ru, r, T.top, 0.7);
  } else cells = rectBody(F, r, L.body.rect, T.top);
  for (const m of mods) moduleFootprint(m, cells, T.top);
  rockUnder(w, r, cells, TOP, T, L.depth);
  const pz = L.plaza;
  if (pz) {
    // Plaza paving: a border of pads, a path cross and the lane out front.
    for (let u = pz.u0; u <= pz.u1; u++) for (let v = pz.v0; v <= pz.v1; v++) {
      const edge = u === pz.u0 || u === pz.u1 || v === pz.v0 || v === pz.v1;
      if (edge) F.put(u, 0, v, T.pad);
      else if (v === 0 || u === pz.centre[0]) F.put(u, 0, v, T.path);
    }
    for (let u = pz.u1; u <= pz.front + 1; u++) for (let v = -1; v <= 1; v++) {
      const [x, z] = F.at(u, v);
      if (w.get(x, TOP, z)) F.put(u, 0, v, v ? T.pad : T.path);
    }
  }
  const slots = [], chests = [];
  for (const [k, m] of mods.entries()) {
    const s = buildModule(w, r, T, m, i, addChest, k);
    slots.push({ spawn: s.spawn, cage: s.cage });
    chests.push(...s.chests);
  }
  if (pz) {
    const [pu, pv] = pz.centre;
    if (pz.armory) {
      // The team armory: a pavilion with two hut chests (shared team loot),
      // a big theme tree either side and lamp posts round the plaza.
      pavilion(F, T, pu, pv, TOP);
      chests.push(addChest(...abs(F, pu, 1, pv - 1), 'island', i), addChest(...abs(F, pu, 1, pv + 1), 'island', i));
      F.put(pu - 1, 1, pv, B.CRAFTING); F.put(pu + 1, 1, pv, B.FURNACE);
      const [tu, tv] = pz.trees ?? [pu + 11, 9];
      for (const s of [-1, 1]) { const [x, z] = F.at(tu, s * tv); themeTree(w, r, T, x, TOP + 1, z, true); }
      for (const [u, v] of [[pu - 8, -(pz.v1 - 2)], [pu - 8, pz.v1 - 2], [pu + 6, -(pz.v1 - 2)], [pu + 6, pz.v1 - 2], [pz.u1 - 1, -3], [pz.u1 - 1, 3]]) lampPost(w, ...lampAt(F, u, v), 3, T.fence === B.FENCE_WALNUT ? B.FENCE_WALNUT : B.FENCE, T.lamp === B.SEA_LAMP ? B.SEA_LAMP : B.LANTERN);
    } else {
      // A big theme tree (crystal: a giant amethyst) on a ring of pads.
      for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) if (Math.max(Math.abs(u), Math.abs(v)) === 2) F.put(pu + u, 0, pv + v, T.pad);
      const [x, z] = F.at(pu, pv);
      if (T.id === 'crystal') crystal(w, x, TOP + 1, z, 6, r); else themeTree(w, r, T, x, TOP + 1, z, true);
      for (const [u, v] of [[pz.u1 - 1, -4], [pz.u1 - 1, 4]]) lampPost(w, ...lampAt(F, u, v), 3, T.fence === B.FENCE_WALNUT ? B.FENCE_WALNUT : B.FENCE, T.lamp === B.SEA_LAMP ? B.SEA_LAMP : B.LANTERN);
    }
  }
  tufts(w, r, cells, TOP, T, 0.07);
  const size = L.body.blob ? Math.max(...L.body.blob) : Math.max(...L.body.rect.map(Math.abs));
  return {
    i, cx, cz, theme: T.id, r: size,
    // Where bots wait while they hold the island (the plaza, or the middle).
    home: pz ? (() => { const [x, z] = F.at(pz.centre[0] + 3, 0); return { x: x + 0.5, z: z + 0.5 }; })() : { x: cx + 0.5, z: cz + 0.5 },
    slots, spawn: slots[0].spawn, cage: slots.flatMap((s) => s.cage),
    chests, fluff: B.FLUFF + (i % 8), block: T.block,
  };
}

// ------------------------------------------------------------ satellites

// Satellite k at its own height. Three builds in turn:
//  gazebo     - roofed pavilion with benches, the chest in the middle
//  watchtower - hollow tower with a ladder up to a railed deck (chest on top)
//               and a jump pad beside it
//  arch       - a lantern arch over the chest with a flower bed
function satellite(w, r, T, k, [deg, rad, dy], addChest) {
  const ang = (deg / 180) * Math.PI;
  const cx = Math.round(C + Math.cos(ang) * rad), cz = Math.round(C + Math.sin(ang) * rad);
  const top = TOP + dy;
  const tdx = C - cx, tdz = C - cz;
  const [dx, dz] = Math.abs(tdx) > Math.abs(tdz) ? [Math.sign(tdx), 0] : [0, Math.sign(tdz)];
  const f = frame(w, cx, cz, dx, dz, top);
  const cells = blob(cx, cz, SAT, SAT, r, T.top, 0.8);
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) { const [x, z] = f.at(u, v); cells.set(`${x},${z}`, T.top); }
  rockUnder(w, r, cells, top, T, 1.5);
  const P = f.put;
  const kind = k % 3;
  let chest;
  for (let u = -4; u <= 4; u++) P(u, 0, 0, T.path);
  if (kind === 0) {
    // Gazebo: 5x5 floor, four posts, a hip roof, benches on two sides.
    for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { P(u, 0, v, Math.max(Math.abs(u), Math.abs(v)) === 2 ? T.trim : T.floor); for (let y = 1; y <= 4; y++) P(u, y, v, B.AIR); }
    for (const [u, v] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let y = 1; y <= 3; y++) P(u, y, v, T.id === 'candy' ? (y % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE) : T.post);
    for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) if (Math.max(Math.abs(u), Math.abs(v)) === 2) P(u, 4, v, T.trim);
    hip(f, -2, 2, -2, 2, 4, T.stair, T.cap, T.eave);
    for (const s of [-1, 1]) for (let u = -1; u <= 1; u++) P(u, 1, s * 2, T.fence);
    P(0, 0, 0, T.glow);
    chest = addChest(...abs(f, 0, 1, 0), 'sat', k);
    P(0, 4, 0, B.LANTERN_HANG);
  } else if (kind === 1) {
    // Watchtower: 3x3 hollow tower (door towards the middle), a ladder up to
    // a 7x7 railed deck with lantern posts; jump pad beside it.
    for (let y = 1; y <= 5; y++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      if (!u && !v) { P(u, y, v, B.AIR); continue; }
      const corner = u && v;
      P(u, y, v, corner ? T.post : y === 3 && !u ? T.window : T.wall);
    }
    // A three-high door: bots need the head room to step onto the ladder.
    for (let y = 1; y <= 3; y++) P(1, y, 0, B.AIR);
    for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) P(u, 6, v, Math.max(Math.abs(u), Math.abs(v)) === 3 ? T.trim : T.floor);
    for (const [u, v] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) P(u, 5, v, T.trim);    // brackets under the deck
    ladder(f, 0, 0, 1, 7, 1, 0);
    railRing(f, 3, 7, T.fence, [[3, 0]]);
    // Open deck (no roof: bots chasing someone up here must not end up
    // stranded on top of one): lantern posts on the corners.
    for (const [u, v] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { P(u, 7, v, T.id === 'candy' ? B.CONCRETE_RED : T.post); P(u, 8, v, T.lamp); }
    chest = addChest(...abs(f, -2, 7, -2), 'sat', k);
    P(-2, 7, 2, B.BARREL); P(2, 7, -2, B.CRATE);
    // Jump pad: lands you on the deck through the gap in the railing.
    P(4, 0, 0, B.JUMP_PAD);
    P(4, 0, -1, T.pad); P(4, 0, 1, T.pad); P(5, 0, 0, T.pad);
  } else {
    // Lantern arch over the chest on a little plinth, a flower bed behind.
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) P(u, 0, v, T.pad);
    for (const s of [-1, 1]) for (let y = 1; y <= 4; y++) P(0, y, s * 2, y === 4 ? T.trim : T.wall);
    for (let v = -2; v <= 2; v++) P(0, 5, v, T.trim);
    P(0, 6, 0, T.cap);
    P(0, 4, 0, B.LANTERN_HANG);
    P(0, 4, -1, T.stair + f.face(0, -1)); P(0, 4, 1, T.stair + f.face(0, 1));
    chest = addChest(...abs(f, 0, 1, 0), 'sat', k);
    for (let v = -2; v <= 2; v++) { P(-3, 0, v, B.LOAM); P(-3, 1, v, Math.abs(v) === 2 ? B.HEDGE : pick(r, T.plants.length ? T.plants : [B.TALL_GRASS])); }
    for (const s of [-1, 1]) { P(2, 1, s * 2, T.post); P(2, 2, s * 2, T.lamp); }
    if (T.id === 'crystal') { const [x, z] = f.at(-2, 3); crystal(w, x, top + 1, z, 3, r); }
    else { const [x, z] = f.at(-2, 3); themeTree(w, r, T, x, top + 1, z); }
  }
  tufts(w, r, cells, top, T, 0.06);
  const [gx, gz] = f.at(kind === 1 ? 2 : 3, 0);
  return { k, cx, cz, y: top + 1, chest, goal: { x: gx + 0.5, y: top + 1, z: gz + 0.5 } };
}
const abs = (f, u, y, v) => { const [x, z] = f.at(u, v); return [x, f.base + y, z]; };

// Stepping rocks: small islets between the rings (scenery and a place to
// rest while bridging; every gap still needs blocks).
function steppingRock(w, r, T, x, z, top, rad) {
  const cells = blob(x, z, rad, rad, r, T.top, 0.5);
  rockUnder(w, r, cells, top, T, 1.4);
  const k = r();
  if (k < 0.35) lampPost(w, x, top + 1, z, 2, T.id === 'candy' ? B.FENCE : T.fence === B.FENCE_WALNUT ? B.FENCE_WALNUT : B.FENCE, T.lamp === B.SEA_LAMP ? B.SEA_LAMP : B.LANTERN);
  else if (k < 0.6) { w.put(x, top + 1, z, B.BARREL); w.put(x + 1, top + 1, z, B.CRATE); }
  else if (T.id === 'crystal') crystal(w, x, top + 1, z, 2, r);
  else if (k < 0.85) w.put(x, top + 1, z, pick(r, T.plants.length ? T.plants : [B.TALL_GRASS]));
  tufts(w, r, cells, top, T, 0.15);
}

// ------------------------------------------------------------ the middle

// The middle island: a big blob with a deep tapered underside; the floor is
// painted by fn(dx, dz, d) (d = 0 centre .. 1 rim).
// (midR: the middle's radius for this game; the teams-of-ten layout has a
// bigger middle.)
let midR = MIDR;
function midIsland(w, r, T, fn) {
  const cells = blob(C, C, midR, midR, r, T.top, 1.0);
  rockUnder(w, r, cells, TOP, T, 1.0);
  for (const k of cells.keys()) {
    const [x, z] = k.split(',').map(Number);
    const dx = x - C, dz = z - C;
    const id = fn(dx, dz, Math.hypot(dx, dz) / midR);
    if (id != null) w.put(x, TOP, z, id);
  }
  return cells;
}

const DG = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

// Sunspire Temple: a raised terrace with stairs on all four sides, a
// colonnaded hall (ladders inside), a walkable roof with jade-railed corners
// and a sanctum with a jade pyramid roof and a golden spire. Altar in the
// sanctum; two Diamond chests in the hall corners, two on the roof.
function templeMid(w, r, T, addChest) {
  const cells = midIsland(w, r, T, (dx, dz, d) => (d > 0.8 ? T.top : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? T.path : null));
  const m = frame(w, C, C, 1, 0, TOP);
  const P = m.put;
  const mx = (a, b) => Math.max(Math.abs(a), Math.abs(b));
  // Terrace (y 1) with a trim edge, stairs on the four axes.
  for (let u = -10; u <= 10; u++) for (let v = -10; v <= 10; v++) {
    const d = mx(u, v);
    for (let y = 1; y <= 22; y++) P(u, y, v, B.AIR);
    if (d <= 9) P(u, 1, v, d === 9 ? T.trim : (u + v) % 2 ? T.floor : T.path);
  }
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let o = -2; o <= 2; o++) {
    const px = az ? o : 0, pz = ax ? o : 0;
    P(ax * 10 + px, 1, az * 10 + pz, T.eave + m.face(-ax, -az));
  }
  // Hall walls (|d| = 6, y 2..6), entrances on the axes, gold keystones.
  for (let u = -6; u <= 6; u++) for (let v = -6; v <= 6; v++) {
    if (mx(u, v) !== 6) continue;
    const t = Math.abs(u) === 6 ? Math.abs(v) : Math.abs(u);
    for (let y = 2; y <= 6; y++) {
      let id = t === 6 ? T.post : y === 6 ? T.trim : T.wall;
      if (t <= 1 && y <= 4) id = B.AIR;
      if (t === 0 && y === 5) id = T.accent;
      if (t === 4 && (y === 3 || y === 4)) id = T.window;
      P(u, y, v, id);
    }
  }
  // Colonnade (|d| = 8) under the roof overhang.
  for (let u = -8; u <= 8; u++) for (let v = -8; v <= 8; v++) {
    if (mx(u, v) !== 8) continue;
    const t = Math.abs(u) === 8 ? Math.abs(v) : Math.abs(u);
    if (t % 2 === 0 && t >= 2) for (let y = 2; y <= 6; y++) P(u, y, v, T.post);
  }
  // Roof (y 7) over |d| <= 8 with a trim rim and a railing (gaps over the pads).
  for (let u = -8; u <= 8; u++) for (let v = -8; v <= 8; v++) P(u, 7, v, mx(u, v) === 8 ? T.trim : (mx(u, v) <= 3 ? T.floor : T.path));
  railRing(m, 8, 8, T.fence, [[8, 5], [-8, -5]]);
  // Hall inside: jade floor cross, lantern pedestals, two ladders to the roof.
  for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) if (!u || !v) P(u, 1, v, B.JADE_TILES);
  ladder(m, -5, 2, 2, 8, 1, 0);
  ladder(m, 5, -2, 2, 8, -1, 0);
  P(0, 1, 0, T.glow);
  for (const [sx, sz] of DG) { P(sx * 2, 2, sz * 4, T.trim); P(sx * 2, 3, sz * 4, T.lamp); }
  const mids = [addChest(C - 4, TOP + 2, C - 4, 'mid', 0), addChest(C + 4, TOP + 2, C + 4, 'mid', 0)];
  for (const [dx, dz] of [[-4, -4], [4, 4]]) { P(dx - Math.sign(dx), 2, dz, B.POT_YELLOW); }
  // Sanctum (|d| = 3, y 8..12) on the roof, doors on the axes.
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {
    if (mx(u, v) !== 3) continue;
    const t = Math.abs(u) === 3 ? Math.abs(v) : Math.abs(u);
    for (let y = 8; y <= 12; y++) {
      let id = t === 3 ? T.post : y === 12 ? T.trim : T.wall;
      if (t === 0 && y <= 9) id = B.AIR;
      if (t === 0 && y === 10) id = T.accent;
      P(u, y, v, id);
    }
  }
  const altar = addChest(C, TOP + 8, C, 'altar', 0);
  P(0, 7, 0, T.glow);
  for (const [sx, sz] of DG) P(sx * 2, 8, sz * 2, B.POT_YELLOW);
  hip(m, -3, 3, -3, 3, 13, T.stair, T.roofBlock, T.eave);
  for (let y = 17; y <= 19; y++) P(0, y, 0, T.accent);
  P(0, 20, 0, B.LANTERN);
  P(0, 12, 0, B.LANTERN_HANG);
  // Two roof Diamond chests in railed corners with lanterns.
  mids.push(addChest(C + 7, TOP + 8, C - 7, 'mid', 0), addChest(C - 7, TOP + 8, C + 7, 'mid', 0));
  for (const [sx, sz] of DG) { P(sx * 8, 9, sz * 8, T.lamp); }
  // Jump pads up to the roof (through the railing gaps), lit plinths.
  for (const [u, v] of [[9, 5], [-9, -5]]) { P(u, 1, v, B.JUMP_PAD); }
  // Garden: cherry trees and lanterns on the lawn beyond the terrace.
  for (const [sx, sz] of DG) themeTree(w, r, T, C + sx * 13, TOP + 1, C + sz * 12, true);
  for (const [u, v] of [[13, 3], [13, -3], [-13, 3], [-13, -3], [3, 13], [-3, 13], [3, -13], [-3, -13]]) { P(u, 1, v, T.wall); P(u, 2, v, T.trim); P(u, 3, v, T.lamp); }
  tufts(w, r, cells, TOP, T, 0.12);
  return { altar, mids, goal: { x: C + 0.5, y: TOP + 2, z: C + 3.5 }, lobby: { x: C + 0.5, y: TOP + 8, z: C + 5.5, yaw: 0 } };
}

// Old Windmill: a cobble drum with a railed gallery (y 6), a plaster upper
// drum with floors, a central oak shaft with ladders, a dark cap and four
// sails, around a market square with stalls. Altar on the top floor; Diamond
// chests on the ground floor, the gallery and in two market stalls.
function windmillMid(w, r, T, addChest) {
  const cells = midIsland(w, r, T, (dx, dz, d) => (d > 0.72 ? T.top : d > 0.62 ? T.pad : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? T.path : (dx + dz) % 3 === 0 ? B.COBBLE : B.STONE_TILES));
  const m = frame(w, C, C, 1, 0, TOP);
  const P = m.put;
  const dist = (u, v) => Math.hypot(u, v);
  for (let u = -8; u <= 8; u++) for (let v = -8; v <= 8; v++) for (let y = 1; y <= 26; y++) P(u, y, v, B.AIR);
  // Lower drum (walls r 3.5..4.5, y 1..5), doors on +u and -u.
  for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) {
    const d = dist(u, v);
    if (d <= 3.5) P(u, 0, v, T.floor);
    if (d > 3.5 && d <= 4.6) for (let y = 1; y <= 5; y++) {
      let id = (y === 1 || y === 5) ? B.STONE_TILES : B.COBBLE;
      if (Math.abs(v) === 0 && y <= 2) id = B.AIR;
      if ((Math.abs(u) === 0 || Math.abs(u) === Math.abs(v)) && y === 3 && v) id = T.window;
      P(u, y, v, id);
    }
  }
  // Gallery floor (y 6) out to r 6.6 with a railing (gaps over the pads).
  const gaps = new Set(['4,4', '4,5', '5,4', '-4,-4', '-4,-5', '-5,-4']);
  for (let u = -7; u <= 7; u++) for (let v = -7; v <= 7; v++) {
    const d = dist(u, v);
    if (d <= 6.6) P(u, 6, v, d > 5.6 ? T.trim : T.floor);
    if (d > 5.6 && d <= 6.6 && !gaps.has(`${u},${v}`)) P(u, 7, v, T.fence);
  }
  // Gallery brackets under the floor edge.
  for (const [u, v] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4, -4], [-4, 4]]) P(u, 5, v, T.trim);
  // Upper drum (walls r 2.5..3.5, y 7..14), floors at 12, a door to the gallery.
  for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) {
    const d = dist(u, v);
    if (d > 2.5 && d <= 3.6) for (let y = 7; y <= 14; y++) {
      let id = (u === v || u === -v) ? T.post : y === 12 ? T.trim : T.wall;
      if (v === 0 && u > 0 && y <= 8) id = B.AIR;
      if (v === 0 && u < 0 && y === 10) id = T.window;
      if (u === 0 && (y === 9 || y === 13)) id = T.window;
      P(u, y, v, id);
    }
    if (d <= 2.5) P(u, 12, v, T.floor);
  }
  // Central shaft and ladders.
  for (let y = 1; y <= 15; y++) P(0, y, 0, B.OAK_LOG);
  ladder(m, 1, 0, 1, 7, 1, 0);
  P(1, 6, 0, B.LADDER + m.face(1, 0));
  ladder(m, -1, 0, 7, 13, -1, 0);
  // Cap: a dark hip roof with a little lantern finial.
  hip(m, -3, 3, -3, 3, 15, T.stair, T.cap, T.eave);
  P(0, 19, 0, B.FENCE_DARK); P(0, 20, 0, B.LANTERN);
  // Sails on the +u side: axle, hub and four arms with cloth (pinwheel).
  for (let u = 3; u <= 7; u++) P(u, 13, 0, B.OAK_LOG);
  P(7, 13, 0, B.PLANKS_DARK);
  for (let k = 1; k <= 8; k++) {
    P(7, 13 + k, 0, B.FENCE_DARK); P(7, 13 - k, 0, B.FENCE_DARK);
    P(7, 13, k, B.FENCE_DARK); P(7, 13, -k, B.FENCE_DARK);
    if (k >= 3) {
      P(7, 13 + k, 1, B.FLUFF_WHITE); P(7, 13 + k, 2, B.FLUFF_WHITE);
      P(7, 13 - k, -1, B.FLUFF_WHITE); P(7, 13 - k, -2, B.FLUFF_WHITE);
      P(7, 12, k, B.FLUFF_WHITE); P(7, 11, k, B.FLUFF_WHITE);
      P(7, 14, -k, B.FLUFF_WHITE); P(7, 15, -k, B.FLUFF_WHITE);
    }
  }
  // Inside: millstone and sacks; chests.
  P(-2, 1, 2, B.HAY); P(-2, 1, -2, B.BARREL); P(-1, 1, -2, B.CRATE);
  const mids = [addChest(C + 2, TOP + 1, C + 2, 'mid', 0)];
  mids.push(addChest(C - 5, TOP + 7, C, 'mid', 0));
  P(-5, 7, 1, B.BARREL); P(-5, 7, -1, B.CRATE_SMALL);
  const altar = addChest(C + 1, TOP + 13, C + 1, 'altar', 0);
  P(-1, 13, 1, B.HAY); P(1, 13, -1, B.BARREL); P(0, 14, -2, B.LANTERN_HANG);
  // Jump pads up to the gallery.
  for (const [u, v] of [[5, 5], [-5, -5]]) { P(u, 0, v, B.JUMP_PAD); }
  // Market stalls on the diagonals (two hold Diamond chests).
  const stall = (cu, cv, awning, chestHere) => {
    const s = frame(w, C + cu, C + cv, Math.sign(-cu) || 1, 0, TOP);
    for (const [a, b] of [[-1, -2], [-1, 2], [1, -2], [1, 2]]) for (let y = 1; y <= 3; y++) s.put(a, y, b, B.FENCE_DARK);
    for (let a = -1; a <= 1; a++) for (let b = -2; b <= 2; b++) s.put(a, 4, b, B.SLAB_DARK);
    for (let b = -2; b <= 2; b++) s.put(2, 3, b, awning + s.face(1, 0));
    for (let b = -1; b <= 1; b++) s.put(1, 1, b, B.COUNTER + s.face(1, 0));
    s.put(-1, 1, -1, B.CRATE_FRUIT); s.put(-1, 1, 1, B.BARREL);
    if (chestHere) { const [x, z] = s.at(0, 0); return addChest(x, TOP + 1, z, 'mid', 0); }
    s.put(0, 1, 0, B.CRATE_FRUIT); s.put(-1, 2, 1, B.CRATE_SMALL);
    return null;
  };
  const sA = stall(-11, 6, B.AWNING_RED, true), sB = stall(11, -6, B.AWNING_GREEN, true);
  stall(-11, -7, B.AWNING_BLUE, false); stall(11, 7, B.AWNING_RED, false);
  mids.push(sA, sB);
  // A well, lamp posts, flower beds and oak trees round the square.
  for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (u || v) { P(u - 9, 1, v + 12, B.COBBLE); }
  P(-9, 1, 12, B.WATER); P(-10, 2, 12, B.FENCE); P(-8, 2, 12, B.FENCE); P(-10, 3, 12, B.SLAB_DARK); P(-9, 3, 12, B.SLAB_DARK); P(-8, 3, 12, B.SLAB_DARK);
  for (const [u, v] of [[9, 9], [-9, -9], [9, -9], [-9, 9]]) lampPost(w, C + u, TOP + 1, C + v, 3, B.FENCE_DARK, B.LANTERN);
  for (const [u, v] of [[14, 3], [-14, -3], [3, -14], [-4, 14], [12, 10], [-12, -10]]) themeTree(w, r, T, C + u, TOP + 1, C + v, true);
  for (const [u, v] of [[8, 2], [8, 3], [-8, -2], [-8, -3], [2, -8], [3, -8]]) { P(u, 1, v, B.HEDGE); P(u, 2, v, (u + v) % 2 ? B.FLOWER_RED : B.FLOWER_YELLOW); }
  tufts(w, r, cells, TOP, T, 0.1);
  return { altar, mids, goal: { x: C - 2.5, y: TOP + 1, z: C + 0.5 }, lobby: { x: C - 4.5, y: TOP + 7, z: C + 1.5, yaw: 0 } };
}

// Crystal Spire: a two-tier basalt spire (balcony at y 6 reached by an
// outside ladder or jump pads, a railed top platform reached by a ladder
// inside the upper tier) crowned with a giant amethyst, two geode caves and
// crystal clusters around. Altar on the top platform; Diamond chests on the
// ground floor, the balcony and in the two geodes.
function crystalMid(w, r, T, addChest) {
  const cells = midIsland(w, r, T, (dx, dz, d) => (d > 0.78 ? T.top : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? T.path : (dx * 7 + dz * 3) % 11 === 0 ? T.glow : B.BASALT_POLISHED));
  const m = frame(w, C, C, 1, 0, TOP);
  const P = m.put;
  const mx = (a, b) => Math.max(Math.abs(a), Math.abs(b));
  for (let u = -6; u <= 6; u++) for (let v = -6; v <= 6; v++) for (let y = 1; y <= 26; y++) P(u, y, v, B.AIR);
  // Tier 1: walls |d| = 3, y 1..5; doors on -u, +v, -v.
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {
    if (mx(u, v) < 3) { P(u, 0, v, T.floor); continue; }
    const t = Math.abs(u) === 3 ? Math.abs(v) : Math.abs(u);
    for (let y = 1; y <= 5; y++) {
      let id = t === 3 ? T.post : y === 5 ? T.trim : T.wall;
      if (t === 0 && y <= 2 && !(u === 3)) id = B.AIR;
      if (t === 2 && y === 3) id = T.window;
      P(u, y, v, id);
    }
  }
  // Balcony floor (y 6) out to |d| = 5, railing at |d| = 5 (gaps over the pads).
  for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) P(u, 6, v, mx(u, v) >= 4 ? T.trim : T.floor);
  railRing(m, 5, 7, T.fence, [[5, 3], [-5, -3]]);
  for (const [sx, sz] of DG) { P(sx * 5, 8, sz * 5, T.glow); for (let y = 1; y <= 5; y++) P(sx * 4, y, sz * 4, y === 5 ? T.trim : T.post); }
  ladder(m, 4, 0, 1, 7, 1, 0);
  // Tier 2: walls |d| = 2, y 7..13, door to the balcony (+u), ladder inside.
  for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) {
    if (mx(u, v) < 2) continue;
    const corner = Math.abs(u) === 2 && Math.abs(v) === 2;
    for (let y = 7; y <= 13; y++) {
      let id = corner ? T.post : y === 13 ? T.trim : T.wall;
      if (u === 2 && v === 0 && y <= 8) id = B.AIR;
      if (!corner && (u === 0 || v === 0) && y === 11 && u !== 2) id = T.window;
      P(u, y, v, id);
    }
  }
  ladder(m, 1, 1, 7, 15, -1, 0);
  // Top platform (y 14) out to |d| = 3 with a railing, the giant amethyst.
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) P(u, 14, v, mx(u, v) === 3 ? T.trim : T.floor);
  P(1, 14, 1, B.LADDER + m.face(-1, 0));
  railRing(m, 3, 15, T.fence);
  // The giant amethyst: a glowing core in a glassy shell, widest in the middle.
  for (let y = 15; y <= 25; y++) {
    P(0, y, 0, CRY);
    const rr = y >= 17 && y <= 22 ? 1 : 0;
    if (rr) for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) P(ax, y, az, y >= 18 && y <= 21 ? CRY : CRY2);
    if (y >= 18 && y <= 21) for (const [ax, az] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (Math.abs(ax) + Math.abs(az) === 2 && (y === 19 || y === 20 || Math.abs(ax) === 1)) P(ax, y, az, CRY2);
  }
  for (let y = 15; y <= 16; y++) P(-1, y, -1, CRY2);
  const altar = addChest(C - 2, TOP + 15, C + 1, 'altar', 0);
  // Ground floor and balcony chests.
  const mids = [addChest(C - 2, TOP + 1, C - 2, 'mid', 0), addChest(C - 4, TOP + 7, C - 4, 'mid', 0)];
  P(-2, 1, 2, CRY); P(2, 1, -2, T.glow);
  // Jump pads up to the balcony.
  for (const [u, v] of [[6, 3], [-6, -3]]) P(u, 0, v, B.JUMP_PAD);
  // Two geode caves: half-domes of basalt lined with amethyst, a chest inside.
  const geode = (cu, cv, open) => {
    for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) for (let y = 0; y <= 4; y++) {
      const d = Math.hypot(u, v, y * 1.1);
      if (d > 4.3) continue;
      const shell = d > 3.3;
      const inFront = Math.sign(u) === open[0] && Math.abs(v) <= 1 && open[0] !== 0 || Math.sign(v) === open[1] && Math.abs(u) <= 1 && open[1] !== 0;
      if (y === 0) { P(cu + u, 0, cv + v, d > 3.3 ? T.wall : T.floor); continue; }
      if (shell && !(inFront && y <= 2)) P(cu + u, y, cv + v, d > 3.9 ? T.wall : (u + v + y) % 3 ? CRY2 : CRY);
      else P(cu + u, y, cv + v, B.AIR);
    }
    P(cu, 0, cv, T.glow);
    return addChest(C + cu - open[0], TOP + 1, C + cv - open[1], 'mid', 0);
  };
  mids.push(geode(-11, 7, [1, 0]), geode(11, -7, [-1, 0]));
  // Crystal clusters and glowing posts around the plaza.
  for (const [u, v, h] of [[9, 9, 6], [-9, -9, 5], [13, 2, 4], [-13, -2, 4], [3, 12, 5], [-4, -12, 6], [7, -12, 3], [-7, 12, 3]]) crystal(w, C + u, TOP + 1, C + v, h, r);
  for (const [u, v] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) { P(u, 1, v + (u ? 2 : 0), T.post); P(u, 2, v + (u ? 2 : 0), T.glow); }
  tufts(w, r, cells, TOP, T, 0.1);
  return { altar, mids, goal: { x: C - 4.5, y: TOP + 1, z: C + 0.5 }, lobby: { x: C + 0.5, y: TOP + 7, z: C + 4.5, yaw: 0 } };
}

// Giant Autumn Tree: a 3x3 walnut trunk with flared roots, a big deck on
// stilts (y 6) with a lookout nook, a small top deck (y 12) under a wide
// orange canopy, ladders on the trunk. Altar on the top deck; Diamond chests
// between the roots, in the lookout nook, under the deck by the hay and in a
// cider shed.
function treeMid(w, r, T, addChest) {
  const cells = midIsland(w, r, T, (dx, dz, d) => (d > 0.5 ? (r() < 0.25 ? B.PODZOL : T.top) : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? T.path : r() < 0.4 ? B.PODZOL : T.top));
  const m = frame(w, C, C, 1, 0, TOP);
  const P = m.put;
  const LOG = B.WALNUT_LOG, PL = B.WALNUT_PLANKS, BEAM = B.LOG_DARK, RAIL = B.FENCE_WALNUT;
  for (let u = -7; u <= 7; u++) for (let v = -7; v <= 7; v++) for (let y = 1; y <= 30; y++) P(u, y, v, B.AIR);
  // Trunk and roots.
  for (let y = 1; y <= 20; y++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) P(u, y, v, LOG);
  for (const [u, v, h] of [[0, 2, 3], [0, -2, 3], [-2, 0, 3], [0, 3, 1], [0, -3, 1], [-3, 0, 1], [2, 1, 2], [2, -1, 1]]) for (let y = 1; y <= h; y++) P(u, y, v, LOG);
  // Deck 1 (y 6, |d| <= 5) on corner stilts, beams round the edge, railing.
  for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) {
    if (Math.abs(u) <= 1 && Math.abs(v) <= 1) continue;
    P(u, 6, v, Math.max(Math.abs(u), Math.abs(v)) === 5 ? BEAM : PL);
  }
  for (const [sx, sz] of DG) for (let y = 1; y <= 5; y++) P(sx * 5, y, sz * 5, BEAM);
  railRing(m, 5, 7, RAIL, [[5, 2], [-5, -2], [5, 3], [-5, -3]]);
  // Ladder 1 on the +u face of the trunk (ground -> deck 1).
  ladder(m, 2, 0, 1, 7, 1, 0);
  // Lookout nook on deck 1 (-u side): slab awning on posts, bench, chest.
  for (const [u, v] of [[-5, -2], [-5, 2], [-3, -2], [-3, 2]]) for (let y = 7; y <= 9; y++) P(u, y, v, RAIL);
  for (let u = -5; u <= -3; u++) for (let v = -2; v <= 2; v++) P(u, 10, v, B.SLAB_WALNUT);
  const mids = [addChest(C - 4, TOP + 7, C, 'mid', 0)];
  P(-4, 7, -1, B.BARREL); P(-4, 7, 1, B.BENCH_WALNUT + m.face(1, 0)); P(-4, 9, 0, B.LANTERN_HANG);
  // Deck 2 (y 12, |d| <= 3), ladder 2 on the -v face of the trunk.
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {
    if (Math.abs(u) <= 1 && Math.abs(v) <= 1) continue;
    P(u, 12, v, Math.max(Math.abs(u), Math.abs(v)) === 3 ? BEAM : PL);
  }
  railRing(m, 3, 13, RAIL);
  ladder(m, 0, -2, 7, 13, 0, -1);
  // Brackets under deck 2.
  for (const [u, v] of [[2, 2], [-2, 2], [2, -2], [-2, -2]]) P(u, 11, v, RAIL);
  const altar = addChest(C + 2, TOP + 13, C + 2, 'altar', 0);
  for (const [sx, sz] of DG) P(sx * 3, 14, sz * 3, B.LANTERN);
  // Branches and canopy (leaves start at y 16, over the top deck's headroom).
  for (const [sx, sz] of DG) {
    for (let k = 1; k <= 5; k++) P(sx * (1 + k), 15 + Math.floor(k / 2), sz * (1 + k), BEAM);
    blobLeaves(w, r, C + sx * 6, TOP + 19, C + sz * 6, 4.2);
  }
  blobLeaves(w, r, C, TOP + 22, C, 6.6);
  // Hanging leaves and lanterns under the canopy.
  for (let n = 0; n < 14; n++) {
    const u = Math.floor(r() * 15) - 7, v = Math.floor(r() * 15) - 7;
    if (Math.max(Math.abs(u), Math.abs(v)) <= 3) continue;
    let y = 24;
    while (y > 15 && !(m.get(u, y, v) === B.LEAF_AUTUMN)) y--;
    if (y <= 15) continue;
    for (let k = 1; k <= 2; k++) if (!m.get(u, y - k, v)) P(u, y - k, v, k === 2 && n % 3 === 0 ? B.LANTERN_HANG : B.LEAF_AUTUMN);
  }
  // Under deck 1: hay and the third chest; between the roots: the fourth.
  P(4, 1, -4, B.HAY); P(3, 1, -4, B.HAY); P(4, 2, -4, B.HAY); P(4, 1, -3, B.PUMPKIN);
  mids.push(addChest(C + 3, TOP + 1, C - 3, 'mid', 0));
  mids.push(addChest(C - 2, TOP + 1, C + 2, 'mid', 0));
  P(-2, 1, -2, B.MUSHROOM);
  // Cider shed on the lawn: posts, a walnut gable roof, barrels
  // and the fifth chest.
  for (let u = -12; u <= -9; u++) for (let v = 6; v <= 9; v++) { P(u, 0, v, PL); for (let y = 1; y <= 7; y++) P(u, y, v, B.AIR); }
  for (const [u, v] of [[-12, 6], [-12, 9], [-9, 6], [-9, 9]]) for (let y = 1; y <= 3; y++) P(u, y, v, BEAM);
  for (let v = 7; v <= 8; v++) for (let y = 1; y <= 3; y++) P(-12, y, v, PL);
  for (let u = -12; u <= -9; u++) for (const v of [6, 9]) P(u, 4, v, BEAM);
  gable(m, -12, -9, 6, 9, 4, B.STAIRS_WALNUT, PL, PL);
  for (let v = 7; v <= 8; v++) P(-9, 4, v, BEAM);
  mids.push(addChest(C - 11, TOP + 1, C + 8, 'mid', 0));
  P(-11, 1, 7, B.BARREL_DARK); P(-11, 2, 7, B.BARREL_DARK); P(-10, 1, 9, B.CRATE_FRUIT); P(-10, 3, 7, B.LANTERN_HANG);
  // Jump pads up to deck 1 (through the railing gaps).
  for (const [u, v] of [[6, 2], [-6, -2]]) P(u, 0, v, B.JUMP_PAD);
  // Orchard rows, pumpkin patch, cider barrels, a scarecrow.
  for (const [u, v] of [[11, 8], [11, -8], [-6, 13], [-11, -8], [8, 12], [-8, -12], [14, 0], [-14, 0]]) themeTree(w, r, T, C + u, TOP + 1, C + v, false);
  for (let u = 8; u <= 11; u++) for (let v = 2; v <= 4; v++) if ((u + v) % 2 === 0) P(u, 1, v, B.PUMPKIN);
  for (const [u, v] of [[-8, 5], [-7, 6]]) P(u, 1, v, B.BARREL_DARK);
  P(9, 1, -3, B.FENCE); P(9, 2, -3, B.HAY); P(9, 3, -3, B.PUMPKIN); P(9, 2, -2, B.FENCE); P(9, 2, -4, B.FENCE);
  for (const [u, v] of [[8, 8], [-8, -8], [8, -8], [-8, 8]]) lampPost(w, C + u, TOP + 1, C + v, 2, RAIL, B.LANTERN);
  tufts(w, r, cells, TOP, T, 0.12);
  return { altar, mids, goal: { x: C + 3.5, y: TOP + 1, z: C + 0.5 }, lobby: { x: C + 3.5, y: TOP + 7, z: C + 3.5, yaw: 0 } };
}

// A round clump of autumn leaves (only into empty cells).
function blobLeaves(w, r, x, y, z, rad) {
  const R = Math.ceil(rad);
  for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const d = Math.hypot(dx, dy * 1.5, dz);
    if (d > rad || (d > rad - 1 && r() < 0.3)) continue;
    if (!w.get(x + dx, y + dy, z + dz)) w.put(x + dx, y + dy, z + dz, r() < 0.06 ? B.LEAF : B.LEAF_AUTUMN);
  }
}

// Candy Castle: a pink keep with icing trim, candy-cane gates, a second floor
// (ladders, two balconies reached by jump pads), a crenellated roof terrace,
// four striped turrets with cone roofs and a central lollipop tower with a
// lookout. Altar in the lookout; Diamond chests on the ground floor, upstairs,
// on the roof terrace and in the gumdrop garden.
function candyMid(w, r, T, addChest) {
  const cells = midIsland(w, r, T, (dx, dz, d) => (d > 0.75 ? T.top : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? T.path : (Math.abs(dx) + Math.abs(dz)) % 2 ? B.CONCRETE_PINK : B.CONCRETE_WHITE));
  const m = frame(w, C, C, 1, 0, TOP);
  const P = m.put;
  const mx = (a, b) => Math.max(Math.abs(a), Math.abs(b));
  const WALL = B.TERRA_PINK, ICE = B.CONCRETE_WHITE, ROOF = B.STAIRS_CONCRETE_MAGENTA, ROOFB = B.CONCRETE_MAGENTA;
  const cane = (y) => (y % 2 ? B.CONCRETE_RED : B.CONCRETE_WHITE);
  for (let u = -8; u <= 8; u++) for (let v = -8; v <= 8; v++) for (let y = 1; y <= 28; y++) P(u, y, v, B.AIR);
  // Keep walls (|d| = 5, y 1..9), gates on the axes.
  for (let u = -5; u <= 5; u++) for (let v = -5; v <= 5; v++) {
    if (mx(u, v) < 5) { P(u, 0, v, B.CHERRY_PLANKS); continue; }
    const t = Math.abs(u) === 5 ? Math.abs(v) : Math.abs(u);
    for (let y = 1; y <= 9; y++) {
      let id = (y === 5 || y === 9) ? ICE : WALL;
      if (t <= 1 && y <= 3) id = B.AIR;
      if (t === 3 && (y === 2 || y === 7)) id = B.GLASS_PINK;
      if (t === 0 && y === 4) id = ICE;
      P(u, y, v, id);
    }
  }
  // Candy-cane pillars at the gates.
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const s of [-1, 1]) {
    const u = ax * 6 + (az ? s * 2 : 0), v = az * 6 + (ax ? s * 2 : 0);
    for (let y = 1; y <= 5; y++) P(u, y, v, cane(y));
    P(u, 6, v, T.lamp);
  }
  // Second floor (y 5), ladders, balconies on +v and -v (y 5) with doors.
  for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) P(u, 5, v, B.CHERRY_PLANKS);
  ladder(m, -4, 3, 1, 6, 1, 0);
  ladder(m, 4, -3, 1, 6, -1, 0);
  for (const s of [-1, 1]) {
    for (let u = -3; u <= 3; u++) for (const v of [s * 6, s * 7]) P(u, 5, v, Math.abs(u) === 3 || v === s * 7 ? ICE : B.CHERRY_PLANKS);
    for (let u = -3; u <= 3; u++) if (u !== 2 * s) P(u, 6, s * 8, B.PICKET_FENCE);
    for (const u of [-3, 3]) P(u, 6, s * 7, B.PICKET_FENCE);
    P(-3, 6, s * 8, B.PICKET_FENCE); P(3, 6, s * 8, B.PICKET_FENCE);
    P(0, 6, s * 5, B.AIR); P(0, 7, s * 5, B.AIR);
    P(2 * s, 0, s * 9, B.JUMP_PAD);
  }
  // Roof terrace (y 10, |d| <= 6) with crenellations, a ladder up from floor 2.
  for (let u = -6; u <= 6; u++) for (let v = -6; v <= 6; v++) {
    const d = mx(u, v);
    P(u, 10, v, d === 6 ? ICE : B.CONCRETE_PINK);
    if (d === 6) P(u, 11, v, (u + v) % 2 ? WALL : B.AIR);
  }
  ladder(m, 4, 3, 6, 11, -1, 0);
  // Central lollipop tower: hollow 3x3 (y 11..17), ladder up the middle.
  for (let y = 11; y <= 17; y++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
    if (!u && !v) continue;
    P(u, y, v, u && v ? cane(y) : y === 14 ? B.GLASS_PINK : WALL);
  }
  for (let y = 11; y <= 13; y++) P(1, y, 0, B.AIR);   // three high: head room to step onto the ladder
  ladder(m, 0, 0, 11, 19, 1, 0);
  // Lookout (y 18, |d| <= 3) with a railing, corner posts and a cone roof.
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) if (u || v) P(u, 18, v, mx(u, v) === 3 ? ICE : (u + v) % 2 ? B.CONCRETE_PINK : ICE);
  for (const [sx, sz] of DG) P(sx * 2, 17, sz * 2, ICE);      // brackets
  railRing(m, 3, 19, B.PICKET_FENCE);
  for (const [sx, sz] of DG) for (let y = 19; y <= 20; y++) P(sx * 3, y, sz * 3, cane(y));
  hip(m, -3, 3, -3, 3, 21, ROOF, ROOFB, B.STAIRS_CONCRETE_WHITE);
  P(0, 20, 0, B.LANTERN_HANG);
  // Lollipop finial.
  for (let y = 25; y <= 26; y++) P(0, y, 0, B.FENCE);
  for (const [dv, dy] of [[0, 27], [1, 27], [-1, 27], [0, 28], [0, 26]]) P(0, dy, dv, dv === 0 && dy === 27 ? B.CONCRETE_YELLOW : B.CONCRETE_LIGHT_BLUE);
  const altar = addChest(C + 2, TOP + 19, C + 2, 'altar', 0);
  // Corner turrets: striped 3x3 towers with cone roofs.
  for (const [sx, sz] of DG) {
    const cu = sx * 6, cv = sz * 6;
    for (let y = 1; y <= 12; y++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) P(cu + u, y, cv + v, y % 3 === 0 ? ICE : WALL);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) P(cu + u, 7, cv + v, (u && v) ? WALL : B.GLASS_PINK);
    hip(m, cu - 1, cu + 1, cv - 1, cv + 1, 13, ROOF, ROOFB, B.STAIRS_CONCRETE_WHITE);
    P(cu, 16, cv, B.FENCE); P(cu, 17, cv, B.CONCRETE_LIGHT_BLUE);
  }
  // Chests: ground floor, upstairs, roof terrace, gumdrop garden.
  const mids = [addChest(C + 3, TOP + 1, C + 3, 'mid', 0), addChest(C - 3, TOP + 6, C - 3, 'mid', 0), addChest(C - 4, TOP + 11, C + 4, 'mid', 0)];
  P(3, 1, -3, B.SOFA_PINK + m.face(-1, 0)); P(-3, 1, -3, B.TABLE_CHERRY); P(0, 4, 0, B.LANTERN_HANG);
  P(3, 6, 3, B.SOFA_LIGHT_BLUE + m.face(-1, 0)); P(-3, 6, 3, B.CUPBOARD_CHERRY + m.face(1, 0));
  // Gumdrop garden on the lawn (+u -v), a chest in a picket-fenced corner.
  for (let u = 9; u <= 13; u++) for (let v = -12; v <= -8; v++) if (Math.max(Math.abs(u - 11), Math.abs(v + 10)) === 2) P(u, 1, v, B.PICKET_FENCE);
  P(11, 1, -8, B.AIR);
  mids.push(addChest(C + 11, TOP + 1, C - 10, 'mid', 0));
  for (const [u, v, id] of [[10, -11, B.CONCRETE_LIME], [12, -11, B.CONCRETE_ORANGE], [12, -9, B.CONCRETE_LIGHT_BLUE], [10, -9, B.CONCRETE_YELLOW]]) P(u, 1, v, id);
  // Cotton candy trees and lollipops round the lawn.
  for (const [u, v] of [[-12, 9], [12, 10], [-13, -8], [9, 13], [-9, -13], [14, -2]]) themeTree(w, r, T, C + u, TOP + 1, C + v, true);
  for (const [u, v] of [[8, 0], [-8, 0], [0, 10], [0, -10]]) {
    const uu = u + (u ? 0 : 2), vv = v + (v ? 0 : 2);
    for (let y = 1; y <= 3; y++) P(uu, y, vv, B.FENCE);
    P(uu, 4, vv, T.lamp);
  }
  tufts(w, r, cells, TOP, T, 0.1);
  return { altar, mids, goal: { x: C + 0.5, y: TOP + 1, z: C + 2.5 }, lobby: { x: C + 0.5, y: TOP + 11, z: C + 3.5, yaw: 0 } };
}

const MIDS = { temple: templeMid, village: windmillMid, crystal: crystalMid, orchard: treeMid, candy: candyMid };
export const SW_LANDMARK = { temple: 'Sunspire Temple', village: 'Old Windmill', crystal: 'Crystal Spire', orchard: 'Giant Autumn Tree', candy: 'Candy Castle' };

// ------------------------------------------------------------ the whole map

// Extra Diamond chests on the lawn of the bigger middle (teams of ten): a
// paved plinth with lamp posts, away from the landmark and the lanes.
function lawnChest(w, r, T, u, v, addChest) {
  const f = frame(w, C, C, 1, 0, TOP);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { f.put(u + a, 0, v + b, a || b ? T.pad : T.glow); for (let y = 1; y <= 4; y++) f.put(u + a, y, v + b, B.AIR); }
  const chest = addChest(C + u, TOP + 1, C + v, 'mid', 0);
  for (const s of [-1, 1]) { f.put(u + s * 2, 0, v, T.pad); lampPost(w, C + u + s * 2, TOP + 1, C + v, 2, T.fence === B.FENCE_WALNUT ? B.FENCE_WALNUT : B.FENCE, T.lamp === B.SEA_LAMP ? B.SEA_LAMP : B.LANTERN); }
  return chest;
}

// teamSize picks the layout (1 solo, 2 duos, 4 squads, 10 teams of ten).
export function buildSkywarsMap(w, r, themeId, teamSize = 1) {
  const T = SW_THEMES[themeId] ?? SW_THEMES.temple;
  const L = swLayout(teamSize);
  const chestInfo = {};
  // Chest tier by place: islands wood, satellites gold, the middle diamond.
  const addChest = (x, y, z, kind, owner, slot) => {
    w.put(x, y, z, kind === 'sat' ? B.GOLD_CHEST : kind === 'mid' || kind === 'altar' ? B.DIAMOND_CHEST : B.CHEST);
    chestInfo[ckey(x, y, z)] = slot == null ? { kind, owner } : { kind, owner, slot };
    return { x, y, z, key: ckey(x, y, z) };
  };
  midR = L.midR;
  const mid = MIDS[T.id](w, r, T, addChest);
  if (L.midR > MIDR) for (const [u, v] of [[18, 7], [-18, -7], [7, -18], [-7, 18]]) mid.mids.push(lawnChest(w, r, T, u, v, addChest));
  midR = MIDR;
  const sats = L.sats.map((sp, k) => satellite(w, r, T, k, sp, addChest));
  const islands = [];
  for (let i = 0; i < L.count; i++) islands.push(teamIsland(w, r, T, L, i, addChest));
  // Stepping rocks on the lines from the islands to the middle (scenery and
  // a place to rest while bridging; every gap still needs blocks).
  for (const [deg, rad, dy, size] of L.rocks) {
    const a = (deg / 180) * Math.PI;
    steppingRock(w, r, T, Math.round(C + Math.cos(a) * rad), Math.round(C + Math.sin(a) * rad), TOP + dy, size);
  }
  // A few drifting rocks far below for depth.
  for (let k = 0; k < 14; k++) {
    const ang = r() * Math.PI * 2, rad = 26 + r() * 80;
    const x = Math.round(C + Math.cos(ang) * rad), z = Math.round(C + Math.sin(ang) * rad);
    rockIsland(w, x, TOP - 16 - Math.floor(r() * 8), z, 1 + Math.floor(r() * 2), r, { grass: T.top, dirt: T.soil, stone: T.rock, depth: 1.6, ores: 0, deco: false });
  }
  return {
    theme: T.id, name: SW_NAMES[T.id][L.id] ?? T.name, landmark: SW_LANDMARK[T.id], layout: L.id, teamSize,
    islands, sats, mid, chestInfo, midR: L.midR,
    lobby: mid.lobby,
    spawns: islands.flatMap((s) => s.slots.map((sl) => sl.spawn)),
    voidY: VOID_Y, buildLimit: BUILD_LIMIT,
  };
}
