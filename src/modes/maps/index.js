// Infection maps. The game seed picks one (seed % length) so every machine
// builds the same map; startMode('infection', { map: '<id>' }) forces one.
import temple from './temple.js';
import quarter from './quarter.js';
import lab from './lab.js';
import town from './town.js';
import city from './city.js';
import site from './site.js';
import rimewater from './rimewater.js';
import hollow from './hollow.js';
import station from './station.js';
import sunreef from './sunreef.js';

export default [temple, quarter, lab, town, city, site, rimewater, hollow, station, sunreef];
