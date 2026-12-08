// VEHICLES: cars, a supercar, a pickup, a van, a lorry, an offroader, a
// motorbike, a boat, a helicopter and a plane. Our own designs (models in
// vehiclemodels.js), installed into every game by runtime.js.
//
// Networking follows the rest of the game: the host owns every vehicle.
//  - The driver's machine reads the keys and sends them to the host
//    ({ t: 'act', kind: 'veh', op: 'in' }); the host simulates the vehicle.
//  - The host broadcasts { t: 'veh' } snapshots every 2 ticks (all vehicles,
//    with who sits where); clients draw them interpolated ~110 ms behind.
//  - Every machine pins its own player into their seat each tick (the host
//    also pins bots) and draws every rider seated, so passengers follow.
//  - Getting in/out, spawning keys: { t: 'act', kind: 'veh', op } requests.
//  - Breaking apart: an fx ({ k: 'vboom' }) every machine plays.
import * as THREE from 'three';
import { ITEMS, getItem } from '../engine/game/items.js';
import { BLOCKS, B } from '../engine/world/blocks.js';
import { TPS } from '../engine/game/rules.js';
import { TEAMS } from '../engine/config.js';
import { play, engineHum } from '../engine/audio.js';
import { iconOverrides, esc } from './hud.js';
import { applyEmotePose } from './actor.js';
import { buildVehicleModel, vehicleIcon } from './vehiclemodels.js';

const DT = 1 / TPS;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const GRAV = 30;
const RIDER_SCALE = 0.9;

// ------------------------------------------------------------ the vehicles
// Speeds in blocks per second (walking is ~4.3, sprinting ~5.6).
// seats: [x, y, z, yaw] where y is the rider's feet origin for the sitting pose.
// box: collision half width, half length, height; clr: underside clearance.
export const VEHICLES = {
  car: { name: 'Car', type: 'wheel', hp: 60, vmax: 22, rev: 7, accel: 10, brake: 26, wb: 2.3, steer: 0.62, offroad: 0.62, mass: 1.2,
    box: [0.9, 1.8, 1.65], clr: 0.45, cam: [6.5, 2.0], seats: [[0.38, 0.45, 0.15], [-0.38, 0.45, 0.15], [0.4, 0.45, 1.0], [-0.4, 0.45, 1.0]] },
  supercar: { name: 'Supercar', type: 'wheel', hp: 50, vmax: 36, rev: 8, accel: 17, brake: 32, wb: 2.4, steer: 0.75, offroad: 0.45, mass: 1.1, grip: 1.25,
    box: [0.98, 2.05, 1.4], clr: 0.4, cam: [7, 1.8], seats: [[0.36, 0.22, 0.25], [-0.36, 0.22, 0.25]] },
  pickup: { name: 'Pickup Truck', type: 'wheel', hp: 85, vmax: 23, rev: 7, accel: 9, brake: 24, wb: 3.1, steer: 0.58, offroad: 0.85, mass: 1.6,
    box: [1.0, 2.5, 2.15], clr: 0.55, cam: [8, 2.4], seats: [[0.42, 0.95, 0.0], [-0.42, 0.95, 0.0], [0.62, 1.07, 1.6, -Math.PI / 2], [-0.62, 1.07, 1.6, Math.PI / 2]] },
  van: { name: 'Van', type: 'wheel', hp: 90, vmax: 19, rev: 6, accel: 7, brake: 22, wb: 3.1, steer: 0.56, offroad: 0.7, mass: 1.8,
    box: [1.03, 2.45, 2.45], clr: 0.5, cam: [8, 2.6],
    seats: [[0.45, 0.8, -0.85], [-0.45, 0.8, -0.85], [0.45, 0.8, 0.45], [-0.45, 0.8, 0.45], [0.45, 0.8, 1.55], [-0.45, 0.8, 1.55]] },
  truck: { name: 'Truck', type: 'wheel', hp: 170, vmax: 14, rev: 4, accel: 3.6, brake: 12, wb: 4.6, steer: 0.45, offroad: 0.75, mass: 4,
    box: [1.3, 3.7, 3.7], clr: 0.8, cam: [12, 3.5], seats: [[0.55, 1.45, -2.7], [-0.55, 1.45, -2.7]] },
  offroader: { name: 'Offroader', type: 'wheel', hp: 95, vmax: 21, rev: 7, accel: 9, brake: 24, wb: 2.5, steer: 0.62, offroad: 1, mass: 1.5,
    box: [1.0, 2.05, 2.0], clr: 0.65, cam: [7.5, 2.4], seats: [[0.42, 1.05, 0.15], [-0.42, 1.05, 0.15], [0.42, 1.05, 1.15], [-0.42, 1.05, 1.15]] },
  motorbike: { name: 'Motorbike', type: 'wheel', hp: 35, vmax: 30, rev: 4, accel: 15, brake: 28, wb: 1.5, steer: 0.7, offroad: 0.7, mass: 0.5, bike: true,
    box: [0.35, 1.1, 1.3], clr: 0.4, cam: [5, 1.6], seats: [[0, 1.04, 0.2], [0, 1.04, 0.62]] },
  boat: { name: 'Boat', type: 'wheel', boat: true, hp: 50, vmax: 17, rev: 5, accel: 8, brake: 10, wb: 2.6, steer: 0.55, offroad: 0.1, mass: 1.2,
    box: [0.9, 2.3, 1.3], clr: 0.3, cam: [7, 2.2], seats: [[0.4, 0.86, -0.2], [-0.4, 0.86, -0.2], [0, 1.0, 1.4, Math.PI]] },
  heli: { name: 'Helicopter', type: 'heli', hp: 75, vmax: 20, climb: 9, mass: 1.6,
    box: [0.85, 2.2, 2.6], clr: 0.0, cam: [11, 3.5], extra: [[0, 1.65, 3.2], [0, 1.65, 4.4], [0, 2.4, 4.4]],
    seats: [[0.35, 0.95, -1.2], [-0.35, 0.95, -1.2], [0.35, 0.95, 0.15], [-0.35, 0.95, 0.15]] },
  plane: { name: 'Plane', type: 'plane', hp: 60, vmax: 44, vr: 17, vstall: 13, thrust: 13, mass: 1.4,
    box: [0.55, 3.4, 2.0], clr: 0.25, cam: [12, 3.2],
    extra: [[4.0, 0.92, -0.75], [-4.0, 0.92, -0.75], [2.5, 0.92, -0.75], [-2.5, 0.92, -0.75], [1.4, 1.4, 3.3], [-1.4, 1.4, 3.3], [0, 2.6, 3.3]],
    seats: [[0, 1.0, -0.95], [0, 1.0, 0.15]] },
};
export const VEHICLE_KINDS = Object.keys(VEHICLES);
const PAINTS = [0xd8402c, 0x2f7de1, 0xf2c230, 0x3fb950, 0xf4f4f0, 0x2b2d33, 0xff7a1a, 0x8a4fd8, 0x24c0c0, 0xe8578f, 0x9aa3ad, 0x6b8e3a];

// Seats: the sit pose drops the hips to 0.075 above the feet origin, so a
// cushion top at height c means feet origin c - 0.075 (see actor.js 'sit').
for (const d of Object.values(VEHICLES)) {
  d.seats = d.seats.map(([x, c, z, yaw = 0]) => ({ x, y: c + 0.07 - 0.075, z, yaw }));
  // Collision sample points: a grid over the footprint, spacing under one block.
  const [hw, hl] = d.box;
  const nx = Math.max(2, Math.ceil((hw * 2) / 0.8) + 1), nz = Math.max(2, Math.ceil((hl * 2) / 0.8) + 1);
  d.pts = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) d.pts.push([-hw + (2 * hw * i) / (nx - 1), -hl + (2 * hl * j) / (nz - 1)]);
  d.hys = [];
  for (let y = d.clr + 0.15; y < d.box[2] - 0.05; y += 0.8) d.hys.push(y);
  d.hys.push(d.box[2] - 0.1);
}

// ------------------------------------------------------------ items
// One key per vehicle: right-click the ground to park it there. Creative and
// Custom Games list them in the palette; Raid drops them rarely; Survival
// World crafts a few (modes/survival/crafting.js).
for (const k of VEHICLE_KINDS) {
  const d = VEHICLES[k];
  ITEMS[`veh_${k}`] = { id: `veh_${k}`, name: `${d.name} Key`, kind: 'vehicle', vehicle: k, stack: 1, sprite: 'gem', mat: 'iron',
    hint: `Right-click the ground to park a ${d.name.toLowerCase()} here · E to get in` };
}
ITEMS.veh_wheel = { id: 'veh_wheel', name: 'Wheel', kind: 'resource', stack: 16, sprite: 'coin', mat: 'coal' };

let iconsDone = false;
function makeIcons() {
  if (iconsDone || typeof document === 'undefined') return;
  iconsDone = true;
  VEHICLE_KINDS.forEach((k, i) => { const url = vehicleIcon(k, PAINTS[i % PAINTS.length]); if (url) iconOverrides.set(`veh_${k}`, url); });
  // The wheel: drawn on a canvas.
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const c = cv.getContext('2d');
  c.fillStyle = '#232327'; c.beginPath(); c.arc(16, 16, 14, 0, 7); c.fill();
  c.fillStyle = '#3a3a40'; for (let i = 0; i < 8; i++) { c.save(); c.translate(16, 16); c.rotate((i / 8) * Math.PI * 2); c.fillRect(-2, -15, 4, 4); c.restore(); }
  c.fillStyle = '#c8ccd4'; c.beginPath(); c.arc(16, 16, 7, 0, 7); c.fill();
  c.fillStyle = '#5b6068'; c.fillRect(13, 13, 6, 6);
  iconOverrides.set('veh_wheel', cv.toDataURL());
}

// ------------------------------------------------------------ install

export function installVehicles(g) {
  if (g.veh) return g.veh;
  makeIcons();
  g.veh = new VehicleSystem(g);
  return g.veh;
}

