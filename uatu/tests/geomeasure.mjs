// Lieux : distance, azimut, coordonnées mal tapées. node tests/geomeasure.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
Object.assign(globalThis, require('../extension/site/geocodes.js')); require('../extension/site/geomeasure.js');
const M = globalThis.UATU_MEASURE, G = globalThis.UATU_GEO;
const near = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m || ''} ${a} ≠ ${b}`);

// Référence de Vincenty : Flinders Peak → Buninyong
const fl = { lat: -(37 + 57 / 60 + 3.7203 / 3600), lon: 144 + 25 / 60 + 29.5244 / 3600 }, bu = { lat: -(37 + 39 / 60 + 10.1561 / 3600), lon: 143 + 55 / 60 + 35.3839 / 3600 };
const v = M.inverse(fl, bu);
near(v.dist, 54972.271, 0.06); near(v.az, 306 + 52 / 60 + 5.37 / 3600, 2e-5); near(v.back, 127 + 10 / 60 + 25.07 / 3600, 2e-5);
near(M.direct(fl, v.az, v.dist).lat, bu.lat, 1e-8); near(M.direct(fl, v.az, v.dist).lon, bu.lon, 1e-8);
// Aller et retour, sur la sphère et l'ellipsoïde, y compris au passage de l'antiméridien
const paris = { lat: 48.8584, lon: 2.2945 };
for (const [a, b] of [[paris, { lat: 40.6892, lon: -74.0445 }], [{ lat: -17.7, lon: 178 }, { lat: -13.8, lon: -171.8 }], [paris, { lat: 48.8585, lon: 2.2946 }]])
  for (const [inv, dir] of [['sphere', 'sphereDirect'], ['inverse', 'direct']]) { const r = M[inv](a, b), p = M[dir](a, r.az, r.dist); near(p.lat, b.lat, 1e-6, inv); near(p.lon, b.lon, 1e-6, inv); }
const r = M.sphere({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }); near(r.az, 90, 1e-9); near(r.back, 270, 1e-9); near(r.dist, 111195, 1);
assert(M.inverse({ lat: 0.5, lon: 0 }, { lat: -0.5, lon: 179.7 }).dist > 19e6); // presque opposés : pas de boucle ni de NaN
assert.equal(M.inverse(paris, paris).dist, 0);
assert.deepEqual([0, 45, 114.6, 350, 292.5].map(M.cardinal), ['N', 'NE', 'ESE', 'N', 'ONO']);

// Azimut + distance
const leg = (s, az, d) => { const x = M.parseLeg(s); assert(x, s); near(x.az, az, 1e-9, s); near(x.dist, d, 1e-6, s); };
leg('246° 1919.48 km', 246, 1919480); leg('246 ➡️ 1919.48', 246, 1919480); leg('124 -> 659,14', 124, 659140); leg('177 983.98', 177, 983980);
leg('5 km au nord-est', 45, 5000); leg('300 m O', 270, 300); leg('43,5 km 114°', 114, 43500); leg('90° 500m', 90, 500); leg('NNO 3 mi', 337.5, 4828.032); leg('azimut 90° distance 2 NM', 90, 3704);
for (const s of ['48.8584, 2.2945', '48.8584 2.2945', '12 45.5', '400° 5 km', `48°51'30"N 2°17'40"E`, 'Paris', '']) assert.equal(M.parseLeg(s), null, s);

// Coordonnées mal tapées : toutes désignent la tour Eiffel
const eiffel = (s, e) => { const x = M.read(s); assert.equal(x.length, 1, s); near(x[0].lat, 48.8583, e || 2e-3, s); near(x[0].lon, 2.2944, e || 5e-3, s); assert(!x[0].options, s); };
for (const s of [`48°51'30"N 2°17'40"E`, `48° 51’ 30’’ nord, 2° 17’ 40’’ est`, `N 48°51'30" E 2°17'40"`, '48 51 30 N 2 17 40 E', '48d51m30s N 2d17m40s E', '485130N 0021740E', '48,8584,2,2945', '48,8584 2,2945', '48.8584_2.2945',
  '+48.8584, +2.2945', 'lat: 48.8584 lon: 2.2945', 'lon 2.2945 lat 48.8584', 'E 2.2945 N 48.8584', `48°51.5'N 2°17.67'E`, `48º51´30”N, 2º17´40”E`, '48.8584° 2.2945°', '48.8584\n2.2945']) eiffel(s);
