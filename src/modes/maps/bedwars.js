// Bed Wars maps. Every machine builds the same map from the game seed (no
// Math.random here). Six maps:
//  - Skyhearth Isles (4 teams): Ember, Frost, Grove and Dune bases around the
//    Hearth Keep, a castle with a central tower.
//  - Twinspire Rift (2 teams): two bases face each other across the Twin
//    Spires, joined high up by a sky bridge.
//  - Eightfold Reach (8 teams): eight bases around the Elder Tree.
//  - Lantern Ring (8 teams): eight bases around a striped lighthouse.
//  - Corsair Cove (4 teams): pirate taverns around a galleon run aground.
//  - Neon Heights (8 teams): rooftop arcades around a neon clock tower.
//
// Every map has the same parts: team islands (a walk-in base with the
// traders, forge and a loft, and a deck out front with the bed), Gold islands
// in the gaps between neighbouring bases, and a big middle island with the
// landmark in its centre and a small Diamond shrine on each corner. Every
// builder returns the layout the mode uses: team islands (spawn, bed, forge,
// traders), generator spots, no-build zones, lobby and
// limits. Naming: map.diamonds holds the Gold generators and map.emeralds the
// Diamond generators (the mode's original names).
import { B } from '../../engine/world/blocks.js';
import { tree } from '../../game/worldgen.js';
import { TOP, C, BUILD_LIMIT, VOID_Y, LOBBY_Y, faceOf, yawTo, teamBlock, rockBody, blob, hangUnder, frame, pine, palm, lampPost } from './bwkit.js';
import { hearthKeep, twinSpires, elderTree, lighthouse, galleon, neonTower } from './bwmarks.js';

export { TOP, C, BUILD_LIMIT, VOID_Y };

// ------------------------------------------------------------ themes

// Each theme: island ground, a 3-4 block building palette plus an accent,
// the roof style, furniture and the props its decks are dressed with.
export const THEMES = {
  ember: {
    name: 'Ember', top: B.TURF, soil: B.LOAM, rock: B.STONE, path: B.TERRACOTTA_BRICKS, pad: B.RED_BRICK,
    wall: B.RED_BRICK, upper: B.PLANKS_DARK, post: B.LOG_DARK, trim: B.TERRACOTTA_BRICKS, floor: B.PARQUET,
    roof: 'gable', roofStair: B.STAIRS_DARK, roofBlock: B.PLANKS_DARK, deck: B.PLANKS_DARK, deckTrim: B.RED_BRICK, fence: B.FENCE_DARK,
    chair: B.CHAIR_DARK, table: B.TABLE_DARK, shelf: B.CUPBOARD_DARK, pot: B.POT_RED,
    props: [B.HAY, B.PUMPKIN, B.BARREL], plants: [B.FLOWER_RED, B.TALL_GRASS], tree: 'autumn', vine: B.VINE, flair: 'chimney',
  },
  frost: {
    name: 'Frost', top: B.SNOW, soil: B.LOAM, rock: B.STONE, path: B.PACKED_ICE, pad: B.WHITE_BRICKS,
    wall: B.LOG_CABIN, upper: B.WHITE_PLANKS, post: B.PINE_LOG, trim: B.WHITE_BRICKS, floor: B.PINE_PLANKS,
    roof: 'gable', roofStair: B.STAIRS_PINE, roofBlock: B.PINE_PLANKS, deck: B.PINE_PLANKS, deckTrim: B.WHITE_BRICKS, fence: B.FENCE_PINE,
    chair: B.CHAIR_PINE, table: B.TABLE_PINE, shelf: B.CUPBOARD_PINE, pot: B.POT_FERN,
    props: [B.BARREL, B.CRATE, B.PACKED_ICE], plants: [], tree: 'pine', vine: B.ICE, flair: 'snowcap',
  },
  grove: {
    name: 'Grove', top: B.MOSS, soil: B.MUD, rock: B.STONE, path: B.PATH, pad: B.STONE_TILES,
    wall: B.BAMBOO_PLANKS, upper: B.GREEN_PLANKS, post: B.JUNGLE_LOG, trim: B.BRICKS_MOSSY, floor: B.BAMBOO_MAT,
    roof: 'gable', roofStair: B.STAIRS_BAMBOO, roofBlock: B.THATCH, deck: B.BAMBOO_PLANKS, deckTrim: B.BRICKS_MOSSY, fence: B.FENCE_BAMBOO,
    chair: B.CHAIR_BAMBOO, table: B.TABLE_BAMBOO, shelf: B.CUPBOARD_BAMBOO, pot: B.POT_FERN,
    props: [B.HEDGE, B.MELON, B.BASKET], plants: [B.FERN, B.TALL_GRASS], tree: 'jungle', vine: B.VINE, flair: 'bigtree',
  },
  dune: {
    name: 'Dune', top: B.SAND, soil: B.SANDSTONE, rock: B.SANDSTONE, path: B.SUNSTONE_TILES, pad: B.SMOOTH_SANDSTONE,
    wall: B.SANDSTONE, upper: B.SMOOTH_SANDSTONE, post: B.SAND_PILLAR, trim: B.SUNSTONE_BRICKS, floor: B.BLUE_TILES,
    roof: 'flat', roofStair: B.STAIRS_SANDSTONE, roofBlock: B.SMOOTH_SANDSTONE, deck: B.SMOOTH_SANDSTONE, deckTrim: B.SUNSTONE_BRICKS, fence: B.WALL_SANDSTONE,
    chair: B.CHAIR_ACACIA, table: B.TABLE_ACACIA, shelf: B.CUPBOARD_ACACIA, pot: B.POT_CACTUS, dome: B.GOLD_BLOCK,
    props: [B.BARREL, B.CRATE_SMALL, B.POT_CACTUS], plants: [B.DEAD_BUSH], tree: 'palm', vine: null, flair: 'domes',
  },
  cove: {
    name: 'Cove', top: B.SAND, soil: B.SANDSTONE, rock: B.STONE, path: B.PLANKS, pad: B.WEATHERED_PLANKS,
    wall: B.WALNUT_PLANKS, upper: B.WEATHERED_PLANKS, post: B.LOG_DARK, trim: B.PLANKS, floor: B.PLANKS,
    roof: 'gable', roofStair: B.STAIRS_MANGROVE, roofBlock: B.MANGROVE_PLANKS, deck: B.PLANKS, deckTrim: B.WALNUT_PLANKS, fence: B.FENCE,
    chair: B.CHAIR_WALNUT, table: B.TABLE_WALNUT, shelf: B.CUPBOARD_WALNUT, pot: B.POT_TREE,
    props: [B.BARREL, B.BARREL_DARK, B.ROPE_COIL], plants: [B.TALL_GRASS], tree: 'palm', vine: B.VINE, flair: 'mast',
  },
  neon: {
    name: 'Neon', top: B.PAVEMENT, soil: B.CONCRETE_GRAY, rock: B.DARK_STONE, path: B.ASPHALT, pad: B.TREAD_PLATE,
    wall: B.CONCRETE_BLACK, upper: B.GLASS_GRAY, post: B.POLISHED_DARK, trim: B.GLOW_STRIP, floor: B.CONCRETE_GRAY,
    roof: 'flat', roofStair: B.STAIRS_POLISHED_DARK, roofBlock: B.POLISHED_DARK, deck: B.STEEL_PLATE, deckTrim: B.GLOW_STRIP, fence: B.IRON_FENCE,
    chair: B.STOOL_DARK, table: B.TABLE_DARK, shelf: B.SERVER_RACK, pot: B.PLANTER,
    props: [B.DRUM_BLUE, B.VENT, B.GAME_CABINET], plants: [], tree: null, vine: null, flair: 'sign',
  },
};

