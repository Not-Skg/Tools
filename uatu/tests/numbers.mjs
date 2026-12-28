// Lecture des suites de nombres : node tests/numbers.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('../extension/lib/morse.js'); require('../extension/site/numbers.js');
const { read, maybeNihilist } = globalThis.UATU_NUMBERS;
const all = (s) => read(s).map((r) => r.name.replace(/ → .*/, '') + '=' + r.value);
const eq = (s, ...want) => assert.deepEqual(all(s), want, s);

eq('76 101 32 112 104 97 114 101 32 100 101 32 85 97 116 117', 'ASCII=Le phare de Uatu');
eq('[76, 101, 32, 112, 104, 97, 114, 101]', 'ASCII=Le phare');
eq('80 104 52 114 51 33', 'ASCII=Ph4r3!');            // mot de passe : gardé même sans mot
eq('80 104 52\n114 51 33', 'ASCII=Ph4r3!');           // retour à la ligne d'un post-it
eq('99 97 102 195 169', 'ASCII=café'); eq('99 97 102 233', 'ASCII=café');
eq('7610132112104971141013210097110115', 'ASCII=Le phare dans');
eq('16 8 1 18 5', 'A1Z26=PHARE'); eq('16-08-01-18-05', 'A1Z26=PHARE');
eq('12-5 16-8-1-18-5', 'A1Z26=LE PHARE'); eq('12 5 / 16 8 1 18 5', 'A1Z26=LE PHARE'); eq('12 5 0 16 8 1 18 5', 'A1Z26=LE PHARE');
eq('12/5 16/8/1/18/5', 'A1Z26=LE PHARE'); eq('12,5 16,8,1,18,5', 'A1Z26=LE PHARE');
eq('20 24 11 2 17', 'A1Z26=TXKBQ');                   // lettres encore chiffrées
eq('7 44 2 777 33', 'Clavier de téléphone=PHARE'); eq('555 33 0 7 44 2 777 33', 'Clavier de téléphone=LE PHARE');
eq('55 41 54 55', 'Hexadécimal=UATU'); eq('160 150 141 162 145', 'Octal=phare');
// Ce qui n'est pas du texte
for (const s of ['06 12 34 56 78', '+33 6 12 34 56 78', '23/12/2026', '12/05/24', '2026-12-23', '192.168.1.1', '10.8.4.12', '48.8566, 2.3522', '48.85, 12.35',
  '552 100 554', '1766525557', '1187654321098765432', '0612345678', '12', '12 14', '1 2 x 3', '2026', '']) eq(s);
assert(maybeNihilist('37 66 45 89 54 72')); assert(!maybeNihilist('16 8 1 18 5')); assert(!maybeNihilist('76 101 32 112'));
// Suites au hasard sans séparateur : presque jamais prises pour des mots
let bad = 0; for (let i = 0; i < 20000; i++) { let s = '' + (1 + i % 9); while (s.length < 10 + i % 10) s += Math.floor(Math.random() * 10); if (read(s).length) bad++; }
assert(bad < 60, 'fausses alertes : ' + bad);
console.log('OK, fausses alertes sur 20 000 nombres au hasard :', bad);
