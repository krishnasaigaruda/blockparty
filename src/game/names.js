// Player-like names for bots and hub walkers: varied gamer tags built from a
// big word pool in several styles. Family-friendly, no real people or brands,
// and no repeats within one room (pass a `taken` set).
const ADJ = ['Swift', 'Lucky', 'Bouncy', 'Crafty', 'Sneaky', 'Mighty', 'Fluffy', 'Cosmic', 'Sunny', 'Brave', 'Frosty', 'Shiny',
  'Sleepy', 'Fuzzy', 'Spicy', 'Zippy', 'Jolly', 'Wild', 'Rapid', 'Silent', 'Golden', 'Misty', 'Stormy', 'Lazy', 'Happy', 'Clever',
  'Tiny', 'Giant', 'Neon', 'Electric', 'Crystal', 'Shadow', 'Lunar', 'Solar', 'Mega', 'Ultra', 'Hyper', 'Epic', 'Chill', 'Wobbly',
  'Grumpy', 'Cheery', 'Dizzy', 'Salty', 'Sugary', 'Crunchy', 'Velvet', 'Iron', 'Copper', 'Ruby', 'Jade', 'Amber', 'Arctic', 'Blazing'];
const NOUN = ['Fox', 'Lynx', 'Parrot', 'Beetle', 'Walrus', 'Bison', 'Cobra', 'Heron', 'Yeti', 'Sphinx', 'Golem', 'Quokka', 'Otter', 'Panda', 'Knight', 'Dragon', 'Cactus', 'Ninja', 'Golem', 'Waffle', 'Pancake',
  'Pretzel', 'Donut', 'Cookie', 'Kiwi', 'Melon', 'Berry', 'Tiger', 'Wolf', 'Falcon',
  'Penguin', 'Koala', 'Llama', 'Gecko', 'Turtle', 'Badger', 'Hamster', 'Raccoon', 'Moose', 'Shark', 'Squid', 'Owl', 'Meteor',
  'Orbit', 'Pilot', 'Wizard', 'Ranger', 'Viking', 'Pirate', 'Robot', 'Builder', 'Miner', 'Sprinter', 'Jumper', 'Blaster', 'Hero',
  'Bandit', 'Sparrow', 'Badge', 'Boulder', 'Cloud', 'Storm', 'Thunder', 'Ember', 'Frost', 'Breeze', 'Pumpkin', 'Sprout', 'Clover'];
const SHORT = ['Ash', 'Blu', 'Dex', 'Eli', 'Finn', 'Gus', 'Hux', 'Ira', 'Jet', 'Kip', 'Leo', 'Nyx', 'Orin', 'Ruby', 'Sol', 'Tex', 'Zed', 'Kai', 'Ace', 'Rex', 'Jax', 'Bo', 'Lux', 'Max', 'Ivy', 'Rio', 'Mo', 'Taz', 'Vex', 'Zia', 'Cyd',
  'Remy', 'Sage', 'Toby', 'Wren', 'Yuki', 'Zara', 'Milo', 'Nico', 'Ozzy', 'Pax', 'Quin', 'Rue'];
const TAILS = ['Pro', 'YT', 'TV', 'Gamer', 'Plays', 'Live', 'Craft', 'King', 'Queen', 'HD', 'MC', 'XD', 'GG', 'OP'];
// Never build these (simple safety net for odd combinations).
const BLOCK = /kill|dead|hate|stupid|dumb|ugly|fat|poop/i;

const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
const num = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

function makeOne(r) {
  const s = r();
  if (s < 0.28) return `${pick(ADJ, r)}${pick(NOUN, r)}${r() < 0.7 ? num(r, 1, 999) : ''}`;            // FrostyOtter52
  if (s < 0.42) return `${pick(ADJ, r).toLowerCase()}${pick(NOUN, r).toLowerCase()}`;                     // frostyotter
  if (s < 0.56) return `${pick(SHORT, r)}${num(r, 10, 9999)}`;                                            // Dex7731
  if (s < 0.66) return `${pick(NOUN, r).toLowerCase()}_${pick(NOUN, r).toLowerCase()}`;                   // comet_rider-ish
  if (s < 0.74) return `The${pick(NOUN, r)}${pick(['', '', 'King', 'Boss', num(r, 1, 99)], r)}`;          // TheOtterKing
  if (s < 0.82) return `${pick(NOUN, r)}${pick(TAILS, r)}`;                                               // PandaPlays
  if (s < 0.9) return `${pick(SHORT, r)}_${pick(ADJ, r).toLowerCase()}`;                                  // Kai_frosty
  return `x${pick(ADJ, r)}${pick(SHORT, r)}x`;                                                            // xNeonZedx
}

export function botName(i = 0, r = Math.random, taken = null) {
  for (let tries = 0; tries < 30; tries++) {
    const n = makeOne(r).slice(0, 16);
    if (BLOCK.test(n)) continue;
    if (taken && taken.has(n.toLowerCase())) continue;
    taken?.add(n.toLowerCase());
    return n;
  }
  return `Player${num(r, 100, 9999)}`;
}
