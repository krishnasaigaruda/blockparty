// The building set: ~500 extra blocks (16 colours of concrete, powder, glass,
// glazed tiles, clay, bricks, mosaics, lamps, panes, slabs and stairs; stone
// families; more woods; furniture; street, kitchen, tech, old-town, ruin,
// industrial, sci-fi and tropical decor), all generated from tables.
//
// Ids start at 256 (block ids are 16-bit) and are handed out in the order the
// tables below are read. NEVER reorder or remove entries: saved worlds keep
// the numbers. Add new blocks at the END of addBuildingBlocks only.
//
// This module has no imports so blocks.js and hd.js can both use it:
// addBuildingBlocks(helpers) is called at the end of blocks.js,
// buildingPainters(helpers) at the end of hd.js.

export const FIRST_ID = 256;

export const COLOURS = [
  ['WHITE', 'White', '#e9ecec'], ['LIGHT_GRAY', 'Light Gray', '#a0a3a6'], ['GRAY', 'Gray', '#5b5f66'], ['BLACK', 'Black', '#25262c'],
  ['BROWN', 'Brown', '#7a4f2e'], ['RED', 'Red', '#b3302b'], ['ORANGE', 'Orange', '#e8761c'], ['YELLOW', 'Yellow', '#f0c22a'],
  ['LIME', 'Lime', '#78c33a'], ['GREEN', 'Green', '#4d7a2a'], ['CYAN', 'Cyan', '#1f9a9c'], ['LIGHT_BLUE', 'Light Blue', '#45aee3'],
  ['BLUE', 'Blue', '#3546a6'], ['PURPLE', 'Purple', '#7a37ab'], ['MAGENTA', 'Magenta', '#bf48b5'], ['PINK', 'Pink', '#eb8bb0'],
];
const ck = (k) => k.toLowerCase();
// Colours that already have team fluff (index into TEAMS) / stained glass (GLASS_COLORS).
const TEAM_FLUFF = { WHITE: 5, GRAY: 7, RED: 0, BLUE: 1, GREEN: 2, YELLOW: 3, CYAN: 4, PINK: 6 };
const OLD_GLASS = { RED: 0, ORANGE: 1, LIME: 2, LIGHT_BLUE: 3, PURPLE: 4, GRAY: 5 };
export const fabricTile = (k) => (TEAM_FLUFF[k] != null ? `fluff_${TEAM_FLUFF[k]}` : `fluffx_${ck(k)}`);
export const glassTile = (k) => (OLD_GLASS[k] != null ? `glass_c${OLD_GLASS[k]}` : `glass_${ck(k)}`);

// [key, name, base colour, colour source for recipes]
export const STONES = [
  ['ROSE', 'Rosestone', '#b07a6a', 'RED'], ['ASH', 'Ashstone', '#8c8e8a', 'LIGHT_GRAY'], ['CHALK', 'Chalkstone', '#d8d6cf', 'WHITE'],
  ['BASALT', 'Basalt', '#4c4c54', 'BLACK'], ['DUSK', 'Duskstone', '#3e4352', 'BLUE'], ['REDSAND', 'Red Sandstone', '#c46a34', 'ORANGE'],
  ['LIMESTONE', 'Limestone', '#d6c9a0', 'YELLOW'], ['MARBLE', 'Marble', '#e8e4dc', 'WHITE'], ['JADE', 'Jadestone', '#4f9a7a', 'GREEN'],
];
// [key, name, planks, grain, bark, bark light, ring, ring dark, leaf base, leaf light, leaf dark]
// Appended families (ids after the decor tables).
export const DESERT_STONES = [['SUNSTONE', 'Sunstone', '#dca45a', 'ORANGE'], ['GRITSTONE', 'Gritstone', '#55534f', 'GRAY']];
export const NEW_WOODS = [
  ['PINE', 'Pine', '#b48a52', '#7a5528', '#4a3424', '#6a4c34', '#d8b47a', '#b08a52', '#2e6a3a', '#4e9a5a', '#1a4a28'],
  ['WALNUT', 'Walnut', '#6e4a30', '#3e2616', '#3a2a20', '#54402e', '#9a6a44', '#6e4a2e', '#5a8a2e', '#86b04a', '#3a6020'],
  ['ASHWOOD', 'Ashwood', '#dcc8a0', '#a8936a', '#8a8478', '#aaa498', '#ecdcb6', '#cbb88e', '#9ab84a', '#c4dc6a', '#6a8a2e'],
];
// Every wood that gets furniture: [key, name, tile]
const FURN_WOODS = [
  ['OAK', 'Oak', 'planks_oak'], ['DARK', 'Dark', 'planks_dark'], ['CHERRY', 'Cherry', 'cherry_planks'], ['ACACIA', 'Acacia', 'acacia_planks'],
  ['MANGROVE', 'Mangrove', 'mangrove_planks'], ['BAMBOO', 'Bamboo', 'bamboo_planks'], ['PINE', 'Pine', 'pine_planks'], ['WALNUT', 'Walnut', 'walnut_planks'], ['ASHWOOD', 'Ashwood', 'ashwood_planks'],
];
// Tiles whose bright pixels glow (merged into the renderer's glow mask).
export const GLOW_TILE_NAMES = [...COLOURS.map(([k]) => `glow_${ck(k)}`), 'glow_strip', 'glow_paper_red', 'glow_paper_white', 'glow_panel', 'glow_bulb', 'screen_on', 'glow_core',
  'emberglow', 'rift_portal', 'far_gate', 'seeker_eye_block', 'lantern_rod', 'wyrm_egg', 'void_crystal', 'violet_crystal', 'drift_pod', 'ember_core'];

