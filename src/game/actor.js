// Actors: every player, bot and mob in a game. The simulation part (body,
// health, inventory) lives here; ActorView draws one (avatar or mob model,
// held item, name tag, pet, trail, block disguise).
import * as THREE from 'three';
import { createAvatar } from '../cosmetics/avatar.js';
import { PetFollower } from '../cosmetics/pets.js';
import { CAPES, TRAILS } from '../cosmetics/catalog.js';
import { Inventory } from '../engine/game/inventory.js';
import { getItem } from '../engine/game/items.js';
import { Body } from '../engine/player/physics.js';
import { blockMaterial, makeLabel } from '../engine/render/models.js';
import { blockGeometry } from '../engine/world/mesher.js';
import { MOBS, createMobModel } from './mobs.js';
import { rankOf } from './hud.js';
import { emoteById } from '../cosmetics/emotes.js';

let nextId = 1;

export class Actor {
  // info: { id, name, kind: 'player'|'bot'|'mob', mob, team, look, cos: {hat,face,back,cape,trail,pet}, human }
  constructor(info) {
    this.id = info.id ?? `a${nextId++}`;
    this.name = info.name ?? 'Player';
    this.kind = info.kind ?? 'player';
    this.mob = info.mob ?? null;
    const def = this.mob ? MOBS[this.mob] : null;
    this.def = def;
    this.body = new Body(def?.width ?? 0.6, def?.height ?? 1.8);
    if (def?.step) this.body.stepHeight = def.step;
    this.team = info.team ?? -1;
    this.look = info.look ?? {};
    this.cos = info.cos ?? {};
    this.color = info.color ?? null;     // shirt color override (team modes)
    this.maxHp = def?.hp ?? 20;
    this.hp = this.maxHp;
    this.food = 20;
    this.saturation = 5;
    this.alive = true;
    this.yaw = 0; this.pitch = 0;
    this.inv = this.kind === 'mob' ? null : new Inventory();
    this.input = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0 };
    this.invuln = 0;
    this.hurtTime = 0;
    this.swing = 0;
    this.lastHurtBy = null;
    this.lastHurtAt = -1e9;
    this.kills = 0; this.deaths = 0; this.score = 0;
    this.speedMul = 1;
    this.jumpBoost = 0;
    this.hidden = false;       // not targetable (spectators)
    this.spectator = false;
    this.disguise = 0;         // block id when disguised (hide & seek)
    this.gunCd = 0; this.ammo = {}; this.reload = 0;
    this.eating = -1;
    this.data = {};            // per-mode scratch
    this.human = !!info.human;
    this.peer = info.peer ?? null;  // network peer id for remote humans
    this.level = info.level ?? 1;
    this.tag = /^\d{4}$/.test(String(info.tag ?? '')) ? String(info.tag) : '';   // Name#1234 handle number (players)
    this.emote = null;         // { id, at: performance.now() } while playing an emote (see ingame.js)
  }

  get pos() { return this.body.pos; }
  get isBot() { return this.kind === 'bot'; }

  // Appearance, sent over the network.
  info() {
    return { id: this.id, name: this.name, kind: this.kind, mob: this.mob, team: this.team, look: this.look, cos: this.cos, color: this.color, human: this.human, disguise: this.disguise, spectator: this.spectator, level: this.level, tag: this.tag };
  }

  armorPoints() {
    let n = 0;
    for (const s of this.inv?.armor ?? []) n += getItem(s?.id)?.defense ?? 0;
    return n;
  }
}

// ------------------------------------------------------------ view

const disguiseGeo = new Map();

export class ActorView {
  constructor(scene, actor, { isMe = false, teamColors = null } = {}) {
    this.scene = scene;
    this.a = actor;
    this.isMe = isMe;
    this.teamColors = teamColors;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.rebuild();
    this.renderPos = null;
    this.trailT = 0;
    this.emoteRun = null;      // { id, at, def } being drawn
    this.emoteFade = null;     // { id, t, w } easing back to normal after an emote
  }

  key() {
    const a = this.a;
    return JSON.stringify([a.look, a.cos, a.team, a.color, a.disguise, a.spectator, a.name, a.mob]);
  }

