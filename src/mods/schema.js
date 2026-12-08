// MOD FORMAT: the schema and validator for BlockParty mods.
//
// A mod is ONE JSON file (.json or .bpmod): a manifest with blocks, items,
// recipes, smelting, mobs and an optional script (JavaScript source as a
// string, run only inside the command-block Web Worker sandbox, never on the
// page). This file is pure data + checks (no DOM, no Three.js) so the hub, the
// game and the docs can all use it. The docs reference tables are generated
// from FIELDS below, so they always match what the validator accepts.

export const FORMAT_VERSION = 1;
export const LIMITS = {
  fileBytes: 600000,     // a whole mod file
  blocks: 64, items: 64, recipes: 128, smelting: 64, mobs: 16,
  scriptChars: 60000,
  pngBytes: 60000,       // one PNG data URL texture
  mobBoxes: 40,
};
export const TOOLS = ['pickaxe', 'axe', 'shovel', 'none'];
export const ITEM_KINDS = ['resource', 'food', 'sword', 'pickaxe', 'axe', 'shovel', 'throw', 'potion'];
export const THROWS = ['snowball', 'egg', 'fireball', 'orb', 'splash'];
export const EFFECTS = ['speed', 'jump', 'regen', 'strength', 'fire_res', 'night', 'slow', 'poison', 'levitate', 'invis'];
export const PATTERNS = ['noise', 'smooth', 'bricks', 'planks', 'stone', 'ore', 'stripes', 'dots', 'crystal', 'glow', 'liquid', 'leaves'];
export const HOSTILE = ['always', 'night', 'provoked', 'never'];
export const SPAWN_WHERE = ['surface', 'cave', 'water', 'lava', 'anywhere'];
export const SPAWN_TIME = ['any', 'day', 'night'];

