// Uatu — agendas Google publics : détection de l'identifiant, lecture du flux iCal, analyse des événements.
// Le flux est demandé à calendar.google.com (pas au site analysé), sans cookies, et seulement sur clic.
(function (root) {
  // --- Détection ---
  function decodeCid(v) {
    if (!v) return null;
    if (v.includes('@')) return v;
    try {
      const b = atob(v.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '') + '==='.slice((v.length + 3) % 4));
      if (/^[\w.%+-]+@[\w.-]+$/.test(b)) return b;
    } catch (e) { /* pas du base64 */ }
    return null;
  }

  // Renvoie les identifiants d'agenda trouvés dans une URL (embed?src=, ?cid=, /ical/<id>/, render?cid=)
  function idsFromUrl(u) {
    let url;
    try { url = new URL(u); } catch (e) { return []; }
    if (!/(^|\.)google\.com$/.test(url.hostname) || !/calendar/.test(url.hostname + url.pathname)) return [];
    const out = [];
    for (const v of url.searchParams.getAll('src')) { const d = decodeCid(v); if (d) out.push(d); }
    for (const v of url.searchParams.getAll('cid')) { const d = decodeCid(v); if (d) out.push(d); }
    const m = /\/calendar\/ical\/([^/]+)\//.exec(url.pathname);
    if (m) out.push(decodeURIComponent(m[1]));
    return out;
  }

  // Saisie libre : une adresse d'agenda, un lien Google Calendar, ou un cid base64
  function idsFromInput(text) {
    const t = (text || '').trim();
    if (!t) return [];
    if (/^https?:\/\//i.test(t)) return idsFromUrl(t);
    const d = decodeCid(t);
    return d ? [d] : [];
  }

  function icsUrl(id) { return 'https://calendar.google.com/calendar/ical/' + encodeURIComponent(id) + '/public/basic.ics'; }
  function embedUrl(id) { return 'https://calendar.google.com/calendar/embed?src=' + encodeURIComponent(id); }

  // --- Lecture iCal (RFC 5545, l'essentiel) ---
  function unescapeText(v) {
    return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
  }

  function parseDate(value, params) {
    // 20260914 (journée entière) | 20260506T153000Z (UTC) | 20260506T153000 + TZID
    const allDay = (params.VALUE === 'DATE') || /^\d{8}$/.test(value);
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(value);
    if (!m) return { raw: value, allDay };
    const [, y, mo, d, h = '00', mi = '00', s = '00', z] = m;
    if (allDay) return { allDay: true, date: new Date(+y, +mo - 1, +d), raw: value };
    if (z) return { allDay: false, date: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)), raw: value };
    // Heure locale du fuseau TZID : affichée telle quelle, avec le nom du fuseau
    return { allDay: false, date: new Date(+y, +mo - 1, +d, +h, +mi, +s), tz: params.TZID || 'heure locale', raw: value };
  }

  function parseICS(text) {
    const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
    const cal = { name: '', timezone: '', description: '', events: [] };
    let ev = null;
    for (const line of lines) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const head = line.slice(0, i), value = line.slice(i + 1);
      const [name, ...rawParams] = head.split(';');
      const params = {};
      for (const p of rawParams) { const [k, v] = p.split('='); params[k.toUpperCase()] = (v || '').replace(/^"|"$/g, ''); }
      const key = name.toUpperCase();
      if (key === 'BEGIN' && value === 'VEVENT') { ev = { attendees: [] }; continue; }
      if (key === 'END' && value === 'VEVENT') { if (ev) cal.events.push(ev); ev = null; continue; }
      if (!ev) {
        if (key === 'X-WR-CALNAME') cal.name = unescapeText(value);
        else if (key === 'X-WR-TIMEZONE') cal.timezone = value;
        else if (key === 'X-WR-CALDESC') cal.description = unescapeText(value);
        continue;
      }
      switch (key) {
        case 'SUMMARY': ev.summary = unescapeText(value); break;
        case 'DESCRIPTION': ev.description = unescapeText(value); break;
        case 'LOCATION': ev.location = unescapeText(value); break;
        case 'URL': ev.url = value; break;
        case 'STATUS': ev.status = value; break;
        case 'UID': ev.uid = value; break;
        case 'RRULE': ev.rrule = value; break;
        case 'DTSTART': ev.start = parseDate(value, params); break;
        case 'DTEND': ev.end = parseDate(value, params); break;
        case 'CREATED': ev.created = parseDate(value, params); break;
        case 'LAST-MODIFIED': ev.modified = parseDate(value, params); break;
        case 'ORGANIZER': ev.organizer = (params.CN ? params.CN + ' ' : '') + value.replace(/^mailto:/i, '<') + (/^mailto:/i.test(value) ? '>' : ''); break;
        case 'ATTENDEE': ev.attendees.push((params.CN ? params.CN + ' ' : '') + value.replace(/^mailto:/i, '<') + (/^mailto:/i.test(value) ? '>' : '')); break;
        case 'GEO': ev.geo = value.replace(';', ', '); break;
        case 'CLASS': ev.klass = value; break;
        default: break;
      }
    }
    cal.events.sort((a, b) => ((a.start && a.start.date) || 0) - ((b.start && b.start.date) || 0));
    return cal;
  }

  function toCsv(cal) {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const iso = (d) => (d && d.date ? (d.allDay ? d.date.toLocaleDateString('fr-CA') : d.date.toISOString()) : '');
    const rows = [['debut', 'fin', 'journee_entiere', 'titre', 'lieu', 'description', 'recurrence', 'statut', 'organisateur', 'participants', 'cree', 'modifie', 'uid']];
    for (const e of cal.events) rows.push([iso(e.start), iso(e.end), e.start && e.start.allDay ? 'oui' : 'non', e.summary, e.location, e.description, e.rrule, e.status, e.organizer, (e.attendees || []).join(' | '), iso(e.created), iso(e.modified), e.uid]);
    return rows.map((r) => r.map(q).join(',')).join('\r\n');
  }

  root.UATU_CALENDAR = { idsFromUrl, idsFromInput, icsUrl, embedUrl, parseICS, toCsv };
})(typeof self !== 'undefined' ? self : this);