  rebuild() {
    const a = this.a;
    this.builtKey = this.key();
    this.group.clear();
    if (this.pet) { this.pet.dispose(); this.pet = null; }
    this.model = null; this.mobModel = null; this.block = null; this.tag = null;
    if (a.spectator) return;
    if (a.disguise) {
      if (!disguiseGeo.has(a.disguise)) disguiseGeo.set(a.disguise, blockGeometry(a.disguise));
      this.block = new THREE.Mesh(disguiseGeo.get(a.disguise), blockMaterial());
      this.block.position.y = 0.5;
      this.group.add(this.block);
      return;
    }
    if (a.mob) {
      this.mobModel = createMobModel(a.mob);
      this.group.add(this.mobModel.root);
      if (MOBS[a.mob]?.boss || a.data?.showName) {
        this.label = makeLabel([{ text: MOBS[a.mob].name, color: '#ff6b5a', size: 30 }], { scale: 0.9 });
        this.label.sprite.position.y = (a.def?.height ?? 2) + 0.5;
        this.group.add(this.label.sprite);
      }
      return;
    }
    const teamCss = a.team >= 0 && this.teamColors ? this.teamColors[a.team] : null;
    const cape = a.cos.cape ? CAPES.find((c) => c.id === a.cos.cape) : null;
    this.model = createAvatar({
      name: a.name, look: a.look, color: a.color ?? teamCss?.hex ?? null, showName: false,
      hat: a.cos.hat, face: a.cos.face, back: a.cos.back, cape, shoulder: a.cos.shoulder, hands: a.cos.hands, boots: a.cos.boots,
    });
    this.group.add(this.model.root);
    // Name tag: level badge in the rank colour + name in the team colour.
    if (!this.isMe) {
      this.tag = makeNameTag();
      this.tag.sprite.position.y = this.model.hatObj ? 2.62 : 2.22;
      this.group.add(this.tag.sprite);
      this.model.label = this.tag;   // older code hides names via view.model.label.sprite
    }
    if (a.cos.pet) this.pet = new PetFollower(this.scene, a.cos.pet.kind, { golden: a.cos.pet.golden });
    this.trail = a.cos.trail ? TRAILS.find((t) => t.id === a.cos.trail) : null;
  }

