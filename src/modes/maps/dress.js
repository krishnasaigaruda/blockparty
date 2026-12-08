// Set dressing for the combat maps (Infection, War, Capture the Flag): a
// landmark tower, small hand-built set pieces (market stalls, parked cars and
// carts, watch posts, stair lookouts, water towers, crate yards, seating
// plazas), railed bridges between neighbouring flat roofs and outside stairs
// up to roofs. Each map calls dress() at the end of its build with a theme;
// the pieces find their own flat, empty lots so they never block doors,
// spawns or lanes.
// Everything is deterministic: randomness only comes from the `r` passed in.
import { B, BLOCKS } from '../../engine/world/blocks.js';
import { mirrorX } from './arena.js';

const E = 0, W = 1, S = 2, N = 3;
const STEP = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const faceOf = (dx, dz) => (Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? E : W) : (dz > 0 ? S : N));
const LADDERS = () => [B.LADDER, B.LADDER + 1, B.LADDER + 2, B.LADDER + 3];

// The facing variant of a block (blocks without facings stay as they are).
function faced(id, f) {
  if (f == null) return id;
  if (id === B.LADDER) return B.LADDER + f;
  const b = BLOCKS[id];
  return b && b.facing >= 0 && b.variantOf === id ? id + f : id;
}

// ------------------------------------------------------------ themes
//
// A theme is a small palette: main wood, beams, stone, roof stairs, rails,
// one or two accent colours and the props that suit the place.
const T = {
  modern: {
    wood: B.PLANKS_DARK, beam: B.CONCRETE_GRAY, slab: B.SLAB_CONCRETE_GRAY, roof: B.STAIRS_CONCRETE_GRAY, roofTop: B.CONCRETE_GRAY,
    rail: B.IRON_FENCE, pave: B.SMOOTH_STONE, pave2: B.PAVEMENT, deck: B.TREAD_PLATE, awn: [B.AWNING_RED, B.AWNING_BLUE], pole: B.IRON_BARS,
    lamp: 'street', vehicle: 'car', cars: ['RED', 'BLUE', 'WHITE', 'YELLOW', 'GRAY', 'BLACK'],
    goods: [B.CRATE_FRUIT, B.BASKET, B.MELON, B.CRATE_SMALL], crates: [B.CRATE_STEEL, B.CRATE_SUPPLY, B.DRUM_GRAY, B.CRATE],
    plants: [B.POT_TREE, B.POT_FERN, B.PLANTER], tree: [B.OAK_LOG, B.OAK_LEAF], tank: B.STEEL_PLATE,
    tower: { wall: B.CBRICK_LIGHT_GRAY, trim: B.CONCRETE_GRAY, floor: B.CONCRETE_LIGHT_GRAY, window: B.WINDOW_MODERN, roof: B.STAIRS_CONCRETE_GRAY, roofTop: B.CONCRETE_GRAY, top: 'clock' },
  },
  medieval: {
    wood: B.PLANKS, beam: B.LOG_DARK, slab: B.SLAB_DARK, roof: B.STAIRS_DARK, roofTop: B.PLANKS_DARK,
    rail: B.FENCE, pave: B.STONE_TILES, pave2: B.COBBLE, deck: B.PLANKS, awn: [B.AWNING_RED, B.AWNING_GREEN], pole: B.FENCE,
    lamp: 'lantern', vehicle: 'cart', goods: [B.CRATE_FRUIT, B.BASKET, B.PUMPKIN, B.MELON, B.HAY], crates: [B.BARREL, B.CRATE, B.CRATE_SMALL, B.HAY],
    plants: [B.POT_RED, B.POT_FERN, B.POT_TULIP], tree: [B.OAK_LOG, B.OAK_LEAF], tank: B.PLANKS_DARK,
    tower: { wall: B.STONE_TILES, trim: B.LOG_DARK, floor: B.PLANKS_DARK, window: B.WINDOW_WOOD, roof: B.STAIRS_DARK, roofTop: B.PLANKS_DARK, top: 'clock' },
  },
  industrial: {
    wood: B.PLANKS_DARK, beam: B.STEEL_PLATE, slab: B.SLAB_SMOOTH_STONE, roof: B.STAIRS_CONCRETE_GRAY, roofTop: B.STEEL_PLATE,
    rail: B.IRON_FENCE, pave: B.CONCRETE_LIGHT_GRAY, pave2: B.ASPHALT, deck: B.TREAD_PLATE, awn: [B.AWNING_BLUE, B.AWNING_RED], pole: B.IRON_BARS,
    lamp: 'street', vehicle: 'car', cars: ['YELLOW', 'ORANGE', 'GRAY', 'BLUE'],
    goods: [B.CRATE_SMALL, B.CRATE_SUPPLY, B.BASKET], crates: [B.CRATE_STEEL, B.DRUM_RED, B.DRUM_YELLOW, B.CRATE_SUPPLY, B.CRATE_RIBBED],
    plants: [B.POT_FERN, B.PLANTER], tree: [B.OAK_LOG, B.OAK_LEAF], tank: B.RUSTY_PLATE,
    tower: { wall: B.CONCRETE_BLOCKS, trim: B.STEEL_PLATE, floor: B.TREAD_PLATE, window: B.WINDOW_MODERN, roof: B.STAIRS_CONCRETE_GRAY, roofTop: B.STEEL_PLATE, top: 'lamp' },
  },
  temple: {
    wood: B.PLANKS_DARK, beam: B.MOSSY_COBBLE, slab: B.SLAB_STONE, roof: B.STAIRS_STONE, roofTop: B.POLISHED,
    rail: B.FENCE_DARK, pave: B.STONE_TILES, pave2: B.MOSSY_COBBLE, deck: B.PLANKS_DARK, awn: [B.AWNING_GREEN, B.AWNING_RED], pole: B.FENCE_DARK,
    lamp: 'lantern', vehicle: 'cart', goods: [B.BASKET, B.CRATE_FRUIT, B.MELON], crates: [B.BARREL, B.CRATE, B.BASKET],
    plants: [B.POT_FERN, B.POT_TREE], tree: [B.JUNGLE_LOG, B.JUNGLE_LEAF], tank: B.PLANKS_DARK,
    tower: { wall: B.BRICKS_MOSSY, trim: B.POLISHED, floor: B.STONE_TILES, window: B.IRON_BARS, roof: B.STAIRS_STONE, roofTop: B.POLISHED, top: 'lamp' },
  },
  scifi: {
    wood: B.CONCRETE_WHITE, beam: B.CONCRETE_LIGHT_GRAY, slab: B.SLAB_CONCRETE_WHITE, roof: B.STAIRS_CONCRETE_WHITE, roofTop: B.CONCRETE_WHITE,
    rail: B.GLASS_RAILING, pave: B.CONCRETE_LIGHT_GRAY, pave2: B.CONCRETE_WHITE, deck: B.TREAD_PLATE, awn: [B.AWNING_BLUE, B.AWNING_GREEN], pole: B.IRON_BARS,
    lamp: 'street', vehicle: 'car', cars: ['WHITE', 'CYAN', 'LIGHT_GRAY', 'BLUE'],
    goods: [B.CRATE_SMALL, B.CRATE_SUPPLY], crates: [B.CRATE_STEEL, B.CRATE_SUPPLY, B.DRUM_BLUE, B.SERVER_RACK],
    plants: [B.POT_FERN, B.PLANTER], tree: [B.OAK_LOG, B.OAK_LEAF], tank: B.CONCRETE_WHITE,
    tower: { wall: B.CONCRETE_WHITE, trim: B.CONCRETE_CYAN, floor: B.CONCRETE_LIGHT_GRAY, window: B.GLASS_LIGHT_BLUE, roof: B.STAIRS_CONCRETE_WHITE, roofTop: B.CONCRETE_WHITE, top: 'lamp' },
  },
  harbour: {
    wood: B.WEATHERED_PLANKS, beam: B.LOG_DARK, slab: B.SLAB_DARK, roof: B.STAIRS_DARK, roofTop: B.PLANKS_DARK,
    rail: B.FENCE, pave: B.COBBLE, pave2: B.STONE_TILES, deck: B.WEATHERED_PLANKS, awn: [B.AWNING_BLUE, B.AWNING_RED], pole: B.FENCE,
    lamp: 'lantern', vehicle: 'cart', goods: [B.BASKET, B.CRATE_FRUIT, B.ROPE_COIL], crates: [B.BARREL, B.CRATE, B.ROPE_COIL, B.CRATE_SMALL],
    plants: [B.POT_FERN, B.POT_RED], tree: [B.OAK_LOG, B.OAK_LEAF], tank: B.PLANKS_DARK,
    tower: { wall: B.WHITE_BRICKS, trim: B.CONCRETE_RED, floor: B.PLANKS_DARK, window: B.WINDOW_WOOD, roof: B.STAIRS_RED_BRICK, roofTop: B.RED_BRICK, top: 'lamp' },
  },
  snow: {
    wood: B.PINE_PLANKS, beam: B.PINE_LOG, slab: B.SLAB_PINE, roof: B.STAIRS_PINE, roofTop: B.SNOW,
    rail: B.FENCE_PINE, pave: B.STONE_TILES, pave2: B.COBBLE, deck: B.PINE_PLANKS, awn: [B.AWNING_RED, B.AWNING_GREEN], pole: B.FENCE_PINE,
    lamp: 'lantern', vehicle: 'cart', goods: [B.BASKET, B.CRATE_SMALL, B.PUMPKIN], crates: [B.BARREL, B.CRATE, B.CRATE_SMALL],
    plants: [B.POT_FERN], tree: [B.PINE_LOG, B.PINE_LEAF], tank: B.PINE_PLANKS,
    tower: { wall: B.STONE_TILES, trim: B.PINE_LOG, floor: B.PINE_PLANKS, window: B.WINDOW_WOOD, roof: B.STAIRS_PINE, roofTop: B.SNOW, top: 'clock' },
  },
  desert: {
    wood: B.PLANKS, beam: B.SANDSTONE, slab: B.SLAB_SANDSTONE, roof: B.STAIRS_SANDSTONE, roofTop: B.SMOOTH_SANDSTONE,
    rail: B.FENCE, pave: B.SMOOTH_SANDSTONE, pave2: B.SANDSTONE, deck: B.PLANKS, awn: [B.AWNING_RED, B.AWNING_GREEN], pole: B.FENCE,
    lamp: 'lantern', vehicle: 'cart', goods: [B.BASKET, B.CRATE_FRUIT, B.MELON], crates: [B.BARREL, B.CRATE, B.BASKET, B.CRATE_RED],
    plants: [B.POT_CACTUS, B.POT_RED], tree: [B.JUNGLE_LOG, B.JUNGLE_LEAF], tank: B.PLANKS_DARK,
    tower: { wall: B.SANDSTONE, trim: B.SMOOTH_SANDSTONE, floor: B.PLANKS, window: B.WINDOW_WOOD, roof: B.STAIRS_SANDSTONE, roofTop: B.SMOOTH_SANDSTONE, top: 'lamp' },
  },
  tropical: {
    wood: B.BAMBOO_PLANKS, beam: B.JUNGLE_LOG, slab: B.SLAB_BAMBOO, roof: B.STAIRS_BAMBOO, roofTop: B.THATCH,
    rail: B.FENCE_BAMBOO, pave: B.SMOOTH_SANDSTONE, pave2: B.SAND, deck: B.BAMBOO_PLANKS, awn: [B.AWNING_GREEN, B.AWNING_RED], pole: B.FENCE_BAMBOO,
    lamp: 'lantern', vehicle: 'cart', goods: [B.CRATE_FRUIT, B.BASKET, B.MELON], crates: [B.BARREL, B.CRATE, B.BASKET],
    plants: [B.POT_FERN, B.POT_TREE], tree: [B.JUNGLE_LOG, B.JUNGLE_LEAF], tank: B.BAMBOO_PLANKS,
    tower: { wall: B.WHITE_BRICKS, trim: B.JUNGLE_LOG, floor: B.BAMBOO_PLANKS, window: B.WINDOW_WOOD, roof: B.STAIRS_BAMBOO, roofTop: B.THATCH, top: 'lamp' },
  },
  neon: {
    wood: B.CONCRETE_BLACK, beam: B.POLISHED_DARK, slab: B.SLAB_POLISHED_DARK, roof: B.STAIRS_POLISHED_DARK, roofTop: B.POLISHED_DARK,
    rail: B.IRON_FENCE, pave: B.POLISHED_DARK, pave2: B.ASPHALT, deck: B.TREAD_PLATE, awn: [B.AWNING_BLUE, B.AWNING_RED], pole: B.IRON_BARS,
    lamp: 'neon', vehicle: 'car', cars: ['MAGENTA', 'CYAN', 'BLACK', 'PURPLE'],
    goods: [B.CRATE_SMALL, B.CRATE_SUPPLY], crates: [B.CRATE_STEEL, B.DRUM_BLUE, B.CRATE_DARK],
    plants: [B.POT_FERN, B.PLANTER], tree: [B.CHERRY_LOG, B.CHERRY_LEAF], tank: B.POLISHED_DARK,
    tower: { wall: B.POLISHED_DARK, trim: B.LAMP_MAGENTA, floor: B.TREAD_PLATE, window: B.GLASS_PURPLE, roof: B.STAIRS_POLISHED_DARK, roofTop: B.POLISHED_DARK, top: 'lamp' },
  },
};
export const THEMES = T;

