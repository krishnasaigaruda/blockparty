// Hide & Seek maps. The game seed picks one (seed % length) so every machine
// builds the same map; startMode('hideseek', { map: '<id>' }) forces one.
// Each map's build(w, r) returns { name, spawns, lobby, rooms, cell,
// cellSpawn, door, release, bounds }: the seekers wait in `cell` until the
// `door` cells open, and `release` is just outside that door.
import lanternfall from './lanternfall.js';
import honeybrook from './cozy.js';
import tinkertop from './toyshop.js';
import stonehollow from './castle.js';
import brightfield from './school.js';
import lanternrow from './market.js';

export default [lanternfall, honeybrook, tinkertop, stonehollow, brightfield, lanternrow];