// Diamond shrine palettes per map (glowing blocks around the generator).
const SHRINES = {
  crystal: { floor: B.QUARTZ, ring: B.POLISHED, pillar: B.PILLAR, glow: B.SEA_LAMP, crystal: B.AMETHYST, cap: B.DIAMOND_BLOCK },
  sun: { floor: B.SUNSTONE_TILES, ring: B.SUNSTONE_BRICKS, pillar: B.SAND_PILLAR, glow: B.AMBER_LAMP, crystal: B.GOLD_BLOCK, cap: B.DIAMOND_BLOCK },
  jade: { floor: B.JADE_TILES, ring: B.JADE_BRICKS, pillar: B.JADE_CHISELED, glow: B.SEA_LAMP, crystal: B.AMETHYST, cap: B.DIAMOND_BLOCK },
  neon: { floor: B.CONCRETE_BLACK, ring: B.GLOW_STRIP, pillar: B.POLISHED_DARK, glow: B.LAMP_CYAN, crystal: B.LAMP_MAGENTA, cap: B.DIAMOND_BLOCK },
};

// ------------------------------------------------------------ team island

// A team island centred at (cx, cz) with its front facing (dx, dz) (a unit
// compass vector pointing at the middle). Local coords: u along the facing,
// v to the side. Back to front: the base building (u -11..-1), the deck with
// the bed (u 0..8) and a short tongue toward the middle.
export function teamIsland(w, r, team, cx, cz, dx, dz, theme) {
  const f = frame(w, cx, cz, dx, dz);
  const { at, put } = f;
  const T = THEMES[theme];

  // Body: a wobbly oval plus solid ground under the building and the deck.
  const cells = new Map();
  const rx = dx ? 10.5 : 9.5, rz = dz ? 10.5 : 9.5;
  for (const k of blob(cx - dx * 1.5, cz - dz * 1.5, rx, rz, r, T.top, 0.6).keys()) cells.set(k, T.top);
  const solid = (u0, u1, v0, v1) => { for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) { const [x, z] = at(u, v); cells.set(`${x},${z}`, T.top); } };
  solid(-11, -1, -9, 9); solid(-9, -3, -10, 10); solid(0, 8, -7, 7); solid(8, 10, -2, 2);
  rockBody(w, r, cells, TOP, T.soil, T.rock, 1.3);
  const has = (u, v) => { const [x, z] = at(u, v); return cells.has(`${x},${z}`); };
  const ctx = { w, r, f, T, team, has, cells };

  // Paths: spawn pad and the lane from the base to the tongue.
  for (let u = -4; u <= -1; u++) for (let v = -1; v <= 1; v++) put(u, 0, v, (u === -4 || u === -1 || Math.abs(v) === 1) ? T.pad : B.POLISHED);
  const bed = { head: [...at(4, 0)], foot: [...at(5, 0)] };

  baseHall(ctx);
  deck(ctx);
  for (let u = 0; u <= 10; u++) for (let v = -1; v <= 1; v++) if (!(u >= 4 && u <= 5 && v === 0)) put(u, 0, v, u === 0 || u === 9 ? T.trim : T.path);
  bedAlcove(ctx);
  w.put(bed.head[0], TOP + 1, bed.head[1], B.BED);
  w.put(bed.foot[0], TOP + 1, bed.foot[1], B.BED);
  hatch(ctx, team % 2 ? 1 : -1);
  gardens(ctx);
  hangUnder(w, r, cx, cz, 9.5, 3, T.vine ?? B.VINE);

  // Forge spot and traders (the mode reads these).
  const [fx, fz] = at(-8, 0);
  const forge = { x: fx + 0.5, y: TOP + 1, z: fz + 0.5 };
  const trader = (v, kind) => {
    const s = Math.sign(v);
    const [x, z] = at(-3, v);
    return { x: x + 0.5, y: TOP + 1, z: z + 0.5, yaw: yawTo(-f.px * s, -f.pz * s), cell: [x, TOP + 1, z], kind };
  };
  const shop = trader(-5, 'shop');
  const upgrades = trader(5, 'upgrades');
  const [sx, sz] = at(-2, 0);
  const spawn = { x: sx + 0.5, y: TOP + 1, z: sz + 0.5, yaw: yawTo(dx, dz) };
  // No building on the spawn pad, at the forge or in the traders' spots.
  const box = (u0, v0, u1, v1, y0, y1) => {
    const [x0, z0] = at(u0, v0), [x1, z1] = at(u1, v1);
    return [Math.min(x0, x1), TOP + y0, Math.min(z0, z1), Math.max(x0, x1), TOP + y1, Math.max(z0, z1)];
  };
  const noBuild = [box(-3, -1, -1, 1, 1, 3), box(-9, -1, -7, 1, 1, 3), box(-4, -6, -2, -4, 1, 3), box(-4, 4, -2, 6, 1, 3)];
  return { team, theme, themeName: T.name, cx, cz, dx, dz, spawn, bed, forge, shop, upgrades, noBuild, radius: 11 };
}

