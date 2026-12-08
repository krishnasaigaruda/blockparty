// PARKOUR: jump races through themed worlds (parkour/courses.js plans the
// route, parkour/scenes.js builds the world round it): over village roofs,
// up a ruined keep, island to island past waterfalls, along canyon ledges,
// up a giant tree, through candy and neon worlds. Each course has three
// stages and ends on top of a landmark tower you can see from the start.
// Checkpoints on the way: fall (or touch the water / lava) and you're back
// on the last one at once, or press R. The clock starts when you cross the
// start line. Solo it's a time trial against your best time (and your best
// run's ghost); online, the first player on the finish wins.
//
// The courses are built from fixed seeds, so they're the same every game
// (best times stay comparable) and on every machine. The builders run in
// Node too (no browser imports up here) so the jumps can be checked.
import { B } from '../engine/world/blocks.js';
import { COURSES, COURSE_IDS, buildThemed } from './parkour/courses.js';

const TPS = 20;
const WEB = typeof document !== 'undefined';
const Prof = WEB ? await import('../profile.js') : null;

const SX = 128, SY = 96, SZ = 128;
const VOID_Y = -40;                  // never reached: falls are caught by the checkpoint logic
const FALL = 6;                      // this far below your last footing = back to the checkpoint
const LOW = 2.5, LOW_T = 30;          // standing this far below the route for this long = back too
const COUNTDOWN = 4 * TPS;
const FINISH_WINDOW = 30 * TPS;
const BOT_WINDOW = 60 * TPS;          // racing bots only: a minute to finish after the first one
const MAX_TIME = 15 * 60 * TPS;

// ============================================================ race logic

const humans = (g) => [...g.actors.values()].filter((a) => a.human);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function fmt(ticks) {
  const s = Math.round(Math.max(0, ticks) / TPS * 10) / 10;
  const m = Math.floor(s / 60), r = Math.round((s - m * 60) * 10) / 10;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
}
const inBox = (p, bx) => p.x >= bx[0] && p.x <= bx[3] && p.z >= bx[2] && p.z <= bx[5] && p.y >= bx[1] - 0.2 && p.y <= bx[4];
// Which stage a checkpoint belongs to.
const stageOf = (g, cp) => { let s = 0; (g.map.stages ?? []).forEach((st, i) => { if (st.cp <= cp) s = i; }); return s; };
const SI = (g) => g.map?.stageInfo ?? [];
const BEST_KEY = 'bp-parkour-best';
export function courseBests() { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch { return {}; } }
function setCourseBest(id, secs) {
  const all = courseBests();
  if (all[id] != null && all[id] <= secs) return false;
  all[id] = secs;
  try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch { /* storage blocked */ }
  return true;
}
let curCourse = COURSE_IDS[0];
const myBest = () => (WEB ? courseBests()[curCourse] ?? null : null);
const COIN_SCORE = 5;
const placeName = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

// Back to the last checkpoint (host).
function toCheckpoint(g, a, why = '') {
  const cp = g.map.cps[a.data.cp ?? 0];
  g.teleport(a, cp.x, cp.y, cp.z, cp.yaw);
  a.body.vel.x = a.body.vel.y = a.body.vel.z = 0;
  a.data.gy = cp.y;
  // Bots remember which jump beat them (they get help after a few tries).
  const bt = a.data.bt;
  if (bt) { const k = (a.data.ni ?? -1) + 1; (bt.fails ??= {})[k] = (bt.fails[k] ?? 0) + 1; }
  a.data.ni = cp.node ?? -1;
  a.data.falls = (a.data.falls ?? 0) + 1;
  // A remote player's old position keeps arriving until the teleport reaches them.
  a.data.grace = g.tickN + (a.peer ? 14 : 2);
  g.fxAll({ k: 'burst', x: cp.x, y: cp.y + 1, z: cp.z, rgb: SI(g)[cp.stage].rgb, n: 14, o: { spread: 0.5, speed: 2.5 } });
  if (a.human) g.fxAll({ k: 'pk-back', id: a.id, why });
}

// ------------------------------------------------------------ ghost of your best run (local only)

const ghosts = new WeakMap();   // game -> { rec, play, model }
const ghostKey = () => `parkour-ghost-${curCourse}`;
async function loadGhost(g) {
  try {
    const rt = await import('../game/runtime.js');
    const data = await rt.loadSave(ghostKey());
    if (!data?.f || g.disposed) return;
    const st = ghosts.get(g);
    if (st) st.best = data;
  } catch { /* no ghost */ }
}
async function saveGhost(rec, ticks) {
  try { const rt = await import('../game/runtime.js'); await rt.writeSave(ghostKey(), { ticks, f: rec }); } catch { /* storage blocked */ }
}
async function ghostModel(g, st) {
  if (st.model || st.loading) return;
  st.loading = true;
  try {
    const [{ createAvatar }, THREE] = await Promise.all([import('../cosmetics/avatar.js'), import('three')]);
    if (g.disposed) return;
    const m = createAvatar({ name: `BEST ${fmt(st.best.ticks)}`, look: Prof.fullLook(), showName: true, nameColor: '#7cf7ff' });
    m.root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const one = (mt) => { const c = mt.clone(); c.transparent = true; c.opacity = 0.35; c.depthWrite = false; if (c.color) c.color.lerp(new THREE.Color('#7cf7ff'), 0.45); return c; };
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
      o.castShadow = false;
    });
    m.root.visible = false;
    g.scene.add(m.root);
    st.model = m;
  } catch (e) { console.warn('[parkour] ghost', e); }
}

