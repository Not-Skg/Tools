// Uatu — fiche mail (.eml), dans la fenêtre Uatu. Lecture : lib/eml.js (UATU_EML).
// Tout est affiché avec textContent. Le HTML du mail n'est jamais inséré dans la page : il est lu dans un document inerte
// (DOMParser), donc aucune image, aucun pixel et aucun script n'est chargé. Un lien ne s'ouvre qu'après deux clics.
/* global $, el, section, miniBtn, flash, render, localDocs, openSec, openBeside, importFiles, sniffFile, docSize, showView, loadTool, HOT_FIELD, UATU_DOCMETA, UATU_EML, UATU_PIVOTS, UATU_VIEWDNS */

const MAIL_MAX = 80e6;
let mailCur = null; // entrée de localDocs affichée dans la fiche ; .parent : mail qui la contenait en pièce jointe
const mailShown = () => !!mailCur;
const mshow = UATU_EML.show;

async function addLocalMails(files, fromMail) {
  const parent = fromMail ? mailCur : null;
  let first = null;
  for (const [f] of files) {
    if (f.size > MAIL_MAX) { flash('Mail trop lourd (' + docSize(f.size) + ', 80 Mo au plus).', true); continue; }
    try {
      const mail = UATU_EML.parse(new Uint8Array(await f.arrayBuffer()));
      const info = UATU_EML.analyze(mail);
      const d = { url: 'mail:' + crypto.randomUUID(), local: true, name: mshow(f.name), type: { kind: 'mail', label: 'Mail', ext: 'eml' }, text: mshow(info.subject), path: null, mail, info, parent };
      if (!parent) localDocs.unshift(d);
      first = first || d;
    } catch (e) { flash('Mail illisible : ' + e.message, true); }
  }
  if (!first) return;
  if (!parent) { openSec('docs'); $('#filter').value = ''; render(); }
  openMail(first);
}

// all : quitte aussi les mails parents (un autre fichier vient d'être ouvert)
function closeMail(all) {
  if (!mailCur) return;
  const parent = all ? null : mailCur.parent;
  if (parent) { openMail(parent); return; }
  mailCur = null;
  $('#mdetail').hidden = true;
  $('#mdetail-body').textContent = '';
  $('#list-wrap').hidden = false;
  $('#view-images').classList.remove('detail-open');
}

// ---------- Petits éléments ----------
const mcopy = (text, what) => navigator.clipboard.writeText(text).then(() => flashMail((what || 'Copié') + '.'), () => {});
function flashMail(msg) {
  const n = $('#mail-toast'); if (!n) return;
  n.textContent = msg; n.hidden = false;
  clearTimeout(flashMail.t); flashMail.t = setTimeout(() => { n.hidden = true; }, 3500);
}
function fold(title, count, open, ...kids) {
  const d = el('details', 'mfold'); d.open = !!open;
  const s = el('summary', '', title);
  if (count !== '' && count != null) s.append(el('span', 'mfold-n', String(count)));
  d.append(s, ...kids);
  return d;
}
function mchip(text, cls, title) { const c = el('span', 'chip ' + (cls || ''), text); if (title) c.title = title; return c; }

