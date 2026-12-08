// Endless voxel storage for open worlds (Survival): the same public API as
// World, but the land is kept as 16 x sy x 16 columns in a Map and each
// column is filled on first use by a generator (deterministic from the seed).
// Columns nobody has been near for a while are dropped and regenerated later;
// every change made with set()/put() after generation is remembered per
// column (`over`) and re-applied, so edits survive that.
//
// Coordinates stay positive: x and z run 0 .. size-1 (default 32768) and the
// game starts near the middle, so code that clamps to [0, sx) keeps working
// and the flat index idx() (used for saved edits and `placed`) still fits in
// a double exactly.
import { CHUNK } from '../config.js';
import { BLOCKS, B } from './blocks.js';

export class ChunkedWorld {
  constructor(sy = 96, { size = 32768, gen = null } = {}) {
    this.chunked = true;
    this.sx = size; this.sy = sy; this.sz = size;
    this.ncx = size / CHUNK; this.ncy = sy / CHUNK; this.ncz = size / CHUNK;
    this.cols = new Map();    // column key -> { data: Uint16Array(16*sy*16), used }
    this.over = new Map();    // column key -> Map(local index -> id): changes since generation
    this.placed = new Set();  // indices of blocks placed by players
    this.dirty = new Set();   // chunk keys that need a new mesh
    this.gen = gen;           // fn(data, cx, cz): fills one column
    this.lastK = -1; this.lastD = null;
    this.streams = new Map(); this.evictT = 0;   // stream state per caller
    this.generated = 0;       // stats (debug / tests)
    this.viewRadius = 10;     // chunks meshed around the camera
  }

  setGenerator(fn) { this.gen = fn; }

  idx(x, y, z) { return (y * this.sz + z) * this.sx + x; }
  inBounds(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }

  colKey(cx, cz) { return cz * this.ncx + cx; }
  hasColumn(cx, cz) { return this.cols.has(cz * this.ncx + cx); }

  // Column data, generated now if needed.
  column(cx, cz) {
    const k = cz * this.ncx + cx;
    if (k === this.lastK) return this.lastD;
    let c = this.cols.get(k);
    if (!c) c = this.load(cx, cz, k);
    this.lastK = k; this.lastD = c.data;
    return c.data;
  }

  load(cx, cz, k = cz * this.ncx + cx) {
    const data = new Uint16Array(CHUNK * CHUNK * this.sy);
    if (this.gen) this.gen(data, cx, cz);
    const o = this.over.get(k);
    if (o) for (const [i, id] of o) data[i] = id;
    const c = { data, used: performance.now() };
    this.cols.set(k, c);
    this.generated++;
    return c;
  }

  get(x, y, z) {
    if (y < 0 || y >= this.sy || x < 0 || z < 0 || x >= this.sx || z >= this.sz) return B.AIR;
    const k = (z >> 4) * this.ncx + (x >> 4);
    const d = k === this.lastK ? this.lastD : this.column(x >> 4, z >> 4);
    return d[(y << 8) | ((z & 15) << 4) | (x & 15)];
  }

  // Remember a change so it survives the column being dropped; write it if
  // the column is in memory. Returns true if the column is loaded.
  write(x, y, z, id) {
    const k = (z >> 4) * this.ncx + (x >> 4), li = (y << 8) | ((z & 15) << 4) | (x & 15);
    let o = this.over.get(k);
    if (!o) this.over.set(k, (o = new Map()));
    o.set(li, id);
    const c = this.cols.get(k);
    if (c) c.data[li] = id;
    return !!c;
  }

  // Raw write. A change to a column already in memory re-meshes its chunk
  // (the renderer ignores chunks that aren't on screen), so late map edits show.
  put(x, y, z, id) { if (this.inBounds(x, y, z) && this.write(x, y, z, id)) this.markChunk(x, y, z); }