// Every field the validator knows. type: string | id | bool | number | int |
// enum | color | ref | texture | list | object. desc is shown in the docs.
export const FIELDS = {
  manifest: [
    { k: 'id', type: 'id', req: true, desc: 'Unique mod id: lowercase letters, digits and _, 2 to 24 characters, starting with a letter. Everything in the mod is named "id:key".' },
    { k: 'name', type: 'string', req: true, max: 40, desc: 'Name shown in the MODS list.' },
    { k: 'version', type: 'string', max: 16, def: '1.0.0', desc: 'Your version number, free text.' },
    { k: 'author', type: 'string', max: 40, def: '', desc: 'Who made it.' },
    { k: 'description', type: 'string', max: 300, def: '', desc: 'One or two sentences about the mod.' },
    { k: 'blocks', type: 'list', of: 'block', max: LIMITS.blocks, def: [], desc: `New blocks and liquids (up to ${LIMITS.blocks}).` },
    { k: 'items', type: 'list', of: 'item', max: LIMITS.items, def: [], desc: `New items (up to ${LIMITS.items}).` },
    { k: 'recipes', type: 'list', of: 'recipe', max: LIMITS.recipes, def: [], desc: `Crafting recipes (up to ${LIMITS.recipes}).` },
    { k: 'smelting', type: 'object', of: 'ref', max: LIMITS.smelting, def: {}, desc: 'Furnace recipes: { "what goes in": "what comes out" }.' },
    { k: 'mobs', type: 'list', of: 'mob', max: LIMITS.mobs, def: [], desc: `New creatures (up to ${LIMITS.mobs}).` },
    { k: 'script', type: 'string', max: LIMITS.scriptChars, def: '', desc: 'Optional JavaScript, run in the sandbox on the host (see Mod scripts).' },
  ],
  block: [
    { k: 'key', type: 'id', req: true, desc: 'Name inside the mod. The block is "modid:key" everywhere else.' },
    { k: 'name', type: 'string', req: true, max: 40, desc: 'Name shown in the game.' },
    { k: 'texture', type: 'texture', req: true, desc: 'Texture of every face (see Textures).' },
    { k: 'top', type: 'texture', desc: 'Texture for the top face only.' },
    { k: 'bottom', type: 'texture', desc: 'Texture for the bottom face only.' },
    { k: 'side', type: 'texture', desc: 'Texture for the four sides only.' },
    { k: 'solid', type: 'bool', def: true, desc: 'You collide with it. false = walk through it.' },
    { k: 'transparent', type: 'bool', def: false, desc: 'See-through like glass (see-through pixels in the texture show what is behind).' },
    { k: 'cross', type: 'bool', def: false, desc: 'Drawn as two crossed sheets like a flower or grass (implies not solid).' },
    { k: 'light', type: 'int', min: 0, max: 15, def: 0, desc: 'Light level 0-15. Bright pixels of a lit block glow and it gets a soft halo.' },
    { k: 'lightColor', type: 'color', def: '#ffd890', desc: 'Colour of the halo around a lit block.' },
    { k: 'hardness', type: 'number', min: 0, max: 50, def: 1.5, desc: 'How long it takes to break (stone is 1.5, dirt 0.5, 0 breaks at once).' },
    { k: 'tool', type: 'enum', values: TOOLS, def: 'none', desc: 'The tool that breaks it fast.' },
    { k: 'needsTool', type: 'bool', def: false, desc: 'Only drops something when broken with the right tool.' },
    { k: 'drop', type: 'ref', def: null, desc: 'What it drops: an item or block id, "none", or leave it out to drop itself.' },
    { k: 'damage', type: 'number', min: 0, max: 20, def: 0, desc: 'Hurts anyone touching it, in half-hearts per half second (like a cactus).' },
    { k: 'bounce', type: 'number', min: 0, max: 3, def: 0, desc: 'Launches players who land on it.' },
    { k: 'slip', type: 'number', min: 0.2, max: 0.99, def: 0.6, desc: 'Floor grip: 0.6 normal, 0.98 ice.' },
    { k: 'liquid', type: 'object', of: 'liquid', def: null, desc: 'Makes the block a LIQUID that flows (see Liquids). Leave out for a normal block.' },
  ],
  liquid: [
    { k: 'spread', type: 'int', min: 1, max: 4, def: 3, desc: 'How many blocks it flows sideways from a source (water 4, lava 2).' },
    { k: 'speed', type: 'int', min: 1, max: 60, def: 8, desc: 'Ticks between flow steps: smaller is faster (water 5, lava 18; 20 ticks = 1 second).' },
    { k: 'damage', type: 'number', min: 0, max: 20, def: 0, desc: 'Damage per half second to anyone inside, in half-hearts. 0 = safe to swim in.' },
    { k: 'burns', type: 'bool', def: false, desc: 'Sets you on fire like lava (water puts it out; Fire Resistance blocks it).' },
    { k: 'bucket', type: 'bool', def: true, desc: 'Adds a "Bucket of ..." item. Scoop the liquid with an empty bucket and pour it anywhere.' },
  ],
  item: [
    { k: 'key', type: 'id', req: true, desc: 'Name inside the mod; the item id is "modid:key".' },
    { k: 'name', type: 'string', req: true, max: 40, desc: 'Name shown in the game.' },
    { k: 'kind', type: 'enum', values: ITEM_KINDS, def: 'resource', desc: 'What it is: crafting material, food, weapon, tool, something to throw, or a potion.' },
    { k: 'sprite', type: 'string', max: 24, def: null, desc: 'One of the built-in icon shapes (see the Icon shapes list), recoloured with "color". Ignored when "pixels" is given.' },
    { k: 'color', type: 'color', def: '#c8c8d0', desc: 'Main colour of a built-in icon shape (light and dark shades are made from it).' },
    { k: 'pixels', type: 'pixels', def: null, desc: 'Your own 16x16 icon: 16 strings of 16 characters, each a key of "palette" or "." for empty.' },
    { k: 'palette', type: 'palette', def: null, desc: 'Colours for "pixels": { "a": "#ffffff", ... }, single characters only.' },
    { k: 'stack', type: 'int', min: 1, max: 64, def: 64, desc: 'How many fit in one slot (weapons and tools are always 1).' },
    { k: 'damage', type: 'number', min: 0, max: 40, def: 1, desc: 'Weapons and tools: damage per hit in half-hearts (iron sword 6).' },
    { k: 'knockback', type: 'number', min: 0, max: 3, def: 0, desc: 'Weapons: extra knockback.' },
    { k: 'tier', type: 'int', min: 0, max: 4, def: 1, desc: 'Tools: 0 wood, 1 stone, 2 iron, 3 diamond, 4 better than diamond.' },
    { k: 'speed', type: 'number', min: 1, max: 40, def: 6, desc: 'Tools: mining speed (stone 5, iron 8, diamond 12).' },
    { k: 'food', type: 'int', min: 1, max: 20, def: 4, desc: 'Food: hunger points filled (bread 5, steak 8).' },
    { k: 'saturation', type: 'number', min: 0, max: 20, def: 2, desc: 'Food: how long it keeps you full.' },
    { k: 'effect', type: 'object', of: 'effect', def: null, desc: 'Food, potions and splash throws: a status effect it gives.' },
    { k: 'throw', type: 'enum', values: THROWS, def: 'snowball', desc: 'Throw items: how it behaves when it lands.' },
    { k: 'hint', type: 'string', max: 120, def: '', desc: 'One line of help shown when you hold it.' },
  ],
  effect: [
    { k: 'name', type: 'enum', values: EFFECTS, req: true, desc: 'Which effect.' },
    { k: 'seconds', type: 'number', min: 1, max: 600, def: 30, desc: 'How long it lasts.' },
    { k: 'level', type: 'int', min: 1, max: 5, def: 1, desc: 'Strength 1-5.' },
  ],
  recipe: [
    { k: 'out', type: 'ref', req: true, desc: 'What it makes (item or block id).' },
    { k: 'count', type: 'int', min: 1, max: 64, def: 1, desc: 'How many it makes.' },
    { k: 'shape', type: 'shape', def: null, desc: 'Shaped recipe: 1-3 rows of 1-3 letters, space = empty, e.g. ["GG", "GG"]. Needs "keys". Bigger than 2x2 needs a Crafting Table.' },
    { k: 'keys', type: 'object', of: 'ref', max: 9, def: null, desc: 'What each letter in "shape" stands for: { "G": "modid:glow_shard" }.' },
    { k: 'bag', type: 'bag', def: null, desc: 'Shapeless recipe instead of shape: [["stick", 1], ["coal", 1]] in any arrangement.' },
  ],
  mob: [
    { k: 'key', type: 'id', req: true, desc: 'Name inside the mod; the mob is "modid:key" (also in spawn(...) scripts and the Summon menu).' },
    { k: 'name', type: 'string', req: true, max: 40, desc: 'Name shown in the game.' },
    { k: 'hp', type: 'number', min: 1, max: 500, def: 20, desc: 'Health in half-hearts (a zombie has 20).' },
    { k: 'damage', type: 'number', min: 0, max: 40, def: 3, desc: 'Damage per bite or hit, in half-hearts.' },
    { k: 'speed', type: 'number', min: 0.2, max: 2, def: 0.8, desc: 'Walking speed (zombie 0.75, raptor 1.35).' },
    { k: 'hostile', type: 'enum', values: HOSTILE, def: 'always', desc: 'Attacks players always, only at night, only when hit first, or never (a peaceful animal).' },
    { k: 'width', type: 'number', min: 0.3, max: 3, def: 0.8, desc: 'Body width in blocks (for collisions).' },
    { k: 'height', type: 'number', min: 0.3, max: 4, def: 1, desc: 'Body height in blocks.' },
    { k: 'boxes', type: 'boxes', req: true, desc: `The model: up to ${LIMITS.mobBoxes} boxes [w, h, d, "#colour", x, y, z, part?] in 1/16 block units; x, y, z is the centre of the box (x/z from the middle of the mob, y up from its feet). part animates it: head, legFL, legFR, legBL, legBR, wingL, wingR, tail.` },
    { k: 'drops', type: 'drops', def: [], desc: 'Drops when killed: [["item", min, max], ...].' },
    { k: 'rareDrops', type: 'chances', def: [], desc: 'Rare drops: [["item", chance 0-1], ...].' },
    { k: 'swims', type: 'bool', def: false, desc: 'Lives in liquid: it stays in the water or lava it spawned in and paddles about instead of walking off.' },
    { k: 'fireImmune', type: 'bool', def: false, desc: 'Lava, fire and burning do not hurt it (otherwise lava hurts it like anyone).' },
    { k: 'burnsInDay', type: 'bool', def: false, desc: 'Takes damage in sunlight like a zombie.' },
    { k: 'fly', type: 'bool', def: false, desc: 'Flies instead of walking.' },
    { k: 'spawn', type: 'object', of: 'spawn', def: null, desc: 'Where it appears on its own in Survival World. Leave out to only summon it (Creative M menu, scripts).' },
  ],
  spawn: [
    { k: 'where', type: 'enum', values: SPAWN_WHERE, def: 'surface', desc: 'surface (open sky), cave (underground), water or lava (inside it), anywhere.' },
    { k: 'time', type: 'enum', values: SPAWN_TIME, def: 'any', desc: 'Only by day, only at night, or any time.' },
    { k: 'chance', type: 'number', min: 0, max: 1, def: 0.2, desc: 'Chance per check (one check about every 5 seconds per player).' },
    { k: 'max', type: 'int', min: 1, max: 20, def: 4, desc: 'At most this many alive at once.' },
    { k: 'group', type: 'range', min: 1, max: 6, def: [1, 2], desc: 'How many come together: [min, max].' },
  ],
  texture: [
    { k: '(string)', type: 'color', desc: 'Shortcut: "#4fd6a0" is a speckled block of that colour.' },
    { k: 'colors', type: 'colors', desc: '1 to 4 colours, light to dark, e.g. ["#a8ffe0", "#3fd6a0", "#1f7a5a"].' },
    { k: 'pattern', type: 'enum', values: PATTERNS, def: 'noise', desc: 'How the colours are painted.' },
    { k: 'pixels', type: 'pixels', desc: 'Your own 16x16 picture: 16 strings of 16 palette keys ("." = see-through). Scaled up crisply.' },
    { k: 'palette', type: 'palette', desc: 'Colours for "pixels".' },
    { k: 'png', type: 'png', desc: `A data:image/png;base64,... picture, square, up to ${Math.round(LIMITS.pngBytes / 1000)} KB. Scaled to 64x64.` },
  ],
};