// Runs on every machine for its own player: records the run, shows the ghost.
function ghostHook(g) {
  const st = { rec: null, best: null, model: null, t0: null, last: null };
  ghosts.set(g, st);
  loadGhost(g);
  return {
    tick() {
      const me = g.me, line = g.map.line;
      if (!me || !line || g.state !== 'playing') return;
      if (st.t0 == null) {
        if (me.pos[line.axis] * line.dir >= line.v * line.dir && (g.data?.phase ?? g.hudData?.pk?.phase) !== 'countdown') { st.t0 = g.tickN; st.rec = []; }
        return;
      }
      if (st.rec && (g.tickN - st.t0) % 2 === 0 && st.rec.length < 30000) {
        const p = me.pos;
        st.rec.push(Math.round(p.x * 20), Math.round(p.y * 20), Math.round(p.z * 20), Math.round(me.yaw * 100));
      }
    },
    frame(dt) {
      if (!st.best || st.t0 == null || g.state === 'ended') { if (st.model) st.model.root.visible = false; return; }
      if (!st.model) { ghostModel(g, st); return; }
      const f = st.best.f, n = f.length / 4;
      const t = (g.tickN - st.t0 + g.acc * TPS) / 2;
      const i = Math.floor(t);
      const m = st.model;
      if (i >= n - 1 || i < 0) { m.root.visible = false; return; }
      const k = t - i;
      const L = (j) => f[i * 4 + j] + (f[(i + 1) * 4 + j] - f[i * 4 + j]) * k;
      const x = L(0) / 20, y = L(1) / 20, z = L(2) / 20;
      const last = st.last ?? { x, y, z };
      const speed = Math.hypot(x - last.x, z - last.z) / Math.max(1e-3, dt);
      st.last = { x, y, z };
      m.root.visible = true;
      m.root.position.set(x, y, z);
      m.root.rotation.y = f[i * 4 + 3] / 100;
      m.animate(dt, { speed: Math.min(8, speed), falling: Math.abs(f[(i + 1) * 4 + 1] - f[i * 4 + 1]) > 1 });
    },
    finish(ticks) {
      // A new best: keep this run as the ghost.
      if (st.rec && (!st.best || ticks < st.best.ticks)) { saveGhost(st.rec, ticks); st.best = { ticks, f: st.rec }; if (st.model) { g.scene.remove(st.model.root); st.model = null; st.loading = false; } }
      st.rec = null;
    },
    dispose() { if (st.model) g.scene.remove(st.model.root); },
  };
}

// Floating signs over the start, checkpoints and finish (sprites, every machine).
async function addLabels(g) {
  if (!WEB || !g.scene) return;
  try {
    const { makeLabel } = await import('../engine/render/models.js');
    if (g.disposed) return;
    const list = [];
    for (const l of g.map.labels ?? []) {
      const lines = [{ text: l.text, color: l.color, size: l.big ? 44 : 30 }];
      if (l.sub) lines.push({ text: l.sub, color: '#ffffff', size: l.big ? 24 : 20, weight: 600 });
      const lab = makeLabel(lines, { scale: l.big ? 1.5 : 1.05 });
      lab.sprite.position.set(l.x, l.y, l.z);
      g.scene.add(lab.sprite);
      list.push(lab.sprite);
    }
    labelSets.set(g, list);
  } catch (e) { console.warn('[parkour] labels', e); }
}
const labelSets = new WeakMap();

// ============================================================ the mode