// The base: a timber-framed hall (u -11..-1, v -8..8) with a wide open front,
// side doorways, the forge at the back, both traders in stalls on a team rug,
// and a U-shaped loft (back loft, side galleries, a front bridge) reached by
// ladders, opening onto a covered balcony over the deck. Gable roof for the
// wooden themes, a flat roof with a terrace for Dune and Neon.
function baseHall(ctx) {
  const { f, T, team } = ctx;
  const { put, get, face } = f;
  const U0 = -11, U1 = -1, V = 8;
  const glass = teamBlock('GLASS', team), rug = B.FLUFF + team, tslab = teamBlock('SLAB_CONCRETE', team);
  const flat = T.roof === 'flat';
  const WH = flat ? 8 : 5;                  // wall height
  // Floor, then clear the inside.
  for (let u = U0 + 1; u <= U1; u++) for (let v = -V + 1; v <= V - 1; v++) {
    if (!(u >= -4 && u <= -1 && Math.abs(v) <= 1)) put(u, 0, v, T.floor);
    for (let y = 1; y <= 16; y++) put(u, y, v, B.AIR);
  }
  // Rug under each trader's stall, with a border.
  for (const s of [-1, 1]) for (let u = -5; u <= -1; u++) for (let a = 3; a <= 6; a++) put(u, 0, s * a, u === -5 || u === -1 || a === 6 ? T.trim : rug);
  // Walls: posts at the corners and every few blocks, a beam on top, glass
  // windows in each panel, a side doorway, and an open front.
  const sidePost = (u) => u === U0 || u === -8 || u === -4 || u === U1;
  const wallCol = (u, v, kind) => {
    for (let y = 1; y <= WH; y++) {
      let id = T.wall;
      if (kind === 'post' || y === 5 || y === WH) id = T.post;
      else if (kind === 'win' && (y === 2 || y === 3 || (flat && (y === 6 || y === 7)))) id = glass;
      if (kind === 'door' && y <= 3) id = B.AIR;
      if (kind === 'door' && y === 4) id = T.trim;
      put(u, y, v, id);
    }
    put(u, 0, v, T.trim);
  };
  for (let u = U0; u <= U1; u++) for (const v of [-V, V]) wallCol(u, v, sidePost(u) ? 'post' : u >= -7 && u <= -5 ? 'door' : 'win');
  for (let v = -V + 1; v <= V - 1; v++) wallCol(U0, v, Math.abs(v) % 4 === 0 ? 'post' : Math.abs(v) >= 5 ? 'win' : 'wall');
  for (let v = -V + 1; v <= V - 1; v++) {
    const a = Math.abs(v);
    if (a <= 5) { for (let y = 5; y <= WH; y++) put(U1, y, v, y === 5 ? T.post : a <= 1 && y >= 6 && y <= 8 ? B.AIR : a === 3 && y === 7 ? glass : T.wall); continue; }
    wallCol(U1, v, a === 6 ? 'post' : 'win');
  }
  // Doorway lanterns outside both side doors.
  for (const s of [-1, 1]) put(-6, 4, s * (V + 1), B.LANTERN_HANG), put(-6, 5, s * (V + 1), T.post);

  // Forge: a hearth wall at the back with a slab canopy; resources drop on
  // the floor in front of it.
  for (let v = -2; v <= 2; v++) {
    for (let y = 1; y <= 3; y++) put(-10, y, v, Math.abs(v) === 2 ? T.post : y === 1 && Math.abs(v) <= 1 ? B.FORGE : T.trim);
    for (const u of [-10, -9, -8]) put(u, 4, v, B.SLAB_STONE);
  }
  for (const v of [-2, 2]) for (let y = 1; y <= 3; y++) put(-8, y, v, T.fence);
  put(-10, 2, 0, B.FORGE);
  put(-8, 3, 0, B.LANTERN_HANG);
  put(-8, 0, 0, B.GOLD_GEN); put(-8, 0, -1, T.pad); put(-8, 0, 1, T.pad);
  put(-10, 3, 0, B.CLAY + team);

  // Trader stalls: counters either side, a slab awning, stock behind.
  for (const s of [-1, 1]) {
    const v = s * 5;
    put(-5, 1, v, B.COUNTER + face(0, -s)); put(-1, 1, v, B.COUNTER + face(0, -s));
    for (const u of [-5, -1]) for (let y = 2; y <= 3; y++) put(u, y, s * 6, T.fence);
    for (let u = -5; u <= -1; u++) { put(u, 4, v, tslab); put(u, 4, s * 6, tslab); }
    put(-3, 3, v, B.LANTERN_HANG);
    // The trader stands in an invisible solid cell: right-click it to trade.
    put(-3, 1, v, B.BARRIER); put(-3, 2, v, B.BARRIER);
    put(-4, 1, s * 7, B.BARREL); put(-3, 1, s * 7, T.shelf + face(0, -s)); put(-2, 1, s * 7, B.CRATE); put(-2, 2, s * 7, B.CRATE_SMALL);
  }
  // Chests by the spawn pad, a dining corner under the back loft.
  put(-6, 1, -2, B.CHEST);
  put(-6, 1, 2, B.ENDER_CHEST);   // personal storage: only you see what's inside
  for (const s of [-1, 1]) {
    put(-8, 1, s * 6, T.table); put(-7, 1, s * 6, T.chair + face(-1, 0)); put(-9, 1, s * 6, T.chair + face(1, 0));
    put(-10, 1, s * 4, B.BARREL); put(-10, 2, s * 4, B.BARREL);
  }

  // Loft at y 6: back loft, side galleries and a front bridge, open in the
  // middle over the spawn. Fence rail on the inner edge.
  const loft = (u, v) => (u >= -10 && u <= -7 && Math.abs(v) <= 5) || (u >= -6 && u <= -2 && Math.abs(v) >= 4 && Math.abs(v) <= 5) || (u === -2 && Math.abs(v) <= 5);
  for (let u = -10; u <= -2; u++) for (let v = -5; v <= 5; v++) if (loft(u, v)) put(u, 6, v, T.deck);
  for (let u = -10; u <= -2; u++) for (let v = -5; v <= 5; v++) {
    if (loft(u, v)) continue;
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => loft(u + a, v + b));
    if (near) put(u, 7, v, T.fence);
  }
  // Lanterns hang under the loft edge.
  for (const [u, v] of [[-7, -3], [-7, 3], [-3, -3], [-3, 3]]) put(u, 5, v, B.LANTERN_HANG);
  // Ladders from the floor up the back wall to the loft.
  for (const s of [-1, 1]) for (let y = 1; y <= 7; y++) put(-10, y, s * 5, B.LADDER + face(1, 0));
  // Loft furniture: bookshelves along the back, a table, crates.
  for (const v of [-3, -2, 2, 3]) put(-10, 7, v, B.BOOKSHELF);
  put(-10, 7, 0, B.CLAY + team); put(-10, 8, 0, B.LANTERN);
  for (const s of [-1, 1]) { put(-8, 7, s * 4, T.table); put(-8, 7, s * 3, T.chair + face(0, s)); put(-6, 7, s * 5, B.CRATE); put(-5, 7, s * 5, B.BARREL); }

  // Front balcony over the deck (covered by the roof's front overhang).
  for (let u = 0; u <= 1; u++) for (let v = -2; v <= 2; v++) put(u, 5, v, T.deck);
  for (let v = -2; v <= 2; v++) put(2, 5, v, T.trim);
  for (let v = -2; v <= 2; v++) put(2, 6, v, T.fence);
  for (const v of [-2, 2]) put(1, 6, v, T.fence);
  // Big front sign: the team's wool above the doorway.
  for (let v = -1; v <= 1; v++) put(U1, 5, v, B.FLUFF + team);

  if (flat) flatRoof(ctx, U0, U1, V, WH); else gableRoof(ctx, U0, U1, V, WH);
}

