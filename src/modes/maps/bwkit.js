// Shared Bed Wars map pieces: map constants, floating rock bodies, local
// (rotated) frames and small props. Used by maps/bedwars.js (islands and
// layouts) and maps/bwmarks.js (the big middle landmarks).
// Every machine builds the same map from the game seed (no Math.random here).
import { B } from '../../engine/world/blocks.js';

export const TOP = 40;               // top surface of every island (stand at TOP + 1)
export const C = 64;                 // map centre (x and z)
export const BUILD_LIMIT = TOP + 20;
export const VOID_Y = TOP - 28;
export const LOBBY_Y = TOP + 30;

// Facing variant order (ladders, stairs, chairs): +x, -x, +z, -z.
export const faceOf = (dx, dz) => (Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 0 : 1) : (dz > 0 ? 2 : 3));
export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

// Team colour names in team order (for CONCRETE_*, GLASS_*, CARPET_* ...).
export const TEAM_COLOUR = ['RED', 'BLUE', 'LIME', 'YELLOW', 'CYAN', 'WHITE', 'PINK', 'GRAY'];
// The six banner cloths the block set has, closest match per team.
export const TEAM_BANNER = ['BANNER_RED', 'BANNER_BLUE', 'BANNER_GREEN', 'BANNER_YELLOW', 'BANNER_BLUE', 'BANNER_PURPLE', 'BANNER_RED', 'BANNER_BLACK'];
export const teamBlock = (prefix, team) => B[`${prefix}_${TEAM_COLOUR[team] ?? 'WHITE'}`] ?? B[`${prefix}_WHITE`];

// ------------------------------------------------------------ rock bodies

// Floating rock under a set of top cells: deeper in the middle, ragged at the
// edges. cells: Map "x,z" -> top block id.
export function rockBody(w, r, cells, top, soil, rock, depthK = 1.25) {
  const key = (x, z) => `${x},${z}`;
  // Distance to the outside (BFS from the rim, 8-neighbour).
  const dist = new Map();
  let frontier = [];
  for (const k of cells.keys()) {
    const [x, z] = k.split(',').map(Number);
    let rim = false;
    for (let dz = -1; dz <= 1 && !rim; dz++) for (let dx = -1; dx <= 1; dx++) if (!cells.has(key(x + dx, z + dz))) { rim = true; break; }
    if (rim) { dist.set(k, 1); frontier.push([x, z]); }
  }
  let d = 1;
  while (frontier.length) {
    const next = [];
    d++;
    for (const [x, z] of frontier) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(x + dx, z + dz);
      if (cells.has(k) && !dist.has(k)) { dist.set(k, d); next.push([x + dx, z + dz]); }
    }
    frontier = next;
  }
  for (const [k, id] of cells) {
    const [x, z] = k.split(',').map(Number);
    const dd = dist.get(k) ?? 1;
    const depth = Math.min(16, Math.floor(1 + dd * depthK + r() * 1.6 + (dd > 3 && r() < 0.08 ? 3 + r() * 4 : 0)));
    w.put(x, top, z, id);
    for (let y = top - 1; y >= top - depth; y--) {
      const k2 = top - y;
      w.put(x, y, z, k2 <= 2 ? soil : (r() < 0.04 ? B.COAL_ORE : rock));
    }
  }
}

// Blob footprint: ellipse with a wobbly rim. Returns a Map of cells -> id.
export function blob(cx, cz, rx, rz, r, id, wob = 0.9) {
  const cells = new Map();
  const ph = r() * 6.28;
  for (let z = Math.floor(cz - rz - 2); z <= cz + rz + 2; z++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
    const ang = Math.atan2(z - cz, x - cx);
    const k = 1 + (Math.sin(ang * 3 + ph) * 0.5 + Math.sin(ang * 5 + ph * 2) * 0.35) * wob / Math.max(rx, rz);
    const e = ((x - cx) / (rx * k)) ** 2 + ((z - cz) / (rz * k)) ** 2;
    if (e <= 1) cells.set(`${x},${z}`, id);
  }
  return cells;
}

// Vines and hanging lanterns under an island's rim (scenery).
export function hangUnder(w, r, cx, cz, rad, every = 3, vine = B.VINE) {
  for (let a = 0; a < Math.PI * 2; a += 0.35) {
    if (r() > 0.55) continue;
    const x = Math.round(cx + Math.cos(a) * rad), z = Math.round(cz + Math.sin(a) * rad);
    let y = TOP - 1;
    while (y > TOP - 8 && !w.get(x, y, z)) y--;
    if (!w.get(x, y, z)) continue;
    const len = 2 + Math.floor(r() * 4);
    for (let k = 1; k <= len; k++) { if (w.get(x, y - k, z)) break; w.put(x, y - k, z, r() < 1 / every && k === len ? B.LANTERN_HANG : vine); }
  }
}

// ------------------------------------------------------------ local frames

// A rotated frame centred at (cx, cz) with u pointing along (dx, dz) and v to
// its side. put/get take y relative to TOP. face(du, dv) gives the facing
// variant of a local direction.
export function frame(w, cx, cz, dx, dz) {
  const px = -dz, pz = dx;
  const at = (u, v) => [cx + dx * u + px * v, cz + dz * u + pz * v];
  const put = (u, y, v, id) => { const [x, z] = at(u, v); w.put(x, TOP + y, z, id); };
  const get = (u, y, v) => { const [x, z] = at(u, v); return w.get(x, TOP + y, z); };
  const face = (du, dv) => faceOf(dx * du + px * dv, dz * du + pz * dv);
  return { at, put, get, face, dx, dz, px, pz, cx, cz };
}

// ------------------------------------------------------------ props

// Pine: a log with stacked cone layers of leaves.
export function pine(w, x, y, z, h, log = B.PINE_LOG, leaf = B.PINE_LEAF, snow = false) {
  for (let i = 0; i < h; i++) w.put(x, y + i, z, log);
  for (let i = 2; i <= h; i++) {
    const rr = Math.max(0, Math.floor((h - i) / 2.2)) + (i % 2 ? 0 : 1) - (i === h ? 1 : 0);
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      if ((dx || dz) && Math.abs(dx) + Math.abs(dz) <= rr + (rr > 1 ? 0 : 1) && !w.get(x + dx, y + i, z + dz)) w.put(x + dx, y + i, z + dz, leaf);
    }
  }
  w.put(x, y + h, z, snow ? B.SNOW : leaf);
}

// Palm: a leaning trunk and drooping fronds in a plus.
export function palm(w, x, y, z, r, h = 6, log = B.JUNGLE_LOG, leaf = B.JUNGLE_LEAF) {
  const lx = r() < 0.5 ? 1 : -1, lean = r() < 0.5;
  let tx = x, tz = z;
  for (let i = 0; i < h; i++) { if (i === Math.floor(h / 2) && lean) tx += lx; w.put(tx, y + i, tz, log); }
  const ty = y + h;
  w.put(tx, ty, tz, leaf);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let k = 1; k <= 3; k++) w.put(tx + dx * k, ty - (k === 3 ? 1 : 0), tz + dz * k, leaf);
    w.put(tx + dx * 3, ty - 2, tz + dz * 3, leaf);
  }
  for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) w.put(tx + dx, ty, tz + dz, leaf);
  w.put(tx + 1, ty - 1, tz, B.CRATE_FRUIT);
}

// Lamp post: a pole with a light on top.
export function lampPost(w, x, y, z, h = 3, pole = B.FENCE, lamp = B.LANTERN) {
  for (let k = 0; k < h; k++) w.put(x, y + k, z, pole);
  w.put(x, y + h, z, lamp);
}