export default {
  id: 'parkour',
  name: 'Parkour',
  world: { size: [SX, SY, SZ], sky: 'day', fog: [90, 260] },
  players: 6,
  bots: 5,
  music: 'parkour',
  lobbyTime: 20,
  rules: { build: false, breakAll: false, pvp: false, fall: false, hunger: false, respawn: 20, voidY: VOID_Y, armorSlots: false, regen: true, lateJoin: true, showNames: true, totems: false },

  generate(w, rand, ctx = {}) {
    const g = ctx.game;
    const want = ctx.map ?? g?.opts?.map;
    const id = COURSE_IDS.includes(want) ? want : COURSE_IDS[Math.floor(rand() * COURSE_IDS.length)];
    curCourse = id;
    // Solo time trial (no bots) when the hub asks for it.
    this.bots = g?.opts?.solo ? false : 5;
    const c = buildThemed(w, id);
    const info = COURSES.find((k) => k.id === id);
    if (g) {
      const gh = ghostHook(g);
      g.pkGhost = gh;
      g.tickHooks?.push(() => gh.tick());
      g.frameHooks?.push((dt) => { gh.frame(dt); timerFrame(g); });
      // R: back to your checkpoint.
      g.keyHooks?.set('KeyR', () => {
        if (g.state !== 'playing') return false;
        if (g.role === 'client') g.net?.send({ t: 'act', kind: 'pk-cp' });
        else if (g.data?.phase !== 'countdown') toCheckpoint(g, g.me, 'key');
        return true;
      });
      setTimeout(() => addLabels(g), 0);
      // Clients tell the host their best time (for their scoreboard).
      let told = false;
      g.tickHooks?.push(() => { if (!told && g.role === 'client' && g.me && g.net) { told = true; g.net.send({ t: 'act', kind: 'pk-best', best: myBest() }); } });
    }
    if (g) g.frameHooks?.push((dt) => coinFrame(g, dt));
    // Checkpoints know their node (bots and progress resume from there).
    c.cps.forEach((cp, i) => { if (cp.node == null) cp.node = cp.start ? -1 : c.nodes.findIndex((n) => n.kind === 'cp' && n.cp === i); });
    return { id, name: info.name, spawns: c.spawns, lobby: c.start, voidY: VOID_Y, cps: c.cps, finish: c.finish, line: c.line, gate: c.gate, labels: c.labels, stages: c.stages, nodes: c.nodes,
      coins: c.coins ?? [], fail: c.fail ?? [], stageInfo: c.stageInfo, theme: c.theme };
  },

  setup(g) {
    const solo = humans(g).length <= 1;
    g.data = { phase: 'countdown', t: solo ? 3 * TPS : COUNTDOWN, go: 0, first: null, order: [], windowT: 0 };
    let i = 0;
    for (const a of g.actors.values()) {
      if (a.mob) continue;
      this.reset(g, a);
      const sp = g.map.spawns[i++ % g.map.spawns.length];
      g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    }
    // The gate is up until GO.
    for (const [x, y, z] of g.map.gate) if (g.world.get(x, y, z) !== B.LOBBY_GLASS) { g.world.set(x, y, z, B.LOBBY_GLASS); g.broadcastBlock(x, y, z); }
    const best = myBest();
    const racing = [...g.actors.values()].filter((a) => !a.mob).length > 1;
    g.title(null, g.map.name.toUpperCase(), !racing ? (best ? `Time trial · your best is ${fmt(best * TPS)}` : 'Time trial · set your first best time') : `Race to the finish!${best ? ` · your best ${fmt(best * TPS)}` : ''}`, 3, '#3fe0e0');
    g.action(null, 'Fall and you are back on your last checkpoint · grab coins · <b>R</b> = checkpoint · sprint with <b>Ctrl</b>', 6);
  },

  reset(g, a) {
    Object.assign(a.data, { cp: 0, t0: null, done: null, falls: 0, gy: (g.map?.cps?.[0]?.y ?? 0), ni: -1, coins: new Set(), place: 0, bt: null });
    a.speedMul = 1;
    if (a.inv) g.setInventory(a, []);
  },

  tick(g) {
    const d = g.data;
    if (!d) return;
    if (d.phase === 'countdown') {
      d.t--;
      if (d.t > 0 && d.t % TPS === 0 && d.t <= 3 * TPS) { g.title(null, String(d.t / TPS), 'Get ready', 0.9, '#ffd23f'); g.sound('tick'); }
      if (d.t <= 0) this.go(g);
      for (const a of g.actors.values()) if (!a.mob && a.pos.y < g.map.spawns[0].y - 4) { const sp = g.map.spawns[0]; g.teleport(a, sp.x, sp.y, sp.z, sp.yaw); }
      return;
    }
    if (d.phase === 'over') return;
    const cps = g.map.cps, line = g.map.line;
    for (const a of g.actors.values()) {
      if (a.mob || !a.alive) continue;
      const p = a.pos, ad = a.data;
      // Start line.
      if (ad.t0 == null && p[line.axis] * line.dir >= line.v * line.dir) ad.t0 = g.tickN;
      if (ad.done != null) continue;
      // Footing / falls / lava.
      if ((ad.grace ?? 0) > g.tickN) continue;
      if (a.body.onGround || a.body.bounced) ad.gy = p.y;     // a trampoline counts as footing
      const feet = g.world.get(Math.floor(p.x), Math.floor(p.y + 0.15), Math.floor(p.z));
      const under = g.world.get(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z));
      if (feet === B.LAVA || under === B.LAVA) { toCheckpoint(g, a, 'lava'); continue; }
      if (a.body.onGround && g.map.fail.includes(under)) { toCheckpoint(g, a, 'fall'); continue; }
      if ((feet === B.WATER || under === B.WATER) && g.map.fail.includes(B.WATER)) { toCheckpoint(g, a, 'splash'); continue; }
      // Progress along the path (the next few nodes, so skips count). A bounce
      // block never leaves you standing, so a fast bounce off the top counts too.
      if (a.body.onGround || a.body.vel.y > 0.4) {
        const N = g.map.nodes;
        for (let j = (ad.ni ?? -1) + 1; j < Math.min(N.length, (ad.ni ?? -1) + 5); j++) {
          const n = N[j];
          if (Math.abs(p.x - n.x - 0.5) < 0.9 && Math.abs(p.z - n.z - 0.5) < 0.9 && Math.abs(p.y - n.top) < 0.7) { ad.ni = j; ad.niT = g.tickN; }
        }
      }
      // Coins.
      const coins = g.map.coins;
      for (let j = 0; j < coins.length; j++) {
        const c = coins[j];
        if (Math.abs(c.x - p.x) > 1.2 || Math.abs(c.z - p.z) > 1.2 || ad.coins.has(j)) continue;
        if (Math.hypot(c.x - p.x, c.y - (p.y + 0.9), c.z - p.z) > 1.25) continue;
        ad.coins.add(j);
        g.fxAll({ k: 'pk-coin', id: a.id, i: j, n: ad.coins.size });
      }
      if (p.y < (ad.gy ?? p.y) - FALL || p.y < 2) { toCheckpoint(g, a, 'fall'); continue; }
      // Standing on something well below the route (a rock ledge under a
      // gap, a low roof): no way back up, so back to the checkpoint soon.
      if (a.body.onGround) {
        const N = g.map.nodes, j = ad.ni ?? -1;
        let low = j < 0 ? cps[0].y : Infinity;
        for (let q = Math.max(0, j); q <= Math.min(N.length - 1, j + 2); q++) low = Math.min(low, N[q].top);
        if (p.y < low - LOW) { if ((ad.lowT = (ad.lowT ?? 0) + 1) > LOW_T) { ad.lowT = 0; toCheckpoint(g, a, 'fall'); continue; } }
        else ad.lowT = 0;
      }
      // Checkpoints (only forward; the next few are checked so skips still count).
      for (let i = ad.cp + 1; i < Math.min(cps.length, ad.cp + 6); i++) {
        if (!inBox(p, cps[i].box)) continue;
        ad.cp = i;
        const cp = cps[i];
        const stage = g.map.stages.findIndex((s) => s.cp === i);
        if (stage > 0) {
          ad.splits = { ...(ad.splits ?? {}), [stage]: ad.t0 != null ? g.tickN - ad.t0 : 0 };
          if (a.human) g.title(a, `STAGE ${stage + 1}`, `${SI(g)[stage].name} · ${fmt(ad.splits[stage])}`, 2.5, SI(g)[stage].color);
          g.fxAll({ k: 'burst', x: cp.x, y: cp.y + 1, z: cp.z, rgb: SI(g)[stage].rgb, n: 50, o: { spread: 1.5, speed: 6 } });
          g.fxAll({ k: 'sound', name: 'levelup', at: { x: cp.x, y: cp.y, z: cp.z }, r: 30 });
        } else {
          if (a.human) g.action(a, `<b style="color:${SI(g)[cp.stage].color}">CHECKPOINT ${i}</b> · ${fmt(ad.t0 != null ? g.tickN - ad.t0 : 0)}`, 1.6);
          g.fxAll({ k: 'burst', x: cp.x, y: cp.y + 0.5, z: cp.z, rgb: SI(g)[cp.stage].rgb, n: 22, o: { spread: 0.8, speed: 4 } });
          g.fxAll({ k: 'sound', name: 'ding', at: { x: cp.x, y: cp.y, z: cp.z }, r: 20 });
        }
        break;
      }
      // Finish.
      if (inBox(p, g.map.finish.box)) this.finishRun(g, a);
    }
    // Race end.
    if (d.first && (g.tickN >= d.windowT || humans(g).every((a) => a.data.done != null))) this.end(g);
    if (g.tickN - d.go > MAX_TIME) this.end(g);
    if (d.first && (d.windowT - g.tickN) % TPS === 0 && d.windowT - g.tickN <= 10 * TPS && d.windowT > g.tickN) g.sound('tick');
  },

  go(g) {
    const d = g.data;
    d.phase = 'race';
    d.go = g.tickN;
    for (const [x, y, z] of g.map.gate) { g.world.set(x, y, z, B.AIR); g.broadcastBlock(x, y, z); }
    g.title(null, 'GO!', '', 1.2, '#7cff5a');
    g.sound('go');
    const ln = g.map.line, sp0 = g.map.spawns[0];
    for (let k = -3; k <= 3; k += 2) g.fxAll({ k: 'burst', x: ln.axis === 'x' ? ln.v : sp0.x + k, y: sp0.y + 0.5, z: ln.axis === 'x' ? sp0.z + k : ln.v, rgb: [124, 255, 90], n: 8, o: { spread: 0.4, speed: 3, size: 0.12 } });
  },

  finishRun(g, a) {
    const d = g.data, ad = a.data;
    const ticks = g.tickN - (ad.t0 ?? d.go);
    ad.done = ticks;
    d.order.push(a);
    const place = d.order.length;
    ad.place = place;
    a.score = Math.max(10, 120 - Math.floor(ticks / TPS / 3)) + (place === 1 ? 40 : place === 2 ? 20 : place === 3 ? 10 : 0) + ad.coins.size * COIN_SCORE;
    const f = g.map.finish;
    for (let i = 0; i < 4; i++) g.fxAll({ k: 'burst', x: f.x + (Math.random() - 0.5) * 4, y: f.y + 1 + Math.random() * 2, z: f.z + (Math.random() - 0.5) * 4, rgb: [[255, 122, 217], [63, 224, 224], [255, 225, 74], [124, 255, 90]][i], n: 40, o: { spread: 1.2, speed: 7 } });
    g.fxAll({ k: 'pk-fin', id: a.id, ticks, place });
    const alone = [...g.actors.values()].filter((x) => !x.mob).length <= 1;
    const win = Math.round((humans(g).length > 1 ? FINISH_WINDOW : BOT_WINDOW) / TPS);
    if (!d.first) {
      d.first = a;
      d.windowT = g.tickN + (alone ? 2 * TPS : win * TPS);
      if (!alone) g.title(null, `${a.name.toUpperCase()} WINS!`, `${fmt(ticks)} · ${win}s left to finish`, 3, '#ffe14a');
      g.systemChat(`<b>${esc(a.name)}</b> reached the finish first in <b>${fmt(ticks)}</b>`);
    } else g.systemChat(`<b>${esc(a.name)}</b> finished ${placeName(place)} in <b>${fmt(ticks)}</b>`);
    g.sound('win');
  },

  end(g) {
    const d = g.data;
    if (d.phase === 'over') return;
    d.phase = 'over';
    const first = d.first;
    const alone = [...g.actors.values()].filter((x) => !x.mob).length <= 1;
    const me = g.me;
    const t = me?.data.done;
    const coins = me?.data.coins?.size ?? 0, total = g.map.coins.length;
    const mine = t != null ? `${alone ? '' : `${placeName(me.data.place)} place · `}${fmt(t)} · ${coins}/${total} coins${me.data.newBest ? ' · NEW BEST TIME!' : myBest() ? ` · best ${fmt(myBest() * TPS)}` : ''}` : null;
    // Unfinished racers still get their coins counted.
    for (const a of g.actors.values()) if (!a.mob && a.data.done == null) a.score = (a.data.coins?.size ?? 0) * COIN_SCORE + Math.round(((a.data.ni ?? -1) + 1) / Math.max(1, g.map.nodes.length) * 30);
    g.end({
      winners: first ? [first] : [],
      winTitle: alone ? 'FINISHED!' : 'YOU WIN!',
      loseTitle: t != null ? `${placeName(me.data.place).toUpperCase()} PLACE` : first ? `${first.name.toUpperCase()} WINS` : 'TIME UP',
      text: mine ?? (first ? `${first.name} finished in ${fmt(first.data.done)} · you got ${coins}/${total} coins` : 'Nobody reached the finish'),
    });
  },

  onFx(g, fx) {
    if (fx.k === 'pk-fin' && fx.id === g.myId) {
      const secs = Math.round(fx.ticks / TPS * 10) / 10;
      const better = setCourseBest(curCourse, secs);
      if (Prof) Prof.setBest('parkour', secs);
      if (g.me) g.me.data.newBest = better;
      g.pkGhost?.finish(fx.ticks);
      g.hud.showTitle(better ? 'NEW BEST TIME!' : `FINISHED #${fx.place}`, `${fmt(fx.ticks)}${!better && myBest() ? ` · best ${fmt(myBest() * TPS)}` : ''}`, 4, better ? '#7cff5a' : '#ffe14a');
    } else if (fx.k === 'pk-coin') {
      if (fx.id === g.myId) {
        (g.pkCoinsGot ??= new Set()).add(fx.i);
        g.hud.showAction(`<b style="color:#ffd23f">+1 COIN</b> · ${fx.n}/${g.map.coins.length}`, 0.8);
        if (WEB) import('../engine/audio.js').then((m) => m.play('coin')).catch(() => {});
      }
    } else if (fx.k === 'pk-back' && fx.id === g.myId) {
      g.hud.showAction(fx.why === 'lava' ? '<b style="color:#ff8a3a">Too hot!</b> Back to your checkpoint' : fx.why === 'splash' ? '<b style="color:#8ae8ff">Splash!</b> Back to your checkpoint' : 'Back to your checkpoint', 1.2);
      if (WEB) import('../engine/audio.js').then((m) => m.play('whoosh')).catch(() => {});
    }
  },

  onAction(g, a, m) {
    if (m.kind === 'pk-cp' && g.data?.phase === 'race' && a.data.done == null) toCheckpoint(g, a, 'key');
    else if (m.kind === 'pk-best') a.data.best = Number.isFinite(m.best) ? m.best : null;
  },

  onJoin(g, a) {
    this.reset(g, a);
    const sp = g.map.spawns[Math.floor(Math.random() * g.map.spawns.length)];
    g.teleport(a, sp.x, sp.y, sp.z, sp.yaw);
    if (a.human && g.data?.phase === 'race') g.title(a, 'PARKOUR', 'The race is on · your clock starts at the line', 3, '#3fe0e0');
  },

  joinSpawn(g) { return g.map.spawns[0]; },
  spawnPoint(g, a) { const cp = g.map.cps[a.data.cp ?? 0]; return { x: cp.x, y: cp.y, z: cp.z, yaw: cp.yaw }; },
  onDamage() { return 0; },
  onHit() { return false; },
  isEnemy() { return false; },

  hud(g, a) {
    const d = g.data;
    if (!d) return null;
    const ad = a.data;
    const total = g.map.cps.length - 1;
    const N = g.map.nodes.length;
    const prog = (x) => (x.data.done != null ? 1 : Math.max(0, Math.min(1, ((x.data.ni ?? -1) + 1) / N)));
    const running = ad.t0 != null && ad.done == null && d.phase !== 'over';
    const elapsed = ad.done != null ? ad.done : ad.t0 != null ? g.tickN - ad.t0 : 0;
    const si = stageOf(g, ad.cp ?? 0);
    const st = SI(g)[si];
    const best = a === g.me ? myBest() : a.data.best ?? null;
    let objective;
    if (d.phase === 'countdown') objective = `<div class="obj-pill">STARTING IN <b style="color:#ffd23f">${Math.ceil(d.t / TPS)}</b></div>`;
    else objective = `<div class="obj-pill pk-pill" style="font-size:26px;padding:6px 20px"><b class="pk-time" style="color:${ad.done != null ? '#7cff5a' : '#ffffff'}">${fmt(elapsed)}</b><span class="pk-coins" style="font-size:16px;margin-left:12px;color:#ffd23f">${COIN_SVG}${ad.coins?.size ?? 0}/${g.map.coins.length}</span></div>`
      + progressBar(g, a, prog)
      + (d.first && ad.done == null ? `<div class="start-banner">${esc(d.first.name)} finished · <b>${Math.max(0, Math.ceil((d.windowT - g.tickN) / TPS))}s</b> left</div>` : '');
    const racers = [...g.actors.values()].filter((x) => !x.mob).length > 1 ? [...g.actors.values()].filter((x) => !x.mob).sort((p, q) => (p.data.done ?? 1e9) - (q.data.done ?? 1e9) || prog(q) - prog(p)).slice(0, 6)
      .map((x, i) => `<span${x === a ? ' class="me"' : ''}>${i + 1}. ${esc(String(x.name).slice(0, 12))}</span><b>${x.data.done != null ? fmt(x.data.done) : `${Math.round(prog(x) * 100)}%`}</b>`) : [];
    return {
      objective,
      pk: { elapsed, running, phase: d.phase },
      board: {
        title: g.map.name.toUpperCase(),
        rows: [
          `Best <b style="color:#7cff5a">${best ? fmt(best * TPS) : '--:--'}</b>`,
          `Stage <b style="color:${st.color}">${si + 1}/${SI(g).length}</b>`,
          `Coins <b style="color:#ffd23f">${ad.coins?.size ?? 0}/${g.map.coins.length}</b>`,
          `Checkpoint <b>${ad.cp ?? 0}/${total}</b>`,
          `Falls <b>${ad.falls ?? 0}</b>`,
          ...racers,
        ],
      },
    };
  },

  botThink(g, a, bot) { return pkBot(g, a, bot); },

  dispose(g) {
    g.pkGhost?.dispose();
    const cs = coinSets.get(g);
    if (cs) { g.scene?.remove(cs.group); cs.geo.dispose(); cs.mat.dispose(); }
    for (const s of labelSets.get(g) ?? []) { g.scene?.remove(s); s.material?.map?.dispose(); s.material?.dispose(); }
  },
};