// Gable roof along the base (ridge from back to front) with a one-block
// overhang, gable end walls with windows and a door out to the balcony.
function gableRoof(ctx, U0, U1, V, WH) {
  const { f, T, team } = ctx;
  const { put, face } = f;
  const glass = teamBlock('GLASS', team);
  const ry = (v) => WH + (V + 1 - Math.abs(v));          // roof height above each column
  for (let u = U0 - 1; u <= U1 + 1; u++) for (let v = -V - 1; v <= V + 1; v++) {
    const a = Math.abs(v);
    if (a === 0) { put(u, ry(0), v, T.roofBlock); if (T.flair === 'snowcap') put(u, ry(0) + 1, v, B.SNOW); continue; }
    put(u, ry(v), v, T.roofStair + face(0, -Math.sign(v)));
    // Fill under the roof slope above the wall beam (a clean underside).
    if (a <= V && (u === U0 - 1 || u === U1 + 1)) put(u, ry(v) - 1, v, T.trim);
  }
  // Gable end walls with a round-ish window at the back and a balcony door.
  for (const u of [U0, U1]) for (let v = -V + 1; v <= V - 1; v++) for (let y = WH + 1; y < ry(v); y++) {
    let id = T.upper;
    if (Math.abs(v) <= 1 && y >= WH + 3 && y <= WH + 4) id = u === U1 ? (Math.abs(v) <= 1 && y === WH + 3 ? B.AIR : glass) : glass;
    if (u === U1 && Math.abs(v) <= 1 && y >= 6 && y <= 8) id = B.AIR;
    if (Math.abs(v) === 4 && y === WH + 2) id = glass;
    put(u, y, v, id);
  }
  put(U1, 9, 0, B.LANTERN_HANG);
  roofFlair(ctx, U0, U1, V, WH, ry);
}

// Flat roof with a parapet and a walk-up terrace (ladder in the back corner).
function flatRoof(ctx, U0, U1, V, WH) {
  const { f, T, team } = ctx;
  const { put, face } = f;
  for (let u = U0; u <= U1; u++) for (let v = -V; v <= V; v++) {
    put(u, WH + 1, v, Math.abs(v) <= 2 && u > U0 + 1 && u < U1 - 1 ? teamBlock('GLASS', team) : T.roofBlock);
    const edge = u === U0 || u === U1 || Math.abs(v) === V;
    if (edge) put(u, WH + 2, v, (u + v) % 2 ? T.trim : T.upper === B.GLASS_GRAY ? T.post : T.upper);
  }
  // Ladder from the loft to the roof terrace.
  for (const s of [-1, 1]) {
    for (let y = 7; y <= WH + 2; y++) put(-2, y, s * 7, B.LADDER + face(0, -s));
    put(-2, 6, s * 6, T.deck); put(-3, 6, s * 6, T.deck);
  }
  roofFlair(ctx, U0, U1, V, WH, null);
}