// ------------------------------------------------------------ checks

const ID_RE = /^[a-z][a-z0-9_]{1,23}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const REF_RE = /^([a-z][a-z0-9_]{1,23}:[a-z][a-z0-9_]{1,23}|block:[A-Za-z0-9_]{1,40}|[a-z][a-z0-9_]{0,39}|none)$/;

function checkValue(f, v, path, errs, ctx) {
  const bad = (msg) => { errs.push(`${path}: ${msg}`); return undefined; };
  switch (f.type) {
    case 'string': if (typeof v !== 'string') return bad('should be text'); if (f.max && v.length > f.max) return bad(`is too long (at most ${f.max} characters)`); return v;
    case 'id': if (typeof v !== 'string' || !ID_RE.test(v)) return bad(`"${String(v).slice(0, 30)}" is not a valid id (lowercase letters, digits and _, 2-24 characters, starting with a letter)`); return v;
    case 'bool': if (typeof v !== 'boolean') return bad('should be true or false'); return v;
    case 'number': case 'int': {
      if (typeof v !== 'number' || !Number.isFinite(v)) return bad('should be a number');
      if (f.type === 'int' && !Number.isInteger(v)) return bad('should be a whole number');
      if (f.min != null && v < f.min) return bad(`should be at least ${f.min}`);
      if (f.max != null && v > f.max) return bad(`should be at most ${f.max}`);
      return v;
    }
    case 'enum': if (!f.values.includes(v)) return bad(`"${String(v).slice(0, 30)}" is not one of: ${f.values.join(', ')}`); return v;
    case 'color': if (typeof v !== 'string' || !COLOR_RE.test(v)) return bad('should be a colour like "#ff8800"'); return v.toLowerCase();
    case 'colors': if (!Array.isArray(v) || !v.length || v.length > 4 || !v.every((c) => typeof c === 'string' && COLOR_RE.test(c))) return bad('should be a list of 1 to 4 colours like ["#a8ffe0", "#3fd6a0"]'); return v.map((c) => c.toLowerCase());
    case 'ref': if (v === null) return null; if (typeof v !== 'string' || !REF_RE.test(v)) return bad(`"${String(v).slice(0, 40)}" is not an item or block id (use "stick", "block:STONE" or "${ctx.id || 'modid'}:key")`); return v;
    case 'range': if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isInteger) || v[0] < f.min || v[1] > f.max || v[0] > v[1]) return bad(`should be [min, max] whole numbers between ${f.min} and ${f.max}`); return v;
    case 'pixels': {
      if (!Array.isArray(v) || v.length !== 16 || !v.every((r) => typeof r === 'string' && [...r].length === 16)) return bad('should be 16 strings of exactly 16 characters');
      return v;
    }
    case 'palette': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return bad('should be an object like { "a": "#ffffff" }');
      const out = {};
      for (const [k, c] of Object.entries(v)) {
        if (k.length !== 1 || k === '.') return bad(`key "${k.slice(0, 8)}" should be a single character (not ".")`);
        if (typeof c !== 'string' || !COLOR_RE.test(c)) return bad(`colour for "${k}" should look like "#ff8800"`);
        out[k] = c.toLowerCase();
      }
      if (Object.keys(out).length > 16) return bad('has more than 16 colours');
      return out;
    }
    case 'png': if (typeof v !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v)) return bad('should be a data:image/png;base64,... string'); if (v.length > LIMITS.pngBytes * 1.37) return bad(`is too big (at most ${Math.round(LIMITS.pngBytes / 1000)} KB)`); return v;
    case 'texture': return checkTexture(v, path, errs);
    case 'shape': {
      if (!Array.isArray(v) || !v.length || v.length > 3 || !v.every((r) => typeof r === 'string' && r.length >= 1 && r.length <= 3)) return bad('should be 1-3 strings of 1-3 characters, like ["GG", "GG"]');
      return v;
    }
    case 'bag': {
      if (!Array.isArray(v) || !v.length || v.length > 9) return bad('should be a list of 1-9 [item, count] pairs');
      const out = [];
      v.forEach((p, i) => { if (!Array.isArray(p) || p.length !== 2) { errs.push(`${path}[${i}]: should be [item, count]`); return; } const r = checkValue({ type: 'ref' }, p[0], `${path}[${i}]`, errs, ctx); const n = checkValue({ type: 'int', min: 1, max: 9 }, p[1], `${path}[${i}] count`, errs, ctx); if (r && n) out.push([r, n]); });
      if (out.reduce((s, p) => s + p[1], 0) > 9) return bad('needs more than 9 grid cells');
      return out;
    }
    case 'drops': case 'chances': {
      if (!Array.isArray(v) || v.length > 12) return bad('should be a list of up to 12 entries');
      const out = [];
      v.forEach((p, i) => {
        const p2 = `${path}[${i}]`;
        if (!Array.isArray(p) || p.length !== (f.type === 'drops' ? 3 : 2)) { errs.push(`${p2}: should be ${f.type === 'drops' ? '[item, min, max]' : '[item, chance]'}`); return; }
        const r = checkValue({ type: 'ref' }, p[0], p2, errs, ctx);
        if (f.type === 'drops') { const a = checkValue({ type: 'int', min: 0, max: 64 }, p[1], `${p2} min`, errs, ctx); const b = checkValue({ type: 'int', min: 0, max: 64 }, p[2], `${p2} max`, errs, ctx); if (r && a != null && b != null) out.push([r, Math.min(a, b), Math.max(a, b)]); }
        else { const c = checkValue({ type: 'number', min: 0, max: 1 }, p[1], `${p2} chance`, errs, ctx); if (r && c != null) out.push([r, c]); }
      });
      return out;
    }
    case 'boxes': {
      if (!Array.isArray(v) || !v.length || v.length > LIMITS.mobBoxes) return bad(`should be a list of 1-${LIMITS.mobBoxes} boxes`);
      const PARTS = ['head', 'legFL', 'legFR', 'legBL', 'legBR', 'wingL', 'wingR', 'tail'];
      const out = [];
      v.forEach((bx, i) => {
        const p2 = `${path}[${i}]`;
        if (!Array.isArray(bx) || bx.length < 7 || bx.length > 8) { errs.push(`${p2}: should be [w, h, d, "#colour", x, y, z] or with a part name at the end`); return; }
        const [w, h, d, c, x, y, z, part] = bx;
        if (![w, h, d].every((n) => typeof n === 'number' && n > 0 && n <= 64)) { errs.push(`${p2}: w, h and d should be numbers from 0 to 64`); return; }
        if (![x, y, z].every((n) => typeof n === 'number' && Math.abs(n) <= 64)) { errs.push(`${p2}: x, y and z should be numbers from -64 to 64`); return; }
        if (typeof c !== 'string' || !COLOR_RE.test(c)) { errs.push(`${p2}: colour should look like "#ff8800"`); return; }
        if (part != null && !PARTS.includes(part)) { errs.push(`${p2}: part "${String(part).slice(0, 12)}" should be one of ${PARTS.join(', ')}`); return; }
        out.push([w, h, d, c.toLowerCase(), x, y, z, ...(part ? [part] : [])]);
      });
      return out;
    }
    case 'list': {
      if (!Array.isArray(v)) return bad('should be a list [ ... ]');
      if (v.length > f.max) return bad(`has ${v.length} entries (at most ${f.max})`);
      const out = [], seen = new Set();
      v.forEach((e, i) => {
        const o = checkObject(f.of, e, `${path}[${i}]${e && typeof e.key === 'string' ? ` (${e.key.slice(0, 24)})` : ''}`, errs, ctx);
        if (!o) return;
        if (o.key && seen.has(o.key)) { errs.push(`${path}[${i}]: key "${o.key}" is used twice`); return; }
        if (o.key) seen.add(o.key);
        out.push(o);
      });
      return out;
    }
    case 'object': {
      if (FIELDS[f.of]) return checkObject(f.of, v, path, errs, ctx);
      if (!v || typeof v !== 'object' || Array.isArray(v)) return bad('should be an object { ... }');
      const ent = Object.entries(v);
      if (f.max && ent.length > f.max) return bad(`has ${ent.length} entries (at most ${f.max})`);
      const out = {};
      for (const [k, x] of ent) {
        if (f.of === 'ref' && path.endsWith('keys') && (k.length !== 1 || k === ' ')) { errs.push(`${path}: key "${k.slice(0, 8)}" should be a single letter`); continue; }
        if (f.of === 'ref' && !path.endsWith('keys')) checkValue({ type: 'ref' }, k, `${path} "${k.slice(0, 30)}"`, errs, ctx);
        const r = checkValue({ type: f.of }, x, `${path}.${k.slice(0, 30)}`, errs, ctx);
        if (r !== undefined) out[k] = r;
      }
      return out;
    }
    default: return bad('unknown field type');
  }
}

