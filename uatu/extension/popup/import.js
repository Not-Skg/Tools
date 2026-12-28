// Uatu — fichier du Mac (bouton de l'en-tête, « Ouvrir… », glisser-déposer, collage) : ouvre la fiche qui convient.
// Le contenu décide d'abord ; le nom et le type annoncé ne servent que si le contenu ne dit rien.
/* global $, flash, render, showView, openViewer, closeViewer, closeVideo, loadTool, addLocalMedia, addLocalDocs, addLocalMails, closeMail, UATU_DOCMETA, UATU_EML, VIDEO_FILE, AUDIO_FILE, UATU_MAP, openMap, sendMap */

// Trace ou lieux à montrer sur la carte : GPX, KML, KMZ, GeoJSON, et CSV seulement s'il a des colonnes de coordonnées lisibles.
async function isMapFile(file, s) {
  const name = file.name || '';
  if (/^(?:\xEF\xBB\xBF)?\s*<(?:[^]*?<)?(?:\w+:)?(?:gpx|kml)[\s>]/i.test(s) && !/<(?:html|svg)[\s>]/i.test(s.slice(0, 300))) return true;
  if (/^(?:\xEF\xBB\xBF)?\s*\{/.test(s) && (/\.geojson$/i.test(name) || /"type"\s*:\s*"Feature(?:Collection)?"/.test(s) || /^[^{]*\{\s*"type"\s*:\s*"(?:GeometryCollection|(?:Multi)?(?:Point|LineString|Polygon))"/.test(s))) return true;
  if (s.startsWith('PK\x03\x04')) return /\.kmz$/i.test(name) || /^doc\.kml/.test(s.slice(30));
  if (/\.(gpx|kml)$/i.test(name)) return true;
  if (!/\.(csv|tsv)$/i.test(name) || file.size > 30e6) return false;
  try { const r = UATU_MAP.readTable((await file.text()).replace(/\r\n?/g, '\n').trim()); return !!r && r.items.length > 0 && r.items.length >= r.bad.length; } catch (e) { return false; }
}

// → { kind: 'image' | 'audio' | 'video' | 'doc' | 'mail' | 'msg' | 'map' | '', ext, doc? }. ext : extension qui correspond au contenu.
async function sniffFile(file) {
  const b = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const s = Array.from(b, (c) => String.fromCharCode(c)).join('');
  const at = (i, t) => s.startsWith(t, i);
  const name = file.name || '';
  const own = (re, def) => (re.exec(name) || [0, def])[1].toLowerCase(); // garde l'extension du nom si elle convient
  const doc = (ext) => ({ kind: 'doc', ext, doc: UATU_DOCMETA.typeOf('file:///f.' + ext) });

  if (await isMapFile(file, s)) return { kind: 'map' };
  if (UATU_EML.looksLikeMail(s)) return { kind: 'mail', ext: 'eml' };
  if (at(0, '\xFF\xD8\xFF') || at(0, '\x89PNG') || at(0, 'GIF8') || at(0, 'BM') || at(0, 'II*\0') || at(0, 'MM\0*')) return { kind: 'image' };
  if (at(0, 'RIFF') || at(0, 'RF64')) {
    if (at(8, 'WEBP')) return { kind: 'image' };
    if (at(8, 'WAVE')) return { kind: 'audio', ext: 'wav' };
    if (at(8, 'AVI ')) return { kind: 'video', ext: 'avi' };
  }
  if (at(4, 'ftyp')) {
    const brand = s.slice(8, 12);
    if (/avif|avis|hei|mif1|msf1|hev/.test(brand)) return { kind: 'image' };
    if (/^M4[AB]/.test(brand) || /\.(m4a|aac)$/i.test(name)) return { kind: 'audio', ext: 'm4a' };
    return { kind: 'video', ext: /^qt/.test(brand) ? 'mov' : own(/\.(mp4|m4v|3gp|3g2)$/i, 'mp4') };
  }
  if (/^(moov|mdat|wide|free|skip)$/.test(s.slice(4, 8))) return { kind: 'video', ext: 'mov' };
  if (at(0, '\x1A\x45\xDF\xA3')) return /\.(weba|mka)$/i.test(name) || /^audio\//.test(file.type) ? { kind: 'audio', ext: 'weba' } : { kind: 'video', ext: s.includes('webm') ? 'webm' : 'mkv' };
  if (at(0, 'OggS')) return s.includes('theora') ? { kind: 'video', ext: 'ogv' } : { kind: 'audio', ext: 'ogg' };
  if (at(0, 'ID3')) return { kind: 'audio', ext: 'mp3' };
  if (at(0, 'fLaC')) return { kind: 'audio', ext: 'flac' };
  if (at(0, 'FORM') && /^AIF[FC]/.test(s.slice(8))) return { kind: 'audio', ext: 'aiff' };
  if (at(0, 'caff')) return { kind: 'audio', ext: 'caf' };
  if (at(0, '#!AMR')) return { kind: 'audio', ext: 'amr' };
  // MP3 et AAC sans en-tête : trame dès le premier octet.
  if (b[0] === 0xFF && (b[1] & 0xE6) === 0xE2 && b[2] >> 4 !== 15) return { kind: 'audio', ext: 'mp3' };
  if (b[0] === 0xFF && (b[1] & 0xF6) === 0xF0) return { kind: 'audio', ext: 'aac' };
  if (s.slice(0, 1024).includes('%PDF-')) return doc('pdf');
  if (at(0, '{\\rtf')) return doc('rtf');
  if (at(0, '\xD0\xCF\x11\xE0') && /\.(msg|oft)$/i.test(name)) return { kind: 'msg' }; // mail d'Outlook : autre format, non lu
  if (at(0, '\xD0\xCF\x11\xE0')) return doc(own(/\.(doc|xls|ppt)$/i, 'doc'));
  if (at(0, 'PK\x03\x04')) {
    const odf = /mimetypeapplication\/vnd\.oasis\.opendocument\.(\w+)/.exec(s);
    if (odf) return doc({ text: 'odt', spreadsheet: 'ods', presentation: 'odp', graphics: 'odg' }[odf[1]] || 'odt');
    // Office : la liste des fichiers du zip est à la fin.
    const tail = new TextDecoder('latin1').decode(await file.slice(-262144).arrayBuffer());
    if (tail.includes('[Content_Types].xml')) {
      if (tail.includes('word/')) return doc(own(/\.(docm|dotx)$/i, 'docx'));
      if (tail.includes('xl/')) return doc(own(/\.(xlsm|xltx)$/i, 'xlsx'));
      if (tail.includes('ppt/')) return doc(own(/\.(pptm|potx|ppsx)$/i, 'pptx'));
    }
    return { kind: '' };
  }
  if (/\.(eml|emlx)$/i.test(name) || file.type === 'message/rfc822') return { kind: 'mail', ext: 'eml' };
  if (/<svg/i.test(s)) return { kind: 'image' };
  // Contenu non reconnu : on se fie au type annoncé, puis au nom.
  if (/^image\//.test(file.type)) return { kind: 'image' };
  if (/^audio\//.test(file.type) || AUDIO_FILE.test(name)) return { kind: 'audio' };
  if (/^video\//.test(file.type) || VIDEO_FILE.test(name)) return { kind: 'video' };
  return { kind: '' };
}

let viewerFile = null; // image en attente : remise à la fiche Exiftool dès qu'elle est prête
// fromMail : pièce jointe ouverte depuis une fiche mail, qui reste dessous pour le retour.
async function importFiles(files, fromMail) {
  const media = [], docs = [], mails = [], maps = [], others = [];
  let msg = false;
  for (const f of files) {
    const t = await sniffFile(f).catch(() => ({ kind: '' }));
    if (t.kind === 'msg') { msg = true; continue; }
    (t.kind === 'map' ? maps : t.kind === 'mail' ? mails : t.kind === 'audio' || t.kind === 'video' ? media : t.kind === 'doc' ? docs : others).push([f, t]);
  }
  if (msg) { showView('images'); if (files.length === 1) { closeMail(true); closeViewer(); closeVideo(); } flash('Le format .msg d\'Outlook n\'est pas lu. Dans Outlook ou Mail, enregistre le message au format .eml (source du message), puis ouvre-le ici.', true); }
  // La carte s'ouvre en grand, avec l'aperçu de l'import : rien n'y est ajouté avant « Ajouter ».
  const showMaps = () => { if (maps.length) { openMap({ big: true, fiche: false }); sendMap({ type: 'uatu-map:files', files: maps.map((m) => m[0]) }); } };
  if (!media.length && !docs.length && !mails.length && !others.length) { if (maps.length && !fromMail) closeViewer(); showMaps(); return; }
  showView('images');
  if (!fromMail) closeMail(true);
  if (media.length || docs.length || mails.length) { closeViewer(); closeVideo(); }
  if (docs.length) addLocalDocs(docs);
  if (media.length) addLocalMedia(media);
  if (mails.length) await addLocalMails(mails, fromMail);
  // Image, ou contenu inconnu : fiche Exiftool (type réel, empreinte SHA-256, métadonnées).
  if (others.length && !media.length && !docs.length && !mails.length) { viewerFile = others[0][0]; openViewer(null, { name: viewerFile.name }); }
  showMaps();
}

// La fiche Exiftool confie au panneau tout fichier qu'on y dépose, et reçoit en retour les images.
window.addEventListener('message', (e) => {
  const frame = $('#detail-frame');
  if (e.origin !== location.origin || !e.data || e.source !== frame.contentWindow) return;
  if (e.data.type === 'uatu-viewer:files') importFiles([...e.data.files]);
  // Texte d'un QR code à décoder : la fiche reste ouverte dans « Cette page ».
  else if (e.data.type === 'uatu-viewer:decode' && typeof e.data.q === 'string') { showView('decode'); loadTool('decode', e.data.q.slice(0, 4000)); }
  else if (e.data.type === 'uatu-viewer:ready' && viewerFile) { frame.contentWindow.postMessage({ type: 'uatu-panel:file', file: viewerFile }, location.origin); viewerFile = null; }
});
