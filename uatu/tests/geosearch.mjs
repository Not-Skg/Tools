// Recherche de la carte : éléments, réponses des services, règles d'envoi. node tests/geosearch.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
Object.assign(globalThis, require('../extension/site/geocodes.js')); require('../extension/site/geosearch.js');
const S = globalThis.UATU_SEARCH;

// Éléments : accents, majuscules et tirets ignorés, nom avant note
const items = [{ name: 'Vu près du café', note: '' }, { name: 'Hôtel', note: 'à côté du Café-Tabac' }, { name: 'Café de l\'Œillet', note: '' }];
assert.deepEqual(S.mine(items, 'cafe').map((i) => i.name), ['Café de l\'Œillet', 'Vu près du café', 'Hôtel']);
assert.deepEqual(S.mine(items, 'cafe tabac').map((i) => i.name), ['Hôtel']);
assert.equal(S.mine(items, 'oeillet').length, 1); assert.equal(S.mine(items, '  ').length, 0); assert.equal(S.mine([{ }], 'x').length, 0);

// Photon : format documenté (README et docs/api-v1.md du projet)
const f = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
const eiffel = f({ osm_value: 'attraction', type: 'house', name: 'Tour Eiffel', street: 'Avenue Gustave Eiffel', housenumber: '5', postcode: '75007', city: 'Paris', country: 'France', countrycode: 'FR', extent: [2.2933, 48.8590, 2.2956, 48.8574] }, [2.2945, 48.8582]);
const [e] = S.readPhoton({ features: [eiffel, eiffel, f({}, [1, 1]), f({ name: 'X' }, [1, 95]), null] });
assert.deepEqual(e, { name: 'Tour Eiffel', sub: 'Site touristique, 5 Avenue Gustave Eiffel, 75007 Paris, France', c: [2.2945, 48.8582], zoom: 17, bbox: [[2.2933, 48.8574], [2.2956, 48.8590]] });
assert.equal(S.readPhoton({ features: [f({ housenumber: '5', street: 'Hauptstraße', city: 'Berlin', countrycode: 'DE' }, [13, 52])] })[0].name, 'Hauptstraße 5');
for (const bad of [null, {}, { features: 3 }]) { assert.deepEqual(S.readPhoton(bad), []); assert.deepEqual(S.readIgn(bad, 0), []); }

assert.deepEqual(S.readIgn({ features: [f({ _type: 'address', type: 'housenumber', score: 0.97, name: '10 Rue de Rivoli', city: 'Paris', postcode: '75004' }, [2.36, 48.85]), f({ _type: 'poi', score: 0.9, toponym: 'Lyon', name: ['Lyon'], category: ['administratif', 'commune'] }, [4.8, 45.7]), f({ _type: 'poi', score: 0.9, toponym: 'Z' }, [4, 45])] }, 0.7).map((x) => x.sub), ['75004 Paris, France', 'Commune, France', 'France']);

// Envoi : IGN seulement avec un chiffre, secours si Photon échoue, pas deux fois la même recherche
let calls = [], photon = () => ({ features: [eiffel] });
const ign = { features: [f({ _type: 'address', type: 'housenumber', score: 0.97, name: '10 Rue de Rivoli', city: 'Paris', postcode: '75004' }, [2.36041, 48.8555]), f({ _type: 'address', score: 0.45, name: 'Avenue Washington', city: 'Grenoble' }, [5.7, 45.1])] };
globalThis.fetch = async (u, o) => { calls.push(new URL(u).host); assert.equal(o.referrerPolicy, 'no-referrer'); assert.equal(o.credentials, 'omit'); const j = /photon/.test(u) ? photon() : ign; return { ok: !!j, status: j ? 200 : 503, json: async () => j }; };
assert.equal((await S.online('tour eiffel')).list.length, 1); assert.deepEqual(calls, ['photon.komoot.io']);
await S.online('Tour  Eiffel '); assert.equal(calls.length, 1);
calls = []; const r = await S.online('10 rue de rivoli'); assert.deepEqual(calls, ['photon.komoot.io', 'data.geopf.fr']);
assert.deepEqual(r.list.map((x) => x.name), ['10 Rue de Rivoli', 'Tour Eiffel']); assert.deepEqual(r.from, ['Photon', 'IGN']);
photon = () => null; const p = await S.online('gare'); assert(p.partial); assert.deepEqual(p.from, ['IGN']); assert.equal(p.list.length, 1);
globalThis.fetch = async () => { throw new TypeError('réseau'); }; await assert.rejects(S.online('autre'));

