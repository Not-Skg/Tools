// Uatu — la carte dans le panneau (site/map.html) et les lieux en cours de lecture (site/geo.html).
// La carte est chargée à la première ouverture, puis gardée telle quelle.
// geo → panneau : 'uatu-tool:places' { items } : les points lus, montrés sur la carte sans y être enregistrés.
// panneau → carte : 'uatu-map:probe' (points provisoires), 'uatu-map:add', 'uatu-map:select', 'uatu-map:measure', 'uatu-map:layout', 'uatu-map:files' (fichiers à importer).
/* global $, lay, layout, openMap, loadTool, toast, toggleKeep, UATU_KEEP, mapsReady, mapKey, curMap, mapAnswer, mapWaits */
const mapQueue = []; // messages en attente que la carte soit chargée
let mapReady = false, mapLay = null;
let probes = [], probeAt = 0, probeMute = false;
let probeKnown = new Map(); // rang du lieu → point déjà enregistré sur la carte

function mapShown() {
  const f = $('#map-frame');
  mapsReady.then(() => { if (!f.getAttribute('src')) f.src = chrome.runtime.getURL('site/map.html') + '?embed=1&map=' + encodeURIComponent(mapKey(curMap())); });
}
function sendMap(msg) {
  if (msg) mapQueue.push(msg);
  while (mapReady && mapQueue.length) $('#map-frame').contentWindow.postMessage(mapQueue.shift(), location.origin);
}
function mapLayoutChanged(l) {
  if (mapLay && mapLay.small === l.small && mapLay.side === l.side) return;
  mapLay = l;
  sendMap({ type: 'uatu-map:layout', ...l });
}

function probeReset() { probeMute = false; probes = []; paintProbes(); }
function paintProbes() {
  const p = probes[probeAt] || probes[0], n = probes.filter((x) => x.lat != null).length;
  $('#probe').hidden = !p;
  $('#map-fiche').hidden = !$('#geo-frame').getAttribute('src');
  $('#dock-dot').hidden = !n;
  if (!p) return;
  const at = p.lat != null, known = at && probeKnown.get(probes.indexOf(p));
  $('#probe-name').textContent = at ? p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) : p.raw;
  $('#probe-name').title = p.kind + ' : ' + p.raw;
  $('#probe-note').textContent = !at ? (p.w3w ? 'what3words ne se lit qu\'en ligne : ouvre la fiche.' : 'Code incomplet : ouvre la fiche.')
    : p.ambiguous ? 'Hémisphère à choisir dans la fiche' : known ? (known.hidden ? 'Déjà sur ta carte, mais masqué' : 'Déjà sur ta carte') + (known.name ? ' : ' + known.name : '') : 'Pas encore gardé';
  $('#probe-note').classList.toggle('warn', !!p.ambiguous || !at);
  UATU_KEEP.bind($('#probe-note-add'), UATU_KEEP.place(p), 'Carnet', 'Ajoute ce lieu à la note ouverte');
  $('#probe-nav').hidden = probes.length < 2;
  $('#probe-n').textContent = (probes.indexOf(p) + 1) + '/' + probes.length;
  $('#probe-keep').hidden = !at || !!known;
  $('#probe-measure').hidden = !at;
}
function pickProbe(i, move) {
  probeAt = (i + probes.length) % probes.length;
  paintProbes();
  if (move) sendMap({ type: 'uatu-map:probe-at', i: probeAt });
}

function initMapView() {
  initMaps();
  $('#probe-prev').addEventListener('click', () => pickProbe(probeAt - 1, true));
  $('#probe-next').addEventListener('click', () => pickProbe(probeAt + 1, true));
  $('#probe-keep').addEventListener('click', () => { const p = probes[probeAt]; sendMap({ type: 'uatu-map:add', item: { lat: p.lat, lon: p.lon, name: p.name } }); });
  $('#probe-measure').addEventListener('click', () => { const p = probes[probeAt]; sendMap({ type: 'uatu-map:measure', lat: p.lat, lon: p.lon }); });
  $('#probe-note-add').addEventListener('click', (e) => toggleKeep(e.currentTarget.dataset.keep));
  $('#probe-close').addEventListener('click', () => { probes = []; paintProbes(); sendMap({ type: 'uatu-map:probe', items: [] }); });
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data) return;
    const d = e.data;
    // Le type suffit pour la carte : dans Safari, une réponse donnée juste après un message du panneau porte le panneau comme source.
    if (/^uatu-map:/.test(d.type)) {
      if (d.type === 'uatu-map:ready') {
        mapReady = true; sendMap();
        // Autre carte choisie pendant le chargement : on affiche bien celle dont le nom est écrit.
        if (!mapWaits.has('uatu-map:opened') && d.key !== mapKey(curMap())) sendMap({ type: 'uatu-map:open', key: mapKey(curMap()) });
      }
      else if (mapAnswer(d)) return;
      else if (d.type === 'uatu-map:probe-pick') pickProbe(d.i);
      else if (d.type === 'uatu-map:known') { probeKnown = new Map(d.items.map((x) => [x.i, x])); paintProbes(); }
      else if (d.type === 'uatu-map:added') {
        // Le point provisoire devient un vrai point : il quitte la liste des points à garder.
        probes = probes.filter((p) => p.lat == null || Math.abs(p.lat - d.lat) > 1e-9 || Math.abs(p.lon - d.lon) > 1e-9);
        probeAt = 0; paintProbes();
        sendMap({ type: 'uatu-map:probe', items: probes, still: true });
        if (d.old) toast('Ce lieu est déjà sur ta carte' + (d.hidden ? ', mais masqué.' : '.'));
        else toast('Point gardé sur ta carte.', false, 'Le nommer', () => { openMap({ big: true, fiche: false }); sendMap({ type: 'uatu-map:select', id: d.id }); });
      } else if (d.type === 'uatu-map:locate' && typeof d.q === 'string') { loadTool('geo', d.q.slice(0, 200)); probeMute = true; openMap({ big: true, fiche: true }); }
      else if (d.type === 'uatu-map:big') openMap({ big: true, fiche: false });
      else if (d.type === 'uatu-map:note') toggleKeep(UATU_KEEP.place(d.item));
    } else if (e.source === $('#geo-frame').contentWindow) {
      if (d.type === 'uatu-tool:places' && Array.isArray(d.items) && !probeMute) {
        const same = d.items.length === probes.length;
        probes = d.items; probeAt = same ? probeAt : 0; probeKnown = new Map();
        paintProbes();
        sendMap({ type: 'uatu-map:probe', items: probes });
      } else if (d.type === 'uatu-tool:map-add') { openMap(); sendMap({ type: 'uatu-map:add', item: d.item }); }
    }
  });
  paintProbes();
}