function checkTexture(v, path, errs) {
  if (typeof v === 'string') {
    if (COLOR_RE.test(v)) return { colors: [v.toLowerCase()], pattern: 'noise' };
    errs.push(`${path}: a texture is a colour like "#4fd6a0" or an object with colors, pixels or png`);
    return undefined;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) { errs.push(`${path}: should be a colour string or an object`); return undefined; }
  const n0 = errs.length;
  const out = {};
  for (const k of Object.keys(v)) if (!['colors', 'pattern', 'pixels', 'palette', 'png'].includes(k)) errs.push(`${path}: unknown texture field "${k.slice(0, 20)}"`);
  if (v.png != null) out.png = checkValue({ type: 'png' }, v.png, `${path}.png`, errs);
  else if (v.pixels != null) {
    out.pixels = checkValue({ type: 'pixels' }, v.pixels, `${path}.pixels`, errs);
    out.palette = checkValue({ type: 'palette' }, v.palette, `${path}.palette`, errs);
    if (out.pixels && out.palette) for (const row of out.pixels) for (const ch of row) if (ch !== '.' && !out.palette[ch]) { errs.push(`${path}.pixels: "${ch}" is not in the palette`); return undefined; }
  } else if (v.colors != null) {
    out.colors = checkValue({ type: 'colors' }, v.colors, `${path}.colors`, errs);
    out.pattern = v.pattern == null ? 'noise' : checkValue({ type: 'enum', values: PATTERNS }, v.pattern, `${path}.pattern`, errs);
  } else errs.push(`${path}: needs "colors", "pixels" (+ "palette") or "png"`);
  return errs.length > n0 ? undefined : out;
}