// Smooth clock: the HUD updates a few times a second; tick the number every frame.
function timerFrame(g) {
  const el = g.hud?.objective?.querySelector?.('.pk-time');
  if (!el) return;
  let pk;
  if (g.role === 'client') {
    pk = g.hudData?.pk;
    if (!pk) return;
    if (g.pkSeen !== g.hudData) { g.pkSeen = g.hudData; g.pkAt = performance.now(); }
    if (pk.running) pk = { ...pk, elapsed: pk.elapsed + (performance.now() - g.pkAt) / 50 };
  } else {
    const ad = g.me?.data;
    if (!ad || !g.data) return;
    pk = { elapsed: ad.done != null ? ad.done : ad.t0 != null ? g.tickN - ad.t0 + g.acc * TPS : 0 };
  }
  const txt = fmt(pk.elapsed);
  if (el.textContent !== txt) el.textContent = txt;
}

// ------------------------------------------------------------ coins, progress bar

const COIN_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" style="vertical-align:-2px;margin-right:4px"><circle cx="8" cy="8" r="7" fill="#ffc928" stroke="#8a5a00" stroke-width="1.5"/><rect x="6.5" y="4" width="3" height="8" rx="1" fill="#fff3b0"/></svg>';
const FLAG_SVG = '<svg width="18" height="18" viewBox="0 0 18 18"><rect x="3" y="2" width="2" height="15" fill="#fff"/><path d="M5 2h10v8H5z" fill="#0c0826"/><path d="M5 2h2.5v2H5zM10 2h2.5v2H10zM7.5 4H10v2H7.5zM12.5 4H15v2h-2.5zM5 6h2.5v2H5zM10 6h2.5v2H10zM7.5 8H10v2H7.5zM12.5 8H15v2h-2.5z" fill="#fff"/></svg>';