  // p: interpolated { x, y, z }, state flags; dt real seconds.
  update(dt, p, s, ctx) {
    const a = this.a;
    if (this.key() !== this.builtKey) this.rebuild();
    // Death: tip over and sink for a moment instead of vanishing.
    if (!s.alive && this.wasAlive && !a.spectator) this.deathT = 0;
    this.wasAlive = s.alive;
    if (!s.alive && this.deathT != null && this.deathT < 1.1 && !(this.isMe && ctx.firstPerson)) {
      this.deathT += dt;
      if (this.tag) this.tag.sprite.visible = false;
      const t = Math.min(1, this.deathT / 0.35);
      this.group.visible = true;
      this.group.rotation.z = (this.deathSide ??= Math.random() < 0.5 ? 1 : -1) * t * Math.PI / 2;
      this.group.position.y = p.y - Math.max(0, this.deathT - 0.6) * 1.2;
      return;
    }
    this.group.rotation.z = 0;
    if (s.alive) this.deathT = null;
    this.group.visible = s.alive && !(this.isMe && ctx.firstPerson) && !a.spectator && !(a.effects?.invis && !this.isMe);
    if (this.pet) this.pet.model.root.visible = s.alive && !a.spectator && ctx.pets !== false;
    if (!s.alive) return;
    this.group.position.set(p.x, p.y, p.z);
    // Trampoline bounce (physics counts them in bounceN): a quick squash, then
    // a stretch, on top of whatever scale the mode gave the model.
    const bn = a.body?.bounceN ?? 0;
    if (bn !== (this.bounceSeen ?? bn)) {
      if (!(this.squashT > 0)) this.sqBase = [this.group.scale.x, this.group.scale.y, this.group.scale.z];
      this.squashT = 0.3;
    }
    this.bounceSeen = bn;
    if (this.squashT > 0) {
      this.squashT = Math.max(0, this.squashT - dt);
      const u = 1 - this.squashT / 0.3, k = u < 0.35 ? Math.sin(u / 0.35 * Math.PI) * 0.22 : -Math.sin((u - 0.35) / 0.65 * Math.PI) * 0.12;
      const [sx, sy, sz] = this.sqBase;
      this.group.scale.set(sx * (1 + k * 0.6), sy * (1 - k), sz * (1 + k * 0.6));
    }
    const speed = s.speed ?? 0;
    if (this.block) {
      // Disguised hiders snap to the block grid once they stand still.
      if (s.solid) this.group.position.set(Math.floor(p.x) + 0.5, Math.round(p.y), Math.floor(p.z) + 0.5);
      this.block.rotation.y = s.solid ? 0 : s.yaw;
      this.group.position.x -= 0; // block mesh is centred
      return;
    }
    if (this.mobModel) {
      this.group.rotation.y = s.yaw;
      this.mobModel.animate(dt, { speed, falling: !s.onGround, attack: s.swing > 0.8 });
      // Red flash only while hurt (it used to stay on, so mobs glowed orange).
      const hurt = s.hurt ? 1 : 0;
      if (hurt !== this.mobTint) {
        this.mobTint = hurt;
        this.mobModel.root.traverse?.((o) => {
          if (!o.isMesh || !o.material?.emissive) return;
          if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; o.userData.em0 = o.material.emissive.clone(); }
          if (hurt) o.material.emissive.setRGB(0.6, 0, 0); else o.material.emissive.copy(o.userData.em0);
        });
      }
    } else if (this.model) {
      const emote = this.emoteState(dt, speed, s);
      this.model.setHeld(emote ? null : (s.held || null));
      if (s.armor) this.model.setArmor(s.armor); else this.model.setArmor(null);
      // Smooth the yaw (it arrives at 10-20 Hz) and let the body lag the head
      // like a person: it follows quickly when moving, only turns when the
      // head looks far to the side when standing.
      const wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
      if (this.yawS == null) { this.yawS = s.yaw; this.bodyYaw = s.yaw; }
      const prevYaw = this.yawS;
      this.yawS += wrap(s.yaw - this.yawS) * Math.min(1, dt * 16);
      const turnRate = wrap(this.yawS - prevYaw) / Math.max(dt, 1e-3);
      let off = wrap(this.yawS - this.bodyYaw);
      if (speed > 0.8 || s.held) this.bodyYaw += off * Math.min(1, dt * (speed > 0.8 ? 9 : 4));
      else { if (Math.abs(off) > 0.8) this.bodyYaw += off - Math.sign(off) * 0.8; this.bodyYaw += wrap(this.yawS - this.bodyYaw) * Math.min(1, dt * 1.2); }
      this.group.rotation.y = this.bodyYaw;
      this.model.animate(dt, { speed, sneaking: s.sneak, swing: s.swing, pitch: s.pitch, flying: s.flying, falling: !s.onGround && !s.swim });
      this.model.head.rotation.y += wrap(this.yawS - this.bodyYaw);
      // Lean into fast turns while running.
      this.model.root.rotation.z = Math.max(-0.12, Math.min(0.12, -turnRate * 0.025)) * Math.min(1, speed / 5);
      // Swimming: flat and stroking when moving, treading water when still.
      this.swimW = (this.swimW ?? 0) + ((s.swim && speed > 1.5 ? 1 : 0) - (this.swimW ?? 0)) * Math.min(1, dt * 6);
      if (s.swim) {
        const m = this.model, t = (this.swimT = (this.swimT ?? 0) + dt * (2 + speed * 0.5));
        const w = this.swimW;
        for (const [arm, ph] of [[m.armL, 0], [m.armR, Math.PI]]) {
          if (!arm) continue;
          arm.rotation.x = (1 - w) * (0.5 + Math.sin(t * 2 + ph) * 0.35) + w * (Math.PI * 0.85 + Math.sin(t + ph) * 0.9);
          arm.rotation.z = (arm === m.armL ? -1 : 1) * ((1 - w) * 0.7 + w * (0.35 + Math.cos(t + ph) * 0.35));
        }
        for (const [leg, ph] of [[m.legL, 0], [m.legR, Math.PI]]) if (leg) leg.rotation.x = Math.sin(t * 3 + ph) * (0.25 + w * 0.3);
      }
      // Sprint lean, hit flinch, landing squash.
      this.flinch = s.hurt ? Math.min(1, (this.flinch ?? 0) + dt * 12) : Math.max(0, (this.flinch ?? 0) - dt * 5);
      this.model.root.rotation.x = -this.flinch * 0.18 - (this.swimW ?? 0) * 1.35;
      this.model.root.position.y = (this.swimW ?? 0) * 0.55 + (s.swim && (this.swimW ?? 0) < 0.5 ? Math.sin((this.swimT ?? 0) * 2) * 0.05 : 0);
      if (s.onGround && this.wasAir) this.squash = 1;
      this.wasAir = !s.onGround;
      this.squash = Math.max(0, (this.squash ?? 0) - dt * 6);
      this.model.root.scale.set(1 + this.squash * 0.06, 1 - this.squash * 0.1, 1 + this.squash * 0.06);
      // Emote pose on top of the normal animation (or easing out of one).
      const body = this.model.body;
      body.position.set(0, s.swim ? 0 : (this.model.bob ?? 0), 0); body.rotation.set(0, this.model.twist ?? 0, this.model.sway ?? 0);
      if (emote) {
        applyEmotePose(this.model, emote.id, emote.t, emote.w);
        this.emoteFx(emote, p, ctx);
      }
      // Red flash when hurt.
      const tint = s.hurt ? 1 : 0;
      if (tint !== this.tinted) {
        this.tinted = tint;
        this.model.root.traverse((o) => { if (o.isMesh && o.material?.emissive) { if (!o.userData.mat0) { o.userData.mat0 = o.material; o.material = o.material.clone(); } o.material.emissive.setRGB(tint * 0.7, 0, 0); } });
      }
      if (this.tag) {
        const teamCss = a.team >= 0 && this.teamColors ? this.teamColors[a.team] : null;
        this.tag.set(a.name, a.level, teamCss?.css ?? '#ffffff');
        this.tag.sprite.visible = !s.sneak && ctx.showNames !== false;
        // Some modes show certain name tags through walls (Infection: survivors).
        const xr = !!ctx.tagXray?.(a);
        if (xr !== this.tagXr) {
          this.tagXr = xr;
          const m = this.tag.sprite.material;
          if (m) { m.depthTest = !xr; m.depthWrite = false; }
          this.tag.sprite.renderOrder = xr ? 20 : 0;
        }
      }
    }
    if (this.pet && ctx.pets !== false) this.pet.update(dt, { x: p.x, y: p.y, z: p.z, yaw: s.yaw }, ctx.world);
    // Cosmetic trail.
    if (this.trail && speed > 1 && ctx.particles && (this.trailT += dt) > 0.06) {
      this.trailT = 0;
      const cols = this.trail.rainbow ? [[255, 80, 80], [255, 200, 60], [80, 220, 100], [80, 160, 255], [190, 100, 255]] : this.trail.colors;
      const c = cols[Math.floor(Math.random() * cols.length)];
      ctx.particles.burst(p.x, p.y + 0.15, p.z, c, 2, { spread: 0.25, speed: 0.6, gravity: this.trail.float ? -2 : 6, size: 0.1 });
    }
  }

  // Which emote to draw this frame: { id, t, w, def, run } or null.
  // Moving, dying or running out of time ends it (on every machine, so no
  // stop message is needed); it then eases out over a fifth of a second.
  // Time is counted in frame steps (dt is capped), so a hitch never skips it.
  emoteState(dt, speed, s) {
    const a = this.a;
    if (a.emote && (!this.emoteRun || this.emoteRun.at !== a.emote.at || this.emoteRun.id !== a.emote.id)) {
      const def = emoteById(a.emote.id);
      this.emoteRun = def ? { id: def.id, at: a.emote.at, def, fxT: -1, moveT: 0, last: 0, t: 0 } : null;
      if (!def) a.emote = null;
      this.emoteFade = null;
    }
    const run = this.emoteRun;
    if (run && a.emote) {
      const t = (run.t += Math.min(dt, 0.1));
      run.moveT = speed > 1.4 ? run.moveT + dt : 0;
      const over = t >= run.def.dur || run.moveT > 0.12 || !s.alive || s.sneak || s.flying;
      if (!over) {
        run.last = t;
        const inW = ease(t / 0.2);
        const outW = run.def.loop ? 1 : ease((run.def.dur - t) / 0.25);
        return { id: run.id, t, w: Math.min(inW, outW), def: run.def, run };
      }
      a.emote = null;
    }
    if (run) {
      // Ended: ease out from the last pose.
      const t = run.last;
      const inW = ease(t / 0.2), outW = run.def.loop ? 1 : ease((run.def.dur - t) / 0.25);
      this.emoteFade = { id: run.id, t, w: Math.min(inW, outW) };
      this.emoteRun = null;
    }
    if (this.emoteFade) {
      const f = this.emoteFade;
      f.w -= dt * 5;
      if (f.w <= 0) { this.emoteFade = null; return null; }
      return { id: f.id, t: f.t, w: f.w, def: null, run: null };
    }
    return null;
  }

  // Particles while an emote plays.
  emoteFx(e, p, ctx) {
    if (!e.run || !ctx.particles || !e.def.fx) return;
    const run = e.run;
    const kind = e.def.fx;
    const every = { confetti: 0.9, sparkle: 0.3, notes: 0.45, hearts: 0.35, feathers: 0.3, sweat: 0.5 }[kind] ?? 0.5;
    const first = run.fxT < 0;
    if (!first && e.t - run.fxT < every) return;
    run.fxT = e.t;
    const P = ctx.particles;
    const pick = (cols) => cols[Math.floor(Math.random() * cols.length)];
    const hx = p.x, hy = p.y + 2.05, hz = p.z;
    if (kind === 'confetti') {
      const cols = [[255, 80, 90], [255, 210, 60], [90, 220, 110], [80, 170, 255], [200, 110, 255]];
      if (first || e.id === 'supernova') for (const c of cols) P.burst(hx, hy + 0.2, hz, c, 6, { spread: 0.5, speed: 4.5, gravity: 7, size: 0.09 });
      if (e.id === 'supernova' && e.t > 0.8 && !run.boom) { run.boom = true; for (const c of cols) P.burst(hx, p.y + 2.6, hz, c, 14, { spread: 0.9, speed: 7, gravity: 6, size: 0.11 }); }
    } else if (kind === 'sparkle') {
      P.burst(hx, p.y + 1.2, hz, pick([[255, 240, 150], [255, 255, 255], [255, 210, 90]]), 5, { spread: 0.6, speed: 1.2, gravity: -1.5, size: 0.08 });
    } else if (kind === 'notes') {
      P.burst(hx + (Math.random() - 0.5) * 0.6, hy + 0.25, hz + (Math.random() - 0.5) * 0.6, pick([[120, 220, 255], [255, 120, 220], [255, 230, 90], [140, 255, 140]]), 2, { spread: 0.1, speed: 0.6, gravity: -2.2, size: 0.12 });
    } else if (kind === 'hearts') {
      P.burst(hx, p.y + 1.5, hz, pick([[255, 70, 120], [255, 130, 170]]), 4, { spread: 0.35, speed: 1.4, gravity: -2, size: 0.11 });
    } else if (kind === 'feathers') {
      P.burst(hx, p.y + 1.3, hz, pick([[250, 250, 240], [255, 230, 160]]), 3, { spread: 0.4, speed: 1.6, gravity: 2.5, size: 0.08 });
    } else if (kind === 'sweat') {
      P.burst(hx, hy, hz, [150, 210, 255], 2, { spread: 0.15, speed: 1.4, gravity: 9, size: 0.06 });
    }
  }

  dispose() {
    this.scene.remove(this.group);
    if (this.pet) this.pet.dispose();
    this.tag?.dispose();
  }
}