class VehicleSystem {
  constructor(g) {
    this.g = g;
    this.list = new Map();      // id -> vehicle
    this.seq = 1;
    this.mySeat = null;         // { v, i } for the local player
    this.stick = { px: 0, py: 0 };
    this.sentIn = '';
    this.sentAt = 0;
    this.hum = null;
    this.camPos = null;
    this.ridersDrawn = new Set();
    this.hostSide = g.role !== 'client';
    g.tickHooks.push(() => { try { this.tick(); } catch (e) { console.warn('[veh] tick', e); } });
    g.frameHooks.push((dt) => { try { this.frame(dt); } catch (e) { console.warn('[veh] frame', e); } });
    // E: get in / out. Shift: out (cars, bikes, boats). V: camera while seated.
    g.keyHooks.set('KeyE', (e) => this.keyE(e));
    for (const code of ['ShiftLeft', 'ShiftRight']) g.keyHooks.set(code, (e) => this.keyShift(e));
    const prevV = g.keyHooks.get('KeyV');
    g.keyHooks.set('KeyV', (e) => { if (this.mySeat && !e.repeat) { g.cam = g.cam === 0 ? 1 : 0; return true; } return prevV ? prevV(e) : false; });
    if (this.hostSide && g.saveData?.vehicles) for (const s of g.saveData.vehicles) this.spawn(s.k, s.x, s.y, s.z, s.yaw, { paint: s.c, hp: s.hp });
  }

  // ---------------------------------------------------------- lifecycle

  spawn(kind, x, y, z, yaw = 0, o = {}) {
    const def = VEHICLES[kind];
    if (!def || this.g.role === 'client') return null;
    const id = `v${this.seq++}`;
    const v = this.make(id, kind, o.paint ?? PAINTS[Math.floor(Math.random() * PAINTS.length)]);
    Object.assign(v, { x, y, z, yaw, hp: o.hp ?? def.hp, home: o.home ?? null, scatter: !!o.scatter });
    v.prev = { x, y, z, yaw, pitch: 0, roll: 0 };
    return v;
  }

  make(id, kind, paint) {
    const def = VEHICLES[kind];
    const v = {
      id, kind, def, paint, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, vx: 0, vy: 0, vz: 0, steer: 0, rpm: 0, thr: 0,
      hp: def.hp, seats: new Array(def.seats.length).fill(null), inp: { th: 0, st: 0, hb: false, up: false, dn: false, px: 0, py: 0 },
      onGround: true, lift: 0, spin: 0, rot: 0, hitT: 0, stuck: 0, prev: null, snaps: [], model: null, smokeT: 0,
    };
    this.list.set(id, v);
    return v;
  }

  remove(v, boom = false) {
    if (!this.list.has(v.id)) return;
    for (let i = 0; i < v.seats.length; i++) if (v.seats[i]) this.unseat(v, i);
    this.list.delete(v.id);
    if (boom) this.debris(v);
    v.model?.dispose();
    v.model = null;
  }

  dispose() {
    for (const v of [...this.list.values()]) { v.model?.dispose(); }
    this.list.clear();
    this.hum?.stop(); this.hum = null;
    document.getElementById('veh-hint')?.remove();
    document.getElementById('veh-hud')?.remove();
  }

