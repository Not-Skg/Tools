// Comparaison page / archive, partie sans DOM : node tests/archdiff.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../extension/site/socials.js'); require('../extension/site/archdocs.js'); require('../extension/site/archdiff.js');
globalThis.fzstd = require('../extension/lib/fzstd.js');
const D = globalThis.UATU_ARCHDIFF;

// Captures
const q = new URL(D.listUrl('https://exemple.fr/page?id=1&b=é'));
assert.equal(q.searchParams.get('url'), 'https://exemple.fr/page?id=1&b=é'); assert.equal(q.searchParams.get('collapse'), 'digest');
const caps = D.parseCaptures(JSON.stringify([['timestamp', 'original', 'digest', 'length'], ['20200101000000', 'http://exemple.fr:80/page', 'A', '1200'], ['x', 'http://exemple.fr/', 'B', '1'], ['20210101000000', 'javascript:alert(1)', 'C', '1']]));
assert.deepEqual(caps, [{ ts: '20200101000000', url: 'http://exemple.fr:80/page', digest: 'A', size: 1200 }]);
assert.deepEqual(D.parseCaptures('[]'), []); assert.deepEqual(D.parseCaptures(''), []); assert.equal(D.parseCaptures('<html>'), null);
const many = []; for (let i = 0; i < 300; i++) many.push({ ts: i < 280 ? '202601' + String(1 + (i % 28)).padStart(2, '0') + String(10 + Math.floor(i / 28)) + '0000' : 2005 + (i - 280) + '0601000000' });
many.sort((a, b) => a.ts.localeCompare(b.ts));
const s = D.spread(many, 24);
assert.equal(s.length, 24); assert.equal(s[0], many[0]); assert.equal(s[23], many[299]); assert(new Set(s.map((c) => c.ts.slice(0, 4))).size >= 20, 'les années peu archivées sont proposées');
assert.equal(D.mergeCaptures([{ ts: '2' }, { ts: '1' }], [{ ts: '2' }]).length, 2);

// Encodages
const latin = Uint8Array.from(Buffer.from('<meta charset=iso-8859-1>\xe9t\xe9', 'latin1'));
assert(D.decodeBytes(latin, 'text/html').endsWith('été')); assert(D.decodeBytes(latin, 'text/html; charset=utf-8').endsWith('été'), 'UTF-8 annoncé à tort');
assert(D.decodeBytes(new TextEncoder().encode('été'), 'text/html').endsWith('été'));
assert.equal(D.decodeBytes(Uint8Array.from([0xcf, 0xf0, 0xe8]), 'text/html; charset=windows-1251'), 'При');
assert.equal(D.decodeBytes(Uint8Array.from([0xe9]), 'text/html; charset=nimporte'), 'é');

// Adresses
const k = (u, img) => D.urlKey(D.resolve(u, 'http://exemple.fr/a/'), img);
assert.equal(k('https://www.exemple.fr/x/?utm_source=a&id=2'), k('http://exemple.fr:80/x?id=2')); assert.notEqual(k('/x?id=1'), k('/x?id=2'));
assert.equal(k('/web/20200101000000/http://exemple.fr/x'), k('/x')); assert.equal(k('/p.jpg?v=12', true), k('/p-300x200.jpg', true)); assert.equal(D.resolve('javascript:alert(1)', 'http://a.fr'), null);
assert.equal(D.cfMail('42' + [...'a@b.fr'].map((c) => (c.charCodeAt(0) ^ 0x42).toString(16).padStart(2, '0')).join('')), 'a@b.fr');

// Textes
const T = (a, b) => D.diffTexts(a, b);
assert.deepEqual(T(['Trésorière : Cheryl Lin Osfart', 'Accueil'], ['Accueil', 'Trésorière : Cheryl Lin']).rows, [{ op: '~', a: 'Trésorière : Cheryl Lin Osfart', b: 'Trésorière : Cheryl Lin' }]);
assert.deepEqual(T(['Langues : anglais, malais'], []).rows, [{ op: '-', a: 'Langues : anglais, malais' }]);
let r = T(['Mis à jour le 12 mars 2024', '1 204 visites'], ['Mis à jour le 3 décembre 2026', '9 877 visites']); assert.equal(r.rows.length, 0); assert.equal(r.minor.length, 2, 'dates et compteurs à part');
assert.equal(T(['Ouvert le samedi'], ['Ouvert le dimanche']).rows.length, 1, 'un jour seul compte');
assert.equal(T(['Posted Monday, March 3rd, 2025'], ['Posted Sun, Dec 21, 2026']).minor.length, 1); assert.equal(T(['lundi 1er mai 2025 à 10h30'], ['mardi 14 juillet 2026 à 9h05']).minor.length, 1);
assert.equal(T(['L’organigramme'], ["L'organigramme"]).rows.length, 0, 'apostrophes'); assert.equal(T(['a b c', 'x y'], ['x y', 'a b c']).rows.length, 0, 'ordre');
assert.equal(T(['Une première phrase assez longue. Une seconde phrase assez longue.'], ['Une première phrase assez longue.', 'Une seconde phrase assez longue.']).rows.length, 0, 'découpage');
assert.equal(T(['Le club'], ['Le magasin']).rows.length, 2, 'pas de paire sur un mot vide');

