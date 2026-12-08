// Seasonal event touches in every mode (src/events.js), kept light and
// purely cosmetic (nothing here changes the world or collides):
//  - a gentle tint of the map's horizon and fog toward the event colour,
//  - falling particles around the camera (snow, leaves, petals, embers) via
//    the game's own particle system,
//  - a few event props (Blender models) on open ground,
//  - floating themed collectibles (candy, snowflakes...): walk into one to
//    pick it up; every EARN.picksPerBuck make a Party Buck (capped per day,
//    see profile.collectEventPickup). Each player collects their own.
// runtime.setupView() calls installEventFx(game) once per game.
import * as THREE from 'three';
import { BLOCKS } from '../engine/world/blocks.js';
import { play } from '../engine/audio.js';
import { EARN, currentEvent } from '../events.js';
import { collectEventPickup } from '../profile.js';
import { getEventModel, getStaticEventModel, preloadEventModels } from '../cosmetics/eventmodels.js';
import { glowTexture } from '../engine/render/models.js';

const mulberry = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// Solid, opaque cubes only (not leaves or glass: no props up in the trees).
const full = (id) => { const b = BLOCKS[id]; return !!b && b.solid && b.render === 'cube' && b.opaque !== false && !/leaves|leaf/i.test(b.name ?? ''); };
const empty = (id) => !id || !BLOCKS[id]?.solid;

export function installEventFx(game) {
  const ev = currentEvent();
  if (!ev || !game.world || !game.renderer) return;
  const fx = { ev, props: [], tokens: [], found: 0, placed: false, acc: 0, t: 0, tries: 0 };
  game.eventFx = fx;
  try { tintSky(game, ev); } catch (e) { console.warn('[events] sky tint', e); }
  // Left click breaks a prop (only where the world can be broken: see
  // breakProps). It listens to the mouse itself.
  const onDown = (e) => { if (game.disposed) { removeEventListener('mousedown', onDown, true); return; } if (e.button === 0) fx.click = true; };
  addEventListener('mousedown', onDown, true);
  let ready = false;
  preloadEventModels([...ev.props, ev.token]).then(() => { ready = true; });
  game.frameHooks.push((dt) => {
    if (game.disposed) return;
    fx.t += dt;
    try {
      if (game.mode.id === 'survival') fall(game, fx, dt);   // falling snow / leaves: Survival World only
      if (ready && !fx.placed && game.me && fx.t > 0.5) place(game, fx);
      tokens(game, fx, dt);
      breakProps(game, fx);
    } catch (e) { console.warn('[events] fx', e); fx.placed = true; }
  });
}

// ------------------------------------------------------------ sky

// Push the horizon / fog a quarter of the way toward the event tint. The
// tinted look goes into game.atmosphere, so day cycles keep it.
function tintSky(game, ev) {
  if (!ev.tint) return;
  const r = game.renderer;
  const base = r.scene.background?.clone?.() ?? new THREE.Color('#bfe7ff');
  const hex = `#${base.lerp(new THREE.Color(ev.tint), 0.28).getHexString()}`;
  const w = game.mode.world ?? {};
  game.atmosphere = { sky: w.sky ?? 'day', fog: w.fog ?? [90, 240], ...(game.atmosphere ?? {}), horizon: hex, fogColor: hex };
  r.setAtmosphere(game.atmosphere);
  game.skyBased = false;
}

// ------------------------------------------------------------ falling particles

