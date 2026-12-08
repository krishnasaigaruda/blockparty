// The full F3 screen (press F3 again after the coordinates box): game,
// performance, position, what you look at, world and network details.
// runtime.updateCoords() calls debugHTML(game, dt) a few times a second.
import { BLOCKS } from '../engine/world/blocks.js';
import { esc } from './hud.js';

const DIRS = ['South', 'South-West', 'West', 'North-West', 'North', 'North-East', 'East', 'South-East'];
const fpsState = { ema: 16.7, lo: 999, loT: 0 };

// Called every frame (cheap) so the FPS figures are smooth.
export function trackFrame(dt) {
  const ms = Math.max(1, dt * 1000);
  fpsState.ema += (ms - fpsState.ema) * 0.05;
  fpsState.loT += dt;
  fpsState.lo = Math.min(fpsState.lo, 1000 / ms);
  if (fpsState.loT > 3) { fpsState.loT = 0; fpsState.lo = 1000 / ms; }
}

const row = (k, v) => `<div><b>${k}</b> ${v}</div>`;

export function debugHTML(g) {
  const me = g.me, b = me.body, v = b.vel;
  const o = g.coordOffset?.() ?? 0, P = b.pos;
  const p = { x: P.x - o, y: P.y, z: P.z - o };
  const yawDeg = ((me.yaw * 180 / Math.PI) % 360 + 360) % 360;
  const facing = DIRS[Math.round(yawDeg / 45) % 8];
  const R = g.renderer, gl = R?.gl;
  const info = gl?.info;
  const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
  const feet = BLOCKS[g.world?.get?.(Math.floor(P.x), by, Math.floor(P.z))]?.name ?? 'Air';
  const t = g.target;
  const eye = g.eye?.();
  const dist = t && eye ? Math.hypot(t.x + 0.5 - eye.x, t.y + 0.5 - eye.y, t.z + 0.5 - eye.z).toFixed(1) : null;
  const tx = t ? t.x - o : 0, tz = t ? t.z - o : 0;
  const mem = performance.memory ? `${Math.round(performance.memory.usedJSHeapSize / 1048576)} / ${Math.round(performance.memory.jsHeapSizeLimit / 1048576)} MB` : 'n/a';
  let humans = 0, bots = 0, mobs = 0;
  for (const a of g.actors.values()) { if (a.mob) mobs++; else if (a.human) humans++; else bots++; }
  const held = me.inv?.held?.();
  const day = g.timeOfDay != null ? `${Math.floor((g.timeOfDay % 1) * 24)}:${String(Math.floor(((g.timeOfDay * 24) % 1) * 60)).padStart(2, '0')}` : 'n/a';
  let biome = null;
  try { biome = g.map?.terrain?.biome && g.mode.biomeNames ? g.mode.biomeNames[g.map.terrain.biome(P.x, P.z)] : null; } catch (e) { biome = null; }
  const role = g.role === 'client' ? 'Joined (client)' : g.net ? 'Host' : 'Offline';
  const ping = g.role === 'client' && g.ping != null ? `${Math.round(g.ping)} ms` : null;
  const q = R?.q;
  const L = [];
  L.push(`<div class="f3-h">BlockParty 1.0 · ${esc(g.mode.name ?? g.mode.id)}${g.map?.name ? ` · ${esc(g.map.name)}` : ''}</div>`);
  L.push(row('FPS', `${Math.round(1000 / fpsState.ema)} (${fpsState.ema.toFixed(1)} ms) · low ${Math.round(fpsState.lo)}`));
  const ri = R?.frameInfo ?? info?.render;
  if (info) L.push(row('Render', `${ri.calls} draws · ${(ri.triangles / 1000).toFixed(1)}k tris · ${info.memory.geometries} geos · ${info.memory.textures} tex`)); else if (false) L.push(row('Render', `${info.render.calls} draws · ${(info.render.triangles / 1000).toFixed(1)}k tris · ${info.memory.geometries} geos · ${info.memory.textures} tex`));
  if (R) L.push(row('Quality', `${(R.ratio ?? 1).toFixed(2)}x res${q?.cheapShadows ? ' · low shadows' : ''}`));
  L.push(row('Memory', mem));
  L.push('<div class="f3-gap"></div>');
  L.push(row('XYZ', `${p.x.toFixed(3)} / ${p.y.toFixed(3)} / ${p.z.toFixed(3)}`));
  L.push(row('Block', `${bx} ${by} ${bz} · chunk ${bx >> 4} ${by >> 4} ${bz >> 4}`));
  L.push(row('Facing', `${facing} · yaw ${yawDeg.toFixed(1)} · pitch ${(-me.pitch * 180 / Math.PI).toFixed(1)}`));
  L.push(row('Speed', `${(Math.hypot(v.x, v.z) * 20).toFixed(2)} b/s · fall ${(v.y * 20).toFixed(2)}`));
  L.push(row('State', [b.onGround ? 'on ground' : 'in air', b.flying ? 'flying' : '', b.sneaking ? 'sneaking' : '', b.inWater ? 'in water' : '', b.inLava ? 'in lava' : '', b.onLadder ? 'on ladder' : ''].filter(Boolean).join(' · ')));
  L.push(row('Standing in', esc(feet)));
  if (biome) L.push(row('Biome', esc(String(biome))));
  L.push(row('Health', `${Math.round(me.hp)} / ${me.maxHp}${me.food != null ? ` · food ${Math.round(me.food)}` : ''}`));
  if (held) L.push(row('Holding', `${esc(held.id)} x${held.count}`));
  L.push('<div class="f3-gap"></div>');
  if (t) L.push(row('Looking at', `${esc(BLOCKS[t.id]?.name ?? '?')} (#${t.id}) · ${tx} ${t.y} ${tz}${dist ? ` · ${dist} away` : ''}`));
  L.push(row('Time', `${day}${g.data?.day != null ? ` · day ${g.data.day}` : ''}`));
  if (g.seed != null) L.push(row('Seed', String(g.seed)));
  L.push(row('Players', `${humans} people · ${bots} bots · ${mobs} creatures`));
  L.push(row('Network', `${role}${g.roomCode ? ` · room ${esc(g.roomCode)}` : ''}${ping ? ` · ping ${ping}` : ''}${g.net?.count != null && g.role !== 'client' ? ` · ${g.net.count} links` : ''}`));
  L.push(`<div class="f3-tip">F3 again to hide</div>`);
  return L.join('');
}