// Pivots déjà présents dans Uatu (site/pivots.js, site/viewdns.js) : rien ne part avant un clic.
function pivotButtons(kind, v) {
  const row = el('div', 'mpiv');
  const add = (name, title, url, copy) => row.append(miniBtn(name, title || '', () => { if (copy) mcopy(v, '« ' + v + ' » copié : colle-le sur ' + name); openBeside(url); }));
  if (kind === 'ip') {
    for (const p of UATU_PIVOTS.ACCOUNT.ip.pivots(v)) add(p.name, p.title, typeof p.url === 'function' ? p.url(v) : p.url, p.copy);
    const r = UATU_VIEWDNS.INFRA.find((x) => x.id === 'rdap'); add('RDAP', 'Propriétaire de la plage d\'adresses, contact abuse', r.url(v));
  } else if (kind === 'domain') {
    for (const t of UATU_VIEWDNS.TOOLS.filter((x) => /^(whois|dnsrecord|iphistory|reversewhois)$/.test(x.id))) add(t.name, 'ViewDNS', t.url(v));
    for (const t of UATU_VIEWDNS.INFRA.filter((x) => /^(crtsh|rdap|urlscan|shodan)$/.test(x.id))) add(t.name, t.title, t.url(v));
  } else {
    for (const p of UATU_PIVOTS.EMAIL) add(p.name, p.title, p.url(v), p.copy);
    for (const c of UATU_PIVOTS.commandsFor('emails', v)) row.append(miniBtn(c.name, UATU_PIVOTS.cmdTitle(c), () => mcopy(c.cmd, 'Commande ' + c.name + ' copiée : colle-la dans le Terminal')));
    row.append(miniBtn('Pseudo', 'Chercher le début de l\'adresse comme pseudo (Outils > Pseudo)', () => { showView('user'); loadTool('user', v.split('@')[0]); }));
  }
  row.append(miniBtn('Copier', 'Copie ' + v, () => mcopy(v)));
  return row;
}
// Bouton qui déplie des pivots sous `host`. choices : [[libellé, sorte, valeur], …]
function pivotToggle(host, choices) {
  const out = [];
  let open = null;
  for (const [label, kind, v] of choices) {
    const b = miniBtn(label, 'Recherches possibles sur ' + v, () => {
      if (open) { open.row.remove(); open.b.classList.remove('on'); const same = open.b === b; open = null; if (same) return; }
      const row = pivotButtons(kind, v); host.append(row); b.classList.add('on'); open = { row, b };
    }, 'chip-btn');
    out.push(b);
  }
  return out;
}

function hostPivot(h) { h = h.replace(/^\[|\]$/g, ''); return UATU_VIEWDNS.isIp(h) ? ['IP ▾', 'ip', h] : ['Domaine ▾', 'domain', UATU_EML.registrable(h)]; }

const offLabel = (o) => 'UTC' + (o < 0 ? '−' : '+') + Math.floor(Math.abs(o) / 60) + (Math.abs(o) % 60 ? ':' + String(Math.abs(o) % 60).padStart(2, '0') : '');
const atZone = (d) => new Date(d.ts + d.off * 60000).toLocaleString('fr-FR', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'medium' });
const localTime = (ts) => new Date(ts).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'medium' });

