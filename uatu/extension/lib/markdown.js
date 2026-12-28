// Uatu — Markdown → éléments de page, sans innerHTML ni requête réseau.
// marked ne sert qu'à découper le texte ; tout est ensuite créé nœud par nœud, donc le HTML tapé dans une note reste du texte.
// Une image est confiée à opts.image(href, alt), qui décide de l'afficher ou non : la charger contacterait le site qui l'héberge.
/* global marked */
const UATU_MD = (() => {
  // ==surligné==, comme dans Obsidian.
  const mark = {
    name: 'mark', level: 'inline',
    start(src) { const i = src.indexOf('=='); return i < 0 ? undefined : i; },
    tokenizer(src) {
      const m = /^==(?=\S)([^\n]*?\S)==(?!=)/.exec(src);
      return m ? { type: 'mark', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined;
    }
  };
  const parser = new marked.Marked({ gfm: true, breaks: true, extensions: [mark] });
  const TASK = /^((?:\s*>)*\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)+\[)([ xX])(\]\s)/;

  const make = (tag, children, cls) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (children) e.append(...[].concat(children));
    return e;
  };

  // Lignes de la source qui portent une case à cocher, hors blocs de code.
  function taskLines(src) {
    const out = [];
    let fence = '';
    src.split('\n').forEach((line, i) => {
      const f = /^(?:\s*>)*\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)*(`{3,}|~{3,})/.exec(line);
      if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = ''; return; }
      if (f) { fence = f[1]; return; }
      if (TASK.test(line)) out.push(i);
    });
    return out;
  }

  // Coche ou décoche la n-ième case ; renvoie la source modifiée.
  function toggleTask(src, n) {
    const at = taskLines(src)[n];
    if (at === undefined) return src;
    const lines = src.split('\n');
    lines[at] = lines[at].replace(TASK, (_, a, c, b) => a + (c === ' ' ? 'x' : ' ') + b);
    return lines.join('\n');
  }

  function link(href, children, title, onLink, onFile) {
    let url = null;
    try { url = new URL(/^www\./i.test(href) ? 'https://' + href : href); } catch (e) { /* lien relatif : pas de page de référence */ }
    if (!url || !/^https?:$/.test(url.protocol)) return (!url && onFile && onFile(href, children)) || make('span', children);
    const a = make('a', children);
    a.href = url.href;
    a.title = (title ? title + '\n' : '') + url.href;
    a.rel = 'noreferrer';
    a.addEventListener('click', (e) => { e.preventDefault(); onLink(url.href); });
    return a;
  }

  // opts : { onLink(url), onFile(chemin, contenu) → élément ou rien, onTask(n), image(href, alt) → élément }
  function render(src, opts) {
    const boxes = [];
    const all = (tokens) => (tokens || []).flatMap(one);
    const kids = (t) => (t.tokens && t.tokens.length ? all(t.tokens) : [t.text || '']);
    function one(t) {
      switch (t.type) {
        case 'space': case 'def': return [];
        case 'heading': return [make('h' + t.depth, kids(t))];
        case 'paragraph': return [make('p', kids(t))];
        case 'blockquote': return [make('blockquote', kids(t))];
        case 'hr': return [make('hr')];
        case 'code': return [make('pre', make('code', t.text))];
        case 'list': {
          const l = make(t.ordered ? 'ol' : 'ul', t.items.map((i) => make('li', all(i.tokens), i.task ? 'task' : '')));
          if (t.ordered && t.start !== 1) l.start = t.start;
          return [l];
        }
        case 'checkbox': {
          const b = document.createElement('input');
          b.type = 'checkbox';
          b.checked = t.checked;
          b.setAttribute('aria-label', 'Tâche faite');
          const n = boxes.push(b) - 1;
          b.addEventListener('change', () => opts.onTask(n));
          return [b, ' '];
        }
        case 'table': {
          const row = (cells, tag) => make('tr', cells.map((c, i) => {
            const e = make(tag, kids(c));
            if (t.align[i]) e.style.textAlign = t.align[i];
            return e;
          }));
          return [make('div', make('table', [make('thead', row(t.header, 'th')), make('tbody', t.rows.map((r) => row(r, 'td')))]), 'md-table')];
        }
        case 'strong': case 'em': case 'del': case 'mark': return [make(t.type, kids(t))];
        case 'codespan': return [make('code', t.text)];
        case 'br': return [make('br')];
        case 'link': return [link(t.href, kids(t), t.title, opts.onLink, opts.onFile)];
        case 'image': return [opts.image(t.href, t.text)];
        case 'html': return [t.raw];
        default: return kids(t); // text, escape
      }
    }
    const frag = document.createDocumentFragment();
    frag.append(...all(parser.lexer(src)));
    // Si le compte ne tombe pas juste, on ne risque pas de cocher la mauvaise ligne.
    if (boxes.length !== taskLines(src).length) for (const b of boxes) b.disabled = true;
    return frag;
  }

  // Première ligne non vide, sans sa syntaxe ni l'heure de l'ajout : sert de titre.
  function title(src) {
    const line = src.split('\n').map((l) => l
      .replace(/^[\s>#]*(?:[-*+]\s+)?(?:\[[ xX]\]\s+)?(?:\[\d{4}-\d\d-\d\d \d\d:\d\d\]\s*)?/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\\([\\[\]*_`~=<>])|[*_`~=]{2,}|[*`]/g, '$1').trim()).find(Boolean) || '';
    return line.length > 60 ? line.slice(0, 59) + '…' : line;
  }

  return { render, toggleTask, taskLines, title };
})();