  save() {
    return [...this.list.values()].filter((v) => !v.dead).map((v) => ({ k: v.kind, c: v.paint, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), yaw: +v.yaw.toFixed(3), hp: Math.ceil(v.hp) }));
  }

  // ---------------------------------------------------------- seats

  seatOf(a) {
    if (!a) return null;
    for (const v of this.list.values()) { const i = v.seats.indexOf(a.id); if (i >= 0) return { v, i }; }
    return null;
  }
  driverOf(v) { return v.seats[0] ? this.g.actors.get(v.seats[0]) ?? null : null; }
  isDriving(a) { const s = a === this.g.me ? this.mySeat : this.seatOf(a); return !!s && s.i === 0; }

  // Host: put a in a free seat (driver first).
  enter(a, v, want = -1) {
    if (!v || v.dead || !a?.alive || a.spectator || this.seatOf(a)) return false;
    if (this.distTo(v, a.body.pos) > 3.6) return false;
    let i = want >= 0 && !v.seats[want] ? want : v.seats.indexOf(null);
    if (i < 0) return false;
    v.seats[i] = a.id;
    if (i === 0) v.idle = 0;
    this.g.fxAll({ k: 'sound', name: 'click', at: { x: v.x, y: v.y, z: v.z }, r: 14 });
    return true;
  }

  // Host: leave the seat (bots are placed beside it here; players place themselves).
  exit(a) {
    const s = this.seatOf(a);
    if (!s) return;
    this.unseat(s.v, s.i);
  }
  unseat(v, i) {
    const id = v.seats[i];
    v.seats[i] = null;
    const a = this.g.actors.get(id);
    if (a && !a.human && this.g.role !== 'client') { const p = this.exitSpot(v, i); this.g.teleport(a, p.x, p.y, p.z, v.yaw); }
  }

  // A free spot beside the seat: the seat's side first, then the other, the back, the roof.
  exitSpot(v, i) {
    const d = v.def, s = d.seats[i] ?? d.seats[0], w = this.g.world;
    const side = s.x >= 0 ? 1 : -1;
    const tries = [[side * (d.box[0] + 0.7), s.z], [-side * (d.box[0] + 0.7), s.z], [0, d.box[1] + 0.8], [0, -d.box[1] - 0.8]];
    const c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
    for (const [lx, lz] of tries) {
      const x = v.x + lx * c + lz * sn, z = v.z - lx * sn + lz * c;
      for (let dy = 0; dy <= 2; dy++) {
        const y = Math.floor(v.y + 0.2) + dy;
        if (!solid(w, x, y, z) && !solid(w, x, y + 1, z)) return { x, y: y + 0.05, z };
      }
    }
    return { x: v.x, y: v.y + d.box[2] + 0.2, z: v.z };
  }

  // ---------------------------------------------------------- requests (any machine)

  request(m) {
    const g = this.g;
    if (g.role === 'client') g.net.send({ t: 'act', kind: 'veh', ...m });
    else this.action(g.me, m);
  }

  // Host: requests from players (runtime 'act' messages; also the local player).
  action(a, m) {
    if (m.kind !== undefined && m.kind !== 'veh') return false;
    const g = this.g;
    switch (m.op) {
      case 'enter': { const v = this.list.get(m.id); if (v) this.enter(a, v, m.seat ?? -1); break; }
      case 'exit': this.exit(a); break;
      case 'in': {
        const s = this.seatOf(a);
        if (s && s.i === 0 && Array.isArray(m.i)) {
          const [th, st, f, px, py] = m.i;
          s.v.inp = { th: clamp(+th || 0, -1, 1), st: clamp(+st || 0, -1, 1), hb: !!(f & 1), up: !!(f & 2), dn: !!(f & 4), px: clamp(+px || 0, -1, 1), py: clamp(+py || 0, -1, 1) };
          s.v.inT = g.tickN;
        }
        break;
      }
      case 'spawn': {
        if (!VEHICLES[m.k] || ![m.x, m.y, m.z].every(Number.isFinite)) break;
        if (Math.hypot(m.x - a.body.pos.x, m.z - a.body.pos.z) > 14) break;
        if (this.list.size >= 80) { g.action(a, 'Too many vehicles in this world', 2); break; }
        const paint = a.team >= 0 && TEAMS[a.team] ? TEAMS[a.team].hex : undefined;
        this.spawn(m.k, m.x, m.y, m.z, +m.yaw || 0, { paint });
        break;
      }
      default: return false;
    }
    return true;
  }

  // Client: host snapshots.
  clientMessage(m) {
    if (m.t !== 'veh' || this.g.role !== 'client') return false;
    if (m.n <= (this.lastN ?? -1)) return true;
    this.lastN = m.n;
    const now = performance.now(), seen = new Set();
    for (const r of m.l) {
      const [id, ki, paint, x, y, z, yaw, pitch, roll, sp, steer, rpm, hp, seats] = r;
      seen.add(id);
      let v = this.list.get(id);
      if (!v) { v = this.make(id, VEHICLE_KINDS[ki], paint); Object.assign(v, { x, y, z, yaw }); }
      if (v.paint !== paint) { v.paint = paint; v.model?.setPaint(paint); }
      v.hp = hp; v.seats = seats.map((s) => s || null);
      v.snaps.push({ t: now, x, y, z, yaw, pitch, roll, sp, steer, rpm });
      if (v.snaps.length > 12) v.snaps.shift();
    }
    for (const v of [...this.list.values()]) if (!seen.has(v.id)) this.remove(v, false);
    return true;
  }

  fx(fx) {
    if (fx.k !== 'vboom') return false;
    const v = this.list.get(fx.id);
    if (v) { v.x = fx.x; v.y = fx.y; v.z = fx.z; this.remove(v, true); }
    this.g.particles?.burst(fx.x, fx.y + 1, fx.z, [255, 150, 50], 50, { spread: 1.6, speed: 9 });
    this.g.particles?.burst(fx.x, fx.y + 1.5, fx.z, [60, 60, 60], 30, { spread: 1.2, speed: 3, gravity: -2, size: 0.4 });
    if (this.g.near({ x: fx.x, y: fx.y, z: fx.z }, 60)) play('boom');
    return true;
  }

  // ---------------------------------------------------------- local input

  keyE(e) {
    const g = this.g;
    if (e.repeat || g.state === 'ended') return false;
    if (this.mySeat) { this.request({ op: 'exit' }); return true; }
    const v = this.aimed() ?? this.nearest();
    if (!v || !g.me.alive || g.me.spectator) return false;
    // Something closer to use (chest, furnace...)? Let that win.
    const t = g.target;
    if (t && BLOCKS[t.id]?.chest && Math.hypot(t.x + 0.5 - g.me.body.pos.x, t.z + 0.5 - g.me.body.pos.z) < this.distTo(v, g.me.body.pos)) return false;
    this.request({ op: 'enter', id: v.id });
    return true;
  }

  keyShift(e) {
    if (e.repeat || !this.mySeat) return false;
    const t = this.mySeat.v.def.type;
    if (t === 'heli' || t === 'plane') return false;   // Shift flies down / does nothing there: E gets out
    this.request({ op: 'exit' });
    return false;
  }

  // Right-click on a vehicle (runtime localControls asks before placing/using).
  clickEnter() {
    const g = this.g;
    if (this.mySeat || !g.me.alive || g.me.spectator) return false;
    const v = this.aimed();
    if (!v) return false;
    this.request({ op: 'enter', id: v.id });
    return true;
  }

  // The vehicle under the crosshair within reach (ray vs its box).
  aimed(maxD = 5) {
    const g = this.g, e = g.eye(), d = g.lookDir();
    let best = null, bd = maxD;
    for (const v of this.list.values()) {
      if (v.dead) continue;
      const t = rayBox(v, e, d, bd);
      if (t != null && t < bd) { bd = t; best = v; }
    }
    if (best) { const hit = g.target; if (hit && Math.hypot(hit.x + 0.5 - e.x, hit.y + 0.5 - e.y, hit.z + 0.5 - e.z) < bd - 0.8) return null; }
    return best;
  }

  nearest(maxD = 2.2) {
    let best = null, bd = maxD;
    for (const v of this.list.values()) { if (v.dead) continue; const d = this.distTo(v, this.g.me.body.pos); if (d < bd) { bd = d; best = v; } }
    return best;
  }

  // Distance from p to the vehicle's footprint rectangle (0 inside).
  distTo(v, p) {
    const dx = p.x - v.x, dz = p.z - v.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const [hw, hl] = v.def.box;
    const ox = Math.max(0, Math.abs(lx) - hw), oz = Math.max(0, Math.abs(lz) - hl);
    const oy = p.y < v.y - 1 ? v.y - 1 - p.y : p.y > v.y + v.def.box[2] ? p.y - v.y - v.def.box[2] : 0;
    return Math.hypot(ox, oz, oy);
  }

  // The driver's keys this tick.
  readInput(v) {
    const g = this.g, k = (c) => g.input.down(c);
    if (g.ui) return { th: 0, st: 0, hb: true, up: false, dn: false, px: 0, py: 0 };
    const t = v.def.type;
    const shift = k('ShiftLeft') || k('ShiftRight');
    const st = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    if (t === 'plane') {
      const s = this.stick;
      const out = { th: k('KeyW') ? 1 : (k('ControlLeft') || k('KeyX') || shift) ? -1 : 0, st, hb: false, up: false, dn: false,
        px: clamp(st + s.px, -1, 1), py: clamp((k('KeyS') ? 1 : 0) - (k('Space') ? 1 : 0) + s.py, -1, 1) };
      s.px *= 0.7; s.py *= 0.7;
      return out;
    }
    return { th: (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0), st, hb: k('Space'), up: k('Space'), dn: shift || k('KeyC'), px: 0, py: 0 };
  }

  // ---------------------------------------------------------- tick

  tick() {
    const g = this.g, me = g.me;
    if (!me) return;
    const host = g.role !== 'client';
    // Where am I sitting (host: authoritative; client: from the snapshots)?
    const seat = this.seatOf(me);
    if (this.mySeat && (!seat || seat.v !== this.mySeat.v || seat.i !== this.mySeat.i)) this.leftSeat(this.mySeat);
    if (seat && (!this.mySeat || seat.v !== this.mySeat.v || seat.i !== this.mySeat.i)) this.tookSeat(seat);
    this.mySeat = seat;
    // My driving input.
    if (seat && seat.i === 0) {
      const inp = this.readInput(seat.v);
      if (host) { seat.v.inp = inp; seat.v.inT = g.tickN; }
      else {
        const pack = [inp.th, inp.st, (inp.hb ? 1 : 0) | (inp.up ? 2 : 0) | (inp.dn ? 4 : 0), +inp.px.toFixed(2), +inp.py.toFixed(2)];
        const key = pack.join(',');
        if (key !== this.sentIn || g.tickN - this.sentAt > 10) { this.sentIn = key; this.sentAt = g.tickN; g.net.send({ t: 'act', kind: 'veh', op: 'in', i: pack }); }
      }
    }
    if (host) this.hostTick();
    // Riders stay in their seats: my own body here, everyone the host runs there.
    for (const v of this.list.values()) for (let i = 0; i < v.seats.length; i++) {
      const id = v.seats[i];
      if (!id) continue;
      const a = g.actors.get(id);
      if (!a) continue;
      if (a === me || (host && !(a.human && a.peer))) this.pin(a, v, i);
      else if (host) this.pin(a, v, i, true);
    }
  }

  tookSeat(seat) {
    const g = this.g;
    this.camPrev = g.cam;
    g.cam = 1;
    this.camPos = null;
    this.camDist = null;
    this.lastYaw = seat.v.yaw;
    g.me.yaw = seat.v.yaw + (seat.v.def.seats[seat.i].yaw ?? 0);
    g.me.pitch = 0.18;
    const d = seat.v.def;
    const ctl = seat.i !== 0 ? 'You are a passenger · <b>E</b> to get out · <b>V</b> camera'
      : d.type === 'heli' ? '<b>W/S</b> fly forward/back · <b>A/D</b> turn · <b>Space</b> climb · <b>Shift</b> or <b>C</b> descend · <b>E</b> get out'
      : d.type === 'plane' ? '<b>W</b> throttle up · <b>Ctrl/X</b> throttle down · <b>S</b> pull up · <b>Space</b> nose down · <b>A/D</b> or mouse to bank · <b>E</b> get out'
      : '<b>W/S</b> drive / brake · <b>A/D</b> steer · <b>Space</b> handbrake · <b>E</b> or <b>Shift</b> get out · <b>V</b> camera';
    g.hud?.showAction?.(ctl, 5);
    play('click');
  }

  leftSeat(old) {
    const g = this.g, me = g.me;
    if (this.camPrev != null) g.cam = this.camPrev;
    this.camPrev = null;
    g.renderer.showHand = true;
    this.hum?.stop(); this.hum = null;
    document.getElementById('veh-hud')?.classList.remove('on');
    if (!me.alive) return;
    const v = old.v;
    if (this.list.has(v.id) || v.x) {
      const p = this.exitSpot(v, old.i);
      g.teleport(me, p.x, p.y, p.z, me.yaw, true);
      me.body.vel.x = me.body.vel.z = 0; me.body.vel.y = 0;
      me.body.fallDistance = 0;
    }
  }

  // Seat position in the world for vehicle state s (x, y, z, yaw, pitch, roll).
  seatWorld(v, i, s = v) {
    const st = v.def.seats[i];
    return localToWorld(s, st.x, st.y, st.z);
  }

  pin(a, v, i, soft = false) {
    const p = this.seatWorld(v, i), b = a.body;
    if (soft) { b.pos.x = p.x; b.pos.y = p.y; b.pos.z = p.z; b.vel.x = b.vel.y = b.vel.z = 0; b.fallDistance = 0; return; }
    const q = v.prev && this.g.role !== 'client' ? this.seatWorld(v, i, v.prev) : p;
    b.prev.x = q.x; b.prev.y = q.y; b.prev.z = q.z;
    b.pos.x = p.x; b.pos.y = p.y; b.pos.z = p.z;
    b.vel.x = b.vel.y = b.vel.z = 0;
    b.fallDistance = 0; b.onGround = true; b.flying = false;
    a.walkedTick = 0;
  }

  // ---------------------------------------------------------- host simulation

  hostTick() {
    const g = this.g;
    for (const v of [...this.list.values()]) {
      v.prev = { x: v.x, y: v.y + v.lift, z: v.z, yaw: v.yaw, pitch: v.pitch, roll: v.roll };
      // Empty seats: riders that died, left or turned spectator.
      for (let i = 0; i < v.seats.length; i++) {
        const a = v.seats[i] ? g.actors.get(v.seats[i]) : null;
        if (v.seats[i] && (!a || !a.alive || a.spectator)) v.seats[i] = null;
      }
      const drv = this.driverOf(v);
      if (drv && drv.brain && !drv.human) this.botDrive(v, drv);
      if (!drv || (drv.human && drv.peer && g.tickN - (v.inT ?? 0) > 40)) v.inp = { th: 0, st: 0, hb: true, up: false, dn: false, px: 0, py: 0 };
      const t = v.def.type;
      this.bumped = null;
      if (t === 'wheel') this.simWheel(v, !!drv);
      else if (t === 'heli') this.simHeli(v, !!drv);
      else this.simPlane(v, !!drv);
      v.lift *= 0.6; if (Math.abs(v.lift) < 0.01) v.lift = 0;
      if (v.hitT > 0) v.hitT--;
      if (Math.abs(v.v) > 1.5 || Math.hypot(v.vx, v.vz) > 1.5 || Math.abs(v.vy) > 3) this.pushActors(v, drv);
      // Out of the world or under the void: gone.
      if (v.y < (g.map?.voidY ?? -10) - 5) { this.destroy(v, null, true); continue; }
      // Wrecks burn: below a fifth of their health they lose a little more.
      if (v.hp < v.def.hp * 0.2 && g.tickN % 20 === 0) this.hurt(v, 1, null);
    }
    this.bumpVehicles();
    this.scatterTick();
    if (g.role === 'host' && g.tickN % 2 === 0) g.net.broadcastFast(this.snapshot());
  }

  snapshot() {
    const l = [];
    for (const v of this.list.values()) {
      l.push([v.id, VEHICLE_KINDS.indexOf(v.kind), v.paint, +v.x.toFixed(2), +(v.y + v.lift).toFixed(2), +v.z.toFixed(2), +v.yaw.toFixed(3), +v.pitch.toFixed(3), +v.roll.toFixed(3),
        +v.v.toFixed(1), +v.steer.toFixed(2), +v.rpm.toFixed(2), Math.ceil(v.hp), v.seats.map((s) => s ?? 0)]);
    }
    return { t: 'veh', n: this.g.tickN, l };
  }

  // Ground, water and blocks under the footprint.
  groundAt(v, x, y, z, yaw) {
    const w = this.g.world, c = Math.cos(yaw), s = Math.sin(yaw);
    let top = -Infinity;
    for (const [lx, lz] of v.def.pts) {
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      const t = columnTop(w, wx, wz, y + 0.55);
      if (t > top) top = t;
    }
    return top;
  }

  hits(v, x, y, z, yaw) {
    const w = this.g.world, d = v.def, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [lx, lz] of d.pts) {
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      for (const hy of d.hys) if (solid(w, wx, y + hy, wz)) return true;
    }
    if (d.extra) for (const [lx, ly, lz] of d.extra) if (solid(w, x + lx * c + lz * s, y + ly, z - lx * s + lz * c)) return true;
    // Other vehicles (only when moving closer, so two that overlap can still part).
    if (v.id && this.list.size > 1) for (const o of this.list.values()) {
      if (o === v || o.dead) continue;
      const near = Math.hypot(x - o.x, z - o.z);
      if (near > Math.hypot(d.box[0], d.box[1]) + Math.hypot(o.def.box[0], o.def.box[1]) || near >= Math.hypot(v.x - o.x, v.z - o.z)) continue;
      if (y > o.y + o.def.box[2] || o.y > y + d.box[2]) continue;
      if (boxesTouch({ def: d, x, z, yaw }, o) || boxesTouch(o, { def: d, x, z, yaw })) { this.bumped = o; return true; }
    }
    return false;
  }

  // Move by (dx, dz) turning to yaw2: full move, 1-block step up, then slide on one axis.
  // Returns the fraction of the move that happened (0 = stopped dead).
  moveFlat(v, dx, dz, yaw2, canStep = true) {
    if (!this.hits(v, v.x + dx, v.y, v.z + dz, yaw2)) { v.x += dx; v.z += dz; v.yaw = yaw2; return 1; }
    if (canStep && v.onGround && !this.hits(v, v.x + dx, v.y + 1, v.z + dz, yaw2) && this.groundAt(v, v.x + dx, v.y + 1, v.z + dz, yaw2) <= v.y + 1.05) {
      v.x += dx; v.z += dz; v.y += 1; v.lift -= 1; v.yaw = yaw2; return 0.92;
    }
    if (this.hits(v, v.x, v.y, v.z, yaw2)) yaw2 = v.yaw;   // can't turn here either
    const L = Math.hypot(dx, dz) || 1;
    if (!this.hits(v, v.x + dx, v.y, v.z, yaw2)) { v.x += dx; v.yaw = yaw2; return Math.abs(dx) / L; }
    if (!this.hits(v, v.x, v.y, v.z + dz, yaw2)) { v.z += dz; v.yaw = yaw2; return Math.abs(dz) / L; }
    v.yaw = yaw2;
    return 0;
  }

  // Gravity and landing. Returns the landing speed (blocks/s) if it landed this tick.
  fall(v, extraGround = -Infinity) {
    const gy = Math.max(this.groundAt(v, v.x, v.y, v.z, v.yaw), extraGround);
    if (v.y > gy + 0.02 || v.vy > 0) {
      v.vy = Math.max(-50, v.vy - GRAV * DT);
      const ny = v.y + v.vy * DT;
      if (ny <= gy && v.vy <= 0) { const sp = -v.vy; v.y = gy; v.vy = 0; v.onGround = true; return sp; }
      if (v.vy > 0 && this.hits(v, v.x, ny, v.z, v.yaw)) { v.vy = 0; return 0; }
      v.y = ny; v.onGround = false;
      return 0;
    }
    if (gy > v.y && gy - v.y < 1.1) { v.lift -= gy - v.y; v.y = gy; }
    v.vy = 0; v.onGround = true;
    return 0;
  }

  simWheel(v, driven) {
    const d = v.def, inp = v.inp, w = this.g.world;
    // What we're on: road, soft ground, ice, water.
    const underId = w.get(Math.floor(v.x), Math.floor(v.y - 0.3), Math.floor(v.z)), under = BLOCKS[underId];
    const at = BLOCKS[w.get(Math.floor(v.x), Math.floor(v.y + 0.35), Math.floor(v.z))];
    const wet = !!at?.liquid || !!BLOCKS[w.get(Math.floor(v.x), Math.floor(v.y + 0.05), Math.floor(v.z))]?.liquid;
    let vmax = d.vmax, grip = d.grip ?? 1;
    let floatTop = -Infinity;
    if (d.boat) {
      const wt = waterTop(w, v.x, v.z, v.y + 1.5);
      if (wt > -Infinity && wt >= v.y - 0.6) { floatTop = wt - 0.45; } else { vmax = 1.6; grip = 0.4; }
    } else {
      if (SOFT.has(underId)) vmax *= d.offroad;
      if (under?.name && /ice/i.test(under.name)) grip = 0.35;
      if (wet) { vmax = 2.5; if (this.g.tickN % 20 === 0 && at?.liquid && !at.damage) this.hurt(v, 1, null); }
      if (at?.damage) this.hurt(v, 2, null);
    }
    v.rpm += ((driven ? 0.3 + 0.7 * Math.abs(v.v) / d.vmax : 0) - v.rpm) * 0.2;
    const onG = v.onGround || floatTop > -Infinity;
    if (onG) {
      const sp = v.v;
      if (inp.th > 0) v.v += (sp < -0.3 ? d.brake : d.accel * Math.max(0.12, 1 - Math.max(0, sp) / vmax)) * inp.th * DT;
      else if (inp.th < 0) v.v += (sp > 0.3 ? -d.brake : -d.accel * 0.7 * Math.max(0.12, 1 - Math.max(0, -sp) / d.rev)) * -inp.th * DT;
      else v.v -= Math.sign(sp) * Math.min(Math.abs(sp), (2.2 + Math.abs(sp) * 0.06) * DT);
      if (inp.hb) v.v -= Math.sign(v.v) * Math.min(Math.abs(v.v), d.brake * 0.7 * DT);
      if (v.v > vmax) v.v = Math.max(vmax, v.v - 14 * DT);
      if (v.v < -Math.min(d.rev, vmax)) v.v = -Math.min(d.rev, vmax);
    }
    // Steering: less lock at speed; turning needs the wheels rolling.
    const want = inp.st * d.steer * (1 - 0.5 * Math.min(1, Math.abs(v.v) / d.vmax));
    v.steer += clamp(want - v.steer, -3.5 * DT, 3.5 * DT);
    let rate = 0;
    if (onG) {
      rate = (v.v / d.wb) * Math.tan(v.steer) * grip;
      if (inp.hb && Math.abs(v.v) > 6) rate *= 1.45;
    }
    const yaw2 = v.yaw - rate * DT;
    const dx = -Math.sin(yaw2) * v.v * DT, dz = -Math.cos(yaw2) * v.v * DT;
    const before = Math.abs(v.v);
    const f = this.moveFlat(v, dx, dz, yaw2, !d.boat || floatTop === -Infinity);
    if (f < 0.999 && before > 0.5) this.impact(v, before, f);
    if (d.boat && floatTop > -Infinity) {
      // Float: bob toward the surface.
      v.vy = 0; v.y += (floatTop - v.y) * 0.3; v.onGround = true;
      const gy = this.groundAt(v, v.x, v.y, v.z, v.yaw); if (gy > v.y) v.y = gy;
    } else {
      const land = this.fall(v);
      if (land > 13) this.hurt(v, (land - 13) * 3 * d.mass, null, true);
    }
    // Looks: pitch from the ground under the axles, lean in turns, squat on throttle.
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), hl = d.box[1] * 0.8, hw = d.box[0] * 0.8;
    const hF = columnTop(w, v.x - s * hl, v.z - c * hl, v.y + 1.2), hB = columnTop(w, v.x + s * hl, v.z + c * hl, v.y + 1.2);
    const hR = columnTop(w, v.x + c * hw, v.z - s * hw, v.y + 1.2), hL = columnTop(w, v.x - c * hw, v.z + s * hw, v.y + 1.2);
    let pt = v.onGround ? Math.atan2(clamp(hF - v.y, -1, 0) - clamp(hB - v.y, -1, 0), hl * 2) : v.pitch * 0.95 - 0.01;
    let rl = v.onGround ? Math.atan2(clamp(hL - v.y, -1, 0) - clamp(hR - v.y, -1, 0), hw * 2) : v.roll * 0.95;
    if (d.bike) rl = clamp(-rate * Math.abs(v.v) * 0.05, -0.6, 0.6);
    else rl += clamp(rate * Math.abs(v.v) * 0.004, -0.06, 0.06);
    pt += clamp(-(inp.th * (v.v >= 0 ? 1 : -1)) * 0.02, -0.03, 0.03);
    if (d.boat && floatTop > -Infinity) { pt = clamp(v.v / d.vmax, 0, 1) * 0.12 + Math.sin(this.g.tickN * 0.15) * 0.015; rl = Math.sin(this.g.tickN * 0.11) * 0.02 + rl; }
    v.pitch += (pt - v.pitch) * 0.3;
    v.roll += (rl - v.roll) * 0.3;
  }

  simHeli(v, driven) {
    const d = v.def, inp = v.inp;
    v.rpm = clamp(v.rpm + (driven ? 0.5 : -0.25) * DT, 0, 1);
    const lift = v.rpm > 0.85;
    const fw = lift ? inp.th * d.vmax * (inp.th < 0 ? 0.5 : 1) : 0;
    const tvx = -Math.sin(v.yaw) * fw, tvz = -Math.cos(v.yaw) * fw;
    const k = Math.min(1, (lift ? 1.4 : 4) * DT);
    v.vx += (tvx - v.vx) * k; v.vz += (tvz - v.vz) * k;
    if (v.onGround && !lift) { v.vx *= 0.7; v.vz *= 0.7; }
    if (lift) {
      const tvy = inp.up ? d.climb : inp.dn ? -d.climb * 0.8 : 0;
      v.vy += (tvy - v.vy) * Math.min(1, 5 * DT);
    } else if (!v.onGround) v.vy = Math.max(-40, v.vy - GRAV * 0.7 * DT);
    if (lift || !v.onGround) v.yaw -= inp.st * 1.7 * DT * (lift ? 1 : 0.3);
    const before = Math.hypot(v.vx, v.vz);
    let moved = 1;
    if (this.hits(v, v.x + v.vx * DT, v.y, v.z, v.yaw)) { moved = 0; v.vx = -v.vx * 0.2; } else v.x += v.vx * DT;
    if (this.hits(v, v.x, v.y, v.z + v.vz * DT, v.yaw)) { moved = 0; v.vz = -v.vz * 0.2; } else v.z += v.vz * DT;
    if (!moved && before > 6) this.hurt(v, (before - 6) * 3, null, true);
    // Vertical.
    const gy = this.groundAt(v, v.x, v.y, v.z, v.yaw);
    const ny = v.y + v.vy * DT;
    if (v.vy > 0 && this.hits(v, v.x, ny, v.z, v.yaw)) v.vy = 0;
    else if (ny <= gy) { if (v.vy < -10) this.hurt(v, (-v.vy - 10) * 4, null, true); v.y = gy; v.vy = Math.max(0, v.vy); v.onGround = true; }
    else { v.y = ny; v.onGround = ny <= gy + 0.02; }
    if (gy > v.y) v.y = gy;
    // Nose dips going forward, banks into turns.
    const fwd = -(v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw));
    const side = v.vx * Math.cos(v.yaw) - v.vz * Math.sin(v.yaw);
    const pt = v.onGround ? 0 : clamp(-fwd / d.vmax * 0.28, -0.3, 0.3);
    const rl = v.onGround ? 0 : clamp(inp.st * 0.18 + side * 0.02, -0.35, 0.35);
    v.pitch += (pt - v.pitch) * 0.15; v.roll += (rl - v.roll) * 0.15;
    v.v = fwd;
  }

  simPlane(v, driven) {
    const d = v.def, inp = v.inp, w = this.g.world;
    v.thr = clamp((v.thr ?? 0) + (driven ? inp.th * 0.6 * DT : -0.5 * DT), 0, 1);
    v.rpm += ((driven ? 0.25 + 0.75 * v.thr : 0) - v.rpm) * 0.1;
    // Airspeed: thrust, drag, gravity along the climb, rolling friction and brakes.
    let acc = v.thr * d.thrust * (1 - (v.v / d.vmax) ** 2) - 0.6;
    if (!v.onGround) acc -= 12 * Math.sin(v.pitch);
    else if (inp.py < 0 || !driven) acc -= 6;
    v.v = clamp(v.v + acc * DT, 0, d.vmax * 1.15);
    if (v.onGround) {
      // Taxi: steer with A/D; rotate (pull up) once fast enough.
      v.yaw -= inp.px * 1.1 * DT * Math.min(1, v.v / 5);
      v.roll *= 0.7;
      if (v.v >= d.vr && inp.py > 0) v.pitch = Math.min(0.32, v.pitch + 0.7 * DT);
      else v.pitch *= 0.8;
    } else {
      v.roll = clamp(v.roll + inp.px * 2.0 * DT, -1.25, 1.25);
      if (!inp.px) v.roll *= 1 - 1.1 * DT;
      v.pitch = clamp(v.pitch + inp.py * 1.1 * DT - Math.abs(v.roll) * 0.25 * DT, -1.1, 1.1);
      if (!inp.py) v.pitch -= v.pitch * 0.5 * DT;   // eases back toward level flight
      if (v.v < d.vstall) v.pitch = Math.max(-1.1, v.pitch - (1 - v.v / d.vstall) * 1.6 * DT);   // stall: the nose drops
      v.yaw -= v.roll * 0.95 * DT * clamp(v.v / d.vr, 0.3, 1.3);
    }
    const hs = Math.cos(v.pitch) * v.v;
    let vy = Math.sin(v.pitch) * v.v;
    if (!v.onGround && v.v < d.vstall) vy -= (d.vstall - v.v) * 0.9;
    if (v.onGround && !(v.pitch > 0.05 && v.v >= d.vr)) vy = 0;
    const dx = -Math.sin(v.yaw) * hs * DT, dz = -Math.cos(v.yaw) * hs * DT;
    const before = v.v;
    if (v.onGround) {
      const f = this.moveFlat(v, dx, dz, v.yaw, true);
      if (f < 0.999 && before > 1) { this.impact(v, before, f); v.v *= f; }
      if (vy > 0) { v.onGround = false; v.vy = vy; v.y += vy * DT; }
      else { const land = this.fall(v); if (land > 12) this.hurt(v, (land - 12) * 4, null, true); }
    } else {
      const ny = v.y + vy * DT;
      if (this.hits(v, v.x + dx, ny, v.z + dz, v.yaw)) {
        // Flew into something.
        if (before > 9) this.hurt(v, before * 2.6, null, true);
        v.v *= 0.1; v.vy = 0;
      } else { v.x += dx; v.z += dz; }
      const gy = this.groundAt(v, v.x, v.y, v.z, v.yaw);
      if (ny <= gy) {
        const bad = vy < -7.5 || Math.abs(v.roll) > 0.45 || v.pitch < -0.25;
        if (bad) this.hurt(v, Math.max(0, -vy - 4) * 4 + Math.abs(v.roll) * 30 + Math.max(0, -v.pitch) * 40 + v.v * 0.6, null, true);
        else this.g.fxAll({ k: 'sound', name: 'land', at: { x: v.x, y: v.y, z: v.z }, r: 20 });
        v.y = gy; v.onGround = true; v.vy = 0; v.roll *= 0.3;
      } else { v.y = ny; v.vy = vy; }
    }
  }

  // Lost speed against a wall.
  impact(v, before, frac) {
    const after = before * frac;
    const lost = before - after;
    const o = this.bumped;
    this.bumped = null;
    if (o && this.list.has(o.id) && lost > 1) {
      // Rear-ended / T-boned: the other one gets shoved along and dented too.
      const k = v.def.mass / (v.def.mass + o.def.mass);
      const fx = -Math.sin(v.yaw) * Math.sign(v.v || 1), fz = -Math.cos(v.yaw) * Math.sign(v.v || 1);
      if (o.def.type === 'wheel' || o.def.type === 'plane') o.v += (fx * -Math.sin(o.yaw) + fz * -Math.cos(o.yaw)) * lost * k;
      else { o.vx += fx * lost * k; o.vz += fz * lost * k; }
      if (lost > 9) this.hurt(o, (lost - 9) * 2.4 * k, this.driverOf(v) ?? null, true);
    }
    v.v *= frac > 0.5 ? frac : -0.15;
    if (lost > 9 && v.hitT <= 0) {
      v.hitT = 8;
      this.hurt(v, (lost - 9) * 2.4 * Math.sqrt(v.def.mass), null, true);
      this.g.fxAll({ k: 'sound', name: 'impact', at: { x: v.x, y: v.y, z: v.z }, r: 30 });
      this.g.fxAll({ k: 'burst', x: v.x - Math.sin(v.yaw) * v.def.box[1], y: v.y + 0.8, z: v.z - Math.cos(v.yaw) * v.def.box[1], rgb: [255, 210, 120], n: 10, o: { spread: 0.4, speed: 3 } });
      // Riders feel big crashes.
      if (lost > 16) for (const id of v.seats) { const a = id && this.g.actors.get(id); if (a) this.g.damage(a, (lost - 16) * 0.5, 'crash'); }
    }
  }

  // Shove (and at speed, hurt) anyone the vehicle drives into.
  pushActors(v, drv) {
    const g = this.g, d = v.def, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const speed = Math.hypot(v.vx, v.vz) || Math.abs(v.v);
    const reach = Math.hypot(d.box[0], d.box[1]) + 1.2;
    for (const a of g.actors.values()) {
      if (!a.alive || a.spectator || v.seats.includes(a.id)) continue;
      const p = a.body.pos, dx = p.x - v.x, dz = p.z - v.z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || p.y > v.y + d.box[2] || p.y + a.body.h < v.y) continue;
      const lx = dx * c - dz * s, lz = dx * s + dz * c, r = a.body.hw + 0.15;
      if (Math.abs(lx) > d.box[0] + r || Math.abs(lz) > d.box[1] + r) continue;
      if (this.seatOf(a)) continue;
      if ((a.data.vehHit ?? 0) > g.tickN) continue;
      a.data.vehHit = g.tickN + 8;
      // Push out along the travel direction and sideways.
      const dirx = d.type === 'heli' ? v.vx / (speed || 1) : -Math.sin(v.yaw) * Math.sign(v.v || 1);
      const dirz = d.type === 'heli' ? v.vz / (speed || 1) : -Math.cos(v.yaw) * Math.sign(v.v || 1);
      const side = Math.sign(lx || 1);
      const ox = dirx + c * side * 0.6, oz = dirz - s * side * 0.6, ol = Math.hypot(ox, oz) || 1;
      g.knock(a, ox / ol, oz / ol, Math.min(1.8, 0.3 + speed * 0.06 * Math.sqrt(d.mass)), Math.min(0.4, speed * 0.015));
      if (speed > 6) {
        const dmg = (speed - 5) * 1.1 * Math.sqrt(d.mass);
        const hurtOk = !drv || !a.human || !drv.human || g.isEnemy(drv, a) || a.mob;
        if (hurtOk) g.damage(a, dmg, 'vehicle', drv ?? null);
        g.fxAll({ k: 'burst', x: p.x, y: p.y + 1, z: p.z, rgb: [255, 90, 90], n: 10, o: { spread: 0.3, speed: 3 } });
        g.fxAll({ k: 'sound', name: 'impact', at: { x: p.x, y: p.y, z: p.z }, r: 24 });
        if (d.type === 'wheel') v.v *= a.def?.boss ? 0.4 : 0.9;
        this.hurt(v, a.def?.boss ? speed : speed * 0.15, null);
      }
    }
  }

  // Vehicles don't drive through each other: corners poking into another
  // vehicle's box push the two apart and trade some speed (and a dent at speed).
  bumpVehicles() {
    const L = [...this.list.values()];
    if (L.length < 2) return;
    for (let i = 0; i < L.length; i++) for (let j = 0; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (i === j || a.dead || b.dead) continue;
      const dx = a.x - b.x, dz = a.z - b.z, reach = Math.hypot(a.def.box[0], a.def.box[1]) + Math.hypot(b.def.box[0], b.def.box[1]);
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || a.y > b.y + b.def.box[2] || b.y > a.y + a.def.box[2]) continue;
      if (!boxesTouch(a, b) && !boxesTouch(b, a)) continue;
      const d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
      const va = { x: -Math.sin(a.yaw) * a.v + a.vx, z: -Math.cos(a.yaw) * a.v + a.vz }, vb = { x: -Math.sin(b.yaw) * b.v + b.vx, z: -Math.cos(b.yaw) * b.v + b.vz };
      const closing = (vb.x - va.x) * nx + (vb.z - va.z) * nz;
      // Push a out (b moves in its own turn); the lighter one gives way more.
      const share = b.def.mass / (a.def.mass + b.def.mass);
      const px = nx * 0.12 * share * 2, pz = nz * 0.12 * share * 2;
      if (!this.hits(a, a.x + px, a.y, a.z + pz, a.yaw)) { a.x += px; a.z += pz; }
      if (closing > 0) {
        if (a.def.type === 'wheel' || a.def.type === 'plane') a.v *= 1 - 0.6 * share;
        else { a.vx += nx * closing * share; a.vz += nz * closing * share; }
        if (closing > 8 && (a.hitT ?? 0) <= 0) {
          a.hitT = 8;
          this.hurt(a, (closing - 6) * 1.6 * share, this.driverOf(b) ?? null, true);
          this.g.fxAll({ k: 'sound', name: 'impact', at: { x: a.x, y: a.y, z: a.z }, r: 30 });
          this.g.fxAll({ k: 'burst', x: (a.x + b.x) / 2, y: a.y + 0.8, z: (a.z + b.z) / 2, rgb: [255, 210, 120], n: 8, o: { spread: 0.4, speed: 3 } });
        }
      }
    }
  }

  // ---------------------------------------------------------- damage (host)

  hurt(v, n, by, crash = false) {
    if (v.dead || n <= 0 || this.g.role === 'client') return;
    if (this.g.state !== 'playing' && !crash) return;
    v.hp -= n;
    if (by) v.lastBy = by;
    if (v.hp <= 0) this.destroy(v, by ?? v.lastBy ?? null);
  }

  destroy(v, by, quiet = false) {
    const g = this.g;
    if (v.dead) return;
    v.dead = true;
    const riders = v.seats.map((id) => id && g.actors.get(id)).filter(Boolean);
    const at = { x: v.x, y: v.y, z: v.z };
    this.remove(v, !quiet);
    if (!quiet) {
      g.fxAll({ k: 'vboom', id: v.id, x: at.x, y: at.y, z: at.z });
      // The blast hurts riders and anyone close.
      for (const a of g.actors.values()) {
        if (!a.alive || a.spectator) continue;
        const dd = Math.hypot(a.body.pos.x - at.x, a.body.pos.y - at.y, a.body.pos.z - at.z);
        if (dd > 5 && !riders.includes(a)) continue;
        const dmg = riders.includes(a) ? 8 : Math.max(0, 9 * (1 - dd / 5));
        if (dmg > 0) g.damage(a, dmg, 'explosion', by && by !== a ? by : null);
        const l = dd || 1;
        g.knock(a, (a.body.pos.x - at.x) / l, (a.body.pos.z - at.z) / l, 0.9, 0.3);
      }
    } else g.fxAll({ k: 'vboom', id: v.id, x: at.x, y: at.y, z: at.z });
    if (v.home || v.scatter) (this.respawns ??= []).push({ at: g.tickN + 60 * TPS, kind: v.kind, home: v.home });
  }

  // Guns (runtime fireGun calls this on the host for every shot).
  onShot(a, eye, yaw, pitch, it) {
    if (!this.list.size || !it) return;
    const dir = { x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
    const range = it.range ?? 40;
    const block = this.g.shotRay(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, range);
    const maxD = block ? block.dist : range;
    const mine = this.seatOf(a)?.v;
    let best = null, bd = maxD;
    for (const v of this.list.values()) {
      if (v === mine) continue;
      const t = rayBox(v, eye, dir, bd);
      if (t != null && t < bd) { bd = t; best = v; }
    }
    if (!best) return;
    // Bullets hit the bodywork first; the occupants are mostly safe behind it.
    this.hurt(best, (it.damage ?? 4) * (it.pellets ?? 1) * 0.6, a);
    this.g.fxAll({ k: 'burst', x: eye.x + dir.x * bd, y: eye.y + dir.y * bd, z: eye.z + dir.z * bd, rgb: [255, 220, 140], n: 4, o: { spread: 0.1, speed: 2 } });
  }

  // Explosions (mobs.js explode calls this).
  onBlast(x, y, z, power, by) {
    const R = power * 2.4;
    for (const v of [...this.list.values()]) {
      const dd = Math.hypot(v.x - x, v.y + 1 - y, v.z - z);
      if (dd > R) continue;
      this.hurt(v, power * 14 * (1 - dd / R), by ?? null);
      if (!v.dead) { v.vy += 6 * (1 - dd / R); v.onGround = false; }
    }
  }

  // ---------------------------------------------------------- keys (spawning)

  useKey(a, it) {
    const g = this.g;
    if (a !== g.me || this.mySeat) return a !== g.me;
    const kind = it.vehicle, def = VEHICLES[kind];
    if (!def) return false;
    if ((this.useT ?? 0) > g.tickN) return true;
    this.useT = g.tickN + 10;
    // Where: on the block you aim at, else a few blocks ahead on the ground.
    const me = g.me, t = g.target;
    const yaw = me.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const ahead = def.box[1] + 1.5;
    let x, y, z;
    if (t && Math.hypot(t.x + 0.5 - me.body.pos.x, t.z + 0.5 - me.body.pos.z) > 1.5) { x = t.x + 0.5; z = t.z + 0.5; y = t.y + 1; }
    else { x = me.body.pos.x + fx * ahead; z = me.body.pos.z + fz * ahead; y = columnTop(g.world, x, z, me.body.pos.y + 2); if (y === -Infinity) y = me.body.pos.y; }
    if (Math.hypot(x - me.body.pos.x, z - me.body.pos.z) < def.box[0] + 0.8) { x += fx * (def.box[1] + 0.8); z += fz * (def.box[1] + 0.8); }
    const probe = { def, x, y, z, yaw };
    let ok = false;
    for (let dy = 0; dy <= 2 && !ok; dy++) if (!this.hits(probe, x, y + dy, z, yaw)) { y += dy; ok = true; }
    if (!ok) { g.hud?.showAction?.(`Not enough room for a <b>${esc(def.name.toLowerCase())}</b> here`, 2); play('deny'); return true; }
    if (def.boat && waterTop(g.world, x, z, y + 1) === -Infinity && !g.rules.infiniteBlocks) { g.hud?.showAction?.('Boats go on <b>water</b>', 2); play('deny'); return true; }
    if (!g.rules.infiniteBlocks) { me.inv.removeAt(me.inv.selected, 1); me.inv.touch(); }
    this.request({ op: 'spawn', k: kind, x: +x.toFixed(2), y: +(y + 0.01).toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(3) });
    play('place');
    return true;
  }

  // ---------------------------------------------------------- open worlds (Raid)
  // Keep a few vehicles parked around every player; far, empty ones are taken
  // away and new ones appear elsewhere (a minute after one is wrecked).

  enableScatter(o = {}) {
    this.scatter = { per: 5, near: 170, far: 360, min: 45, max: 150, next: 40, ...o };
  }

  scatterTick() {
    const S = this.scatter, g = this.g;
    if (!S || g.state !== 'playing' || --S.next > 0) return;
    S.next = 60;
    const humans = [...g.actors.values()].filter((a) => a.human && a.alive && !a.spectator);
    if (!humans.length) return;
    // Take away far, empty scatter vehicles.
    for (const v of [...this.list.values()]) {
      if (!v.scatter || v.seats.some(Boolean)) continue;
      if (humans.every((h) => Math.hypot(h.body.pos.x - v.x, h.body.pos.z - v.z) > S.far)) this.remove(v);
    }
    if (this.respawns?.length) this.respawns = this.respawns.filter((r) => r.at > g.tickN);
    const blocked = (this.respawns?.length ?? 0) > 2;
    if (blocked) return;
    for (const h of humans) {
      let n = 0;
      for (const v of this.list.values()) if (Math.hypot(h.body.pos.x - v.x, h.body.pos.z - v.z) < S.near) n++;
      if (n >= S.per) continue;
      const r = Math.random();
      const kind = r < 0.27 ? 'car' : r < 0.42 ? 'pickup' : r < 0.54 ? 'offroader' : r < 0.64 ? 'van' : r < 0.73 ? 'motorbike' : r < 0.8 ? 'supercar' : r < 0.86 ? 'truck' : r < 0.94 ? 'heli' : 'plane';
      const spot = this.findSpot(kind, h.body.pos, S);
      if (spot) this.spawn(kind, spot.x, spot.y, spot.z, spot.yaw, { scatter: true });
      break;   // one per pass: finding a spot can generate a few columns
    }
  }

  // A flat, dry spot with room, near the player; villages and paths preferred.
  findSpot(kind, near, S) {
    const g = this.g, w = g.world, def = VEHICLES[kind];
    const air = def.type !== 'wheel';
    const pad = air ? (def.type === 'plane' ? 6 : 4) : 1;
    let best = null, bs = -1;
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2, r = S.min + Math.random() * (S.max - S.min);
      const x = Math.floor(near.x + Math.cos(ang) * r) + 0.5, z = Math.floor(near.z + Math.sin(ang) * r) + 0.5;
      if (w.hasColumn && !w.hasColumn(Math.floor(x) >> 4, Math.floor(z) >> 4)) continue;
      const y = w.surface(Math.floor(x), Math.floor(z));
      if (y <= 0) continue;
      const below = BLOCKS[w.get(Math.floor(x), y - 1, Math.floor(z))];
      if (!below || below.liquid || /leaf|leaves/i.test(below.name ?? '')) continue;
      if (BLOCKS[w.get(Math.floor(x), y, Math.floor(z))]?.liquid || BLOCKS[w.get(Math.floor(x), y + 1, Math.floor(z))]?.liquid) continue;   // under water
      // Flat enough over the footprint (plus a margin for aircraft).
      let flat = true;
      const ext = Math.max(def.box[0], def.box[1]) + pad;
      for (let dz = -ext; dz <= ext && flat; dz += 1.5) for (let dx = -ext; dx <= ext && flat; dx += 1.5) {
        const yy = w.surface(Math.floor(x + dx), Math.floor(z + dz));
        if (Math.abs(yy - y) > 1 || BLOCKS[w.get(Math.floor(x + dx), yy - 1, Math.floor(z + dz))]?.liquid || BLOCKS[w.get(Math.floor(x + dx), yy, Math.floor(z + dz))]?.liquid) flat = false;
      }
      if (!flat) continue;
      const yaw = Math.floor(Math.random() * 4) * Math.PI / 2;
      if (this.hits({ def }, x, y, z, yaw)) continue;
      // Roads, paths and buildings close by score higher.
      let score = Math.random();
      for (let k = 0; k < 14; k++) {
        const bx = Math.floor(x + (Math.random() - 0.5) * 16), bz = Math.floor(z + (Math.random() - 0.5) * 16);
        const by = w.surface(bx, bz);
        const nm = BLOCKS[w.get(bx, by - 1, bz)]?.name ?? '';
        if (/path|road|cobble|brick|plank|gravel|concrete|stone tiles/i.test(nm)) score += 1;
      }
      if (score > bs) { bs = score; best = { x, y: y + 0.01, z, yaw }; }
    }
    return best;
  }

  // ---------------------------------------------------------- bots
  // A bot in the driver's seat heads for a.data.vehDest; backs up when stuck,
  // gets out when there or hopelessly stuck.
  botDrive(v, a) {
    const dest = a.data.vehDest, g = this.g;
    if (!dest || v.def.type !== 'wheel') { v.inp = { th: 0, st: 0, hb: true, up: false, dn: false, px: 0, py: 0 }; return; }
    const dx = dest.x - v.x, dz = dest.z - v.z, dist = Math.hypot(dx, dz);
    if (dist < 10 || (v.stuckN ?? 0) > 3) { a.data.vehDest = null; v.stuckN = 0; this.exit(a); return; }
    const want = Math.atan2(-dx, -dz);
    const err = wrap(want - v.yaw);
    if ((v.reverseT ?? 0) > 0) { v.reverseT--; v.inp = { th: -1, st: err > 0 ? 1 : -1, hb: false, up: false, dn: false, px: 0, py: 0 }; return; }
    let th = Math.abs(err) > 1.4 ? 0.45 : dist < 25 ? 0.55 : 0.8, st = clamp(-err * 2, -1, 1);
    // Something in the way a few blocks ahead (a tree, a wall): ease off and steer round it.
    if (g.tickN % 4 === 0 || v.avoid) {
      const look = (yaw, d) => this.hits(v, v.x - Math.sin(yaw) * d, v.y + 1, v.z - Math.cos(yaw) * d, yaw);
      const ahead = 2 + Math.abs(v.v) * 0.35;
      if (look(v.yaw, ahead) && this.hits(v, v.x - Math.sin(v.yaw) * ahead, v.y, v.z - Math.cos(v.yaw) * ahead, v.yaw)) {
        v.avoid = !look(v.yaw - 0.7, ahead) ? 1 : !look(v.yaw + 0.7, ahead) ? -1 : (v.avoid || 1);
      } else v.avoid = 0;
    }
    if (v.avoid) { st = v.avoid; th = Math.min(th, 0.4); }
    v.inp = { th, st, hb: false, up: false, dn: false, px: 0, py: 0 };
    if (Math.abs(v.v) < 1) { if (++v.stuck > 25) { v.stuck = 0; v.reverseT = 22; v.stuckN = (v.stuckN ?? 0) + 1; } } else v.stuck = 0;
  }

  // ---------------------------------------------------------- drawing

  frame(dt) {
    const g = this.g;
    const alpha = clamp(g.acc * TPS, 0, 1);
    const host = g.role !== 'client';
    const renderAt = performance.now() - 110;
    for (const v of this.list.values()) {
      if (!v.model) { v.model = buildVehicleModel(v.kind, v.paint); g.scene.add(v.model.root); }
      let s;
      if (host) {
        const p = v.prev ?? v;
        const L = (a, b) => a + (b - a) * alpha;
        s = { x: L(p.x, v.x), y: L(p.y, v.y + v.lift), z: L(p.z, v.z), yaw: p.yaw + wrap(v.yaw - p.yaw) * alpha, pitch: L(p.pitch, v.pitch), roll: L(p.roll, v.roll), sp: v.v, steer: v.steer, rpm: v.rpm };
      } else s = this.interp(v, renderAt);
      v.r = s;
      if (!host) { v.x = s.x; v.y = s.y; v.z = s.z; v.yaw = s.yaw; v.pitch = s.pitch; v.roll = s.roll; v.v = s.sp; v.steer = s.steer; v.rpm = s.rpm; }
      const m = v.model;
      m.root.position.set(s.x, s.y, s.z);
      m.root.rotation.y = s.yaw;
      m.body.rotation.set(s.pitch, 0, -s.roll);
      v.spin += (s.sp * dt);
      for (const w of m.wheels) { w.obj.rotation.x = -v.spin / w.r; if (w.steer) w.steer.rotation.y = s.steer; }
      v.rot += dt * (v.def.type === 'wheel' ? 1 : s.rpm) * 32;
      for (const r of m.rotors) r.obj.rotation[r.axis] = v.rot * r.rate;
      m.setBrake(v.def.type === 'wheel' && (v.seats[0] != null) && Math.abs(s.sp) > 0.5 && (Math.sign(s.sp) !== Math.sign(v.inp?.th || s.sp) || v.inp?.hb));
      // Damage smoke and fire.
      if (v.hp < v.def.hp * 0.45 && (v.smokeT -= dt) <= 0) {
        v.smokeT = v.hp < v.def.hp * 0.2 ? 0.05 : 0.15;
        const front = localToWorld(s, 0, v.def.box[2] * 0.7, -v.def.box[1] * 0.6);
        g.particles?.burst(front.x, front.y, front.z, v.hp < v.def.hp * 0.2 ? [255, 120, 40] : [70, 70, 74], 2, { spread: 0.2, speed: 0.8, gravity: -3, size: 0.32, life: [0.5, 1.1] });
      }
    }
    this.drawRiders();
    this.camera(dt, alpha);
    this.hud(dt);
    this.updateDebris(dt);
    this.sound();
  }

  interp(v, at) {
    const S = v.snaps;
    if (!S.length) return { x: v.x, y: v.y, z: v.z, yaw: v.yaw, pitch: v.pitch, roll: v.roll, sp: v.v, steer: v.steer, rpm: v.rpm };
    let a = S[0], b = S[0];
    for (let i = S.length - 1; i >= 0; i--) if (S[i].t <= at) { a = S[i]; b = S[i + 1] ?? S[i]; break; }
    const k = b === a ? 0 : clamp((at - a.t) / (b.t - a.t), 0, 1);
    const L = (p, q) => p + (q - p) * k;
    return { x: L(a.x, b.x), y: L(a.y, b.y), z: L(a.z, b.z), yaw: a.yaw + wrap(b.yaw - a.yaw) * k, pitch: L(a.pitch, b.pitch), roll: L(a.roll, b.roll), sp: L(a.sp, b.sp), steer: L(a.steer, b.steer), rpm: L(a.rpm, b.rpm) };
  }

  // Everyone in a seat is drawn sitting there, turned with the vehicle.
  drawRiders() {
    const g = this.g, drawn = new Set();
    for (const v of this.list.values()) {
      if (!v.r) continue;
      for (let i = 0; i < v.seats.length; i++) {
        const id = v.seats[i];
        if (!id) continue;
        const view = g.views.get(id), a = g.actors.get(id);
        if (!view?.group || !a) continue;
        const st = v.def.seats[i];
        const p = localToWorld(v.r, st.x, st.y, st.z);
        view.group.position.set(p.x, p.y, p.z);
        view.group.rotation.order = 'YXZ';
        view.group.rotation.set(v.r.pitch, v.r.yaw + st.yaw, -v.r.roll);
        view.group.scale.setScalar(RIDER_SCALE);   // a touch smaller so heads clear the roofs
        const m = view.model;
        if (m?.armR) {
          applyEmotePose(m, 'sit', 0, 1);
          m.head.rotation.y = clamp(wrap(a.yaw - v.r.yaw - st.yaw), -1.2, 1.2);
          if (i === 0) { m.armR.rotation.x = m.armL.rotation.x = 1.25; m.armR.rotation.z = 0.15; m.armL.rotation.z = -0.15; }
          if (v.def.bike) { m.legR.rotation.z = 0.35; m.legL.rotation.z = -0.35; m.legR.rotation.x = m.legL.rotation.x = 0.9; }
          if (m.root) { m.root.rotation.x = 0; m.root.rotation.z = 0; m.root.position.y = 0; }
        }
        drawn.add(id);
      }
    }
    for (const id of this.ridersDrawn) if (!drawn.has(id)) { const view = g.views.get(id); if (view?.group) { view.group.rotation.set(0, view.group.rotation.y, 0); view.group.scale.setScalar(1); } }
    this.ridersDrawn = drawn;
  }

  // Third-person chase camera (or a seat view on V); follows the vehicle's turns.
  camera(dt, alpha) {
    const g = this.g, seat = this.mySeat;
    if (!seat || !g.me.alive) return;
    const v = seat.v, s = v.r;
    if (!s) return;
    const me = g.me, cam = g.renderer.camera, d = v.def;
    // The view turns with the vehicle; the mouse orbits on top.
    const dyaw = wrap(s.yaw - (this.lastYaw ?? s.yaw));
    this.lastYaw = s.yaw;
    if (d.type === 'plane' && seat.i === 0) {
      // Mouse flies the plane: it moves the stick, the view stays behind.
      const mm = g.input.mouse;
      if (g.input.locked && !g.ui) { this.stick.px = clamp(this.stick.px + mm.dx * 0.01, -1, 1); this.stick.py = clamp(this.stick.py - mm.dy * 0.01, -1, 1); }
      me.yaw = s.yaw; me.pitch = 0.12 - s.pitch * 0.5;
    } else {
      me.yaw += dyaw;
      // Drift back behind the car while driving and the mouse is still.
      if (seat.i === 0 && d.type === 'wheel' && Math.abs(s.sp) > 3 && !g.input.mouse.dx) me.yaw += wrap(s.yaw - me.yaw) * Math.min(1, dt * 0.8);
    }
    g.renderer.showHand = !(seat.i === 0);
    if (g.cam === 0) {
      // Seat view: eyes where the head is.
      const st = d.seats[seat.i];
      const e = localToWorld(s, st.x, st.y + 0.92, st.z - 0.1);
      cam.position.set(e.x, e.y, e.z);
      return;
    }
    const [dist, h] = d.cam;
    const pitch = clamp(me.pitch, -0.35, 1.2);
    const tgt = new THREE.Vector3(s.x, s.y + d.box[2] * 0.7, s.z);
    const back = new THREE.Vector3(Math.sin(me.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(me.yaw) * Math.cos(pitch));
    let want = dist;
    // Pull in so blocks never get between us and the vehicle.
    for (let t = 1.5; t <= dist; t += 0.35) {
      if (solid(g.world, tgt.x + back.x * t, tgt.y + back.y * t + h * (t / dist), tgt.z + back.z * t)) { want = Math.max(1.5, t - 0.5); break; }
    }
    this.camDist = this.camDist == null ? want : this.camDist + (want - this.camDist) * Math.min(1, dt * (want < this.camDist ? 20 : 3));
    const k = this.camDist;
    const pos = new THREE.Vector3(tgt.x + back.x * k, tgt.y + back.y * k + h * (k / dist), tgt.z + back.z * k);
    cam.position.copy(pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(tgt.x, tgt.y + h * 0.35, tgt.z);
  }

  // Prompts under the crosshair and the driving panel.
  hud(dt) {
    const g = this.g;
    if ((this.hintT = (this.hintT ?? 0) + 1) % 4 === 0) {
      let txt = '';
      if (!this.mySeat && g.me.alive && !g.me.spectator && !g.ui && g.state !== 'ended') {
        const v = this.aimed() ?? this.nearest(1.1);   // only when you look at it (or are right against it)
        if (v) {
          const free = v.seats.indexOf(null);
          txt = free < 0 ? `${v.def.name} is full` : free === 0 ? `Drive ${v.def.name}` : `Ride in ${v.def.name}`;
          if (free >= 0) txt = `<kbd>E</kbd> ${esc(txt)}`;
          else txt = esc(txt);
        }
      }
      if (txt !== this.lastHint) {
        this.lastHint = txt;
        let el = document.getElementById('veh-hint');
        if (!el) { el = document.createElement('div'); el.id = 'veh-hint'; document.body.appendChild(el); }
        el.innerHTML = txt;
        el.classList.toggle('on', !!txt);
      }
    }
    const seat = this.mySeat;
    let el = document.getElementById('veh-hud');
    if (!seat) { if (el?.classList.contains('on')) el.classList.remove('on'); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'veh-hud';
      el.innerHTML = '<div class="vh-name"></div><div class="vh-speed"><b>0</b><small>km/h</small></div><div class="vh-bar"><i></i></div><div class="vh-extra"></div>';
      document.body.appendChild(el);
    }
    el.classList.add('on');
    const v = seat.v, d = v.def;
    const kmh = Math.round(Math.abs(d.type === 'heli' ? Math.hypot(v.vx, v.vz) || v.v : v.v) * 3.6);
    if ((this.hudT = (this.hudT ?? 0) + 1) % 3 === 0) {
      el.querySelector('.vh-name').textContent = d.name + (seat.i ? ' · passenger' : '');
      el.querySelector('.vh-speed b').textContent = String(kmh);
      const f = clamp(v.hp / d.hp, 0, 1);
      const bar = el.querySelector('.vh-bar i');
      bar.style.width = `${f * 100}%`;
      bar.style.background = f > 0.5 ? '#5ee06a' : f > 0.2 ? '#ffd23f' : '#ff4b4b';
      let extra = '';
      if (d.type === 'heli' || d.type === 'plane') {
        const gy = columnTop(g.world, v.x, v.z, v.y);
        extra = `ALT ${Math.max(0, Math.round(v.y - (gy === -Infinity ? 0 : gy)))}`;
        if (d.type === 'plane') extra += ` · THR ${Math.round((v.thr ?? 0) * 100)}%${!v.onGround && v.v < d.vstall + 2 ? ' · <b class="warn">STALL</b>' : v.onGround && v.v > d.vr - 3 ? ' · <b>PULL UP (S)</b>' : ''}`;
        if (d.type === 'heli' && v.rpm < 0.85) extra += ' · <b>ROTOR SPIN-UP</b>';
      }
      el.querySelector('.vh-extra').innerHTML = extra;
    }
  }

  // Engine hum for the vehicle I'm in; pitch follows speed (and throttle).
  sound() {
    const seat = this.mySeat;
    if (!seat) { if (this.hum) { this.hum.stop(); this.hum = null; } return; }
    const v = seat.v, d = v.def;
    if (!this.hum) this.hum = engineHum(d.type === 'heli' ? 'heli' : d.type === 'plane' ? 'plane' : d.mass > 2 ? 'truck' : d.bike ? 'bike' : d.boat ? 'boat' : 'car');
    const f = d.type === 'heli' ? v.rpm * (0.8 + 0.2 * Math.min(1, Math.hypot(v.vx, v.vz) / d.vmax)) : d.type === 'plane' ? v.rpm : Math.min(1.2, Math.abs(v.v) / d.vmax);
    this.hum?.set(f, v.seats[0] ? 1 : 0.4);
  }

  // Breaking apart: chunks of bodywork fly off, bounce and fade (every machine).
  debris(v) {
    const g = this.g, s = v.r ?? v;
    this.chunks ??= [];
    const geo = (this.debrisGeo ??= new THREE.BoxGeometry(1, 1, 1));
    const paint = new THREE.MeshLambertMaterial({ color: v.paint }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2624 });
    const n = Math.min(18, 8 + Math.round(v.def.box[1] * 2));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, i % 3 === 0 ? dark : paint);
      const sz = 0.25 + Math.random() * 0.6;
      m.scale.set(sz * (0.6 + Math.random()), sz * 0.5, sz * (0.6 + Math.random()));
      const p = localToWorld(s, (Math.random() - 0.5) * v.def.box[0] * 2, Math.random() * v.def.box[2], (Math.random() - 0.5) * v.def.box[1] * 2);
      m.position.set(p.x, p.y, p.z);
      g.scene.add(m);
      this.chunks.push({ m, vx: (Math.random() - 0.5) * 12, vy: 4 + Math.random() * 9, vz: (Math.random() - 0.5) * 12, rx: (Math.random() - 0.5) * 12, rz: (Math.random() - 0.5) * 12, life: 3 + Math.random() * 2 });
    }
    // A burnt shell stays a moment.
    const shell = buildVehicleModel(v.kind, 0x333333);
    shell.char();
    shell.root.position.set(s.x, s.y, s.z); shell.root.rotation.y = s.yaw;
    for (const w of shell.wheels) w.obj.visible = Math.random() < 0.5;
    for (const r of shell.rotors) r.obj.visible = false;
    g.scene.add(shell.root);
    this.chunks.push({ shell, life: 6, smokeT: 0 });
  }

  updateDebris(dt) {
    if (!this.chunks?.length) return;
    const g = this.g;
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      c.life -= dt;
      if (c.shell) {
        if ((c.smokeT -= dt) <= 0) { c.smokeT = 0.12; const p = c.shell.root.position; g.particles?.burst(p.x, p.y + 1.2, p.z, [50, 50, 54], 2, { spread: 0.5, speed: 1, gravity: -3, size: 0.45, life: [0.8, 1.6] }); }
        if (c.life < 1) c.shell.root.position.y -= dt * 1.5;
        if (c.life <= 0) { c.shell.dispose(); this.chunks.splice(i, 1); }
        continue;
      }
      const m = c.m;
      c.vy -= 25 * dt;
      m.position.x += c.vx * dt; m.position.y += c.vy * dt; m.position.z += c.vz * dt;
      m.rotation.x += c.rx * dt; m.rotation.z += c.rz * dt;
      if (solid(g.world, m.position.x, m.position.y - 0.1, m.position.z)) { m.position.y = Math.floor(m.position.y - 0.1) + 1.1; c.vy = Math.abs(c.vy) * 0.3; c.vx *= 0.6; c.vz *= 0.6; c.rx *= 0.5; c.rz *= 0.5; }
      if (c.life < 0.6) m.scale.multiplyScalar(0.92);
      if (c.life <= 0) { g.scene.remove(m); this.chunks.splice(i, 1); }
    }
  }
}