// Racer dots along a bar under the clock (you in yellow).
function progressBar(g, a, prog) {
  const racers = [...g.actors.values()].filter((x) => !x.mob);
  const N = g.map.nodes.length;
  const ticks = g.map.cps.slice(1).map((cp) => (cp.node >= 0 ? `<b style="position:absolute;left:${((cp.node + 1) / N * 100).toFixed(1)}%;top:0;width:2px;height:100%;background:rgba(12,8,38,.55)"></b>` : '')).join('');
  const marks = racers.filter((x) => x !== a).concat([a]).map((x) => {
    const me = x === a, s = me ? 14 : 9;
    return `<i title="${esc(x.name)}" style="position:absolute;left:${(prog(x) * 100).toFixed(1)}%;top:${me ? -4 : -1.5}px;width:${s}px;height:${s}px;margin-left:${-s / 2}px;border-radius:50%;background:${me ? '#ffe14a' : '#ffffff'};border:2px solid #0c0826;box-sizing:border-box;${me ? '' : 'opacity:.9;'}"></i>`;
  }).join('');
  return `<div class="pk-prog" style="position:relative;width:min(420px,64vw);height:10px;margin:10px auto 0;border-radius:6px;background:rgba(12,8,38,.55);border:2px solid #0c0826;box-sizing:content-box">`
    + `<div style="position:absolute;left:0;top:0;bottom:0;width:${(prog(a) * 100).toFixed(1)}%;border-radius:4px;background:linear-gradient(90deg,#3fe0e0,#7cff5a)"></div>${ticks}${marks}`
    + `<span style="position:absolute;right:-24px;top:-6px">${FLAG_SVG}</span></div>`;
}