// ------------------------------------------------------------ name tags

// Canvas sprite: [level badge] Name. Redraws only when something changes.
function makeNameTag() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.renderOrder = 5;
  // Never let a tag fill the screen: shrink it when the camera is close.
  const base = { x: 1, y: 1 };
  const wp = new THREE.Vector3();
  // Tags of players right next to the camera fade out instead of filling the view.
  sprite.onBeforeRender = (r, sc, camera) => {
    sprite.getWorldPosition(wp);
    const d = wp.distanceTo(camera.position);
    const f = Math.max(0.3, Math.min(1, d / 7));
    sprite.scale.set(base.x * f, base.y * f, 1);
    sprite.material.opacity = Math.max(0, Math.min(1, (d - 1.3) / 1.2));
  };
  let key = '';
  let cur = null;
  const S = 2;   // drawn at 2x for crisp text
  const draw = (name, level, color) => {
    const r = rankOf(level);
    const lv = String(r.level);
    const nameFont = `800 ${30 * S}px Rubik, sans-serif`;
    const lvFont = `400 ${25 * S}px 'Lilita One', Rubik, sans-serif`;
    ctx.font = nameFont;
    const nameW = Math.ceil(ctx.measureText(name).width);
    ctx.font = lvFont;
    const lvW = Math.ceil(ctx.measureText(lv).width);
    const H = 46 * S, pad = 6 * S, gap = 8 * S;
    const bh = H - pad * 2, bw = Math.max(bh, lvW + 16 * S);
    canvas.width = pad + bw + gap + nameW + 12 * S;
    canvas.height = H;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Soft pill behind everything.
    ctx.fillStyle = 'rgba(14,10,40,0.5)';
    ctx.beginPath(); ctx.roundRect(0, 0, canvas.width, H, H / 2); ctx.fill();
    // Badge.
    const bx = pad, by = pad;
    const g = ctx.createLinearGradient(0, by, 0, by + bh);
    g.addColorStop(0, r.color); g.addColorStop(1, r.dark);
    ctx.fillStyle = g;
    ctx.strokeStyle = '#0c0826'; ctx.lineWidth = 3 * S;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 9 * S); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.roundRect(bx + 4 * S, by + 3 * S, bw - 8 * S, 5 * S, 3 * S); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = lvFont;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5 * S; ctx.strokeStyle = '#0c0826';
    ctx.strokeText(lv, bx + bw / 2, by + bh / 2 + S);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lv, bx + bw / 2, by + bh / 2 + S);
    // Name.
    ctx.textAlign = 'left';
    ctx.font = nameFont;
    ctx.lineWidth = 6 * S; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const nx = bx + bw + gap, ny = H / 2 + S;
    ctx.strokeText(name, nx, ny);
    ctx.fillStyle = color;
    ctx.fillText(name, nx, ny);
    tex.needsUpdate = true;
    const k = 0.0105 * 0.82 / S;
    base.x = canvas.width * k; base.y = canvas.height * k;
    sprite.scale.set(base.x, base.y, 1);
  };
  return {
    sprite,
    set(name, level, color) {
      const k = `${name}|${level}|${color}`;
      if (k === key) return;
      key = k; cur = [name, level, color];
      draw(name, level, color);
      // Redraw once the web fonts are in (first tags can be drawn before).
      if (!document.fonts || document.fonts.status === 'loaded') return;
      document.fonts.ready.then(() => { if (cur && key === k) draw(...cur); });
    },
    dispose() { tex.dispose(); sprite.material.dispose(); },
  };
}