// ======================================================================= blocks
export function addBuildingBlocks(h) {
  const { B, BLOCKS, def, shaped, connecting, faceBoxes, strip, all, SLAB, STAIR, sheetConn, fenceCollide, woodFence, fullCube, TEAMS } = h;
  const AXE = { tool: 'axe', blast: 0 }, PICK = { tool: 'pickaxe', needsTool: true, blast: 0 }, SHOVEL = { tool: 'shovel', blast: 0 }, SOFT = { blast: 0 };
  const METAL = { tool: 'pickaxe', blast: 0 };
  let next = FIRST_ID;
  const take = (n = 1) => { const r = next; next += n; return r; };
  const tag = (id, n, cat) => { for (let i = 0; i < n; i++) BLOCKS[id + i].cat = cat; return id; };
  const T = (t) => (typeof t === 'string' ? all(t) : t);

  const cube = (key, name, tiles, cat, o = {}) => { const id = take(); B[key] = id; def(id, { name, tiles: T(tiles), ...o }); return tag(id, 1, cat); };
  const shape1 = (key, name, tiles, boxes, cat, o = {}) => { const id = take(); B[key] = id; shaped(id, { name, tiles: T(tiles), shape: boxes, ...o }); return tag(id, 1, cat); };
  const facing = (key, name, tiles, boxes, cat, o = {}) => {
    const base = take(4); B[key] = base;
    const { collide, toward, ...rest } = o;
    for (let f = 0; f < 4; f++) shaped(base + f, { name, tiles: T(tiles), shape: faceBoxes(boxes, f), collide: collide ? faceBoxes(collide, f) : undefined, ...rest, variantOf: base, facing: f, drop: base });
    if (toward) BLOCKS[base].faceToward = true;
    return tag(base, 4, cat);
  };
  const slabStairs = (key, name, tiles, cat, o) => {
    const s = take(); B[`SLAB_${key}`] = s;
    shaped(s, { name: `${name} Slab`, tiles: T(tiles), shape: SLAB, height: 0.5, ...o });
    const st = take(4); B[`STAIRS_${key}`] = st;
    for (let f = 0; f < 4; f++) shaped(st + f, { name: `${name} Stairs`, tiles: T(tiles), shape: faceBoxes(STAIR, f), ...o, variantOf: st, facing: f, drop: st });
    tag(s, 1, cat); tag(st, 4, cat);
  };
  // Walls: a post with thick arms towards neighbours (1.5 tall to collide).
  const wallBuild = (m) => {
    const out = [[4, 0, 4, 12, 16, 12]];
    if ((m & 3) === 3 && !(m & 12)) return [[0, 0, 5, 16, 14, 11]];
    if ((m & 12) === 12 && !(m & 3)) return [[5, 0, 0, 11, 14, 16]];
    for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...faceBoxes([[12, 0, 5, 16, 14, 11, { no: 'nx' }]], i));
    return out;
  };
  const wallCollide = (m) => {
    const out = [[4, 0, 4, 12, 24, 12]];
    for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...strip(faceBoxes([[12, 0, 5, 16, 24, 11]], i)));
    return out;
  };
  const wall = (key, name, tiles, cat, o) => {
    const id = take(); B[`WALL_${key}`] = id;
    connecting(id, { name: `${name} Wall`, tiles: T(tiles), ...o, collide: [[4, 0, 0, 12, 24, 16], [0, 0, 4, 16, 24, 12]], collideTop: 1.5 },
      { fam: 'wall', test: (nb) => nb.conn?.fam === 'wall' || nb.conn?.fam === 'fence' || fullCube(nb), build: wallBuild, collide: wallCollide, item: 3 });
    return tag(id, 1, cat);
  };
  const metalFence = (key, name, tile, cat) => {
    const id = take(); B[key] = id;
    const build = (m) => {
      const out = [[7, 0, 7, 9, 16, 9, tile], [6.5, 15, 6.5, 9.5, 16.5, 9.5, tile]];
      for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...faceBoxes([[9, 14, 7.5, 16, 15, 8.5, { all: tile, no: 'nx' }], [9, 2, 7.5, 16, 3, 8.5, { all: tile, no: 'nx' }], [11.5, 3, 7.6, 12.3, 14, 8.4, tile], [14.5, 3, 7.6, 15.3, 14, 8.4, tile]], i));
      return out;
    };
    connecting(id, { name, tiles: all(tile), ...METAL, hardness: 3, collide: [[7, 0, 0, 9, 24, 16], [0, 0, 7, 16, 24, 9]], collideTop: 1.5 },
      { fam: 'fence', test: (nb) => nb.conn?.fam === 'fence' || fullCube(nb), build, collide: fenceCollide, item: 3 });
    return tag(id, 1, cat);
  };

  // ------------------------------------------------------------ colours
  const SLABS_C = [];
  for (const [k, n] of COLOURS) {
    const t = ck(k);
    cube(`CONCRETE_${k}`, `${n} Concrete`, `concrete_${t}`, 'colour', { hardness: 1.8, ...PICK });
    cube(`POWDER_${k}`, `${n} Concrete Powder`, `powder_${t}`, 'colour', { hardness: 0.5, ...SHOVEL, falls: true });
    BLOCKS[B[`POWDER_${k}`]].hardensTo = B[`CONCRETE_${k}`];
    if (OLD_GLASS[k] == null) cube(`GLASS_${k}`, `${n} Stained Glass`, `glass_${t}`, 'colour', { render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
    else B[`GLASS_${k}`] = B.GLASS_COLOR + OLD_GLASS[k];
    cube(`GLAZED_${k}`, `${n} Glazed Tile`, `glazed_${t}`, 'colour', { hardness: 1.4, ...PICK });
    cube(`TERRA_${k}`, `${n} Fired Clay`, `terra_${t}`, 'colour', { hardness: 1.25, ...PICK });
    if (TEAM_FLUFF[k] == null) {
      cube(`FLUFF_${k}`, `${n} Fluff`, `fluffx_${t}`, 'colour', { hardness: 0.8, tool: 'shears', blast: 0 });
      shape1(`CARPET_${k}`, `${n} Carpet`, `fluffx_${t}`, [[0, 0, 0, 16, 1, 16]], 'colour', { height: 0.0625, hardness: 0.1, blast: 0 });
    } else { B[`FLUFF_${k}`] = B.FLUFF + TEAM_FLUFF[k]; B[`CARPET_${k}`] = B.CARPET_COLOR + TEAM_FLUFF[k]; }
    cube(`CBRICK_${k}`, `${n} Bricks`, `cbrick_${t}`, 'colour', { hardness: 2, ...PICK });
    cube(`MOSAIC_${k}`, `${n} Mosaic`, `mosaic_${t}`, 'colour', { hardness: 1.5, ...PICK });
    cube(`LAMP_${k}`, `${n} Glow Lamp`, `glow_${t}`, 'light', { hardness: 0.3, blast: 0 });
    SLABS_C.push([k, n, t]);
  }
  for (const [k, n, t] of SLABS_C) slabStairs(`CONCRETE_${k}`, `${n} Concrete`, `concrete_${t}`, 'colour', { hardness: 1.8, ...PICK });
  for (const [k, n] of COLOURS) {
    const id = take(); B[`PANE_${k}`] = id; const gt = glassTile(k);
    connecting(id, { name: `${n} Glass Pane`, tiles: all(gt), pass: 'glass', holes: true, hardness: 0.3, blast: 0, drop: null, collide: [[7, 0, 0, 9, 16, 16], [0, 0, 7, 16, 16, 9]] }, sheetConn(gt, gt));
    tag(id, 1, 'colour');
  }

  // ------------------------------------------------------------ stone families
  for (const [k, n] of STONES) {
    const t = ck(k);
    cube(`${k}`, n, `${t}_raw`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_POLISHED`, `Polished ${n}`, `${t}_polished`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_BRICKS`, `${n} Bricks`, `${t}_bricks`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_CRACKED`, `Cracked ${n} Bricks`, `${t}_cracked`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_MOSSY`, `Mossy ${n} Bricks`, `${t}_mossy`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_CHISELED`, `Chiseled ${n}`, `${t}_chiseled`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_TILES`, `${n} Tiles`, `${t}_tiles`, 'stone', { hardness: 1.5, ...PICK });
    slabStairs(`${k}`, n, `${t}_polished`, 'stone', { hardness: 2, ...PICK });
    slabStairs(`${k}_BRICK`, `${n} Brick`, `${t}_bricks`, 'stone', { hardness: 2, ...PICK });
    wall(k, n, `${t}_bricks`, 'stone', { hardness: 2, ...PICK });
  }
  // Slabs, stairs and walls for the classic stones.
  const CLASSIC = [
    ['COBBLE', 'Cobble', 'cobble'], ['SLATE_BRICK', 'Slate Brick', 'bricks'], ['MOSSY_BRICK', 'Mossy Brick', 'bricks_mossy'], ['RED_BRICK', 'Red Brick', 'red_brick'],
    ['SANDSTONE', 'Sandstone', { top: 'sandstone_top', bottom: 'sandstone_top', side: 'sandstone_side' }], ['SMOOTH_SANDSTONE', 'Smooth Sandstone', 'smooth_sandstone'],
    ['QUARTZ', 'Quartz', 'quartz'], ['DARK_BRICK', 'Dark Brick', 'dark_bricks'], ['MUD_BRICK', 'Mud Brick', 'mud_bricks'], ['WHITE_BRICK', 'White Brick', 'white_bricks'],
    ['POLISHED_DARK', 'Polished Dark Stone', 'polished_dark'], ['SMOOTH_STONE', 'Smooth Stone', 'smooth_stone'], ['STONE_TILE', 'Stone Tile', 'stone_tiles'], ['TERRACOTTA_BRICK', 'Terracotta Brick', 'terracotta_bricks'],
  ];
  for (const [k, n, t] of CLASSIC) { slabStairs(k, n, t, 'stone', { hardness: 2, ...PICK }); wall(k, n, t, 'stone', { hardness: 2, ...PICK }); }
  cube('CRACKED_BRICKS', 'Cracked Slate Bricks', 'bricks_cracked', 'stone', { hardness: 1.5, ...PICK });
  cube('CRACKED_RED_BRICK', 'Cracked Red Bricks', 'red_brick_cracked', 'stone', { hardness: 2, ...PICK });
  cube('MOSSY_COBBLE', 'Mossy Cobble', 'cobble_mossy', 'stone', { hardness: 2, ...PICK });
  cube('OVERGROWN_STONE', 'Overgrown Stone', { top: 'moss', bottom: 'stone', side: 'overgrown_side' }, 'stone', { hardness: 1.5, ...PICK });
  cube('CHISELED_STONE', 'Chiseled Stone', 'stone_chiseled', 'stone', { hardness: 1.5, ...PICK });

  // ------------------------------------------------------------ woods
  for (const [k, n] of NEW_WOODS) {
    const t = ck(k);
    cube(`${k}_LOG`, `${n} Log`, { top: `${t}_log_top`, bottom: `${t}_log_top`, side: `${t}_log_side` }, 'wood', { hardness: 2, ...AXE });
    cube(`${k}_PLANKS`, `${n} Planks`, `${t}_planks`, 'wood', { hardness: 2, ...AXE });
    cube(`${k}_LEAF`, `${n} Leaves`, `${t}_leaf`, 'wood', { render: 'cutout', opaque: false, hardness: 0.2, blast: 0, drop: null });
    slabStairs(k, n, `${t}_planks`, 'wood', { hardness: 2, ...AXE });
    const f = take(); B[`FENCE_${k}`] = f;
    connecting(f, { name: `${n} Fence`, tiles: all(`${t}_planks`), hardness: 2, ...AXE, collide: [[6, 0, 0, 10, 24, 16], [0, 0, 6, 16, 24, 10]], collideTop: 1.5 },
      { fam: 'fence', test: (nb) => nb.conn?.fam === 'fence' || fullCube(nb), build: woodFence(`${t}_planks`), collide: fenceCollide, item: 3 });
    tag(f, 1, 'wood');
  }
  cube('PARQUET', 'Parquet Floor', 'parquet', 'wood', { hardness: 2, ...AXE });
  cube('WEATHERED_PLANKS', 'Weathered Planks', 'weathered_planks', 'wood', { hardness: 2, ...AXE });
  cube('WHITE_PLANKS', 'Painted White Planks', 'planks_white', 'wood', { hardness: 2, ...AXE });
  cube('LOG_CABIN', 'Log Cabin Wall', { top: 'oak_log_top', bottom: 'oak_log_top', side: 'log_cabin' }, 'wood', { hardness: 2, ...AXE });

  // ------------------------------------------------------------ furniture
  const chair = (tile, cush) => {
    const S = cush ? { all: tile, top: cush } : tile;
    return [
      [12, 0, 2, 14, 8, 4, tile], [12, 0, 12, 14, 8, 14, tile], [2, 0, 2, 4, 20, 4, tile], [2, 0, 12, 4, 20, 14, tile],
      [2, 8, 2, 14, 10, 14, S], [2, 17, 4, 4, 20, 12, tile], [2.5, 11, 4, 3.5, 16, 12, tile],
    ];
  };
  const CHAIR_COLLIDE = [[2, 0, 2, 14, 10, 14], [2, 10, 2, 4, 20, 14]];
  const BENCH = (tile) => [[1, 0, 1, 3, 7, 3, tile], [1, 0, 13, 3, 7, 13 + 2, tile], [13, 0, 1, 15, 7, 3, tile], [13, 0, 13, 15, 7, 15, tile], [0, 7, 0, 16, 9, 16, tile],
    [1, 9, 0, 2.5, 18, 2, tile], [1, 9, 14, 2.5, 18, 16, tile], [1, 12, 0, 2.5, 17, 16, tile]];
  const STOOL = (tile) => [[4, 0, 4, 6, 10, 6, tile], [10, 0, 4, 12, 10, 6, tile], [4, 0, 10, 6, 10, 12, tile], [10, 0, 10, 12, 10, 12, tile], [3, 10, 3, 13, 12, 13, tile]];
  const CUPBOARD = (tile) => [[0, 0, 0, 15, 16, 16, tile], [15, 1, 1, 16, 15, 7.75, { all: tile, ew: 'door_cab', fit: true }], [15, 1, 8.25, 16, 15, 15, { all: tile, ew: 'door_cab', fit: true }]];
  for (const [k, n, tile] of FURN_WOODS) {
    facing(`CHAIR_${k}`, `${n} Chair`, tile, chair(tile), 'furniture', { collide: CHAIR_COLLIDE, collideTop: 1.25, hardness: 2, ...AXE, toward: true });
    const tb = take(); B[`TABLE_${k}`] = tb;
    const tableBuild = (m) => {
      const out = [[0, 13, 0, 16, 16, 16, tile]];
      for (const sx of [1, -1]) for (const sz of [1, -1]) {
        if (m & (sx > 0 ? 1 : 2) || m & (sz > 0 ? 4 : 8)) continue;
        const x0 = sx > 0 ? 13 : 1, z0 = sz > 0 ? 13 : 1;
        out.push([x0, 0, z0, x0 + 2, 13, z0 + 2, tile]);
      }
      return out;
    };
    shaped(tb, { name: `${n} Table`, tiles: all(tile), conn: { fam: 'table', test: (nb, b) => nb.id === b.id, build: tableBuild, item: 0 }, collide: [[0, 0, 0, 16, 16, 16]], hardness: 2.5, ...AXE });
    tag(tb, 1, 'furniture');
    facing(`BENCH_${k}`, `${n} Bench`, tile, BENCH(tile), 'furniture', { collide: [[0, 0, 0, 16, 9, 16]], collideTop: 0.5625, hardness: 2, ...AXE, toward: true });
    shape1(`STOOL_${k}`, `${n} Stool`, tile, STOOL(tile), 'furniture', { collide: [[3, 0, 3, 13, 12, 13]], height: 0.75, hardness: 2, ...AXE });
    facing(`CUPBOARD_${k}`, `${n} Cupboard`, tile, CUPBOARD(tile), 'furniture', { collide: [[0, 0, 0, 16, 16, 16]], hardness: 2.5, ...AXE });
  }
  // Sofas in every colour: base, seat cushion, back and two arms.
  for (const [k, n] of COLOURS) {
    const f = fabricTile(k);
    const SOFA = [[0, 0, 0, 16, 3, 16, 'planks_dark'], [1, 3, 1, 15, 8, 15, f], [0, 3, 0, 4, 15, 16, f], [4, 3, 0, 15, 11, 2.5, f], [4, 3, 13.5, 15, 11, 16, f]];
    facing(`SOFA_${k}`, `${n} Sofa`, f, SOFA, 'furniture', { collide: [[0, 0, 0, 16, 8, 16], [0, 8, 0, 4, 15, 16]], collideTop: 0.9375, hardness: 0.8, ...SOFT, toward: true });
  }

  // ------------------------------------------------------------ decor
  const D = 'decor';
  const can = (body, lid, rimT = body) => [[3, 0, 3, 13, 13, 13, body], [2.5, 12, 2.5, 13.5, 14, 13.5, rimT], [3, 14, 3, 13, 15, 13, lid], [7, 15, 6, 9, 16, 10, rimT]];
  const DRUM = (t) => [[2, 0, 4, 14, 16, 12, t], [4, 0, 2, 12, 16, 14, t], [3, 0, 3, 13, 16, 13, t]];
  shape1('BARREL_DARK', 'Dark Barrel', { top: 'barrel_top', bottom: 'barrel_top', side: 'barrel_dark' }, [[2, 0, 4, 14, 16, 12], [4, 0, 2, 12, 16, 14], [3, 0, 3, 13, 16, 13]], D, { collide: [[2, 0, 2, 14, 16, 14]], hardness: 2.5, ...AXE });
  for (const [k, n] of [['RED', 'Red'], ['BLUE', 'Blue'], ['YELLOW', 'Yellow'], ['GREEN', 'Green'], ['GRAY', 'Gray']]) {
    shape1(`DRUM_${k}`, `${n} Steel Drum`, { top: 'drum_top', bottom: 'drum_top', side: `drum_${ck(k)}` }, DRUM(null).map((b) => b.slice(0, 6)), D, { collide: [[2, 0, 2, 14, 16, 14]], hardness: 3, ...METAL });
  }
  shape1('TRASH_CAN', 'Trash Can', { top: 'm_steel', bottom: 'm_steel', side: 'can_steel' }, can('can_steel', 'm_steel'), D, { collide: [[3, 0, 3, 13, 15, 13]], hardness: 2, ...METAL });
  shape1('BIN_GREEN', 'Green Bin', { top: 'm_green', bottom: 'm_green', side: 'm_green' }, [[2, 0, 3, 14, 14, 14], [1.5, 14, 2.5, 14.5, 15.5, 14.5], [2, 0, 1, 14, 1, 3, 'm_dark']], D, { collide: [[2, 0, 2, 14, 15.5, 14]], hardness: 2, ...METAL });
  shape1('BIN_BLUE', 'Recycling Bin', { top: 'm_blue', bottom: 'm_blue', side: 'm_blue' }, [[2, 0, 3, 14, 14, 14], [1.5, 14, 2.5, 14.5, 15.5, 14.5], [6, 15.5, 5, 10, 15.7, 12, 'm_dark']], D, { collide: [[2, 0, 2, 14, 15.5, 14]], hardness: 2, ...METAL });
  shape1('BASKET', 'Wicker Basket', { top: 'reed', bottom: 'reed', side: 'reed' }, [[3, 0, 3, 13, 8, 13, { all: 'reed', no: 'py' }], [3.5, 1, 3.5, 12.5, 6, 12.5, { top: 'hay_top' }]], D, { collide: [[3, 0, 3, 13, 8, 13]], height: 0.5, hardness: 0.6, ...SOFT });
  facing('MAILBOX_RED', 'Red Mailbox', 'm_red', [[7, 0, 7, 9, 10, 9, 'm_dark'], [4, 10, 5, 13, 15, 11], [4, 15, 5.5, 13, 16, 10.5], [13, 11, 7, 13.4, 14, 9, 'm_dark']], D, { collide: [[4, 0, 5, 13, 16, 11]], hardness: 2, ...METAL });
  facing('MAILBOX_BLUE', 'Blue Mailbox', 'm_blue', [[7, 0, 7, 9, 10, 9, 'm_dark'], [4, 10, 5, 13, 15, 11], [4, 15, 5.5, 13, 16, 10.5], [13, 11, 7, 13.4, 14, 9, 'm_dark']], D, { collide: [[4, 0, 5, 13, 16, 11]], hardness: 2, ...METAL });
  cube('CRATE_DARK', 'Dark Crate', 'crate_dark', D, { hardness: 2, ...AXE });
  cube('CRATE_STEEL', 'Steel Crate', 'crate_steel', D, { hardness: 3, ...METAL });
  cube('CRATE_SUPPLY', 'Supply Crate', 'crate_supply', D, { hardness: 2, ...AXE });
  shape1('CRATE_FRUIT', 'Fruit Crate', { top: 'fruit_top', bottom: 'crate_small_top', side: 'crate_small_side' }, [[1, 0, 1, 15, 9, 15]], D, { height: 0.5625, hardness: 1.5, ...AXE });
  facing('WALL_SHELF', 'Wall Shelf', 'planks_oak', [[0, 7, 0, 7, 8.5, 16, { all: 'planks_oak', top: 'table_top' }], [0, 4, 2, 4, 7, 3.5], [0, 4, 12.5, 4, 7, 14], [1, 8.5, 2, 5, 13, 7, { side: 'books', top: 'book_top', bottom: 'book_top' }], [1, 8.5, 10, 4, 12, 13, { all: 'pot', top: 'pot_top', fit: true }]], D, { solid: false, hardness: 1, ...AXE });
  facing('PANTRY_SHELF', 'Pantry Shelf', 'planks_oak', [[0, 0, 0, 7, 16, 1.5], [0, 0, 14.5, 7, 16, 16], [0, 0, 0, 1.5, 16, 16], [0, 0, 1.5, 7, 1.5, 14.5], [0, 7, 1.5, 7, 8.5, 14.5], [0, 14.5, 1.5, 7, 16, 14.5],
    [2, 1.5, 2.5, 6, 6.5, 6.5, { all: 'jars', fit: true }], [2, 1.5, 9, 6, 6.5, 13, { all: 'jars', fit: true }], [2, 8.5, 5, 6, 13, 11, { all: 'jars', fit: true }]], D, { collide: [[0, 0, 0, 7, 16, 16]], hardness: 1.5, ...AXE });
  // Tool rack: a board on the wall (authored facing +x, wall at x = 0) with a
  // peg rail and a pickaxe, an axe and a shovel hanging from it.
  facing('TOOL_RACK', 'Tool Rack', 'planks_oak', [[0, 3, 0.5, 1, 14, 15.5], [1, 12, 1, 2, 13, 15, 'm_dark'],
    [1, 4, 3.5, 2, 12, 4.5, 'planks_dark'], [1, 10.5, 1.5, 2.4, 12, 6.5, 'm_steel'], [1, 9.5, 1.5, 2.4, 10.5, 2.5, 'm_steel'], [1, 9.5, 5.5, 2.4, 10.5, 6.5, 'm_steel'],
    [1, 4, 8.5, 2, 12, 9.5, 'planks_dark'], [1, 8.5, 9.5, 2.4, 11.5, 11.5, 'm_steel'],
    [1, 6, 13, 2, 12, 14, 'planks_dark'], [1, 3, 12.3, 2.4, 6, 14.7, 'm_steel']], D, { solid: false, toward: true, hardness: 1, ...AXE });
  const POT = [[5, 0, 5, 11, 6, 11, { side: 'pot', top: 'pot_top', bottom: 'pot', fit: true }]];
  const plantPot = (key, name, plant) => shape1(key, name, 'pot', [...POT, ...plant], D, { collide: [[5, 0, 5, 11, 6, 11]], solid: true, height: 0.375, hardness: 0, blast: 0 });
  plantPot('POT_RED', 'Potted Red Flower', [[7.6, 6, 7.6, 8.4, 11, 8.4, 'm_green'], [6.5, 11, 6.5, 9.5, 13, 9.5, 'concrete_red'], [7.5, 13, 7.5, 8.5, 13.4, 8.5, 'concrete_yellow']]);
  plantPot('POT_YELLOW', 'Potted Yellow Flower', [[7.6, 6, 7.6, 8.4, 10, 8.4, 'm_green'], [6.5, 10, 6.5, 9.5, 12, 9.5, 'concrete_yellow'], [7.5, 12, 7.5, 8.5, 12.4, 8.5, 'concrete_orange']]);
  plantPot('POT_FERN', 'Potted Fern', [[6, 6, 6, 10, 9, 10, 'oak_leaf'], [5, 8, 7, 11, 12, 9, 'oak_leaf'], [7, 9, 5, 9, 13, 11, 'oak_leaf']]);
  plantPot('POT_CACTUS', 'Potted Cactus', [[6.5, 6, 6.5, 9.5, 14, 9.5, { side: 'cactus_side', top: 'cactus_top' }], [9.5, 9, 7.2, 11, 10.5, 8.8, 'cactus_side'], [10, 10.5, 7.2, 11, 12.5, 8.8, 'cactus_side']]);
  plantPot('POT_TREE', 'Potted Shrub', [[7.5, 6, 7.5, 8.5, 9, 8.5, 'oak_log_side'], [4.5, 9, 4.5, 11.5, 15, 11.5, 'oak_leaf']]);
  plantPot('POT_TULIP', 'Potted Pink Tulip', [[7.6, 6, 7.6, 8.4, 11, 8.4, 'm_green'], [6.8, 11, 6.8, 9.2, 14, 9.2, 'concrete_pink']]);
  // Lights.
  const L = 'light';
  shape1('TABLE_LAMP', 'Table Lamp', 'm_brass', [[5, 0, 5, 11, 1, 11], [7.5, 1, 7.5, 8.5, 6, 8.5], [4, 6, 4, 12, 12, 12, { all: 'glow_paper_white', fit: true, glow: 1.3 }]], L, { collide: [[4, 0, 4, 12, 12, 12]], hardness: 0.5, blast: 0 });
  shape1('FLOOR_LAMP', 'Floor Lamp', 'm_dark', [[5, 0, 5, 11, 1, 11], [7.5, 1, 7.5, 8.5, 11, 8.5], [3.5, 11, 3.5, 12.5, 16, 12.5, { all: 'glow_paper_white', fit: true, glow: 1.3 }]], L, { collide: [[5, 0, 5, 11, 16, 11]], hardness: 0.5, blast: 0 });
  shape1('STREET_LAMP', 'Street Lamp', 'm_dark', [[6, 0, 6, 10, 2, 10], [7, 2, 7, 9, 12, 9], [5.5, 12, 5.5, 10.5, 13, 10.5], [6, 13, 6, 10, 15.5, 10, { all: 'glow_bulb', fit: true, glow: 1.4 }], [5, 15.5, 5, 11, 16.5, 11]], L, { collide: [[6, 0, 6, 10, 16, 10]], hardness: 3, ...METAL });
  // Wall lantern: a plate on the wall (x = 0), an arm out and the lantern
  // hanging just off the wall. Placed facing the player, so the plate goes
  // on the wall they clicked.
  facing('WALL_LANTERN', 'Wall Lantern', 'lantern_metal', [[0, 7, 6.5, 1, 12.5, 9.5, 'm_dark'], [1, 11.5, 7.5, 6.5, 12.5, 8.5, 'm_dark'], [5.5, 10, 7.5, 6.5, 11.5, 8.5, 'm_dark'],
    [3, 2, 5, 9, 3, 11], [3.5, 3, 5.5, 8.5, 9, 10.5, { all: 'lantern_glow', top: 'lantern_metal', bottom: 'lantern_metal', fit: true, glow: 1.25 }], [3, 9, 5, 9, 10, 11]], L, { solid: false, toward: true, hardness: 2, ...METAL });
  shape1('PAPER_LANTERN_RED', 'Red Paper Lantern', 'glow_paper_red', [[7.5, 13, 7.5, 8.5, 16, 8.5, 'm_dark'], [4, 4, 4, 12, 13, 12, { all: 'glow_paper_red', fit: true, glow: 1.3 }], [5, 3, 5, 11, 4, 11, 'm_dark'], [5, 13, 5, 11, 13.5, 11, 'm_dark']], L, { solid: false, hardness: 0.3, blast: 0 });
  shape1('PAPER_LANTERN_WHITE', 'White Paper Lantern', 'glow_paper_white', [[7.5, 13, 7.5, 8.5, 16, 8.5, 'm_dark'], [4, 4, 4, 12, 13, 12, { all: 'glow_paper_white', fit: true, glow: 1.3 }], [5, 3, 5, 11, 4, 11, 'm_dark'], [5, 13, 5, 11, 13.5, 11, 'm_dark']], L, { solid: false, hardness: 0.3, blast: 0 });
  shape1('CEILING_LIGHT', 'Ceiling Light Panel', 'm_white', [[2, 15, 2, 14, 16, 14], [3, 14.5, 3, 13, 15, 13, { all: 'glow_panel', fit: true, glow: 1.35 }]], L, { solid: false, hardness: 0.3, blast: 0 });
  cube('LIGHT_PANEL', 'Light Panel Block', 'glow_panel', L, { hardness: 0.3, blast: 0 });
  cube('GLOW_STRIP', 'Glow Strip Block', 'glow_strip', L, { hardness: 0.3, blast: 0 });
  // Plaques and signs (flat on a wall).
  const PLAQUE = (t) => [[0, 4, 2, 1, 12, 14, { all: t, ew: t, fit: true }]];
  facing('PLAQUE_BRASS', 'Brass Plaque', 'plaque_brass', PLAQUE('plaque_brass'), D, { solid: false, hardness: 1, ...METAL });
  facing('PLAQUE_WOOD', 'Wooden Sign Board', 'plaque_wood', PLAQUE('plaque_wood'), D, { solid: false, hardness: 1, ...AXE });
  facing('PLAQUE_STONE', 'Stone Tablet', 'plaque_stone', PLAQUE('plaque_stone'), D, { solid: false, hardness: 1, ...METAL });
  facing('WANTED_BOARD', 'Notice Board', 'notice', [[0, 2, 1, 1.5, 15, 15, { all: 'planks_dark', ew: 'notice', fit: true }]], D, { solid: false, hardness: 1, ...AXE });
  facing('WALL_CLOCK', 'Wall Clock', 'planks_dark', [[0, 4, 4, 1.5, 12, 12, { all: 'planks_dark', ew: 'clock', fit: true }]], D, { solid: false, hardness: 1, ...AXE });
  // Vents, grates, pipes.
  cube('VENT', 'Wall Vent', { top: 'm_steel', bottom: 'm_steel', side: 'vent' }, D, { hardness: 2, ...METAL });
  cube('GRATE', 'Steel Grate', 'grate', D, { render: 'cutout', opaque: false, hardness: 3, ...METAL });
  const PIPE_V = (t, c) => [[5, 0, 5, 11, 16, 11, t], [4.5, 0, 4.5, 11.5, 2, 11.5, c], [4.5, 14, 4.5, 11.5, 16, 11.5, c]];
  const PIPE_H = (t, c) => [[0, 5, 5, 16, 11, 11, t], [0, 4.5, 4.5, 2, 11.5, 11.5, c], [14, 4.5, 4.5, 16, 11.5, 11.5, c]];
  shape1('PIPE_STEEL', 'Steel Pipe', 'm_steel', PIPE_V('m_steel', 'm_dark'), D, { hardness: 2, ...METAL });
  facing('PIPE_STEEL_H', 'Steel Pipe (Side)', 'm_steel', PIPE_H('m_steel', 'm_dark'), D, { hardness: 2, ...METAL });
  shape1('PIPE_COPPER', 'Copper Pipe', 'm_copper', PIPE_V('m_copper', 'm_brass'), D, { hardness: 2, ...METAL });
  facing('PIPE_COPPER_H', 'Copper Pipe (Side)', 'm_copper', PIPE_H('m_copper', 'm_brass'), D, { hardness: 2, ...METAL });
  shape1('PIPE_VALVE', 'Pipe Valve', 'm_steel', [[5, 0, 5, 11, 16, 11], [4, 5, 4, 12, 11, 12, 'm_dark'], [7.5, 11, 7.5, 8.5, 13, 8.5, 'm_dark'], [4, 13, 7, 12, 14, 9, 'm_red'], [7, 13, 4, 9, 14, 12, 'm_red']], D, { hardness: 2, ...METAL });
  // Kitchen.
  const front = (t, side) => ({ all: side, ew: t, fit: true });
  const K = 'furniture';
  facing('COUNTER', 'Kitchen Counter', 'planks_white', [[0, 0, 0, 15, 14, 16, 'planks_white'], [15, 1, 0.5, 16, 13, 15.5, front('door_cab_white', 'planks_white')], [0, 14, 0, 16, 16, 16, 'counter_top']], K, { collide: [[0, 0, 0, 16, 16, 16]], hardness: 2.5, ...METAL });
  facing('COUNTER_SINK', 'Sink Counter', 'planks_white', [[0, 0, 0, 15, 14, 16, 'planks_white'], [15, 1, 0.5, 16, 13, 15.5, front('door_cab_white', 'planks_white')], [0, 14, 0, 16, 16, 3, 'counter_top'], [0, 14, 13, 16, 16, 16, 'counter_top'],
    [0, 14, 3, 3, 16, 13, 'counter_top'], [13, 14, 3, 16, 16, 13, 'counter_top'], [3, 12, 3, 13, 14, 13, 'm_steel'], [1, 16, 7.5, 3, 19, 8.5, 'm_steel'], [3, 18, 7.5, 6, 19, 8.5, 'm_steel']], K, { collide: [[0, 0, 0, 16, 16, 16]], hardness: 2.5, ...METAL });
  facing('OVEN', 'Kitchen Oven', 'm_white', [[0, 0, 0, 15, 16, 16, 'm_white'], [15, 0.5, 0.5, 16, 15.5, 15.5, front('oven_front', 'm_white')], [0, 16, 2, 15, 16.3, 7, 'm_dark'], [0, 16, 9, 15, 16.3, 14, 'm_dark']], K, { collide: [[0, 0, 0, 16, 16, 16]], hardness: 3, ...METAL });
  facing('FRIDGE', 'Cold Cabinet', 'm_white', [[0, 0, 0, 15, 16, 16], [15, 0.5, 0.5, 16, 15.5, 15.5, front('fridge_front', 'm_white')]], K, { collide: [[0, 0, 0, 16, 16, 16]], hardness: 3, ...METAL });
  facing('FRIDGE_STEEL', 'Steel Cold Cabinet', 'm_steel', [[0, 0, 0, 15, 16, 16], [15, 0.5, 0.5, 16, 15.5, 15.5, front('fridge_steel', 'm_steel')]], K, { collide: [[0, 0, 0, 16, 16, 16]], hardness: 3, ...METAL });
  facing('MICROWAVE', 'Countertop Oven', 'm_white', [[3, 0, 1, 12, 7, 15], [12, 0.5, 1.5, 12.5, 6.5, 14.5, front('micro_front', 'm_white')]], K, { height: 0.4375, hardness: 1, ...METAL });
  // Tech.
  facing('TV_FLAT', 'Flat Screen', 'm_black', [[5, 0, 4, 10, 1, 12], [7, 1, 7.5, 8, 4, 8.5], [6.5, 4, 0, 8, 14, 16], [8, 4.5, 0.5, 8.5, 13.5, 15.5, front('screen_on', 'm_black')]], D, { collide: [[5, 0, 0, 9, 14, 16]], hardness: 1, ...METAL, toward: true });
  facing('TV_RETRO', 'Box Screen', 'walnut_planks', [[2, 0, 2, 13, 11, 14, { all: 'walnut_planks' }], [13, 1, 3, 14, 10, 13, front('crt_front', 'walnut_planks')], [6, 11, 7.5, 7, 15, 8.5, 'm_steel'], [6, 11, 7.5, 7, 15, 8.5, 'm_steel']], D, { collide: [[2, 0, 2, 14, 11, 14]], hardness: 1, ...METAL, toward: true });
  facing('DESK_COMPUTER', 'Desk Computer', 'm_white', [[0, 0, 0, 16, 2, 16, 'planks_oak'], [3, 2, 6, 5, 3, 10], [3.5, 3, 7.5, 4.5, 5, 8.5], [3, 5, 3, 4.5, 12, 13], [4.5, 5.5, 3.5, 5, 11.5, 12.5, front('screen_on', 'm_white')], [8, 2, 3, 12, 2.6, 13, { all: 'm_white', top: 'keys', fit: true }]], D, { collide: [[0, 0, 0, 16, 12, 16]], hardness: 1, ...METAL, toward: true });
  facing('LAPTOP', 'Laptop', 'm_dark', [[5, 0, 3, 13, 0.8, 13, { all: 'm_dark', top: 'keys', fit: true }], [4.2, 0.8, 3, 5, 8, 13], [5, 1, 3.5, 5.3, 7.8, 12.5, front('screen_on', 'm_dark')]], D, { collide: [[4, 0, 3, 13, 1, 13]], height: 0.0625, hardness: 0.5, ...METAL, toward: true });
  cube('SERVER_RACK', 'Server Rack', { top: 'm_black', bottom: 'm_black', side: 'server' }, D, { hardness: 3, ...METAL });
  facing('GAME_CABINET', 'Game Cabinet', 'm_purple', [[0, 0, 1, 12, 16, 15, 'm_purple'], [12, 0, 1, 13, 7, 15, 'm_purple'], [12, 7, 2, 15, 9, 14, { all: 'm_dark', top: 'keys', fit: true }], [12, 9, 2, 12.5, 15, 14, front('arcade', 'm_dark')]], D, { collide: [[0, 0, 0, 15, 16, 16]], hardness: 2, ...METAL, toward: true });
  // Street furniture.
  shape1('BOLLARD', 'Bollard', 'm_dark', [[6, 0, 6, 10, 10, 10], [5.5, 7, 5.5, 10.5, 8, 10.5, 'm_yellow'], [6.5, 10, 6.5, 9.5, 11, 9.5]], D, { collide: [[6, 0, 6, 10, 16, 10]], hardness: 3, ...METAL });
  shape1('TRAFFIC_CONE', 'Traffic Cone', 'm_orange', [[3, 0, 3, 13, 1, 13, 'm_black'], [5, 1, 5, 11, 4, 11], [5.7, 4, 5.7, 10.3, 7, 10.3, 'm_white'], [6.4, 7, 6.4, 9.6, 10, 9.6], [7.1, 10, 7.1, 8.9, 12, 8.9]], D, { collide: [[4, 0, 4, 12, 12, 12]], height: 0.75, hardness: 0.3, blast: 0 });
  shape1('HYDRANT', 'Hydrant', 'm_red', [[4.5, 0, 4.5, 11.5, 1.5, 11.5], [5.5, 1.5, 5.5, 10.5, 10, 10.5], [3.5, 5.5, 7, 12.5, 7.5, 9, 'm_steel'], [6, 10, 6, 10, 12, 10], [7.3, 12, 7.3, 8.7, 13, 8.7, 'm_steel']], D, { collide: [[4.5, 0, 4.5, 11.5, 13, 11.5]], height: 0.8125, hardness: 3, ...METAL });
  facing('METAL_BENCH', 'Park Bench', 'planks_dark', [[1, 0, 1, 3, 7, 15, 'm_black'], [13, 0, 1, 15, 7, 15, 'm_black'], [0, 7, 0, 16, 8, 16], [1, 8, 0, 3, 17, 16, 'm_black'], [0.5, 10, 0, 2, 16, 16]], D, { collide: [[0, 0, 0, 16, 8, 16]], collideTop: 0.5, hardness: 2, ...METAL, toward: true });
  shape1('SIGN_POST', 'Sign Post', 'm_steel', [[7.5, 0, 7.5, 8.5, 16, 8.5], [7, 9, 1, 9, 15, 15, { all: 'm_steel', ew: 'sign_face', fit: true }]], D, { collide: [[7, 0, 7, 9, 16, 9]], hardness: 2, ...METAL });
  shape1('PLANTER', 'Street Planter', { top: 'hedge', bottom: 'concrete_light_gray', side: 'concrete_light_gray' }, [[0, 0, 0, 16, 8, 16, { side: 'concrete_light_gray', top: 'loam', bottom: 'concrete_light_gray' }], [2, 8, 2, 14, 14, 14, 'hedge']], D, { collide: [[0, 0, 0, 16, 8, 16]], hardness: 1.5, ...METAL });
  // Fences and railings.
  metalFence('IRON_FENCE', 'Wrought Iron Fence', 'm_black', D);
  const gr = take(); B.GLASS_RAILING = gr;
  connecting(gr, { name: 'Glass Railing', tiles: all('glass'), pass: 'glass', holes: true, hardness: 0.6, blast: 0, collide: [[7, 0, 0, 9, 16, 16], [0, 0, 7, 16, 16, 9]] }, sheetConn('glass', 'm_steel'));
  tag(gr, 1, D);
  const pk = take(); B.PICKET_FENCE = pk;
  connecting(pk, { name: 'Picket Fence', tiles: all('planks_white'), hardness: 2, ...AXE, collide: [[6, 0, 0, 10, 24, 16], [0, 0, 6, 16, 24, 10]], collideTop: 1.5 },
    { fam: 'fence', test: (nb) => nb.conn?.fam === 'fence' || fullCube(nb), build: (m) => {
      const out = [[6.5, 0, 6.5, 9.5, 13, 9.5], [7, 13, 7, 9, 14, 9]];
      for (let i = 0; i < 4; i++) if (m & (1 << i)) out.push(...faceBoxes([[9.5, 9, 7.25, 16, 10.5, 8.75, { no: 'nx' }], [9.5, 3, 7.25, 16, 4.5, 8.75, { no: 'nx' }], [12, 0, 7, 14.5, 12, 9]], i));
      return out;
    }, collide: fenceCollide, item: 3 });
  tag(pk, 1, D);
  const ch = take(); B.CHAIN_FENCE = ch;
  connecting(ch, { name: 'Chain Link Fence', tiles: all('chainlink'), holes: true, hardness: 3, ...METAL, collide: [[7, 0, 0, 9, 16, 16], [0, 0, 7, 16, 16, 9]] }, sheetConn('chainlink', 'm_steel'));
  tag(ch, 1, D);
  // Windows and doors (decor panels).
  cube('WINDOW_WOOD', 'Wood Frame Window', 'window_wood', D, { render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
  cube('WINDOW_ARCH', 'Arched Window', 'window_arch', D, { render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
  cube('WINDOW_LEADED', 'Leaded Window', 'window_leaded', D, { render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
  cube('WINDOW_MODERN', 'Modern Window', 'window_modern', D, { render: 'glass', opaque: false, hardness: 0.3, blast: 0, drop: null });
  facing('SHUTTER', 'Shutter', 'shutter', [[0, 0, 0, 1.5, 16, 16, { all: 'planks_dark', ew: 'shutter', fit: true }]], D, { hardness: 1, ...AXE });
  for (const [k, n, t, mat] of [['OAK', 'Oak', 'door_oak', AXE], ['DARK', 'Dark', 'door_dark', AXE], ['IRON', 'Iron', 'door_iron', METAL], ['GLASS', 'Glass', 'door_glass', METAL]]) {
    facing(`DOOR_${k}`, `${n} Door Panel`, t, [[0, 0, 0, 3, 16, 16, { all: k === 'IRON' || k === 'GLASS' ? 'm_steel' : 'planks_dark', ew: t, fit: true }]], D, { hardness: 2, ...mat, ...(k === 'GLASS' ? { pass: 'glass', holes: true } : {}) });
  }
  // Old-town / market.
  const AWN = (t) => [[0, 13, 0, 16, 14, 16, { all: t, fit: true }], [14.5, 9, 0, 16, 13, 16, { all: t, fit: true }]];
  facing('AWNING_RED', 'Red Market Awning', 'awning_red', AWN('awning_red'), D, { solid: false, hardness: 0.5, blast: 0 });
  facing('AWNING_GREEN', 'Green Market Awning', 'awning_green', AWN('awning_green'), D, { solid: false, hardness: 0.5, blast: 0 });
  facing('AWNING_BLUE', 'Blue Market Awning', 'awning_blue', AWN('awning_blue'), D, { solid: false, hardness: 0.5, blast: 0 });
  for (const [k, n] of [['RED', 'Red'], ['BLUE', 'Blue'], ['GREEN', 'Green'], ['YELLOW', 'Yellow'], ['PURPLE', 'Purple'], ['BLACK', 'Black']]) {
    facing(`BANNER_${k}`, `${n} Banner`, `banner_${ck(k)}`, [[0, 15, 2, 2, 16, 14, 'planks_dark'], [0.5, 1, 3, 1.2, 15, 13, { all: `banner_${ck(k)}`, fit: true }]], D, { solid: false, hardness: 0.5, blast: 0 });
  }
  cube('THATCH', 'Thatch', 'thatch', D, { hardness: 0.5, ...SOFT });
  cube('BAMBOO_MAT', 'Woven Bamboo', 'bamboo_mat', D, { hardness: 1, ...AXE });
  cube('REED_BLOCK', 'Woven Reed', 'reed', D, { hardness: 0.6, ...SOFT });
  cube('SANDBAGS', 'Sandbags', 'sandbag', D, { hardness: 0.8, ...SHOVEL });
  shape1('ANVIL_BLOCK', 'Smithing Block', 'm_dark', [[3, 0, 2, 13, 3, 14], [5, 3, 4, 11, 9, 12], [2, 9, 0, 14, 14, 16], [6, 9, 16, 10, 12, 16]], D, { collide: [[2, 0, 0, 14, 14, 16]], hardness: 5, ...PICK });
  shape1('WELL_BUCKET', 'Water Bucket Stand', 'planks_oak', [[1, 0, 7, 3, 16, 9], [13, 0, 7, 15, 16, 9], [1, 14, 7.5, 15, 15, 8.5, 'oak_log_side'], [5, 2, 5, 11, 8, 11, { side: 'barrel_side', top: 'water', bottom: 'barrel_top' }]], D, { collide: [[1, 0, 5, 15, 16, 11]], hardness: 1.5, ...AXE });
  // Ruins.
  shape1('RUBBLE', 'Rubble', 'cobble', [[0, 0, 0, 7, 3, 6], [6, 0, 5, 14, 4, 12], [2, 0, 9, 7, 2.5, 15], [9, 0, 0, 15, 2, 5, 'cobble_mossy'], [3, 3, 2, 6, 5, 5]], D, { collide: [[0, 0, 0, 16, 4, 16]], height: 0.25, hardness: 1, ...PICK, drop: B.COBBLE });
  shape1('BROKEN_PILLAR', 'Broken Pillar', { top: 'pillar_top', bottom: 'pillar_top', side: 'pillar_side' }, [[2, 0, 2, 14, 2, 14], [3, 2, 3, 13, 9, 13], [3, 9, 3, 9, 12, 13], [9, 9, 3, 13, 10.5, 9]], D, { collide: [[2, 0, 2, 14, 10, 14]], hardness: 1.5, ...PICK });
  shape1('FALLEN_COLUMN', 'Fallen Column', { top: 'pillar_side', bottom: 'pillar_side', side: 'pillar_top' }, [[0, 0, 3, 16, 10, 13]], D, { height: 0.625, hardness: 1.5, ...PICK });
  // Industrial and sci-fi.
  cube('HAZARD', 'Hazard Stripes', 'hazard', 'industrial', { hardness: 3, ...METAL });
  cube('CORRUGATED', 'Corrugated Steel', 'corrugated', 'industrial', { hardness: 3, ...METAL });
  cube('STEEL_PLATE', 'Steel Plate', 'steel_plate', 'industrial', { hardness: 4, ...PICK });
  cube('RUSTY_PLATE', 'Rusty Plate', 'rusty_plate', 'industrial', { hardness: 3, ...PICK });
  cube('TREAD_PLATE', 'Tread Plate', 'tread_plate', 'industrial', { hardness: 4, ...PICK });
  cube('HULL_PLATE', 'Hull Plate', 'hull', 'industrial', { hardness: 4, ...PICK });
  cube('TECH_PANEL', 'Tech Panel', 'tech_panel', 'industrial', { hardness: 3, ...PICK });
  cube('CIRCUIT', 'Circuit Block', 'circuit', 'industrial', { hardness: 2, ...METAL });
  cube('ENERGY_CORE', 'Energy Core', 'glow_core', 'light', { hardness: 3, ...METAL });
  cube('CONCRETE_BLOCKS', 'Cinder Blocks', 'cinder', 'industrial', { hardness: 2, ...PICK });
  cube('ASPHALT', 'Asphalt', 'asphalt', 'industrial', { hardness: 1.5, ...PICK });
  cube('ROAD_LINE', 'Road Line', { top: 'road_line', bottom: 'asphalt', side: 'asphalt' }, 'industrial', { hardness: 1.5, ...PICK });
  cube('PAVEMENT', 'Pavement Slabs', 'pavement', 'industrial', { hardness: 1.5, ...PICK });
  // Desert fort set (War: Sunkeep).
  for (const [k, n] of DESERT_STONES) {
    const t = ck(k);
    cube(`${k}`, n, `${t}_raw`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_POLISHED`, `Polished ${n}`, `${t}_polished`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_BRICKS`, `${n} Bricks`, `${t}_bricks`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_CRACKED`, `Cracked ${n} Bricks`, `${t}_cracked`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_MOSSY`, `Mossy ${n} Bricks`, `${t}_mossy`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_CHISELED`, `Chiseled ${n}`, `${t}_chiseled`, 'stone', { hardness: 1.5, ...PICK });
    cube(`${k}_TILES`, `${n} Tiles`, `${t}_tiles`, 'stone', { hardness: 1.5, ...PICK });
    slabStairs(`${k}`, n, `${t}_polished`, 'stone', { hardness: 2, ...PICK });
    slabStairs(`${k}_BRICK`, `${n} Brick`, `${t}_bricks`, 'stone', { hardness: 2, ...PICK });
    wall(k, n, `${t}_bricks`, 'stone', { hardness: 2, ...PICK });
  }
  cube('CRATE_RED', 'Red Cargo Crate', 'crate_red', D, { hardness: 2, ...AXE });
  cube('CRATE_RIBBED', 'Ribbed Steel Crate', 'crate_ribbed', D, { hardness: 3, ...METAL });
  // Survival dimensions (modes/survival/dimensions.js): the Ember Depths
  // (a hot cave world) and the Far Isles (pale islands over the void).
  const NETH = 'dimension';
  cube('CINDERROCK', 'Cinderrock', 'cinderrock', NETH, { hardness: 0.5, ...PICK });
  cube('ASHSAND', 'Ashen Sand', 'ashsand', NETH, { hardness: 0.6, ...SHOVEL });
  BLOCKS[B.ASHSAND].slowWalk = 0.5;                         // physics: walking on it is slow
  cube('EMBERGLOW', 'Emberglow Lantern Rock', 'emberglow', 'light', { hardness: 0.4, blast: 0 });
  cube('CINDER_BRICKS', 'Cinder Bricks', 'cinder_bricks', NETH, { hardness: 2, ...PICK });
  cube('CINDER_QUARTZ', 'Cinder Quartz Ore', 'cinder_quartz', NETH, { hardness: 1.5, ...PICK, drop: 'quartz_crystal' });
  cube('RIFT_PORTAL', 'Rift Portal', 'rift_portal', NETH, { render: 'glass', solid: false, opaque: false, drop: null, blast: 0 });
  cube('FARSTONE', 'Pale Farstone', 'farstone', NETH, { hardness: 3, ...PICK });
  cube('FARSTONE_BRICKS', 'Farstone Bricks', 'farstone_bricks', NETH, { hardness: 3, ...PICK });
  cube('VIOLET_TILES', 'Violet Tiles', 'violet_tiles', NETH, { hardness: 1.5, ...PICK });
  cube('VIOLET_PILLAR', 'Violet Pillar', { top: 'violet_pillar_top', bottom: 'violet_pillar_top', side: 'violet_pillar_side' }, NETH, { hardness: 1.5, ...PICK });
  shape1('SEEKER_FRAME', 'Seeker Frame', { top: 'seeker_frame_top', bottom: 'farstone', side: 'seeker_frame_side' }, [[0, 0, 0, 16, 13, 16]], NETH, { height: 0.8125, drop: null });
  shape1('SEEKER_FRAME_EYE', 'Seeker Frame (filled)', { top: 'seeker_frame_top', bottom: 'farstone', side: 'seeker_frame_side' },
    [[0, 0, 0, 16, 13, 16], [4, 13, 4, 12, 16, 12, { all: 'seeker_eye_block', glow: 1.3 }]], NETH, { height: 0.8125, collide: [[0, 0, 0, 16, 13, 16]], drop: null });
  cube('FAR_GATE', 'Far Gate', 'far_gate', NETH, { render: 'glass', solid: false, opaque: false, drop: null, blast: 0 });
  shape1('WYRM_EGG', 'Wyrm Egg', 'wyrm_egg', [[3, 0, 3, 13, 2, 13], [2, 2, 2, 14, 9, 14], [3, 9, 3, 13, 13, 13], [5, 13, 5, 11, 15, 11], [6.5, 15, 6.5, 9.5, 16, 9.5]], 'light', { collide: [[2, 0, 2, 14, 16, 14]], hardness: 3, blast: 0 });
  shape1('LANTERN_ROD', 'Pale Lantern Rod', 'lantern_rod', [[6.5, 0, 6.5, 9.5, 16, 9.5]], 'light', { collide: [[6, 0, 6, 10, 16, 10]], hardness: 0.3, blast: 0 });
  // ---- Farming: farmland and four crops, 4 growth stages each (see game/farming.js).
  BLOCKS[shape1('FARMLAND', 'Farmland', { top: 'farmland', bottom: 'loam', side: 'loam' }, [[0, 0, 0, 16, 15, 16]], 'nature', { collide: [[0, 0, 0, 16, 15, 16]], hardness: 0.6, tool: 'shovel', blast: 0, drop: 'block:' + B.LOAM })].farmland = true;   // def() keeps only known fields, so flags are set after
  for (const [key, name, kind] of [['WHEAT', 'Wheat', 'wheat'], ['CARROTS', 'Carrots', 'carrot'], ['POTATOES', 'Potatoes', 'potato'], ['BEETS', 'Beetroots', 'beet']]) {
    for (let st = 0; st < 4; st++) {
      const id = cube(`${key}_${st}`, name, `crop_${kind}_${st}`, 'nature', { render: 'cross', solid: false, opaque: false, hardness: 0, blast: 0, drop: null });
      BLOCKS[id].crop = { kind, stage: st, max: 3 };
      if (st === 0) B[key] = id;
    }
  }
  // ---- Far Isles outer islands (modes/survival/dimgen.js): violet moss on
  // pale stone, glowing crystals, and the driftreed plant with its pods.
  cube('FARSTONE_MOSS', 'Starmoss Farstone', { top: 'starmoss_top', bottom: 'farstone', side: 'starmoss_side' }, NETH, { hardness: 3, ...PICK, drop: 'block:' + B.FARSTONE });
  cube('VOID_CRYSTAL', 'Void Crystal Cluster', 'void_crystal', 'light', { render: 'cross', solid: false, opaque: false, hardness: 0.3, blast: 0 });
  cube('CRYSTAL_BLOCK', 'Violet Crystal', 'violet_crystal', 'light', { hardness: 1, blast: 0 });
  shape1('DRIFTREED', 'Driftreed Stalk', { top: 'driftreed_top', bottom: 'driftreed_top', side: 'driftreed' }, [[4, 0, 4, 12, 16, 12]], 'nature', { hardness: 0.4, tool: 'axe', blast: 0 });
  shape1('DRIFT_POD', 'Driftreed Pod', 'drift_pod', [[3, 0, 3, 13, 9, 13, { all: 'drift_pod', glow: 1.2 }], [4.5, 9, 4.5, 11.5, 12, 11.5, { all: 'drift_pod', glow: 1.2 }]], 'nature', { collide: [[3, 0, 3, 13, 12, 13]], hardness: 0.2, blast: 0, drop: 'drift_fruit' });
  // Ember Depths fortresses (dimgen.js): a dark iron cage around a burning
  // core that calls up Ember Wisps while a player is near (dimensions.js).
  shape1('EMBER_SPAWNER', 'Ember Cage', 'ember_cage', [[0, 0, 0, 16, 16, 16], [4.5, 4.5, 4.5, 11.5, 11.5, 11.5, { all: 'ember_core', glow: 1.4 }]], NETH,
    { holes: true, collide: [[0, 0, 0, 16, 16, 16]], hardness: 5, tool: 'pickaxe', needsTool: true, blast: 0, drop: null });
  // Next new block goes here (append only).

  return next;
}

// ======================================================================= painters
export function buildingPainters(h) {
  const { N, hex, mixc, rc, h2, panel, brickRows, rampOf, fbm, vnoise, fillc, rect, line, stone, cobble, polished, stoneBricks, planks, logSide, logTop, leaves, wool, stainedGlass, clayBand, lampOf, crack, chip, PAL, R, transpose, grainH, nail, rivet, barrelSide, crateTile, windowTile } = h;
  const out = {};
  const lighten = (c, t) => mixc(c, [255, 255, 255], t);
  const darken = (c, t) => c.map((v) => v * (1 - t));
  // Ramp straight from one colour (dark -> light, 6 shades).
  const ramp6 = (hx) => rampOf(hx);

  function concrete(p, hx) {
    const r = ramp6(hx), v = vnoise(p.seed, 4, 4);
    panel(p, 0, 0, 64, 64, r, { base: 3, lit: 0.7, dark: 0.8, rim: 1, tone: v, amp: 0.18, dith: 0.45 });
    for (let k = 0; k < 40; k++) p.set(Math.floor(h2(k, 1, p.seed) * 64), Math.floor(h2(k, 2, p.seed) * 64), r[h2(k, 3, p.seed) < 0.5 ? 2 : 4]);
  }
  function powder(p, hx) {
    const r = ramp6(hx);
    p.each((x, y) => { const g = h2(x, y, p.seed), g2 = h2(x >> 1, y >> 1, p.seed + 3); p.set(x, y, rc(r, 2.9 + (g - 0.5) * 1.6 + (g2 - 0.5) * 0.8, x, y, 0.3)); });
    p.bevel(1.05, 0.88);
  }
  function glazed(p, hx, k) {
    const c = hex(hx), r = ramp6(hx), lt = lighten(c, 0.65), dk = darken(c, 0.45);
    const kind = k % 4;
    p.each((x, y) => {
      const qx = x % 32, qy = y % 32, quad = (x >> 5) + (y >> 5) * 2;
      // rotate the motif per quadrant so the tile swirls
      let u = qx, v = qy;
      if (quad === 1) [u, v] = [qy, 31 - qx]; else if (quad === 3) [u, v] = [31 - qx, 31 - qy]; else if (quad === 2) [u, v] = [31 - qy, qx];
      let col = rc(r, 3.2 + (h2(x >> 2, y >> 2, p.seed) - 0.5) * 0.4, x, y, 0.3);
      if (kind === 0) { const d = Math.hypot(u, v); if (d > 14 && d < 18) col = lt; else if (d > 24 && d < 26) col = dk; }
      else if (kind === 1) { const d = Math.abs(u - 16) + Math.abs(v - 16); if (d > 9 && d < 13) col = lt; else if (d < 4) col = dk; }
      else if (kind === 2) { if ((u + (v >> 3) * 4) % 16 < 3) col = lt; if (v % 8 === 0) col = dk; }
      else { if ((Math.abs(u - 16) < 2 || Math.abs(v - 16) < 2) && Math.hypot(u - 16, v - 16) < 12) col = lt; if (Math.hypot(u, v) < 6) col = dk; }
      p.set(x, y, col);
    });
    for (let i = 0; i < N; i++) { p.mul(i, 0, 1.15); p.mul(0, i, 1.15); p.mul(i, N - 1, 0.75); p.mul(N - 1, i, 0.75); }
    for (let i = 6; i < 20; i++) p.set(i, 26 - i, lighten(c, 0.85));   // glaze shine
  }
  function cbrick(p, hx) {
    const r = ramp6(hx), t = vnoise(p.seed, 6, 6);
    const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ h: 8, ws: [16, 16, 16, 16], off: i % 2 ? 8 : 0 }));
    brickRows(p, rows, r, mixc(hex('#c8c2b8'), hex(hx), 0.15), { mw: 1, base: 2.8, vary: 0.6, lit: 1, dark: 1.1, tone: t, amp: 0.3 });
  }
  function mosaic(p, hx) {
    const r = ramp6(hx);
    fillc(p, hex('#d8d2c6'));
    for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 8; tx++) panel(p, tx * 8 + 1, ty * 8 + 1, 7, 7, r, { base: 2.4 + h2(tx, ty, p.seed) * 1.8, lit: 0.8, dark: 0.8, rim: 1, rim2: false, dith: 0.2 });
  }
  function terra(p, hx) { clayBand(p, '#' + darken(hex(hx), 0.18).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')); }
  const toHex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

  COLOURS.forEach(([k, , hx], i) => {
    const t = ck(k);
    out[`concrete_${t}`] = (p) => concrete(p, hx);
    out[`powder_${t}`] = (p) => powder(p, toHex(lighten(hex(hx), 0.12)));
    if (OLD_GLASS[k] == null) out[`glass_${t}`] = (p) => stainedGlass(p, hx);
    out[`glazed_${t}`] = (p) => glazed(p, hx, i);
    out[`terra_${t}`] = (p) => terra(p, hx);
    if (TEAM_FLUFF[k] == null) out[`fluffx_${t}`] = (p) => wool(p, hex(hx));
    out[`cbrick_${t}`] = (p) => cbrick(p, hx);
    out[`mosaic_${t}`] = (p) => mosaic(p, hx);
    out[`glow_${t}`] = (p) => lampOf(p, rampOf(toHex(lighten(hex(hx), 0.25))), PAL.iron);
  });

  // ---- stone families
  function chiseled(p, r) {
    panel(p, 0, 0, 64, 64, r, { base: 3.2, lit: 1.2, dark: 1.3, rim: 3, dith: 0.4 });
    panel(p, 10, 10, 44, 44, r, { base: 2.4, lit: -1, dark: -1.1, rim: 2, dith: 0.4 });
    for (let y = 0; y < 44; y++) for (let x = 0; x < 44; x++) {
      const d = Math.abs(x - 21.5) + Math.abs(y - 21.5);
      if (d < 14 && d > 11) p.set(10 + x, 10 + y, r[x + y < 44 ? 5 : 1]);
      if (d < 5) p.set(10 + x, 10 + y, r[3]);
    }
  }
  function tiles4(p, r) {
    fillc(p, r[0]);
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) panel(p, tx * 32 + 1, ty * 32 + 1, 31, 31, r, { base: 3 + (h2(tx, ty, p.seed) - 0.5) * 0.6, lit: 1.2, dark: 1.2, rim: 2, dith: 0.4 });
  }
  const crackIt = (p, r, n = 6) => { for (let k = 0; k < n; k++) crack(p, Math.floor(h2(k, 7, p.seed) * 60), Math.floor(h2(k, 8, p.seed) * 60), 14 + Math.floor(h2(k, 9, p.seed) * 12), r, p.seed + k); };
  const mossIt = (p) => { const n = fbm(p.seed + 1, 12, 3); p.each((x, y) => { if (n(x, y) > 0.58) p.set(x, y, mixc(p.get(x, y), hex('#5a9a3a'), 0.75)); }); };
  for (const [k, , hx] of STONES) {
    const t = ck(k), r = rampOf(hx);
    out[`${t}_raw`] = (p) => stone(p, hx, false);
    out[`${t}_polished`] = (p) => polished(p, hx);
    out[`${t}_bricks`] = (p) => stoneBricks(p, hx);
    out[`${t}_cracked`] = (p) => { stoneBricks(p, hx); crackIt(p, r); };
    out[`${t}_mossy`] = (p) => { stoneBricks(p, hx); mossIt(p); };
    out[`${t}_chiseled`] = (p) => chiseled(p, r);
    out[`${t}_tiles`] = (p) => tiles4(p, r);
  }
  out.bricks_cracked = (p) => { stoneBricks(p); crackIt(p, PAL.stone); };
  out.red_brick_cracked = (p) => { h.bricks(p); crackIt(p, PAL.terra); };
  out.cobble_mossy = (p) => cobble(p, '#9aa0ac', true);
  out.stone_chiseled = (p) => chiseled(p, PAL.stone);
  out.overgrown_side = (p) => {
    stone(p);
    const n = fbm(p.seed + 3, 10, 2);
    p.each((x, y) => { const lim = 10 + n(x, 0) * 14; if (y < lim) p.set(x, y, rc(PAL.leaf, 3.5 - y / 12 + (h2(x, y, 2) - 0.5), x, y, 0.6)); });
  };

  // ---- woods
  for (const [k, , pl, gr, bark, bl, ring, rd, lb, ll, ldk] of NEW_WOODS) {
    const t = ck(k);
    out[`${t}_planks`] = (p) => planks(p, pl, gr);
    out[`${t}_log_side`] = (p) => logSide(p, bark, bl);
    out[`${t}_log_top`] = (p) => logTop(p, ring, rd, bark);
    out[`${t}_leaf`] = (p) => leaves(p, lb, ll, ldk);
  }
  out.planks_white = (p) => planks(p, '#e8e4dc', '#b8b0a4');
  out.weathered_planks = (p) => planks(p, '#9a948a', '#5e5a54');
  out.parquet = (p) => {
    const r = PAL.plank;
    for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) {
      const x0 = bx * 16, y0 = by * 16, vert = (bx + by) % 2 === 0;
      for (let s = 0; s < 4; s++) {
        const b = 2.6 + (h2(bx * 4 + s, by, p.seed) - 0.5) * 1.2;
        if (vert) panel(p, x0 + s * 4, y0, 4, 16, r, { base: b, lit: 0.8, dark: 1, rim: 1, rim2: false, dith: 0.6 });
        else panel(p, x0, y0 + s * 4, 16, 4, r, { base: b, lit: 0.8, dark: 1, rim: 1, rim2: false, dith: 0.6 });
      }
    }
  };
  out.log_cabin = (p) => {
    const r = PAL.oak;
    for (let b = 0; b < 4; b++) for (let y = 0; y < 16; y++) for (let x = 0; x < N; x++) {
      const yy = b * 16 + y, prof = Math.sin(Math.PI * (y + 0.5) / 16);
      p.set(x, yy, rc(r, 0.8 + prof * 3.6 + (h2(x >> 3, yy, p.seed) - 0.5) * 0.6, x, yy, 0.6));
    }
  };

  // ---- metals and misc materials
  const METALS = {
    m_steel: PAL.steel, m_dark: PAL.iron, m_black: R('#0e0f12', '#17181d', '#202229', '#2b2e36', '#3a3e48', '#50555f'),
    m_white: R('#9aa0a8', '#b8bec6', '#d2d7dd', '#e4e8ec', '#f2f4f6', '#ffffff'), m_red: rampOf('#c0302a'), m_blue: rampOf('#2f5fb0'),
    m_yellow: rampOf('#e8b81e'), m_green: rampOf('#2f7a3a'), m_orange: rampOf('#ee6a14'), m_purple: rampOf('#5a2e8a'),
    m_copper: R('#5a2a14', '#8a4222', '#b65e32', '#d47c48', '#eaa070', '#f8c8a0'), m_brass: PAL.brass,
  };
  const brushed = (p, r, rib = 0) => { const s = vnoise(p.seed, 3, 32); p.each((x, y) => p.set(x, y, rc(r, 3 + (s(x, y) - 0.5) * 0.9 + (rib && (y % rib === 0) ? 1 : rib && (y % rib === rib - 1) ? -1 : 0), x, y, 0.3))); };
  for (const [name, r] of Object.entries(METALS)) out[name] = (p) => { brushed(p, r); p.bevel(1.1, 0.8); };
  for (const [k, hx] of [['red', '#c0302a'], ['blue', '#2f5fb0'], ['yellow', '#e8b81e'], ['green', '#2f7a3a'], ['gray', '#6a7078']]) {
    out[`drum_${k}`] = (p) => {
      const r = rampOf(hx);
      p.each((x, y) => p.set(x, y, rc(r, 2.8 + Math.sin(x / 64 * Math.PI * 2) * 0.6 + (h2(x, y, p.seed) - 0.5) * 0.3, x, y, 0.4)));
      for (const y0 of [6, 30, 54]) for (let x = 0; x < N; x++) { p.set(x, y0, r[5]); p.set(x, y0 + 1, r[4]); p.set(x, y0 + 2, r[1]); p.set(x, y0 + 3, r[0]); }
    };
  }
  out.drum_top = (p) => { const r = PAL.iron; p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); p.set(x, y, rc(r, d > 28 ? 4 : d > 25 ? 1.5 : 3 - (d < 6 && d > 4 ? 1.4 : 0), x, y, 0.4)); }); p.set(20, 20, r[0]); };
  out.can_steel = (p) => { const r = PAL.steel; p.each((x, y) => p.set(x, y, rc(r, 3 + ((x % 8) < 2 ? 1 : (x % 8) > 5 ? -0.8 : 0), x, y, 0.3))); for (let x = 0; x < N; x++) { p.set(x, 0, r[5]); p.set(x, 1, r[4]); } };
  out.barrel_dark = (p) => { barrelSide(p); p.each((x, y) => { const c = p.get(x, y); p.set(x, y, darken(c, 0.35)); }); };
  out.crate_dark = (p) => { crateTile(p, 0, 0, 64); p.each((x, y) => p.set(x, y, darken(p.get(x, y), 0.4))); };
  out.crate_supply = (p) => { crateTile(p, 0, 0, 64); p.each((x, y) => { const c = p.get(x, y); p.set(x, y, mixc(c, hex('#4a5a2e'), 0.55)); }); for (let i = 26; i < 38; i++) for (let k = 30; k < 34; k++) { p.set(i, k, [235, 230, 210]); p.set(k, i, [235, 230, 210]); } };
  out.crate_steel = (p) => {
    const r = PAL.steel; brushed(p, r);
    panel(p, 0, 0, 64, 6, r, { base: 3.4, rim: 1 }); panel(p, 0, 58, 64, 6, r, { base: 3.4, rim: 1 }); panel(p, 0, 0, 6, 64, r, { base: 3.4, rim: 1 }); panel(p, 58, 0, 6, 64, r, { base: 3.4, rim: 1 });
    for (let t = 6; t < 58; t++) for (let k = -2; k <= 2; k++) { p.set(t + k, t, r[k === -2 ? 5 : k === 2 ? 0 : 3]); }
    for (const [x, y] of [[2, 2], [59, 2], [2, 59], [59, 59]]) rivet(p, x, y, r);
  };
  out.fruit_top = (p) => {
    crateTile(p, 0, 0, 64, true);
    for (let k = 0; k < 22; k++) {
      const cx = 8 + h2(k, 1, p.seed) * 48, cy = 8 + h2(k, 2, p.seed) * 48, red = h2(k, 3, p.seed) < 0.6;
      const r = red ? rampOf('#c8302a') : rampOf('#e8a01e');
      for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const d = Math.hypot(x, y); if (d < 5) p.set(Math.round(cx + x), Math.round(cy + y), rc(r, 4 - d * 0.5 - (x + y) * 0.1, x, y, 0.4)); }
    }
  };
  out.jars = (p) => {
    fillc(p, [0, 0, 0], 0);
    for (let y = 8; y < 64; y++) for (let x = 6; x < 58; x++) p.set(x, y, mixc(hex('#c8e0d8'), hex('#e88a3a'), y > 26 ? 0.8 : 0.1), y > 26 ? 255 : 150);
    rect(p, 10, 0, 44, 8, hex('#b8862e'));
  };
  out.reed = (p) => { const r = PAL.rope; p.each((x, y) => { const cell = ((x >> 3) + (y >> 3)) % 2; const u = cell ? x % 8 : y % 8; p.set(x, y, rc(r, 2.2 + Math.sin(u / 8 * Math.PI) * 2, x, y, 0.5)); }); };
  out.bamboo_mat = (p) => { const r = R('#6a7a1e', '#8a9a2a', '#a8b83a', '#c4d05a', '#d8e07a', '#ecf0a8'); p.each((x, y) => { const cell = ((x >> 4) + (y >> 4)) % 2; const u = cell ? x % 16 : y % 16; p.set(x, y, rc(r, 1.6 + Math.sin(u / 16 * Math.PI) * 3, x, y, 0.5)); }); };
  out.thatch = (p) => { const r = R('#6a4a1a', '#8a6424', '#a88232', '#c4a046', '#dcbc62', '#f0d888'); p.each((x, y) => p.set(x, y, rc(r, 2.2 + (h2(x, y >> 2, p.seed) - 0.5) * 3 + (y % 16 < 2 ? -1.2 : 0), x, y, 0.4))); };
  out.sandbag = (p) => {
    const r = R('#6a5a3a', '#8a7650', '#a89264', '#c2ac7c', '#d6c294', '#e8d8b0');
    const rows = [0, 1, 2, 3].map((i) => ({ h: 16, ws: [32, 32], off: i % 2 ? 16 : 0 }));
    brickRows(p, rows, r, r[0], { mw: 1, base: 2.8, vary: 0.4, lit: 1.4, dark: 1.6, rim: 3 });
  };
  out.vent = (p) => { const r = PAL.steel; brushed(p, r); for (let y = 6; y < 58; y += 6) for (let x = 6; x < 58; x++) { p.set(x, y, r[0]); p.set(x, y + 1, r[0]); p.set(x, y + 2, r[1]); p.set(x, y + 3, r[5]); } p.bevel(1.15, 0.75, 3); };
  out.grate = (p) => { const r = PAL.iron; p.each((x, y) => { const hole = x % 8 > 1 && y % 8 > 1; p.set(x, y, rc(r, 3 + (x % 8 === 0 || y % 8 === 0 ? 1 : 0), x, y, 0.3), hole ? 0 : 255); }); };
  out.chainlink = (p) => { const r = PAL.steel; p.each((x, y) => { const a = (x + y) % 12, b = (x - y + 64) % 12; const on = a < 1.5 || b < 1.5; p.set(x, y, r[on ? 4 : 2], on ? 255 : 0); }); for (let x = 0; x < N; x++) { p.set(x, 0, r[3]); p.set(x, 63, r[1]); } };
  out.counter_top = (p) => polished(p, '#d8d4cc');
  out.door_cab = (p) => { fillc(p, [0, 0, 0], 0); const r = PAL.plank; panel(p, 0, 0, 64, 64, r, { base: 2.6, rim: 3 }); panel(p, 10, 10, 44, 44, r, { base: 3, lit: -0.8, dark: -0.8, rim: 2 }); rect(p, 50, 28, 4, 8, hex('#c8a040')); };
  out.door_cab_white = (p) => { const r = METALS.m_white; panel(p, 0, 0, 64, 64, r, { base: 3, rim: 2 }); panel(p, 8, 8, 48, 48, r, { base: 3.4, lit: -0.6, dark: -0.6, rim: 1 }); rect(p, 26, 6, 12, 3, hex('#5a6068')); };
  out.oven_front = (p) => {
    const r = METALS.m_white; panel(p, 0, 0, 64, 64, r, { base: 3.2, rim: 2 });
    rect(p, 8, 18, 48, 36, hex('#1a1c22')); rect(p, 12, 22, 40, 28, hex('#3a2a1e'));
    for (let x = 14; x < 50; x++) p.set(x, 30, hex('#e86a1e'));
    rect(p, 10, 12, 44, 3, hex('#5a6068'));
    for (const x of [12, 24, 40, 52]) rect(p, x, 4, 4, 4, hex('#2a2c32'));
  };
  out.fridge_front = (p) => { const r = METALS.m_white; panel(p, 0, 0, 64, 22, r, { base: 3.3, rim: 2 }); panel(p, 0, 22, 64, 42, r, { base: 3.3, rim: 2 }); rect(p, 52, 6, 3, 12, hex('#7a8088')); rect(p, 52, 28, 3, 22, hex('#7a8088')); };
  out.fridge_steel = (p) => { const r = PAL.steel; brushed(p, r); panel(p, 0, 0, 31, 64, r, { base: 3.2, rim: 1, rim2: false }); panel(p, 33, 0, 31, 64, r, { base: 3.2, rim: 1, rim2: false }); rect(p, 27, 16, 2, 30, r[0]); rect(p, 35, 16, 2, 30, r[0]); };
  out.micro_front = (p) => { const r = METALS.m_white; panel(p, 0, 0, 64, 64, r, { base: 3.2, rim: 2 }); rect(p, 6, 10, 38, 44, hex('#202228')); rect(p, 10, 14, 30, 36, hex('#3a4048')); for (let y = 14; y < 50; y += 8) rect(p, 50, y, 8, 4, hex('#2a2c32')); };
  out.screen_on = (p) => {
    p.each((x, y) => { const sky = mixc(hex('#3a6ad8'), hex('#a8e0ff'), y / 40); const hill = y > 40 + Math.sin(x / 9) * 5 ? mixc(hex('#3a9a4a'), hex('#1e5a2a'), (y - 40) / 24) : sky; p.set(x, y, hill); });
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { p.set(i, k, [16, 16, 20]); p.set(k, i, [16, 16, 20]); p.set(i, 63 - k, [16, 16, 20]); p.set(63 - k, i, [16, 16, 20]); }
    for (let k = 0; k < 18; k++) p.set(8 + k, 30 - k, [255, 255, 255], 255);
  };
  out.crt_front = (p) => {
    fillc(p, hex('#5a3a22'));
    p.each((x, y) => { const dx = (x - 26) / 22, dy = (y - 32) / 24; const d = Math.pow(Math.abs(dx), 4) + Math.pow(Math.abs(dy), 4); if (d < 1) p.set(x, y, mixc(hex('#2a4a3a'), hex('#8ad0a8'), 0.6 - d * 0.5 + ((y & 1) ? 0 : 0.08))); });
    for (const y of [16, 30]) for (let x = 54; x < 60; x++) for (let k = 0; k < 6; k++) p.set(x, y + k, hex('#c8c0a8'));
  };
  out.keys = (p) => { fillc(p, hex('#2a2c32')); for (let y = 4; y < 60; y += 10) for (let x = 3; x < 61; x += 8) rect(p, x, y, 6, 7, hex('#d8dce0')); };
  out.server = (p) => {
    fillc(p, hex('#141518'));
    for (let y = 2; y < 64; y += 10) { rect(p, 3, y, 58, 8, hex('#24262c')); for (let x = 6; x < 40; x += 3) rect(p, x, y + 2, 2, 4, hex('#0a0b0d')); p.set(48, y + 3, [60, 230, 90]); p.set(52, y + 3, (y / 10) % 3 ? [60, 230, 90] : [240, 160, 40]); p.set(56, y + 3, [60, 140, 240]); }
  };
  out.arcade = (p) => {
    p.each((x, y) => p.set(x, y, y % 2 ? hex('#141830') : hex('#1a2040')));
    for (let k = 0; k < 6; k++) rect(p, 10 + k * 8, 14, 5, 4, hex('#e8e83a'));
    rect(p, 28, 44, 8, 6, hex('#3ae8e8')); for (let k = 0; k < 3; k++) rect(p, 14 + k * 16, 28, 6, 6, hex('#e83a8a'));
  };
  out.sign_face = (p) => { fillc(p, hex('#2a6a3a')); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { p.set(i, k, [240, 240, 240]); p.set(k, i, [240, 240, 240]); p.set(i, 63 - k, [240, 240, 240]); p.set(63 - k, i, [240, 240, 240]); } for (const y of [20, 32, 44]) rect(p, 12, y, 40 - (y % 3) * 6, 4, hex('#f0f0f0')); };
  // Windows and doors.
  out.window_wood = (p) => windowTile(p);
  out.window_arch = (p) => {
    const fr = PAL.marble;
    p.each((x, y) => p.set(x, y, mixc(hex('#a8d8ec'), hex('#e6f7ff'), 0.7 - y / 128), 80));
    p.each((x, y) => { const inArch = y > 24 ? x > 6 && x < 57 : Math.hypot(x - 31.5, y - 24) < 25; if (!inArch) p.set(x, y, rc(fr, 3 + (h2(x, y, 1) - 0.5), x, y, 0.5)); else if (Math.abs(x - 31.5) < 1.5) p.set(x, y, fr[2]); });
  };
  out.window_leaded = (p) => {
    p.each((x, y) => p.set(x, y, mixc(hex('#b8d8c8'), hex('#f0f4d8'), h2(x >> 3, y >> 3, p.seed)), 110));
    p.each((x, y) => { if ((x + y) % 16 === 0 || (x - y + 64) % 16 === 0) p.set(x, y, hex('#2a2c30'), 255); });
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { p.set(i, k, hex('#3a3c42')); p.set(k, i, hex('#3a3c42')); p.set(i, 63 - k, hex('#2a2c30')); p.set(63 - k, i, hex('#2a2c30')); }
  };
  out.window_modern = (p) => {
    p.each((x, y) => p.set(x, y, mixc(hex('#3a5a78'), hex('#9ac8e8'), 0.3 + (x + y) / 200), 120));
    for (let k = 0; k < 30; k++) { p.set(10 + k, 50 - k, [255, 255, 255], 120); p.set(20 + k, 56 - k, [255, 255, 255], 80); }
    const r = PAL.iron; for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) { p.set(i, k, r[4]); p.set(k, i, r[4]); p.set(i, 63 - k, r[1]); p.set(63 - k, i, r[1]); }
  };
  out.shutter = (p) => { const r = rampOf('#3a6a4a'); p.each((x, y) => p.set(x, y, rc(r, 3 + (y % 8 < 2 ? 1 : y % 8 > 5 ? -1 : 0), x, y, 0.4))); for (let i = 0; i < N; i++) { p.set(i, 0, r[5]); p.set(0, i, r[5]); p.set(i, 63, r[0]); p.set(63, i, r[0]); } };
  const doorTile = (p, r, glassy = false) => {
    panel(p, 0, 0, 64, 64, r, { base: 2.8, rim: 3 });
    for (const [y0, hh] of [[6, 24], [34, 24]]) {
      if (glassy) { for (let y = y0; y < y0 + hh; y++) for (let x = 8; x < 56; x++) p.set(x, y, mixc(hex('#a8d8ec'), hex('#e6f7ff'), 0.5), 90); }
      else panel(p, 8, y0, 48, hh, r, { base: 3.1, lit: -0.9, dark: -0.9, rim: 2 });
    }
    rect(p, 50, 30, 4, 5, hex('#d8b040'));
  };
  out.door_oak = (p) => doorTile(p, PAL.plank);
  out.door_dark = (p) => doorTile(p, PAL.oak);
  out.door_iron = (p) => { doorTile(p, PAL.steel); for (const [x, y] of [[4, 4], [57, 4], [4, 57], [57, 57]]) rivet(p, x, y, PAL.steel); };
  out.door_glass = (p) => { fillc(p, [0, 0, 0], 0); doorTile(p, PAL.steel, true); };
  // Signs, cloth, lights.
  const board = (p, r, border) => { panel(p, 0, 0, 64, 64, border, { base: 2.6, rim: 2 }); panel(p, 5, 5, 54, 54, r, { base: 3, lit: 0.6, dark: 0.8, rim: 1 }); };
  out.plaque_brass = (p) => { board(p, PAL.brass, PAL.brass); for (const y of [22, 32, 42]) rect(p, 14, y, 36, 3, PAL.brass[1]); };
  out.plaque_wood = (p) => { board(p, PAL.plank, PAL.oak); for (const y of [22, 32, 42]) rect(p, 12, y, 40 - (y % 4) * 3, 3, PAL.oak[0]); };
  out.plaque_stone = (p) => { board(p, PAL.stone, PAL.grey); for (const y of [20, 30, 40]) rect(p, 14, y, 36, 2, PAL.stone[1]); };
  out.notice = (p) => {
    const r = R('#8a6a3a', '#a8844a', '#c49e5e', '#dcb87a', '#ecd09a', '#f8e8c0');
    board(p, R('#5a3a1e', '#6e4a28', '#845a32', '#9a6c3c', '#b08048', '#c49458'), PAL.oak);
    for (const [x, y, w, hh] of [[8, 8, 22, 26], [34, 10, 22, 18], [12, 38, 20, 18], [36, 32, 20, 24]]) {
      panel(p, x, y, w, hh, r, { base: 3.6, lit: 0.6, dark: 0.8, rim: 1 });
      for (let yy = y + 5; yy < y + hh - 3; yy += 4) rect(p, x + 3, yy, w - 6, 1, r[0]);
      p.set(x + (w >> 1), y + 1, [200, 40, 40]);
    }
  };
  out.clock = (p) => {
    fillc(p, [0, 0, 0], 0);
    p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); if (d < 30) p.set(x, y, d > 26 ? PAL.oak[2] : hex('#f4eedc')); });
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; p.set(Math.round(31.5 + Math.cos(a) * 22), Math.round(31.5 + Math.sin(a) * 22), [30, 30, 30]); }
    line(p, 32, 32, 32, 14, [30, 30, 30]); line(p, 32, 32, 44, 38, [30, 30, 30]);
  };
  const stripes = (p, a, b, w = 8) => p.each((x, y) => p.set(x, y, mixc(((x / w) | 0) % 2 ? hex(a) : hex(b), [0, 0, 0], y > 56 ? 0.25 : (h2(x, y, p.seed) - 0.5) * 0.08)));
  out.awning_red = (p) => stripes(p, '#c8302a', '#f2ece0');
  out.awning_green = (p) => stripes(p, '#2f7a3a', '#f2ece0');
  out.awning_blue = (p) => stripes(p, '#2f5fb0', '#f2ece0');
  for (const [k, hx] of [['red', '#b3302b'], ['blue', '#3546a6'], ['green', '#4d7a2a'], ['yellow', '#e0b020'], ['purple', '#7a37ab'], ['black', '#25262c']]) {
    out[`banner_${k}`] = (p) => {
      wool(p, hex(hx));
      const gold = PAL.gold;
      for (let i = 0; i < N; i++) for (let k2 = 0; k2 < 3; k2++) { p.set(i, k2, gold[3]); p.set(k2, i, gold[3]); p.set(63 - k2, i, gold[2]); }
      p.each((x, y) => { const d = Math.abs(x - 31.5) + Math.abs(y - 28) * 0.8; if (d < 12 && d > 8) p.set(x, y, gold[4]); if (y > 56 && (x % 10) < 5) p.set(x, y, [0, 0, 0], 0); });
    };
  }
  out.glow_strip = (p) => { const g = R('#0a5a6a', '#1a8a9a', '#3ac0d0', '#7ae8f0', '#c0f8ff', '#ffffff'); p.each((x, y) => { const band = Math.abs((y % 16) - 7.5); p.set(x, y, band < 3 ? rc(g, 5 - band * 0.6, x, y, 0.3) : rc(PAL.graphite, 2.5, x, y, 0.4)); }); };
  out.glow_paper_red = (p) => { const g = R('#7a1a14', '#b02a1e', '#e04a2a', '#f8823a', '#ffc070', '#fff0c0'); p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); p.set(x, y, rc(g, 5 - d / 9 - (y % 10 === 0 ? 1.2 : 0), x, y, 0.6)); }); };
  out.glow_paper_white = (p) => { const g = R('#a88a5a', '#d0b07a', '#ecd09a', '#f8e8c0', '#fff6e0', '#ffffff'); p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); p.set(x, y, rc(g, 5.2 - d / 10 - (y % 12 === 0 ? 1 : 0), x, y, 0.6)); }); };
  out.glow_panel = (p) => { const g = R('#a8b0b8', '#c8d0d8', '#e0e8ee', '#f0f6fa', '#fafdff', '#ffffff'); p.each((x, y) => p.set(x, y, rc(g, x < 3 || y < 3 || x > 60 || y > 60 ? 1 : 4.6, x, y, 0.3))); };
  out.glow_bulb = (p) => { const g = PAL.glow; p.each((x, y) => p.set(x, y, rc(g, 5.3 - Math.abs(y - 32) / 9, x, y, 0.6))); };
  out.glow_core = (p) => {
    const g = R('#2a0a6a', '#4a1aa8', '#7a3ae8', '#a87aff', '#d8c0ff', '#ffffff');
    p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); p.set(x, y, rc(d < 20 ? g : PAL.graphite, d < 20 ? 5.4 - d / 5 : 2.5 + (x % 16 === 0 || y % 16 === 0 ? 1 : 0), x, y, 0.5)); });
  };
  // Industrial / sci-fi.
  out.hazard = (p) => p.each((x, y) => p.set(x, y, ((x + y) >> 4) % 2 ? hex('#1e1e22') : mixc(hex('#f0c020'), [0, 0, 0], (h2(x, y, p.seed)) * 0.12)));
  out.corrugated = (p) => { const r = PAL.steel; p.each((x, y) => p.set(x, y, rc(r, 2.8 + Math.sin(x / 8 * Math.PI * 2) * 1.6 + (h2(x, y, p.seed) - 0.5) * 0.3, x, y, 0.3))); };
  out.steel_plate = (p) => { const r = PAL.steel; panel(p, 0, 0, 64, 64, r, { base: 2.8, rim: 2, tone: vnoise(p.seed, 3, 3), amp: 0.3 }); for (const [x, y] of [[4, 4], [57, 4], [4, 57], [57, 57], [30, 4], [30, 57]]) rivet(p, x, y, r); };
  out.rusty_plate = (p) => { const r = PAL.steel, rust = rampOf('#9a4a1e'), n = fbm(p.seed, 14, 3); p.each((x, y) => p.set(x, y, n(x, y) > 0.5 ? rc(rust, 2 + (n(x, y) - 0.5) * 6, x, y, 0.6) : rc(r, 2.4, x, y, 0.4))); for (const [x, y] of [[4, 4], [57, 4], [4, 57], [57, 57]]) rivet(p, x, y, r); };
  out.tread_plate = (p) => { const r = PAL.steel; brushed(p, r); for (let y = 4; y < 64; y += 12) for (let x = 4; x < 64; x += 12) { const v = ((x + y) / 12) % 2; for (let k = 0; k < 7; k++) p.set(v ? x + k : x + 3, v ? y + 3 : y + k, r[5]); } };
  out.hull = (p) => { const r = PAL.white; fillc(p, r[1]); panel(p, 1, 1, 30, 62, r, { base: 3.6, rim: 1 }); panel(p, 33, 1, 30, 30, r, { base: 3.3, rim: 1 }); panel(p, 33, 33, 30, 30, r, { base: 3.8, rim: 1 }); rect(p, 8, 8, 6, 2, hex('#3a8ae8')); };
  out.tech_panel = (p) => {
    const r = PAL.graphite; panel(p, 0, 0, 64, 64, r, { base: 2.6, rim: 2 });
    const c = hex('#3ae0f0');
    for (const [a, b, cx, cy] of [[8, 16, 40, 16], [40, 16, 40, 48], [8, 48, 24, 48], [24, 48, 24, 32]]) line(p, a, b, cx, cy, c);
    rect(p, 38, 14, 5, 5, c); rect(p, 6, 46, 5, 5, c);
  };
  out.circuit = (p) => {
    fillc(p, hex('#1e5a32'));
    const c = hex('#c8a040');
    for (let k = 0; k < 14; k++) { const x = Math.floor(h2(k, 1, p.seed) * 56) + 4, y = Math.floor(h2(k, 2, p.seed) * 56) + 4; line(p, x, y, x + (h2(k, 3, p.seed) < 0.5 ? 16 : 0), y + (h2(k, 3, p.seed) < 0.5 ? 0 : 16), c); rect(p, x - 1, y - 1, 3, 3, c); }
    rect(p, 22, 22, 20, 20, hex('#1a1c20')); for (let i = 24; i < 42; i += 3) { p.set(i, 20, c); p.set(i, 43, c); }
  };
  out.cinder = (p) => { const r = PAL.grey; const rows = [0, 1, 2, 3].map((i) => ({ h: 16, ws: [32, 32], off: i % 2 ? 16 : 0 })); brickRows(p, rows, r, r[0], { mw: 2, base: 2.8, vary: 0.4, lit: 1, dark: 1, tone: vnoise(p.seed, 8, 8), amp: 0.3 }); };
  out.asphalt = (p) => { const r = R('#141518', '#1c1d21', '#25262b', '#2e3035', '#3a3c42', '#4a4c52'); p.each((x, y) => p.set(x, y, rc(r, 2.6 + (h2(x, y, p.seed) - 0.5) * 2.4, x, y, 0.2))); };
  out.road_line = (p) => { out.asphalt(p); for (let y = 0; y < N; y++) for (let x = 28; x < 36; x++) if (y % 32 < 22) p.set(x, y, mixc(hex('#f0f0e8'), [0, 0, 0], h2(x, y, 4) * 0.15)); };
  out.pavement = (p) => { const r = PAL.stone; fillc(p, r[1]); for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) panel(p, tx * 32 + 1, ty * 32 + 1, 31, 31, r, { base: 3 + (h2(tx, ty, p.seed) - 0.5) * 0.5, lit: 0.8, dark: 1, rim: 1, tone: vnoise(p.seed + tx, 6, 6), amp: 0.3 }); };
  // ---- desert fort set
  for (const [k, , hx] of DESERT_STONES) {
    const t = ck(k), r = rampOf(hx);
    out[`${t}_raw`] = (p) => stone(p, hx, false);
    out[`${t}_polished`] = (p) => polished(p, hx);
    out[`${t}_bricks`] = (p) => stoneBricks(p, hx);
    out[`${t}_cracked`] = (p) => { stoneBricks(p, hx); crackIt(p, r); };
    out[`${t}_mossy`] = (p) => { stoneBricks(p, hx); mossIt(p); };
    out[`${t}_chiseled`] = (p) => chiseled(p, r);
    out[`${t}_tiles`] = (p) => tiles4(p, r);
  }
  out.crate_red = (p) => { crateTile(p, 0, 0, 64); p.each((x, y) => { const c = p.get(x, y); p.set(x, y, mixc(c, hex('#c8382a'), 0.55)); }); };
  out.crate_ribbed = (p) => {
    const r = PAL.steel;
    p.each((x, y) => { const k = x % 8; p.set(x, y, rc(r, (k < 2 ? 1.2 : k < 4 ? 4.4 : k < 6 ? 3.2 : 2.2) + (h2(x, y, p.seed) - 0.5) * 0.3, x, y, 0.2)); });
    panel(p, 0, 0, 64, 5, r, { base: 3.6, rim: 1 }); panel(p, 0, 59, 64, 5, r, { base: 2.6, rim: 1 });
    for (const [x, y] of [[3, 2], [60, 2], [3, 61], [60, 61]]) rivet(p, x, y, r);
  };
  // ---- survival dimensions (our own looks)
  // Cinderrock: lumpy dark-red rock with glowing ember flecks in the cracks.
  out.cinderrock = (p) => {
    const n = fbm(p.seed, 12, 3), d = fbm(p.seed + 9, 5, 2);
    const r = R('#4a1612', '#621e16', '#7c2a1c', '#963826', '#b04a32', '#c86448');
    p.each((x, y) => { const v = n(x, y) * 0.7 + d(x, y) * 0.3; p.set(x, y, rc(r, 0.5 + v * 5, x, y, 0.6)); if (v < 0.27 && h2(x, y, p.seed) < 0.35) p.set(x, y, hex('#ff7a2a')); });
    p.bevel(1.08, 0.8);
  };
  // Ashen Sand: grey-brown grains with faint pale swirls (wisps of ash).
  out.ashsand = (p) => {
    const r = R('#2e2622', '#3e342e', '#4e433b', '#5f5248', '#74665a', '#8c7e70');
    const n = fbm(p.seed, 16, 3);
    p.each((x, y) => { const g = h2(x, y, p.seed); p.set(x, y, rc(r, 1.2 + n(x, y) * 3 + (g - 0.5) * 1.4, x, y, 0.4)); });
    for (let k = 0; k < 5; k++) {
      const cx = h2(k, 1, p.seed) * 64, cy = h2(k, 2, p.seed) * 64, rr = 4 + h2(k, 3, p.seed) * 5;
      for (let a = 0; a < 5; a += 0.08) p.set(Math.round(cx + Math.cos(a) * rr * (1 - a / 6)), Math.round(cy + Math.sin(a) * rr * (1 - a / 6)), hex('#a89a8a'));
    }
    p.bevel(1.05, 0.88);
  };
  // Emberglow: golden crystal lumps in dark rock, bright centres.
  out.emberglow = (p) => {
    const v = vnoise(p.seed, 6, 6);
    const r = R('#5a2a08', '#a0520e', '#e08a1e', '#ffc040', '#ffe48a', '#fff8d8');
    p.each((x, y) => {
      let best = 9;
      for (let k = 0; k < 9; k++) { const cx = h2(k, 7, p.seed) * 64, cy = h2(k, 8, p.seed) * 64; for (const ox of [-64, 0, 64]) for (const oy of [-64, 0, 64]) best = Math.min(best, Math.hypot(x - cx - ox, y - cy - oy) / 11); }
      p.set(x, y, rc(r, 5.4 - best * 4.2 + (v(x, y) - 0.5), x, y, 0.7));
    });
    p.bevel(1.06, 0.85);
  };
  out.cinder_bricks = (p) => {
    const r = R('#2e1014', '#40161c', '#541e26', '#6a2830', '#80343c', '#9a424a');
    const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ h: 8, ws: [16, 16, 16, 16], off: i % 2 ? 8 : 0 }));
    brickRows(p, rows, r, hex('#120608'), { mw: 1, base: 2.6, vary: 0.7, lit: 1, dark: 1.1, tone: vnoise(p.seed, 6, 6), amp: 0.3 });
  };
  out.cinder_quartz = (p) => {
    out.cinderrock(p);
    for (let k = 0; k < 7; k++) {
      const cx = 8 + h2(k, 1, p.seed) * 48, cy = 8 + h2(k, 2, p.seed) * 48;
      for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) p.set(Math.round(cx + i), Math.round(cy + j + i * 0.4), mixc(hex('#f4ece0'), hex('#c8b8a8'), (j + 1) / 2));
    }
  };
  // Rift Portal: swirling magenta-orange veil (translucent).
  out.rift_portal = (p) => {
    const n = fbm(p.seed, 10, 3);
    p.each((x, y) => {
      const a = Math.atan2(y - 32, x - 32), d = Math.hypot(x - 32, y - 32);
      const sw = Math.sin(a * 3 + d * 0.25 + n(x, y) * 6) * 0.5 + 0.5;
      p.set(x, y, mixc(hex('#5a1a8a'), hex('#ff6ad8'), sw * 0.8 + n(x, y) * 0.2), 170 + Math.round(sw * 60));
    });
  };
  out.farstone = (p) => {
    const n = fbm(p.seed, 14, 3);
    const r = R('#a8a07a', '#bdb68c', '#d0c99e', '#ded8ae', '#ebe6c2', '#f6f2d8');
    p.each((x, y) => p.set(x, y, rc(r, 1.5 + n(x, y) * 3.2, x, y, 0.5)));
    for (let k = 0; k < 26; k++) { const x = Math.floor(h2(k, 4, p.seed) * 64), y = Math.floor(h2(k, 5, p.seed) * 64); p.set(x, y, hex('#8a845e')); p.set(x + 1, y, hex('#9a9470')); }
    p.bevel(1.06, 0.86);
  };
  out.farstone_bricks = (p) => stoneBricks(p, '#d6d0a2');
  out.violet_tiles = (p) => {
    const r = R('#4a2a5a', '#64397a', '#7e4c94', '#9862ac', '#b07ec2', '#cba0da');
    fillc(p, r[0]);
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) panel(p, tx * 16 + 1, ty * 16 + 1, 15, 15, r, { base: 2.8 + (h2(tx, ty, p.seed) - 0.5) * 0.8, lit: 1, dark: 1, rim: 1, tone: vnoise(p.seed + tx, 4, 4), amp: 0.25 });
  };
  out.violet_pillar_side = (p) => {
    const r = R('#4a2a5a', '#64397a', '#7e4c94', '#9862ac', '#b07ec2', '#cba0da');
    p.each((x, y) => { const k = x % 16; p.set(x, y, rc(r, (k < 2 ? 1 : k > 13 ? 1.6 : 3.4) + (h2(x >> 2, y, p.seed) - 0.5) * 0.5, x, y, 0.3)); });
  };
  out.violet_pillar_top = (p) => out.violet_tiles(p);
  // Seeker Frame: pale stone base with a teal-green inlaid top and an empty socket.
  out.seeker_frame_side = (p) => {
    out.farstone(p);
    p.each((x, y) => { if (y < 14) p.set(x, y, mixc(hex('#2e6a5a'), hex('#4a9a7e'), h2(x >> 1, y >> 1, p.seed))); if (y === 14) p.set(x, y, hex('#1a3a32')); });
  };
  out.seeker_frame_top = (p) => {
    const r = R('#1e4a40', '#2a6254', '#3a7c6a', '#4a9680', '#64b098', '#88ccb4');
    p.each((x, y) => p.set(x, y, rc(r, 2.4 + (h2(x >> 2, y >> 2, p.seed) - 0.5) * 1.2, x, y, 0.4)));
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const d = Math.max(Math.abs(x - 31.5), Math.abs(y - 31.5)); if (d > 15 && d < 18) p.set(x, y, hex('#d8d0a0')); else if (d <= 15) p.set(x, y, hex('#10221e')); }
  };
  // The eye set in a frame: a glowing green orb with a dark slit.
  out.seeker_eye_block = (p) => {
    p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); p.set(x, y, mixc(hex('#c8ffe0'), hex('#1a8a5a'), Math.min(1, d / 34))); if (Math.abs(x - 31.5) < 3 && Math.abs(y - 31.5) < 14) p.set(x, y, hex('#0a2a1a')); });
  };
  // Far Gate: deep void with drifting star specks (translucent, glows).
  out.far_gate = (p) => {
    const n = fbm(p.seed, 16, 2);
    p.each((x, y) => p.set(x, y, mixc(hex('#06040e'), hex('#2a1a4a'), n(x, y)), 235));
    for (let k = 0; k < 40; k++) { const x = Math.floor(h2(k, 9, p.seed) * 64), y = Math.floor(h2(k, 10, p.seed) * 64); const c = h2(k, 11, p.seed) < 0.5 ? hex('#a0ffe8') : hex('#e8d8ff'); p.set(x, y, c, 255); if (k % 4 === 0) { p.set(x + 1, y, c, 255); p.set(x, y + 1, c, 255); } }
  };
  out.wyrm_egg = (p) => {
    const n = fbm(p.seed, 10, 3);
    p.each((x, y) => { const v = n(x, y); p.set(x, y, v > 0.62 ? mixc(hex('#7a3ad8'), hex('#c89aff'), (v - 0.62) * 2.5) : mixc(hex('#0c0814'), hex('#24183a'), v)); });
  };
  // ---- Farming tiles.
  out.farmland = (p) => {
    p.each((x, y) => { const row = (y >> 3) % 2; const v = h2(x >> 1, y >> 1, p.seed); p.set(x, y, row ? mixc(hex('#3a2414'), hex('#4e3220'), v) : mixc(hex('#5a3a22'), hex('#6e4a2c'), v)); });
  };
  // Crops on a transparent tile: stems that grow with the stage, then the produce.
  const CROP = { wheat: ['#7ab83a', '#e8c84a'], carrot: ['#4ab83a', '#ff8a1f'], potato: ['#5ab040', '#d8b46a'], beet: ['#4aa83a', '#c81e5a'] };
  for (const kind of Object.keys(CROP)) for (let st = 0; st < 4; st++) out[`crop_${kind}_${st}`] = (p) => {
    const [g, f] = CROP[kind].map(hex);
    p.each((x, y) => p.set(x, y, [0, 0, 0], 0));
    const H = 18 + st * 14;                      // stem height in pixels (64 px tile)
    const dark = hex('#2a6a1a');
    for (let k = 0; k < 10; k++) {
      const x0 = 3 + k * 6 + Math.floor(h2(k, st, p.seed) * 3), lean = (h2(k, 7, p.seed) - 0.5) * 0.3;
      const hh = H - Math.floor(h2(k, 3, p.seed) * 8);
      for (let y = 0; y < hh; y++) {
        const x = Math.round(x0 + lean * y), sh = 0.35 - (y / hh) * 0.35;
        p.set(x - 1, 63 - y, mixc(g, dark, sh + 0.25)); p.set(x, 63 - y, mixc(g, dark, sh)); p.set(x + 1, 63 - y, mixc(g, hex('#d8ff9a'), 0.15));
      }
      // Broad leaves along the stem.
      for (let y = 5; y < hh - 3; y += 6) {
        const x = Math.round(x0 + lean * y), dir = (k + (y >> 3)) % 2 ? 1 : -1;
        for (let d = 1; d < 5 + st * 2; d++) { p.set(x + dir * d, 63 - y - (d >> 1), g); p.set(x + dir * d, 63 - y - (d >> 1) + 1, mixc(g, dark, 0.35)); }
      }
      if (st === 3) {
        if (kind === 'wheat') for (let y = hh - 14; y < hh + 1; y++) { const x = Math.round(x0 + lean * y); for (let dx = -2; dx <= 2; dx++) p.set(x + dx, 63 - y, mixc(f, dx < 0 ? hex('#fff2a0') : hex('#9a7010'), Math.abs(dx) * 0.22 + ((y & 1) ? 0.1 : 0))); }
        else if (k % 2 === 0) for (let dy = 0; dy < 9; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + (dy - 4) * (dy - 4) < 18) p.set(x0 + dx, 63 - dy, mixc(f, dy > 6 ? hex('#ffffff') : hex('#000000'), dy > 6 ? 0.25 : dy < 2 ? 0.25 : 0));
      } else if (st === 2 && kind === 'wheat') for (let y = hh - 8; y < hh; y++) { const x = Math.round(x0 + lean * y); p.set(x - 1, 63 - y, hex('#b8d860')); p.set(x + 1, 63 - y, hex('#a8c850')); }
    }
  };
  // Ember Cage: blackened iron bars (see-through between them) with rivets.
  out.ember_cage = (p) => {
    const iron = R('#141012', '#221a1c', '#30262a', '#42363a', '#5a4a4c', '#76605e');
    p.each((x, y) => {
      const frame = x < 5 || x > 58 || y < 5 || y > 58;
      const bar = (x - 2) % 12 < 3 || (y - 2) % 12 < 3;
      if (!frame && !bar) return;
      const edge = frame ? Math.min(x, y, 63 - x, 63 - y) : Math.min((x - 2) % 12, (y - 2) % 12);
      p.set(x, y, rc(iron, (frame ? 2.6 : 2.1) + (edge === 0 ? 1.4 : 0) - (h2(x, y, p.seed) < 0.2 ? 0.6 : 0), x, y, 0.4));
    });
    for (const [x, y] of [[2, 2], [61, 2], [2, 61], [61, 61]]) { p.set(x, y, hex('#a88a70')); p.set(x + 1, y, hex('#6a5444')); }
    // Heat glinting on the inner rims of the bars.
    for (let k = 0; k < 40; k++) { const x = Math.floor(h2(k, 7, p.seed) * 64), y = Math.floor(h2(k, 8, p.seed) * 64); if (p.alpha(x, y)) p.set(x, y, hex('#c8502a')); }
  };
  // The burning core inside it.
  out.ember_core = (p) => {
    const n = fbm(p.seed, 8, 3);
    p.each((x, y) => { const v = n(x, y), d = Math.hypot(x - 31.5, y - 31.5) / 45; p.set(x, y, v - d > 0.42 ? mixc(hex('#ffb040'), hex('#fff0a0'), (v - d - 0.42) * 3) : mixc(hex('#7a1408'), hex('#ff5a14'), Math.max(0, v - d) * 2.2)); });
  };
  out.lantern_rod = (p) => {
    p.each((x, y) => { const d = Math.abs(x - 31.5) / 32; p.set(x, y, mixc(hex('#fffaf0'), hex('#d8c8e8'), d)); });
    for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x++) p.set(x, y, hex('#9a8aaa'));
  };
  // ---- Far Isles outer islands.
  // Starmoss: a soft violet moss with pale star specks over farstone.
  const MOSS = R('#3a2050', '#4e2c6a', '#643a84', '#7a4c9c', '#9466b6', '#b08ad0');
  out.starmoss_top = (p) => {
    const n = fbm(p.seed, 10, 3);
    p.each((x, y) => p.set(x, y, rc(MOSS, 1.6 + n(x, y) * 3, x, y, 0.6)));
    for (let k = 0; k < 18; k++) { const x = Math.floor(h2(k, 3, p.seed) * 64), y = Math.floor(h2(k, 4, p.seed) * 64); p.set(x, y, hex('#f0e0ff')); if (k % 3 === 0) p.set(x + 1, y, hex('#d8c0f0')); }
    p.bevel(1.04, 0.9);
  };
  out.starmoss_side = (p) => {
    out.farstone(p);
    const n = fbm(p.seed + 5, 8, 2);
    p.each((x, y) => { const edge = 10 + n(x, 0) * 10 + (h2(x >> 2, 9, p.seed) < 0.25 ? 6 : 0); if (y < edge) p.set(x, y, rc(MOSS, 2.2 + n(x, y) * 2 - (y > edge - 3 ? 1 : 0), x, y, 0.5)); });
  };
  // Void crystal cluster: shards of violet light on a clear tile.
  out.void_crystal = (p) => {
    p.each((x, y) => p.set(x, y, [0, 0, 0], 0));
    const shards = [[32, 6, 7], [18, 22, 5], [46, 20, 5], [10, 38, 4], [54, 40, 4], [26, 34, 4], [40, 32, 4]];
    for (const [cx, top, w] of shards) for (let y = top; y < 64; y++) {
      const half = Math.min(w, (y - top) * 0.6 + 0.5);
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) {
        const t = (x - (cx - half)) / (2 * half + 0.01);
        p.set(x, y, mixc(hex('#fbeaff'), hex('#7a3ad0'), Math.min(1, Math.abs(t - 0.35) * 1.6 + (y - top) / 90)), 255);
      }
    }
  };
  // Violet crystal block: big faceted crystals with bright edges.
  out.violet_crystal = (p) => {
    const r = R('#3c1a6a', '#5a2a94', '#7a40bc', '#9a62dc', '#c09af0', '#f2e2ff');
    p.each((x, y) => {
      let best = 9, second = 9;
      for (let k = 0; k < 7; k++) for (const ox of [-64, 0, 64]) for (const oy of [-64, 0, 64]) {
        const d = Math.hypot(x - h2(k, 1, p.seed) * 64 - ox, y - h2(k, 2, p.seed) * 64 - oy) / 14;
        if (d < best) { second = best; best = d; } else if (d < second) second = d;
      }
      const edge = second - best < 0.12;
      p.set(x, y, edge ? r[5] : rc(r, 4.6 - best * 2.6, x, y, 0.4));
    });
  };
  // Driftreed: a pale lilac stalk ringed every few pixels like a reed.
  out.driftreed = (p) => {
    p.each((x, y) => {
      const ring = y % 16 < 2, sh = Math.abs(x - 31.5) / 32;
      p.set(x, y, ring ? hex('#6a4e86') : mixc(hex('#e6d6f2'), hex('#9a7cb8'), sh * 0.9 + h2(x >> 2, y, p.seed) * 0.12));
    });
  };
  out.driftreed_top = (p) => {
    p.each((x, y) => { const d = Math.hypot(x - 31.5, y - 31.5); p.set(x, y, d < 10 ? hex('#4a3460') : mixc(hex('#d8c4ea'), hex('#8a6aa8'), d / 46)); });
  };
  // Driftreed pod: a glowing pink-violet bulb with darker seams.
  out.drift_pod = (p) => {
    p.each((x, y) => {
      const d = Math.hypot(x - 31.5, y - 31.5) / 46, seam = (x % 16) < 2;
      p.set(x, y, seam ? hex('#8a3aa8') : mixc(hex('#fff0ff'), hex('#d060e0'), Math.min(1, d + h2(x >> 3, y >> 3, p.seed) * 0.15)));
    });
  };
  // ---- Survival bed: a red quilted blanket (light diamonds, dark stitches,
  // repeating every 16 px so the two halves of a bed join up) and a cream mattress.
  out.bed_quilt = (p) => {
    const base = hex('#b3302b'), light = mixc(base, [255, 255, 255], 0.4), dark = darken(base, 0.4);
    p.each((x, y) => {
      const d = Math.abs((x % 16) - 7.5) + Math.abs((y % 16) - 7.5);
      const g = (h2(x >> 1, y >> 1, p.seed) - 0.5) * 0.1;
      let c = d < 5 ? mixc(light, base, d / 8) : base;
      if (Math.abs(d - 6.5) < 0.6 && (x + y) % 3) c = dark;
      p.set(x, y, c.map((k) => k * (1 + g)));
    });
  };
  out.bed_mattress = (p) => {
    const c = hex('#fff1d6');
    p.each((x, y) => { const g = (h2(x >> 1, y >> 1, p.seed) - 0.5) * 0.06; p.set(x, y, mixc(c, hex('#e8d4b0'), y % 16 === 0 ? 0.6 : 0).map((k) => k * (1 + g))); });
  };
  return out;
}
