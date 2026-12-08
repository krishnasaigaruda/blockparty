// Player movement: Minecraft 1.8's collision (EntityLivingBase.moveEntity:
// y, then x, then z, with step-up and the sneak edge guard) under a smooth
// arcade movement model. Runs at 20 ticks per second in blocks per tick; the
// renderer interpolates between ticks.
//
// Per tick: steer the velocity toward the input, collide, then gravity 0.08
// and drag 0.98 vertically. Horizontally the velocity IS what moves you this
// tick (no hidden friction step):
//   ground - blends toward input * top speed: 90% speed in 2 ticks, sharp
//            turns even snappier, stops in ~5 ticks with a short smooth slide;
//            extra speed from knockback bleeds off more gently.
//   air    - momentum is kept, the input steers it strongly (strafe in the
//            air) toward at most AIR_TOP, no input = light drag.
//   ice    - keeps 1.8's slipperiness formula, so ice still slides like ice.
//   water  - tread with the eyes just above the surface (steady spring, no
//            bobbing in and out), sprint-swim under water, mantle onto banks
//            up to ~1 block above the surface by pushing into them.
//
// Numbers bots and map makers rely on (measured with the real Body, see the
// FEEL report): walk 5.0 b/s, sprint 7.2 b/s, sneak 1.5 b/s; jump apex 1.249
// blocks (unchanged from 1.8), 11-12 ticks airtime on flat; ground-to-ground
// flat sprint-jump ~4.1 blocks; widest gap (air blocks, same height) a
// perfectly timed sprint-jump clears: 4, walking jump: 3; sprint-jumping up
// one block clears 3 air blocks.
import { PHYS } from '../config.js';
import { BLOCKS } from '../world/blocks.js';

const STEP = 0.6;
const GRAVITY = 0.1;      // snappier than 1.8 (0.08): less floaty jumps, same 1.27 apex
const DRAG = 0.98;
const AIR_FRICTION = 0.91;
const WALK = 0.1;            // 1.8 movement speed attribute (used on slippery blocks)
const TOP = 0.255;           // walk top speed on normal ground, blocks/tick (5.0 b/s at the 0.98 input scale)
const K_MOVE = 0.72;         // ground: share of the gap to the wanted velocity closed per tick
const K_TURN = 0.8;          // ground: same, when the input points away from the current motion (snappy turns)
const K_STOP = 0.5;          // ground, no input: share of the velocity lost per tick (short smooth slide)
const K_SHOVE = 0.3;         // ground, faster than you can run (knockback): gentler
const SPRINT_MUL = 1.44;     // sprint 7.2 b/s
const AIR_K = 0.16;          // air: share of the gap to the wanted velocity closed per tick
const AIR_TOP = 0.32;        // air: steering never pushes faster than this (keeps sprint-jump gaps at 4)
const AIR_DRAG = 0.955;      // air, no input: velocity kept per tick
const JUMP = 0.465;
const SPRINT_JUMP_BOOST = 0;  // none: 7.2 b/s sprint already carries a sprint-jump across 4 blocks
const COYOTE = 2;            // ticks after walking off an edge you can still jump
const FLY_SPEED = 0.05;
const FLOAT_DEPTH = 1.12;    // treading water: feet this far under the surface (eyes 0.5 above)
// Trampolines (blocks with `spring`): the bounce peaks SPRING_BASE blocks up
// plus SPRING_KEEP of the height you fell from, at most SPRING_MAX. Holding
// jump as you land adds SPRING_JUMP; sneaking lands you without a bounce.
export const SPRING_BASE = 2.6, SPRING_KEEP = 0.65, SPRING_MAX = 12, SPRING_JUMP = 1.5;
// Rising speed that peaks `h` blocks up under this file's gravity and drag.
function apexOf(v) { let y = 0; while (v > 0) { y += v; v = (v - GRAVITY) * DRAG; } return y; }
export function springSpeed(h) {
  let lo = 0, hi = 3;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (apexOf(m) < h) lo = m; else hi = m; }
  return hi;
}
// How high a trampoline throws you after a fall of `fall` blocks.
export const springHeight = (fall, jump = false) => Math.min(SPRING_MAX, SPRING_BASE + fall * SPRING_KEEP) + (jump ? SPRING_JUMP : 0);

