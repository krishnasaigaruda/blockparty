// Installed mods, kept in this browser (localStorage "bp-mods"): a list of
// { id, enabled, installed, manifest }. Only validated manifests are stored.
import { validateMod } from './schema.js';

const KEY = 'bp-mods';
// Modes where mods load: your own worlds (solo, or friends joining them).
// Joiners are asked before the host's mods load (src/mods/game.js).
export const MOD_MODES = new Set(['survival', 'oneblock', 'skyblock', 'creative', 'custom']);
// Example mods shipped with the game (one-click install in the MODS window).
export const EXAMPLES = [
  { file: 'glowing_caves.bpmod', name: 'Glowing Caves', blurb: 'Glowing crystal blocks, lamps and Glowgoo, a slow, safe, glowing liquid.' },
  { file: 'fire_lizards.bpmod', name: 'Fire Lizards', blurb: 'Lizards that live in lava, cannot burn, and drop Ember Scales.' },
  { file: 'trail_kit.bpmod', name: 'Trail Kit', blurb: 'Flint tools, a hunting knife, trail food and recipes for all of it.' },
];

export function listMods() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((m) => m && m.manifest && m.id) : []; } catch { return []; }
}
function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); return null; } catch (e) { return 'Not enough storage space in this browser for that mod. Remove another mod first.'; }
}

// Install (or update) from text or an object. Returns { ok, errors, mod }.
export function installMod(input) {
  const r = validateMod(input);
  if (!r.ok) return r;
  const list = listMods();
  const i = list.findIndex((m) => m.id === r.mod.id);
  const entry = { id: r.mod.id, enabled: i >= 0 ? list[i].enabled : true, installed: Date.now(), manifest: r.mod };
  if (i >= 0) list[i] = entry; else list.push(entry);
  const err = save(list);
  return err ? { ok: false, errors: [err], mod: null } : { ok: true, errors: [], mod: r.mod, updated: i >= 0 };
}

export function setEnabled(id, on) {
  const list = listMods();
  const m = list.find((x) => x.id === id);
  if (m) { m.enabled = !!on; save(list); }
}
export function removeMod(id) { save(listMods().filter((m) => m.id !== id)); }
export const enabledManifests = () => listMods().filter((m) => m.enabled).map((m) => m.manifest);

export async function fetchExample(file) {
  const res = await fetch(new URL(`../../assets/mods/${file}`, import.meta.url));
  if (!res.ok) throw new Error(`Could not load ${file}`);
  return res.text();
}