// ------------------------------------------------------------ helpers

// Off-road ground (slower unless the vehicle is built for it).
const SOFT = new Set(['TURF', 'LOAM', 'SAND', 'SNOW', 'MUD', 'MOSS', 'GRAVEL', 'RED_SAND', 'PODZOL'].map((k) => B[k]).filter((x) => x != null));

function solid(w, x, y, z) {
  const b = BLOCKS[w.get(Math.floor(x), Math.floor(y), Math.floor(z))];
  return !!(b && b.solid);
}

// Top of the highest solid block at or below fromY (looks 5 blocks down).
function columnTop(w, x, z, fromY) {
  const bx = Math.floor(x), bz = Math.floor(z);
  for (let y = Math.floor(fromY); y >= Math.floor(fromY) - 5; y--) { const b = BLOCKS[w.get(bx, y, bz)]; if (b && b.solid) return y + 1; }
  return -Infinity;
}

// Top of the water column under (x, z), or -Infinity.
function waterTop(w, x, z, fromY) {
  const bx = Math.floor(x), bz = Math.floor(z);
  for (let y = Math.floor(fromY); y >= Math.floor(fromY) - 4; y--) {
    const b = BLOCKS[w.get(bx, y, bz)];
    if (b?.liquid && !b.damage) return y + 1 - 0.1;
    if (b?.solid) return -Infinity;
  }
  return -Infinity;
}