// Theme set pieces on the roof: a chimney (Ember), snow and icicles (Frost),
// corner domes (Dune), a ship's mast (Cove) or a neon sign (Neon).
function roofFlair(ctx, U0, U1, V, WH, ry) {
  const { f, T, team, r } = ctx;
  const { put, face } = f;
  if (T.flair === 'chimney') {
    for (let y = 1; y <= ry(5) + 3; y++) for (const v of [5, 6]) for (const u of [U0 - 1]) put(u, y, v, y > ry(5) + 2 ? B.DARK_BRICKS : B.RED_BRICK);
    put(U0 - 1, ry(5) + 4, 5, B.EMBERGLOW); put(U0 - 1, ry(5) + 4, 6, B.EMBERGLOW);
  }
  if (T.flair === 'snowcap') {
    for (let u = U0 - 1; u <= U1 + 1; u += 2) for (const v of [-V - 1, V + 1]) put(u, WH - 1, v, B.ICE);
  }
  if (T.flair === 'bigtree') {
    // A jungle tree grows beside the back corner, its canopy over the roof.
    for (let y = 1; y <= 16; y++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(U0 + 2 + a, y, -V - 3 + b, B.JUNGLE_LOG);
    for (let dy = -2; dy <= 1; dy++) {
      const rr = 5 - Math.abs(dy + 0.5);
      for (let du = -6; du <= 6; du++) for (let dv = -6; dv <= 6; dv++) {
        if (Math.hypot(du, dv) > rr) continue;
        const u = U0 + 3 + du, v = -V - 2 + dv, y = 17 + dy;
        if (!f.get(u, y, v)) put(u, y, v, B.JUNGLE_LEAF);
      }
    }
    for (let k = 0; k < 8; k++) { const du = Math.floor(r() * 9) - 4, dv = Math.floor(r() * 9) - 4, len = 2 + Math.floor(r() * 3); for (let y = 15; y > 15 - len; y--) if (!f.get(U0 + 3 + du, y, -V - 2 + dv)) put(U0 + 3 + du, y, -V - 2 + dv, B.VINE); }
  }
  if (T.flair === 'domes') {
    // Little domed towers on the four corners.
    for (const [u, v] of [[U0, -V], [U0, V], [U1, -V], [U1, V]]) {
      for (let y = WH + 1; y <= WH + 3; y++) put(u, y, v, T.post);
      put(u, WH + 4, v, T.trim); put(u, WH + 5, v, T.dome); put(u, WH + 6, v, B.FENCE);
    }
    // Market awnings over the side doors.
    for (const s of [-1, 1]) for (let u = -7; u <= -5; u++) put(u, 4, s * (V + 1), B.AWNING_RED + face(0, s));
  }
  if (T.flair === 'mast') {
    // A ship's mast at the back with a crow's nest and a team sail.
    const mu = U0 - 1, mv = 0;
    for (let y = 1; y <= ry(0) + 9; y++) put(mu, y, mv, B.LOG_DARK);
    for (let v = -3; v <= 3; v++) put(mu, ry(0) + 7, v, B.FENCE_DARK);
    for (let v = -2; v <= 2; v++) for (let y = ry(0) + 3; y <= ry(0) + 6; y++) put(mu - 1, y, v, B.FLUFF + team);
    put(mu, ry(0) + 10, mv, B.BANNER_BLACK + face(1, 0));
  }
  if (T.flair === 'sign') {
    // A neon sign frame on the roof in the team colour.
    const lamp = teamBlock('LAMP', team);
    for (let v = -5; v <= 5; v++) for (let y = WH + 3; y <= WH + 6; y++) {
      const edge = Math.abs(v) === 5 || y === WH + 3 || y === WH + 6;
      put(-7, y, v, edge ? lamp : (v + y) % 3 === 0 ? B.LAMP_WHITE : B.CONCRETE_BLACK);
    }
    for (const v of [-4, 4]) put(-7, WH + 2, v, B.PIPE_STEEL);
    for (const [u, v] of [[-3, -6], [-3, 6], [-9, -6], [-9, 6]]) put(u, WH + 2, v, B.VENT);
  }
}

// The deck out front: planks with a trim edge and a railing (gaps for the
// lane and both sides), lantern posts on the corners, jump pads up to the
// balcony and grouped props.
function deck(ctx) {
  const { f, T, team } = ctx;
  const { put } = f;
  for (let u = 0; u <= 8; u++) for (let v = -7; v <= 7; v++) put(u, 0, v, u === 8 || Math.abs(v) === 7 ? T.deckTrim : T.deck);
  for (let u = 0; u <= 8; u++) for (const s of [-1, 1]) if (!(u >= 3 && u <= 5)) put(u, 1, s * 7, T.fence);
  for (let v = -7; v <= 7; v++) if (Math.abs(v) >= 3) put(8, 1, v, T.fence);
  for (const s of [-1, 1]) {
    lampPost(ctx.w, ...lampAt(f, 8, s * 7), 2, T.post, T.flair === 'sign' ? teamBlock('LAMP', team) : B.LANTERN);
    // Jump pads either side of the balcony.
    put(0, 0, s * 4, B.JUMP_PAD); put(0, 0, s * 5, T.trim); put(1, 0, s * 4, T.trim);
    // Props near the building: two stacked, one beside.
    put(0, 1, s * 6, T.props[0]); put(0, 2, s * 6, T.props[0]); put(1, 1, s * 6, T.props[1]);
    // Props at the front corners.
    put(7, 1, s * 6, T.props[2]); put(7, 1, s * 5, T.props[1]); put(6, 1, s * 6, T.pot);
    // Planters beside the bed alcove.
    put(2, 1, s * 3, T.pot); put(7, 1, s * 3, T.pot);
  }
}
const lampAt = (f, u, v) => { const [x, z] = f.at(u, v); return [x, TOP + 1, z]; };

// The bed alcove on the deck: a team rug and plinth, four posts with a little
// pitched canopy, hanging lanterns. The bed stays open on every side (the
// posts sit outside the cells a team covers it with).
function bedAlcove(ctx) {
  const { f, T, team } = ctx;
  const { put, face } = f;
  for (let u = 3; u <= 6; u++) for (let v = -1; v <= 1; v++) put(u, 0, v, (u === 4 || u === 5) && v === 0 ? T.trim : B.FLUFF + team);
  for (const [u, v] of [[3, -2], [3, 2], [6, -2], [6, 2]]) {
    put(u, 0, v, T.trim);
    for (let y = 1; y <= 4; y++) put(u, y, v, T.post);
  }
  for (let u = 3; u <= 7; u++) {
    for (const s of [-1, 1]) { put(u, 5, s * 2, T.roofStair + face(0, -s)); put(u, 6, s, T.roofStair + face(0, -s)); }
    put(u, 7, 0, T.roofBlock);
  }
  for (const [u, v] of [[3, -1], [3, 1], [6, -1], [6, 1]]) put(u, 5, v, B.LANTERN_HANG);
}

// A hidden way down: a ladder hatch in the deck corner, a short tunnel
// through the rock and a railed ledge under the island's side, where players
// can sneak out and bridge from below.
function hatch(ctx, s) {
  const { f, T } = ctx;
  const { put, face } = f;
  const hu = 6, hv = s * 5;
  for (let u = 5; u <= 7; u++) for (let a = 4; a <= 9; a++) for (let y = -6; y <= -1; y++) put(u, y, s * a, T.rock);
  for (let y = -4; y <= 0; y++) put(hu, y, hv, B.LADDER + face(1, 0));
  put(hu + 1, 0, hv, T.trim);
  for (let a = 6; a <= 9; a++) for (const y of [-4, -3]) put(hu, y, s * a, B.AIR);
  for (let a = 5; a <= 9; a++) put(hu, -5, s * a, T.deck);
  for (let u = 5; u <= 7; u++) for (let a = 10; a <= 11; a++) put(u, -5, s * a, T.deck);
  for (let u = 5; u <= 7; u++) put(u, -4, s * 12, T.fence);
  for (const u of [5, 7]) put(u, -4, s * 10, T.fence), put(u, -4, s * 11, T.fence);
  put(hu, -2, s * 9, B.LANTERN_HANG);
  put(hu, -1, s * 9, T.rock);
  put(5, -4, s * 11, B.BARREL);
}

// Back gardens beside the base: a matching tree or two, flower beds.
function gardens(ctx) {
  const { w, f, T, r, has } = ctx;
  const { at, put } = f;
  for (const s of [-1, 1]) {
    const [x, z] = at(-6, s * 10);
    if (!has(-6, s * 10) || (T.flair === 'bigtree' && s < 0)) continue;
    if (T.tree === 'autumn') tree(w, x, TOP + 1, z, r, { log: B.LOG, leaf: B.LEAF_AUTUMN, h: 5 });
    if (T.tree === 'pine') pine(w, x, TOP + 1, z, 7, B.PINE_LOG, B.PINE_LEAF, true);
    if (T.tree === 'jungle') tree(w, x, TOP + 1, z, r, { log: B.JUNGLE_LOG, leaf: B.JUNGLE_LEAF, h: 5 });
    if (T.tree === 'palm') palm(w, x, TOP + 1, z, r, 6);
    if (T.tree === null) { put(-6, 1, s * 10, B.STREET_LAMP); }
    for (const u of [-9, -3]) if (has(u, s * 10) && T.plants.length) put(u, 1, s * 10, T.plants[0]);
    if (T.plants.length) for (const u of [-8, -4]) if (has(u, s * 9)) put(u, 1, s * 9, T.plants[1 % T.plants.length]);
  }
}

// ------------------------------------------------------------ gold islands

// A small round island with a pavilion over a Gold generator: posts on the
// corners, a hipped roof, lantern posts and two grouped piles of stock. The
// lane through it (along the facing) stays clear.
function goldIsle(w, r, cx, cz, dx, dz, theme) {
  const T = THEMES[theme];
  const f = frame(w, cx, cz, dx, dz);
  const { put, face } = f;
  rockBody(w, r, blob(cx, cz, 4.6, 4.6, r, T.top, 0.4), TOP, T.soil, T.rock, 1.1);
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {
    const m = Math.max(Math.abs(u), Math.abs(v));
    put(u, 0, v, m === 3 ? T.deckTrim : m === 2 ? T.trim : T.deck);
  }
  put(0, 0, 0, B.DIAMOND_GEN);
  for (const [u, v] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let y = 1; y <= 3; y++) put(u, y, v, T.post);
  // Hipped roof: an outward ring of stairs, a smaller ring, a cap.
  for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) {
    const m = Math.max(Math.abs(u), Math.abs(v));
    const inward = Math.abs(u) >= Math.abs(v) ? face(-Math.sign(u), 0) : face(0, -Math.sign(v));
    if (m === 3) put(u, 4, v, T.roofStair + inward);
    if (m === 2) put(u, 5, v, T.roofStair + inward);
    if (m <= 1) put(u, 6, v, T.roofBlock);
  }
  put(0, 7, 0, T.flair === 'sign' ? B.LAMP_YELLOW : B.LANTERN);
  put(0, 5, 0, B.LANTERN_HANG);
  for (const s of [-1, 1]) {
    put(0, 1, s * 3, T.props[0]); put(1, 1, s * 3, T.props[2]); put(-1, 1, s * 3, B.CRATE_SMALL);
  }
  hangUnder(w, r, cx, cz, 4, 2, T.vine ?? B.VINE);
  return { x: cx + 0.5, y: TOP + 1, z: cz + 0.5 };
}