// ---------- Fiche ----------
function openMail(d) {
  mailCur = d;
  const { mail, info: a } = d;
  if (!d.body) d.body = readMailBody(mail);
  const { html, links, remote } = d.body;
  const pixels = remote.filter((r) => r.pixel), images = remote.filter((r) => !r.pixel);
  const flags = [...a.flags, ...UATU_EML.linkFlags(a, links)];
  const RANK = { danger: 0, warn: 1, info: 2 };
  flags.sort((x, y) => RANK[x.level] - RANK[y.level]);

  $('#mdetail-name').textContent = d.name;
  $('#mbtn-label').textContent = d.parent ? 'Mail précédent' : 'Liste';
  $('#list-wrap').hidden = true; $('#vdetail').hidden = true; $('#detail').hidden = true;
  $('#mdetail').hidden = false;
  $('#view-images').classList.add('detail-open');
  const body = $('#mdetail-body');
  body.textContent = ''; body.scrollTop = 0;
  const toast = el('p', 'mail-toast'); toast.id = 'mail-toast'; toast.hidden = true; toast.setAttribute('role', 'status');
  body.append(toast);

  // 1) Qui, à qui, quand
  const top = el('div', 'mail-top');
  top.append(el('h2', 'mail-subject', mshow(a.subject) || 'Sans objet'));
  const kv = el('div', 'mkv');
  const line = (k, ...v) => { const c = el('div', 'mkv-v'); c.append(...v); kv.append(el('span', 'mkv-k', k), c); return c; };
  const person = (k, list, piv) => {
    if (!list.length) return;
    const c = line(k);
    for (const p of list.slice(0, 4)) {
      const r = el('div', 'mperson');
      if (p.name) r.append(el('span', 'mname', mshow(p.name)));
      if (p.addr) r.append(el('code', '', mshow(p.addr)), UATU_KEEP.button(k + ' (' + d.name + ')', p.addr) || '');
      const dom = UATU_EML.domainOf(p.addr);
      if (piv && p.addr) r.append(...pivotToggle(c, [['Mail ▾', 'mail', p.addr], ...(dom ? [['Domaine ▾', 'domain', UATU_EML.registrable(dom)]] : [])]));
      c.append(r);
    }
    if (list.length > 4) c.append(el('div', 'muted small', 'et ' + (list.length - 4) + ' autres : ' + list.slice(4, 60).map((p) => mshow(p.addr || p.name)).join(', ')));
  };
  person('De', a.from, true);
  person('Répondre à', a.replyTo.filter((r) => !a.from.some((f) => f.addr.toLowerCase() === r.addr.toLowerCase())), true);
  person('À', a.to); person('Cc', a.cc); person('Cci', a.bcc);
  if (a.delivered.length) line('Livré à', el('code', '', mshow(a.delivered.join(', '))));
  if (a.date) {
    const c = line('Envoyé', el('span', '', atZone(a.date) + (a.date.offKnown ? ' (' + offLabel(a.date.off) + ')' : ' (fuseau non précisé)')));
    if (a.date.offKnown && -new Date(a.date.ts).getTimezoneOffset() !== a.date.off) c.append(el('span', 'muted', ' · ' + localTime(a.date.ts) + ' chez toi'));
    c.title = 'Heure et fuseau écrits par l\'appareil de l\'expéditeur, donc modifiables : ' + mshow(a.date.raw);
  } else if (a.dateRaw) line('Envoyé', el('span', '', mshow(a.dateRaw)));
  if (a.mailer) line('Logiciel', el('span', '', mshow(a.mailer)), UATU_KEEP.button('Logiciel (' + d.name + ')', a.mailer) || '');
  top.append(kv);
  top.append(authRow(a));
  body.append(top);
  for (const n of mail.notes) body.append(el('p', 'mnote', n));
  if (!mail.headers.length) body.append(el('p', 'mnote', 'Aucun en-tête : ce fichier n\'est peut-être pas un mail complet.'));

  // 2) Origine, puis incohérences (les plus faibles restent repliées), puis trajet
  body.append(originCard(a));
  if (flags.length) {
    const list = (arr) => { const ul = el('ul', 'mflags'); for (const f of arr) { const li = el('li', 'lv-' + f.level); li.append(el('strong', '', mshow(f.title)), el('span', '', mshow(f.text))); ul.append(li); } return ul; };
    const strong = flags.filter((f) => f.level !== 'info'), weak = flags.filter((f) => f.level === 'info');
    if (!strong.length) body.append(fold('Indices faibles', weak.length, false, list(weak)));
    else {
      const box = fold('À vérifier', strong.length, true, list(strong));
      if (weak.length) { const w = el('details', 'mweak'); w.append(el('summary', '', weak.length > 1 ? weak.length + ' indices plus faibles' : '1 indice plus faible'), list(weak)); box.append(w); }
      body.append(box);
    }
  }
  if (a.hops.length) body.append(hopsFold(a));

  // 3) Pièces jointes, message, liens, pixels
  if (mail.attachments.length) body.append(attachFold(mail));
  body.append(messageFold(mail, html));
  if (links.length) body.append(linksFold(links));
  if (remote.length || a.receipt.length) body.append(remoteFold(pixels, images, a.receipt));
  if (html.hidden.length || html.comments.length) {
    const box = el('div', 'mlist');
    for (const x of html.hidden.slice(0, 60)) { const r = el('div', 'mitem'); r.append(mchip(x.why), el('p', 'mtext-in', mshow(x.text))); box.append(r); }
    for (const c of html.comments.slice(0, 60)) { const r = el('div', 'mitem'); r.append(mchip('commentaire HTML'), el('p', 'mtext-in', mshow(c))); box.append(r); }
    body.append(fold('Texte caché dans le mail', html.hidden.length + html.comments.length, false, box));
  }
  body.append(headersFold(mail, a));
}

// Texte, liens et contenus distants de toutes les parties du corps.
function readMailBody(mail) {
  const html = { text: '', hidden: [], comments: [], links: [], remote: [] };
  for (const src of mail.htmls) {
    const r = UATU_EML.readHtml(new DOMParser().parseFromString(src, 'text/html')); // inerte : rien n'est chargé
    html.text += (html.text && r.text ? '\n\n' : '') + r.text;
    html.hidden.push(...r.hidden); html.comments.push(...r.comments); html.links.push(...r.links); html.remote.push(...r.remote);
  }
  const plain = mail.texts.join('\n\n');
  // Une adresse vue aussi dans la version texte n'est montrée qu'une fois.
  const links = UATU_EML.dedupe([...html.links, ...UATU_EML.textLinks(plain + '\n' + html.text)]).filter((l) => l.host || l.odd || /^(mailto|tel|sms):/i.test(l.url));
  return { html, links, remote: html.remote };
}

