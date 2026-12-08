// Block interactions every mode gets (after the mode's own onInteract):
// doors open and close, chairs / stools / benches / sofas can be sat on,
// kitchen cabinets and ovens are storage. Clients ask the host for door
// changes ({ t: 'act', kind: 'iblock' }); sitting is local to each player.
import { BLOCKS } from '../engine/world/blocks.js';

const isDoor = (b) => /Door Panel/.test(b?.name ?? '');
const isSeat = (b) => /\b(Chair|Stool|Bench|Sofa)\b/.test(b?.name ?? '');
const isStore = (b) => /^(Kitchen Oven|Countertop Oven|Cold Cabinet|Steel Cold Cabinet|Game Cabinet)$/.test(b?.name ?? '');
const isTalk = (b) => /^(Desk Computer)$/.test(b?.name ?? '');

export function canInteract(id) { const b = BLOCKS[id]; return isDoor(b) || isSeat(b) || isStore(b) || isTalk(b); }
export function interactHint(id) {
  const b = BLOCKS[id];
  return isDoor(b) ? 'Open / close' : isSeat(b) ? 'Sit' : isStore(b) ? 'Open' : isTalk(b) ? 'Use' : null;
}

// Returns true when the click was an interaction.
export function interactBlock(g, a, t) {
  const b = BLOCKS[t?.id];
  if (!b) return false;
  if (isDoor(b)) {
    a.swing = 0.6;
    if (g.role === 'client') g.net.send({ t: 'act', kind: 'iblock', x: t.x, y: t.y, z: t.z });
    else toggleDoor(g, t.x, t.y, t.z);
    return true;
  }
  if (isSeat(b)) { sit(g, a, t.x, t.y, t.z); return true; }
  if (isStore(b)) { g.openChest(t.x, t.y, t.z); return true; }
  if (isTalk(b)) { g.action?.(a, `<b>${b.name}</b> · it hums and shows a blocky screensaver`, 2); return true; }
  return false;
}

// Host: swing a door (and the door cell above / below it) a quarter turn.
// Door panels come in 4 facings (base + f); open = facing + 1, remembered
// so closing puts it back exactly.
export function toggleDoor(g, x, y, z) {
  const w = g.world;
  const open = (g.doorState ??= new Map());
  const cells = [[x, y, z]];
  for (const dy of [1, -1]) { let yy = y + dy; while (isDoor(BLOCKS[w.get(x, yy, z)]) && cells.length < 4) { cells.push([x, yy, z]); yy += dy; } }
  for (const [cx, cy, cz] of cells) {
    const id = w.get(cx, cy, cz), b = BLOCKS[id];
    const base = b.variantOf ?? id, f = id - base, k = `${cx},${cy},${cz}`;
    const nid = open.has(k) ? base + open.get(k) : base + ((f + 1) % 4);
    if (open.has(k)) open.delete(k); else open.set(k, f);
    w.set(cx, cy, cz, nid, w.isPlaced?.(cx, cy, cz));
    g.broadcastBlock?.(cx, cy, cz);
  }
  g.fxAll?.({ k: 'sound', name: 'click', at: { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, r: 12 });
}

// Sit: snap onto the seat; moving, jumping or sneaking stands you up.
function sit(g, a, x, y, z) {
  if (a.data.seat) { a.data.seat = null; return; }
  a.data.seat = { x: x + 0.5, y: y + 0.45, z: z + 0.5, t: g.tickN };
  a.body.pos.x = x + 0.5; a.body.pos.y = y + 0.45; a.body.pos.z = z + 0.5;
  a.body.vel.x = a.body.vel.y = a.body.vel.z = 0;
  if (a === g.me) g.action?.(a, 'Sitting · move or jump to stand up', 1.6);
}

// Every tick: keep seated players on their seat until they move.
export function installInteract(g) {
  g.tickHooks?.push(() => {
    for (const a of g.actors.values()) {
      const s = a.data?.seat;
      if (!s || !a.body) continue;
      const inp = a.input ?? {};
      const moved = g.tickN - s.t > 6 && (inp.forward || inp.strafe || inp.jump || inp.sneak);
      if (moved || !a.alive || !canInteract(g.world.get(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z)))) { a.data.seat = null; continue; }
      a.body.pos.x = s.x; a.body.pos.y = s.y; a.body.pos.z = s.z;
      a.body.vel.x = a.body.vel.y = a.body.vel.z = 0;
    }
  });
}
