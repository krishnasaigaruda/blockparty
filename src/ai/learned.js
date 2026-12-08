// Learned bots: recording play, training the tiny model in the browser, and
// driving bots with it. Everything stays in this browser (IndexedDB for the
// recordings, localStorage for your trained model); a starter model ships
// with the game (models/<role>.json, recorded from the scripted bots).
//
// Chat commands (see game/commands.js): /ai, /ai record zombie|survivor|off,
// /ai train, /ai bots on|off, /ai clear, /ai export.
import { F, O, MLP, features, labels, decode, trainEpoch } from './policy.js';

const ROLES = ['zombie', 'survivor'];
const KEY = (role) => `bp-ai-model-${role}`;
const models = {};          // role -> MLP | null (loaded)
const loading = {};

// ------------------------------------------------------------ models

// The model shipped in models/ (trained on real play) drives the bots for
// everyone by default; a player's own /ai train result replaces it on their
// machine. /ai bots off turns learned bots off.
export function learnedOn() { try { return localStorage.getItem('bp-ai-bots') !== 'off'; } catch (e) { return true; } }
export function setLearnedOn(on) { try { localStorage.setItem('bp-ai-bots', on ? 'on' : 'off'); } catch (e) { /* private mode */ } }

// Your own trained model if you made one, else the starter model.
export function getModel(role) {
  if (models[role] !== undefined) return models[role];
  if (!loading[role]) {
    loading[role] = (async () => {
      try { const own = localStorage.getItem(KEY(role)); if (own) { models[role] = MLP.fromJSON(JSON.parse(own)); models[role].own = true; return; } } catch (e) { /* fall back */ }
      try {
        const r = await fetch(new URL(`./models/${role}.json`, import.meta.url));
        if (r.ok) { models[role] = MLP.fromJSON(await r.json()); return; }
      } catch (e) { /* no starter model */ }
      models[role] = null;
    })();
  }
  return null;
}

// Run the model for actor a against target t: decoded outputs (see policy.js).
export function act(g, a, t, role) {
  const net = getModel(role);
  if (!net) return null;
  return decode(net.forward(features(g, a, t)));
}

// ------------------------------------------------------------ recordings (IndexedDB)

