// Documents archivés (API CDX de la Wayback Machine) : node tests/archdocs.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../extension/site/docmeta.js'); require('../extension/site/archdocs.js');
const { queryUrl, parse, merge, select, httpMessage } = globalThis.UATU_ARCHDOCS;

// Requête : le filtre doit accepter les types utiles et refuser le reste (matches() de Java = expression entière)
const q = new URL(queryUrl('exemple.fr', 'domain'));
assert.equal(q.searchParams.get('matchType'), 'domain');
const f = q.searchParams.getAll('filter'); assert.equal(f[0], 'statuscode:200');
const re = new RegExp('^(?:' + f[1].replace(/^mimetype:/, '') + ')$');
for (const m of ['application/pdf', 'application/x-pdf', 'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint', 'application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/rtf', 'text/rtf', 'application/octet-stream', 'binary/octet-stream', 'application/force-download']) assert(re.test(m), m);
for (const m of ['text/html', 'image/jpeg', 'application/javascript', 'application/json', 'warc/revisit', 'application/vnd.ms-fontobject']) assert(!re.test(m), m);
assert(queryUrl('a.fr', 'host', 'fr%2Ca%29%2F+2010%21').endsWith('&resumeKey=fr%2Ca%29%2F+2010%21'), 'clé de reprise non réencodée');

const HEAD = ['timestamp', 'original', 'mimetype', 'digest', 'length'];
const rows = [
  ['20100302101010', 'http://www.exemple.fr:80/docs/R%C3%A9union%20mai.pdf', 'application/pdf', 'AAA', '120000'],
  ['20120302101010', 'https://exemple.fr/archives/copie.pdf', 'application/pdf', 'AAA', '120000'],
  ['20110302101010', 'http://exemple.fr/dl.php?id=12', 'application/msword', 'BBB', '9000'],
  ['20130302101010', 'http://exemple.fr/budget.xlsx', 'application/octet-stream', 'CCC', '9000'],
  ['20130302101010', 'http://exemple.fr/setup.exe', 'application/octet-stream', 'DDD', '9000'],
  ['20130302101010', 'pas une url', 'application/pdf', 'EEE', '1'], ['', 'http://exemple.fr/x.pdf', 'application/pdf', 'F', '-']];
const r = parse(JSON.stringify([HEAD, ...rows, [], ['cle%21']]));
assert.equal(r.resumeKey, 'cle%21'); assert.equal(r.docs.length, 4);
assert.deepEqual(r.docs.map((d) => d.name), ['Réunion mai.pdf', 'copie.pdf', 'dl.php?id=12', 'budget.xlsx']);
assert.deepEqual(r.docs.map((d) => d.label), ['PDF', 'PDF', 'Word', 'Excel']);
assert.equal(parse(JSON.stringify([HEAD, rows[0]])).resumeKey, null);
assert.deepEqual(parse('[]'), { docs: [], resumeKey: null, rows: 0 }); assert.equal(parse('').docs.length, 0);
assert.equal(parse('<html>504</html>'), null);

const m = merge([], r.docs);
assert.equal(m.length, 3); assert.equal(m[0].copies.length, 1);
const m2 = merge(m, parse(JSON.stringify([HEAD, ['20090101000000', 'https://www.exemple.fr/budget.xlsx', 'application/pdf', 'ZZZ', '1'], rows[0]])).docs);
assert.equal(m2.length, 3, 'une adresse déjà vue ne revient pas'); assert.equal(m2.flatMap((d) => d.copies).length, 1);

assert.deepEqual(select(m, { q: 'reunion', sort: 'new' }).map((d) => d.ext), ['pdf']);
assert.equal(select(m, { q: 'copie', sort: 'new' }).length, 1, 'le nom d\'une copie est cherché aussi');
assert.equal(select(m, { label: 'Word' }).length, 1);
assert.deepEqual(select(m, { sort: 'old' }).map((d) => d.ts.slice(0, 4)), ['2010', '2011', '2013']);
assert.match(httpMessage(504, ''), /surchargé/); assert.match(httpMessage(503, ''), /réessaie/); assert.match(httpMessage(429, ''), /attends/); assert.match(httpMessage(403, ''), /exclu/);
console.log('OK');