// ------------------------------------------------------------ the kit

export function makeDress(w, r, o = {}) {
  const base = w.base ?? w;                   // reads always come from the real world
  const theme = { ...T[o.theme ?? 'modern'], ...(o.pal ?? {}) };
  theme.tower = { ...T[o.theme ?? 'modern'].tower, ...(o.pal?.tower ?? {}) };
  const P = (x, y, z, id) => w.put(x, y, z, id);
  const G = (x, y, z) => base.get(x, y, z);
  const air = (x, y, z) => G(x, y, z) === B.AIR;
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  const posts = [];
  const SY = base.sy;

  // A rotated local frame over a footprint fw (along u) by fd (along v) whose
  // lowest corner is (x0, z0); rot turns it a quarter at a time. put() takes a
  // local facing (E = +u, W = -u, S = +v, N = -v).
  function frame(x0, z0, y, rot, fw, fd) {
    const U = [[1, 0], [0, 1], [-1, 0], [0, -1]][rot], V = [[0, 1], [-1, 0], [0, -1], [1, 0]][rot];
    const ox = rot === 1 ? x0 + fd - 1 : rot === 2 ? x0 + fw - 1 : x0;
    const oz = rot === 2 ? z0 + fd - 1 : rot === 3 ? z0 + fw - 1 : z0;
    const at = (u, v) => [ox + U[0] * u + V[0] * v, oz + U[1] * u + V[1] * v];
    const wf = (f) => { if (f == null) return null; const [du, dv] = STEP[f]; return faceOf(U[0] * du + V[0] * dv, U[1] * du + V[1] * dv); };
    const put = (u, dy, v, id, f) => { const [x, z] = at(u, v); P(x, y + dy, z, faced(id, wf(f))); };
    const get = (u, dy, v) => { const [x, z] = at(u, v); return G(x, y + dy, z); };
    const fill = (u0, dy0, v0, u1, dy1, v1, id, f) => {
      for (let dy = Math.min(dy0, dy1); dy <= Math.max(dy0, dy1); dy++) for (let v = Math.min(v0, v1); v <= Math.max(v0, v1); v++) for (let u = Math.min(u0, u1); u <= Math.max(u0, u1); u++) put(u, dy, v, id, f);
    };
    const pt = (u, dy, v) => { const [x, z] = at(u, v); return { x: x + 0.5, y: y + dy, z: z + 0.5 }; };
    return { at, put, get, fill, pt, y, wf };
  }

  // Pyramid roof of stairs over local u0..u1, v0..v1 starting at dy, with a
  // finial on top. ov = overhang.
  function pyramid(F, u0, v0, u1, v1, dy, stair, top, ov = 1, finial = true) {
    let k = 0;
    for (; ; k++) {
      const ua = u0 - ov + k, ub = u1 + ov - k, va = v0 - ov + k, vb = v1 + ov - k;
      if (ub - ua < 2 || vb - va < 2) {
        if (ub >= ua && vb >= va) F.fill(ua, dy + k, va, ub, dy + k, vb, top);
        if (finial) { const cu = Math.floor((u0 + u1) / 2), cv = Math.floor((v0 + v1) / 2); F.put(cu, dy + k + 1, cv, theme.pole); F.put(cu, dy + k + 2, cv, B.LANTERN); }
        break;
      }
      for (let u = ua; u <= ub; u++) { F.put(u, dy + k, va, stair, S); F.put(u, dy + k, vb, stair, N); }
      for (let v = va + 1; v <= vb - 1; v++) { F.put(ua, dy + k, v, stair, E); F.put(ub, dy + k, v, stair, W); }
    }
  }

  // Lamp post in the theme's style at world (x, y, z) standing level.
  function lamp(x, y, z, dir = E) {
    if (theme.lamp === 'street') { P(x, y, z, theme.pole); P(x, y + 1, z, theme.pole); P(x, y + 2, z, B.STREET_LAMP); return; }
    if (theme.lamp === 'neon') { P(x, y, z, theme.pole); P(x, y + 1, z, theme.pole); P(x, y + 2, z, pick([B.LAMP_MAGENTA, B.LAMP_CYAN, B.LAMP_PURPLE])); return; }
    for (let k = 0; k < 3; k++) P(x, y + k, z, theme.pole);
    const [dx, dz] = STEP[dir];
    P(x, y + 3, z, theme.beam); P(x + dx, y + 3, z + dz, theme.pole); P(x + dx, y + 2, z + dz, B.LANTERN_HANG);
  }

  // ------------------------------------------------------------ set pieces
  // Each takes a frame F whose front is the v = 0 side (facing local north).

  const pieces = {
    // A row of market stalls: counters with goods, a vendor aisle, back shelves,
    // corner posts, a slab roof and a striped awning over the front.
    stalls: { fw: 11, fd: 4, build(F) {
      const awn = pick(theme.awn);
      for (const u0 of [0, 4, 8].slice(0, 3)) {
        if (u0 + 3 > 11) break;
        const uu = [u0, u0 + 2];
        for (const u of uu) for (const v of [1, 3]) for (let dy = 0; dy <= 2; dy++) F.put(u, dy, v, theme.beam);
        for (let u = u0; u <= u0 + 2; u++) {
          F.put(u, 3, 0, awn, N);
          for (let v = 1; v <= 3; v++) F.put(u, 3, v, theme.slab);
        }
        F.put(u0 + 1, 0, 1, B.COUNTER, N);
        F.put(u0 + 1, 1, 1, pick(theme.goods));
        F.put(u0 + 1, 0, 3, pick(theme.crates));
        F.put(u0 + 1, 2, 2, B.LANTERN_HANG);
      }
      // Between the stalls: a lamp and a barrel.
      F.put(3, 0, 3, pick(theme.crates));
      F.put(7, 0, 3, pick(theme.crates));
      F.put(7, 1, 3, B.CRATE_SMALL);
      const [lx, lz] = F.at(3, 0); lamp(lx, F.y, lz, F.wf(N));
      return [F.pt(5, 0, 2)];
    } },

    // Two parked vehicles side by side (cars or vans in town, carts elsewhere).
    parking: { fw: 9, fd: 5, build(F) {
      if (theme.vehicle === 'car') {
        car(F, 0, 0, pick(theme.cars));
        if (r() < 0.5) van(F, 4, 0, pick(theme.cars)); else car(F, 4, 0, pick(theme.cars));
        // A cone, a bin and a lamp at the kerb.
        F.put(3, 0, 0, B.TRAFFIC_CONE); F.put(8, 0, 4, pick([B.TRASH_CAN, B.HYDRANT, B.BIN_GREEN]));
        const [lx, lz] = F.at(8, 1); lamp(lx, F.y, lz, F.wf(W));
      } else {
        cart(F, 0, 0); cart(F, 5, 0);
        F.put(4, 0, 4, B.HAY); F.put(4, 1, 4, B.HAY); F.put(4, 0, 3, B.BARREL);
        const [lx, lz] = F.at(8, 0); lamp(lx, F.y, lz, F.wf(W));
      }
      return [];
    } },

    // A raised watch post: deck on four beams with a ladder, railings, a pyramid
    // roof and crates for cover underneath.
    watch: { fw: 5, fd: 5, build(F) {
      for (const [u, v] of [[0, 0], [4, 0], [0, 4], [4, 4]]) for (let dy = 0; dy <= 6; dy++) F.put(u, dy, v, theme.beam);
      F.fill(0, 3, 0, 4, 3, 4, theme.deck);
      for (const [u, v] of [[0, 0], [4, 0], [0, 4], [4, 4]]) F.put(u, 3, v, theme.beam);
      for (let k = 1; k <= 3; k++) { F.put(k, 4, 4, theme.rail); F.put(0, 4, k, theme.rail); F.put(4, 4, k, theme.rail); if (k !== 2) F.put(k, 4, 0, theme.rail); }
      for (let dy = 0; dy <= 3; dy++) F.put(2, dy, 0, B.LADDER, N);
      pyramid(F, 0, 0, 4, 4, 7, theme.roof, theme.roofTop, 1, false);
      F.put(2, 6, 2, B.LANTERN_HANG);
      F.put(1, 0, 3, pick(theme.crates)); F.put(3, 0, 3, pick(theme.crates)); F.put(3, 1, 3, B.CRATE_SMALL);
      return [F.pt(2, 4, 2)];
    } },

    // A two-level stair lookout: a wide flight up to a covered deck and a ladder
    // to the open top deck.
    lookout: { fw: 9, fd: 4, build(F) {
      // Flight (2 wide) climbing toward +u, solid underneath.
      for (let k = 0; k <= 4; k++) for (const v of [0, 1]) {
        F.put(k, k, v, theme.roof, E);
        for (let dy = 0; dy < k; dy++) F.put(k, dy, v, theme.beam);
        for (let h = 1; h <= 3; h++) F.put(k, k + h, v, B.AIR);
      }
      for (let k = 1; k <= 4; k++) F.put(k, k + 1, 2, theme.rail);
      // Lower deck at +4 over u5..8, upper deck at +8.
      for (const [u, v] of [[5, 0], [8, 0], [5, 3], [8, 3]]) for (let dy = 0; dy <= 9; dy++) F.put(u, dy, v, theme.beam);
      F.fill(5, 4, 0, 8, 4, 3, theme.deck);
      F.fill(5, 8, 0, 8, 8, 3, theme.deck);
      for (const [u, v] of [[5, 0], [8, 0], [5, 3], [8, 3]]) { F.put(u, 4, v, theme.beam); F.put(u, 8, v, theme.beam); }
      for (let u = 6; u <= 7; u++) { F.put(u, 5, 3, theme.rail); F.put(u, 9, 0, theme.rail); F.put(u, 9, 3, theme.rail); }
      for (let v = 1; v <= 2; v++) { F.put(8, 5, v, theme.rail); F.put(8, 9, v, theme.rail); F.put(5, 9, v, theme.rail); }
      F.put(5, 5, 2, theme.rail);
      // Ladder from the lower deck to the upper one (hatch in the corner).
      for (let dy = 5; dy <= 8; dy++) F.put(7, dy, 2, B.LADDER, S);
      F.put(6, 7, 1, B.LANTERN_HANG);
      F.put(6, 5, 2, pick(theme.crates));
      // A lamp on the top corner post.
      F.put(8, 10, 0, theme.pole); F.put(8, 11, 0, B.LANTERN);
      F.put(6, 0, 2, pick(theme.crates)); F.put(7, 0, 1, pick(theme.crates));
      return [F.pt(6, 5, 1), F.pt(6, 9, 2)];
    } },

    // Water tower: four legs with braces, a ring catwalk round the tank, a
    // ladder, and a cone roof.
    tank: { fw: 7, fd: 7, build(F) {
      for (const [u, v] of [[1, 1], [5, 1], [1, 5], [5, 5]]) for (let dy = 0; dy <= 5; dy++) F.put(u, dy, v, theme.beam);
      for (let k = 2; k <= 4; k++) { F.put(k, 2, 1, theme.rail); F.put(k, 2, 5, theme.rail); F.put(1, 2, k, theme.rail); F.put(5, 2, k, theme.rail); }
      F.fill(0, 6, 0, 6, 6, 6, theme.deck);
      F.fill(2, 7, 2, 4, 9, 4, theme.tank);
      for (let u = 0; u <= 6; u++) for (const v of [0, 6]) if (!(u === 3 && v === 0)) F.put(u, 7, v, theme.rail);
      for (let v = 1; v <= 5; v++) { F.put(0, 7, v, theme.rail); F.put(6, 7, v, theme.rail); }
      for (let dy = 0; dy <= 6; dy++) F.put(3, dy, 0, B.LADDER, N);
      pyramid(F, 2, 2, 4, 4, 10, theme.roof, theme.roofTop, 1, false);
      F.put(1, 9, 1, B.LANTERN_HANG); F.put(5, 9, 5, B.LANTERN_HANG);
      F.put(3, 0, 3, pick(theme.crates)); F.put(2, 0, 4, pick(theme.crates));
      return [F.pt(1, 7, 3)];
    } },

    // A tidy crate yard: stacked crates, barrels, a pallet and a lean-to.
    yard: { fw: 7, fd: 5, build(F) {
      const c = pick(theme.crates);
      F.fill(0, 0, 0, 1, 1, 1, c); F.put(0, 2, 0, B.CRATE_SMALL);
      F.put(3, 0, 0, B.BARREL); F.put(4, 0, 0, B.BARREL); F.put(3, 1, 0, B.BARREL);
      F.fill(0, 0, 3, 2, 0, 4, theme.slab);
      F.put(0, 1, 3, pick(theme.crates)); F.put(1, 1, 4, B.CRATE_SMALL);
      for (const v of [0, 4]) for (let dy = 0; dy <= 2; dy++) F.put(6, dy, v, theme.beam);
      F.fill(4, 3, 0, 6, 3, 4, theme.slab);
      F.put(5, 0, 2, pick(theme.crates)); F.put(5, 0, 3, pick(theme.crates)); F.put(5, 1, 3, pick(theme.crates));
      F.put(6, 2, 2, B.LANTERN_HANG);
      return [F.pt(4, 0, 2)];
    } },

    // A small plaza: a tree in a raised bed, benches round it, pots and lamps.
    plaza: { fw: 7, fd: 7, build(F) {
      for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6; v++) F.put(u, -1, v, (u + v) % 2 ? theme.pave : theme.pave2);
      F.fill(2, 0, 2, 4, 0, 4, theme.slab);
      F.put(3, 0, 3, B.LOAM);
      const [log, leaf] = theme.tree;
      for (let dy = 1; dy <= 4; dy++) F.put(3, dy, 3, log);
      for (let dy = 3; dy <= 6; dy++) {
        const rr = dy >= 5 ? 1 : 2;
        for (let dv = -rr; dv <= rr; dv++) for (let du = -rr; du <= rr; du++) {
          if (Math.abs(du) === rr && Math.abs(dv) === rr) continue;
          if (F.get(3 + du, dy, 3 + dv) === B.AIR) F.put(3 + du, dy, 3 + dv, leaf);
        }
      }
      F.put(3, 7, 3, leaf);
      const bench = theme.lamp === 'lantern' ? B.BENCH_OAK : B.METAL_BENCH;
      for (const u of [2, 4]) { F.put(u, 0, 0, bench, S); F.put(u, 0, 6, bench, N); }
      F.put(0, 0, 3, bench, E); F.put(6, 0, 3, bench, W);
      F.put(0, 0, 0, pick(theme.plants)); F.put(6, 0, 6, pick(theme.plants));
      { const [x, z] = F.at(6, 0); lamp(x, F.y, z, W); }
      { const [x, z] = F.at(0, 6); lamp(x, F.y, z, E); }
      return [F.pt(1, 0, 1)];
    } },
  };

  function car(F, u, v, col) {
    const body = B[`CONCRETE_${col}`] ?? B.CONCRETE_RED, top = B[`SLAB_CONCRETE_${col}`] ?? B.SLAB_CONCRETE_RED;
    for (let du = 0; du < 5; du++) for (let dv = 0; dv < 3; dv++) {
      const wheel = (du === 0 || du === 4) && dv !== 1;
      F.put(u + dv, 0, v + du, wheel ? B.CONCRETE_BLACK : body);
      F.put(u + dv, 1, v + du, du === 0 || du === 4 ? top : B.GLASS_BLACK);
      if (du >= 1 && du <= 3) F.put(u + dv, 2, v + du, top);
    }
    F.put(u, 0, v, B.LAMP_WHITE); F.put(u + 2, 0, v, B.LAMP_WHITE);
  }
  function van(F, u, v, col) {
    const body = B[`CONCRETE_${col}`] ?? B.CONCRETE_WHITE, top = B[`SLAB_CONCRETE_${col}`] ?? B.SLAB_CONCRETE_WHITE;
    for (let du = 0; du < 5; du++) for (let dv = 0; dv < 3; dv++) {
      const wheel = (du === 0 || du === 4) && dv !== 1;
      F.put(u + dv, 0, v + du, wheel ? B.CONCRETE_BLACK : body);
      F.put(u + dv, 1, v + du, du === 0 ? B.GLASS_BLACK : body);
      F.put(u + dv, 2, v + du, top);
    }
  }
  function cart(F, u, v) {
    for (let du = 0; du < 4; du++) F.put(u + 1, 0, v + du, theme.wood);
    F.put(u, 0, v + 1, B.LOG_DARK); F.put(u + 2, 0, v + 1, B.LOG_DARK);
    F.put(u, 0, v + 2, B.LOG_DARK); F.put(u + 2, 0, v + 2, B.LOG_DARK);
    F.put(u + 1, 1, v + 1, pick(theme.goods)); F.put(u + 1, 1, v + 2, pick([B.HAY, B.BARREL, B.CRATE]));
    F.put(u + 1, 0, v + 4, theme.rail);
  }

  // ------------------------------------------------------------ landmark tower
  //
  // A 7x7 tower on an 11x11 paved plinth: three floors linked by inside stair
  // flights, doors on two sides, framed windows, a railed balcony all round
  // the top floor, an open belfry with a clock (or a lamp room) and a pyramid
  // roof with a finial. floors: 2 or 3.
  function tower(F, floors = 3) {
    const t = theme.tower, FH = 5, top = floors * FH;
    for (let u = 0; u <= 10; u++) for (let v = 0; v <= 10; v++) F.put(u, -1, v, (u === 0 || v === 0 || u === 10 || v === 10) ? t.trim : (u + v) % 2 ? theme.pave : theme.pave2);
    // Shell, corner pillars and floor bands.
    for (let dy = 0; dy < top; dy++) for (let u = 2; u <= 8; u++) for (let v = 2; v <= 8; v++) {
      const edge = u === 2 || u === 8 || v === 2 || v === 8;
      F.put(u, dy, v, edge ? ((u === 2 || u === 8) && (v === 2 || v === 8) ? t.trim : t.wall) : B.AIR);
    }
    for (let f = 1; f <= floors; f++) {
      F.fill(3, f * FH - 1, 3, 7, f * FH - 1, 7, t.floor);
      for (let u = 2; u <= 8; u++) { F.put(u, f * FH - 1, 2, t.trim); F.put(u, f * FH - 1, 8, t.trim); }
      for (let v = 2; v <= 8; v++) { F.put(2, f * FH - 1, v, t.trim); F.put(8, f * FH - 1, v, t.trim); }
    }
    // Doors west and east (3 high) with a trim frame.
    for (const u of [2, 8]) { for (let dy = 0; dy <= 2; dy++) F.put(u, dy, 5, B.AIR); F.put(u, 3, 5, t.trim); }
    // Windows on every floor (north and south 3 wide, west and east 1 wide).
    for (let f = 0; f < floors; f++) {
      const wy = f * FH + 1;
      for (const v of [2, 8]) for (let u = 4; u <= 6; u++) { F.put(u, wy, v, t.window); F.put(u, wy + 1, v, t.window); }
      if (f > 0) for (const u of [2, 8]) { F.put(u, wy, 5, t.window); F.put(u, wy + 1, 5, t.window); }
    }
    // Stair flights: floor f climbs along v=3 (east) or v=7 (west), 5 steps
    // each, the last step sitting in the next floor's plane.
    for (let f = 0; f < floors; f++) {
      const y0 = f * FH;      // floor block at y0 - 1 (ground for f = 0)
      const alongN = f % 2 === 0;
      const v = alongN ? 3 : 7, dir = alongN ? E : W;
      for (let k = 0; k < 5; k++) {
        const u = alongN ? 3 + k : 7 - k;
        F.put(u, y0 + k, v, t.roof, dir);
        for (let dy = y0 + k + 1; dy <= y0 + k + 3; dy++) if (dy !== (f + 1) * FH - 1 || k < 4) F.put(u, dy, v, B.AIR);
      }
      // Railing beside the opening in the floor above.
      const ry = (f + 1) * FH;
      for (let k = 0; k < 4; k++) { const u = alongN ? 3 + k : 7 - k; F.put(u, ry, alongN ? 4 : 6, theme.rail); }
    }
    // The ground floor: a bench and crates; upper floors: a table, crates, a lamp.
    F.put(4, 0, 6, B.BENCH_OAK, N); F.put(5, 0, 7, pick(theme.crates));
    for (let f = 1; f < floors; f++) { F.put(5, f * FH, 5, B.TABLE); F.put(f % 2 ? 3 : 7, f * FH, f % 2 ? 6 : 4, pick(theme.crates)); F.put(5, f * FH + 3, 5, B.LANTERN_HANG); }
    // Balcony round the top floor, open belfry above it.
    const by = top - 1;
    for (let u = 1; u <= 9; u++) for (let v = 1; v <= 9; v++) if (u === 1 || u === 9 || v === 1 || v === 9) { F.put(u, by, v, t.floor); F.put(u, by + 1, v, theme.rail); }
    for (let dy = top; dy <= top + 3; dy++) for (let u = 2; u <= 8; u++) for (let v = 2; v <= 8; v++) {
      const edge = u === 2 || u === 8 || v === 2 || v === 8;
      if (!edge) continue;
      const corner = (u === 2 || u === 8) && (v === 2 || v === 8);
      F.put(u, dy, v, corner ? t.trim : dy === top + 3 ? t.wall : B.AIR);
    }
    for (let u = 2; u <= 8; u++) { F.put(u, top + 3, 2, t.trim); F.put(u, top + 3, 8, t.trim); }
    for (let v = 2; v <= 8; v++) { F.put(2, top + 3, v, t.trim); F.put(8, top + 3, v, t.trim); }
    F.fill(3, top + 3, 3, 7, top + 3, 7, t.floor);
    if (t.top === 'clock') {
      for (const [u, v, f] of [[5, 1, N], [5, 9, S], [1, 5, W], [9, 5, E]]) F.put(u, top + 3, v, B.WALL_CLOCK, f);
      F.put(5, top + 2, 5, B.GOLD_BLOCK);
    } else {
      F.put(5, top, 5, B.LAMP_YELLOW); F.put(5, top + 1, 5, B.LAMP_YELLOW);
    }
    pyramid(F, 2, 2, 8, 8, top + 4, t.roof, t.roofTop, 1, true);
    // Lamps at two plinth corners.
    { const [x, z] = F.at(0, 0); lamp(x, F.y, z, S); }
    { const [x, z] = F.at(10, 10); lamp(x, F.y, z, N); }
    const out = [F.pt(5, top, 4), F.pt(1, top, 1), F.pt(9, top, 9)];
    for (let f = 1; f < floors; f++) out.push(F.pt(4, f * FH, 5));
    return out;
  }

  // ------------------------------------------------------------ lots
  //
  // Flat, empty patches of ground in the region (no structures, spawns or
  // reserved areas nearby). take(fw, fd) returns a free footprint and claims it.
  const R = o.region ?? [2, 2, base.sx - 3, base.sz - 3];
  const [RX0, RZ0, RX1, RZ1] = R;
  const GW = RX1 - RX0 + 1, GD = RZ1 - RZ0 + 1;
  let free = null, hgt = null;
  function scan() {
    free = new Uint8Array(GW * GD); hgt = new Int16Array(GW * GD);
    const ceilY = o.maxY ?? SY - 2;
    for (let z = RZ0; z <= RZ1; z++) for (let x = RX0; x <= RX1; x++) {
      let y = ceilY, id = 0;
      for (; y > 0; y--) { id = G(x, y, z); if (id !== B.AIR && id !== B.BARRIER && BLOCKS[id]?.render !== 'cross') break; }
      const b = BLOCKS[id];
      const i = (z - RZ0) * GW + (x - RX0);
      hgt[i] = y;
      if (!b || !b.solid || b.render !== 'cube' || b.liquid || id === B.HEDGE || id === B.LEAF || y >= ceilY - 12) continue;
      if (o.groundMin != null && y < o.groundMin) continue;
      if (o.groundMax != null && y > o.groundMax) continue;
      let open = true;
      for (let dy = 1; dy <= 14 && open; dy++) { const a = G(x, y + dy, z); if (a !== B.AIR && BLOCKS[a]?.render !== 'cross') open = false; }
      if (!open) continue;
      // Nothing walled-in: water or a structure right next to it rules it out.
      free[i] = 1;
    }
    for (const a of o.avoid ?? []) {
      const rad = a.r ?? 5;
      for (let z = Math.floor(a.z - rad); z <= a.z + rad; z++) for (let x = Math.floor(a.x - rad); x <= a.x + rad; x++) {
        if (x < RX0 || x > RX1 || z < RZ0 || z > RZ1) continue;
        if (Math.hypot(x + 0.5 - a.x, z + 0.5 - a.z) <= rad) free[(z - RZ0) * GW + (x - RX0)] = 0;
      }
    }
    for (const q of o.rects ?? []) claim(Math.floor(q.x0) - 2, Math.floor(q.z0) - 2, Math.ceil(q.x1) + 2, Math.ceil(q.z1) + 2);
  }
  function claim(x0, z0, x1, z1) {
    for (let z = Math.max(RZ0, z0); z <= Math.min(RZ1, z1); z++) for (let x = Math.max(RX0, x0); x <= Math.min(RX1, x1); x++) free[(z - RZ0) * GW + (x - RX0)] = 0;
  }
  const placed = [];
  // Find a spot for an fw x fd piece (either orientation) with `margin` free
  // walkable cells round it at the same height. near: prefer close to a point.
  function take(fw, fd, { margin = o.margin ?? 2, near = null, spread = true, tol = o.tol ?? 0 } = {}) {
    if (!free) scan();
    let best = null, bestScore = -Infinity;
    for (let rot = 0; rot < 4; rot++) {
      const bw = rot % 2 ? fd : fw, bd = rot % 2 ? fw : fd;
      for (let z = RZ0 + margin; z + bd - 1 + margin <= RZ1; z++) for (let x = RX0 + margin; x + bw - 1 + margin <= RX1; x++) {
        let ok = true, lo = 1e9, hi = -1;
        for (let zz = z - margin; zz <= z + bd - 1 + margin && ok; zz++) for (let xx = x - margin; xx <= x + bw - 1 + margin; xx++) {
          const i = (zz - RZ0) * GW + (xx - RX0);
          if (!free[i]) { ok = false; break; }
          lo = Math.min(lo, hgt[i]); hi = Math.max(hi, hgt[i]);
          if (hi - lo > tol) { ok = false; break; }
        }
        if (!ok) continue;
        const h0 = hi;
        const cx = x + bw / 2, cz = z + bd / 2;
        let score = r() * 4;
        if (near) score -= Math.hypot(cx - near.x, cz - near.z);
        if (spread) { let md = 60; for (const p of placed) md = Math.min(md, Math.hypot(cx - p.x, cz - p.z)); score += md; }
        // Face the front (v = 0 side) toward the region's middle.
        const mx = (RX0 + RX1) / 2, mz = (RZ0 + RZ1) / 2;
        const want = faceOf(mx - cx, mz - cz);
        const front = [N, E, S, W][rot];   // local north in world terms for this rot
        if (front === want) score += 2;
        if (score > bestScore) { bestScore = score; best = { x0: x, z0: z, y: h0 + 1, rot, bw, bd }; }
      }
    }
    if (!best) return null;
    claim(best.x0 - margin, best.z0 - margin, best.x0 + best.bw - 1 + margin, best.z0 + best.bd - 1 + margin);
    placed.push({ x: best.x0 + best.bw / 2, z: best.z0 + best.bd / 2 });
    // Clear grass tufts in the footprint and level it (a low foundation of the
    // theme's paving where the ground dips).
    for (let z = best.z0; z < best.z0 + best.bd; z++) for (let x = best.x0; x < best.x0 + best.bw; x++) {
      for (let dy = -2; dy <= 1; dy++) if (BLOCKS[G(x, best.y + dy, z)]?.render === 'cross') P(x, best.y + dy, z, B.AIR);
      const h = hgt[(z - RZ0) * GW + (x - RX0)];
      for (let y = h + 1; y < best.y; y++) P(x, y, z, theme.pave);
    }
    return best;
  }

  function place(name, opts = {}) {
    const pc = pieces[name];
    const spot = opts.at ?? take(pc.fw, pc.fd, opts);
    if (!spot) return null;
    const F = frame(spot.x0, spot.z0, spot.y, spot.rot, pc.fw, pc.fd);
    const p = pc.build(F) ?? [];
    posts.push(...p);
    return spot;
  }
  function landmark(opts = {}) {
    const spot = opts.at ?? take(11, 11, { margin: 2, near: opts.near ?? { x: (RX0 + RX1) / 2, z: (RZ0 + RZ1) / 2 }, spread: false });
    if (!spot) return null;
    // A given spot can be cleared first (trees, props), one cell round it too.
    if (opts.at && opts.clear) {
      for (let z = spot.z0 - 1; z <= spot.z0 + 11; z++) for (let x = spot.x0 - 1; x <= spot.x0 + 11; x++) {
        for (let y = spot.y; y < Math.min(SY - 1, spot.y + 32); y++) P(x, y, z, B.AIR);
        P(x, spot.y - 1, z, theme.pave);
      }
      if (free) claim(spot.x0 - 2, spot.z0 - 2, spot.x0 + 12, spot.z0 + 12);
    }
    const F = frame(spot.x0, spot.z0, spot.y, spot.rot ?? 0, 11, 11);
    const p = tower(F, opts.floors ?? 3);
    posts.push(...p);
    return { ...spot, posts: p, x: spot.x0 + 5.5, z: spot.z0 + 5.5 };
  }

  // ------------------------------------------------------------ roofs
  //
  // Flat roofs: groups of open-sky cells at one height (4+ above the ground)
  // that have an inside (not just a parapet ring).
  function roofs(gy, minUp = 4) {
    const H = new Int16Array(GW * GD).fill(-1);
    for (let z = RZ0; z <= RZ1; z++) for (let x = RX0; x <= RX1; x++) {
      let y = SY - 2, id = 0;
      for (; y > 0; y--) { id = G(x, y, z); if (id !== B.AIR && id !== B.BARRIER) break; }
      const b = BLOCKS[id];
      if (b?.solid && b.render === 'cube' && !b.liquid && y >= gy + minUp && air(x, y + 1, z) && air(x, y + 2, z)) H[(z - RZ0) * GW + (x - RX0)] = y;
    }
    const comp = new Int32Array(GW * GD).fill(-1);
    const out = [];
    for (let i = 0; i < GW * GD; i++) {
      if (H[i] < 0 || comp[i] >= 0) continue;
      const q = [i], cells = [];
      comp[i] = out.length;
      while (q.length) {
        const c = q.pop(); cells.push(c);
        const cx = c % GW, cz = (c - cx) / GW;
        for (const [dx, dz] of STEP) {
          const nx = cx + dx, nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= GW || nz >= GD) continue;
          const j = nz * GW + nx;
          if (comp[j] < 0 && H[j] === H[i]) { comp[j] = out.length; q.push(j); }
        }
      }
      let inner = 0, x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1;
      const set = new Set(cells);
      for (const c of cells) {
        const cx = c % GW, cz = (c - cx) / GW;
        x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); z0 = Math.min(z0, cz); z1 = Math.max(z1, cz);
        if (STEP.every(([dx, dz]) => set.has(c + dx + dz * GW))) inner++;
      }
      out.push({ y: H[i], set, inner, n: cells.length, x0: x0 + RX0, x1: x1 + RX0, z0: z0 + RZ0, z1: z1 + RZ0, has: (x, z) => x >= RX0 && z >= RZ0 && x <= RX1 && z <= RZ1 && set.has((z - RZ0) * GW + (x - RX0)) });
    }
    return out.filter((c) => c.inner >= 6 && c.n >= 16 && c.x0 > 3 && c.z0 > 3 && c.x1 < base.sx - 4 && c.z1 < base.sz - 4);
  }

  // Railed bridges between flat roofs at nearly the same height. Up to n.
  function bridges(gy, n = 4, opts = {}) {
    const list = roofs(gy, opts.minUp ?? 4);
    const made = [];
    const cands = [];
    for (let a = 0; a < list.length; a++) for (let b = 0; b < list.length; b++) {
      if (a === b) continue;
      const A = list[a], Bq = list[b];
      if (Math.abs(A.y - Bq.y) > 3) continue;
      // Along x (A west of B) and along z (A north of B).
      for (const ax of ['x', 'z']) {
        const lo = ax === 'x' ? Math.max(A.z0, Bq.z0) : Math.max(A.x0, Bq.x0);
        const hi = ax === 'x' ? Math.min(A.z1, Bq.z1) : Math.min(A.x1, Bq.x1);
        if (hi - lo < 4) continue;
        const gap = ax === 'x' ? Bq.x0 - A.x1 : Bq.z0 - A.z1;
        if (gap < 4 || gap > (opts.maxGap ?? 16)) continue;
        cands.push({ A, B: Bq, ax, lo, hi, gap });
      }
    }
    // (Random keys first: a comparator that calls r() would sort differently per browser.)
    for (const c of cands) c.key = c.gap + (r() - 0.5) * 3;
    cands.sort((p, q) => p.key - q.key);
    const used = new Set();
    for (const c of cands) {
      if (made.length >= n) break;
      if (used.has(c.A) && used.has(c.B)) continue;
      const mid = Math.floor((c.lo + c.hi) / 2);
      if (tryBridge(c, mid) || tryBridge(c, mid - 2) || tryBridge(c, mid + 2)) { used.add(c.A); used.add(c.B); made.push(c); }
    }
    return made.length;
  }
  function tryBridge(c, t) {
    const { ax } = c;
    // Always build from the lower roof (A) up to the higher one (B).
    const A = c.A.y <= c.B.y ? c.A : c.B, Bq = c.A.y <= c.B.y ? c.B : c.A;
    const fwd = A === c.A;                 // A west/north of B?
    const at = (s, k) => (ax === 'x' ? [s, t + k] : [t + k, s]);
    const both = (Q, s) => { const [x, z] = at(s, 0); const [x2, z2] = at(s, 1); return Q.has(x, z) && Q.has(x2, z2); };
    const West = fwd ? A : Bq, East = fwd ? Bq : A;
    const lo = ax === 'x' ? West.x0 : West.z0, hi = ax === 'x' ? East.x1 : East.z1;
    let s0 = null, s1 = null;                // last cell on the west roof, first on the east one
    for (let s = lo; s <= hi; s++) if (both(West, s)) s0 = s;
    for (let s = hi; s >= lo; s--) if (both(East, s)) s1 = s;
    if (s0 == null || s1 == null || s1 - s0 < 5) return false;
    const len = s1 - s0 - 1, dy = Bq.y - A.y;
    if (dy > len - 3) return false;
    // Deck heights along the run (index 0 next to the west roof), with the
    // climb in the middle: step cells hold a stair one above the last deck.
    const midStart = Math.floor((len - dy) / 2);
    const plan = [];
    for (let i = 0; i < len; i++) {
      const s = s0 + 1 + i;
      const j = fwd ? i : len - 1 - i;     // index counted from the lower roof
      const k = Math.max(0, Math.min(dy, j - midStart + 1));
      plan.push({ s, deck: A.y + k, step: j >= midStart && j < midStart + dy });
    }
    for (const { s, deck } of plan) {
      for (const kk of [-1, 0, 1, 2]) {
        const [x, z] = at(s, kk);
        const id0 = G(x, deck, z);
        const solidDeck = BLOCKS[id0]?.solid && BLOCKS[id0].render === 'cube';
        if (!solidDeck && id0 !== B.AIR) return false;
        for (let y = deck + 1; y <= deck + 3; y++) {
          const id = G(x, y, z);
          if (id === B.AIR) continue;
          // A low parapet or railing on a wall top can be cut; nothing taller.
          if (y === deck + 1 && solidDeck) continue;
          return false;
        }
      }
    }
    const dirUp = fwd ? (ax === 'x' ? E : S) : (ax === 'x' ? W : N);
    for (const { s, deck, step } of plan) {
      for (const kk of [0, 1]) {
        const [x, z] = at(s, kk);
        for (let y = deck + 1; y <= deck + 3; y++) P(x, y, z, B.AIR);
        if (step) { P(x, deck, z, faced(theme.roof, dirUp)); if (G(x, deck - 1, z) === B.AIR) P(x, deck - 1, z, theme.deck); }
        else if (G(x, deck, z) === B.AIR) P(x, deck, z, theme.deck);
      }
      for (const kk of [-1, 2]) {
        const [x, z] = at(s, kk);
        if (G(x, deck, z) === B.AIR) { P(x, deck + 1, z, theme.rail); if ((s - s0) % 3 === 0) P(x, deck, z, theme.beam); }
      }
    }
    // A hanging lantern under the middle, and support posts if it's long.
    const m = plan[Math.floor(plan.length / 2)];
    { const [x, z] = at(m.s, 0); if (G(x, m.deck - 1, z) === B.AIR) P(x, m.deck - 1, z, B.LANTERN_HANG); }
    if (plan.length >= 9) for (const kk of [-1, 2]) {
      const [x, z] = at(m.s, kk);
      let y = m.deck - 1;
      while (y > 1 && G(x, y, z) === B.AIR) y--;
      if (m.deck - y <= 16 && BLOCKS[G(x, y, z)]?.solid) for (let yy = y + 1; yy <= m.deck; yy++) P(x, yy, z, theme.beam);
    }
    const [px, pz] = at(m.s, 0);
    posts.push({ x: px + 0.5, y: m.deck + 1, z: pz + 0.5 });
    return true;
  }

  // Outside stairs: a railed flight along a wall from the ground up to a flat
  // roof, for up to n roofs that have room beside them.
  function outsideStairs(gy, n = 2, opts = {}) {
    const list = roofs(gy, opts.minUp ?? 5);
    for (const c of list) c.key = c.n + (r() - 0.5) * 20;
    list.sort((a, b) => b.key - a.key);
    let made = 0;
    for (const A of list) {
      if (made >= n) break;
      if (stairUp(A)) made++;
    }
    return made;
  }
  function stairUp(A) {
    // Try each side of the roof's box: the wall line is one outside the roof
    // cells, the flight runs one further out, its railing one more.
    // (The roof may stop inside a parapet, d = 1, or cover the walls, d = 0.)
    const sides = [];
    for (const d of [1, 0]) sides.push(
      { ax: 'x', line: A.z0 - 1 - d, wall: A.z0 - d, out: -1 }, { ax: 'x', line: A.z1 + 1 + d, wall: A.z1 + d, out: 1 },
      { ax: 'z', line: A.x0 - 1 - d, wall: A.x0 - d, out: -1 }, { ax: 'z', line: A.x1 + 1 + d, wall: A.x1 + d, out: 1 });
    shuffle(sides);
    for (const sd of sides) {
      const a0 = sd.ax === 'x' ? A.x0 : A.z0, a1 = sd.ax === 'x' ? A.x1 : A.z1;
      const cell = (a, off = 0) => (sd.ax === 'x' ? [a, sd.line + sd.out * off] : [sd.line + sd.out * off, a]);
      const wallCell = (a) => (sd.ax === 'x' ? [a, sd.wall] : [sd.wall, a]);
      const roofCell = (a) => (sd.ax === 'x' ? [a, sd.wall - sd.out] : [sd.wall - sd.out, a]);
      for (const up of shuffle([1, -1])) {
        const start = up > 0 ? a0 : a1;
        const [sx, sz] = cell(start);
        const gtop = base.surface(sx, sz, A.y) - 1;
        const nSteps = A.y - gtop;          // the last step is level with the wall top
        if (nSteps < 3 || nSteps > a1 - a0) continue;
        const topA = start + up * (nSteps - 1);
        let ok = true;
        for (let k = -1; k <= nSteps && ok; k++) {
          const a = start + up * k;
          for (const off of [0, 1]) {
            const [x, z] = cell(a, off);
            if (base.surface(x, z, A.y + 4) - 1 !== gtop) { ok = false; break; }
            for (let y = gtop + 1; y <= A.y + 3; y++) if (!air(x, y, z)) { ok = false; break; }
          }
          if (k < 0 || k >= nSteps) continue;
          // The wall beside the flight must be solid at head height (no door).
          const [wx, wz] = wallCell(a);
          if (!BLOCKS[G(wx, gtop + 1, wz)]?.solid || !BLOCKS[G(wx, gtop + 2, wz)]?.solid) ok = false;
        }
        if (!ok) continue;
        const [wx, wz] = wallCell(topA), [rx, rz] = roofCell(topA);
        if (!BLOCKS[G(wx, A.y, wz)]?.solid || G(wx, A.y + 2, wz) !== B.AIR || !(A.has(rx, rz) || A.has(wx, wz))) continue;
        const dir = sd.ax === 'x' ? (up > 0 ? E : W) : (up > 0 ? S : N);
        for (let k = 0; k < nSteps; k++) {
          const a = start + up * k;
          const [x, z] = cell(a);
          P(x, gtop + 1 + k, z, faced(theme.roof, dir));
          if (k % 3 === 2 || k === nSteps - 1) for (let y = gtop + 1; y < gtop + 1 + k; y++) P(x, y, z, theme.beam);
          const [ox, oz] = cell(a, 1);
          if (k >= 1) P(ox, gtop + 2 + k, oz, theme.rail);
          if (k % 3 === 2) for (let y = gtop + 1; y <= gtop + 1 + k; y++) P(ox, y, oz, theme.beam);
        }
        P(wx, A.y + 1, wz, B.AIR);
        // A post with a rail closes the far end of the top step.
        const [ex, ez] = cell(topA + up);
        for (let y = gtop + 1; y <= A.y; y++) P(ex, y, ez, theme.beam);
        P(ex, A.y + 1, ez, theme.rail);
        P(ex, A.y + 2, ez, B.LANTERN);
        posts.push({ x: rx + 0.5, y: A.y + 1, z: rz + 0.5 });
        return true;
      }
    }
    return false;
  }

  return { theme, posts, frame, pyramid, lamp, place, landmark, take, bridges, outsideStairs, roofs, pieces, tower };
}

