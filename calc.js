'use strict';
// Everything about papers, notes and questions, without a screen. test.js uses this in Node.
const Calc = (() => {
  const LIGATURES = { '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl', '\ufb05': 'st', '\ufb06': 'st' };
  // Lines from a PDF become one running text; a word that was split over two lines is joined again.
  const clean = (raw) => String(raw ?? '').replace(/[\ufb00-\ufb06]/g, (c) => LIGATURES[c])
    .replace(/\u00ad\s*/g, '').replace(/(\p{Ll})[-\u2010]\s*\n\s*(?=\p{Ll})/gu, '$1').replace(/([-\u2010\u2013/])\s*\n\s*/g, '$1')
    .replace(/\s+/g, ' ').trim();
  const same = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  // ---------- colours ----------
  // Every program has its own yellow, so colours are grouped by name.
  function colour(rgb) {
    if (!rgb) return 'none';
    const [r, g, b] = rgb.map((x) => x / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.08) return 'grey';
    const h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4), light = (max + min) / 2;
    if (h >= 330 || h < 15) return light > 0.7 ? 'pink' : 'red';
    return h < 42 ? 'orange' : h < 70 ? 'yellow' : h < 165 ? 'green' : h < 250 ? 'blue' : h < 290 ? 'purple' : 'pink';
  }

  // ---------- from annotations in a PDF to notes ----------
  const MARKS = ['Highlight', 'Underline', 'Squiggly', 'StrikeOut'];
  // annots: [{ id, page, type, quote, comment, rgb, replyTo, rects: [[left, top, right, bottom], ...] in parts of the page }]
  function toNotes(annots) {
    const byId = new Map(annots.map((a) => [a.id, a])), replies = new Map();
    const root = (a) => { const seen = new Set(); while (a.replyTo && byId.has(a.replyTo) && !seen.has(a.id)) { seen.add(a.id); a = byId.get(a.replyTo); } return a; };
    for (const a of annots) if (a.replyTo && root(a) !== a && a.comment.trim()) replies.set(root(a), [...(replies.get(root(a)) || []), a.comment.trim()]);
    const notes = [];
    for (const a of annots) {
      if (a.type === 'Popup' || root(a) !== a) continue;
      const mark = MARKS.includes(a.type), quote = mark ? clean(a.quote) : '';
      let comment = a.comment.replace(/\r\n?/g, '\n').trim();
      if (quote && same(comment) === same(quote)) comment = ''; // some programs copy the marked text into the note
      comment = [comment, ...(replies.get(a) || [])].filter(Boolean).join('\n');
      if (!mark && !comment) continue; // a drawing or stamp without text
      notes.push({ page: a.page, quote, comment, colour: colour(a.rgb), rects: a.rects, empty: mark && !quote });
    }
    return notes.sort(order);
  }
  // Reading order: page, left column before right column, top to bottom.
  function order(a, b) {
    const col = ([l, , r]) => (l > 0.45 && r > 0.5 ? 1 : 0), A = a.rects[0] || [0, 0, 0, 0], B = b.rects[0] || [0, 0, 0, 0];
    return a.page - b.page || col(A) - col(B) || A[1] - B[1] || A[0] - B[0];
  }
  // 'V2: text' or 'Q1, Q3 - text' in a note names the questions. Returns their numbers and the rest of the note.
  function prefix(comment) {
    const m = comment.match(/^\s*((?:(?:v|q|vraag|question)\s?\d{1,2}\s*(?:[,+&/]\s*)?)+)(?:[:.)\u2013-]\s*|\n|$)/i);
    return m ? { numbers: [...m[1].matchAll(/\d+/g)].map((x) => +x[0]), rest: comment.slice(m[0].length).trim() } : { numbers: [], rest: comment };
  }

  // ---------- the project ----------
  const id = () => Math.random().toString(36).slice(2, 10);
  const create = () => ({ format: 'paper-reader', version: 1, title: '', questions: [], papers: [], notes: [], rules: {} });
  const key = (n) => `${n.page}|${same(n.srcQuote ?? n.quote) || (n.rects[0] || []).map((x) => Math.round(x * 100)).join()}`;
  // Adds a PDF, or the same PDF with new highlights. Questions, notes and texts that were changed here stay as they are.
  function merge(p, info, found) {
    const doi = (x) => (x || '').toLowerCase();
    let paper = p.papers.find((x) => x.pages === info.pages && ((x.fingerprint && x.fingerprint === info.fingerprint) || (doi(info.doi) && doi(x.pdfDoi) === doi(info.doi)) || (x.file === info.file && x.pdfTitle === info.title)));
    const isNew = !paper;
    if (isNew) p.papers.push(paper = { id: id(), author: info.author, year: info.year, title: info.title, doi: info.doi, first: info.first, pages: info.pages, file: info.file, fingerprint: info.fingerprint, pdfDoi: info.doi, pdfTitle: info.title });
    else Object.assign(paper, { file: info.file, fingerprint: info.fingerprint });
    const known = new Map(p.notes.filter((n) => n.paper === paper.id && n.source === 'pdf').map((n) => [key(n), n]));
    let added = 0;
    for (const f of found) {
      const old = known.get(key(f)), { numbers, rest } = prefix(f.comment), named = numbers.map((n) => p.questions[n - 1]?.id).filter(Boolean);
      const comment = named.length ? rest : f.comment;
      if (old) {
        if (old.comment === old.srcComment) old.comment = comment;
        old.srcComment = comment;
        old.rects = f.rects;
        continue;
      }
      const rule = p.rules[f.colour];
      const note = { id: id(), paper: paper.id, page: f.page, quote: f.quote, comment, srcQuote: f.quote, srcComment: comment, colour: f.colour, rects: f.rects, source: 'pdf', empty: f.empty, questions: named.length ? [...new Set(named)] : rule ? [rule] : [] };
      p.notes.push(note);
      known.set(key(f), note);
      added++;
    }
    return { paper, isNew, added };
  }
  // From now on this colour belongs to a question. Returns how many loose notes moved there.
  function setRule(p, colourName, question) {
    if (!question) { delete p.rules[colourName]; return 0; }
    p.rules[colourName] = question;
    const loose = p.notes.filter((n) => !n.gone && n.colour === colourName && !n.questions.length);
    loose.forEach((n) => { n.questions = [question]; });
    return loose.length;
  }
  function removeQuestion(p, q) {
    p.questions = p.questions.filter((x) => x.id !== q);
    p.notes.forEach((n) => { n.questions = n.questions.filter((x) => x !== q); });
    for (const c in p.rules) if (p.rules[c] === q) delete p.rules[c];
  }
  // question: an id, or null for the notes without a question
  function rows(p, question) {
    const rank = new Map(p.papers.map((x, i) => [x.id, i]));
    return p.notes.filter((n) => !n.gone && (question ? n.questions.includes(question) : !n.questions.length))
      .sort((a, b) => rank.get(a.paper) - rank.get(b.paper) || order(a, b));
  }
  const pageOf = (paper, page) => (paper.first || 1) + page - 1;
  const label = (paper) => [paper.author || paper.title || paper.file, paper.year].filter(Boolean).join(', ');
  // Details of a paper from Crossref: { ref, found }. found: 'ok', 'none' (not at Crossref) or 'other' (another title).
  function details({ ref, found }) {
    const s = (x) => (typeof x === 'string' ? x : ''), names = (l) => (Array.isArray(l) ? l : []).map((a) => ({ family: s(a?.family), given: s(a?.given) }));
    if (found === 'none') return { found };
    if (!['ok', 'other'].includes(found) || !['article', 'conference', 'chapter', 'book', 'report', 'thesis', 'preprint', 'other'].includes(ref?.type)) return {};
    return { found, ref: { ...Object.fromEntries(['type', 'title', 'year', 'container', 'volume', 'issue', 'page', 'article', 'publisher', 'short'].map((k) => [k, s(ref[k])])), authors: names(ref.authors), editors: names(ref.editors) } };
  }
  // Reads a saved project and keeps only what belongs in one. Throws if it is something else.
  function load(text) {
    const d = JSON.parse(text), s = (x) => (typeof x === 'string' ? x : ''), list = (x) => (Array.isArray(x) ? x : []);
    if (d?.format !== 'paper-reader' || !(d.version <= 1)) throw new Error('format');
    const int = (x) => (Number.isInteger(x) && x > 0 ? x : 1), p = create();
    p.title = s(d.title);
    p.questions = list(d.questions).map((q) => ({ id: s(q.id), text: s(q.text) })).filter((q) => q.id);
    const Q = new Set(p.questions.map((q) => q.id));
    p.papers = list(d.papers).map((x) => ({ ...Object.fromEntries(['id', 'author', 'year', 'title', 'doi', 'file', 'fingerprint', 'pdfDoi', 'pdfTitle'].map((k) => [k, s(x[k])])), first: int(x.first), pages: int(x.pages), doi: tidyDoi(s(x.doi)), ...details(x) })).filter((x) => x.id);
    const P = new Set(p.papers.map((x) => x.id));
    p.notes = list(d.notes).filter((n) => P.has(n.paper)).map((n) => ({
      ...Object.fromEntries(['id', 'paper', 'quote', 'comment', 'srcQuote', 'srcComment', 'colour'].map((k) => [k, s(n[k])])), page: int(n.page), source: n.source === 'pdf' ? 'pdf' : 'here', empty: !!n.empty, gone: !!n.gone,
      rects: list(n.rects).filter((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)), questions: list(n.questions).filter((q) => Q.has(q)),
    }));
    for (const [c, q] of Object.entries(d.rules || {})) if (Q.has(q)) p.rules[c] = q;
    return p;
  }

  // ---------- guessing author, year, title and DOI ----------
  const PARTICLE = /^(van|von|de|den|der|del|della|di|da|dos|du|el|al|la|le|ten|ter|te|bin|ben|st\.?|'t)$/i;
  const INITIALS = /^(\p{Lu}\.?-?){1,3}$/u;
  function surname(name) {
    let w = name.replace(/\b(Dr|Prof|MD|PhD|MSc|BSc|FRCP)\b\.?/g, '').replace(/(\p{Ll})(PhD|MD|MSc|BSc|RN)+\b/gu, '$1').replace(/[\d*†‡§#+]+/g, '').trim().split(/\s+/).filter(Boolean);
    if (w.length > 1 && INITIALS.test(w.at(-1)) && !INITIALS.test(w[0])) return w.slice(0, w.findIndex((x, i) => i && INITIALS.test(x))).join(' ');
    let i = w.length - 1;
    while (i > 1 && PARTICLE.test(w[i - 1])) i--;
    const s = w.slice(Math.max(i, 0)).join(' ');
    return /^\p{Lu}[\p{Lu}'’-]{2,}$/u.test(s) ? s.replace(/\p{Lu}+/gu, (x) => x[0] + x.slice(1).toLowerCase()) : s; // JANSEN
  }
  // 'Jansen', 'Jansen & Smit' or 'Jansen et al.', as in APA.
  function shortAuthor(names) {
    if (Array.isArray(names) && names.length > 1) names = names.join('; ');
    names = String(names || '').replace(/&#x0*([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
    const etAl = /\bet al\b/i.test(names);
    names = names.replace(/\bet al\b\.?/i, '');
    let list = names.split(/\s*[;:\n]\s*|\s+(?:and|en|&)\s+/).filter((x) => x.trim());
    if (list.length === 1 || names.search(/[;:]/) < 0) list = list.flatMap((x) => {
      const parts = x.split(/\s*,\s*/).filter(Boolean);
      return parts.length === 2 && !/\s/.test(parts[0]) && (INITIALS.test(parts[1]) || list.length === 1 && !/\s/.test(parts[1])) ? [`${parts[1]} ${parts[0]}`] : parts;
    });
    else list = list.map((x) => x.replace(/^([^,]+),\s*(.+)$/, '$2 $1'));
    list = list.map(surname).filter((x) => /\p{L}{2}/u.test(x));
    if (!list.length) return '';
    return list.length > 2 || etAl ? `${list[0]} et al.` : list.join(' & ');
  }
  const tidyDoi = (s) => s.trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '').replace(/[\u2010-\u2015]/g, '-'); // some PDFs have a typographic hyphen in the DOI
  const findDoi = (text) => tidyDoi(text.replace(/(10\.\d{4,9}\/)\s+/g, '$1').match(/\b10\.\d{4,9}\/[^\s"<>]+/)?.[0] || '').replace(/[.,;:)\]]+$/, '');
  const badTitle = (s) => !s || s.trim().split(/\s+/).length < 3 || /\d\.\.\d|\.(docx?|indd|pdf|tex|qxd)\b|^microsoft|^untitled|pour l'impression/i.test(s);
  // lines: the text of page 1 as [{ text, size, y }] from top to bottom; text: pages 1 and 2 as plain text
  function guess({ title, authors, doi, created }, lines, text) {
    title = clean(title).replace(/&#x0*([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
    const letters = lines.filter((l) => (l.text.match(/\p{L}/gu) || []).length > 2);
    // The title is the largest text on the page of more than two words; a journal name in a big font is usually shorter.
    const sizes = [...new Set(letters.map((l) => Math.round(l.size * 2)))].sort((a, b) => b - a);
    let after = -1, big = '';
    for (const s of sizes) {
      const i = lines.findIndex((l) => Math.round(l.size * 2) === s && /\p{L}/u.test(l.text));
      let j = i;
      while (lines[j + 1] && Math.abs(lines[j + 1].size / (s / 2) - 1) < 0.08) j++;
      const run = clean(lines.slice(i, j + 1).map((l) => l.text).join('\n'));
      if (run.split(' ').length > 3 && run.length < 400) { big = run; after = j; break; }
    }
    if (badTitle(title)) title = big;
    let author = shortAuthor(/^(none|admin|user|administrator|unknown|author)$/i.test(String(authors)) ? '' : authors);
    if ((!author || !/et al|&/.test(author)) && after >= 0) { // the metadata often names only the first author, so look under the title
      const block = lines.slice(after + 1, after + 6), under = block.filter((l, i) => block.slice(0, i + 1).every((x) => Math.abs(x.size - block[0].size) < 0.3)).map((l) => l.text).join(' ').split(/\babstract\b|\bintroduction\b|@/i)[0];
      const isName = (x) => /^(\p{Lu}[\p{L}.'’-]*\s+)(\p{L}[\p{L}.'’-]*\s+){0,4}\p{Lu}[\p{L}'’-]+$/u.test(x) && !/universit|department|institut|hospital|school|college|centre|center|laborator|faculty|research|journal|article/i.test(x);
      const chunks = under.replace(/[\d*†‡§#¶∗]+/g, ',').split(/\s*[,;•·|]\s*|\s+(?:and|&)\s+/).map((x) => x.replace(/^(and|&)\s+/, '').trim()).filter((x) => x && x !== 'PhD' && x !== 'MD');
      const names = chunks[0] && isName(chunks[0]) ? chunks.filter(isName) : []; // a wrong name is worse than an empty field
      if (names.length && (!author || surname(names[0]) === author)) author = shortAuthor(names.join('; '));
    }
    const flat = text.replace(/\s+/g, ' '), YEAR = '((?:19|20)\\d\\d)', now = new Date().getFullYear() + 1;
    const years = [`(?:©|\\(c\\)|copyright)\\D{0,30}?${YEAR}`, `(?:published|available)[^.]{0,40}?${YEAR}`, `accepted[^.]{0,30}?${YEAR}`, `\\(${YEAR}\\)`].map((r) => flat.match(new RegExp(r, 'i'))?.[1]);
    const year = years.find((y) => y && y <= now) || String(created || '').match(/^D:((?:19|20)\d\d)/)?.[1] || '';
    return { title, author, year, doi: findDoi(doi || '') || findDoi(text) };
  }
  // The printed number of page 1: the number in the margins that goes up by one on every page. 1 if there is none.
  function firstPage(edges) {
    const seen = new Map();
    edges.forEach((list, i) => new Set(list.map((x) => x - i)).forEach((x) => { if (x > 0) seen.set(x, (seen.get(x) || 0) + 1); }));
    const [best, hits] = [...seen].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [1, 0];
    return hits >= 2 && hits >= edges.length * 0.6 ? best : 1;
  }
  return { tidyDoi, firstPage, clean, colour, toNotes, prefix, create, merge, setRule, removeQuestion, rows, pageOf, label, load, id, shortAuthor, surname, guess, order };
})();
if (typeof module !== 'undefined') globalThis.Calc = Calc;