// Spinning coins (every machine shows the ones its own player hasn't taken).
const coinSets = new WeakMap();
let THREE_ = null, threeLoading = false;
function coinFrame(g) {
  if (!WEB || !g.scene || !g.map?.coins?.length) return;
  let cs = coinSets.get(g);
  if (!cs) {
    if (!THREE_) { if (!threeLoading) { threeLoading = true; import('three').then((m) => { THREE_ = m; }).catch(() => {}); } return; }
    const T = THREE_, group = new T.Group();
    const geo = new T.CylinderGeometry(0.3, 0.3, 0.08, 20);
    geo.rotateX(Math.PI / 2);
    const mat = new T.MeshStandardMaterial({ color: 0xffc928, emissive: 0x7a4a00, emissiveIntensity: 0.55, metalness: 0.5, roughness: 0.35 });
    const inner = new T.MeshStandardMaterial({ color: 0xfff0a0, emissive: 0x6a5000, emissiveIntensity: 0.4 });
    const bar = new T.BoxGeometry(0.1, 0.32, 0.1);
    const meshes = g.map.coins.map((c) => {
      const m = new T.Mesh(geo, mat);
      const b = new T.Mesh(bar, inner); m.add(b);
      m.position.set(c.x, c.y, c.z);
      group.add(m);
      return m;
    });
    g.scene.add(group);
    cs = { group, geo, mat, meshes };
    coinSets.set(g, cs);
  }
  const t = performance.now() / 1000, got = g.pkCoinsGot;
  cs.meshes.forEach((m, i) => {
    const v = !got?.has(i);
    m.visible = v;
    if (v) { m.rotation.y = t * 2.6 + i; m.position.y = g.map.coins[i].y + Math.sin(t * 2.2 + i) * 0.1; }
  });
}