// ------------------------------------------------------------ dressing

// A hot-air balloon drifting high above the map (out of reach, scenery).
function balloon(w, x, y, z, ca, cb) {
  const R = 5;
  for (let dy = -R; dy <= R + 1; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const k = dy < 0 ? 1 + dy / (R * 2.2) : 1;
    const d = Math.hypot(dx, dz) / k, e = Math.hypot(d, dy * 0.95);
    if (e > R + 0.3 || e < R - 0.9) continue;
    const ang = Math.atan2(dz, dx);
    w.put(x + dx, y + dy, z + dz, Math.floor((ang + Math.PI) / (Math.PI / 4)) % 2 ? ca : cb);
  }
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let k = 1; k <= 5; k++) w.put(x + Math.sign(dx) * (k < 3 ? 2 : 1), y - R - k + 1, z + Math.sign(dz) * (k < 3 ? 2 : 1), B.FENCE);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { w.put(x + dx, y - R - 5, z + dz, B.PLANKS_DARK); if (dx || dz) w.put(x + dx, y - R - 4, z + dz, B.FENCE); }
  w.put(x, y - R - 4, z, B.LANTERN);
}

function balloons(w, list) {
  const cols = [[B.CONCRETE_RED, B.CONCRETE_YELLOW], [B.CONCRETE_BLUE, B.CONCRETE_WHITE], [B.CONCRETE_PURPLE, B.CONCRETE_ORANGE], [B.CONCRETE_LIME, B.CONCRETE_PINK]];
  list.forEach(([x, z, h], i) => balloon(w, x, TOP + (h ?? 30), z, ...cols[i % cols.length]));
}