function boxesIn(world, x0, y0, z0, x1, y1, z1) {
  const out = [];
  for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++)
    for (let z = Math.floor(z0); z <= Math.floor(z1); z++)
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
        const b = BLOCKS[world.get(x, y, z)];
        if (!b || !b.solid) continue;
        // Shaped blocks (slabs, stairs, fences, chairs...) collide with their
        // own boxes, given in 1/16ths: [x0, y0, z0, x1, y1, z1].
        const cb = b.collideAt ? b.collideAt(world, x, y, z) : b.collide;
        if (cb) { for (const c of cb) out.push([x + c[0] / 16, y + c[1] / 16, z + c[2] / 16, x + c[3] / 16, y + c[4] / 16, z + c[5] / 16]); continue; }
        out.push([x, y, z, x + 1, y + b.height, z + 1]);
      }
  return out;
}

const overlaps = (a0, a1, b0, b1) => a1 > b0 + 1e-7 && a0 < b1 - 1e-7;
const intersects = (a, b) => overlaps(a[0], a[3], b[0], b[3]) && overlaps(a[1], a[4], b[1], b[4]) && overlaps(a[2], a[5], b[2], b[5]);

function clipY(boxes, bb, dy) {
  for (const b of boxes) {
    if (!overlaps(bb[0], bb[3], b[0], b[3]) || !overlaps(bb[2], bb[5], b[2], b[5])) continue;
    if (dy > 0 && bb[4] <= b[1] + 1e-7) dy = Math.min(dy, b[1] - bb[4]);
    else if (dy < 0 && bb[1] >= b[4] - 1e-7) dy = Math.max(dy, b[4] - bb[1]);
  }
  return dy;
}
function clipX(boxes, bb, dx) {
  for (const b of boxes) {
    if (!overlaps(bb[1], bb[4], b[1], b[4]) || !overlaps(bb[2], bb[5], b[2], b[5])) continue;
    if (dx > 0 && bb[3] <= b[0] + 1e-7) dx = Math.min(dx, b[0] - bb[3]);
    else if (dx < 0 && bb[0] >= b[3] - 1e-7) dx = Math.max(dx, b[3] - bb[0]);
  }
  return dx;
}
function clipZ(boxes, bb, dz) {
  for (const b of boxes) {
    if (!overlaps(bb[0], bb[3], b[0], b[3]) || !overlaps(bb[1], bb[4], b[1], b[4])) continue;
    if (dz > 0 && bb[5] <= b[2] + 1e-7) dz = Math.min(dz, b[2] - bb[5]);
    else if (dz < 0 && bb[2] >= b[5] - 1e-7) dz = Math.max(dz, b[5] - bb[2]);
  }
  return dz;
}
const shift = (bb, dx, dy, dz) => { bb[0] += dx; bb[3] += dx; bb[1] += dy; bb[4] += dy; bb[2] += dz; bb[5] += dz; };

