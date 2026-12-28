// Carte : mesures, lecture d'une liste de lieux, sauvegarde. node tests/mapdata.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
Object.assign(globalThis, require('../extension/site/geocodes.js')); require('../extension/site/geomeasure.js'); require('../extension/site/mapdata.js');
const D = globalThis.UATU_MAP, M = globalThis.UATU_MEASURE;
const near = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m || ''} ${a} ≠ ${b}`);

// Surface : carrés de 1° sur l'ellipsoïde (valeurs exactes entre deux parallèles : 12 308.8 km² à l'équateur) ; bords = grands cercles, d'où la tolérance
near(D.area([[0, 0], [1, 0], [1, 1], [0, 1]]) / 1e6, 12308.8, 2);
near(D.area([[2, 48], [2.001, 48], [2.001, 48.001], [2, 48.001]]), M.inverse({ lat: 48.0005, lon: 2 }, { lat: 48.0005, lon: 2.001 }).dist * M.inverse({ lat: 48, lon: 2 }, { lat: 48.001, lon: 2 }).dist, 0.5);
near(D.area([[0, 0], [90, 0], [0, 90]]) / 1e6, 510065622 / 8, 5); // un huitième de la Terre
near(D.area([[0, 80], [90, 80], [180, 80], [-90, 80]]) / 1e6, 2 * 1117 ** 2, 15000); // pôle à l'intérieur
near(D.area([[179, 0], [-179, 0], [-179, 1], [179, 1]]) / 1e6, 2 * 12308.8, 10); // antiméridien
assert.equal(D.area([[0, 0], [1, 1]]), 0);
near(D.circleArea(1000), Math.PI * 500 ** 2, 1); near(D.circleLength(1000), Math.PI * 1000, 0.01);
assert(D.crosses([[0, 0], [1, 1], [1, 0], [0, 1]])); assert(!D.crosses([[0, 0], [1, 0], [1, 1], [0, 1]])); assert(!D.crosses([[179, 0], [-179, 0], [-179, 1], [179, 1]]));
// Cercle : tous les points à un rayon du centre ; autour du pôle, l'anneau passe par le pôle
for (const c of [[2.3, 48.8], [179.9, 10], [20, 89]]) for (const p of D.circle(c, 500000)) near(M.sphere({ lon: c[0], lat: c[1] }, { lon: p[0], lat: p[1] }).dist, 250000, 1);
const polar = D.fill(D.circle([20, 89], 500000), true); assert(polar.some((p) => p[1] === 90)); assert.deepEqual(polar[0], polar.at(-1));
near(D.length([[0, 0], [1, 0], [1, 1]]), 2 * 111195, 2);
const far = D.path([[170, 10], [-170, 10]]); assert(far.at(-1)[0] === 190 || Math.abs(far.at(-1)[0] - 190) < 1e-6);

// Lignes : nom et position, dans tous les ordres
const at = (s, name, lat = 48.8584, lon = 2.2945, e = 2e-3) => { const r = D.readLine(s); assert(r, 'non lu : ' + s); assert.equal(r.name, name, s); near(r.c[1], lat, e, s); near(r.c[0], lon, e, s); };
at('48.8584, 2.2945', ''); at('Tour Eiffel, 48.8584, 2.2945', 'Tour Eiffel'); at('48.8584, 2.2945, Tour Eiffel', 'Tour Eiffel'); at('Tour Eiffel 48.8584 2.2945', 'Tour Eiffel');
at('Tour Eiffel : 48.8584, 2.2945', 'Tour Eiffel'); at('Tour Eiffel;48,8584;2,2945', 'Tour Eiffel'); at('Tour Eiffel\t48.8584\t2.2945', 'Tour Eiffel'); at('- Tour Eiffel (48.8584, 2.2945)', 'Tour Eiffel');
at(`Tour Eiffel : 48°51'30"N 2°17'40"E`, 'Tour Eiffel'); at(`Tour Eiffel 48°51'30"N 2°17'40"E`, 'Tour Eiffel'); at(`48°51'30"N 2°17'40"E - Tour Eiffel`, 'Tour Eiffel');
at('Pont, 3 : 48.8584, 2.2945', 'Pont, 3'); at('Rue du 11 novembre 48.8584, 2.2945', 'Rue du 11 novembre'); at('Rio, -22.9519, -43.2105', 'Rio', -22.9519, -43.2105); at('Rio 22.9519 S, 43.2105 O', 'Rio', -22.9519, -43.2105);
at('Cache : u09tunquc', 'Cache'); at('Zéro, 45, 5', 'Zéro', 45, 5); at('48.8584, 2.2945 Est de la tour', 'Est de la tour');
for (const s of ['Paris', 'dunes', 'rendez-vous à 14.30', 'Version 1.2, puis 3', 'Lyon, 95.5, 200.1']) assert.equal(D.readLine(s), null, s);

// Tableaux avec en-têtes
let t = D.readText('nom,latitude,longitude,description,groupe\n"Café, bar",48.85,2.35,"dit ""le coin""",Bars\nVide,,,,\nEntier,45,5,,');
assert.equal(t.items.length, 2); assert.equal(t.items[0].name, 'Café, bar'); assert.equal(t.items[0].note, 'dit "le coin"'); assert.equal(t.items[0].group, 'Bars'); assert.equal(t.bad.length, 1); assert.deepEqual(t.items[1].c, [5, 45]);
t = D.readText('Name;Lon;Lat\nA;2,35;48,85'); assert.deepEqual(t.items[0].c, [2.35, 48.85]);
t = D.readText('A 48.1, 2.1\npas un lieu\n\nB 48.2, 2.2'); assert.equal(t.items.length, 2); assert.deepEqual(t.bad, ['pas un lieu']);

// Sauvegarde : aller et retour sans perte
const st = D.empty(), L = st.layers[0].id; st.groups.push({ id: 'g', layer: L, name: 'Groupe', on: false });
st.items = [{ id: '1', type: 'point', name: 'P', note: 'n', color: '#ff0000', icon: 'star', on: true, layer: L, group: 'g', c: [2, 48] }, { id: '2', type: 'circle', name: 'C', color: '#00ff00', on: false, layer: L, group: null, c: [2, 48], d: 5000, unit: 'km' }, { id: '3', type: 'line', name: 'L', color: '#0000ff', on: true, layer: L, group: null, pts: [[2, 48], [10, 50]] }, { id: '4', type: 'area', name: 'S', color: '#0000ff', on: true, layer: L, group: null, pts: [[2, 48], [10, 50], [5, 45]] }];
const back = D.readText(JSON.stringify(D.toGeojson(st)));
assert.equal(back.own.groups[0].name, 'Groupe'); assert.equal(back.items.length, 4);
back.items.forEach((x, i) => { const o = st.items[i]; for (const k of ['type', 'name', 'color', 'icon', 'on', 'layer', 'group', 'c', 'd', 'pts']) assert.deepEqual(x[k], o[k], o.type + ' ' + k); });
// Autres GeoJSON, réparation d'un état incohérent
assert.equal(D.readText('{"type":"Point","coordinates":[2,48]}').items.length, 1);
assert.equal(D.readText('{"type":"Feature","geometry":null,"properties":{"name":"x"}}').bad[0], 'x');
const fixed = D.repair({ layers: [{ id: 'a' }], items: [{ layer: 'zzz', group: 'q' }] }); assert.equal(fixed.items[0].layer, 'a'); assert.equal(fixed.items[0].group, null); assert.equal(D.repair(null).layers.length, 1);

// Tracé enregistré : 1 point par seconde à 1,5 m/s, un arrêt de 5 min au milieu, une coupure de 10 min à la fin
{
  const pts = [], times = [], alts = [], t0 = D.parseTime('2026-12-20T13:00:00Z'), m = 1 / 111195; let y = 48, t = 0;
  const put = (z) => { pts.push([2, y]); times.push(t0 + t); alts.push(z); };
  for (let i = 0; i <= 600; i++) { put(30 + i / 10); if (i < 600) { y += 1.5 * m; t++; } }
  for (let i = 0; i < 300; i++) { t++; put(90 + (i % 2)); }
  for (let i = 0; i < 400; i++) { y += 1.5 * m; t++; put(+(90 - i / 20).toFixed(1)); }
  t += 600; y += 900 * m; put(70);
  const track = { t0, t: times.map((x) => x - t0), z: alts }, it = { type: 'line', pts, track }, f = D.trackInfo(it);
  assert.equal(f.duration, 1900); near(f.dist, 2400, 3); assert.equal(f.stops.length, 1);
  near(f.stops[0].from, t0 + 600, 18, 'début arrêt'); near(f.stops[0].to, t0 + 900, 18); assert.equal(f.gaps.length, 1); near(f.gaps[0].dist, 900, 2);
  near(f.avg, 1.5, 0.05); near(f.max, 1.5, 0.05); near(f.up, 60, 5); near(f.down, 20, 6); near(D.speedAt(it, f, 100), 1.5, 0.05);
  // Aller-retour par GeoJSON, sans perte
  const st = D.empty(); st.items = [{ id: 'a', name: 'T', note: '', on: true, color: '#c2264f', layer: st.layers[0].id, group: null, ...it }];
  const back = D.readGeojson(JSON.parse(JSON.stringify(D.toGeojson(st)))).items[0];
  assert.deepEqual(back.track, track); assert.deepEqual(back.pts, pts);
  assert(D.repair(structuredClone(st)).items[0].track); const bad = structuredClone(st); bad.items[0].track.t.pop(); assert(!D.repair(bad).items[0].track);
  const mixed = D.trackInfo({ pts: [[0, 0], [0, 1], [0, 2]], track: { t0: 0, t: [10, 0, 20] } }); assert.equal(mixed.sorted, false); assert.equal(mixed.stops.length, 0);
}
// Vitesse par segment : marche puis voiture, avec un saut GPS isolé de 2 km pendant la marche
{
  const pts = [], t = [], m = 1 / 111195; let y = 48;
  for (let i = 0; i < 1000; i++) { pts.push([2, y]); t.push(i); y += (i < 600 ? 1.4 : 14) * m; }
  const jump = 300, clean = D.trackInfo({ type: 'line', pts: pts.map((p) => [...p]), track: { t0: 0, t } });
  pts[jump] = [2.027, pts[jump][1]];
  const it = { type: 'line', pts, track: { t0: 0, t } }, f = D.trackInfo(it);
  near(f.max, 14, 0.1, 'saut ignoré'); near(f.v[jump], 1.4, 0.05); near(f.v[800], 14, 0.1); assert.equal(f.scale, clean.scale); assert.equal(f.scale, 12); assert(f.dist > 4000 + clean.dist - 100);
  assert.deepEqual([null, 0, 1.4, 14, 99].map((v) => D.speedClass(f, v)), [-1, 0, 0, 4, 4]);
  // Un vrai aller-retour rapide n'est pas un saut
  const go = []; for (let i = 0; i <= 40; i++) go.push([2, 48 + (i < 20 ? i : 40 - i) * 140 * m]);
  near(D.trackInfo({ type: 'line', pts: go, track: { t0: 0, t: go.map((_, i) => i * 10) } }).max, 14, 0.1);
  // Aller et retour au même endroit : deux passages
  const p = D.passes({ pts: go }, [2, 48 + 1450 * m], 30); assert.equal(p.length, 2); assert.equal(p[0].i, 10); near(p[0].f, 0.36, 0.02); assert.equal(D.passes({ pts: go }, [2.1, 48], 30).length, 0);
  // Points en double (même heure) et vitesse gardée dans l'export
  const dup = D.trackInfo({ type: 'line', pts: go, track: { t0: 0, t: go.map((_, i) => (i >> 1) * 20) } }); assert(dup.v.every((v) => v == null || isFinite(v)));
  const st = D.empty(); st.items = [{ id: 'a', name: 'T', note: '', on: true, color: '#c2264f', layer: st.layers[0].id, group: null, speed: true, ...it }]; assert.equal(D.readGeojson(JSON.parse(JSON.stringify(D.toGeojson(st)))).items[0].speed, true);
}
assert.equal(D.parseTime('2026-12-20T13:00:00'), D.parseTime('2026-12-20T14:00:00+01:00')); assert.equal(D.parseTime('hier'), null);
assert.deepEqual([45, 125, 3600, 5400, 90061].map(D.fmtSpan), ['45 s', '2 min 05 s', '1 h 00', '1 h 30', '1 j 1 h 01']);
console.log('Carte : tout est bon.');