function fall(game, fx, dt) {
  const ps = game.particles, cam = game.renderer.camera;
  if (!ps || !cam) return;
  const pc = fx.ev.particles;
  fx.acc += dt * pc.rate * 0.8;
  const up = pc.fall < 0;   // embers / sparkles drift upward
  const glow = pc.kind === 'embers' || pc.kind === 'sparkle';
  const size = { snow: 0.07, leaves: 0.1, petals: 0.08, embers: 0.06, sparkle: 0.05 }[pc.kind] ?? 0.08;
  while (fx.acc >= 1) {
    fx.acc -= 1;
    const a = Math.random() * Math.PI * 2, d = 4.5 + Math.random() * 13;   // not right at the eye
    const x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d;
    const y = up ? cam.position.y - 3 + Math.random() * 3 : cam.position.y + 5 + Math.random() * 5;
    const c = pc.colors[Math.floor(Math.random() * pc.colors.length)];
    ps.burst(x, y, z, c, 1, {
      spread: 0.2, dir: { x: (Math.random() - 0.5) * 0.6, y: up ? 1 : -1, z: (Math.random() - 0.5) * 0.6 }, cone: 0.3,
      speed: Math.abs(pc.fall) * 1.6, gravity: up ? -0.05 : 0.25, drag: 0.35, life: up ? [2.5, 4] : [5, 7], size, glow,
    });
  }
}

// ------------------------------------------------------------ props + pickups

// Props break when you hit them: left-click one within reach and it pops.
const _ray = new THREE.Raycaster(), _box = new THREE.Box3(), _hit = new THREE.Vector3();
function breakProps(game, fx) {
  const me = game.me, cam = game.renderer?.camera;
  // Only in games where you can break the world anyway (Survival, Creative,
  // One Block...). In Bed Wars, Sky Wars and other matches props stay put.
  if (!fx.props.length || !me || !cam || game.ui || !game.rules?.breakAll) { fx.click = false; return; }
  const sw = me.swing ?? 0;
  const started = (sw > 0.9 && (fx.lastSwing ?? 0) <= 0.9) || fx.click;
  fx.lastSwing = sw;
  fx.click = false;
  if (!started) return;
  me.swing = Math.max(me.swing ?? 0, 0.95);
  fx.lastSwing = me.swing;
  _ray.setFromCamera({ x: 0, y: 0 }, cam);
  _ray.far = 5.5;
  let best = -1, bd = Infinity;
  fx.props.forEach((m, i) => { _box.setFromObject(m); if (_ray.ray.intersectBox(_box, _hit)) { const d = _hit.distanceTo(cam.position); if (d < bd && d <= 5.5) { bd = d; best = i; } } });
  if (best < 0) return;
  const m = fx.props[best];
  _box.setFromObject(m);
  const c = _box.getCenter(new THREE.Vector3());
  game.particles?.burst?.(c.x, c.y, c.z, fx.ev.cur.rgb ?? [255, 255, 255], 24, { spread: 0.6, speed: 4 });
  try { game.play?.('break'); } catch (e) { /* no sound */ }
  game.fx.remove(m);
  fx.props.splice(best, 1);
}

// Open, flat ground with sky above: [x, y, z] (y = the air cell to stand in).
function findSpots(game, n, r, minGap, avoid) {
  const w = game.world, out = [];
  const me = game.me?.pos;
  const chunked = !!w.chunked;
  const sx = chunked ? 0 : w.sx, sz = chunked ? 0 : w.sz, sy = w.sy ?? 64;
  for (let tries = 0; tries < n * 40 && out.length < n; tries++) {
    let x, z;
    if (chunked) { const a = r() * Math.PI * 2, d = 6 + r() * 26; x = Math.floor(me.x + Math.cos(a) * d); z = Math.floor(me.z + Math.sin(a) * d); }
    else { x = 2 + Math.floor(r() * (sx - 4)); z = 2 + Math.floor(r() * (sz - 4)); }
    // Highest solid block in the column.
    let y = Math.min(sy - 2, chunked ? Math.floor(me.y) + 24 : sy - 2);
    while (y > 1 && empty(w.get(x, y, z))) y--;
    if (y <= 1 || !full(w.get(x, y, z))) continue;
    // Flat 3x3 floor with 3 clear cells above (keeps props off ledges and out of corridors).
    let ok = true;
    for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) {
      if (!full(w.get(x + dx, y, z + dz))) ok = false;
      for (let h = 1; h <= 3 && ok; h++) if (w.get(x + dx, y + h, z + dz)) ok = false;
    }
    if (!ok) continue;
    const p = [x + 0.5, y + 1, z + 0.5];
    if (me && Math.hypot(p[0] - me.x, p[2] - me.z) < 4) continue;
    if ([...out, ...avoid].some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < minGap)) continue;
    out.push(p);
  }
  return out;
}

