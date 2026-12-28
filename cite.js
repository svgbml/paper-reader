'use strict';
// Sources: details from Crossref, the reference list in APA style, and the files and field codes for Zotero.
const Cite = (() => {
  const plain = (s) => Calc.clean(String(s ?? '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|nbsp);/g, (_, x) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' })[x]));

  // ---------- Crossref ----------
  // One request for up to 20 papers: Crossref allows few requests a second. Only the DOIs are sent.
  const HOST = 'https://api.crossref.org/';
  const url = (dois) => `${HOST}works?rows=${dois.length}&select=DOI,type,title,subtitle,container-title,volume,issue,page,article-number,publisher,issued,published-print,author,editor,resource&filter=${dois.map((d) => `doi:${encodeURIComponent(d)}`).join(',')}`;
  const TYPE = { 'journal-article': 'article', 'proceedings-article': 'conference', 'book-chapter': 'chapter', 'reference-entry': 'chapter', book: 'book', monograph: 'book', 'edited-book': 'book', 'reference-book': 'book', report: 'report', dissertation: 'thesis', 'posted-content': 'preprint' };
  const names = (list) => (Array.isArray(list) ? list : []).map((a) => (a.family ? { family: plain(a.family), given: plain(a.given) } : { family: '', given: plain(a.name) })).filter((a) => a.family || a.given);
  // What this program keeps of an answer from Crossref. A name without family is an organisation; its name is in given.
  function fromCrossref(m) {
    const first = (x) => plain(Array.isArray(x) ? x[0] : x), title = first(m.title), sub = first(m.subtitle), site = m.resource?.primary?.URL || '';
    const type = TYPE[m.type] || 'other', year = (x) => String(x?.['date-parts']?.[0]?.[0] || '');
    return {
      type, title: sub && !Calc.clean(title).toLowerCase().includes(sub.toLowerCase()) ? `${title}${/[?!:]$/.test(title) ? '' : ':'} ${sub}` : title,
      authors: names(m.author), editors: type === 'chapter' ? names(m.editor) : [], year: (m.volume && year(m['published-print'])) || year(m.issued),
      container: first(m['container-title']) || (type === 'preprint' ? (/medrxiv/i.test(site) ? 'medRxiv' : /biorxiv/i.test(site) ? 'bioRxiv' : '') : ''),
      volume: plain(m.volume), issue: plain(m.issue), page: plain(m.page), article: plain(m['article-number']), publisher: plain(m.publisher),
    };
  }
  const words = (s) => new Set(Calc.clean(s).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []);
  // A DOI that was read from the reference list of a paper leads to another paper.
  function sameTitle(a, b) {
    const A = words(a), B = words(b), both = [...A].filter((x) => B.has(x)).length;
    return !A.size || !B.size || both / Math.min(A.size, B.size) >= 0.6;
  }
  const short = (ref) => { const n = ref.authors.map((a) => a.family || a.given); return n.length > 2 ? `${n[0]} et al.` : n.join(' & '); };
  // Puts the details with a paper. Author, year and title were guessed, so the ones from Crossref replace them.
  function use(paper, ref) {
    Object.assign(paper, { ref: { ...ref, short: short(ref) }, found: 'ok' });
    paper.author = short(ref) || paper.author;
    paper.year = ref.year || paper.year;
    paper.title = ref.title || paper.title;
  }
  // items: the list in the answer from Crossref, for these papers
  function apply(papers, items) {
    const byDoi = new Map(items.map((m) => [String(m.DOI).toLowerCase(), m]));
    for (const p of papers) {
      const m = byDoi.get(p.doi.toLowerCase());
      if (!m) { p.found = 'none'; continue; }
      const ref = fromCrossref(m);
      if (sameTitle(p.title, ref.title)) use(p, ref); else Object.assign(p, { ref: { ...ref, short: short(ref) }, found: 'other' });
    }
  }
  // A paper as it goes into a list or into Zotero. What was typed here wins from Crossref.
  function source(paper) {
    const ref = paper.found === 'ok' ? paper.ref : null, full = ref && ref.short === paper.author;
    const authors = full ? ref.authors : /\bet al\b/i.test(paper.author) ? [{ family: '', given: paper.author }] : paper.author.split(/\s+&\s+|\s*;\s*/).filter(Boolean).map((x) => ({ family: '', given: x }));
    return { type: 'article', editors: [], container: '', volume: '', issue: '', page: '', article: '', publisher: '', ...ref, authors, year: paper.year, title: paper.title || paper.file, doi: paper.doi, complete: !!full };
  }

  // ---------- reference list, APA 7 ----------
  const initials = (given) => given.replace(/\./g, '. ').split(/\s+/).filter(Boolean).map((w) => w.split('-').filter(Boolean).map((x) => (/^\p{L}/u.test(x) ? `${[...x][0].toUpperCase()}.` : x)).join('-')).join(' ');
  const dash = (s) => s.replace(/\s*[-\u2010-\u2015]+\s*/g, '\u2013');
  function people(list, reversed) {
    let n = list.map((a) => (!a.family ? a.given : reversed ? [a.family, initials(a.given)].filter(Boolean).join(', ') : [initials(a.given), a.family].filter(Boolean).join(' ')));
    if (n.length > 20) return `${n.slice(0, 19).join(', ')}, \u2026 ${n.at(-1)}`;
    return n.length < 2 ? n.join('') : n.length === 2 && !reversed ? n.join(' & ') : `${n.slice(0, -1).join(', ')}, & ${n.at(-1)}`;
  }
  const stop = (s) => (/[.?!]$/.test(s) ? s : `${s}.`);
  // Returns [[text, italic], ...]
  function apa(s, t, suffix = '') {
    const out = [], add = (x, italic = false) => out.push([x, italic]), year = `(${s.year || t('noDate')}${suffix && !s.year ? '-' : ''}${suffix}).`;
    const own = ['book', 'report', 'thesis', 'preprint', 'other'].includes(s.type), who = people(s.authors, true);
    if (who) add(`${stop(who)} ${year} `);
    add(stop(s.title), own);
    if (!who) add(` ${year}`);
    const pages = s.page && !/^e?\d*$/i.test(s.page) ? dash(s.page) : '', number = s.article || (/^e\d+$/i.test(s.page) ? s.page : '');
    if (s.type === 'article' && s.container) {
      add(' ');
      add(s.container, true);
      if (s.volume) { add(', '); add(s.volume, true); }
      if (s.issue) add(`${s.volume ? '' : ', '}(${s.issue})`);
      add(`${number ? `, ${t('article')} ${number}` : pages || s.page ? `, ${pages || s.page}` : ''}.`);
    } else if (s.type === 'chapter' || s.type === 'conference') {
      if (s.container) { add(` In ${s.editors.length ? `${people(s.editors)} (${t(s.editors.length > 1 ? 'edsN' : 'eds1')}), ` : ''}`); add(s.container, true); add(`${s.page ? ` (${pages ? 'pp.' : 'p.'} ${pages || s.page})` : ''}.`); }
      if (s.publisher) add(` ${stop(s.publisher)}`);
    } else if (s.type === 'preprint' ? s.container || s.publisher : own && s.publisher) add(` ${stop((s.type === 'preprint' && s.container) || s.publisher)}`);
    if (s.doi) add(` https://doi.org/${s.doi}`);
    return out;
  }
  // The papers in the order of the reference list, with a, b, c behind the year where author and year are the same.
  function list(papers) {
    const all = papers.map((paper) => ({ paper, s: source(paper), label: Calc.label(paper), suffix: '' }));
    const by = (x) => x.s.authors.map((a) => `${a.family} ${a.given}`).join(', ') || x.s.title;
    all.sort((a, b) => by(a).localeCompare(by(b)) || a.s.year.localeCompare(b.s.year) || a.s.title.localeCompare(b.s.title));
    for (const label of new Set(all.map((x) => x.label))) {
      const g = all.filter((x) => x.label === label);
      if (g.length > 1 && g[0].paper.author) g.forEach((x, i) => { x.suffix = i < 26 ? String.fromCharCode(97 + i) : ''; x.label += x.suffix; });
    }
    return all;
  }

  // ---------- Zotero ----------
  const CSL = { article: 'article-journal', conference: 'paper-conference', chapter: 'chapter', book: 'book', report: 'report', thesis: 'thesis', preprint: 'article', other: 'document' };
  function csl(paper) {
    const s = source(paper), who = (l) => l.map((a) => (a.family ? { family: a.family, given: a.given } : { literal: a.given }));
    const d = { id: paper.id, type: CSL[s.type], title: s.title, 'container-title': s.type === 'preprint' ? '' : s.container, publisher: s.type === 'article' ? '' : (s.type === 'preprint' && s.container) || s.publisher, volume: s.volume, issue: s.issue, page: s.page || s.article, DOI: s.doi, author: who(s.authors), editor: who(s.editors) };
    for (const k in d) if (!d[k].length) delete d[k];
    if (/^\d{4}$/.test(s.year)) d.issued = { 'date-parts': [[+s.year]] };
    return d;
  }
  // A citation the way the Zotero plug-in for Word writes it. The paper travels along, so it need not be in the library.
  const field = (paper, page, text, id) => ` ADDIN ZOTERO_ITEM CSL_CITATION ${JSON.stringify({ citationID: id, properties: { formattedCitation: text, plainCitation: text, noteIndex: 0 }, citationItems: [{ id: paper.id, uris: [paper.doi ? `https://doi.org/${paper.doi}` : `urn:paper-reader:${paper.id}`], itemData: csl(paper), locator: String(page), label: 'page' }], schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json' })} `;
  const LIST = ' ADDIN ZOTERO_BIBL {"uncited":[],"omitted":[],"custom":[]} CSL_BIBLIOGRAPHY ';
  const prefs = (locale) => `<data data-version="3" zotero-version="7.0"><session id="${Calc.id()}"/><style id="http://www.zotero.org/styles/apa" locale="${locale}" hasBibliography="1" bibliographyStyleHasBeenSet="1"/><prefs><pref name="fieldType" value="Field"/></prefs></data>`;

  const esc = (s) => Export.esc(s);
  const RDF = { article: ['bib:Article', 'journalArticle'], conference: ['rdf:Description', 'conferencePaper'], chapter: ['bib:BookSection', 'bookSection'], book: ['bib:Book', 'book'], report: ['bib:Report', 'report'], thesis: ['bib:Thesis', 'thesis'], preprint: ['rdf:Description', 'preprint'], other: ['rdf:Description', 'document'] };
  // Zotero RDF, the only import format of Zotero that keeps notes and collections: every paper with one note per question,
  // in a collection with the name of the project and a collection inside it for every question.
  function rdf(p, t) {
    const items = [], memos = [], tag = (n, s) => (s ? `<${n}>${esc(s)}</${n}>` : ''), about = (id) => `#item_${id}`;
    const groups = [...p.questions.map((q, i) => ({ id: q.id, name: `${i + 1}. ${q.text || t('question', { n: i + 1 })}`, papers: new Set() })), { id: null, name: t('unsorted'), papers: new Set() }];
    const notes = new Map();
    groups.forEach((g, i) => { for (const n of Calc.rows(p, g.id)) { const k = `${n.paper}_${i + 1}`; g.papers.add(n.paper); notes.set(k, [...(notes.get(k) || []), n]); } });
    const html = (s) => esc(s).replace(/\n/g, '<br>');
    const who = (name, l) => (l.length ? `<bib:${name}><rdf:Seq>${l.map((a) => `<rdf:li><foaf:Person>${tag('foaf:surname', a.family || a.given)}${a.family ? tag('foaf:givenName', a.given) : ''}</foaf:Person></rdf:li>`).join('')}</rdf:Seq></bib:${name}>` : '');
    for (const x of p.papers) {
      const s = source(x), [node, type] = RDF[s.type], refs = [], doi = s.doi ? `DOI ${s.doi}` : '';
      groups.forEach((g, i) => {
        const list = notes.get(`${x.id}_${i + 1}`);
        if (!list) return;
        const id = `#note_${x.id}_${i + 1}`, body = list.map((n) => { const at = `(${html(Calc.label(x))}, ${html(t('pageShort', { n: Calc.pageOf(x, n.page) }))})`; return n.quote ? `<blockquote><p>\u201c${html(n.quote)}\u201d ${at}</p></blockquote>${n.comment ? `<p>${html(n.comment)}</p>` : ''}` : `<p>${n.comment ? `${html(n.comment)} ` : ''}${at}</p>`; });
        refs.push(`<dcterms:isReferencedBy rdf:resource="${id}"/>`);
        memos.push(`<bib:Memo rdf:about="${id}"><rdf:value>${esc(`<p><strong>${html(g.name)}</strong></p>${body.join('')}`)}</rdf:value></bib:Memo>`);
      });
      const inside = s.type === 'chapter' ? `<bib:Book>${tag('dc:title', s.container)}</bib:Book>` : `<bib:Journal>${tag('dc:title', s.container)}${tag('prism:volume', s.volume)}${tag('prism:number', s.issue)}${tag('dc:identifier', doi)}</bib:Journal>`;
      const part = ['article', 'conference', 'chapter'].includes(s.type), org = s.type === 'article' ? '' : (s.type === 'preprint' && s.container) || s.publisher;
      items.push(`<${node} rdf:about="${about(x.id)}"><z:itemType>${type}</z:itemType>${part ? `<dcterms:isPartOf>${inside}</dcterms:isPartOf>` : ''}${org ? `<dc:publisher><foaf:Organization>${tag('foaf:name', org)}</foaf:Organization></dc:publisher>` : ''}${who('authors', s.authors)}${who('editors', s.editors)}${refs.join('')}${s.complete ? '' : tag('dc:subject', t('tagIncomplete'))}${tag('dc:title', s.title)}${tag('dc:date', s.year)}${tag('bib:pages', s.page || s.article)}${part && s.type !== 'chapter' ? '' : tag('dc:identifier', doi)}</${node}>`);
    }
    const has = (ids) => [...ids].map((id) => `<dcterms:hasPart rdf:resource="${id}"/>`).join('');
    const inner = groups.map((g, i) => ({ ...g, about: `#collection_${i + 1}` })).filter((g) => g.papers.size);
    const collections = [`<z:Collection rdf:about="#collection_0">${tag('dc:title', p.title || t('untitled'))}${has([...inner.map((g) => g.about), ...p.papers.map((x) => about(x.id))])}</z:Collection>`,
      ...inner.map((g) => `<z:Collection rdf:about="${g.about}">${tag('dc:title', g.name)}${has([...g.papers].map(about))}</z:Collection>`)];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:z="http://www.zotero.org/namespaces/export#" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:prism="http://prismstandard.org/namespaces/1.2/basic/" xmlns:bib="http://purl.org/net/biblio#" xmlns:foaf="http://xmlns.com/foaf/0.1/">\n${[...items, ...memos, ...collections].join('\n')}\n</rdf:RDF>\n`;
  }
  return { HOST, url, fromCrossref, apply, use, source, apa, list, csl, field, LIST, prefs, rdf };
})();
if (typeof module !== 'undefined') globalThis.Cite = Cite;