// One call for a whole map. o: { theme, pal, gy, region, avoid, rects,
// landmark: true | { at, floors, near }, pieces: { name: count }, bridges, stairs,
// maxY }. Returns { posts, landmark }.
export function dress(w, r, o = {}) {
  const k = makeDress(w, r, o);
  const gy = o.gy ?? 6;
  const stats = { bridges: 0, stairs: 0, pieces: 0 };
  if (o.bridges) stats.bridges = k.bridges(gy, o.bridges, o.bridgeOpts);
  if (o.stairs) stats.stairs = k.outsideStairs(gy, o.stairs);
  const lm = o.landmark ? k.landmark(o.landmark === true ? {} : o.landmark) : null;
  for (const [name, count] of Object.entries(o.pieces ?? {})) for (let i = 0; i < count; i++) if (k.place(name, o.pieceOpts?.[name] ?? {})) stats.pieces++;
  stats.landmark = !!lm;
  if (typeof globalThis.process !== 'undefined' && globalThis.process.env?.DRESS_LOG) console.log('[dress]', JSON.stringify(stats));
  return { posts: k.posts, landmark: lm, stats };
}

// Infection maps: keeps clear of the spawn ring and the zombie rooms and
// returns the new survivor posts (decks, balconies, bridges, roofs).
export function dressInfection(w, r, gy, spawns, zombieRooms, o = {}) {
  const avoid = spawns.map((s) => ({ x: s.x, z: s.z, r: 4 }));
  if (spawns.length) {
    const cx = spawns.reduce((t, s) => t + s.x, 0) / spawns.length, cz = spawns.reduce((t, s) => t + s.z, 0) / spawns.length;
    avoid.push({ x: cx, z: cz, r: 7 });
  }
  const res = dress(w, r, { gy, avoid: [...avoid, ...(o.avoid ?? [])], rects: [...zombieRooms, ...(o.rects ?? [])], ...o, });
  return res.posts;
}