function place(game, fx) {
  fx.tries++;
  if (game.world.chunked && fx.tries < 60) return;   // let the chunks around you load first
  fx.placed = true;
  const r = mulberry((game.seed ?? 1) * 31 + 7);
  const ev = fx.ev;
  const big = new Set(['ev_pine', 'ev_feast_table', 'ev_umbrella', 'ev_palm', 'ev_scarecrow']);
  // Custom Games start as a blank canvas: no event props there.
  const spots = game.mode.id === 'custom' ? [] : findSpots(game, 9, r, 7, []);
  spots.forEach((p, i) => {
    const name = ev.props[i % ev.props.length];
    const m = getStaticEventModel(name);   // merged: a few draw calls per prop
    if (!m) return;
    m.position.set(p[0], p[1], p[2]);
    m.rotation.y = Math.floor(r() * 4) * Math.PI / 2 + (r() - 0.5) * 0.4;
    m.scale.setScalar(big.has(name) ? 1.0 : 1.35);
    m.traverse((o) => { o.castShadow = false; });
    game.fx.add(m);
    fx.props.push(m);
  });
  // Pickups (Custom Games pay nothing, so no pickups there either).
  if (game.mode.id !== 'survival') return;   // collectibles (snowflakes etc.): Survival World only
  const tok = findSpots(game, EARN.pickupsPerMap, mulberry((game.seed ?? 1) * 17 + 3 + Date.now() % 997), 5, spots);
  const halo = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(`rgb(${ev.cur.rgb.join(',')})`), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const p of tok) {
    const g = new THREE.Group();
    const m = getEventModel(ev.token);
    if (m) { m.scale.setScalar(1.6); g.add(m); }
    const s = new THREE.Sprite(halo);
    s.scale.setScalar(1.6);
    g.add(s);
    g.position.set(p[0], p[1] + 0.7, p[2]);
    g.userData.base = p[1] + 0.7;
    g.userData.ph = Math.random() * 6;
    game.fx.add(g);
    fx.tokens.push(g);
  }
}

function tokens(game, fx, dt) {
  if (!fx.tokens.length) return;
  const me = game.me, pos = me?.pos;
  for (let i = fx.tokens.length - 1; i >= 0; i--) {
    const g = fx.tokens[i];
    g.rotation.y += dt * 1.8;
    g.position.y = g.userData.base + Math.sin(fx.t * 2.4 + g.userData.ph) * 0.15;
    if (!pos || me.dead || game.state === 'ended') continue;
    const dx = g.position.x - pos.x, dz = g.position.z - pos.z, dy = g.position.y - (pos.y + 0.9);
    if (dx * dx + dz * dz > 1.3 * 1.3 || Math.abs(dy) > 1.6) continue;
    // Picked up.
    game.fx.remove(g);
    fx.tokens.splice(i, 1);
    fx.found++;
    const got = collectEventPickup(fx.ev.id);
    play(got.buck ? 'ding' : 'coin');
    game.particles?.burst(g.position.x, g.position.y, g.position.z, fx.ev.cur.rgb, got.buck ? 30 : 14, { spread: 0.2, speed: 3, glow: true });
    const left = `${fx.found}/${fx.found + fx.tokens.length} on this map`;
    game.hud?.showTip?.(got.buck ? `<b>+1 Party Buck!</b> for ${EARN.picksPerBuck} ${fx.ev.cur.plural.toLowerCase()} · ${left}`
      : got.capped ? `${fx.ev.cur.name} found · ${left} · Party Bucks from ${fx.ev.cur.plural.toLowerCase()} are maxed for today`
        : `${fx.ev.cur.name} found · ${got.toNext} more for a Party Buck · ${left}`, 2.5);
  }
}
