// A Capture the Flag fort for the red side (mirrored to blue by the caller's
// mirrorX writer). Everything here is written through mirrorZ, so the fort
// is symmetric about z = 39.5: two spawn halls in the back corners, a front
// gate with a ramp, side gates north and south, a rampart walk with stairs,
// corner towers and the flag stand. The stand comes in three styles:
//   court  - an open courtyard dais behind the gate (brightwater style)
//   keep   - a roofed keep around the dais, doors front and sides, roof walk
//   temple - a three-tier stepped shrine with the flag on top
import { B, fill, clear, walls, ladder, flight } from '../kit.js';
import { mirrorZ } from '../arena.js';

// o: { x0, x1, z0, y (plateau block), gy (field block), wall, cap, floor, grid,
//      hall, trim, style, team = 0 }
export function fort(M, o) {
  const MZ = mirrorZ(M);
  const { x0, x1, z0, y, gy } = o;
  const T = o.team ?? 0;
  const wall = o.wall ?? B.BRICKS, cap = o.cap ?? B.WHITE_BRICKS, floor = o.floor ?? B.STONE_TILES, grid = o.grid ?? B.POLISHED;
  const hallMat = o.hall ?? B.WHITE_BRICKS, trim = o.trim ?? B.POLISHED;
  const rise = y - gy;
  const fx = x0 + 10;
  const gx = Math.floor((x0 + x1) / 2) - 1;          // side gate x (3 wide)
  const tower = o.towerMat ?? wall;

  // Plateau.
  for (let z = z0; z <= 39; z++) for (let x = x0; x <= x1; x++) {
    for (let yy = gy + 1; yy < y; yy++) MZ.put(x, yy, z, B.STONE);
    MZ.put(x, y, z, (x % 5 === 0 || z % 5 === 0) ? grid : floor);
  }
  // Outer walls (4 high) with gates; crenels on top.
  for (let z = z0; z <= 39; z++) for (let yy = y + 1; yy <= y + 4; yy++) MZ.put(x0, yy, z, yy === y + 4 ? cap : wall);
  for (let x = x0; x <= x1; x++) for (let yy = y + 1; yy <= y + 4; yy++) {
    const gate = x >= gx && x <= gx + 2 && yy <= y + 3;
    MZ.put(x, yy, z0, gate ? B.AIR : yy === y + 4 ? cap : wall);
  }
  for (let z = z0; z <= 39; z++) for (let yy = y + 1; yy <= y + 4; yy++) {
    const gate = z >= 37 && yy <= y + 3;
    MZ.put(x1, yy, z, gate ? B.AIR : yy === y + 4 ? cap : wall);
  }
  for (let z = z0; z <= 39; z++) { if (z % 2 === 0) MZ.put(x1, y + 5, z, B.CLAY + T); if (z % 2 === 1) MZ.put(x0, y + 5, z, cap); }
  for (let x = x0; x <= x1; x++) if (x % 2 === 1 && (x < gx - 1 || x > gx + 3)) MZ.put(x, y + 5, z0, B.CLAY + T);
  // Rampart walk along the inside of the front wall, stairs up to it.
  for (let z = z0 + 1; z <= 39; z++) for (const x of [x1 - 2, x1 - 1]) MZ.put(x, y + 4, z, trim);
  flight(MZ, x1 - 6, y + 1, z0 + 9, 'e', 4, B.STAIRS_STONE, wall, y + 1, 2, 's');
  // Ramps from the field into the gates.
  if (rise > 0) {
    flight(MZ, x1 + rise, gy + 1, 37, 'w', rise, B.STAIRS_STONE, B.STONE, gy + 1, 3, 's');
    flight(MZ, gx, gy + 1, z0 - rise, 's', rise, B.STAIRS_STONE, B.STONE, gy + 1, 3, 'e');
  }
  for (let yy = gy + 1; yy <= y + 5; yy++) MZ.put(x1 + 1, yy, 36, B.PILLAR);
  MZ.put(x1 + 1, y + 6, 36, B.LANTERN);
  for (const x of [gx - 1, gx + 3]) { for (let yy = gy + 1; yy <= y + 4; yy++) MZ.put(x, yy, z0 - 1, B.PILLAR); MZ.put(x, y + 5, z0 - 1, B.LANTERN); }
  for (const z of [z0 + 12, 32]) { MZ.put(x1 + 1, y + 4, z, B.YELLOW_TRIM); for (let k = 1; k <= 3; k++) MZ.put(x1 + 1, y + 4 - k, z, B.FLUFF + T); }

  // Corner tower over the rampart (front-north corner).
  const tx0 = x1 - 5;
  for (let x = tx0; x <= x1; x++) for (let z = z0; z <= z0 + 5; z++) {
    const edge = x === tx0 || x === x1 || z === z0 || z === z0 + 5;
    for (let yy = y + 1; yy <= y + 4; yy++) MZ.put(x, yy, z, tower);
    for (let yy = y + 5; yy <= y + 8; yy++) MZ.put(x, yy, z, edge ? (yy === y + 8 ? B.FLUFF + T : tower) : B.AIR);
    MZ.put(x, y + 9, z, edge ? cap : B.PLANKS_DARK);
    if (edge && (x + z) % 2 === 0) MZ.put(x, y + 10, z, B.CLAY + T);
  }
  for (const x of [x1 - 3, x1 - 2]) for (let yy = y + 5; yy <= y + 6; yy++) MZ.put(x, yy, z0 + 5, B.AIR);
  ladder(MZ, tx0 + 1, z0 + 1, y + 5, y + 9, 'e');
  for (const z of [z0 + 2, z0 + 3]) MZ.put(x1, y + 6, z, B.IRON_BARS);
  MZ.put(x1 - 1, y + 8, z0 + 4, B.LANTERN_HANG);

  // Spawn hall in the back corner.
  const hx1 = x0 + 9, hz1 = z0 + 10;
  for (let x = x0; x <= hx1; x++) for (let z = z0; z <= hz1; z++) {
    const edge = x === x0 || x === hx1 || z === z0 || z === hz1;
    for (let yy = y + 1; yy <= y + 4; yy++) if (edge) MZ.put(x, yy, z, yy === y + 4 ? B.CLAY + T : hallMat);
    MZ.put(x, y + 5, z, edge ? trim : floor);
    if (!edge) MZ.put(x, y, z, (x + z) % 2 ? B.FLUFF + T : grid);
  }
  for (let x = x0 + 3; x <= x0 + 5; x++) for (let yy = y + 1; yy <= y + 3; yy++) MZ.put(x, yy, hz1, B.AIR);
  for (let z = z0 + 4; z <= z0 + 6; z++) for (let yy = y + 1; yy <= y + 3; yy++) MZ.put(hx1, yy, z, B.AIR);
  for (const z of [z0 + 2, z0 + 8]) MZ.put(hx1, y + 2, z, B.PANE);
  MZ.put(x0 + 4, y + 4, z0 + 5, B.LANTERN_HANG);
  MZ.put(x0 + 1, y + 1, z0 + 1, B.BARREL); MZ.put(x0 + 1, y + 1, hz1 - 1, B.SHELF); MZ.put(hx1 - 1, y + 1, z0 + 1, B.CRATE_SMALL);

  // Flag stand.
  let flagY = y + 1.5;
  const posts = [[fx + 4, y + 1, 36], [x1 - 1.5, y + 5, z0 + 8], [x1 - 1.5, y + 5, 33], [x1 - 4.5, y + 1, 40], [hx1 + 1.5, y + 1, z0 + 5.5], [x1 - 3.5, y + 10, z0 + 2.5]];
  const dais = (yy) => {
    for (let x = fx - 3; x <= fx + 2; x++) for (let z = 37; z <= 39; z++) {
      const ring = x === fx - 3 || x === fx + 2 || z === 37;
      MZ.put(x, yy, z, ring ? B.FLUFF + T : B.POLISHED);
      if (!ring) MZ.put(x, yy + 1, z, B.SLAB_STONE);
    }
  };
  if (o.style === 'temple') {
    // Three tiers (1 block each) around the flag, a pillared shrine roof on top.
    for (let k = 0; k < 3; k++) {
      const ax = fx - 7 + 2 * k, bx = fx + 6 - 2 * k, az = 31 + 2 * k;
      for (let x = ax; x <= bx; x++) for (let z = az; z <= 39; z++) MZ.put(x, y + 1 + k, z, (x === ax || x === bx || z === az) ? (o.tierMat ?? wall) : floor);
    }
    dais(y + 3);
    flagY = y + 4.5;
    for (const [x, z] of [[fx - 3, 35], [fx + 2, 35]]) { for (let yy = y + 4; yy <= y + 7; yy++) MZ.put(x, yy, z, B.PILLAR); }
    for (let x = fx - 4; x <= fx + 3; x++) for (let z = 34; z <= 39; z++) MZ.put(x, y + 8, z, (x === fx - 4 || x === fx + 3 || z === 34) ? cap : wall);
    MZ.put(fx - 1, y + 7, 37, B.LANTERN_HANG);
    for (const z of [32, 33]) MZ.put(fx - 6, y + 2, z, B.HEDGE);
    posts.push([fx - 5.5, y + 2, 37.5], [fx + 4.5, y + 2, 34.5]);
  } else if (o.style === 'keep') {
    dais(y);
    const kx0 = fx - 5, kx1 = fx + 5;
    for (let x = kx0; x <= kx1; x++) for (let z = 33; z <= 39; z++) {
      const edge = x === kx0 || x === kx1 || z === 33;
      for (let yy = y + 1; yy <= y + 5; yy++) if (edge) MZ.put(x, yy, z, yy === y + 1 ? trim : yy === y + 5 ? B.CLAY + T : (o.keepMat ?? wall));
      MZ.put(x, y + 6, z, edge ? trim : (o.roofMat ?? floor));
      if (edge && (x + z) % 2 === 0) MZ.put(x, y + 7, z, cap);
    }
    for (let z = 37; z <= 39; z++) for (let yy = y + 1; yy <= y + 3; yy++) MZ.put(kx1, yy, z, B.AIR);       // front doors (6 wide)
    for (const x of [fx - 1, fx]) for (let yy = y + 1; yy <= y + 3; yy++) MZ.put(x, yy, 33, B.AIR);          // side doors
    for (const x of [kx0 + 2, kx1 - 2]) MZ.put(x, y + 3, 33, B.PANE);
    ladder(MZ, kx0 + 1, 34, y + 1, y + 6, 'e');
    for (const [x, z] of [[kx0 + 1, 37], [kx1 - 1, 35]]) MZ.put(x, y + 1, z, B.PILLAR);
    MZ.put(fx - 1, y + 5, 37, B.LANTERN_HANG);
    posts.push([fx + 1.5, y + 7, 35.5]);
  } else {
    dais(y);
    for (const [x, z] of [[fx - 4, 35], [fx + 4, 35]]) { for (let yy = y + 1; yy <= y + 3; yy++) MZ.put(x, yy, z, B.PILLAR); MZ.put(x, y + 4, z, B.LANTERN); }
    for (let z = 33; z <= 39; z++) for (let yy = y + 1; yy <= y + 7; yy++) MZ.put(x0 + 1, yy, z, cap);
    for (let z = 33; z <= 39; z++) MZ.put(x0 + 1, y + 8, z, z % 2 ? B.CLAY + T : cap);
    for (let z = 34; z <= 39; z++) for (let yy = y + 3; yy <= y + 6; yy++) if ((z + yy) % 3 !== 0) MZ.put(x0 + 2, yy, z, B.FLUFF + T);
    for (const z of [33, 34]) { MZ.put(fx + 6, y + 1, z, B.HAY); MZ.put(fx + 6, y + 2, z, B.SLAB_STONE); }
  }
  // Courtyard cover.
  for (const z of [z0 + 7, z0 + 8]) { MZ.put(fx + 6, y + 1, z, B.HAY); MZ.put(fx + 6, y + 2, z, B.SLAB_STONE); }
  MZ.put(x1 - 3, y + 1, z0 + 13, B.CRATE); MZ.put(x1 - 3, y + 1, z0 + 14, B.BARREL); MZ.put(x1 - 3, y + 2, z0 + 13, B.CRATE_SMALL);

  // Spawns, spawn halls and the fort zone (both z halves).
  const spawns = [];
  for (const zc of [z0 + 2.5, z0 + 5.5, z0 + 8.5]) for (const xc of [x0 + 2.5, x0 + 5, x0 + 7.5]) { spawns.push([xc, y + 1, zc]); spawns.push([xc, y + 1, 80 - zc]); }
  const zm = (z) => 80 - z;
  const allPosts = [];
  for (const [x, yy, z] of posts) { allPosts.push([x, yy, z]); if (Math.abs(z - 40) > 1) allPosts.push([x, yy, zm(z)]); }
  return {
    flag: { x: fx, y: flagY, z: 40 },
    spawns,
    halls: [{ x0: x0 + 0.4, x1: hx1, z0: z0 + 0.4, z1: hz1, y0: y + 0.5, y1: y + 5 }, { x0: x0 + 0.4, x1: hx1, z0: zm(hz1), z1: zm(z0 + 0.4), y0: y + 0.5, y1: y + 5 }],
    base: { x0, x1: x1 + 1, z0, z1: zm(z0), y: y + 0.5 },
    posts: allPosts,
    fx, gx, front: x1 + rise + 1, side: z0 - rise - 1,
  };
}