assert.deepEqual(D.diffWords('Cheryl Lin Osfart, trésorière', 'Cheryl Lin, trésorière'), [['=', 'Cheryl Lin'], ['-', ' Osfart'], ['=', ', trésorière']]);
for (const [a, b] of [['un deux trois', 'un 2 trois quatre'], ['', 'x'], ['abc def', 'abc def'], ['a b c d', 'x b y d z']]) {
  const w = D.diffWords(a, b);
  assert.equal(w.filter((x) => x[0] !== '+').map((x) => x[1]).join(''), a); assert.equal(w.filter((x) => x[0] !== '-').map((x) => x[1]).join(''), b);
}
assert.equal(D.textLink('20260713120000', 'http://a.fr/', 'Jean-Luc, 12'), 'https://web.archive.org/web/20260713120000/http://a.fr/#:~:text=Jean%2DLuc%2C%2012');
// Captures compressées rendues telles quelles par archive.org
const { unpack } = globalThis.UATU_ARCHDOCS, page = new TextEncoder().encode('<p>été</p>'.repeat(5000));
if (!zlib.zstdCompressSync) console.log('zstd non testé : Node trop ancien');
for (const z of [zlib.gzipSync, zlib.zstdCompressSync].filter(Boolean)) { // zstd : Node 22.15 et plus
  assert.deepEqual(await unpack(new Uint8Array(z(page)), 1e6), page);
  await assert.rejects(unpack(new Uint8Array(z(page)), 1000), /trop lourd/); await assert.rejects(unpack(new Uint8Array(z(page)).slice(0, 12), 1e6), /illisible|unexpected/i);
}
assert.equal(await unpack(page, 10), page);
D.checkText(page); assert.throws(() => D.checkText(new Uint8Array(zlib.brotliCompressSync(Buffer.from(Array.from({ length: 3000 }, (x, i) => i * 7919 % 10007).join('a'))))), /pas du texte lisible/);

// Page construite en JavaScript : pas de faux « ajouté », et recherche dans le script
const empty = { url: 'http://a.fr/', title: 'A', text: [], letters: 0, shell: true, scripted: true, scripts: [], comments: ['maquette v1'], contacts: new Map(), links: new Map(), images: new Map(), imageKeys: new Set(), meta: new Map([['title', 'A']]) };
const full = { ...empty, text: ['Me contacter', 'Un long texte de présentation du site et de son auteur.'], letters: 900, shell: false, comments: [], contacts: new Map([['Instagram:wode.g', { kind: 'Instagram', value: 'wode.g' }]]) };
const c = D.compare(empty, full); assert.equal(c.hollow, 'a'); assert.deepEqual(c.counts, { '-': 1, '~': 0, '+': 0 });
assert.equal(D.compare(full, empty).hollow, 'b'); assert.equal(D.compare(empty, empty).hollow, 'ab'); assert.equal(D.compare(full, full).hollow, '');
assert.equal(D.compare({ ...empty, shell: false, scripted: false }, full).counts['+'], 3, 'une vraie page courte se compare normalement');
const code = 'const re=/["\'`]/g,a=b/2;/* "x */const s=[{name:"Instagram",url:"https://instagram.com/wode.g"},{name:"Reddit",url:"https:\\/\\/www.reddit.com\\/user\\/lei_tonnerre"}];h("p",{className:"flex items-center gap-2",children:`Écrivez-moi à l\\u2019atelier, ${n?`près du pont`:""}`},"Me contacter");"https://react.dev/errors/1";';
const rowsJs = D.scriptRows([D.scanScript(code, 'https://a.fr/x.js')], full);
assert.deepEqual(rowsJs.map((x) => x.label || x.a), ['Reddit', 'près du pont', 'Écrivez-moi à l’atelier,']);
console.log('OK');
