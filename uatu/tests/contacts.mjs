// Contacts de l'analyse de site (site/inject.js) : clé des téléphones et mails collés au texte voisin. node tests/contacts.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../extension/site/inject.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('// --- début fonctions pures contacts'), src.indexOf('// --- fin fonctions pures contacts'));
const { phoneKey, cutAtNode } = new Function(block + '; return { phoneKey, cutAtNode };')();

// 1. Un même numéro français écrit de plusieurs façons → une seule clé
const fr = ['02 61 91 04 13', '+33261910413', '+33 2 61 91 04 13', '0033 2 61 91 04 13', '+33 (0)2 61 91 04 13', '02.61.91.04.13'];
for (const v of fr) assert.equal(phoneKey(v), '0261910413', v);
// … mais pas de fusion douteuse : autre pays, ou numéro différent
assert.notEqual(phoneKey('02 555 01 23'), phoneKey('+3225550123'));          // Belgique : pas sûr sans indicatif
assert.notEqual(phoneKey('+44 20 7946 0123'), phoneKey('020 7946 0123'));
assert.notEqual(phoneKey('02 61 91 04 13'), phoneKey('+33 2 61 91 04 14'));
assert.equal(phoneKey('+33 6 12 34 56 78'), '0612345678');

// 2. Mails : coupure au début du nœud texte quand deux balises sont collées
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const cut = (pieces) => { // pieces = textes des nœuds collés
  const text = pieces.join(''); const bounds = []; let n = 0;
  pieces.forEach((p, i) => { if (i) bounds.push(n); n += p.length; });
  return [...text.matchAll(EMAIL)].map((m) => cutAtNode(text, bounds, m) || m[0]);
};
assert.deepEqual(cut(['Directrice', 'a.kerdrenval@phare-test.example']), ['a.kerdrenval@phare-test.example']);
assert.deepEqual(cut(['Chef', 'm.lebris@phare-test.example']), ['m.lebris@phare-test.example']);
assert.deepEqual(cut(['Tél 02 61 91 04 13', 'contact@phare-test.example']), ['contact@phare-test.example']);
assert.deepEqual(cut(['jean', '@', 'phare-test.example']), ['jean@phare-test.example']);           // « jean<b>@</b>… » : gardé entier
assert.deepEqual(cut(['jean.dupont@', 'phare-test.example']), ['jean.dupont@phare-test.example']);   // coupure après @ : gardé
assert.deepEqual(cut(['Écrire à ', 'jean@phare-test.example']), ['jean@phare-test.example']);        // espace : rien à couper
console.log('contacts : OK');
