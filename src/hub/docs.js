// The in-game wiki (DOCS button on the hub). Written guides for every mode and
// mechanic, plus reference pages built straight from the game's own data
// (blocks, items, recipes, smelting, mobs, food, events, commands, the
// Custom Games script API), so they stay right when the game changes.
// Everything loads lazily when the docs open.
import { esc } from '../game/hud.js';
import { t } from '../i18n.js';
import { artImg } from './modeart.js';
import { modPages } from './moddocs.js';   // the "Making mods" guide   // the same posters as the Play screen

// Prose goes through t() whole (inline <b>/<kbd> and all), so a translated
// paragraph reads naturally instead of word-by-word around the bold bits.
const h = (tag, txt) => `<${tag}>${t(txt)}</${tag}>`;
const ul = (list) => `<ul>${list.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`;
const table = (head, rows) => `<div class="dc-tw"><table><thead><tr>${head.map((c) => `<th>${t(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${t(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const key = (k) => `<kbd>${k}</kbd>`;

// ------------------------------------------------------------ written guides

const GUIDES = {
  start: { title: 'Getting started', group: 'Basics', body: () => `
${h('p', 'BlockParty is a voxel party game: pick a mode on <b>PLAY</b>, play with bots or friends, earn coins and XP, and spend them in the <b>SHOP</b>, <b>PETS</b> and <b>WARDROBE</b>.')}
${h('h3', 'Currencies')}
${ul([
  '<b>Coins</b>: earned from every game (more for wins and eliminations). Buy cosmetics, pets and event items.',
  '<b>Party Bucks</b>: the rare premium currency. From the daily reward (bigger on day 7), every 10th level, a small chance after games, and events (daily gift, collectibles, wins). You can buy at most 2 a day with coins, and sell them back at the same price.',
  '<b>XP and levels</b>: unlock guns, kits and items in some modes.',
])}
${h('h3', 'Playing with friends')}
${h('p', 'Open a mode and host a room; friends join with the room code. The host runs the game, so a good connection on the host helps. Bots fill empty slots.')}` },

  controls: { title: 'Controls', group: 'Basics', body: () => `
${table(['Key', 'What it does'], [
  [key('W A S D'), 'Move'], [key('Space'), 'Jump (hold in water to swim up, while falling with Glider Wings to glide)'],
  [key('Shift'), 'Sneak (stops you walking off edges), exit vehicles'], [key('Ctrl') + ' / double-tap ' + key('W'), 'Sprint'],
  ['Left click', 'Attack, break blocks (hold), shoot'], ['Right click', 'Place blocks, use items (eat, throw, draw a bow, aim), open chests'],
  [key('E'), 'Interact with what you look at (chests, stations, frames, vehicles), else open your inventory'],
  [key('1') + '-' + key('9') + ' / wheel', 'Pick a hotbar slot'], [key('Q'), 'Drop the held item'], [key('R'), 'Reload a gun'],
  [key('T') + ' or ' + key('Enter'), 'Chat and commands (start with /)'], [key('Tab'), 'Players list'], [key('B'), 'Mode menu or shop'],
  [key('V'), 'Emotes / camera'], [key('M'), 'Map (open-world modes)'], [key('F3'), 'Coordinates'], [key('Esc'), 'Pause menu'],
])}
${h('p', 'On Windows, Ctrl+W asks before leaving so you cannot close the game by accident while sprinting.')}` },

  survive: { title: 'How to survive', group: 'Survival', body: () => `
${h('p', 'Survival World is an endless world that saves itself. The first day decides a lot: get wood, tools, food and a shelter before night.')}
${h('h3', 'Day one')}
${ul([
  '<b>Punch a tree</b> (hold left click) for logs. Turn logs into planks, planks into sticks and a <b>Crafting Table</b>.',
  'Make a <b>wooden pickaxe</b>, then mine stone for a <b>stone pickaxe, sword and axe</b>.',
  'Collect <b>coal</b> (black specks in stone) for torches and smelting. Light up your base: monsters spawn in the dark.',
  'Build a <b>furnace</b> from 8 cobblestone. Smelt raw meat, sand into glass and ores into ingots.',
  'Before dark, wall yourself in or dig into a hill. Craft a <b>bed</b> (wool + planks) and sleep to skip the night.',
])}
${h('h3', 'Health and hunger')}
${ul([
  'Hearts refill on their own while your hunger bar is high. Lost hearts show black.',
  'Hunger drops as you move, sprint and fight. Eat (hold right click with food) before it runs out; at zero you start losing health.',
  'Cooked food fills much more than raw food. See the <b>Food</b> page for every food.',
  'Falling, lava, fire, drowning (stay underwater too long) and monsters hurt you.',
])}
${h('h3', 'Getting stronger')}
${ul([
  'Iron is the big step: iron tools, armor and a bucket. Find it in stone a little below the surface and in caves.',
  'Diamonds are deep down, near lava. Bring a water bucket for lava and an iron pickaxe or better.',
  'Wear armor in the armor slots (inventory) to take less damage.',
  'Villages have chests and traders; ruins and strongholds have loot.',
  'Later: build a portal to the <b>Ember Depths</b>, find a <b>stronghold</b> and beat the <b>Void Dragon</b> (see Nether and End).',
])}` },

  biomes: { title: 'Biomes', group: 'Survival', body: (D) => `
${h('p', 'The world is split into biomes. Raid uses the same land with biomes about three times bigger. Press F3 or look at the side panel to see where you are.')}
${table(['Biome', 'What you find there'], (D.biomes ?? []).map((n) => [n, BIOME_INFO[n] ?? '']))}` },

  nether: { title: 'Dimensions', group: 'Survival', body: () => `
${h('p', 'Survival World and Raid have three dimensions: the normal world (the Overworld), the Ember Depths and the Far Isles. They are all part of the same world, far apart, so your inventory, levels and friends all come with you.')}
${h('h3', 'Ember Depths: getting there')}
${ul([
  'Collect 10 to 14 <b>obsidian</b>. Obsidian forms where water touches a lava source block (pour a water bucket next to lava). Mine it with a <b>diamond pickaxe</b>.',
  'Build a standing frame at least <b>4 wide and 5 tall</b> (the inside must be at least 2 by 3). The corners can be left out.',
  'Craft a <b>Spark Striker</b> (iron ingot + flint) and right-click the inside of the frame. It fills with a purple swirl.',
  'Stand inside for about <b>3 seconds</b>. Your screen swirls purple, then you cross. A matching portal is built for you on the other side so you can come back.',
  'The Spark Striker also lights TNT, and sets anything burnable (wood, leaves, wool, hay) on fire.',
])}
${h('h3', 'Ember Depths: what is there')}
${ul([
  'A huge cave over a lava sea, lit by glowing <b>Emberglow</b>. <b>Ashen Sand</b> slows you down.',
  '<b>Cinder-brick fortresses</b> with chests: this is where the <b>Ember Wisps</b> live. Kill them for <b>Ember Rods</b>, which you need for the Far Isles.',
  '<b>Charred Bones</b> fight up close with cleavers; Ember Wisps shoot fireballs from far away. <b>Lava Slimes</b> hop around the caves, and the rare <b>Magma Golem</b> hits very hard with its fists. Bring a shield, armor and food.',
  'Travel trick: 1 block there is <b>8 blocks</b> in the Overworld. Walk 100 blocks in the Ember Depths, build a portal, and you come out 800 blocks away.',
  'Breaking any block of the frame closes the portal. Lava flows here: never dig straight down.',
])}
${h('h3', 'Strongholds and the Far Gate')}
${ul([
  'Turn Ember Rods into <b>Ember Dust</b> (1 rod makes 2). Craft <b>Ender Pearls</b> from 2 amethyst shards + 1 emerald.',
  '<b>Seeker Eye</b> = 1 Ender Pearl + 1 Ember Dust. Right-click it in the Overworld to see the direction and distance to the nearest stronghold. Sometimes it breaks, so bring spares.',
  'Strongholds are underground: stone corridors, a library with chests, and the portal room with a ring of 12 <b>Seeker Frames</b>.',
  'Right-click every frame holding a Seeker Eye. When all 12 are filled, the <b>Far Gate</b> opens in the middle. Jump in: it takes you across straight away.',
])}
${h('h3', 'Far Isles and the Void Dragon')}
${ul([
  'A pale island floating over the void, with 10 obsidian pillars, rubble and crystals. You arrive on an obsidian platform near its edge. Falling into the void kills you, so build carefully at the edges.',
  'The <b>Heart Crystals</b> on top of the pillars heal the dragon. Break them first: shoot them with arrows, or pillar up and hit them (they explode, so step back).',
  'The <b>Void Dragon</b> has 200 health. It swoops at you, spits clouds that hurt, and sometimes lands on the middle column to breathe. Hit it when it lands.',
  'When it dies you get an <b>exit portal home</b>, the <b>Wyrm Egg</b> trophy, and a small gateway to the outer islands.',
  'Tall <b>Void Walkers</b> roam the outer islands (and the main island once the dragon is dead). They leave you alone unless you hit them.',
  'The outer islands come in many shapes: wide plateaus, small floating chunks, stone arches and long stone spikes hanging into the void. Their ground can be pale stone plains, violet crystal fields, dark highlands or tall <b>driftreed</b> forests.',
  'Glowing <b>Void Crystal Clusters</b> and <b>Violet Crystal</b> light the islands. Lines of small stepping stones and brick bridges join them, so you need only a few blocks to cross.',
  'Break a <b>Driftreed Pod</b> for a <b>Drift Fruit</b>. Eating one moves you a few blocks in a random direction, so do not eat it near an edge.',
  'Structures guarded by <b>Shellboxes</b> (their homing bullets make you float): tall <b>violet spires</b> with a spiral stair, balconies and a loot room at the top; broken <b>ruins</b> with a chest; and <b>sky docks</b> with a small ship. The ship\'s cabin has a vault that always holds <b>Glider Wings</b>, and so does the tower next to the arrival gateway.',
  'Wear Glider Wings in the chest slot and jump while falling to glide. <b>Sky Rockets</b> (blast powder + silk) push you forward while gliding.',
])}
${h('h3', 'Testing tips (admins)')}
${ul([
  'With the admin code: <b>/admin &lt;code&gt;</b>, then <b>/gamemode creative</b> to fly, take no damage and use every block.',
  '<b>/give obsidian 14</b> and <b>/give spark_striker</b> for a portal. <b>/give seeker_frame 12</b> and <b>/give seeker_eye 12</b> to build your own Far Gate: place the 12 frames in a ring around a 3 by 3 square (3 on each side, corners empty), then fill them.',
  'Portals only exist in Survival World and Raid. The Creative world is too small to hold the other dimensions, so test portals in a Survival World using /gamemode creative.',
])}` },
  speedrun: { title: 'Speedrun guide', group: 'Survival', body: () => `
${h('p', 'A speedrun is beating the Void Dragon in a new Survival World as fast as you can. Here is a route that works. Press F3 to see your exact position and which dimension you are in.')}
${h('h3', '1. First minutes')}
${ul([
  'Punch a tree for 5 or 6 logs, make planks, a crafting table and a wooden pickaxe. Get cobblestone and switch to stone tools right away.',
  'Grab food as you go: kill a few animals, pick berries or apples. Cook later in a furnace or on a campfire.',
  'Look for exposed iron in caves or cliffs. You need about <b>7 iron</b>: a bucket (3), iron pickaxe (3) and a Spark Striker (1).',
])}
${h('h3', '2. The portal')}
${ul([
  'Find a lava pool (surface pools, caves, or flowing lava on hills). Fill your bucket with water from a lake.',
  'Diamond is slow to get, so instead make the portal from lava: build a mold of cobblestone, pour lava into it block by block, then pour water on it to turn it into obsidian.',
  'Or mine 10 obsidian with a diamond pickaxe if you found diamonds. Frame: 4 wide, 5 tall, corners optional. Light it with the Spark Striker.',
])}
${h('h3', '3. Ember Depths')}
${ul([
  'Find a fortress fast: they are long cinder-brick bridges. Look across the lava sea from high ground.',
  'Kill Ember Wisps until you have <b>6 to 7 Ember Rods</b> (12 to 14 Ember Dust). Block their fireballs with a shield, or fight around corners.',
  'Check fortress chests: they can hold gold, iron, food and armor.',
  'Use the 8 to 1 travel trick: walk a short way in the Ember Depths and build a second portal to come out far away near a stronghold.',
])}
${h('h3', '4. Find the stronghold')}
${ul([
  'You need about <b>12 to 14 Seeker Eyes</b>: Ender Pearls (2 amethyst shards + 1 emerald makes 2) plus Ember Dust. Trade with villagers for emeralds.',
  'Right-click a Seeker Eye, walk a few hundred blocks the way it points, and throw again. When the distance stops dropping, dig down.',
  'In the portal room, fill all 12 Seeker Frames and jump into the Far Gate.',
])}
${h('h3', '5. The dragon')}
${ul([
  'Bring a bow and lots of arrows, blocks to build up, food and a water bucket.',
  'Shoot the Heart Crystals first; any you skip keep healing the dragon.',
  'Wait under the middle column. When the dragon lands to breathe, hit it as fast as you can, then back off when it takes off again.',
  'The run ends when the dragon dies. Step into the exit portal to go home.',
])}
${h('h3', 'Tips')}
${ul([
  'Sleep in a bed at night to skip the dark and the monsters.',
  'Coal or charcoal smelts 2 items each: bring a stack to cook food and iron on the way.',
  'Do not dig straight down, especially in the Ember Depths, and do not build at the island edge without blocks under you.',
  'If you die you drop everything where you fell and respawn at your bed. Go back quickly before your items vanish, and remember the clock keeps running.',
])}` },
  combat: { title: 'Combat', group: 'Mechanics', body: () => `
${ul([
  'Swords do the most melee damage; axes hit hard but slowly. A hit while falling is a critical (1.5x).',
  'Sprinting into a hit adds knockback; hitting stops your sprint, so tap W again (like real players do).',
  'Knockback weapons (Knockback Stick) push much further: great near the void.',
  'Shields (right click) block hits from the front in every mode.',
  'Bows: hold right click to draw, let go to shoot. Fully drawn arrows hit hardest.',
  'Guns: left click to shoot, R to reload. Each gun has its own damage, fire rate, spread and magazine.',
  'Armor lowers damage. Bed Wars and Sky Wars have armor upgrades; Survival armor goes in the armor slots.',
  'Fireballs, snowballs, eggs, pearls and potions are thrown with right click in every mode. Pearls teleport you where they land.',
])}` },

  world: { title: 'Blocks, water and TNT', group: 'Mechanics', body: () => `
${ul([
  '<b>Breaking</b>: hold left click. The right tool is much faster (pickaxe for stone and ores, axe for wood, shovel for dirt and sand, shears for wool and leaves).',
  '<b>Placing</b>: right click on a block face. Blocks need something to stick to.',
  '<b>Water and lava</b> flow down and spread. Hold Space to swim up; you sink slowly when idle. Climb out at an edge. Water + lava makes stone or obsidian.',
  '<b>Buckets</b> pick up and pour water and lava.',
  '<b>Sand and gravel</b> fall when there is nothing under them.',
  '<b>TNT</b> waits until you light it: hold a <b>Spark Striker</b> and right click it. It also goes off when an explosion is near. In Bed Wars TNT lights itself when placed.',
  '<b>Chests</b> of every kind open with E or right click. Gold and diamond chests hold better loot.',
  '<b>Fire and lava</b> set you on fire for a few seconds; jump in water to put it out.',
])}` },

  vehicles: { title: 'Vehicles', group: 'Mechanics', body: () => `
${h('p', 'Ten vehicles you can drive or fly: car, supercar, pickup, van, truck, offroader, motorbike, boat, helicopter and plane. Raid has them parked around the world; Survival World crafts them (start with Wheels: 4 iron and 4 coal or charcoal); Creative and Custom Games have every vehicle key in the palette. Right-click the ground with a key to park the vehicle there.')}
${table(['Vehicle', 'Seats', 'Top speed', 'Good for'], [
  ['Car', 4, '79 km/h', 'Getting around with friends'], ['Supercar', 2, '130 km/h', 'Speed, tight turns'], ['Pickup', '4 (2 in the open bed)', '83 km/h', 'Rough ground'],
  ['Van', 6, '68 km/h', 'Big groups'], ['Truck', 2, '50 km/h', 'Tough (most health)'], ['Offroader', 4, '76 km/h', 'No slowdown off-road'],
  ['Motorbike', 2, '108 km/h', 'Fast and nimble, fragile'], ['Boat', 3, '61 km/h on water', 'Rivers and seas'], ['Helicopter', 4, '72 km/h', 'Hover, land anywhere'], ['Plane', 2, 'about 127 km/h', 'Long trips'],
])}
${h('h3', 'Controls')}
${ul([
  'Walk up and press E (or right-click the vehicle). The first player in drives, others take the passenger seats. E gets out (Shift too for cars, bikes and boats).',
  'Cars, bikes, boats: W / S throttle and brake or reverse, A / D steer, Space handbrake.',
  'Helicopter: W / S forward and back, A / D turn, Space climb, Shift or C descend. It hovers when you let go.',
  'Plane: W throttle up, Ctrl or X throttle down, S pull up, Space nose down, A / D or the mouse to bank. Build speed on a long flat stretch; below about 13 blocks a second it stalls.',
  'V switches between the chase camera and a seat view. The panel shows speed, health, altitude and throttle.',
])}
${h('h3', 'Damage')}
${ul(['Crashes, hard landings, guns, explosions and water damage vehicles. Smoke turns to fire, then the vehicle blows apart and riders are thrown out.', 'Running into players and mobs at speed hurts them (players only when PvP is on).'])}` },

  farming: { title: 'Farming', group: 'Survival', body: () => `
${h('p', 'Grow your own food in any mode where you can build.')}
${h('h3', 'How to farm')}
<ol>${['Craft a <b>hoe</b> (wood, stone, iron, gold or diamond: 2 material on top, 2 sticks below).', 'Right-click <b>grass or dirt</b> with the hoe to turn it into <b>farmland</b>.', 'Right-click farmland with <b>Wheat Seeds</b>, <b>Beetroot Seeds</b>, a <b>Carrot</b> or a <b>Potato</b> to plant it.', 'Crops grow through 4 stages in about 2 minutes, faster with <b>water within 4 blocks</b>. They only grow while a player is nearby.', 'Right-click a crop with <b>Bone Meal</b> (1 bone makes 3) to make it grow a stage or two at once.', 'Break a fully grown crop to harvest it. Breaking it early only gives back what you planted.'].map((x) => `<li>${t(x)}</li>`).join('')}</ol>
${h('h3', 'Getting seeds')}
${ul(['Break <b>tall grass</b>: sometimes it drops Wheat Seeds, rarely Beetroot Seeds, a Carrot or a Potato.', 'Harvested wheat and beetroot give back extra seeds; carrots and potatoes give 2 to 4, so you can replant.'])}
${h('h3', 'What you get')}
${table(['Crop', 'Ripe harvest', 'Use it for'], [['Wheat', '1 Wheat + 1-3 seeds', '3 Wheat = Bread'], ['Carrots', '2-4 Carrots', 'Eat, Veggie Stew, replant'], ['Potatoes', '2-4 Potatoes', 'Bake in a furnace (Baked Potato), Veggie Stew, replant'], ['Beetroots', '1 Beetroot + 1-2 seeds', '4 Beetroot = Beetroot Soup, Veggie Stew']])}
${h('p', 'Veggie Stew (1 carrot, 1 potato, 1 beetroot) is one of the most filling foods. See Food for every food value.')}` },

  progress: { title: 'Coins, levels and Party Bucks', group: 'Mechanics', body: () => `
${ul([
  'Every game pays coins and XP; wins pay more. Some cosmetics give a coin bonus (shown under your name).',
  'Party Bucks are rare on purpose: daily reward (day 7 gives 2), +1 every 10th level, a 5% chance on a win (1.5% otherwise), and event rewards.',
  'Exchange: 1 Party Buck = 6000 coins, both ways. You can buy at most 2 a day.',
  'The shop has a try-on cart: try items from several tabs, then buy them all at once.',
])}` },

  events: { title: 'Events', group: 'Mechanics', body: (D) => `
${h('p', 'Seasonal events change the hub, add music, decorations and falling snow, leaves or petals, and put collectibles on every map. Open them with the EVENTS button.')}
${table(['Event', 'Dates', 'About'], (D.events ?? []).map((e) => [esc(e.name), `${MONTHS[e.from[0] - 1]} ${e.from[1]} - ${MONTHS[e.to[0] - 1]} ${e.to[1]}`, esc(e.blurb ?? '')]))}
${h('h3', 'Party Bucks during events')}
${ul([
  `Daily event gift: ${D.earn?.giftBucks ?? 1} Party Buck and ${D.earn?.giftCoins ?? 300} coins.`,
  `Every ${D.earn?.picksPerBuck ?? 10} collectibles: 1 Party Buck (at most ${D.earn?.pickBucksPerDay ?? 3} a day).`,
  `Wins: ${Math.round((D.earn?.winChance ?? 0.25) * 100)}% chance of 1 more (at most ${D.earn?.winBucksPerDay ?? 2} a day).`,
  'Each event has a shop with its own hat, shoulder buddy, cape and trail, sold only during that event.',
])}` },

  custom: { title: 'Custom Games', group: 'Custom Games', body: () => `
${h('p', 'Make your own game: open <b>CUSTOM GAMES</b>, create one and build it in the editor (fly, infinite blocks, instant breaking). Press <b>TEST GAME</b> to play it, G to stop, and SAVE to keep it.')}
${h('h3', 'Settings')}
${ul([
  'Building and breaking can be turned on separately ("Break the map" works even without building). Broken blocks go straight to your inventory.',
  'PvP, fall damage, respawn time, late join and bots (with what the bots do) are set in the game settings.',
  'Hosts can change rules live with commands like /build, /break, /pvp and /lock (see Commands).',
])}
${h('h3', 'Command blocks and scripts')}
${h('p', 'Place a <b>Command Block</b> and open it to write JavaScript that runs when the game is played. Scripts run in a safe sandbox. Use the events below to react to players and the actions to change the game. The editor checks your code and shows errors with a line number.')}` },
};

const BIOME_INFO = {
  Ocean: 'Deep water; sand and clay on the floor.', Beach: 'Sand along the coast.', Plains: 'Flat grass, flowers, villages; easy start.',
  Forest: 'Lots of trees: wood and apples.', Desert: 'Sand, sandstone, cactus, desert ruins; little wood.', 'Snowy Taiga': 'Snow, spruce trees, frozen water.',
  Mountains: 'High peaks, exposed stone and ores, steep drops.', Jungle: 'Huge trees, vines, melons; easy to get lost.', Volcano: 'Lava, basalt and danger; good ores.',
  Swamp: 'Shallow water, mud, mangroves.', Savanna: 'Dry grass and acacia trees.', 'Cherry Grove': 'Pink cherry trees on hills.',
  Badlands: 'Red sand and striped terracotta, sand ravines.', 'Mushroom Fields': 'Giant mushrooms, few monsters.', Taiga: 'Spruce forest, berries.', 'Ice Spikes': 'Packed ice and tall ice towers.',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Per-mode pages: what it is, how to play (steps), how to win, tips, extras.
// The blurb and the poster come from the catalog / mode art.
const MODE_INFO = {
  infection: {
    what: 'A tag game with guns. Everyone starts as a survivor on a city, harbour, subway or beach map, and one unlucky player turns into the first zombie. Zombies spread the infection by hitting survivors; survivors fight back with goo guns that push zombies away. Every survivor who gets caught joins the zombies, so the horde grows until nobody is left or the clock runs out.',
    how: ['During the prep countdown, open the loadout (B) and pick a gun. Better guns unlock as you level up; the list goes from lowest to highest level.', 'Run to a defensible spot: a rooftop, a corner, the end of a corridor, or the parkour lookout towers.', 'When the infection starts, one player becomes patient zero and changes right where they stand.', 'As a survivor, shoot zombies to push them back about two blocks per hit and keep moving; reload with R when you have a gap.', 'As a zombie, chase survivors and hit them. It takes 5 hits to infect someone, and hits push them only a little, so stay on them.', 'Caught survivors turn into zombies on the spot and keep playing on the zombie team.'],
    win: 'Survivors win if at least one of them is still alive when the timer reaches zero. Zombies win by infecting every survivor before time runs out. Eliminations and survival time add to your score and coins.',
    tips: ['Stick with other survivors: a group can keep several zombies pushed back while one player reloads.', 'Zombies can see survivor name tags through walls, so hiding alone rarely works for long.', 'Climb the parkour courses to reach high lookouts; zombies have to follow you up jump by jump.', 'As a zombie, cut corners and come from two sides with another zombie; a lone survivor cannot push you both.', 'Everyone runs at the same speed, so smart routes matter more than sprinting in a straight line.'],
    extra: ['Maps: Hollow Avenue, Frozen Harbour, the subway station, the beach boardwalk and more.', 'Zombie classes and survivor guns are listed in the in-game shop with their level locks.', 'Bots in Infection use the learned AI model trained on real play.'],
  },
  bedwars: {
    what: 'A team strategy game on floating islands. Each team has a base with a bed, a forge that spits out money, and traders. As long as your bed stands, you come back every time you die. Break the other teams\' beds, then knock out their players for good. Two, four or eight teams fight on maps like Skyhearth Isles, Twinspire Rift, Eightfold Reach and Lantern Ring.',
    how: ['Grab the Silver your forge drops on your island and buy wool blocks and a stone sword from your trader.', 'Cover your bed: strong blocks right on top (timber, blast-proof Moonstone), wool on the outside.', 'Bridge out with wool (right click while walking backwards to the edge, or sneak with Shift).', 'Collect Gold from the gold generator islands between neighbouring bases and diamonds from the middle island.', 'Spend Gold on better swords, separate armor pieces (helmet, chest, legs, boots), bows, TNT, fireballs and ender pearls. Team upgrades (sharpness, protection, faster forge) and traps cost Coins.', 'Bridge to an enemy island, break through their bed cover (pickaxe for stone, axe for wood, shears for wool) and break the bed.', 'Once a team has no bed, its players are out on their next death.'],
    win: 'The last team with anyone still alive wins. A timeline of events (Gold II, Gold III, diamond upgrades) speeds the game up the longer it goes.',
    tips: ['Never leave your bed uncovered: a single layer of wool is broken in seconds.', 'Bridge low and in straight lines; a diagonal bridge costs twice the blocks.', 'Fireballs knock players off bridges and blow up wool; pearls get you across a gap instantly.', 'Watch the top bar: each team box shows its players and whether its bed still stands.', 'A Knockback Stick near the void wins fights even against better armor.', 'Do not chase into the void: sneak (Shift) near edges.'],
    extra: ['Bots defend in layers, collect gold and diamonds, rush the middle and raid other islands. They miss some swings so you can win fights.', 'TNT in Bed Wars lights itself when placed (it says so in the shop).'],
  },
  skywars: {
    what: 'A free-for-all on sky islands. Every player starts alone on a small island with a couple of chests. Loot gear, bridge out to the satellite islands and the ruined temple in the middle for better loot, and knock everyone else into the void.',
    how: ['When the cage opens, open your island chests (E or right click) and grab armor, a weapon and blocks.', 'Put armor on straight away and keep blocks in your hotbar.', 'Bridge to a nearby satellite island or straight to the middle, where the best chests are.', 'Fight with swords, bows, snowballs and eggs; push players toward the edges.', 'If you run out of blocks, break some from your own island (away from the edge).'],
    win: 'Be the last player alive. Falling into the void counts as a death, and death is final in this mode.',
    tips: ['Loot fast: the first player to the middle usually gets the best gear.', 'Snowballs and eggs knock people off bridges from far away.', 'Never fight on a one-block bridge if you can step onto solid ground first.', 'Watch above you: players can drop onto you from higher islands.'],
    extra: ['Up to 20 players. Bots loot, bridge and fight like players.'],
  },
  war: {
    what: 'A fast gunfight mode on five battle maps. Pick a kit, spawn and fight. Solo is everyone for themselves; team mode splits the room into two sides. Respawns are quick, so the action never stops.',
    how: ['Pick a kit from the shop (B): each kit has its own guns and gear.', 'Spawn and find enemies; left click to shoot, R to reload.', 'Use cover: walls, crates and buildings stop bullets (tall grass and flowers do not).', 'When you die, you are back in 3 seconds.'],
    win: 'Solo: the first player to 15 eliminations wins. Teams: the team with more eliminations when the round ends wins.',
    tips: ['Reload behind cover, never in the open.', 'Move while shooting: standing still makes you an easy target.', 'Shotguns rule close up; rifles win at range.', 'Building is off, so learn the maps and their sight lines.'],
    extra: ['Bots strafe, take cover and aim with human-like reaction times.'],
  },
  ctf: {
    what: 'Red against Blue, up to 8 players a side, each team with a fort and a flag. Sneak into the enemy fort, grab their flag and carry it back to your own base while your flag is safe at home.',
    how: ['Use the prep phase to pick a kit and plan who attacks and who defends.', 'Walk into the enemy flag to pick it up. Everyone can see who is carrying it.', 'Run it back to your own flag stand. Your own flag must be at home for the capture to count.', 'If the carrier dies, the flag drops; defenders return their flag by walking into it.', 'Build walls and ramps (building is allowed) to slow attackers down.'],
    win: 'The first team to 3 captures wins.',
    tips: ['Escort your flag carrier: one defender behind them makes a huge difference.', 'Keep at least one defender at home; a flag left alone is a free capture.', 'Use side paths: the straight route is where defenders wait.'],
    extra: ['Bot defenders stay near their flag; attackers take different routes.'],
  },
  hideseek: {
    what: 'A disguise game. Hiders turn into one of the blocks on the map (a barrel, a hay bale, a bookshelf and so on) and try to blend in with the scenery. Seekers have 4 minutes to find and hit every fake block. Every map has decoy props scattered around, so a disguise is never the only odd block in sight.',
    how: ['Hiders: open the disguise shop and pick a block that already appears near where you want to hide (up to 3 changes a round).', 'Stand still to lock into a solid block; moving shows you as a moving block.', 'Hide next to real blocks of the same kind, against walls, in corners.', 'Hider keys: C cycles through the props around you, F locks you in place, X taunts for points (more when a seeker is close). Disguise changes are free while hiding, then 3 a round.', 'Seekers: wait for the hide timer, then hit anything that looks out of place. Hiders take a few hits before they are found.'],
    win: 'Seekers win by finding every hider before the 4 minutes are up. Hiders win if anyone is still hidden at the end.',
    tips: ['A barrel in the middle of a street looks odd; a barrel next to three other barrels does not.', 'Seekers: listen and look for blocks that are not lined up with the grid.', 'Hiders: change disguise when a seeker walks past without hitting you; they may come back.'],
    extra: ['About 60 decoy props are placed in believable spots on every map, the same for every player.', 'Six maps: Lanternfall Estate, Honeybrook House, Tinkertop Toys, Stonehollow Keep, Brightfield School and Lantern Row. On each the seekers wait in a locked room.'],
  },
  raid: {
    what: 'The Hunger Games: 24 tributes on a big map with towns, ruins, towers and forests. Loot chests and supply drops, fight, and stay inside the shrinking storm wall. Only one walks away.',
    how: ['Drop in and loot the nearest buildings: chests have weapons, armor, food and blocks.', 'Use the grace period to gear up; nobody can be hurt until it ends.', 'Watch for supply drops: they hold the best loot but attract everyone.', 'Keep an eye on the storm wall; being outside it hurts more and more.', 'Fight, heal with food and golden apples, and keep moving toward the safe zone.'],
    win: 'The last tribute alive wins. Death is final.',
    tips: ['Do not fight at the start unless you have to: gear wins fights.', 'Small chests, gold and diamond chests all open; the rarer ones have better loot.', 'High ground and bows win long fights.'],
    extra: ['Bots loot chests at a human pace and use the items they find.'],
  },
  openraid: {
    what: 'A huge open world, 12000 by 12000 blocks with every biome, mountains, rivers and caves (the same land as Survival World, with bigger biomes). Up to 40 players and about 100 bots come and go. Mine, craft and build like Survival, grab guns from supply drops, and fight or team up with whoever you meet.',
    how: ['Spawn somewhere in the world with a starter kit. You are safe for a few seconds.', 'Chop, mine and craft like Survival World: tools, armor, a base.', 'Watch the map (M) and the radar for supply drops; they fall near players and hold guns and rare loot.', 'When you die, you come back 60 to 180 blocks from where you fell, not across the world.', 'Build a Nether portal or find a stronghold: the Ember Depths and the Far Isles are here too.'],
    win: 'There is no end: it is about surviving, getting rich and taking on the Void Dragon. Eliminations add to your score.',
    tips: ['Melee can never take more than a fifth of someone\'s health per hit, so fights take at least 5 sword hits.', 'Bots far from every player sleep, so the area around you is where the action is.', 'Mark your base by its coordinates (F3).'],
    extra: ['The world border is only in the normal world, not in the Nether or the End.', 'In games with more than 20 players, a few players with quick connections help the host: they pass the game on to a small group of others and run some of the bots. It switches on and off by itself.'],
  },
  parkour: {
    what: 'Jump courses with themes, checkpoints, coins and a finish line. Six courses mix ladders, neo jumps around walls, fence hops, slab steps, jump pads and bonus coin routes. Race the bots or chase your own best time.',
    how: ['Wait for the countdown, then run.', 'Touch checkpoints on the way; falling sends you back to the last one.', 'Grab coins, often on harder side routes, for extra rewards.', 'Reach the finish pad to end your run and post your time.'],
    win: 'The first to reach the finish wins the race; your best time on each course is saved.',
    tips: ['Sprint-jump for long gaps; walk-jump for short precise ones.', 'Neo jumps: jump around the edge of a wall while holding forward and turning.', 'Jump pads launch you: line up before you step on.'],
    extra: ['Bots make mistakes and sometimes miss jumps, like players.'],
  },
  dino: {
    what: 'Survival in a jungle full of dinosaurs. Gather wood and stone, build a base, hunt raptors for food and gear, and survive the big rex waves at night. You have a limited number of lives.',
    how: ['Gather wood and stone and craft tools and weapons.', 'Build a walled base before the first night.', 'Hunt smaller dinos for raw meat and bones; cook meat for much more food.', 'At night rex waves attack: defend the base, use bows and TNT (light it with a Spark Striker).', 'Your lives show on screen; losing all of them ends your run.'],
    win: 'Survive as many nights as you can before your lives run out.',
    tips: ['Fight raptors in doorways so only one reaches you at a time.', 'A full hunger bar heals you between waves.', 'Big dinos cannot fit into one-block tunnels.'],
    extra: ['Dinos never one-shot you, and bots deal less damage to them than players.'],
  },
  survival: {
    what: 'An endless world that saves itself. Chop trees, mine ores, craft tools, build a home and survive the night when monsters come out. Biomes range from deserts and jungles to snowy taiga, badlands and cherry groves. Later you can open portals to the Ember Depths and the Far Isles and fight the Void Dragon.',
    how: ['Punch trees for logs and craft planks, sticks and a Crafting Table.', 'Make wooden then stone tools; mine coal and iron.', 'Build a shelter and a bed before night, and light it with torches.', 'Smelt ores in a furnace, make iron gear, then hunt for diamonds deep down.', 'See How to survive and Nether and End for the full guide.'],
    win: 'No end: build, explore and grow. The Void Dragon is the big goal.',
    tips: ['Always carry food and a water bucket.', 'Sleep to skip the night.', 'Mark where you left your base (F3 shows coordinates).'],
    extra: ['Your world, inventory and dimension are saved automatically.', 'Up to 10 players. The host\'s computer runs the whole world, so more would make it lag.'],
  },
  oneblock: {
    what: 'You stand on one magic block in the empty sky. Break it and it comes back as something new: dirt, wood, stone, ores and more, moving through phases with reward chests. Turn those drops into a whole island.',
    how: ['Break the magic block over and over; place what you get to grow your island.', 'Each phase changes what the block can turn into, with reward chests along the way.', 'Craft tools as soon as you can; they make the block come back faster.'],
    win: 'Reach the later phases and build the biggest island.',
    tips: ['Build a wall around the magic block early so drops do not fall off.', 'The magic block itself never falls, even when it turns into sand or gravel.'],
    extra: ['Up to 4 players share one island.'],
  },
  skyblock: {
    what: 'A tiny island with a tree and a cobblestone generator, floating in the sky. Expand your island, farm, sell what you make in the shop and build the best sky base.',
    how: ['Plant saplings from the tree and keep the wood coming.', 'Use the cobblestone generator (water next to lava) for endless stone.', 'Sell items in the shop and buy upgrades and new blocks.'],
    win: 'No end: grow the island and your coins.',
    tips: ['Never break the blocks under the generator.', 'Farm early; food and wood keep everything else going.'],
    extra: ['Up to 4 players share one island.'],
  },
  creative: {
    what: 'Build anything. Fly, use infinite blocks of every kind, break blocks instantly and never take damage. Your world saves itself.',
    how: ['Double-tap Space to fly; Space and Shift to go up and down.', 'Press E and search the palette for any block or item, including spawn eggs and the Spark Striker.', 'Right click to place, left click to break.', 'Invite friends to build together.'],
    win: 'There is no winning: it is your world.',
    tips: ['TNT waits until you light it with a Spark Striker.', 'Fireballs and other throwables work here too.'],
    extra: ['There is no health bar in Creative.'],
  },
  custom: {
    what: 'Games made by players. Play what others shared, or make your own with the editor and command blocks, which run JavaScript scripts.',
    how: ['Open CUSTOM GAMES and pick a game to play, or create a new one.', 'Build the world in the editor, set the rules, add command blocks for logic.', 'Press TEST GAME to play it, G to stop, SAVE to keep it.'],
    win: 'Each game sets its own goal.',
    tips: ['See the Custom Games and Script API pages for every command.'],
    extra: [],
  },
};

// ------------------------------------------------------------ data pages

async function loadData() {
  const D = {};
  const safe = async (f) => { try { await f(); } catch (e) { console.warn('[docs]', e); } };
  await Promise.all([
    safe(async () => { D.modes = (await import('../modes/catalog.js')).MODES; }),
    safe(async () => { const m = await import('../engine/world/blocks.js'); D.B = m.B; D.BLOCKS = m.BLOCKS; }),
    safe(async () => { const m = await import('../engine/game/items.js'); D.ITEMS = m.ITEMS; D.getItem = m.getItem; }),
    safe(async () => { await import('../modes/survival/items.js'); }),
    safe(async () => { const m = await import('../modes/survival/crafting.js'); D.recipes = [...(m.BASE_RECIPES ?? []), ...(m.BUILD_RECIPES ?? [])]; }),
    safe(async () => { D.smelt = (await import('../modes/survival/common.js')).SMELT; }),
    // Survival, the dimensions and Creative add their own creatures to MOBS when loaded.
    safe(async () => { D.MOBS = (await import('../game/mobs.js')).MOBS; await Promise.all(['../modes/survival/creatures.js', '../modes/survival/dimensions.js', '../modes/creative.js'].map((f) => import(f).catch(() => {}))); }),
    safe(async () => { D.biomes = (await import('../modes/survival/terrain.js')).BIOME_NAMES; }),
    safe(async () => { const m = await import('../events.js'); D.events = m.EVENTS; D.earn = m.EARN; }),
    safe(async () => { D.commands = (await import('../game/commands.js')).COMMANDS; }),
    safe(async () => { const m = await import('../game/commandblock.js'); D.api = m.API_DOCS; D.examples = m.EXAMPLES; }),
    // Mods: the guide's tables come from the validator's schema.
    safe(async () => { D.modSchema = await import('../mods/schema.js'); }),
    safe(async () => { const m = await import('../mods/store.js'); const { MODES } = await import('../modes/catalog.js'); D.modModes = [...m.MOD_MODES].map((id) => MODES.find((x) => x.id === id)?.name ?? id); }),
    safe(async () => { D.shapes = (await import('../engine/render/sprites.js')).spriteShapes(); }),
  ]);
  return D;
}

const nameOf = (D, id) => {
  if (!id) return '?';
  if (typeof id === 'string' && id.startsWith('block:')) return D.BLOCKS?.[Number(id.slice(6))]?.name ?? id;
  return D.getItem?.(id)?.name ?? D.ITEMS?.[id]?.name ?? String(id).replace(/_/g, ' ');
};

function dataPages(D) {
  const P = {};
  // One page per game mode.
  for (const m of D.modes ?? []) {
    const I = MODE_INFO[m.id] ?? {};
    P[`mode:${m.id}`] = { title: m.name, group: 'Game modes', body: () => `
      <div class="dc-hero">${artImg(m.id, 'wide', 'dc-pic')}<div><p class="dc-blurb">${esc(m.blurb ?? '')}</p>
      ${m.size ? `<p class="dc-meta"><b>Players:</b> up to ${m.size}${m.saved ? ' · <b>world saves</b>' : ''}${m.tag ? ` · <b>${esc(m.tag)}</b>` : ''}</p>` : ''}</div></div>
      ${I.what ? `${h('h3', 'What it is')}${h('p', esc(I.what))}` : ''}
      ${I.how?.length ? `${h('h3', 'How to play')}<ol>${I.how.map((x) => `<li>${t(esc(x))}</li>`).join('')}</ol>` : ''}
      ${I.win ? `${h('h3', 'How to win')}${h('p', esc(I.win))}` : ''}
      ${I.tips?.length ? `${h('h3', 'Tips')}${ul(I.tips.map(esc))}` : ''}
      ${I.extra?.length ? `${h('h3', 'Good to know')}${ul(I.extra.map(esc))}` : ''}` };
  }
  P.food = { title: 'Food', group: 'Survival', body: () => {
    const foods = Object.values(D.ITEMS ?? {}).filter((it) => it.kind === 'food').sort((a, b) => (b.food ?? 0) - (a.food ?? 0));
    return `${h('p', 'Hold right click to eat. Higher numbers fill more hunger (20 is a full bar). Golden food also heals.')}
      ${table(['Food', 'Hunger filled', 'Notes'], foods.map((f) => [esc(f.name), f.food ?? '', esc(f.golden ? 'Heals and protects' : f.hint ?? '')]))}`;
  } };
  P.blocks = { title: 'Blocks', group: 'Reference', body: () => {
    const rows = [];
    (D.BLOCKS ?? []).forEach((b, id) => { if (b?.name && id !== 0 && !b.hidden) rows.push([esc(b.name), Number.isFinite(b.hardness) ? b.hardness : 'unbreakable', [b.solid ? 'solid' : 'passable', b.liquid ? 'liquid' : '', b.light ? `light ${b.light}` : '', b.chest ? 'chest' : ''].filter(Boolean).join(', ')]); });
    return `${h('p', `${rows.length} blocks. Hardness is how long a block takes to break by hand (tools make it much faster).`)}${table(['Block', 'Hardness', 'Properties'], rows)}`;
  } };
  P.items = { title: 'Items', group: 'Reference', body: () => {
    const all = Object.values(D.ITEMS ?? {}).filter((it) => it.kind !== 'block' && it.name);
    const by = {};
    for (const it of all) (by[it.kind ?? 'other'] ??= []).push(it);
    return `${h('p', `${all.length} items, grouped by type.`)}${Object.keys(by).sort().map((k) => `${h('h3', esc(k[0].toUpperCase() + k.slice(1).replace(/_/g, ' ')))}${table(['Item', 'Stats', 'About'], by[k].sort((a, b) => a.name.localeCompare(b.name)).map((it) => [esc(it.name), [it.damage ? `${it.damage} dmg` : '', it.food ? `food ${it.food}` : '', it.armor ? `armor ${it.armor}` : '', it.mag ? `mag ${it.mag}` : '', it.tier != null && it.kind !== 'gun' ? `tier ${it.tier}` : ''].filter(Boolean).join(' · '), esc(it.hint ?? it.desc ?? '')]))}`).join('')}`;
  } };
  P.crafting = { title: 'Crafting', group: 'Survival', body: () => {
    const rs = (D.recipes ?? []).filter((r) => r?.out);
    return `${h('p', `${rs.length} recipes. Small ones (2x2) work in your inventory; the rest need a <b>Crafting Table</b>. The recipe book in the crafting screen shows what you can make right now.`)}
      ${table(['Makes', 'From', 'Where'], rs.map((r) => [`${esc(nameOf(D, r.out[0]))}${r.out[1] > 1 ? ` x${r.out[1]}` : ''}`, r.in.map(([id, n]) => `${n} ${esc(nameOf(D, id))}`).join(', '), r.station ? 'Crafting Table' : 'Inventory']))}`;
  } };
  P.smelting = { title: 'Smelting', group: 'Survival', body: () => {
    const rows = Object.entries(D.smelt ?? {}).map(([a, b]) => [esc(nameOf(D, a)), esc(nameOf(D, Array.isArray(b) ? b[0] : b))]);
    return `${h('p', 'Put the item in the top of a furnace and fuel (coal, charcoal, wood, planks) in the bottom.')}${table(['Put in', 'Get out'], rows)}`;
  } };
  P.mobs = { title: 'Mobs and creatures', group: 'Survival', body: () => {
    const rows = Object.entries(D.MOBS ?? {}).filter(([, m]) => m?.name).map(([, m]) => [esc(m.name), m.hp ?? '', m.damage ?? '-', m.boss ? 'boss' : m.hostile === 'always' ? 'hostile' : m.hostile === 'night' ? 'hostile at night' : m.hostile ? 'fights back' : 'peaceful', (m.drops ?? []).map((d) => esc(nameOf(D, d[0]))).join(', ')]);
    return `${h('p', 'Every creature in the game: Survival, Dino, One Block, Sky Block, the Ember Depths, the Far Isles and the Creative summon menu (J). Damage is in half-hearts.')}${table(['Mob', 'Health', 'Damage', 'Behaviour', 'Drops'], rows)}`;
  } };
  P.commands = { title: 'Commands', group: 'Custom Games', body: () => {
    const rows = Object.entries(D.commands ?? {}).filter(([, c]) => !c.hidden).map(([k, c]) => [`<code>/${esc(k)} ${esc(c.args ?? '')}</code>`, esc(c.desc ?? '')]);
    return `${h('p', 'Press <b>T</b> to open chat (or <b>/</b> to start a command straight away), then type the command. Some commands are only for the room owner (host) or operators (/op).')}
${h('h3', 'Admin commands')}
${ul([
  '<b>/gamemode</b> and <b>/give</b> need the admin code. Type <b>/admin</b> followed by the code once; it lasts until you reload the page.',
  'Add a player name at the end to use them on someone else: <b>/gamemode creative Sam</b>, <b>/give diamond 10 Sam</b>. Part of a name is enough.',
  '<b>/gamemode creative</b>: fly (double-tap Space), no damage or hunger, every block on E, summon creatures with J (in Survival too). <b>/gamemode survival</b> switches it all back, even inside the Creative world. <b>/gamemode spectator</b> lets you fly through walls and watch.',
  'Item names use underscores: <b>/give spark_striker</b>, <b>/give seeker_eye 12</b>, <b>/give obsidian 14</b>. The Items and Blocks pages list every name.',
])}
${h('h3', 'Handy keys')}
${ul([
  '<b>E</b> bag (and every block in creative) · <b>M</b> map in Survival, Raid, Dino and Creative · <b>J</b> summon creatures in creative · <b>F3</b> info screen (press again for more, again to hide) · <b>V</b> emotes · <b>Tab</b> players · <b>B</b> menu.',
])}
${h('h3', 'All commands')}
${table(['Command', 'What it does'], rows)}`;
  } };
  P.api = { title: 'Script API', group: 'Custom Games', body: () => `
    ${h('p', 'Everything a command block script can use. Click a code line to copy it.')}
    ${(D.api ?? []).map((g) => `${h('h3', esc(g.group))}${table(['Code', 'What it does'], g.items.map(([sig, desc]) => [`<code class="dc-copy">${esc(sig)}</code>`, esc(desc)]))}`).join('')}
    ${h('h3', 'Examples')}
    ${(D.examples ?? []).map((ex) => `<h4>${esc(ex.name)}</h4><pre class="dc-copy">${esc(ex.code)}</pre>`).join('')}` };
  return P;
}

// ------------------------------------------------------------ the window

const ORDER = ['Basics', 'Game modes', 'Survival', 'Mechanics', 'Custom Games', 'Mods', 'Reference'];

export async function openDocs(start = 'start') {
  document.getElementById('docs')?.remove();
  const root = document.createElement('div');
  root.id = 'docs';
  root.className = 'modal docs-modal';
  root.innerHTML = '<div class="docs-card"><div class="dc-load">Loading the docs...</div></div>';
  document.body.appendChild(root);
  const D = await loadData();
  const pages = { ...Object.fromEntries(Object.entries(GUIDES).map(([k, g]) => [k, g])), ...dataPages(D), ...modPages(D) };
  // Mode pages go in catalog order; everything else keeps its order.
  const groups = ORDER.map((g) => [g, Object.entries(pages).filter(([, p]) => p.group === g)]).filter(([, l]) => l.length);
  const card = root.querySelector('.docs-card');
  card.innerHTML = `
    <div class="dc-side">
      <div class="dc-head"><b>DOCS</b><button class="icon-btn dc-x" aria-label="Close">X</button></div>
      <input class="input dc-search" placeholder="Search the docs..." spellcheck="false">
      <nav class="dc-nav">${groups.map(([g, l]) => `<div class="dc-g">${g}</div>${l.map(([k, p]) => `<button data-page="${k}">${esc(p.title)}</button>`).join('')}`).join('')}</nav>
    </div>
    <div class="dc-main"></div>`;
  const main = card.querySelector('.dc-main');
  const cache = {};
  const html = (k) => (cache[k] ??= (() => { try { return pages[k].body(D); } catch (e) { return `<p>Could not build this page: ${esc(e.message)}</p>`; } })());
  const show = (k, hl = '') => {
    if (!pages[k]) return;
    card.querySelectorAll('.dc-nav button').forEach((b) => b.classList.toggle('on', b.dataset.page === k));
    main.innerHTML = `<h2>${esc(pages[k].title)}</h2>${html(k)}`;
    main.scrollTop = 0;
    if (hl) {
      const re = new RegExp(hl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const hit = [...main.querySelectorAll('td, li, p, h3, h4')].find((el) => re.test(el.textContent));
      if (hit) { hit.classList.add('dc-hit'); hit.scrollIntoView({ block: 'center' }); }
    }
  };
  // Search: page titles first, then any page whose text contains the words.
  const search = card.querySelector('.dc-search');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    card.querySelectorAll('.dc-g').forEach((el) => { el.style.display = q ? 'none' : ''; });
    if (!q) { card.querySelectorAll('.dc-nav button').forEach((b) => { b.style.display = ''; b.dataset.hl = ''; }); return; }
    card.querySelectorAll('.dc-nav button').forEach((b) => {
      const k = b.dataset.page, inTitle = pages[k].title.toLowerCase().includes(q);
      const inBody = !inTitle && html(k).replace(/<[^>]+>/g, ' ').toLowerCase().includes(q);
      b.style.display = inTitle || inBody ? '' : 'none';
      b.dataset.hl = inBody ? q : '';
    });
  });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = [...card.querySelectorAll('.dc-nav button')].find((x) => x.style.display !== 'none'); if (b) show(b.dataset.page, b.dataset.hl); } e.stopPropagation(); });
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (b) return show(b.dataset.page, b.dataset.hl);
    const c = e.target.closest('.dc-copy');
    if (c) { navigator.clipboard?.writeText(c.textContent).catch(() => {}); c.classList.add('dc-copied'); setTimeout(() => c.classList.remove('dc-copied'), 700); return; }
    if (e.target.closest('.dc-x')) root.remove();
  });
  root.addEventListener('click', (e) => { if (e.target === root) root.remove(); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') root.remove(); });
  show(pages[start] ? start : 'start');
}
