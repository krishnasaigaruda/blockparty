# Writing a BlockParty mode

A mode is `src/modes/<id>.js` exporting a default object. `game/runtime.js` (the `Game`) runs it.
Online: the HOST runs everything except each player's own movement/inventory; `generate()` runs on
every machine with the same seeded `rand` (never use Math.random in generate).

```js
export default {
  id, name,
  world: { size: [sx, sy, sz] /* multiples of 16 */, sky: 'day'|'sunset'|'night'|'jungle'|'void'|'neon'|'storm', fog: [near, far] },
  players: 12,            // total slots; bots fill what humans don't (bots: n to cap, false for none)
  music: 'game'|'menu'|'chill'|'boss',
  rules: { build, breakAll, breakPlaced, infiniteBlocks, instantBreak, fly, pvp, fall, hunger, respawn /*ticks|false*/,
           voidY, dropOnDeath, hpBar, armorSlots, regen, lateJoin, botParkour, showNames },
  persist: false,         // true: save(game) result + world edits stored in IndexedDB, given back as opts.save
  generate(world, rand, { save, seed, game }) -> map  // build blocks with world.put(); return { spawns, lobby, voidY, ... }
  setup(game),            // lobby over, bots added: teams, kits, teleports. Store state in game.data
  tick(game),             // 20/s on the host
  hud(game, actor) -> { objective: html, board: { title, rows: [html] }, boss: { name, frac } }
  onDeath(game, victim, killer, cause) -> { respawn: ticks|false }
  spawnPoint(game, actor) -> { x, y, z, yaw }, onRespawn(game, actor), onJoin(game, actor), onLeave(game, actor)
  isEnemy(game, a, b), onHit(game, attacker, target, dmg, {melee, gun, item}) -> dmg|false, onDamage(...)
  canBuild(game, a, x, y, z), canBreak(game, a, x, y, z, id), onPlace, onBreak, dropOf(game, id)
  fillChest(game, key) -> 27 slots, palette(game) -> item ids (creative), recipes: [{ out: [id, n], in: [[id, n]], station? }]
  onUse(game, actor, item), onInteract(game, actor, hit), botThink(game, actor, bot) -> goal
  save(game) -> object
  saveState(game) -> json, loadState(game, json)   // optional, host migration (game/migrate.js): the
                          // mode's rules state for the next host. Without them game.data is copied
                          // (Sets, Maps, actor references kept); add them for state outside game.data
  stateSkip: ['key'],     // optional: game.data keys the generic copy leaves out
}
```

Game helpers: `teleport(a,x,y,z,yaw)`, `setInventory(a, slots, armor)`, `give(a,id,n)`, `clearInventory(a)`,
`updateActor(a)` (after changing team/look/disguise), `title(to|null, main, sub, sec, color)`, `action(to, html)`,
`sound(name, at)`, `systemChat(html)`, `killFeed(k, v, how)`, `fxAll({k:'burst',...})`, `damage(a, n, cause, by)`,
`heal(a,n)`, `knock(a,dx,dz,str)`, `setSpectator(a,on)`, `respawn(a,pos)`, `spawnMob(kind,x,y,z)`, `spawnDrop(id,n,x,y,z)`,
`setTime(0..1)`, `end({ winners:[actors], winTitle, loseTitle, text })`, `world.set(x,y,z,id)` (synced edit).
Bot goals: `{type:'fight',target}`, `{type:'goto',x,y,z,near,sprint}`, `{type:'flee',from}`, `{type:'wander',center,radius}`,
`{type:'follow',target,dist}`, `{type:'shoot',target}`, `{type:'hold',look}`. Bot helpers: `bot.nearestEnemy(r)`, `bot.sees(a)`,
`bot.equipBest('melee'|'gun'|'block'|'food')`, `bot.canBridge()`.
