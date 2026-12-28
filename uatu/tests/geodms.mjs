// Lecture stricte (analyse automatique d'une page) des degrés-minutes-secondes écrits sans le signe des secondes.
import fs from 'node:fs'; import vm from 'node:vm';
const c = { URL }; c.self = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(new URL('../extension/site/geocodes.js', import.meta.url), 'utf8'), c);
const OK = '48.85833,2.29444', MIN = '48.85000,2.28333';
const cases = [
  ["48°51'30 2°17'40", OK], ["Point : 48°51'30 2°17'40 fin", OK], ["48°51'30, 2°17'40", OK], ["48° 51' 30 2° 17' 40", OK],
  ["48°51’30 2°17’40", OK], ["48d51m30 2d17m40", OK], ["N48°51'30 E2°17'40", OK], ["48°51'30N 2°17'40E", OK], ["48°51'30\"N 2°17'40\"E", OK], ["48°51'30\" 2°17'40", OK],
  ["48°51'30 S 2°17'40 O", '-48.85833,-2.29444'],
  ["48°51'30S 2°17'40O", '-48.85833,-2.29444'], ["48D51M30S 2D17M40S", OK], ["48d51m30s 2d17m40s", OK],
  ["48°51' 2°17'", MIN], ["48°51'N 2°17'E", MIN], ["48°51' 2°17' 40 places", MIN], ["48°51.5' 2°17.6'", '48.85833,2.29333'],
  // Lecture incomplète ou douteuse : aucun lieu plutôt qu'un lieu à côté.
  ["48°51'75 2°17'80", ''], ["48°51'30,2°17'40", ''], ["48°51' 2026 2°17' 40", ''], ["48°51' 30 2°17'", ''], ["angle 12°30' 45 vis", ''], ["2 décembre 48", '']
];
let bad = 0;
for (const [t, want] of cases) {
  const got = c.UATU_GEO.findAll(t, { strict: true }).map((r) => r.lat.toFixed(5) + ',' + r.lon.toFixed(5)).join(' ');
  if (got !== want) { bad++; console.log('ÉCHEC', t, '→', got || '(rien)', 'attendu', want || '(rien)'); }
}
console.log(bad ? bad + ' échec(s)' : 'OK'); process.exit(bad ? 1 : 0);