export class Body {
  constructor(width = PHYS.width, height = PHYS.height) {
    this.hw = width / 2;
    this.h = height;
    this.stepHeight = STEP;
    this.pos = { x: 0, y: 0, z: 0 };
    this.prev = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };   // blocks per tick
    this.onGround = false;
    this.flying = false;
    this.canFly = false;
    this.sneaking = false;
    this.sprinting = false;
    this.onLadder = false;
    this.collidedH = false;
    this.fallDistance = 0;
    this.landedFrom = 0;    // fall distance of a landing that happened this tick
    this.jumpTicks = 0;
    this.jumped = false;    // a jump started this tick
    this.walked = 0;        // horizontal distance moved this tick
    this.autoSprint = false; // sprint whenever moving forward (local player option)
    this.sprintBlock = 0;   // ticks during which sprinting is not allowed (aiming, firing)
    this.swimming = false;  // sprint-swimming (flat, fast) in water
    this.airTicks = 0;      // ticks since we last stood on the ground
    this.leftByJump = false;
    this.mantle = null;     // climbing out of water onto a bank
  }

  teleport(x, y, z) {
    this.pos.x = this.prev.x = x;
    this.pos.y = this.prev.y = y;
    this.pos.z = this.prev.z = z;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.fallDistance = 0;
    this.flying = false;
    this.mantle = null;
  }

  aabb() {
    const p = this.pos;
    return [p.x - this.hw, p.y, p.z - this.hw, p.x + this.hw, p.y + this.h, p.z + this.hw];
  }

  // Interpolated position for rendering, alpha = progress into the next tick.
  lerp(alpha) {
    return {
      x: this.prev.x + (this.pos.x - this.prev.x) * alpha,
      y: this.prev.y + (this.pos.y - this.prev.y) * alpha,
      z: this.prev.z + (this.pos.z - this.prev.z) * alpha,
    };
  }

  groundBelow(world, dx, dz) {
    const bb = this.aabb();
    shift(bb, dx, -1, dz);
    for (const b of boxesIn(world, bb[0], bb[1], bb[2], bb[3], bb[4], bb[5])) if (intersects(bb, b)) return true;
    return false;
  }

  touchingLadder(world) {
    const p = this.pos;
    return BLOCKS[world.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))].climbable;
  }

  inLiquid(world) {
    const p = this.pos;
    const a = BLOCKS[world.get(Math.floor(p.x), Math.floor(p.y + 0.1), Math.floor(p.z))];
    const b = BLOCKS[world.get(Math.floor(p.x), Math.floor(p.y + 0.9), Math.floor(p.z))];
    return (a && a.liquid) || (b && b.liquid);
  }

  headInLiquid(world) {
    const p = this.pos;
    const b = BLOCKS[world.get(Math.floor(p.x), Math.floor(p.y + this.h * 0.85), Math.floor(p.z))];
    return !!(b && b.liquid);
  }

  // Direction a flowing liquid pushes at the body's feet, or null.
  current(world) {
    const p = this.pos, x = Math.floor(p.x), y = Math.floor(p.y + 0.1), z = Math.floor(p.z);
    const b = BLOCKS[world.get(x, y, z)];
    if (!b?.liquid) return null;
    const lv = (q) => (q?.liquid ? (q.flow ?? 0) : null);
    const L = lv(b);
    let dx = 0, dz = 0;
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = BLOCKS[world.get(x + sx, y, z + sz)];
      const nl = lv(n);
      if (nl != null) { if (nl !== L && (nl > 0 || L > 0)) { const d = nl - L; dx += sx * d; dz += sz * d; } }
      else if (L > 0 && n && !n.solid) { dx += sx * 2; dz += sz * 2; }   // spilling over an open side
    }
    const m = Math.hypot(dx, dz);
    return m > 0.01 ? [dx / m, dz / m] : null;
  }

  // Top of the water column the body is in (y of the first non-liquid cell).
  liquidSurface(world) {
    const p = this.pos, x = Math.floor(p.x), z = Math.floor(p.z);
    let y = Math.floor(p.y + 0.1);
    for (let i = 0; i < 6 && BLOCKS[world.get(x, y, z)]?.liquid; i++) y++;
    return y;
  }

  // The top of the obstacle right in front of the body (along dx, dz) if it
  // can be climbed onto: solid within reach and two free cells above it.
  ledgeTop(world, dx, dz) {
    const p = this.pos;
    const x = Math.floor(p.x + dx * (this.hw + 0.25)), z = Math.floor(p.z + dz * (this.hw + 0.25));
    const solid = (y) => { const b = BLOCKS[world.get(x, y, z)]; return !!(b && b.solid); };
    let top = null;
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + 2.9); y++) {
      if (solid(y)) top = y + 1;
      else if (top != null) break;
    }
    if (top == null || solid(top) || solid(top + 1)) return null;
    // Room above our own head to rise into.
    const hx = Math.floor(p.x), hz = Math.floor(p.z);
    for (let y = Math.floor(p.y + this.h); y <= Math.floor(top + this.h - 0.01); y++) { const b = BLOCKS[world.get(hx, y, hz)]; if (b && b.solid) return null; }
    return top;
  }

  slipperiness(world) {
    const p = this.pos;
    const id = world.get(Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z));
    return BLOCKS[id].slip;
  }

  // input: { forward, strafe (-1..1, + = right), jump, sneak, sprint, sprintTap, yaw, canSprint }
  tick(world, input, speedMul = 1, jumpBoost = 0) {
    const v = this.vel;
    this.prev.x = this.pos.x; this.prev.y = this.pos.y; this.prev.z = this.pos.z;
    this.landedFrom = 0;
    this.jumped = false;
    this.bounced = 0;
    this.inWeb = this.webAt(world);
    // Survival dimensions: jump presses (not holds) open a glider; slow
    // ground (Ashen Sand, `slowWalk` on the block) drags your feet.
    const jumpEdge = !!input.jump && !this.jumpWas;
    this.jumpWas = !!input.jump;
    if (this.onGround) {
      const under = BLOCKS[world.get(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.05), Math.floor(this.pos.z))];
      if (under?.slowWalk) speedMul *= under.slowWalk;
    }

    let forward = input.forward * 0.98;
    let strafe = input.strafe * 0.98;
    this.sneaking = !!input.sneak && !this.flying;
    if (this.sneaking) { forward *= 0.38; strafe *= 0.38; }

    // Sprinting: needs forward >= 0.8 and food, stops on walls. Aiming or
    // firing blocks it for a moment (sprintBlock); autoSprint is the
    // "always sprint" option for the local player.
    if (this.sprintBlock > 0) this.sprintBlock--;
    const canSprint = (input.canSprint !== false || this.flying) && this.sprintBlock <= 0;
    if (!this.sprinting && forward >= 0.8 && canSprint && (input.sprint || input.sprintTap || (this.autoSprint && !this.sneaking))) this.sprinting = true;
    if (this.sprinting && (forward < 0.8 || (this.collidedH && this.walked < 0.05) || !canSprint)) this.sprinting = false;

    for (const k of ['x', 'y', 'z']) if (Math.abs(v[k]) < 0.005) v[k] = 0;

    // Mantle: climbing out of water onto a bank up to ~1 block above the
    // surface. A short smooth lift, then a small step forward onto the lip.
    if (this.mantle) {
      const M = this.mantle;
      if (--M.t <= 0 || (forward <= 0 && !input.jump) || this.flying) this.mantle = null;
      else {
        const dy = Math.min(0.24, M.top + 0.02 - this.pos.y);
        if (dy > 0.001) this.move(world, 0, dy, 0);
        if (dy <= 0.001 || this.pos.y >= M.top - 0.001) {
          this.move(world, M.dx * 0.22, 0, M.dz * 0.22);
          v.x = M.dx * 0.14; v.z = M.dz * 0.14; v.y = 0;
          this.mantle = null;
        } else { v.x = v.z = 0; v.y = 0; }
        this.fallDistance = 0;
        this.inWater = false;
        this.swimming = false;
        return;
      }
    }

    // Swimming. Treading water: you float with your eyes just above the
    // surface (a steady spring, no bouncing in and out), Space rises from
    // below, Shift dives, idle drifts up slowly. Sprint-swimming (sprint +
    // forward while under): fast, follows where you look (pitch), body goes
    // flat. Push into a bank to climb out (mantle).
    this.inWater = !this.flying && this.inLiquid(world);
    if (this.inWater) {
      const head = this.headInLiquid(world);
      const want = forward >= 0.8 && (input.sprint || input.sprintTap || this.autoSprint || this.swimming) && canSprint;
      this.swimming = want && (head || this.swimming);
      this.sprinting = this.swimming;
      const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
      let len = strafe * strafe + forward * forward;
      const acc = (this.swimming ? 0.05 : 0.03) * speedMul;
      let wx = 0, wz = 0;
      if (len >= 1e-4) {
        len = Math.max(1, Math.sqrt(len));
        const f = (forward * acc) / len, s = (strafe * acc) / len;
        const pc = this.swimming ? Math.cos(input.pitch ?? 0) : 1;
        wx = (-sin * f) * pc + cos * s; wz = (-cos * f) * pc - sin * s;
        v.x += wx; v.z += wz;
        if (this.swimming) v.y += -Math.sin(input.pitch ?? 0) * f * 0.9;
      }
      const surf = this.liquidSurface(world);
      const float = surf - FLOAT_DEPTH;          // feet height while treading
      // Current: flowing liquid pushes you downstream (toward weaker flow).
      const cur = this.current(world);
      if (cur) { v.x += cur[0] * 0.014; v.z += cur[1] * 0.014; }
      if (this.jumpTicks > 0) this.jumpTicks--;
      // Jumping in water: standing on the bottom (shallow water) is a real
      // jump; at the surface Space bobs you up out of it (hold it to keep
      // hopping, or to get onto a bank).
      if (input.jump && !input.sneak && this.jumpTicks === 0 && (this.onGround || this.pos.y >= float - 0.2)) {
        v.y = this.onGround ? JUMP : 0.42;
        this.jumpTicks = this.onGround ? 8 : 9;
        this.jumped = true;
      }
      if (v.y > 0.1 && !this.swimming) v.y = v.y * 0.97 - GRAVITY * 0.8;   // mid-hop: arc, don't get pinned to the float line
      else if (input.sneak) v.y = v.y * 0.8 - 0.03;
      else if (this.swimming) v.y = v.y * 0.8 - 0.004;
      else if (this.pos.y < float - 0.05) {
        // Below the float line: Space swims up briskly; let go and you sink slowly.
        v.y = v.y * 0.8 + (input.jump ? 0.06 : -0.009);
      } else if (input.jump || forward > 0 || strafe !== 0) {
        // Swimming at the surface: a critically damped spring onto the float line.
        v.y += (float - this.pos.y) * 0.22 - v.y * 0.45;
      } else {
        // Idle at the surface: slowly sink under (hold Space to stay up).
        v.y = v.y * 0.8 - 0.006;
      }
      this.move(world, v.x, v.y, v.z);
      if (this.collidedH && (input.jump || forward > 0)) {
        const dl = Math.hypot(wx, wz);
        const dx = dl > 1e-6 ? wx / dl : -sin, dz = dl > 1e-6 ? wz / dl : -cos;
        const top = this.ledgeTop(world, dx, dz);
        if (top != null && top <= surf + 1.7 && top - this.pos.y <= 2.9) this.mantle = { top, dx, dz, t: 24 };
        else v.y = Math.max(v.y, 0.06);   // scrabble up a tall wall a little
      }
      const drag = this.swimming ? 0.86 : 0.8;
      v.x *= drag; v.z *= drag;
      this.fallDistance = 0;
      this.airTicks = 0;
      return;
    }
    this.swimming = false;

    // Coyote time: a jump still works for a couple of ticks after walking
    // (not jumping) off an edge.
    if (this.onGround) { this.airTicks = 0; this.leftByJump = false; } else this.airTicks++;
    const canJump = this.onGround || (!this.leftByJump && this.airTicks <= COYOTE && v.y <= 0);

    // Gliding (Glider Wings worn in the chest slot; the runtime sets
    // `glider` each tick). Press jump while falling to spread the wings;
    // pitch steers: look down to dive and build speed, look up to trade speed
    // for height. `boost` ticks (a Sky Rocket) push along the look direction.
    // Ends on landing, in water, on a ladder or when the wings come off.
    if (this.gliding && (!this.glider || this.onGround || this.flying || this.onLadder)) this.gliding = false;
    if (!this.gliding && this.glider && jumpEdge && !this.onGround && !this.flying && !canJump && v.y < 0.2) this.gliding = true;
    if (this.gliding) {
      const pitch = input.pitch ?? 0, yaw = input.yaw;
      const hl = Math.cos(pitch), c2 = hl * hl;
      const lx = -Math.sin(yaw) * hl, ly = -Math.sin(pitch), lz = -Math.cos(yaw) * hl;
      const hs = Math.hypot(v.x, v.z);
      v.y += -0.08 + c2 * 0.06;
      if (v.y < 0 && hl > 0) { const k = v.y * -0.1 * c2; v.y += k; v.x += (lx / hl) * k; v.z += (lz / hl) * k; }
      if (pitch < 0 && hl > 0) { const k = hs * ly * 0.04; v.y += k * 3.2; v.x -= (lx / hl) * k; v.z -= (lz / hl) * k; }
      if (hl > 0) { v.x += ((lx / hl) * hs - v.x) * 0.1; v.z += ((lz / hl) * hs - v.z) * 0.1; }
      if (this.boost > 0) {
        this.boost--;
        v.x += lx * 0.1 + (lx * 1.5 - v.x) * 0.5; v.y += ly * 0.1 + (ly * 1.5 - v.y) * 0.5; v.z += lz * 0.1 + (lz * 1.5 - v.z) * 0.5;
      }
      v.x *= 0.99; v.y *= 0.98; v.z *= 0.99;
      const fy = v.y;
      this.move(world, v.x, v.y, v.z);
      if (fy > -0.5) this.fallDistance = 0;      // a controlled glide never counts as a fall
      if (this.onGround || this.inLiquid(world)) this.gliding = false;
      this.sprinting = false;
      return;
    }
    if (this.boost > 0) this.boost = 0;

    if (this.jumpTicks > 0) this.jumpTicks--;
    if (this.flying) {
      if (input.sneak) v.y -= FLY_SPEED * 3;
      if (input.jump) v.y += FLY_SPEED * 3;
    } else if (input.jump && !this.onLadder) {
      if (canJump && this.jumpTicks === 0) {
        v.y = JUMP + jumpBoost * 0.1;
        this.jumpTicks = 10;
        this.jumped = true;
        this.leftByJump = true;
      }
    } else this.jumpTicks = 0;

    // Accelerate toward the input direction.
    const slipBlock = this.onGround ? this.slipperiness(world) : 0.6;
    const slippery = this.onGround && slipBlock > 0.61;
    const sprintMul = this.sprinting ? SPRINT_MUL : 1;
    let len = strafe * strafe + forward * forward;
    const moving = len >= 1e-4;
    let wx = 0, wz = 0;   // wished direction * input strength (world space)
    if (moving) {
      len = Math.max(1, Math.sqrt(len));
      const f = forward / len, s = strafe / len;
      const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
      wx = -sin * f + cos * s;
      wz = -cos * f - sin * s;
    }
    const top = TOP * speedMul * sprintMul;
    // Just knocked back: for a moment your own movement barely steers, so the
    // hit really carries you (same for players and bots).
    if (this.kbT > 0) this.kbT--;
    const kbk = this.kbT > 0 ? 0.3 : 1;
    if (this.flying) {
      const a = FLY_SPEED * (this.sprinting ? 2 : 1);
      v.x += wx * a; v.z += wz * a;
    } else if (slippery) {
      // 1.8 slipperiness formula, so ice still slides like ice.
      const slip = slipBlock * AIR_FRICTION;
      const a = WALK * speedMul * sprintMul * (0.16277136 / (slip * slip * slip));
      v.x += wx * a; v.z += wz * a;
    } else if (this.onGround) {
      // Blend toward the wanted velocity: snappy starts, turns and stops. A
      // shove (knockback) faster than running speed slides off more gently.
      const sp = Math.hypot(v.x, v.z);
      const turning = moving && sp > 0.05 && (v.x * wx + v.z * wz) < 0.5 * sp * Math.hypot(wx, wz);
      const k = sp > TOP * SPRINT_MUL * speedMul * 1.15 + 0.02 ? K_SHOVE : turning ? K_TURN : moving ? K_MOVE : K_STOP;
      v.x += (wx * top - v.x) * k * kbk;
      v.z += (wz * top - v.z) * k * kbk;
    } else if (moving) {
      // Air: keep the momentum, steer it toward the input. Running speed is
      // the target, so a sprint-jump's extra push fades back to sprint speed.
      const atop = Math.min(top, AIR_TOP * speedMul);
      const tx = wx * atop, tz = wz * atop;
      const sp = Math.hypot(v.x, v.z);
      // Never brake below running speed just because the input is weaker
      // than the momentum in the same direction (released strafe, etc.).
      const along = (v.x * wx + v.z * wz) / (Math.hypot(wx, wz) || 1);
      if (sp > atop && along > 0) {
        v.x += (tx - v.x) * AIR_K * 0.5 * kbk; v.z += (tz - v.z) * AIR_K * 0.5 * kbk;
      } else {
        v.x += (tx - v.x) * AIR_K * kbk; v.z += (tz - v.z) * AIR_K * kbk;
      }
    } else {
      v.x *= AIR_DRAG; v.z *= AIR_DRAG;
    }
    // Sprint-jump: a small push along where you face (after the blend, so the
    // ground blend of the take-off tick doesn't eat it).
    if (this.jumped && this.sprinting) {
      v.x += -Math.sin(input.yaw) * SPRINT_JUMP_BOOST;
      v.z += -Math.cos(input.yaw) * SPRINT_JUMP_BOOST;
    }

    this.onLadder = !this.flying && this.touchingLadder(world);
    if (this.onLadder) {
      if (!(this.kbT > 0)) {                       // knocked back: the hit can push you off a ladder
        v.x = Math.max(-0.15, Math.min(0.15, v.x));
        v.z = Math.max(-0.15, Math.min(0.15, v.z));
      }
      this.fallDistance = 0;
      v.y = Math.max(v.y, -0.15);
      if (this.sneaking && v.y < 0) v.y = 0;
    }

    // Friction after the move only on ice (1.8's formula) and while flying;
    // normal ground and air already blended the velocity above.
    let friction = 1;
    if (this.flying) friction = AIR_FRICTION;
    else if (slippery) friction = slipBlock * AIR_FRICTION;
    const flyY = v.y;
    this.move(world, v.x, v.y, v.z);
    if (this.collidedH && this.onLadder) v.y = 0.2;

    if (this.flying) {
      v.y = flyY * 0.6;
      if (this.onGround) this.flying = false;
    } else if (this.levitate) {
      // Levitation (a Shellbox bullet): drift upward instead of falling.
      v.y += (0.09 - v.y) * 0.2;
    } else {
      v.y = (v.y - GRAVITY) * DRAG;
    }
    v.x *= friction;
    v.z *= friction;

    // Trampoline under our feet: spring back up. A landing this tick bounces
    // higher the further we fell; just walking on gives the base hop. The
    // landing never hurts (no fall damage). bounceN counts bounces so the
    // renderer can squash the model once per bounce.
    if (this.onGround && !this.flying && !this.sneaking) {
      const under = BLOCKS[world.get(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.1), Math.floor(this.pos.z))];
      if (under?.spring) {
        const h = springHeight(this.landedFrom, !!input.jump);
        v.y = springSpeed(h);
        this.onGround = false;
        this.landedFrom = 0;
        this.fallDistance = 0;
        this.leftByJump = true;
        this.bounced = h;
        this.bounceN = (this.bounceN ?? 0) + 1;
      }
    }
  }

  // Inside a cobweb (any cell the body overlaps): crawl and sink slowly.
  webAt(world) {
    const bb = this.aabb();
    for (let y = Math.floor(bb[1]); y <= Math.floor(bb[4] - 1e-3); y++)
      for (let z = Math.floor(bb[2]); z <= Math.floor(bb[5] - 1e-3); z++)
        for (let x = Math.floor(bb[0]); x <= Math.floor(bb[3] - 1e-3); x++)
          if (BLOCKS[world.get(x, y, z)]?.web) return true;
    return false;
  }

  move(world, dx, dy, dz) {
    if (this.inWeb) {
      dx *= 0.25; dy *= 0.05; dz *= 0.25;
      this.vel.x = this.vel.y = this.vel.z = 0;
      this.fallDistance = 0;
      this.sprinting = false;
    }
    // Sneaking stops you walking off an edge (Minecraft checks 0.05 at a time).
    if (this.sneaking && this.onGround) {
      const s = 0.05;
      while (dx !== 0 && !this.groundBelow(world, dx, 0)) dx = Math.abs(dx) < s ? 0 : dx - Math.sign(dx) * s;
      while (dz !== 0 && !this.groundBelow(world, 0, dz)) dz = Math.abs(dz) < s ? 0 : dz - Math.sign(dz) * s;
      while (dx !== 0 && dz !== 0 && !this.groundBelow(world, dx, dz)) {
        dx = Math.abs(dx) < s ? 0 : dx - Math.sign(dx) * s;
        dz = Math.abs(dz) < s ? 0 : dz - Math.sign(dz) * s;
      }
    }

    const wantX = dx, wantY = dy, wantZ = dz;
    const bb = this.aabb();
    const boxes = boxesIn(world,
      Math.min(bb[0], bb[0] + dx) - 0.01, Math.min(bb[1], bb[1] + dy) - 0.01, Math.min(bb[2], bb[2] + dz) - 0.01,
      Math.max(bb[3], bb[3] + dx) + 0.01, Math.max(bb[4], bb[4] + dy) + this.stepHeight, Math.max(bb[5], bb[5] + dz) + 0.01);

    dy = clipY(boxes, bb, dy); shift(bb, 0, dy, 0);
    dx = clipX(boxes, bb, dx); shift(bb, dx, 0, 0);
    dz = clipZ(boxes, bb, dz); shift(bb, 0, 0, dz);

    const groundish = this.onGround || (wantY !== dy && wantY < 0);
    let stepped = false;
    if (!this.flying && groundish && (dx !== wantX || dz !== wantZ)) {
      const sb = this.aabb();
      const up = clipY(boxes, sb, this.stepHeight); shift(sb, 0, up, 0);
      const sx = clipX(boxes, sb, wantX); shift(sb, sx, 0, 0);
      const sz = clipZ(boxes, sb, wantZ); shift(sb, 0, 0, sz);
      const down = clipY(boxes, sb, -up); shift(sb, 0, down, 0);
      if (sx * sx + sz * sz > dx * dx + dz * dz + 1e-9) {
        for (let i = 0; i < 6; i++) bb[i] = sb[i];
        dx = sx; dz = sz;
        stepped = true;
      }
    }

    const ox = this.pos.x, oz = this.pos.z;
    this.collidedH = dx !== wantX || dz !== wantZ;
    const collidedV = stepped || dy !== wantY;
    this.onGround = collidedV && wantY < 0;
    if (dx !== wantX) this.vel.x = 0;
    if (dz !== wantZ) this.vel.z = 0;
    if (collidedV) this.vel.y = 0;

    this.pos.x = (bb[0] + bb[3]) / 2;
    this.pos.y = bb[1];
    this.pos.z = (bb[2] + bb[5]) / 2;
    this.walked = Math.hypot(this.pos.x - ox, this.pos.z - oz);

    // Fall tracking (updateFallState).
    if (this.onGround) {
      if (this.fallDistance > 0 && !this.flying) this.landedFrom = this.fallDistance;
      this.fallDistance = 0;
    } else if (this.flying || this.onLadder) this.fallDistance = 0;
    else if (dy < 0) this.fallDistance -= dy;
  }
}