function checkObject(kind, v, path, errs, ctx) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) { errs.push(`${path}: should be an object { ... }`); return null; }
  const fields = FIELDS[kind], out = {}, n0 = errs.length;
  const known = new Set(fields.map((f) => f.k));
  for (const k of Object.keys(v)) if (!known.has(k) && !(kind === 'manifest' && (k === 'format' || k === '$comment')) && k !== '$comment') errs.push(`${path}: unknown field "${k.slice(0, 30)}"`);
  for (const f of fields) {
    const has = v[f.k] !== undefined && v[f.k] !== null;   // null = left out (lets a filled-in mod validate again)
    if (!has) { if (f.req) errs.push(`${path}: "${f.k}" is missing`); else if (f.def !== undefined) out[f.k] = Array.isArray(f.def) ? [...f.def] : f.def && typeof f.def === 'object' ? { ...f.def } : f.def; continue; }
    const r = checkValue(f, v[f.k], `${path}.${f.k}`, errs, ctx);
    if (r !== undefined) out[f.k] = r;
  }
  // Rules between fields.
  if (kind === 'recipe' && errs.length === n0) {
    if (!out.shape === !out.bag) errs.push(`${path}: give either "shape" + "keys" or "bag"`);
    if (out.shape) {
      if (!out.keys) errs.push(`${path}: "shape" needs "keys"`);
      else for (const row of out.shape) for (const ch of row) if (ch !== ' ' && !out.keys[ch]) errs.push(`${path}: letter "${ch}" in shape has no entry in keys`);
    }
  }
  if (kind === 'item' && out.pixels && !out.palette) errs.push(`${path}: "pixels" needs a "palette"`);
  if (kind === 'block' && out.liquid && out.cross) errs.push(`${path}: a liquid cannot be a cross plant`);
  return errs.length > n0 ? null : out;
}

