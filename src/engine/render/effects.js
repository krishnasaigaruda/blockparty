// Block-break particles, impact sparks, the target-block outline and the
// crack overlay.
import * as THREE from 'three';
import { getAtlas } from '../world/textures.js';
import { BLOCKS } from '../world/blocks.js';

const MAX = 800;
const MAX_GLOW = 400;
const Z = new THREE.Vector3(0, 0, 1);

// burst(x, y, z, rgb, n, opts) opts:
//   spread (start jitter), speed, size, gravity, life ([min, max] seconds),
//   dir ({x,y,z}: fly out along this direction), cone (0..1 jitter around dir),
//   drag (velocity lost per second), grow (size growth per second),
//   glow (additive bright sparks), stretch (glow sparks stretch along velocity)
export class Particles {
  constructor(scene, world) {
    this.world = world;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Additive sparks ride along as a child, so removing the mesh removes both.
    this.glow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MAX_GLOW);
    this.glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GLOW * 3), 3);
    this.glow.frustumCulled = false;
    this.glow.count = 0;
    this.glow.renderOrder = 3;
    this.mesh.add(this.glow);
    scene.add(this.mesh);
    this.p = [];
    this.g = [];
    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.last = null;   // the latest burst: { x, y, z, n, speed, t }
    this.cam = null;    // camera position, so bursts right at the eye stay small
  }

  burst(x, y, z, rgb, n = 14, opts = {}) {
    const spread = opts.spread ?? 0.4, speed = opts.speed ?? 3, size = opts.size ?? 0.11;
    const life = opts.life ?? [0.5, 1], dir = opts.dir, cone = opts.cone ?? 0.5;
    const list = opts.glow ? this.g : this.p, cap = opts.glow ? MAX_GLOW : MAX;
    this.last = { x, y, z, n, speed, t: performance.now() };
    for (let i = 0; i < n; i++) {
      if (list.length >= cap) list.shift();
      const f = opts.glow ? 1 : 0.8 + Math.random() * 0.35;
      let vx, vy, vz;
      if (dir) {
        // Out along dir, jittered inside a cone, random speed.
        const sp = speed * (0.35 + Math.random() * 0.65);
        vx = dir.x + (Math.random() - 0.5) * 2 * cone;
        vy = dir.y + (Math.random() - 0.5) * 2 * cone + (opts.up ?? 0);
        vz = dir.z + (Math.random() - 0.5) * 2 * cone;
        const l = Math.hypot(vx, vy, vz) || 1;
        vx = (vx / l) * sp; vy = (vy / l) * sp; vz = (vz / l) * sp;
      } else {
        vx = (Math.random() - 0.5) * speed;
        vy = Math.random() * speed * 0.9 + 1;
        vz = (Math.random() - 0.5) * speed;
      }
      const lf = life[0] + Math.random() * (life[1] - life[0]);
      list.push({
        x: x + (Math.random() - 0.5) * spread * 2,
        y: y + (Math.random() - 0.5) * spread * 2,
        z: z + (Math.random() - 0.5) * spread * 2,
        vx, vy, vz,
        life: lf, max: lf,
        size: size * (0.7 + Math.random() * 0.6),
        r: (rgb[0] / 255) * f, g: (rgb[1] / 255) * f, b: (rgb[2] / 255) * f,
        gravity: opts.gravity ?? 18,
        drag: opts.drag ?? 0,
        grow: opts.grow ?? 0,
        stretch: opts.stretch ?? 0,
      });
    }
  }

  blockBurst(x, y, z, id, n = 18) {
    const b = BLOCKS[id];
    if (!b.tiles) return;
    this.burst(x + 0.5, y + 0.5, z + 0.5, getAtlas().avg(b.tiles.side), n);
  }

  // Average color of a block (for dust puffs), or null.
  blockColor(id) {
    const b = BLOCKS[id];
    return b?.tiles ? getAtlas().avg(b.tiles.side) : null;
  }

  step(list, dt, glow) {
    const out = [];
    const cam = this.cam;   // camera position (set by game/camera.js), optional
    const mesh = glow ? this.glow : this.mesh;
    let n = 0;
    for (const q of list) {
      q.life -= dt;
      if (q.life <= 0) continue;
      q.vy -= q.gravity * dt;
      if (q.drag) { const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy *= k; q.vz *= k; }
      const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt, nz = q.z + q.vz * dt;
      if (this.world && BLOCKS[this.world.get(Math.floor(nx), Math.floor(ny), Math.floor(nz))].solid) {
        q.vx *= 0.3; q.vz *= 0.3; q.vy = glow ? -q.vy * 0.3 : 0;
      } else { q.x = nx; q.y = ny; q.z = nz; }
      const age = q.max - q.life;
      let s = q.size * (1 + q.grow * age) * Math.min(1, q.life * (glow ? 6 : 3));
      // Don't let a burst at the player's own head fill the screen.
      let near = 1;
      if (cam) {
        const d = Math.hypot(q.x - cam.x, q.y - cam.y, q.z - cam.z);
        if (d < 0.9) s *= Math.max(0, (d - 0.3) / 0.6);
        // Sparks close to the eye shrink, so a shot into a wall at arm's
        // length is a spray of fine sparks, not planks.
        if (q.stretch && d < 3) near = 0.3 + 0.7 * (d / 3);
      }
      if (q.stretch) {
        const sp = Math.hypot(q.vx, q.vy, q.vz);
        if (sp > 0.01) this.q.setFromUnitVectors(Z, this.v.set(q.vx / sp, q.vy / sp, q.vz / sp)); else this.q.identity();
        this.m.compose(this.pos.set(q.x, q.y, q.z), this.q, this.s.set(s * 0.6 * near, s * 0.6 * near, (s + sp * q.stretch) * near));
      } else {
        this.m.makeScale(s, s, s);
        this.m.setPosition(q.x, q.y, q.z);
      }
      mesh.setMatrixAt(n, this.m);
      // Glow sparks cool from white-hot to their color as they die.
      if (glow) { const h = Math.min(1, q.life / q.max * 1.4); this.c.setRGB(q.r + (1 - q.r) * h * 0.6, q.g + (1 - q.g) * h * 0.5, q.b + (1 - q.b) * h * 0.3, THREE.SRGBColorSpace); }
      else this.c.setRGB(q.r, q.g, q.b, THREE.SRGBColorSpace);
      mesh.setColorAt(n, this.c);
      out.push(q);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return out;
  }

  update(dt) {
    this.p = this.step(this.p, dt, false);
    this.g = this.step(this.g, dt, true);
  }
}