// Vehicle-local point (front = -z) to world, with pitch and roll.
function localToWorld(s, lx, ly, lz) {
  const cp = Math.cos(s.pitch ?? 0), sp = Math.sin(s.pitch ?? 0), cr = Math.cos(-(s.roll ?? 0)), sr = Math.sin(-(s.roll ?? 0));
  // Roll about z, then pitch about x, then yaw about y (matches the model's YXZ body).
  let x = lx * cr - ly * sr, y = lx * sr + ly * cr, z = lz;
  const y2 = y * cp - z * sp, z2 = y * sp + z * cp;
  y = y2; z = z2;
  const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
  return { x: s.x + x * c + z * sn, y: s.y + y, z: s.z - x * sn + z * c };
}

// Does any corner / side midpoint of a's footprint lie inside b's? (a: { def, x, z, yaw })
function boxesTouch(a, b) {
  const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
  const [hw, hl] = a.def.box, [bw, bl] = b.def.box;
  for (const [lx, lz] of [[hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl], [0, -hl], [0, hl], [hw, 0], [-hw, 0]]) {
    const wx = a.x + lx * ca + lz * sa - b.x, wz = a.z - lx * sa + lz * ca - b.z;
    if (Math.abs(wx * cb - wz * sb) < bw && Math.abs(wx * sb + wz * cb) < bl) return true;
  }
  return false;
}