const AUTH = {
  spf: ['SPF', 'Le serveur d\'envoi est-il autorisé par le domaine ?'],
  dkim: ['DKIM', 'La signature du domaine est-elle intacte ?'],
  dmarc: ['DMARC', 'Le domaine affiché dans « De » confirme-t-il le mail ?']
};
function authRow(a) {
  const row = el('div', 'mauth');
  const by = new Set();
  for (const [k, [name, what]] of Object.entries(AUTH)) {
    const r = a.auth[k];
    const res = r ? r.res : '';
    const cls = !r ? 'faint' : res === 'pass' ? 'ok' : /fail|permerror/.test(res) ? (res === 'softfail' ? 'warn' : 'danger') : '';
    row.append(mchip(name + ' ' + (r ? mshow(res) : 'non indiqué') + (r && r.dom ? ' · ' + mshow(r.dom) : ''), cls, what + (r && r.via ? '\nLu dans un en-tête ARC, recopié par un serveur intermédiaire.' : '')));
    if (r && r.by) by.add(r.by);
  }
  if (!a.auth.dkim && a.auth.signed.length) row.append(mchip('signature de ' + mshow(a.auth.signed.join(', ')) + ', non vérifiée', '', 'Une signature DKIM est présente, mais aucun serveur n\'en a noté le résultat.'));
  const n = el('span', 'muted small', by.size ? 'écrit par ' + mshow([...by].join(', ')) + ', pas recalculé ici' : a.auth.spf || a.auth.dkim || a.auth.dmarc ? 'écrit dans les en-têtes, pas recalculé ici' : '');
  row.append(n);
  return row;
}

function originCard(a) {
  const box = el('section', 'morigin');
  const row = (label, ip, chip, text, main) => {
    const r = el('div', 'mip' + (main ? ' main' : ''));
    const h = el('div', 'mip-h');
    h.append(el('span', 'mip-l', label), el('code', 'mip-v', ip), UATU_KEEP.button(label, ip) || '', chip, ...pivotToggle(r, [['Chercher ▾', 'ip', ip]]));
    r.append(h, el('p', 'mip-t', text));
    box.append(r);
  };
  const o = a.origin, hd = a.handoff;
  if (!o) {
    box.append(el('p', 'mip-t', a.hops.length ? 'Aucune IP publique dans le trajet : le service d\'envoi l\'a masquée, ou le mail est resté dans un réseau interne.' : 'Aucun trajet dans ce fichier : mail pris dans les messages envoyés, brouillon, ou en-têtes retirés.'));
    if (a.otherIps.length) box.append(el('p', 'mip-t', 'Autres adresses lues : ' + a.otherIps.join(', ')));
    return box;
  }
  const seen = o.seen;
  const chip = seen ? mchip('notée à l\'arrivée', 'ok', 'Écrite par le serveur du destinataire quand il a reçu le mail : l\'expéditeur ne peut pas la choisir.') : mchip('falsifiable', 'warn', 'Écrite avant l\'arrivée chez le destinataire : l\'expéditeur a pu l\'inventer.');
  const why = o.kind === 'example' ? ' Adresse réservée aux exemples.' : '';
  const t = (o.hop < 0 ? 'Lue dans ' + o.via + ', ajouté d\'habitude par le webmail avec l\'adresse de la personne connectée.'
    : o.provider ? 'C\'est un serveur d\'envoi (' + o.provider + '), pas la connexion de la personne : ce service masque son IP.'
      : o.client ? 'Connexion d\'une personne identifiée sur le serveur ' + (a.hops[o.hop].by || 'd\'envoi') + (a.hops[o.hop].authUser ? ' (compte ' + a.hops[o.hop].authUser + ')' : '') + '.'
        : 'Première machine connue du trajet' + (o.host ? ' (' + o.host + ')' : '') + ' : un ordinateur ou un serveur d\'envoi.') + (seen ? '' : ' À recouper.') + why + ' Peut aussi être un VPN ou un proxy.';
  row('IP d\'origine probable', o.ip, chip, mshow(t), true);
  if (hd && hd.ip !== o.ip) row('IP qui a remis le mail', hd.ip, mchip('notée à l\'arrivée', 'ok', 'Écrite par le serveur du destinataire : la plus sûre du fichier.'), mshow((hd.host ? hd.host + ', vue' : 'Vue') + ' par ' + (hd.by || 'le serveur du destinataire') + '. C\'est la plus sûre, mais souvent un simple serveur d\'envoi.'));
  else if (!hd) box.append(el('p', 'mip-t', 'Aucune étape ne montre l\'entrée chez le destinataire : rien ne confirme cette adresse.'));
  if (a.otherIps.length) box.append(el('p', 'mip-t', 'Autres adresses lues : ' + a.otherIps.join(', ')));
  box.append(el('p', 'mip-foot', '« Notée à l\'arrivée » vaut si le fichier n\'a pas été modifié : un .eml est un simple texte.'));
  return box;
}

