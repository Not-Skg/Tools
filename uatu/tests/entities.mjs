// Numéros d'entreprise et portefeuilles (site/entities.js), comme dans le Décoder (strict: false). node tests/entities.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
globalThis.self = globalThis;
const require = createRequire(import.meta.url);
require('../extension/site/entities.js');
const { findAll } = globalThis.UATU_ENT;
const kinds = (s) => findAll(s, { strict: false }).map((e) => e.kind + ':' + e.value);

// Codes ASCII : aucun morceau ne doit passer pour un SIREN (« 101 108 108 » a une clé de Luhn valide)
assert.deepEqual(kinds('72 101 108 108 111 32 119 111 114 108 100'), []);
assert.deepEqual(kinds('76 101 32 112 104 97 114 101 32 100 101 32 85 97 116 117'), []);
assert.deepEqual(kinds('[72, 101, 108, 108, 111]'), []);
// Les vrais restent trouvés
assert.deepEqual(kinds('552 100 554'), ['siren:552100554']);
assert.deepEqual(kinds('SIREN : 552 100 554 RCS Paris'), ['siren:552100554']);
assert.deepEqual(kinds('SIRET 552 100 554 00005'), ['siret:55210055400005']);
assert.deepEqual(kinds('TVA FR40303265045'), ['tva:FR40303265045']);
console.log('entités : OK');