// Checks a parsed or raw mod. Returns { ok, errors: [text], mod } (mod with
// defaults filled in). Never throws.
export function validateMod(input) {
  let raw = input;
  const errors = [];
  if (typeof input === 'string') {
    if (input.length > LIMITS.fileBytes) return { ok: false, errors: [`The file is too big (${Math.round(input.length / 1000)} KB, at most ${Math.round(LIMITS.fileBytes / 1000)} KB)`], mod: null };
    try { raw = JSON.parse(input); } catch (e) { return { ok: false, errors: [`This is not valid JSON: ${String(e.message).slice(0, 160)}`], mod: null }; }
  }
  const ctx = { id: raw && typeof raw.id === 'string' ? raw.id : '' };
  const mod = checkObject('manifest', raw, 'mod', errors, ctx);
  if (mod) {
    // References to this mod's own things must exist.
    const own = new Set([...mod.blocks.map((b) => b.key), ...mod.items.map((i) => i.key), ...mod.blocks.filter((b) => b.liquid?.bucket !== false && b.liquid).map((b) => `${b.key}_bucket`)]);
    const refs = [];
    mod.blocks.forEach((b, i) => { if (b.drop) refs.push([b.drop, `mod.blocks[${i}].drop`]); });
    mod.recipes.forEach((r, i) => { refs.push([r.out, `mod.recipes[${i}].out`]); for (const x of Object.values(r.keys ?? {})) refs.push([x, `mod.recipes[${i}].keys`]); for (const [x] of r.bag ?? []) refs.push([x, `mod.recipes[${i}].bag`]); });
    for (const [a, b] of Object.entries(mod.smelting)) { refs.push([a, 'mod.smelting']); refs.push([b, 'mod.smelting']); }
    mod.mobs.forEach((m, i) => { for (const [x] of [...m.drops, ...m.rareDrops]) refs.push([x, `mod.mobs[${i}].drops`]); });
    for (const [r, where] of refs) {
      if (!r || r === 'none') continue;
      const m = /^([a-z0-9_]+):([a-z0-9_]+)$/.exec(r);
      if (m && m[1] === mod.id && !own.has(m[2])) errors.push(`${where}: "${r}" is not a block or item in this mod`);
    }
  }
  const uniq = [...new Set(errors)];
  return { ok: uniq.length === 0, errors: uniq.slice(0, 40), mod: uniq.length ? null : mod };
}