  // A saved / relayed edit by flat index.
  applyEdit(i, id) {
    const x = i % this.sx, z = Math.floor(i / this.sx) % this.sz, y = Math.floor(i / (this.sx * this.sz));
    if (this.inBounds(x, y, z) && this.write(x, y, z, id)) this.markChunk(x, y, z);
  }
  markChunk(x, y, z) {
    this.dirty.add(this.chunkKey(x >> 4, y >> 4, z >> 4));
    // Edge blocks change the neighbour's faces too.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if ((nx >> 4) !== (x >> 4) || (nz >> 4) !== (z >> 4)) if (this.inBounds(nx, y, nz)) this.dirty.add(this.chunkKey(nx >> 4, y >> 4, nz >> 4)); }
  }

  set(x, y, z, id, placed = false) {
    if (!this.inBounds(x, y, z)) return false;
    this.write(x, y, z, id);
    const i = this.idx(x, y, z);
    if (placed && id !== B.AIR) this.placed.add(i); else this.placed.delete(i);
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (!this.inBounds(nx, ny, nz)) continue;
      this.dirty.add(this.chunkKey(nx >> 4, ny >> 4, nz >> 4));
    }
    return true;
  }

  solidAt(x, y, z) { const b = BLOCKS[this.get(x, y, z)]; return !!(b && b.solid); }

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
    const d = this.column(cx, cz);
    for (let i = cy * 4096, e = i + 4096; i < e; i++) if (d[i]) return false;
    return true;
  }

  // Column and its 8 neighbours are in memory (safe to mesh without
  // generating anything).
  ready(cx, cz) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!this.cols.has((cz + dz) * this.ncx + cx + dx)) return false;
    return true;
  }

  solidBox(x, y, z) {
    const b = BLOCKS[this.get(x, y, z)];
    return b && b.solid ? b.height : 0;
  }

  // Generate the columns within `radius` chunks of each point (nearest
  // first), spending at most `budgetMs`. Columns near any point are marked
  // used; columns unused for `keepMs` are dropped (their edits stay in `over`).
  stream(points, radius = this.viewRadius + 1, budgetMs = 3, slot = 'main', keepMs = 45000) {
    const t0 = performance.now();
    let st = this.streams.get(slot);
    if (!st) this.streams.set(slot, (st = { pending: [], scanT: -1e9, sig: '' }));
    const sig = points.map((p) => `${Math.floor(p.x) >> 4},${Math.floor(p.z) >> 4}`).join(';') + '|' + radius;
    if (sig !== st.sig || t0 - st.scanT > 600) {
      st.sig = sig; st.scanT = t0;
      const want = new Map();
      const touch = radius + 3;
      for (const p of points) {
        const pcx = Math.floor(p.x) >> 4, pcz = Math.floor(p.z) >> 4;
        for (let dz = -touch; dz <= touch; dz++) for (let dx = -touch; dx <= touch; dx++) {
          const cx = pcx + dx, cz = pcz + dz;
          if (cx < 0 || cz < 0 || cx >= this.ncx || cz >= this.ncz) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 > touch * touch) continue;
          const k = cz * this.ncx + cx;
          const c = this.cols.get(k);
          if (c) { c.used = t0; continue; }
          if (d2 > radius * radius) continue;
          const old = want.get(k);
          if (!old || old.d > d2) want.set(k, { cx, cz, d: d2 });
        }
      }
      st.pending = [...want.values()].sort((a, b) => b.d - a.d);
    }
    while (st.pending.length && performance.now() - t0 < budgetMs) {
      const p = st.pending.pop();
      if (!this.hasColumn(p.cx, p.cz)) this.load(p.cx, p.cz);
    }
    if (t0 - this.evictT > 5000) {
      this.evictT = t0;
      for (const [k, c] of this.cols) if (t0 - c.used > keepMs) this.cols.delete(k);
      this.lastK = -1; this.lastD = null;
    }
    return st.pending.length;
  }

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