function hopsFold(a) {
  const ol = el('ol', 'mhops');
  a.hops.forEach((h, i) => {
    const li = el('li', a.handoff && a.handoff.hop === i ? 'hand' : a.handoff && i > a.handoff.hop ? 'in' : '');
    const l1 = el('div', 'mhop-1');
    const src = h.rdns || h.helo;
    l1.append(el('span', 'mhop-from', mshow(src && src !== h.ip ? src : h.ip || 'dépôt local')));
    if (h.ip && src !== h.ip) l1.append(el('code', '', h.ip));
    if (h.ip && UATU_EML.ipKind(h.ip) === 'private') l1.append(mchip('réseau interne'));
    l1.append(el('span', 'mhop-arrow', '→'), el('span', '', mshow(h.by || '?')));
    const l2 = el('div', 'mhop-2');
    const bits = [];
    if (h.date) bits.push(localTime(h.date.ts));
    if (h.with) bits.push(mshow(h.with));
    if (h.rdns && h.helo && h.helo !== h.rdns && h.helo !== h.ip) bits.push('se présente comme ' + mshow(h.helo));
    l2.append(el('span', '', bits.join(' · ')));
    if (h.delay !== null) l2.append(el('span', 'mdelay' + (h.delay < -300 || h.delay > 3600 ? ' odd' : ''), h.delay < 0 ? '−' + UATU_EML.duration(-h.delay) : '+' + UATU_EML.duration(h.delay)));
    if (a.handoff && a.handoff.hop === i) l2.append(mchip('entrée chez le destinataire', 'ok'));
    li.title = mshow(h.raw).slice(0, 1500);
    li.append(l1, l2);
    ol.append(li);
  });
  const dated = a.hops.filter((h) => h.date);
  const total = dated.length > 1 ? (dated[dated.length - 1].date.ts - dated[0].date.ts) / 1000 : -1;
  const n = a.hops.length;
  return fold('Trajet', n + ' étape' + (n > 1 ? 's' : '') + (total >= 0 ? ' · ' + UATU_EML.duration(total) : ''), false, el('p', 'muted small', 'Du départ à l\'arrivée, à l\'heure de ton Mac.' + (a.handoff && a.handoff.hop > 0 ? ' Les étapes avant l\'entrée chez le destinataire peuvent être inventées.' : '')), ol);
}