let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise((res, rej) => {
    const r = indexedDB.open('bp-ai', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('chunks', { autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbP;
}
async function saveChunk(role, x, y, n) {
  const d = await db();
  await new Promise((res, rej) => { const tx = d.transaction('chunks', 'readwrite'); tx.objectStore('chunks').add({ role, n, x: x.buffer.slice(0, n * F * 4), y: y.buffer.slice(0, n * O * 4) }); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
async function allChunks() {
  const d = await db();
  return new Promise((res, rej) => { const out = []; const tx = d.transaction('chunks', 'readonly'); const c = tx.objectStore('chunks').openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push(cur.value); cur.continue(); } else res(out); }; c.onerror = () => rej(c.error); });
}
export async function clearRecordings() { const d = await db(); await new Promise((res) => { const tx = d.transaction('chunks', 'readwrite'); tx.objectStore('chunks').clear(); tx.oncomplete = res; }); }
export async function countRecordings() {
  const out = { zombie: 0, survivor: 0 };
  try { for (const c of await allChunks()) out[c.role] = (out[c.role] ?? 0) + c.n; } catch (e) { /* no db */ }
  return out;
}

// ------------------------------------------------------------ recorder

// Records the local player (and optionally bots, for the starter set) every
// other tick while the infection round is on: what they saw and pressed.
// mode helpers: { phase(g), roleOf(a), targetOf(g, a) }.
// Recording stays on across games (and page reloads) until /ai record off.
export function savedRecording() { try { return localStorage.getItem('bp-ai-rec'); } catch (e) { return null; } }
export function setSavedRecording(role) { try { if (role) localStorage.setItem('bp-ai-rec', role); else localStorage.removeItem('bp-ai-rec'); } catch (e) { /* private mode */ } }

export function installRecorder(g, H) {
  const CH = 400;
  const keep = savedRecording();
  if (keep && !g.aiRec) g.aiRec = { on: true, me: true, role: keep, count: 0 };
  const buf = {};
  const prev = new Map();
  const push = (role, f, l) => {
    const b = (buf[role] ??= { x: new Float32Array(CH * F), y: new Float32Array(CH * O), n: 0 });
    b.x.set(f, b.n * F); b.y.set(l, b.n * O); b.n++;
    g.aiRec.count = (g.aiRec.count ?? 0) + 1;
    if (b.n >= CH) { saveChunk(role, b.x, b.y, b.n).catch((e) => console.warn('[ai] save', e)); buf[role] = null; }
  };
  const sample = (a) => {
    const role = H.roleOf(a);
    const py = prev.get(a.id) ?? a.yaw;
    prev.set(a.id, a.yaw);
    if (!role || !a.alive || (g.aiRec.role && g.aiRec.role !== 'all' && g.aiRec.role !== role && a === g.me)) return;
    const t = H.targetOf(g, a);
    if (!t) return;
    const dist = Math.hypot(t.body.pos.x - a.body.pos.x, t.body.pos.z - a.body.pos.z);
    if (dist > 16 || Math.abs(t.body.pos.y - a.body.pos.y) > 3) return;     // close-range play only
    const attacked = a.swing > 0.82;
    push(role, features(g, a, t), labels(a, py, attacked));
  };
  g.tickHooks.push(() => {
    const R = g.aiRec;
    if (!R?.on || H.phase(g) !== 'play') return;
    if (R.me && g.me) sample(g.me);
    if (R.bots && g.tickN % 2 === 0) for (const a of g.actors.values()) if (a.brain && !a.mob && !g.mode.botAsleep?.(g, a)) sample(a);   // sleeping bots teach nothing
    if (R.me && g.me && g.tickN % 100 === 0) g.hud?.showAction?.(`<b style="color:#ff5a5a">REC</b> learning from your play · ${g.aiRec.count ?? 0} moments`, 1.6);
  });
  g.aiFlush = async () => { for (const [role, b] of Object.entries(buf)) if (b?.n) { await saveChunk(role, b.x, b.y, b.n); buf[role] = null; } };
}

// ------------------------------------------------------------ training

// Trains `role` on every recording (yours and any starter data). Starts from
// the current model so a few of your rounds refine it instead of starting
// over. onProgress(epoch, epochs, loss). Returns { samples, loss }.
export async function train(role, { epochs = 12, onProgress = null, fresh = false } = {}) {
  const chunks = (await allChunks()).filter((c) => c.role === role);
  const n = chunks.reduce((s, c) => s + c.n, 0);
  if (n < 200) throw new Error(`Only ${n} moments recorded as ${role}: play a few more rounds first`);
  const x = new Float32Array(n * F), y = new Float32Array(n * O);
  let k = 0;
  for (const c of chunks) { x.set(new Float32Array(c.x), k * F); y.set(new Float32Array(c.y), k * O); k += c.n; }
  getModel(role);
  await loading[role];
  const base = !fresh && models[role] ? MLP.fromJSON(models[role].toJSON()) : new MLP();
  const opt = { lr: fresh ? 0.003 : 0.0015 };
  let loss = 0;
  for (let e = 0; e < epochs; e++) {
    loss = trainEpoch(base, x, y, n, opt);
    onProgress?.(e + 1, epochs, loss);
    await new Promise((r) => setTimeout(r, 0));     // keep the page responsive
  }
  models[role] = base; base.own = true;
  try { localStorage.setItem(KEY(role), JSON.stringify(base.toJSON())); } catch (e) { console.warn('[ai] could not save the model', e); }
  return { samples: n, loss };
}

export function resetModel(role) { try { localStorage.removeItem(KEY(role)); } catch (e) { /* ignore */ } delete models[role]; delete loading[role]; }
export function exportModel(role) { const m = models[role]; return m ? JSON.stringify(m.toJSON()) : null; }
export { ROLES };

// Every game has its own model, named after the game (e.g. 'dino'); Infection
// keeps 'zombie' and 'survivor'. The model for this game if there is one, else
// the general one ('zombie' for close fights, 'survivor' for moving while shooting).
export function actGame(g, a, t, fallback) {
  const id = g.mode?.id;
  if (id && id !== 'infection') { const o = act(g, a, t, id); if (o) return o; }
  return act(g, a, t, fallback);
}

// Recorder for any game: you (and with /ai record bots, the bots) against the
// nearest enemy: another team's player, anyone in a free-for-all, or a mob.
export function installGameRecorder(g) {
  if (!g.tickHooks || g.mode?.id === 'infection') return;
  installRecorder(g, {
    phase: (gg) => (gg.state === 'playing' ? 'play' : null),
    roleOf: () => g.mode.id,
    targetOf: (gg, a) => {
      let best = null, bd = 16;
      for (const o of gg.actors.values()) {
        if (o === a || !o.alive || o.spectator || !o.body) continue;
        if (!o.mob && a.team != null && a.team >= 0 && o.team === a.team) continue;   // team -1 = everyone for themselves
        if (o.mob && o.def?.passive) continue;
        const dd = Math.hypot(o.body.pos.x - a.body.pos.x, o.body.pos.z - a.body.pos.z);
        if (dd < bd) { bd = dd; best = o; }
      }
      return best;
    },
  });
}