// Codes de localisation tapés dans la barre : tour Eiffel, sauf indication
const at = (q, lat, lon, tol, sure = true, ref) => { const k = S.codes(q, ref)[0]; assert(k && k.c, q + ' non lu'); assert(Math.abs(k.c[1] - lat) <= tol && Math.abs(k.c[0] - lon) <= tol, `${q} → ${k.c}`); assert.equal(k.sure, sure, q + ' sûr ?'); return k; };
for (const q of ['8FW4V75V+8Q', '8fw4v75v+8q', '8FW4V75V+8QX', 'plus code 8FW4V75V+8Q', '31U DQ 48251 11932', '31udq4825111932', 'MGRS: 31UDQ4825111932', '31U 448251 5411932', '31u 448251mE 5411932mN', '31N 448251 5411932', 'u09tunqu', 'U09TUNQU', 'geohash:u09tunqu']) at(q, 48.8583, 2.2945, 0.0003);
at('31U DQ 48 11', 48.857, 2.300, 0.01); at('31UDQ', 49.2, 2.31, 0.01); at('8FW40000+', 48.5, 2.5, 1e-6); at('8FW4V700+', 48.875, 2.275, 1e-6);
at('jn18du64', 48.852, 2.304, 0.001); at('IO91wm', 51.52, -0.125, 0.001); at('JN18', 48.5, 3, 0.001, false); at('locator JN18', 48.5, 3, 0.001);
assert.deepEqual(S.codes('jn18du').map((k) => k.kind), ['Geohash', 'Maidenhead']); assert.deepEqual(S.codes('33S 500000 4000000').map((k) => Math.sign(k.c[1])), [1, -1]);
// Codes courts : le plus proche de la référence, aussi de l'autre côté d'une limite de zone
at('V75V+8Q', 48.8583, 2.2945, 0.0003, true, [2.35, 48.85]); at('v75v+8q', 48.8583, 2.2945, 0.0003, true, [2.29, 49.1]);
assert.equal(S.nearest('V75V+8Q', [2.35, 48.85]).code, '8FW4V75V+8Q'); assert.equal(S.codes('V75V+8Q').length, 0);
assert(Math.abs(S.nearest('2222+22', [179.99, 10.99]).c[0]) > 179.9);
for (const q of ['V75V+8Q Paris', 'v75v+8q, Paris', 'Paris V75V+8Q']) { const [k] = S.codes(q); assert.equal(k.name, 'V75V+8Q'); assert.equal(k.place, 'Paris'); }
assert.equal(S.codes('///filled.count.soap')[0].w3w, 'filled.count.soap'); assert.equal(S.codes('filled.count.soap')[0].sure, false); assert.equal(S.codes('www.example.com').length, 0);
// Mots, routes et codes postaux : jamais prioritaires sur la recherche d'un lieu
for (const q of ['Brest', 'berne', 'Perth', 'dunes', 'Quebec', 'Metz', '7eme', '20th', '100th', 'EC1Y8SY', 'w1d3qf', 'k1p5j2', '1012jb', 'CB21', 'JN18', 'hem59', 'M25', 'K2', '75004', '10 rue 12', '10 rue de Rivoli', 'new york', 'Reykjavik', '221b baker street', 'rue du 8 mai 1945', 'Vesoul', '3 rue 14', 'A86', 'C++']) assert(S.codes(q, [2, 48]).every((k) => !k.sure), q);
console.log('geosearch : ok');