// ------------------------------------------------------------ emote poses

const TAU = Math.PI * 2;
function ease(x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); }
const wave = (t, hz, ph = 0) => Math.sin(t * hz * TAU + ph);
const mix = (a, b, k) => a + (b - a) * k;

// Each pose: (t seconds, dur) -> target channels. Arms/legs pivot at the
// shoulder/hip: arm x+ swings forward/up (PI = straight up), right arm z+ /
// left arm z- swing out to the side; leg x+ forward. Torso x- leans forward,
// head x+ looks up. body: by (lift), bry (spin), brx (tip forward at the feet).
export const EMOTE_POSES = {
  wave: (t) => ({ rax: 0.15, raz: 2.55 + wave(t, 2.2) * 0.38, lax: 0, laz: -0.1, ty: -0.12, hz: -0.1, hx: 0.08 }),
  cheer: (t) => {
    const pump = 0.5 + 0.5 * wave(t, 2.4), hop = Math.abs(wave(t, 1.2));
    return { rax: 0.2, raz: 2.55 + pump * 0.35, lax: 0.2, laz: -(2.55 + pump * 0.35), by: hop * 0.28, rlz: 0.12, llz: -0.12, rlx: hop * 0.25, llx: -hop * 0.1, hx: 0.3 };
  },
  clap: (t) => {
    const c = 0.5 + 0.5 * wave(t, 3);
    return { rax: 1.25, raz: -(0.12 + c * 0.5), lax: 1.25, laz: 0.12 + c * 0.5, hx: 0.06, by: c * 0.02 };
  },
  point: (t) => ({ rax: 1.57 + wave(t, 1.5) * 0.05, raz: -0.08, lax: -0.1, laz: -0.5, ty: -0.22, hx: 0.04, hy: 0.12 }),
  salute: (t) => {
    const k = ease((t - 0.1) / 0.3);
    return { rax: 2.35 * k, raz: -0.62 * k, lax: 0, laz: -0.04, rlz: 0, llz: 0, hx: 0.1, tx: 0.06 };
  },
  bow: (t, d) => {
    const b = ease((t - 0.2) / 0.5) * (1 - ease((t - d + 0.7) / 0.5));
    return { tx: -1.0 * b, hx: 0.25 * b, rax: 0.2 + 0.9 * b, raz: -0.55 * b, lax: -0.55 * b, laz: -0.12, rlx: -0.22 * b };
  },
  shrug: (t, d) => {
    const k = ease(t / 0.3) * (1 - ease((t - d + 0.5) / 0.3));
    return { rax: 0.5 * k, raz: 0.15 + 0.8 * k, lax: 0.5 * k, laz: -(0.15 + 0.8 * k), hz: 0.28 * k, hx: 0.05, by: 0.04 * k };
  },
  facepalm: (t) => {
    const k = ease((t - 0.1) / 0.35);
    return { rax: 2.4 * k, raz: -0.78 * k, lax: 0.9 * k, laz: 0.55 * k, hx: -0.35 * k, hy: 0.14 * wave(t, 1.5) * k, tx: -0.12 * k };
  },
  laugh: (t) => {
    const sh = wave(t, 6);
    return { tx: 0.26 + sh * 0.06, hx: 0.4 + sh * 0.08, rax: 0.75, raz: -0.45, lax: 0.75, laz: 0.45, by: Math.abs(sh) * 0.04 };
  },
  think: (t) => ({ rax: 1.95, raz: -0.6, lax: 0.95, laz: 0.65, hx: 0.2, hy: 0.25 * wave(t, 0.3), hz: 0.12, tz: 0.04 }),
  flex: (t) => {
    const pulse = 0.5 + 0.5 * wave(t, 2.2), side = Math.floor(t / 0.9) % 2 ? 1 : -1;
    return { rax: -0.2, raz: 1.7 + pulse * 0.25, lax: -0.2, laz: -(1.7 + pulse * 0.25), ty: side * 0.25, tx: 0.08, hx: 0.15, rlz: 0.15, llz: -0.15 };
  },
  sit: (t) => ({ by: -0.6, rlx: 1.45, llx: 1.45, rlz: 0.08, llz: -0.08, rax: 0.7, raz: 0.1, lax: 0.7, laz: -0.1, tx: 0.08, hx: 0.05, hy: 0.35 * wave(t, 0.12) }),
  jacks: (t) => {
    const c = 0.5 - 0.5 * Math.cos(t * TAU * 1.4);
    return { rax: 0, raz: 0.12 + c * 2.75, lax: 0, laz: -(0.12 + c * 2.75), rlz: c * 0.38, llz: -c * 0.38, rlx: 0, llx: 0, by: Math.abs(Math.sin(t * Math.PI * 2.8)) * 0.18, hx: 0.05 };
  },
  spin: (t) => {
    const p = ease(t / 1.5);
    return { bry: p * TAU * 2, rax: 0.1, raz: 1.35, lax: 0.1, laz: -1.35, by: Math.sin(Math.min(1, t / 1.5) * Math.PI) * 0.12, llx: 0.5 * Math.sin(p * Math.PI), hx: 0.1 };
  },
  headbang: (t) => {
    const b = wave(t, 2.6);
    return { hx: -0.2 + b * 0.42, tx: -0.12 + b * 0.1, rax: 0.95 + wave(t, 5.2) * 0.22, raz: -0.75, lax: 1.25, laz: -0.25, rlz: 0.2, llz: -0.2, by: -0.03 + Math.abs(b) * 0.03 };
  },
  robot: (t) => {
    const K = [
      { rax: 1.57, raz: 0, lax: 0, laz: 0, hy: 0.5, ty: 0 },
      { rax: 1.57, raz: 0, lax: 1.57, laz: 0, hy: 0, ty: 0 },
      { rax: 0, raz: 1.57, lax: 1.57, laz: 0, hy: -0.5, ty: 0.2 },
      { rax: 0, raz: 1.57, lax: 0, laz: -1.57, hy: 0, ty: 0 },
      { rax: 3.1, raz: 0, lax: 0, laz: -1.57, hy: 0.5, ty: -0.2 },
      { rax: 3.1, raz: 0, lax: 3.1, laz: 0, hy: 0, ty: 0 },
      { rax: 0.8, raz: -0.5, lax: 0.8, laz: 0.5, hy: -0.5, ty: 0.3 },
      { rax: 0, raz: 0.3, lax: 0, laz: -0.3, hy: 0, ty: 0 },
    ];
    const n = Math.floor(t / 0.32), f = ease((t % 0.32) / 0.07);
    const a = K[(n + 7) % 8], b = K[n % 8];
    const o = {};
    for (const k of Object.keys(b)) o[k] = mix(a[k], b[k], f);
    o.by = n % 2 ? -0.05 : 0; o.hx = 0;
    return o;
  },
  bop: (t) => {
    const s = wave(t, 1.1), b = Math.abs(s);
    return { tz: s * 0.16, by: -b * 0.07, rax: 0.6 + s * 0.55, lax: 0.6 - s * 0.55, raz: 0.35, laz: -0.35, rlx: Math.max(0, s) * 0.35, llx: Math.max(0, -s) * 0.35, hx: wave(t, 2.2) * 0.12, hz: -s * 0.12, bry: s * 0.25 };
  },
  chicken: (t) => {
    const f = Math.abs(wave(t, 3)), st = wave(t, 1.5);
    return { rax: -0.35, raz: 0.35 + f * 0.7, lax: -0.35, laz: -(0.35 + f * 0.7), hx: -0.05 + st * 0.28, tx: -0.25, rlx: Math.max(0, st) * 0.7, llx: Math.max(0, -st) * 0.7, by: Math.abs(st) * 0.06 };
  },
  pushups: (t) => {
    const a = 0.14 + (0.5 - 0.5 * Math.cos(t * TAU * 0.8)) * 0.32;
    return { brx: -(Math.PI / 2 - a), rax: Math.PI / 2 - a, raz: 0.15, lax: Math.PI / 2 - a, laz: -0.15, rlx: 0, llx: 0, hx: 0.5, tx: 0 };
  },
  noodle: (t) => ({
    rax: wave(t, 1.2, 1.2) * 0.6, raz: 1.3 + wave(t, 1.2) * 0.7, lax: wave(t, 1.2, Math.PI + 1.2) * 0.6, laz: -(1.3 + wave(t, 1.2, Math.PI) * 0.7),
    tz: wave(t, 0.6) * 0.14, hz: wave(t, 0.6, 0.8) * 0.18, hx: 0.1, by: Math.abs(wave(t, 1.2)) * 0.06, rlz: 0.1 + Math.max(0, wave(t, 0.6)) * 0.15, llz: -(0.1 + Math.max(0, -wave(t, 0.6)) * 0.15),
  }),
  shuffle: (t) => {
    const f = wave(t, 3.2);
    return { rlx: f * 0.55, llx: -f * 0.55, rlz: 0.08 + Math.max(0, f) * 0.2, llz: -(0.08 + Math.max(0, -f) * 0.2), by: Math.abs(f) * 0.08, bry: wave(t, 0.4) * 0.5, rax: 0.5 - f * 0.5, lax: 0.5 + f * 0.5, raz: 0.25, laz: -0.25, hx: Math.abs(f) * 0.1 };
  },
  hearts: (t) => {
    const o = ease((t - 1.5) / 0.4);
    return { rax: mix(1.95, 0.35, o), raz: mix(-0.58, 1.5, o), lax: mix(1.95, 0.35, o), laz: mix(0.58, -1.5, o), hz: wave(t, 0.8) * 0.1, hx: 0.15, by: o * Math.abs(wave(t, 1)) * 0.05 };
  },
  supernova: (t) => {
    if (t < 0.45) {
      const c = ease(t / 0.3);
      return { by: -0.16 * c, tx: -0.35 * c, hx: 0.3 * c, rax: -0.6 * c, lax: -0.6 * c, raz: 0.1, laz: -0.1 };
    }
    if (t < 1.35) {
      const u = (t - 0.45) / 0.9;
      return { by: 4 * u * (1 - u) * 1.1, bry: ease(u) * TAU, rax: 0.1, raz: 2.8, lax: 0.1, laz: -2.8, rlx: 0.6 * Math.sin(u * Math.PI), llx: 0.6 * Math.sin(u * Math.PI), hx: 0.3 };
    }
    const land = Math.max(0, 1 - (t - 1.35) / 0.2);
    return { by: -0.08 * land, rax: 0, raz: 2.2, lax: 0, laz: -2.2, rlz: 0.45, llz: -0.45, hx: 0.3, tx: 0.05 };
  },
};