near(M.read(`N 48°51'30" W 2°17'40"`)[0].lon, -2.29444, 1e-4);
near(M.read(`26°12'14"S 28°2'50"E`)[0].lat, -26.20389, 1e-4);
assert.equal(M.read('48.8584, 2.2945\n40.6892, -74.0445').length, 2);
// Hémisphères
const opts = (s) => (M.read(s)[0].options || []).map((o) => o.label);
assert.deepEqual(opts(`33°51' 24.5", 151°12' 54.7"`), ['N E', 'N O', 'S E', 'S O']);
assert.deepEqual(opts('33 51 24.5 151 12 54.7'), ['N E', 'N O', 'S E', 'S O']);
assert.deepEqual(opts(`33°51'24"S 151°12'54"`), ['S E', 'S O']); assert.deepEqual(opts(`33°51'24", 151°12'54"E`), ['N E', 'S E']); assert.deepEqual(opts(`-33 51 24, 151 12 54`), ['S E', 'S O']);
assert.match(M.read(`35° 43’ 76’’ nord, 5° 32’ 32’’ est`)[0].notes[0], /59/);
assert.match(M.read('151.2152, -33.8568')[0].notes[0], /inversé/);
// Ce qui n'est pas un lieu
for (const s of ['06 12 34 56 78', '23/12/2026', '192.168.1.1', '12 14', 'il y a 26 chats et 12.5 chiens', '48 N 2 N', '2026', 'v1.2.3', '']) assert.equal(M.read(s).length, 0, s);
// Les autres formats passent toujours
assert.equal(M.read('u09tunquc')[0].kind, 'geohash'); assert.equal(M.read('31U DQ 48251 11932')[0].kind, 'MGRS'); assert.equal(M.read('///filled.count.soap')[0].kind, 'what3words');
// L'analyse automatique d'une page ne devine rien
for (const s of ['48 51 30 2 17 40', '53.19_13.16', '485130N 0021740E', '48,85 2,35', 'partie 2 de 2, puis partie 1 de 3', '1 décembre, 2 décembre', 'image 3D et 2D', 'le soleil tourne de 3° toutes les 10 minutes, puis de 120°', '3D8B1d', `il fait 25° ici. ${'x '.repeat(40)} et 12° là-bas`]) assert.equal(G.findAll(s, { strict: true }).length, 0, s);
near(G.findAll(`S 33°51'24" W 70°40'10"`)[0].lon, -70.66944, 1e-4);
assert.equal(G.sunCalcUrl(48.8584, 2.2945, '1919-07-14', '11:10'), 'https://www.suncalc.org/#/48.85840,2.29450,17/1919.07.14/11:10/1/3');
assert(G.mapLinks({ lat: 48.8584, lon: 2.2945 }).some((m) => m.name === 'SunCalc'));
// Formats de page : exiftool, 48d51m30s
near(G.findAll(`33 deg 51' 24.50" S, 151 deg 12' 54.70" E`)[0].lat, -33.85681, 1e-4); near(G.findAll('48d51m30s N 2d17m40s E')[0].lon, 2.29444, 1e-4);
// Une lettre qui commence le mot voisin n'est pas un hémisphère ; les écritures collées restent lues
const strict = (s, lat, lon) => { const x = G.findAll(s, { strict: true }); assert.equal(x.length, 1, s); near(x[0].lat, lat, 1e-3, s); near(x[0].lon, lon, 1e-3, s); };
for (const sep of ['', ' ', '\t', '\n']) {
  for (const w of ['Opéra', 'OPÉRA', 'Œuvre', 'Ouvert', 'Oé', 'Wagram', 'western', 'Nation', 'Site']) strict(`48°52'19"N 2°19'54"${sep}${w}`, 48.87194, 2.33167);
  strict(`48.87194, 2.33167${sep || ' '}Opéra`, 48.87194, 2.33167); strict(`48.87194, 2.33167${sep || ' '}Oéa`, 48.87194, 2.33167);
  strict(`Palais${sep}48°52'19" 2°19'54"`, 48.87194, 2.33167); strict(`Bastion${sep || ' '}48°52'19"N 2°19'54"E`, 48.87194, 2.33167);
}
for (const s of [`51°30'2"N0°7'28"W`, `51°30'2"N 0°7'28"W`, `N51°30'2"W0°7'28"`, `51°30'2"N 0°7'28"WLondres`, `51°30'2"n 0°7'28"w`, `51°30'2" nord, 0°7'28" ouest`, `51°30'2"Nord0°7'28"Ouest`, `nord 51°30'2", ouest 0°7'28"`, `51°30'2"N 0°7'28"W.`, `51°30'2"N\t0°7'28"W\tOpéra`, '51.50055 N, 0.12444 W', '51.50055 nord, 0.12444 ouest', '51.50055N 0.12444W']) strict(s, 51.50055, -0.12444);
console.log('OK');
