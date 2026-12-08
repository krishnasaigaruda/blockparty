// "Making mods" pages for the in-game wiki (docs.js, group 'Mods'). The field
// tables are generated from the validator's own schema (src/mods/schema.js),
// so they always say exactly what the game accepts.
import { esc } from '../game/hud.js';
import { t } from '../i18n.js';

const h = (tag, txt) => `<${tag}>${t(txt)}</${tag}>`;
const ul = (list) => `<ul>${list.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`;
const table = (head, rows) => `<div class="dc-tw"><table><thead><tr>${head.map((c) => `<th>${t(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${t(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const pre = (code) => `<pre class="dc-copy">${esc(code)}</pre>`;

const TYPE_NAMES = { string: 'text', id: 'id', bool: 'true / false', number: 'number', int: 'whole number', enum: 'one of', color: '"#rrggbb"', ref: 'item id', texture: 'texture', list: 'list', object: 'object',
  pixels: '16 strings', palette: 'object', png: 'data URL', shape: 'rows', bag: '[[item, n], ...]', drops: '[[item, min, max], ...]', chances: '[[item, chance], ...]', boxes: 'boxes', range: '[min, max]', colors: 'colours' };

function fieldTable(S, kind) {
  return table(['Field', 'Type', 'Default', 'What it does'], S.FIELDS[kind].map((f) => {
    let type = TYPE_NAMES[f.type] ?? f.type;
    if (f.type === 'enum') type = f.values.map((v) => `<code>${esc(v)}</code>`).join(' ');
    if ((f.type === 'number' || f.type === 'int') && f.min != null) type += ` ${f.min} to ${f.max}`;
    const def = f.req ? '<b>required</b>' : f.def === undefined || f.def === null ? '' : `<code>${esc(JSON.stringify(f.def))}</code>`;
    return [`<code>${esc(f.k)}</code>`, type, def, esc(f.desc)];
  }));
}

const EXAMPLE = `{
  "id": "sky_garden",                 // your mod id: everything is "sky_garden:..."
  "name": "Sky Garden",
  "version": "1.0.0",
  "author": "You",
  "description": "Floaty flowers, cloud blocks and Nectar.",

  "blocks": [
    {
      "key": "cloud",                   // the block is "sky_garden:cloud"
      "name": "Cloud Block",
      "texture": { "colors": ["#ffffff", "#e8f0ff", "#b8c8e8"], "pattern": "smooth" },
      "hardness": 0.3,
      "bounce": 1.2                     // springy to land on
    },
    {
      "key": "sun_lily",
      "name": "Sun Lily",
      "cross": true,                    // drawn like a flower
      "light": 9, "lightColor": "#ffe08a",
      "hardness": 0,
      "texture": { "pixels": [ "16 strings of 16 characters ..." ],
                   "palette": { "y": "#ffd23f", "g": "#4fbf4a" } }
    },
    {
      "key": "nectar",
      "name": "Nectar",
      "texture": { "colors": ["#ffe8a0", "#ffb84a"], "pattern": "liquid" },
      "light": 6,
      "liquid": { "spread": 2, "speed": 25, "damage": 0, "bucket": true }
    }
  ],

  "items": [
    { "key": "petal", "name": "Sun Petal", "sprite": "gem", "color": "#ffd23f" },
    { "key": "nectar_cake", "name": "Nectar Cake", "kind": "food", "food": 6,
      "saturation": 6, "sprite": "slice", "color": "#ffb84a",
      "effect": { "name": "jump", "seconds": 30, "level": 2 } },
    { "key": "cloud_sword", "name": "Cloud Sword", "kind": "sword",
      "damage": 6, "knockback": 1.5, "color": "#e8f0ff" }
  ],

  "recipes": [
    { "out": "sky_garden:cloud", "count": 4, "shape": ["WW", "WW"],
      "keys": { "W": "block:FLUFF" } },
    { "out": "sky_garden:nectar_cake", "bag": [["sky_garden:petal", 2], ["wheat", 1]] }
  ],

  "smelting": { "sky_garden:petal": "honey_bottle" },

  "mobs": [
    { "key": "puff", "name": "Puff", "hp": 8, "damage": 0, "hostile": "never",
      "width": 0.7, "height": 0.7, "fly": true,
      "boxes": [ [10, 8, 10, "#ffffff", 0, 6, 0],
                 [2, 2, 1, "#2a2a3a", -2, 7, -5, "head"],
                 [2, 2, 1, "#2a2a3a",  2, 7, -5, "head"] ],
      "drops": [["sky_garden:petal", 0, 2]],
      "spawn": { "where": "surface", "time": "day", "chance": 0.15, "max": 3 } }
  ],

  "script": "onUse('sky_garden:petal', (p) => { p.actionbar('Smells nice'); });"
}`;

export function modPages(D) {
  const S = D.modSchema;
  if (!S) return {};
  const P = {};
  P.mods = { title: 'Making mods', group: 'Mods', body: () => `
${h('p', 'Mods add your own <b>blocks, liquids, items, recipes, smelting and creatures</b> to BlockParty, and can run a small <b>script</b>. A mod is one text file in JSON format, ending in <code>.bpmod</code> or <code>.json</code>. You need no tools: any text editor works.')}
${h('h3', 'Install a mod')}
${ul([
  'On the home screen, click <b>MODS</b> (next to DOCS).',
  'Drop a mod file on the window, click <b>IMPORT FILE</b>, or click <b>PASTE JSON</b> and paste the text. Or install one of the example mods with one click.',
  'If something is wrong with the file, the window lists every problem with where it is (for example <code>mod.blocks[2] (lamp).light: should be at most 15</code>). Fix it and import again: importing a mod with the same id updates it.',
  `Switched-on mods load when you start <b>${esc((D.modModes ?? []).join(', '))}</b>. Use the switch to turn a mod off without removing it.`,
  'Mod blocks are in the Creative bag (E) under the <b>Mods</b> tab, mod creatures in the Summon menu (J).',
])}
${h('h3', 'Share a mod')}
${ul([
  'Send the file to a friend, or click <b>Export</b> in the MODS window to save the mod you have installed.',
  'When you host a game, players who join get your switched-on mods\' blocks, items and creatures automatically, for that game only. Your mod scripts run only on your machine (the host) and are never sent to anyone.',
  'Worlds remember which mod each block came from. If a world was made with a mod you have switched off or removed, those blocks show as <b>Missing Mod Block</b>; switch the mod back on and they come back.',
])}
${h('h3', 'Your first mod')}
${h('p', 'Save this as <code>first_mod.bpmod</code>, import it, and start a Creative game. Your block is in the bag under Mods.')}
${pre(`{
  "id": "first_mod",
  "name": "My First Mod",
  "blocks": [
    { "key": "pink_stone", "name": "Pink Stone",
      "texture": { "colors": ["#ffd0ec", "#ff7ad9", "#a83a8a"], "pattern": "stone" },
      "hardness": 1.5, "tool": "pickaxe" }
  ]
}`)}
${h('p', 'Next: <b>Mod file format</b> for a full example, then the pages for blocks, items, creatures and scripts.')}` };

  P['mods-format'] = { title: 'Mod file format', group: 'Mods', body: () => `
${h('p', 'Here is a complete mod with notes. The notes after <code>//</code> are only for reading: JSON files cannot have comments, so leave them out of your file (or put notes in a <code>"$comment"</code> field, which is ignored).')}
${pre(EXAMPLE)}
${h('h3', 'Top-level fields')}
${fieldTable(S, 'manifest')}
${h('h3', 'Naming things')}
${ul([
  'Every block, item and creature has a <code>key</code>. Everywhere else it is called <code>modid:key</code>, e.g. <code>sky_garden:cloud</code>.',
  'Game items use their plain id: <code>stick</code>, <code>iron_ingot</code>, <code>apple</code>, <code>totem_second_wind</code> (see the Items page).',
  'Game blocks are <code>block:NAME</code>, e.g. <code>block:STONE</code>, <code>block:GLASS</code>, <code>block:OAK_LOG</code>, <code>block:COBBLE</code>, <code>block:FLUFF</code>.',
  'Inside your own mod you can also write just the key (<code>"petal"</code>) where an item is expected.',
  'A liquid with a bucket also makes the item <code>modid:key_bucket</code>.',
])}` };

  P['mods-blocks'] = { title: 'Mod blocks and liquids', group: 'Mods', body: () => `
${h('p', 'Each entry in <code>"blocks"</code> becomes a block you can place, break, craft and find in the Creative bag.')}
${fieldTable(S, 'block')}
${h('h3', 'Liquids')}
${h('p', 'Give a block a <code>"liquid"</code> object and it flows like water or lava: a source block spreads a few blocks sideways and pours down, flowing blocks dry up when their source is removed, and you swim in it. Light, glow and textures work as for any block. Mod liquids never mix with water or lava.')}
${fieldTable(S, 'liquid')}
${pre(`{ "key": "acid", "name": "Green Acid",
  "texture": { "colors": ["#d8ff7a", "#7ad82a", "#3a7a1a"], "pattern": "liquid" },
  "light": 4,
  "liquid": { "spread": 3, "speed": 10, "damage": 2, "burns": false } }`)}
${h('p', 'A liquid with <code>"damage": 0</code> is safe to swim in. <code>"burns": true</code> also sets you on fire like lava.')}` };

  P['mods-textures'] = { title: 'Mod textures', group: 'Mods', body: () => `
${h('p', 'A block has <code>texture</code> for every face, and can override <code>top</code>, <code>bottom</code> and <code>side</code>. A texture can be written four ways:')}
${fieldTable(S, 'texture')}
${h('h3', 'Patterns')}
${table(['Pattern', 'Looks like'], [['noise', 'speckled, like dirt or sand'], ['smooth', 'soft, nearly flat colour'], ['stone', 'rocky with pale flecks'], ['bricks', 'brick rows with mortar'], ['planks', 'wooden boards'], ['ore', 'stone with dark lumps (the last colour)'], ['stripes', 'diagonal stripes'], ['dots', 'polka dots'], ['crystal', 'faceted shine'], ['glow', 'a lamp with a bright rim'], ['liquid', 'wavy and a little see-through (for liquids)'], ['leaves', 'leafy with holes']].map(([a, b]) => [`<code>${a}</code>`, b]))}
${h('h3', 'Pixel art')}
${h('p', 'Draw 16 rows of 16 characters. Each character is a colour from <code>palette</code>; <code>.</code> is see-through (a block with see-through pixels shows what is behind them, and a <code>cross</code> plant needs them).')}
${pre(`"texture": {
  "pixels": [
    "kkkkkkkkkkkkkkkk",
    "kaaaaaaaaaaaaaak",
    "... 16 rows in all ...",
    "kkkkkkkkkkkkkkkk"
  ],
  "palette": { "k": "#1f2a4a", "a": "#7ae8ff" }
}`)}
${h('p', 'Pictures are scaled up crisply to the game\'s 64x64 tiles. A <code>png</code> data URL can be any square size and is scaled to 64x64.')}
${h('h3', 'Item icons')}
${h('p', 'Items use <code>sprite</code> (a built-in shape) and <code>color</code>, or their own <code>pixels</code> + <code>palette</code>. Built-in shapes:')}
${h('p', (D.shapes ?? []).map((s) => `<code>${esc(s)}</code>`).join(' '))}` };

  P['mods-items'] = { title: 'Mod items', group: 'Mods', body: () => `
${h('p', 'Each entry in <code>"items"</code> becomes an item <code>modid:key</code>. Blocks are already items when you hold them, so you only need items for things that are not blocks.')}
${fieldTable(S, 'item')}
${h('h3', 'Kinds')}
${table(['kind', 'Uses these fields', 'Right-click'], [
  ['resource', 'stack', 'nothing (crafting material)'], ['food', 'food, saturation, effect', 'eat'], ['sword', 'damage, knockback, tier', '(left-click to hit)'],
  ['pickaxe / axe / shovel', 'tier, speed, damage', '(hold left-click to dig)'], ['throw', 'throw, effect (splash)', 'throw it'], ['potion', 'effect', 'drink'],
].map((r) => r.map((c, i) => (i === 0 ? `<code>${esc(c)}</code>` : esc(c)))))}
${h('h3', 'Effects')}
${fieldTable(S, 'effect')}
${h('p', 'Throw behaviours: <code>snowball</code> knocks back, <code>egg</code> may hatch a chick, <code>fireball</code> explodes, <code>orb</code> teleports you where it lands, <code>splash</code> gives its effect to everyone where it bursts (a throw item with an effect splashes).')}` };

  P['mods-recipes'] = { title: 'Mod recipes and smelting', group: 'Mods', body: () => `
${h('p', 'Recipes work in Survival World (and every mode with crafting). A recipe that fits in 2x2 can be made in your inventory; a 3-wide or 3-tall one needs a Crafting Table.')}
${fieldTable(S, 'recipe')}
${h('h3', 'Shaped')}
${pre(`{ "out": "trail_kit:flint_pickaxe",
  "shape": ["FFF",
            " S ",
            " S "],
  "keys": { "F": "flint", "S": "stick" } }`)}
${h('h3', 'Shapeless')}
${pre(`{ "out": "trail_kit:trail_mix", "count": 2,
  "bag": [["berries", 1], ["wheat_seeds", 1], ["apple", 1]] }`)}
${h('h3', 'Smelting')}
${h('p', 'Put the first item in a furnace and get the second:')}
${pre(`"smelting": {
  "trail_kit:raw_jerky": "trail_kit:jerky",
  "glowing_caves:glow_crystal": "glowing_caves:goo_jelly"
}`)}` };

  P['mods-mobs'] = { title: 'Mod creatures', group: 'Mods', body: () => `
${h('p', 'Creatures are made of coloured boxes, like the game\'s own animals. They walk, chase, flee and swim with the same brains as the built-in mobs.')}
${fieldTable(S, 'mob')}
${h('h3', 'Building the model')}
${ul([
  'Units are 1/16 of a block: a box <code>[16, 16, 16, ...]</code> is one full block.',
  '<code>x, y, z</code> is the centre of the box: x left/right, y up from the feet, z front (negative) to back (positive). The front of the creature is -z.',
  'Boxes with the same <code>part</code> move together: legs swing, heads look around, wings flap, tails wag.',
  'Keep <code>width</code> and <code>height</code> close to the model\'s size so it collides properly.',
])}
${pre(`"boxes": [
  [6, 4, 12, "#d8452a",  0, 4.5,  0],            // body
  [2, 3, 2,  "#a8301e", -4, 1.5, -4, "legFL"],   // legs: legFL legFR legBL legBR
  [5, 4, 6,  "#e0582e",  0, 5.5, -8, "head"],    // head at the front
  [2.5, 2.5, 8, "#d8452a", 0, 4.5, 10, "tail"]   // tail at the back
]`)}
${h('h3', 'Spawning, water and lava')}
${fieldTable(S, 'spawn')}
${ul([
  '<code>"where": "lava"</code> or <code>"water"</code> puts it inside a lava or water source block. Add <code>"swims": true</code> so it stays in its pool, and <code>"fireImmune": true</code> for a lava creature (otherwise lava hurts it like anyone).',
  'Creatures without <code>spawn</code> only appear from the Creative Summon menu (J) or a script\'s <code>spawn(...)</code>.',
  'Natural spawning happens in Survival World. At most 30 mod creatures are alive at once.',
])}` };

  P['mods-script'] = { title: 'Mod scripts', group: 'Mods', body: () => `
${h('p', 'A mod\'s <code>"script"</code> is JavaScript, written as one JSON string (use <code>\\n</code> for new lines). It runs in the same locked-down sandbox as Custom Games command blocks: a separate worker with no page, no network, no storage and no way to make code from text. It runs <b>only on the host</b> and only in modes where mods load. A script that runs too long is stopped.')}
${h('h3', 'Mod hooks')}
${table(['Code', 'When it runs'], [
  ['onUse((p, item) => { })', 'A player right-clicks with one of your mod items. Give an item id first to only hear about that one: onUse(\'my_mod:wand\', (p) => { }).'],
  ['onBreak((p, x, y, z, block) => { })', 'Someone breaks a block. Filter by name: onBreak(\'my_mod:crystal\', ...). Game blocks use their names, like \'stone\'.'],
  ['onPlace((p, x, y, z, block) => { })', 'Someone places a block (same filter as onBreak).'],
  ['onMobDeath((kind, x, y, z, killer) => { })', 'A creature dies. killer is the player who did it, or null. Filter: onMobDeath(\'my_mod:puff\', ...).'],
  ['every(seconds, () => { })', 'Runs again and again. after(seconds, fn) runs once.'],
].map(([a, b]) => [`<code class="dc-copy">${esc(a)}</code>`, esc(b)]))}
${h('p', 'Your mod\'s blocks are named <code>modid:key</code> in scripts, e.g. <code>setblock(x, y, z, \'my_mod:crystal\')</code> and <code>give(p, \'my_mod:wand\')</code>; creatures likewise in <code>spawn(\'my_mod:puff\', x, y, z)</code>.')}
${h('h3', 'Examples')}
${pre(`// A wand that shoots sparkles and heals a little.
onUse('my_mod:wand', (p) => {
  burst(p.x, p.y + 1.5, p.z, '#7affd8', 40);
  heal(p, 2);
  sound('ding', p.x, p.y, p.z);
});

// Breaking a crystal can drop a bonus.
onBreak('my_mod:crystal', (p, x, y, z) => {
  if (random() < 0.2) give(p, 'my_mod:shard', 2);
});

// A reward for beating a creature.
onMobDeath('my_mod:puff', (kind, x, y, z, killer) => {
  if (killer) { killer.actionbar('Poof!'); addScore(killer, 1); }
});

// Every minute, a message.
every(60, () => msg('The caves hum softly...'));`)}
${h('h3', 'Everything else scripts can use')}
${h('p', 'Mod scripts get the whole command block API too (players, messages, titles, blocks, sounds, particles, timers). In endless worlds (Survival) <code>blockAt</code> only knows blocks the script set or saw in a hook.')}
${(D.api ?? []).map((g) => `${h('h4', esc(g.group))}${table(['Code', 'What it does'], g.items.map(([sig, desc]) => [`<code class="dc-copy">${esc(sig)}</code>`, esc(desc)]))}`).join('')}` };

  P['mods-limits'] = { title: 'Mod limits and safety', group: 'Mods', body: () => {
    const L = S.LIMITS;
    return `
${table(['Limit', 'Most'], [
  ['Mod file size', `${Math.round(L.fileBytes / 1000)} KB`], ['Blocks per mod', L.blocks], ['Items per mod', L.items], ['Recipes per mod', L.recipes],
  ['Smelting entries', L.smelting], ['Creatures per mod', L.mobs], ['Boxes per creature model', L.mobBoxes], ['Script length', `${L.scriptChars} characters`], ['One PNG texture', `${Math.round(L.pngBytes / 1000)} KB`],
  ['Mod blocks in total (all mods)', '1023 ids; a liquid uses 5'], ['Mod creatures alive at once', 30],
].map(([a, b]) => [esc(a), esc(String(b))]))}
${h('h3', 'Safety')}
${ul([
  'A mod file is data. The game checks every field before it is installed and refuses anything it does not understand.',
  'Scripts never run on the page. They run in a sandboxed worker with no network, storage, cookies or page access, and every action they ask for is checked by the game before it happens. A script stuck in a loop is stopped.',
  'Scripts only run for the host. Players who join a modded game receive the blocks, items and creatures as data, never the script.',
  'Mods never change the game\'s own blocks: mod blocks get their own ids, so removing a mod can never break the base game or another world.',
  'Mods only change your own games and the games you host. Only install mods from people you trust, as you would with any file.',
])}`;
  } };
  return P;
}