// War and Capture the Flag maps: dressed on the red (west) half through the
// mirrored writer so both teams get the same pieces. `map` is the finished
// map (spawns, lanes, bases...); new decks are added to its perches / posts.
export function dressArena(w, r, map, o = {}) {
  const M = mirrorX(w);
  const half = Math.floor(w.sx / 2);
  const avoid = [];
  const red = map.teamSpawns?.[0] ?? [];
  for (const s of red) avoid.push({ x: s.x, z: s.z, r: 4 });
  // Lanes: keep a clear strip along every lane line.
  for (const pts of Object.values(map.lanes ?? {})) {
    const list = pts.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : p)).filter((p) => p.x < half);
    for (let i = 0; i < list.length; i++) {
      const a = list[i], b = list[i + 1] ?? a;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 0; k <= n; k++) avoid.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n, r: 2.5 });
    }
  }
  const perch = (map.perches?.[0] ?? map.posts?.[0] ?? []);
  for (const p of perch) avoid.push({ x: p.x, z: p.z, r: 2 });
  if (map.flagHome) avoid.push({ x: map.flagHome[0].x, z: map.flagHome[0].z, r: 7 });
  const rects = [];
  if (map.bases?.[0]) rects.push(map.bases[0]);
  for (const q of map.halls?.[0] ?? []) rects.push(q);
  const res = dress(M, r, { gy: map.gy, tol: 1, margin: 1, region: [3, 3, half - 4, w.sz - 4], avoid: [...avoid, ...(o.avoid ?? [])], rects: [...rects, ...(o.rects ?? [])], ...o });
  const mine = res.posts, theirs = mine.map((p) => ({ ...p, x: w.sx - p.x }));
  if (map.perches) { map.perches[0].push(...mine); map.perches[1].push(...theirs); }
  else if (map.posts) { map.posts[0].push(...mine); map.posts[1].push(...theirs); }
  return map;
}