// Pose a PlayerModel (after model.animate) for emote `id` at time t (s),
// blended by w (0..1). Shared by the in-game view and the menu previews.
export function applyEmotePose(m, id, t, w = 1) {
  const fn = EMOTE_POSES[id];
  if (!fn || !m?.armR) return;
  const P = fn(t, emoteById(id)?.dur ?? 3);
  if (P.hx === undefined) P.hx = 0;
  if (P.hy === undefined) P.hy = 0;
  const L = (o, k, v) => { if (v !== undefined) o[k] += (v - o[k]) * w; };
  L(m.armR.rotation, 'x', P.rax); L(m.armR.rotation, 'y', P.ray ?? 0); L(m.armR.rotation, 'z', P.raz);
  L(m.armL.rotation, 'x', P.lax); L(m.armL.rotation, 'y', P.lay ?? 0); L(m.armL.rotation, 'z', P.laz);
  L(m.legR.rotation, 'x', P.rlx); L(m.legR.rotation, 'z', P.rlz);
  L(m.legL.rotation, 'x', P.llx); L(m.legL.rotation, 'z', P.llz);
  L(m.torso.rotation, 'x', P.tx); L(m.torso.rotation, 'y', P.ty); L(m.torso.rotation, 'z', P.tz);
  L(m.head.rotation, 'x', P.hx); L(m.head.rotation, 'y', P.hy); L(m.head.rotation, 'z', P.hz ?? 0);
  const b = m.body;
  b.position.y = (P.by ?? 0) * w;
  b.rotation.x = (P.brx ?? 0) * w;
  // Spins end on whole turns, so they are not scaled by the blend.
  b.rotation.y = (P.bry ?? 0) % TAU;
}
