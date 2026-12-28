// Lecture des mails .eml : node tests/eml.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
globalThis.self = globalThis;
const require = createRequire(import.meta.url);
require('../extension/site/viewdns.js'); require('../extension/lib/eml.js');
const E = globalThis.UATU_EML;
const media = (n) => new Uint8Array(readFileSync(new URL('./media/' + n, import.meta.url)));
const bin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const load = (s) => { const mail = E.parse(typeof s === 'string' ? bin(s) : s); return { mail, a: E.analyze(mail) }; };
const titles = (a) => a.flags.map((f) => f.title);

{ // Mail piégé : encodages, trajet, origine, incohérences, pièces jointes
  const { mail, a } = load(media('mail-piege.eml'));
  assert.equal(a.subject, 'Ton billet pour le phare — dernière chance');
  assert.deepEqual(a.from, [{ name: 'Musée du phare', addr: 'contact@musee-du-phare.example' }]); // accent coupé entre deux mots
  assert.equal(a.date.off, 180);
  assert.deepEqual(a.delivered, ['alex.perso@uatu.example']);
  assert.deepEqual(a.hops.map((h) => h.ip), ['203.0.113.77', '198.51.100.24', '10.0.0.12']);
  assert.deepEqual(a.hops.map((h) => h.delay), [null, 21, 2]);
  assert.equal(a.origin.ip, '203.0.113.77'); assert(a.origin.client && !a.origin.seen);
  assert.equal(a.hops[0].authUser, 'lettre42');
  assert.equal(a.handoff.ip, '198.51.100.24');
  assert.equal(a.auth.spf.res, 'pass'); assert.equal(a.auth.spf.dom, 'lettre.example.net'); assert.equal(a.auth.dkim.res, 'pass'); assert.equal(a.auth.dmarc.res, 'fail');
  for (const t of ['DMARC : fail', 'La réponse part vers un autre domaine', 'Adresse d\'envoi différente', 'Message-ID d\'un autre domaine', 'Pièce jointe à double extension']) assert(titles(a).includes(t), t);
  assert.deepEqual(mail.attachments.map((x) => x.name), ['logo.png', 'Plan du phare (été).pdf', 'message-vocal.wav', 'billet.pdf.html', 'Rendez-vous décalé.eml']);
  assert.equal(String.fromCharCode(...mail.attachments[2].bytes().subarray(0, 4)), 'RIFF');
  const n = load(mail.attachments[4].bytes());
  assert.equal(n.mail.texts[0].trim(), 'On se retrouve à 48.3807, -4.7689 dès midi.');
  assert.equal(n.a.origin, null);
  assert(E.looksLikeMail(Buffer.from(media('mail-piege.eml').subarray(0, 4096)).toString('latin1')));
}
{ // Mail anonyme : X-Originating-IP, windows-1252
  const { mail, a } = load(media('mail-anonyme.eml'));
  assert.equal(a.origin.ip, '203.0.113.132'); assert.equal(a.origin.via, 'X-Originating-IP'); assert(!a.origin.seen);
  assert.equal(a.handoff.ip, '198.51.100.9'); assert.equal(a.auth.spf.res, 'pass');
  assert(mail.texts[0].includes('quelqu’un a donné l’itinéraire') && mail.texts[0].includes('20 €'));
  assert.deepEqual(a.flags, []);
}
{ // Une étape inventée tout en bas ne devient jamais « notée à l'arrivée »
  const { a } = load('Received: from vrai.example.net (vrai.example.net [198.51.100.5]) by mx.dest.example with ESMTP; Mon, 21 Dec 2026 10:00:10 +0000\nReceived: from pc (pc [8.8.8.8]) by faux.example.org with ESMTP; Mon, 21 Dec 2026 12:00:00 +0000\nFrom: a@example.org\nDate: Mon, 21 Dec 2026 10:00:00 +0000\n\nx');
  assert.equal(a.origin.ip, '8.8.8.8'); assert(!a.origin.seen); assert.equal(a.handoff.ip, '198.51.100.5');
  assert(titles(a).includes('Le trajet remonte le temps'));
}
{ // Un HELO qui se fait passer pour le domaine du destinataire n'est pas pris pour une étape interne
  const { a } = load('Received: from mx.dest.example (unknown [198.51.100.66]) by mx.dest.example with ESMTP; Mon, 21 Dec 2026 10:00:10 +0000\nReceived: from a (a.example.org [203.0.113.9]) by b.example.org with ESMTP; Mon, 21 Dec 2026 10:00:00 +0000\nFrom: a@example.org\n\nx');
  assert.equal(a.handoff.ip, '198.51.100.66');
}
// Écritures de Received : Gmail, Exim, qmail, Exchange, IPv6
const R = (s) => { const r = E.parseReceived(s); return [r.ip, r.rdns || r.helo, r.by, r.client]; };
assert.deepEqual(R('from mail-wr1.google.com (mail-wr1.google.com. [209.85.221.41]) by mx.google.com with SMTPS id x sor1 for <a@b.fr> (Google Transport Security); Mon, 21 Dec 2026 02:00:00 -0800 (PST)'), ['209.85.221.41', 'mail-wr1.google.com', 'mx.google.com', false]);
assert.deepEqual(R('from [203.0.113.7] (port=51234 helo=[192.168.0.5]) by srv.example.com with esmtpsa (TLS1.3) (Exim 4.96) (envelope-from <a@b.fr>) id 1x'), ['203.0.113.7', '192.168.0.5', 'srv.example.com', true]);
assert.deepEqual(R('from unknown (HELO maison) (203.0.113.8) by srv.example.com with SMTP; 21 Dec 2026 10:00:00 -0000'), ['203.0.113.8', 'maison', 'srv.example.com', false]);
assert.deepEqual(R('from AM0PR01.eurprd01.prod.outlook.com (2603:10a6:208:1::5) by DB8.eurprd01.prod.outlook.com (2603:10a6:10:2::1) with Microsoft SMTP Server id 15.20.1'), ['2603:10a6:208:1::5', 'am0pr01.eurprd01.prod.outlook.com', 'db8.eurprd01.prod.outlook.com', false]);
assert.deepEqual(R('from h.example.net (h.example.net [IPv6:2001:db8::1:25]) by mx.example.com with ESMTP')[0], '2001:db8::1:25');
assert.equal(R('by 2002:a05:6402:1234:b0:1 with SMTP id a1; Mon, 21 Dec 2026 10:00:00 +0000')[0], '');
assert.equal(E.ipKind('2002:a05:6402::1'), 'private'); assert.equal(E.ipKind('172.20.1.1'), 'private'); assert.equal(E.ipKind('100.64.1.1'), 'private'); assert.equal(E.ipKind('8.8.8.8'), 'public');
assert.deepEqual(E.findIps('version 15.20.8272.1234, 46.78.345.56, 1.2.3.4.5, [47.242.108.213]'), ['47.242.108.213']);
// Gmail → Gmail : l'IP est celle de Google, pas celle de la personne
{ const { a } = load('Received: from mail-sor-f41.google.com (mail-sor-f41.google.com. [209.85.220.41]) by mx.google.com with SMTPS id x; Mon, 21 Dec 2026 02:00:00 -0800 (PST)\nReceived-SPF: pass (google.com: domain of a@gmail.com designates 209.85.220.41 as permitted sender) client-ip=209.85.220.41;\nFrom: a@gmail.com\n\nx');
  assert.equal(a.origin.provider, 'Google'); assert(a.origin.seen); }