export class BlockCursor {
  constructor(scene) {
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004));
    this.outline = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x14121c, transparent: true, opacity: 0.55 }));
    this.outline.visible = false;
    scene.add(this.outline);

    // Where the held block would go: white outline plus a faint fill.
    this.ghost = new THREE.Group();
    this.ghost.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })));
    this.ghost.add(new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false })));
    this.ghost.visible = false;
    scene.add(this.ghost);

    const atlas = getAtlas();
    this.crackTex = [];
    for (let s = 0; s < 10; s++) {
      const t = new THREE.CanvasTexture(atlas.tile(`crack_${s}`));
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.colorSpace = THREE.SRGBColorSpace;
      this.crackTex.push(t);
    }
    this.crack = new THREE.Mesh(
      new THREE.BoxGeometry(1.006, 1.006, 1.006),
      new THREE.MeshBasicMaterial({ map: this.crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    this.crack.visible = false;
    scene.add(this.crack);
  }

  showGhost(cell) {
    this.ghost.visible = !!cell;
    this.ghost.scale.set(1, 1, 1);
    if (cell) this.ghost.position.set(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5);
  }

  // Outline a whole structure: box = [x0, y0, z0, x1, y1, z1] in cells (inclusive).
  showGhostBox(box) {
    const [x0, y0, z0, x1, y1, z1] = box;
    this.ghost.visible = true;
    this.ghost.scale.set(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
    this.ghost.position.set((x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, (z0 + z1 + 1) / 2);
  }

  show(hit) {
    if (!hit) { this.outline.visible = false; this.crack.visible = false; return; }
    const h = BLOCKS[hit.id].height;
    this.outline.visible = true;
    this.outline.scale.set(1, h, 1);
    this.outline.position.set(hit.x + 0.5, hit.y + h / 2, hit.z + 0.5);
  }

  setProgress(hit, progress) {
    if (!hit || progress <= 0) { this.crack.visible = false; return; }
    const h = BLOCKS[hit.id].height;
    this.crack.visible = true;
    this.crack.scale.set(1, h, 1);
    this.crack.position.set(hit.x + 0.5, hit.y + h / 2, hit.z + 0.5);
    this.crack.material.map = this.crackTex[Math.min(9, Math.floor(progress * 10))];
  }
}
