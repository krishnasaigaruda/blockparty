// Every game mode on the Play screen. `load` imports the mode module
// lazily. A mode with `external` would open in a new tab instead.
// Custom Games opens the custom games browser (`hubScreen`) instead of the
// usual mode window.
//   size:   how many players a room holds (shown on the cards)
//   saved:  the world is kept between sessions
//   accent: second color for the card art and badges
import { B } from '../engine/world/blocks.js';

export const MODES = [
  { id: 'infection', name: 'Infection', tag: 'HOT', color: '#5bd23c', accent: '#d4ff4a', icons: [B.MOSS, B.SLATE, B.RED_BRICK], size: 12, featured: true,
    blurb: 'One player starts infected. Survivors blast goo and hold out; every tag turns a survivor. Last one standing wins.', load: () => import('./infection.js') },
  { id: 'bedwars', name: 'Bed Wars', tag: 'CLASSIC', color: '#ff4b4b', accent: '#ffb03f', icon: B.BED, icons: [B.FLUFF + 0, B.TIMBER, B.MOON], size: 16,
    blurb: 'Protect your bed, break theirs. Spend the Silver and Gold your forge makes at your traders, then bridge out and raid.', load: () => import('./bedwars.js') },
  { id: 'skywars', name: 'Sky Wars', tag: 'HOT', color: '#3fb8ff', accent: '#bff4ff', icons: [B.TURF, B.CHEST, B.GLASS], size: 40,
    blurb: 'Start on your own sky island, loot chests, bridge out and knock everyone into the void.', load: () => import('./skywars.js') },
  { id: 'war', name: 'War', tag: 'NEW', color: '#ff8a2a', accent: '#3f8bff', icons: [B.CLAY + 0, B.CLAY + 1, B.BRICKS], size: 12,
    blurb: 'Gunfights on 5 battle maps. Solo is everyone for themselves (first to 15), or play in teams. Pick a kit and fight.', load: () => import('./war.js') },
  { id: 'ctf', name: 'Capture the Flag', tag: 'NEW', color: '#ff4b6a', accent: '#3f8bff', icons: [B.FLUFF + 0, B.FLUFF + 1, B.LOG_DARK], size: 16,
    blurb: 'Red vs Blue, up to 8v8. Sneak into their fort, grab their flag and run it home while yours is safe. First to 3 captures wins.', load: () => import('./ctf.js') },
  { id: 'hideseek', name: 'Hide & Seek', tag: 'FUN', color: '#b06bff', accent: '#ffd23f', icons: [B.CRATE, B.BOOKSHELF, B.PUMPKIN], size: 12,
    blurb: 'Hiders turn into props that fit the map and blend in. Seekers have 4 minutes to find every fake prop.', load: () => import('./hideseek.js') },
  { id: 'raid', name: 'The Hunger Games', tag: 'BATTLE', color: '#e0b04a', accent: '#b04aff', icons: [B.CHEST, B.LOG_DARK, B.MOSS], size: 24,
    blurb: 'Sixteen drop in, loot the map, and the storm wall closes in. Be the last one standing.', load: () => import('./raid.js') },
  { id: 'openraid', name: 'Raid', tag: 'NEW', color: '#2fbf9f', accent: '#ffd23f', icons: [B.CRATE, B.TURF, B.SNOW], size: 40,
    blurb: 'A huge open world. Drop in any time, scavenge loot drops and guns, survive.', load: () => import('./openraid.js') },
  { id: 'parkour', name: 'Parkour', tag: '', color: '#3fe0e0', accent: '#ffe14a', icons: [B.CHECKPOINT, B.JUMP_PAD, B.FINISH], size: 8,
    blurb: 'Six themed jump courses with checkpoints and coins. Race the bots or chase your own best time on every course.', load: () => import('./parkour.js') },
  { id: 'dino', name: 'Dino Survival', tag: 'NEW', color: '#8ac83a', accent: '#ffcf4a', icons: [B.JUNGLE_LOG, B.JUNGLE_LEAF, B.MUD], size: 8,
    blurb: 'A jungle full of dinosaurs. Gather, build a base, hunt raptors and survive the big rex waves.', load: () => import('./dino.js') },
  { id: 'survival', name: 'Survival World', tag: '', color: '#62c64b', accent: '#ff9a3f', icons: [B.TURF, B.STONE, B.DIAMOND_ORE], size: 10, saved: true,
    blurb: 'An open world: chop, mine, craft and build. Monsters come out at night.', load: () => import('./survival.js') },
  { id: 'oneblock', name: 'One Block', tag: '', color: '#ffd23f', accent: '#ff6fd8', icons: [B.ONE_BLOCK, B.OAK_LOG, B.IRON_ORE], size: 4, saved: true,
    blurb: 'You stand on a single magic block. Mine it and it comes back as something new. Grow an island.', load: () => import('./oneblock.js') },
  { id: 'skyblock', name: 'Sky Block', tag: '', color: '#3fd6a0', accent: '#fff07a', icons: [B.TURF, B.COBBLE_GEN, B.OAK_LEAF], size: 4, saved: true,
    blurb: 'A tiny island, a tree and a cobble generator. Expand, farm, sell and build the best sky base.', load: () => import('./skyblock.js') },
  { id: 'creative', name: 'Creative', tag: 'BUILD', color: '#ff7ad9', accent: '#7af0ff', icons: [B.QUARTZ, B.FLUFF + 6, B.GLASS], size: 8, saved: true,
    blurb: 'Fly, infinite blocks of every kind, instant breaking. Build anything; your world is saved.', load: () => import('./creative.js') },
  { id: 'custom', name: 'Custom Games', tag: 'MAKE', color: '#7a5cff', accent: '#3ff0ff', icons: [B.COMMAND_BLOCK, B.LAMP, B.JUMP_PAD], size: 12, hubScreen: 'custom', featured: true,
    blurb: 'Play games other players made, or build your own with command blocks and share it.', load: () => import('./custom.js') },
];

export const modeById = (id) => MODES.find((m) => m.id === id);