// ------------------------------------------------------------ lobby

function lobby(w) {
  const cells = [];
  for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
    const edge = Math.abs(dx) === 5 || Math.abs(dz) === 5;
    w.put(C + dx, LOBBY_Y, C + dz, edge ? B.YELLOW_TRIM : (dx + dz) % 2 ? B.WHITE_BRICKS : B.LAVENDER_BRICKS);
    cells.push([C + dx, LOBBY_Y, C + dz]);
    if (edge) for (let y = 1; y <= 3; y++) { w.put(C + dx, LOBBY_Y + y, C + dz, B.LOBBY_GLASS); cells.push([C + dx, LOBBY_Y + y, C + dz]); }
  }
  return { spawn: { x: C + 0.5, y: LOBBY_Y + 1, z: C + 0.5, yaw: 0 }, cells };
}

// ------------------------------------------------------------ layouts

// Shared layout: team islands, Gold islands in the gaps between neighbouring
// bases (goldAt), and a big middle island (a rounded square) with the
// landmark in its centre and a small Diamond shrine on each of its corners.
function layout(w, r, { id, name, teams: spec, goldAt, shrine, plaza, mid, sky }) {
  const teams = spec.map((o) => teamIsland(w, r, o.team, o.at[0], o.at[1], o.dx, o.dz, o.theme));
  teams.sort((a, b) => a.team - b.team);
  const golds = goldAt.map(([x, z]) => {
    const near = teams.reduce((p, q) => (Math.hypot(q.cx - x, q.cz - z) < Math.hypot(p.cx - x, p.cz - z) ? q : p));
    const ax = Math.abs(C - x) >= Math.abs(C - z);
    return goldIsle(w, r, x, z, ax ? Math.sign(C - x) : 0, ax ? 0 : Math.sign(C - z), near.theme);
  });
  bigMiddle(w, r, PLAZAS[plaza]);
  const m = mid(w, r);
  // The landmark's own Gold spots are plain floor here (Gold lives on the
  // corner islands now).
  for (const g of m.golds) w.put(Math.floor(g.x), TOP, Math.floor(g.z), PLAZAS[plaza].inlay);
  const emeralds = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => cornerShrine(w, C + a * 12, C + b * 12, SHRINES[shrine]));
  hangUnder(w, r, C, C, 19, 3);
  balloons(w, sky ?? []);
  return { id, name, teams, diamonds: golds, emeralds };
}

// Plaza palettes for the big middle island: ground, paving, the lanes,
// an inlay and the lamps along the rim.
const PLAZAS = {
  stone: { top: B.MOSS, floor: B.STONE_TILES, lane: B.CHALK_TILES, inlay: B.POLISHED, rim: B.POLISHED, soil: B.STONE, rock: B.STONE, lamp: B.LANTERN, post: B.FENCE_DARK },
  marble: { top: B.TURF, floor: B.STONE_TILES, lane: B.MARBLE_TILES, inlay: B.POLISHED_DARK, rim: B.POLISHED_DARK, soil: B.STONE, rock: B.STONE, lamp: B.SEA_LAMP, post: B.FENCE_DARK },
  grove: { top: B.MOSS, floor: B.MOSS, lane: B.PATH, inlay: B.PODZOL, rim: B.BRICKS_MOSSY, soil: B.MUD, rock: B.STONE, lamp: B.LANTERN, post: B.FENCE_WALNUT },
  harbour: { top: B.TURF, floor: B.CHALK_TILES, lane: B.CHALK_BRICKS, inlay: B.STONE_TILES, rim: B.CHALK_BRICKS, soil: B.STONE, rock: B.STONE, lamp: B.PAPER_LANTERN_WHITE, post: B.FENCE_DARK },
  sand: { top: B.SAND, floor: B.SAND, lane: B.PLANKS, inlay: B.SAND, rim: B.SANDSTONE, soil: B.SANDSTONE, rock: B.SANDSTONE, lamp: B.LANTERN, post: B.FENCE_DARK },
  neon: { top: B.PAVEMENT, floor: B.PAVEMENT, lane: B.ROAD_LINE, inlay: B.ASPHALT, rim: B.GLOW_STRIP, soil: B.CONCRETE_GRAY, rock: B.DARK_STONE, lamp: B.LAMP_CYAN, post: B.IRON_FENCE },
};

// The big middle island: a rounded square (half size 17) paved by the plaza
// palette, lanes on the axes, a trim rim and lamp posts between the lanes.
function bigMiddle(w, r, P) {
  const cells = new Map();
  for (let dz = -18; dz <= 18; dz++) for (let dx = -18; dx <= 18; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz)), d = Math.hypot(dx, dz);
    if (m <= 17 && d <= 22) cells.set(`${C + dx},${C + dz}`, P.top);
  }
  rockBody(w, r, cells, TOP, P.soil, P.rock, 0.8);
  for (const k of cells.keys()) {
    const [x, z] = k.split(',').map(Number);
    const dx = x - C, dz = z - C, m = Math.max(Math.abs(dx), Math.abs(dz)), d = Math.hypot(dx, dz);
    const rim = m === 17 || d > 21;
    w.put(x, TOP, z, rim ? P.rim : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? P.lane : m >= 15 || d > 19 ? P.top : P.floor);
  }
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const s of [-1, 1]) {
    const x = C + ax * 16 + (az ? s * 4 : 0), z = C + az * 16 + (ax ? s * 4 : 0);
    lampPost(w, x, TOP + 1, z, 3, P.post, P.lamp);
  }
}