function attachFold(mail) {
  const box = el('div', 'mlist');
  mail.attachments.slice(0, 200).forEach((at) => {
    const it = el('div', 'mitem');
    const h = el('div', 'mitem-h');
    const name = el('span', 'mitem-n', mshow(at.name));
    const tools = el('span', 'mitem-t');
    h.append(name, tools);
    const sub = el('div', 'muted small', 'lecture…');
    it.append(h, sub);
    box.append(it);
    (async () => {
      let bytes; try { bytes = at.bytes(); } catch (e) { sub.textContent = 'Pièce jointe illisible.'; return; }
      const safe = mshow(at.name).replace(/[/\\:]/g, '_').slice(-150) || 'piece-jointe';
      const file = new File([bytes], safe, { type: /^(image|audio|video)\//.test(at.type) ? at.type : '' });
      const t = await sniffFile(file).catch(() => ({ kind: '' }));
      const head = String.fromCharCode(...bytes.subarray(0, 4));
      const exe = head.startsWith('MZ') || head === '\x7fELF' || /^(\xcf\xfa\xed\xfe|\xca\xfe\xba\xbe)/.test(head);
      const REAL = { image: 'image', audio: 'son', video: 'vidéo', doc: 'document ' + (t.ext || '').toUpperCase(), mail: 'mail', msg: 'mail Outlook (.msg, non lu)' };
      sub.textContent = [docSize(bytes.length), exe ? 'programme exécutable' : REAL[t.kind] || (head.startsWith('PK') ? 'archive ZIP' : mshow(at.type)), at.cid && at.inline ? 'affichée dans le mail' : '', /winmail\.dat/i.test(at.name) ? 'enveloppe Outlook (TNEF) : contient les vraies pièces jointes' : ''].filter(Boolean).join(' · ');
      if (exe) sub.classList.add('bad');
      if (t.kind === 'doc' && UATU_DOCMETA.readable(t.doc.kind)) {
        const out = el('div', 'doc-out'); out.hidden = true;
        tools.append(miniBtn('Métadonnées', 'Auteur, société, logiciel, dates… lus ici', async (e) => {
          const b = e.currentTarget;
          if (!out.hidden) { out.hidden = true; b.textContent = 'Métadonnées'; return; }
          out.hidden = false; b.textContent = 'Masquer';
          if (out.childNodes.length) return;
          try {
            const f = await UATU_DOCMETA.read(bytes, t.doc.kind);
            if (!f.length) out.append(el('p', 'doc-msg', 'Aucune métadonnée dans ce fichier.'));
            for (const [k, v] of f) { const r = el('div', 'kv' + (HOT_FIELD.test(k) ? ' hot' : '')); r.append(el('span', 'k', k), el('span', 'v', mshow(v))); out.append(r); }
          } catch (err) { out.append(el('p', 'doc-msg error', 'Lecture impossible : ' + err.message + '.')); }
        }, 'primary'));
        it.append(out);
      } else if (t.kind !== 'msg') {
        const label = { audio: 'Fiche audio', video: 'Fiche vidéo', mail: 'Fiche mail', map: 'Voir sur la carte' }[t.kind] || 'Exiftool';
        tools.append(miniBtn(label, t.kind ? 'Ouvre la pièce jointe dans la fenêtre Uatu' : 'Type réel, empreinte SHA-256 et contenu lisible, dans la fenêtre Uatu', () => importFiles([file], true), 'primary'));
      }
      tools.append(miniBtn('SHA-256', 'Copie l\'empreinte, à chercher par exemple sur VirusTotal : le fichier n\'est pas envoyé', async () => {
        const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        mcopy([...d].map((x) => x.toString(16).padStart(2, '0')).join(''), 'Empreinte SHA-256 copiée');
      }));
      if (!exe && !UATU_EML.DANGER_EXT.test(safe)) tools.append(miniBtn('Enregistrer', 'Enregistre une copie dans Téléchargements', () => {
        const u = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
        const l = el('a'); l.href = u; l.download = safe; l.click(); setTimeout(() => URL.revokeObjectURL(u), 30000);
      }));
    })();
  });
  return fold('Pièces jointes', mail.attachments.length, true, box);
}

function messageFold(mail, html) {
  const plain = mail.texts.join('\n\n').replace(/\r\n?/g, '\n').trim();
  const pre = el('div', 'mtext');
  const kids = [];
  const set = (t) => { pre.textContent = mshow(t).slice(0, 200000) || 'Aucun texte.'; };
  if (plain && html.text) {
    const bar = el('div', 'mseg');
    const b1 = miniBtn('Version affichée', 'Texte de la version HTML, celle que montre un logiciel de mail', () => pick(true), 'chip-btn'), b2 = miniBtn('Version texte', 'Version texte brut jointe au mail', () => pick(false), 'chip-btn');
    const pick = (h) => { set(h ? html.text : plain); b1.classList.toggle('on', h); b2.classList.toggle('on', !h); };
    bar.append(b1, b2); kids.push(bar); pick(true);
  } else set(html.text || plain);
  return fold('Message', html.text || mail.htmls.length ? 'texte seul, rien n\'est chargé' : '', true, ...kids, pre);
}

function linksFold(links) {
  const box = el('div', 'mlist');
  const score = (l) => (l.lie || l.odd ? 0 : l.soft ? 2 : 1);
  for (const l of [...links].sort((x, y) => score(x) - score(y)).slice(0, 300)) {
    const it = el('div', 'mitem');
    const h = el('div', 'mitem-h');
    const host = el('span', 'mitem-n', mshow(l.host || l.url.slice(0, 120)));
    const tools = el('span', 'mitem-t');
    if (l.host) tools.append(...pivotToggle(it, [hostPivot(l.host)]));
    tools.append(miniBtn('Copier', 'Copie la vraie adresse', () => mcopy(l.url, 'Adresse copiée')));
    if (/^https?:/i.test(l.url)) {
      let armed = 0;
      const o = miniBtn('Ouvrir', 'Ouvre le lien dans Safari. L\'expéditeur peut savoir que tu as cliqué.', () => {
        if (Date.now() - armed < 5000) { armed = 0; o.textContent = 'Ouvrir'; o.classList.remove('sure'); openBeside(l.url); return; }
        armed = Date.now(); o.textContent = 'Vraiment ouvrir ?'; o.classList.add('sure');
        setTimeout(() => { o.textContent = 'Ouvrir'; o.classList.remove('sure'); }, 5000);
      });
      tools.append(o);
    }
    h.append(host, tools);
    it.append(h);
    if (l.lie) it.append(el('p', 'mbad', 'Le texte montre ' + mshow(l.lie) + ', le lien mène à ' + mshow(l.host) + '.'));
    if (l.odd) it.append(el('p', 'mbad', mshow(l.odd)));
    const u = el('div', 'murl', mshow(l.url)); u.title = 'Clic : tout afficher'; u.addEventListener('click', () => u.classList.toggle('full'));
    it.append(u);
    const bits = [l.text ? '« ' + mshow(l.text) + ' »' : '', /^(formulaire|redirection)$/.test(l.what) ? l.what : '', l.n > 1 ? l.n + ' fois' : '', l.via.length ? 'caché derrière ' + mshow(l.via.join(' puis ')) : ''].filter(Boolean);
    if (bits.length) it.append(el('div', 'muted small', bits.join(' · ')));
    box.append(it);
  }
  return fold('Liens', links.length, links.some((l) => l.lie || l.odd), box);
}

function remoteFold(pixels, images, receipt) {
  const box = el('div', 'mlist');
  const list = (arr) => arr.slice(0, 200).forEach((r) => {
    const it = el('div', 'mitem'), h = el('div', 'mitem-h'), tools = el('span', 'mitem-t');
    tools.append(...pivotToggle(it, [hostPivot(r.host)]), miniBtn('Copier', 'Copie l\'adresse, sans la charger', () => mcopy(r.url, 'Adresse copiée')));
    h.append(el('span', 'mitem-n', mshow(r.host)), mchip(r.pixel || r.what, r.pixel ? 'danger' : ''), tools);
    const u = el('div', 'murl', mshow(r.url)); u.title = 'Clic : tout afficher'; u.addEventListener('click', () => u.classList.toggle('full'));
    it.append(h, u); box.append(it);
  });
  if (receipt.length) box.append(el('p', 'mnote', 'Accusé de lecture demandé, à envoyer à ' + mshow(receipt.join(', ')) + '.'));
  list(pixels);
  if (images.length) {
    if (pixels.length) box.append(el('p', 'muted small', 'Autres contenus distants : les charger préviendrait aussi leur serveur.'));
    list(images);
  }
  const title = pixels.length || receipt.length ? 'Pixels espions et contenus distants' : 'Contenus distants';
  return fold(title, (pixels.length ? pixels.length + ' pixel' + (pixels.length > 1 ? 's' : '') + (images.length ? ' · ' : '') : '') + (images.length || (!pixels.length && !receipt.length) ? images.length + ' autre' + (images.length > 1 ? 's' : '') : '') + ' · rien chargé', false, box);
}

function headersFold(mail, a) {
  const box = el('div', 'mheaders');
  const inp = el('input'); inp.type = 'search'; inp.placeholder = 'Filtrer les en-têtes…';
  const dl = el('div', 'mhl');
  const fill = () => {
    const q = inp.value.trim().toLowerCase();
    dl.replaceChildren(...mail.headers.filter((h) => !q || (h.key + ' ' + h.raw).toLowerCase().includes(q)).map((h) => { const r = el('div', 'mh'); r.append(el('span', 'k', h.name), el('span', 'v', mshow(/=\?/.test(h.raw) ? UATU_EML.decodeWords(h.raw) : h.raw))); return r; }));
  };
  inp.addEventListener('input', fill); fill();
  const bar = el('div', 'mheaders-bar');
  bar.append(inp, miniBtn('Copier tout', 'Copie les en-têtes', () => mcopy(mail.headers.map((h) => h.name + ': ' + h.raw).join('\n'), 'En-têtes copiés')));
  box.append(bar, dl);
  return fold('Tous les en-têtes', mail.headers.length, false, box);
}
