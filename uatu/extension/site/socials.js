// Uatu — reconnaissance des réseaux sociaux à partir d'une URL de lien.
(function (root) {
  // [nom, test sur l'hôte (sans www.), monogramme, couleur]
  // Couleurs choisies pour être toutes différentes et lisibles sur le thème sombre (écart minimal calculé
  // dans l'espace OKLab, plus grand entre les 15 réseaux les plus courants), proches de la marque quand c'est possible.
  const NETWORKS = [
    ['Facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'FB', '#878af8'],
    ['Instagram', /(^|\.)(instagram\.com|instagr\.am)$/, 'IG', '#e662a8'],
    ['X / Twitter', /(^|\.)(x\.com|twitter\.com|t\.co)$/, 'X', '#ad9907'],
    ['LinkedIn', /(^|\.)(linkedin\.com|lnkd\.in)$/, 'in', '#73b6fa'],
    ['TikTok', /(^|\.)tiktok\.com$/, 'TT', '#31c8c9'],
    ['YouTube', /(^|\.)(youtube\.com|youtu\.be)$/, 'YT', '#fe8b83'],
    ['Threads', /(^|\.)threads\.(net|com)$/, '@', '#f0e331'],
    ['Bluesky', /(^|\.)bsky\.app$/, 'BS', '#2eb27a'],
    ['Mastodon', /(^|\.)(mastodon\.[a-z.]+|mstdn\.[a-z.]+|piaille\.fr|framapiaf\.org|mamot\.fr|infosec\.exchange|fosstodon\.org|hachyderm\.io)$/, 'M', '#ffabe3'],
    ['Reddit', /(^|\.)(reddit\.com|redd\.it)$/, 'R', '#e1791b'],
    ['Telegram', /(^|\.)(t\.me|telegram\.me|telegram\.org)$/, 'TG', '#87f2fe'],
    ['WhatsApp', /(^|\.)(wa\.me|whatsapp\.com)$/, 'WA', '#79ff9c'],
    ['Signal', /(^|\.)signal\.me$/, 'SG', '#4c99f8'],
    ['Discord', /(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/, 'DC', '#d092fc'],
    ['Snapchat', /(^|\.)snapchat\.com$/, 'SC', '#c6b236'],
    ['Pinterest', /(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, 'P', '#f26074'],
    ['Twitch', /(^|\.)twitch\.tv$/, 'TW', '#fbbb87'],
    ['GitHub', /(^|\.)(github\.com|github\.io|gist\.github\.com)$/, 'GH', '#8ac738'],
    ['GitLab', /(^|\.)gitlab\.com$/, 'GL', '#f7945a'],
    ['Medium', /(^|\.)medium\.com$/, 'Md', '#26a7d0'],
    ['Substack', /(^|\.)substack\.com$/, 'SS', '#f26644'],
    ['Tumblr', /(^|\.)tumblr\.com$/, 'Tb', '#1bc3f3'],
    ['Flickr', /(^|\.)(flickr\.com|flic\.kr)$/, 'Fl', '#fa7ed5'],
    ['Vimeo', /(^|\.)vimeo\.com$/, 'Vi', '#5bdefb'],
    ['Dailymotion', /(^|\.)dailymotion\.com$/, 'DM', '#a2a8fc'],
    ['SoundCloud', /(^|\.)soundcloud\.com$/, 'SC', '#f09c17'],
    ['Spotify', /(^|\.)spotify\.com$/, 'Sp', '#3db44a'],
    ['Behance', /(^|\.)behance\.net$/, 'Be', '#ab79f5'],
    ['Dribbble', /(^|\.)dribbble\.com$/, 'Dr', '#f889ad'],
    ['Patreon', /(^|\.)patreon\.com$/, 'Pa', '#ca8a10'],
    ['Ko-fi', /(^|\.)ko-fi\.com$/, 'Kf', '#39abab'],
    ['Linktree', /(^|\.)(linktr\.ee|linktree\.com)$/, 'LT', '#86e670'],
    ['VK', /(^|\.)(vk\.com|vk\.ru)$/, 'VK', '#26e7df'],
    ['OK.ru', /(^|\.)ok\.ru$/, 'OK', '#fac053'],
    ['Weibo', /(^|\.)weibo\.com$/, 'Wb', '#d469cc'],
    ['Keybase', /(^|\.)keybase\.io$/, 'KB', '#dfb9fc'],
    ['Malt', /(^|\.)malt\.fr$/, 'Ma', '#fdd990'],
    ['Viadeo', /(^|\.)viadeo\.com$/, 'Vd', '#e3cc36'],
    ['Root-Me', /(^|\.)root-me\.org$/, 'RM', '#b6f56c'],
    ['TryHackMe', /(^|\.)tryhackme\.com$/, 'TH', '#8ca507'],
    ['Hack The Box', /(^|\.)hackthebox\.(com|eu)$/, 'HB', '#bcdb3b']
  ];
  // Boutons « partager » : pas un compte, juste une action de partage.
  const SHARE = /\/(sharer|share|intent\/tweet|intent\/post|shareArticle|sharing)\b|[?&](u|url|text)=/i;

  function socialOf(host) {
    for (const [name, re, abbr, color] of NETWORKS) if (re.test(host)) return { name, abbr, color };
    return null;
  }

  // Identifiant lisible : le compte ou la page visée par le lien.
  function handleOf(href, host) {
    let u;
    try { u = new URL(href); } catch (e) { return href; }
    const seg = u.pathname.split('/').filter(Boolean).map((x) => decodeURIComponent(x));
    if (/github\.io$/.test(host)) return host.replace(/\.github\.io$/, '') + ' (site GitHub Pages)';
    if (/linkedin\.com$/.test(host)) {
      if (seg[0] === 'in' && seg[1]) return seg[1];
      if (seg[0] === 'company' && seg[1]) return seg[1] + ' (entreprise)';
      if (seg[0] === 'school' && seg[1]) return seg[1] + ' (école)';
    }
    if (/(facebook\.com)$/.test(host) && seg[0] === 'profile.php') return 'id ' + (u.searchParams.get('id') || '?');
    if (/(youtube\.com)$/.test(host) && /^(c|channel|user)$/.test(seg[0] || '')) return seg[1] + (seg[0] === 'channel' ? ' (chaîne)' : '');
    if (/reddit\.com$/.test(host) && /^(u|user|r)$/.test(seg[0] || '')) return (seg[0] === 'r' ? 'r/' : 'u/') + (seg[1] || '');
    if (!seg.length) return host;
    return seg.slice(0, 2).join('/');
  }

  root.UATU_SOCIALS = { socialOf, handleOf, isShare: (href) => SHARE.test(href) };
})(typeof self !== 'undefined' ? self : this);