// A small Diamond shrine on a middle-island corner: glowing floor inlays,
// four pillars carrying a halo, crystals on top and a floating gem. Open on
// every side.
function cornerShrine(w, cx, cz, P) {
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const d = Math.hypot(dx, dz);
    if (d <= 3.6) w.put(cx + dx, TOP, cz + dz, d > 2.6 ? P.ring : (Math.abs(dx) + Math.abs(dz)) % 2 ? P.floor : P.ring);
  }
  for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) w.put(cx + dx, TOP, cz + dz, P.glow);
  w.put(cx, TOP, cz, B.DIAMOND_BLOCK);
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    for (let y = 1; y <= 4; y++) w.put(cx + dx, TOP + y, cz + dz, y === 1 ? P.ring : P.pillar);
    w.put(cx + dx, TOP + 6, cz + dz, P.crystal);
    w.put(cx + dx, TOP + 7, cz + dz, P.glow);
  }
  for (let t = -2; t <= 2; t++) for (const [x, z] of [[cx + t, cz - 2], [cx + t, cz + 2], [cx - 2, cz + t], [cx + 2, cz + t]]) w.put(x, TOP + 5, z, Math.abs(t) === 2 ? P.glow : P.ring);
  for (const [dx, dz] of [[0, 2], [0, -2], [2, 0], [-2, 0]]) w.put(cx + dx, TOP + 4, cz + dz, B.LANTERN_HANG);
  w.put(cx, TOP + 8, cz, P.cap);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) w.put(cx + dx, TOP + 8, cz + dz, P.crystal);
  w.put(cx, TOP + 9, cz, P.glow);
  return { x: cx + 0.5, y: TOP + 1, z: cz + 0.5 };
}

// Four teams on the compass points, each a theme (or all one theme).
function fourTeams(themes, R = 44) {
  return [
    { team: 0, dx: 0, dz: -1, theme: themes[0], at: [C, C + R] },     // south island, faces north
    { team: 1, dx: 0, dz: 1, theme: themes[1], at: [C, C - R] },      // north island, faces south
    { team: 2, dx: -1, dz: 0, theme: themes[2], at: [C + R, C] },     // east island, faces west
    { team: 3, dx: 1, dz: 0, theme: themes[3], at: [C - R, C] },      // west island, faces east
  ];
}
// Eight teams: two islands on each side of the sky, all facing the middle.
function eightTeams(themes, R = 50, off = 12) {
  const sides = [
    { dx: 0, dz: -1, at: (o) => [C + o, C + R] },   // south pair, face north
    { dx: 0, dz: 1, at: (o) => [C - o, C - R] },    // north pair, face south
    { dx: -1, dz: 0, at: (o) => [C + R, C - o] },   // east pair, face west
    { dx: 1, dz: 0, at: (o) => [C - R, C + o] },    // west pair, face east
  ];
  const out = [];
  sides.forEach((sd, k) => [-off, off].forEach((o, j) => out.push({ team: k * 2 + j, dx: sd.dx, dz: sd.dz, at: sd.at(o), theme: themes[(k * 2 + j) % themes.length] })));
  return out;
}
const diag = (d) => [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => [C + a * d, C + b * d]);

// ------------------------------------------------------------ maps

const skyhearth = (w, r) => layout(w, r, {
  id: 'skyhearth', name: 'Skyhearth Isles', teams: fourTeams(['ember', 'frost', 'grove', 'dune']), goldAt: diag(24),
  shrine: 'crystal', plaza: 'stone', mid: hearthKeep, sky: [[C + 22, C + 36, 31], [C - 36, C + 20, 33], [C + 32, C - 30, 29]],
});

const twinspire = (w, r) => layout(w, r, {
  id: 'twinspire', name: 'Twinspire Rift', goldAt: diag(24),
  teams: [{ team: 0, dx: 1, dz: 0, theme: 'ember', at: [C - 42, C] }, { team: 1, dx: -1, dz: 0, theme: 'grove', at: [C + 42, C] }],
  shrine: 'jade', plaza: 'marble', mid: twinSpires, sky: [[C - 10, C - 38, 31], [C + 18, C + 36, 28]],
});

const eightfold = (w, r) => layout(w, r, {
  id: 'eightfold', name: 'Eightfold Reach', teams: eightTeams(['ember', 'frost', 'grove', 'dune'], 50, 13), goldAt: diag(25),
  shrine: 'crystal', plaza: 'grove', mid: elderTree, sky: [[C + 44, C + 44, 30], [C - 44, C - 44, 32]],
});

const lanternRing = (w, r) => layout(w, r, {
  id: 'lanternring', name: 'Lantern Ring', teams: eightTeams(['grove', 'dune', 'ember', 'frost'], 50, 13), goldAt: diag(25),
  shrine: 'sun', plaza: 'harbour', mid: lighthouse, sky: [[C - 44, C + 42, 28], [C + 42, C - 44, 34]],
});

const corsairCove = (w, r) => layout(w, r, {
  id: 'corsaircove', name: 'Corsair Cove', teams: fourTeams(['cove', 'cove', 'cove', 'cove']), goldAt: diag(24),
  shrine: 'sun', plaza: 'sand', mid: galleon, sky: [[C + 30, C + 30, 30]],
});

const neonHeights = (w, r) => layout(w, r, {
  id: 'neonheights', name: 'Neon Heights', teams: eightTeams(['neon'], 50, 13), goldAt: diag(25),
  shrine: 'neon', plaza: 'neon', mid: neonTower, sky: [],
});

export const BW_MAPS = { skyhearth, twinspire, eightfold, lanternring: lanternRing, corsaircove: corsairCove, neonheights: neonHeights };
export const BW_MAPS_8 = ['eightfold', 'lanternring', 'neonheights'];
export const BW_MAPS_4 = ['skyhearth', 'corsaircove'];

// Builds the chosen map and the shared bits (lobby, no-build zones).
export function buildBedwarsMap(w, r, id) {
  const m = (BW_MAPS[id] ?? skyhearth)(w, r);
  const lob = lobby(w);
  const noBuild = [];
  for (const t of m.teams) noBuild.push(...t.noBuild);
  for (const g of [...m.diamonds, ...m.emeralds]) {
    const x = Math.floor(g.x), z = Math.floor(g.z), y = Math.floor(g.y);
    noBuild.push([x - 1, y, z - 1, x + 1, y + 2, z + 1]);
  }
  return {
    ...m,
    lobby: lob.spawn, lobbyCells: lob.cells,
    spawns: m.teams.map((t) => t.spawn),
    noBuild, voidY: VOID_Y, buildLimit: BUILD_LIMIT, top: TOP, centre: { x: C + 0.5, z: C + 0.5 },
  };
}