// Adresses, dates, paramètres
assert.deepEqual(E.parseAddresses('"Doe, \\"J\\"" <j@example.com>, k@example.com (Kim), Amis: l@example.com;'), [{ name: 'Doe, "J"', addr: 'j@example.com' }, { name: 'Kim', addr: 'k@example.com' }, { name: '', addr: 'l@example.com' }]);
assert.equal(E.parseDate('Tue, 1 Jul 03 10:52:37 +0200 (CEST)').ts, Date.UTC(2003, 6, 1, 8, 52, 37));
assert.equal(E.parseDate('Wed Dec 23 10:00:00 2026').ts, Date.UTC(2026, 11, 23, 10)); assert.equal(E.parseDate('hier'), null);
assert.equal(E.parseParams('a/b; filename="a;b\\".txt"').params.filename, 'a;b".txt');
assert.equal(E.decodeWords('=?ISO-2022-JP?B?GyRCRnxLXBsoQg==?= =?koi8-r?Q?=F0=D2=C9?='), '日本При');
assert.equal(E.decodeText(bin('Caf+AOk-'), 'utf-7'), 'Café');
// Liens
const L = (h, t) => E.makeLink(h, t, 'lien');
assert.equal(L('https://evil.example/x', 'www.banque.example').lie, 'www.banque.example');
assert(!L('https://aide.banque.example/x', 'https://banque.example').lie); assert(!L('https://evil.example/x', 'Clique ici').lie);
assert.equal(E.unwrap('https://urldefense.proofpoint.com/v2/url?u=https-3A__www.example.com_a-2Db&d=x').url, 'https://www.example.com/a-b');
assert.equal(E.unwrap('https://urldefense.com/v3/__https://www.example.com/a__;!!x$').url, 'https://www.example.com/a');
assert.equal(E.unwrap('https://www.google.com/url?q=https://example.org/p&sa=D').url, 'https://example.org/p');
assert.match(L('https://banque.example@evil.example/', '').odd, /evil\.example/); assert.match(L('javascript:alert(1)', '').odd, /code/);
assert.deepEqual(E.textLinks('voir https://example.com/a, puis (https://example.com/a).').map((l) => [l.url, l.n]), [['https://example.com/a', 2]]);
{ const { a } = load('From: a@musee.example\nReply-To: b@rnusee.example\nSubject: x\n\nx'); assert(E.linkFlags(a, []).some((f) => f.title === 'Domaines presque identiques')); }
// Reconnaissance du format
for (const s of ['Subject: x\nFrom: a@b.fr\n\n', 'From - Mon Dec 21 2026\nX-Mozilla-Status: 0001\nReceived: from a\nTo: b\n\n', '1234\nReceived: from a\n\tby b\nFrom: a\n\n']) assert(E.looksLikeMail(s), s);
for (const s of ['titre: x\ndate: 2026', 'date: 2026\nto: x\n', 'Content-Type: text/html\nDate: x\n\n<html>', 'Bonjour : ceci\nn\'est pas un mail', '%PDF-1.4', 'BEGIN:VCARD\nVERSION:3.0']) assert(!E.looksLikeMail(s), s);
// Caractères qui retournent le texte : signalés et rendus visibles
{ const { a } = load('From: a@b.fr\nSubject: x\nContent-Type: application/x-msdownload; name="=?utf-8?Q?photo=E2=80=AEgpj.exe?="\nContent-Disposition: attachment\n\nx'); assert(titles(a).includes('Nom de pièce jointe truqué')); assert.equal(E.show('a\u202Eb'), 'a⟦U+202E⟧b'); }
// Fichiers hostiles ou abîmés : pas de plantage, pas de blocage
const deep = Array.from({ length: 60 }, (_, i) => `Content-Type: multipart/mixed; boundary="b${i}"\n\n--b${i}\n`).join('');
const nasty = { vide: '', 'sans corps': 'From: a@b.fr', imbriqué: 'Subject: x\n' + deep, 'mille parties': 'Subject: x\nContent-Type: multipart/mixed; boundary=b\n\n' + '--b\n\nx\n'.repeat(5000), espaces: 'Subject: x\nContent-Transfer-Encoding: quoted-printable\n\n' + ' '.repeat(2e6) + 'x', parenthèses: 'Received: ' + '('.repeat(1e6) + '\nFrom: ' + 'a'.repeat(1e6) + '\nSubject: ' + '=?a?Q?'.repeat(1e5) + '\n\n' + 'https://' .repeat(1e5), 'adresses': 'To: ' + 'a@b.fr,'.repeat(1e5) + '\nReceived: from ' + 'a.'.repeat(4000) + '\nAuthentication-Results: ' + 'spf=pass '.repeat(1e4) + '\n\nx', 'base64 faux': 'Content-Transfer-Encoding: base64\nSubject: x\n\n@@@A=B=C' };
for (const [k, s] of Object.entries(nasty)) { const t = performance.now(); const { mail } = load(s); E.textLinks(mail.texts.join('')); const ms = performance.now() - t; assert(ms < 3000, k + ' : ' + Math.round(ms) + ' ms'); }
console.log('OK');