// ------------------------------------------------------------ racing bots
// They follow the course nodes: face the next stepping stone, run, jump at
// the edge (or at a step up), brake in the air so short hops don't overshoot.
// Human touches: a short pause on some checkpoints, sprinting only for long
// gaps, and now and then a fumbled jump (back to the checkpoint). A bot stuck
// on one jump for a long while gets a hop to it so races always finish.
const MISS = { easy: 0.06, normal: 0.03, hard: 0.018, insane: 0.009 };
export function pkBot(g, a) {
  const d = g.data, ad = a.data, N = g.map?.nodes ?? [];
  const HOLD = { type: 'pk' };
  const inp = a.input;
  if (!d || d.phase !== 'race' || ad.done != null || !N.length) {
    if (ad.done != null && a.body.onGround && Math.random() < 0.03) inp.jump = true;
    return HOLD;
  }
  // Each bot has its own talent: misses, hesitation and sloppy landings scale with it.
  const bt = (ad.bt ??= { wait: 0, decided: -2, miss: false, stuckAt: g.tickN, lastNi: -9, sk: 0.65 + Math.random() * 0.6, slop: 0 });
  if (ad.ni !== bt.lastNi) {
    bt.lastNi = ad.ni; bt.stuckAt = g.tickN;
    if (N[ad.ni]?.kind === 'cp' && Math.random() < 0.5) bt.wait = 3 + Math.floor(Math.random() * 12);
  }
  if (bt.wait > 0) { bt.wait--; return HOLD; }
  const i = Math.min(N.length - 1, (ad.ni ?? -1) + 1);
  const n = N[i];
  const p = a.body.pos, b = a.body;
  if (g.tickN - bt.stuckAt > 15 * TPS || ((bt.fails?.[i] ?? 0) >= 4 && b.onGround)) {
    if (bt.fails) bt.fails[i] = 0;
    g.fxAll?.({ k: 'burst', x: p.x, y: p.y + 1, z: p.z, rgb: [255, 255, 255], n: 10, o: { spread: 0.5, speed: 2 } });
    g.teleport(a, n.x + 0.5, n.top, n.z + 0.5, a.yaw);
    b.vel.x = b.vel.y = b.vel.z = 0;
    ad.ni = i; ad.gy = n.top; ad.grace = g.tickN + 2; bt.stuckAt = g.tickN; bt.assists = (bt.assists ?? 0) + 1;
    return HOLD;
  }
  // Round a wall (neo jump): first step onto the take-off block that lines
  // up with the landing (beside the wall), then jump straight along that
  // line, which clears the wall's end.
  let tx = n.x + 0.5, tz = n.z + 0.5;
  if (n.via && (ad.viaDone ?? -1) !== i) {
    let fx = tx - n.via.x, fz = tz - n.via.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const qx = n.via.x - fx, qz = n.via.z - fz;
    const pvTop = (N[i - 1]?.top ?? p.y);
    if (g.world.solidAt(Math.floor(qx), Math.floor(pvTop - 0.5), Math.floor(qz))) {
      if (Math.hypot(qx - p.x, qz - p.z) < 0.3 && b.onGround) ad.viaDone = i;
      else if (b.onGround) { tx = qx; tz = qz; }
    } else if (b.onGround) { tx = n.via.x; tz = n.via.z; }   // one take-off block: run at the corner beside the wall
  }
  const viaOn = false;
  const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
  a.yaw = Math.atan2(-dx, -dz);
  // In the air on a wall jump: steer into the lane past the wall (the line
  // through the corner and the landing) instead of straight at the landing.
  if (n.via && !b.onGround) {
    let fx = n.x + 0.5 - n.via.x, fz = n.z + 0.5 - n.via.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const t = Math.max(0, (p.x - n.via.x) * fx + (p.z - n.via.z) * fz);
    const ax = n.via.x + fx * (t + 0.9) - p.x, az = n.via.z + fz * (t + 0.9) - p.z;
    a.yaw = Math.atan2(-ax, -az);
  }
  a.pitch = 0;
  const prev = N[i - 1] ?? { x: Math.floor(p.x), z: Math.floor(p.z), top: p.y };
  const span = Math.hypot(n.x - prev.x, n.z - prev.z);
  const rise = n.top - p.y;
  inp.forward = 1;
  inp.sprint = span >= 2.9 || (dist > 4.5 && bt.sk > 0.8);
  if (b.onLadder) { inp.sprint = false; return HOLD; }
  if (b.onGround) {
    if (bt.decided !== i) {
      bt.decided = i;
      const base = MISS[g.opts?.difficulty] ?? MISS.normal;
      // Long jumps are the risky ones, but even short hops go wrong sometimes.
      const risk = span >= 3.5 ? 1.5 : span >= 2.5 ? 1 : 0.35;
      bt.miss = Math.random() < base * risk / bt.sk;
      bt.slop = (Math.random() - 0.5) * 0.5 / bt.sk;      // misjudged landing (m)
      // Line up some jumps first, like a player does.
      if (span >= 2 && Math.random() < 0.3 / bt.sk && !(b.slipperiness(g.world) > 0.61)) bt.wait = 4 + Math.floor(Math.random() * 10);   // (never on ice: it would slide off)
    }
    const ux = dx / (dist || 1), uz = dz / (dist || 1), look = span >= 3.6 || (span >= 3 && rise > 0.4) ? 0.24 : span >= 2.9 ? 0.32 : 0.45;
    const fx = Math.floor(p.x + ux * look), fz = Math.floor(p.z + uz * look), fy = Math.floor(p.y - 0.5);
    const ahead = g.world.solidAt(fx, fy, fz) || g.world.solidAt(fx, fy + 1, fz);
    if (dist < 0.3 && Math.abs(rise) < 0.5) inp.forward = 0;
    // Jump at the edge, at a step up close by, or when a higher station's
    // side is right in front of us (wide roofs: the target is further in).
    else if ((!ahead && dist > 0.7) || (rise > 0.4 && dist < 1.5) || (rise > 0.4 && g.world.solidAt(fx, fy + 1, fz))) { if (!bt.miss) inp.jump = true; }
  } else if (viaOn) {
    // Round a neo wall's corner: keep pushing through, the landing is beyond it.
    inp.forward = 1;
  } else {
    const along = (b.vel.x * dx + b.vel.z * dz) / (dist || 1);
    // Where will we land? Ticks until our feet are back at the target's top
    // (gravity 0.08/tick), and how far we coast meanwhile: brake if that
    // carries us past the target, keep pushing if we'd fall short.
    const h = p.y - n.top, vy = b.vel.y;
    let disc = vy * vy + 0.16 * h;
    let tl = disc >= 0 ? (vy + Math.sqrt(disc)) / 0.08 : 0;
    // Trampoline flights are long and high: count the ticks with the real
    // gravity and drag (0.1, 0.98) instead of the short-hop estimate.
    if (b.bounced) bt.bounceT = g.tickN;
    if (g.tickN - (bt.bounceT ?? -99) < 60) {
      let y = p.y, v = vy, t = 0, top = p.y;
      while (t < 80 && (v > 0 || y > n.top)) { y += v; v = (v - 0.1) * 0.98; t++; top = Math.max(top, y); }
      disc = top < n.top - 0.05 ? -1 : 1;     // we won't get up there: keep pushing (slide up the wall)
      tl = t;
    }
    const reach = along * (1 - Math.pow(0.91, tl)) / 0.09 + bt.slop;   // coasting (plus this jump's misjudgement)
    if (disc < 0) inp.forward = 1;
    else if (reach > dist + 0.2 || dist < 0.3) inp.forward = along > 0.03 ? -1 : 0;
    else if (reach > dist - 0.25) inp.forward = 0;
  }
  return HOLD;
}