// Ray (origin e, unit dir d) against the vehicle's box; distance or null.
function rayBox(v, e, d, maxD) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  const ox = e.x - v.x, oz = e.z - v.z;
  const lx = ox * c - oz * s, lz = ox * s + oz * c, ly = e.y - v.y;
  const dx = d.x * c - d.z * s, dz = d.x * s + d.z * c, dy = d.y;
  const [hw, hl, h] = v.def.box;
  const lo = [-hw, 0, -hl], hi = [hw, h, hl], o = [lx, ly, lz], dd = [dx, dy, dz];
  let t0 = 0, t1 = maxD;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dd[i]) < 1e-6) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let a = (lo[i] - o[i]) / dd[i], b = (hi[i] - o[i]) / dd[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

// ------------------------------------------------------------ bots (Raid)
// Called from a mode's botThink: walk to a free car close by and drive it to
// dest; returns a bot goal, or null to carry on as usual.
export function botVehicleGoal(g, a, dest) {
  const vs = g.veh;
  if (!vs || g.role === 'client') return null;
  const seat = vs.seatOf(a);
  if (seat) {
    // Keep heading for the last destination until botDrive says we're there.
    if (seat.i !== 0) { if (vs.driverOf(seat.v)) return { type: 'hold' }; vs.exit(a); return null; }   // along for the ride
    if (dest) a.data.vehDest = { x: dest.x, z: dest.z };
    if (!a.data.vehDest) { vs.exit(a); return null; }
    return { type: 'hold' };
  }
  if (!dest || Math.hypot(dest.x - a.body.pos.x, dest.z - a.body.pos.z) < 70) return null;
  if ((a.data.vehSkip ?? 0) > g.tickN) return null;
  let best = null, bd = 18;
  for (const v of vs.list.values()) {
    if (v.def.type !== 'wheel' || v.def.boat || v.seats[0] || v.dead) continue;
    const d = Math.hypot(v.x - a.body.pos.x, v.z - a.body.pos.z);
    if (d < bd) { bd = d; best = v; }
  }
  if (!best) { a.data.vehSkip = g.tickN + 100; return null; }
  if (vs.distTo(best, a.body.pos) < 2.5) {
    if (vs.enter(a, best, 0)) { a.data.vehDest = { x: dest.x, z: dest.z }; return { type: 'hold' }; }
    a.data.vehSkip = g.tickN + 200;
    return null;
  }
  return { type: 'goto', x: best.x, y: Math.floor(best.y), z: best.z, near: 2, sprint: true };
}
