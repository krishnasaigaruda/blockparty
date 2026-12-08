// Voxel storage: one flat Uint16Array (16-bit block ids), split into 16³ chunks for meshing.
import { CHUNK, WORLD } from '../config.js';
import { BLOCKS, B } from './blocks.js';

export class World {
  constructor(sx = WORLD.X, sy = WORLD.Y, sz = WORLD.Z) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = new Uint16Array(sx * sy * sz);
    // Whole chunks, rounded up: Sky Wars is 72 tall (4.5 chunks) and a
    // fractional count made chunk keys collide (missing faces / islands).
    this.ncx = Math.ceil(sx / CHUNK); this.ncy = Math.ceil(sy / CHUNK); this.ncz = Math.ceil(sz / CHUNK);
    this.placed = new Set();   // indices of blocks placed by players
    this.dirty = new Set();    // chunk keys that need a new mesh
  }

  idx(x, y, z) { return (y * this.sz + z) * this.sx + x; }
  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  get(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return B.AIR;
    return this.data[(y * this.sz + z) * this.sx + x];
  }

  // Raw write used by the map generator: no dirty tracking.
  put(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    this.data[this.idx(x, y, z)] = id;
    // Once the renderer has meshed the world (trackPuts), late map edits
    // (Sky Wars cages / islands, decoys, refills) must re-mesh too, or the old
    // mesh stays: missing islands and stray floating faces.
    if (this.trackPuts) this.markAround(x, y, z);
  }

  // A saved / relayed edit by flat index.
  applyEdit(i, id) {
    if (i < 0 || i >= this.data.length) return;
    this.data[i] = id;
    if (this.trackPuts) { const x = i % this.sx, z = Math.floor(i / this.sx) % this.sz, y = Math.floor(i / (this.sx * this.sz)); if (this.idx(x, y, z) === i) this.markAround(x, y, z); else this.dirtyAll?.(); }
  }

  // Mark the chunk of (x, y, z) and any chunk it borders (face culling).
  markAround(x, y, z) {
    const cx = x >> 4, cy = y >> 4, cz = z >> 4;
    this.dirty.add(this.chunkKey(cx, cy, cz));
    for (const [ax, ay, az] of [[x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]]) {
      if (!this.inBounds(ax, ay, az)) continue;
      const k = this.chunkKey(ax >> 4, ay >> 4, az >> 4);
      if (k !== this.chunkKey(cx, cy, cz)) this.dirty.add(k);
    }
  }

  set(x, y, z, id, placed = false) {
    if (!this.inBounds(x, y, z)) return false;
    const i = this.idx(x, y, z);
    this.data[i] = id;
    if (placed && id !== B.AIR) this.placed.add(i); else this.placed.delete(i);
    // Neighbouring chunks may change too (face culling and corner shading).
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (!this.inBounds(nx, ny, nz)) continue;
      this.dirty.add(this.chunkKey(nx >> 4, ny >> 4, nz >> 4));
    }
    return true;
  }

  solidAt(x, y, z) { const b = BLOCKS[this.get(x, y, z)]; return !!(b && b.solid); }

  // Highest solid block's top surface at (x, z), or -1.
  surface(x, z, from = this.sy - 1) {
    for (let y = from; y >= 0; y--) if (this.solidAt(x, y, z)) return y + 1;
    return -1;
  }

  isPlaced(x, y, z) { return this.inBounds(x, y, z) && this.placed.has(this.idx(x, y, z)); }

  chunkKey(cx, cy, cz) { return cx + this.ncx * (cy + this.ncy * cz); }
  chunkCoords(key) {
    const cx = key % this.ncx;
    const cy = Math.floor(key / this.ncx) % this.ncy;
    const cz = Math.floor(key / (this.ncx * this.ncy));
    return [cx, cy, cz];
  }

  chunkIsEmpty(cx, cy, cz) {
    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
    for (let y = y0; y < y0 + CHUNK; y++) for (let z = z0; z < z0 + CHUNK; z++) {
      const row = (y * this.sz + z) * this.sx + x0;
      for (let x = 0; x < CHUNK; x++) if (this.data[row + x]) return false;
    }
    return true;
  }

  // Does this cell block movement for an AABB spanning [y0, y1]?
  solidBox(x, y, z) {
    const b = BLOCKS[this.get(x, y, z)];
    return b && b.solid ? b.height : 0;
  }

  // Amanatides & Woo voxel walk. Returns the first non-air cell hit
  // plus the face normal it was entered through.
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = sx ? Math.abs(1 / dx) : Infinity;
    const tdy = sy ? Math.abs(1 / dy) : Infinity;
    const tdz = sz ? Math.abs(1 / dz) : Infinity;
    let tmx = sx > 0 ? (x + 1 - ox) * tdx : sx < 0 ? (ox - x) * tdx : Infinity;
    let tmy = sy > 0 ? (y + 1 - oy) * tdy : sy < 0 ? (oy - y) * tdy : Infinity;
    let tmz = sz > 0 ? (z + 1 - oz) * tdz : sz < 0 ? (oz - z) * tdz : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    while (t <= maxDist) {
      const id = this.get(x, y, z);
      if (id !== B.AIR) {
        const b = BLOCKS[id];
        // Beds are half height: only count the hit if the ray is low enough.
        // Thin blocks (beds, carpets, slabs): only a hit if the ray actually
        // reaches the block's top inside this cell.
        let hit = b.height >= 1 || oy + dy * t <= y + b.height + 1e-3;
        if (!hit && ny === 1 && dy < 0) {
          const th = (oy - (y + b.height)) / -dy;
          hit = Math.floor(ox + dx * th) === x && Math.floor(oz + dz * th) === z;
        }
        if (hit) {
          return { x, y, z, id, nx, ny, nz, dist: t };
        }
      }
      if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  }
}
