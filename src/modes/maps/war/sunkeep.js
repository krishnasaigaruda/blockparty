// SUNKEEP FORT (War): a hand-built sandstone fortress under a hard desert
// sun. The whole arena sits inside a crenellated outer wall. Each team holds
// a walled keep (west / east) with two corner towers, a cloth canopy over
// the spawn and a big gate. Between the keeps:
//   north  the Spice Lanes: narrow walled corridors with barred windows and a
//          covered passage, opening onto a well square in the middle
//   centre the gate road to the Citadel: a walled inner fort with a west/east
//          gate, wide north/south gates, a fountain court and two roofed
//          halls (interiors with windows), corner towers on the outside
//   south  the barracks yard: two roofed barracks (interiors), a watchtower
//          and stacked cargo for cover
// Cover everywhere is ribbed steel crates, red cargo crates and barrels.
// Built on the red (west) half and mirrored.
import { B, fill, clear, ladder } from '../kit.js';
import { mirrorX, mirrorZ, terrain, boundary, finishWar } from '../arena.js';
import { dressArena } from '../dress.js';

const GY = 10;

export default { id: 'sunkeep', name: 'Sunkeep Fort', sky: 'day', fog: [80, 240], build };

function build(w, r) {
  const M = mirrorX(w);
  const MZ = mirrorZ(M);         // writes land in all four quarters (citadel halls, gates)
  terrain(M, (x, z) => (x <= 1 || z <= 1 || z >= 78 ? GY + 2 : GY), () => [B.SAND, B.SANDSTONE]);

  const SB = B.SUNSTONE_BRICKS, DK = B.GRITSTONE_BRICKS, SP = B.SUNSTONE_POLISHED, ST = B.SUNSTONE_TILES;
  const CH = B.SUNSTONE_CHISELED, CR = B.SUNSTONE_CRACKED;

  // A wall column h blocks tall: dark footing, dark band two rows below the
  // polished cap, sunstone bricks (a few cracked) in between.
  const col = (W, x, z, h, y0 = GY) => {
    for (let y = 1; y <= h; y++) {
      const id = y === 1 || y === h - 2 || y === h - 3 ? DK : y === h ? SP : ((x * 7 + z * 13 + y * 5) % 23 === 0 ? CR : SB);
      W.put(x, y0 + y, z, id);
    }
  };
  // Axis-aligned wall line with crenellations on top.
  const wall = (W, x0, z0, x1, z1, h, cren = true) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
      col(W, x, z, h);
      if (cren && (x + z) % 2 === 0) W.put(x, GY + h + 1, z, SB);
    }
  };
  const cut = (W, x0, z0, x1, z1, y0, y1) => clear(W, x0, GY + y0, z0, x1, GY + y1, z1);
  // Gate: opening w x h with a chiseled lintel row above.
  const gate = (W, x0, z0, x1, z1, h) => { cut(W, x0, z0, x1, z1, 1, h); fill(W, x0, GY + h + 1, z0, x1, GY + h + 1, z1, CH); };
  const bars = (W, x, z, y) => W.put(x, GY + y, z, B.IRON_BARS);
  const floor = (W, x0, z0, x1, z1, id = ST) => fill(W, x0, GY, z0, x1, GY, z1, id);
  // Hollow tower: s x s footprint, h tall, top floor at h - 1 (stand at h),
  // a door on one side and a ladder inside.
  const tower = (W, x0, z0, s, h, door, lad) => {
    const x1 = x0 + s - 1, z1 = z0 + s - 1;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (edge) { col(W, x, z, h); if ((x + z) % 2 === 0) W.put(x, GY + h + 1, z, SB); } else { clear(W, x, GY + 1, z, x, GY + h, z); W.put(x, GY, z, ST); W.put(x, GY + h - 1, z, SP); }
    }
    const [dx, dz] = door; cut(W, dx, dz, dx, dz, 1, 2);
    const [lx, lz, face] = lad; ladder(W, lx, lz, GY + 1, GY + h - 1, face);
    for (let y = 4; y < h - 2; y += 3) { bars(W, x0, z0 + (s >> 1), y); bars(W, x1, z0 + (s >> 1), y); bars(W, x0 + (s >> 1), z0, y); bars(W, x0 + (s >> 1), z1, y); }
    W.put(x0 + (s >> 1), GY + h - 2, z0 + (s >> 1), B.LANTERN_HANG);
  };
  // Roofed building with tiled floor, barred windows, a hanging lantern and
  // a crenellated parapet on the roof.
  const hall = (W, x0, z0, x1, z1, h, doors, winEvery = 3) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (edge) { col(W, x, z, h); if ((x + z) % 2 === 0) W.put(x, GY + h + 1, z, SB); } else { clear(W, x, GY + 1, z, x, GY + h - 1, z); W.put(x, GY, z, ST); W.put(x, GY + h, z, SP); }
    }
    for (let x = x0 + 2; x < x1 - 1; x += winEvery) { bars(W, x, z0, 3); bars(W, x, z1, 3); }
    for (let z = z0 + 2; z < z1 - 1; z += winEvery) { bars(W, x0, z, 3); bars(W, x1, z, 3); }
    for (const [dx, dz, wide] of doors) { cut(W, dx, dz, dx, dz, 1, 3); if (wide) cut(W, dx + (wide === 'x' ? 1 : 0), dz + (wide === 'z' ? 1 : 0), dx + (wide === 'x' ? 1 : 0), dz + (wide === 'z' ? 1 : 0), 1, 3); }
    W.put((x0 + x1) >> 1, GY + h - 1, (z0 + z1) >> 1, B.LANTERN_HANG);
  };
  const stack = (W, x, z, ids) => ids.forEach((id, i) => W.put(x, GY + 1 + i, z, id));
  const RIB = B.CRATE_RIBBED, RED = B.CRATE_RED, BAR = B.BARREL;
  const palm = (W, x, z, h = 6) => {
    for (let y = 1; y <= h; y++) W.put(x + (y > h - 2 ? 1 : 0), GY + y, z, B.JUNGLE_LOG);
    const tx = x + 1, ty = GY + h + 1;
    W.put(tx, ty, z, B.OAK_LEAF);
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { W.put(tx + ax, ty, z + az, B.OAK_LEAF); W.put(tx + ax * 2, ty, z + az * 2, B.OAK_LEAF); W.put(tx + ax * 3, ty - 1, z + az * 3, B.OAK_LEAF); }
  };

  // ================================================== outer wall
  wall(M, 2, 2, 2, 77, 8); wall(M, 2, 2, 63, 2, 8); wall(M, 2, 77, 63, 77, 8);
  for (let z = 6; z < 76; z += 6) bars(M, 2, z, 4);
  for (const z of [2, 77]) for (let x = 6; x < 64; x += 6) bars(M, x, z, 4);
  // Corner bastions.
  for (const z0 of [2, 72]) for (let x = 2; x <= 7; x++) for (let z = z0; z <= z0 + 5; z++) if (x === 2 || x === 7 || z === z0 || z === z0 + 5) { col(M, x, z, 11); if ((x + z) % 2 === 0) M.put(x, GY + 12, z, SB); }

  // ================================================== red keep (spawn)
  floor(M, 3, 28, 16, 51);
  for (let x = 3; x <= 16; x++) for (let z = 28; z <= 51; z++) if ((x + z) % 5 === 0) M.put(x, GY, z, SP);
  wall(M, 17, 27, 17, 52, 7); wall(M, 3, 27, 17, 27, 7); wall(M, 3, 52, 17, 52, 7);
  gate(M, 17, 36, 17, 43, 4);
  for (let z = 30; z <= 49; z += 4) if (z < 35 || z > 44) bars(M, 17, z, 3);
  // Gate posts.
  for (const z of [35, 44]) { for (let y = 1; y <= 9; y++) M.put(18, GY + y, z, y === 9 ? CH : DK); }
  // Corner towers (door into the keep, ladder inside).
  tower(M, 12, 27, 5, 11, [14, 31], [13, 28, 's']);
  tower(M, 12, 48, 5, 11, [14, 48], [13, 51, 'n']);
  // Team canopy over the spawn on posts.
  for (let x = 5; x <= 11; x++) for (let z = 34; z <= 45; z++) M.put(x, GY + 5, z, (x + z) % 3 === 0 ? B.FLUFF + 5 : B.FLUFF + 0);
  for (const x of [5, 11]) for (const z of [34, 45]) for (let y = 1; y <= 4; y++) M.put(x, GY + y, z, B.FENCE_DARK);
  // Armoury nook and supply stacks.
  hall(M, 3, 28, 9, 33, 5, [[9, 30, 'z']]);
  stack(M, 4, 47, [RIB, RIB]); stack(M, 5, 47, [RED]); stack(M, 4, 50, [BAR]); stack(M, 5, 50, [BAR, BAR]); stack(M, 8, 50, [RIB]);
  palm(M, 14, 39); palm(M, 14, 41, 5);

  // ================================================== gate road (centre)
  for (let x = 18; x <= 45; x++) for (let z = 37; z <= 42; z++) M.put(x, GY, z, z === 37 || z === 42 ? DK : (x + z) % 3 === 0 ? SP : ST);
  // Cover along the road.
  stack(M, 23, 35, [RIB, RIB]); stack(M, 24, 35, [RIB]); stack(M, 23, 44, [RED, RED]); stack(M, 24, 44, [BAR]);
  stack(M, 29, 39, [RIB]); stack(M, 29, 40, [RIB, RIB]); stack(M, 30, 40, [BAR]);
  stack(M, 35, 36, [RED]); stack(M, 35, 43, [RED]); stack(M, 36, 43, [BAR, BAR]);
  stack(M, 41, 38, [BAR]); stack(M, 41, 41, [RIB, RIB]); stack(M, 42, 41, [RIB]);
  // A half-ruined arch over the road.
  for (const z of [36, 43]) for (let y = 1; y <= 6; y++) M.put(33, GY + y, z, y === 1 || y === 4 ? DK : SB);
  fill(M, 33, GY + 7, 36, 33, GY + 7, 43, SB); fill(M, 33, GY + 6, 37, 33, GY + 6, 42, CH);
  M.put(33, GY + 7, 39, B.AIR); M.put(33, GY + 7, 40, B.AIR);

  // ================================================== north: Spice Lanes
  // Corridor walls run east-west; corridors are z 8..11 and 14..17, the
  // north alley z 3..6 hugs the outer wall.
  wall(M, 20, 7, 44, 7, 5); wall(M, 20, 12, 44, 12, 5); wall(M, 20, 18, 44, 18, 5);
  floor(M, 18, 3, 45, 24, SP); for (let x = 18; x <= 45; x++) for (let z = 3; z <= 24; z++) if ((x * 3 + z) % 4) M.put(x, GY, z, ST);
  // Doorways between corridors (staggered) and windows.
  for (const [x, z] of [[24, 7], [38, 7], [31, 12], [43, 12], [22, 18], [35, 18]]) cut(M, x, z, x + 1, z, 1, 3);
  for (const z of [7, 12, 18]) for (let x = 21; x <= 43; x += 3) if (M.get(x, GY + 1, z)) bars(M, x, z, 3);
  // Covered passage over the middle of corridor 8..11, a market stall roof.
  fill(M, 27, GY + 5, 8, 35, GY + 5, 11, SP);
  for (let x = 27; x <= 35; x++) { M.put(x, GY + 6, 7, SB); M.put(x, GY + 6, 12, SB); }
  M.put(31, GY + 4, 9, B.LANTERN_HANG);
  // Corridor cover.
  stack(M, 26, 15, [RIB]); stack(M, 26, 16, [RIB, RIB]); stack(M, 33, 9, [BAR]); stack(M, 33, 10, [RED]);
  stack(M, 40, 14, [BAR, BAR]); stack(M, 22, 10, [RED, RED]); stack(M, 37, 4, [RIB]); stack(M, 37, 5, [RIB, RIB]); stack(M, 28, 4, [BAR]);
  // Short walls closing the lanes off from the road side (with gaps).
  wall(M, 19, 19, 19, 24, 4, false); cut(M, 19, 21, 19, 22, 1, 3);
  wall(M, 20, 24, 30, 24, 4, false); cut(M, 25, 24, 26, 24, 1, 3);
  // Well square (middle north) with a roofed well.
  floor(M, 46, 4, 63, 22, ST);
  for (let x = 46; x <= 63; x++) for (let z = 4; z <= 22; z++) if ((x + z) % 2 === 0 && (x - 46) % 4 === 0) M.put(x, GY, z, SP);
  fill(M, 61, GY + 1, 11, 63, GY + 1, 15, DK); clear(M, 62, GY + 1, 12, 63, GY + 1, 14);
  fill(M, 62, GY, 12, 63, GY, 14, B.WATER ?? DK);
  for (const z of [11, 15]) for (let y = 2; y <= 4; y++) M.put(61, GY + y, z, B.FENCE_DARK);
  fill(M, 61, GY + 5, 11, 63, GY + 5, 15, SB); fill(M, 62, GY + 6, 12, 63, GY + 6, 14, SP);
  stack(M, 50, 8, [RIB, RIB]); stack(M, 51, 8, [RED]); stack(M, 54, 18, [BAR]); stack(M, 55, 18, [BAR, BAR]); stack(M, 48, 14, [RED]);
  palm(M, 55, 7); palm(M, 47, 20, 5);

  // ================================================== citadel (all four quarters)
  // Outer walls x = 46 (west face), z = 26 / 53; inner court tiles.
  for (let x = 47; x <= 63; x++) for (let z = 27; z <= 39; z++) MZ.put(x, GY, z, (x + z) % 4 === 0 ? SP : ST);
  wall(MZ, 46, 26, 46, 39, 8); wall(MZ, 46, 26, 63, 26, 8);
  gate(MZ, 46, 37, 46, 39, 4);                     // west gate z 37..42 (mirrored in z)
  gate(MZ, 58, 26, 63, 26, 5);                     // north / south gates x 58..69
  for (const z of [29, 33]) bars(MZ, 46, z, 4);
  for (const x of [49, 53]) bars(MZ, x, 26, 4);
  // Corner towers just outside the citadel corners.
  for (let x = 43; x <= 47; x++) for (let z = 23; z <= 27; z++) MZ.put(x, GY, z, ST);
  tower(MZ, 43, 23, 5, 12, [45, 27], [44, 24, 's']);
  // Roofed halls along the north / south walls (doors face the court).
  hall(MZ, 47, 27, 56, 33, 6, [[51, 33, 'x'], [56, 30, 'z']]);
  for (const [x, z] of [[48, 28], [55, 28]]) stack(MZ, x, z, [RIB]);
  stack(MZ, 48, 32, [BAR]); MZ.put(52, GY + 1, 29, B.TABLE ?? RIB);
  // Fountain court in the very middle.
  fill(MZ, 60, GY + 1, 36, 63, GY + 1, 39, DK); clear(MZ, 61, GY + 1, 37, 63, GY + 1, 39);
  fill(MZ, 61, GY, 37, 63, GY, 39, B.WATER ?? ST);
  fill(MZ, 63, GY + 1, 39, 63, GY + 3, 39, CH); MZ.put(63, GY + 4, 39, B.GOLD_BLOCK);
  // Court cover.
  stack(MZ, 52, 37, [RIB, RIB]); stack(MZ, 53, 37, [RED]); stack(MZ, 57, 35, [BAR]); stack(MZ, 50, 35, [RED, RED]);

  // ================================================== south: barracks yard
  floor(M, 18, 55, 45, 76, SP); for (let x = 18; x <= 45; x++) for (let z = 55; z <= 76; z++) if ((x + z * 3) % 4) M.put(x, GY, z, B.SAND);
  hall(M, 22, 62, 32, 70, 6, [[27, 62, 'x'], [32, 66, 'z']]);
  for (let x = 24; x <= 30; x += 3) { M.put(x, GY + 1, 69, B.FLUFF + 7); M.put(x, GY + 1, 68, B.FLUFF + 7); }
  stack(M, 23, 63, [RIB]); stack(M, 31, 69, [BAR]);
  hall(M, 36, 57, 44, 64, 5, [[39, 64, 'x'], [36, 60, 'z']]);
  stack(M, 43, 58, [RED, RED]); stack(M, 37, 58, [BAR]);
  // Watchtower by the keep with a lookout over the yard.
  tower(M, 18, 54, 5, 12, [20, 54], [19, 57, 'n']);
  // Cargo stacks.
  stack(M, 35, 71, [RIB, RIB]); stack(M, 36, 71, [RIB]); stack(M, 35, 72, [RED]);
  stack(M, 41, 69, [BAR]); stack(M, 42, 69, [BAR, BAR]); stack(M, 25, 74, [RED, RED]); stack(M, 26, 74, [RIB]);
  stack(M, 20, 66, [BAR]); stack(M, 44, 74, [RIB]);
  // Open sand yard south of the citadel (x 46..63, z 55..76): a dune and crates.
  for (let x = 48; x <= 58; x++) for (let z = 66; z <= 72; z++) { const d = Math.hypot((x - 53) / 5, (z - 69) / 3); if (d < 1) M.put(x, GY + 1, z, B.SAND); }
  stack(M, 51, 60, [RED]); stack(M, 52, 60, [RIB, RIB]); stack(M, 60, 63, [BAR, BAR]); stack(M, 61, 63, [RED]);
  stack(M, 60, 74, [RIB]); palm(M, 47, 73);
  for (let k = 0; k < 18; k++) {
    const x = 19 + Math.floor(r() * 44), z = 3 + Math.floor(r() * 74);
    if (M.get(x, GY, z) === B.SAND && !M.get(x, GY + 1, z) && !M.get(x + 1, GY + 1, z) && !M.get(x - 1, GY + 1, z)) M.put(x, GY + 1, z, B.DEAD_BUSH);
  }
  boundary(w, 1);

  return dressArena(w, r, finishWar(w, {
    spawns: [[6.5, GY + 1, 36.5], [8.5, GY + 1, 36.5], [10.5, GY + 1, 37.5], [6.5, GY + 1, 43.5], [8.5, GY + 1, 43.5], [10.5, GY + 1, 42.5], [8.5, GY + 1, 40.5]],
    ffa: [[24.5, GY + 1, 15.5], [40.5, GY + 1, 9.5], [52.5, GY + 1, 12.5], [27.5, GY + 1, 39.5], [55.5, GY + 1, 36.5], [40.5, GY + 1, 72.5], [53.5, GY + 1, 61.5], [24.5, GY + 1, 58.5]],
    lanes: {
      north: [[19.5, 33.5], [22.5, 21.5], [24.5, 15.5], [33.5, 15.5], [42.5, 15.5], [50.5, 15.5], [58.5, 15.5]],
      center: [[19.5, 39.5], [27.5, 39.5], [38.5, 39.5], [44.5, 39.5], [52.5, 39.5], [58.5, 36.5]],
      south: [[19.5, 46.5], [24.5, 52.5], [34.5, 59.5], [34.5, 73.5], [46.5, 66.5], [55.5, 63.5], [60.5, 57.5]],
    },
    perches: [[14.5, GY + 11, 29.5], [14.5, GY + 11, 50.5], [20.5, GY + 12, 56.5], [45.5, GY + 12, 25.5], [45.5, GY + 12, 54.5]],
    base: { x0: 0, x1: 17.5, z0: 26.5, z1: 53.5, y: 0 },
    gy: GY, top: GY + 4,
    lobby: { x: 64, y: GY + 7, z: 18.5, yaw: 0 },
  }), { theme: 'desert', bridges: 2, stairs: 1, pieces: { stalls: 1, yard: 2, watch: 1, lookout: 1 } });
}
