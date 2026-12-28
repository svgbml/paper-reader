// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'calc', 'reader', 'export', 'cite', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

// ---------- papers, notes and questions ----------

const project = async () => { // the example, read with the same pdf.js as in the program
  const V = `${__dirname}/vendor/pdfjs/`, pdfjs = await import(`${V}pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${V}pdf.worker.min.mjs`;
  const p = Calc.create();
  p.questions = ['a', 'b', 'c'].map((id) => ({ id, text: `Question ${id}` }));
  const read = [];
  for (const { name, pdf } of Example) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(Buffer.from(pdf, 'base64')), verbosity: 0, standardFontDataUrl: `${V}standard_fonts/` }).promise;
    const found = await Reader.read(doc, name);
    read.push(found);
    Calc.merge(p, found.info, found.notes);
    await doc.loadingTask.destroy();
  }
  return { p, read };
};

test('reads highlights, notes, source and page number from the example PDFs', async () => {
  const { p, read } = await project();
  assert.deepEqual(p.papers.map((x) => [Calc.label(x), x.first, x.doi]), [['Velthuis et al., 2021', 14, '10.5555/example.2021.014'], ['Oosterwolde & Brekelind, 2023', 203, '10.5555/example.2023.207'], ['Marwijk et al., 2024', 51, '10.5555/example.2024.051']]);
  assert.equal(p.papers[0].title, 'Touch DNA on metal door handles: an indoor persistence series');
  assert.equal(p.notes.length, 12);
  assert.deepEqual([p.notes[0].quote, p.notes[0].colour, p.notes[0].page], ['The median DNA yield fell from 1.8 ng on day 1 to 0.3 ng on day 14.', 'yellow', 1]);
  const both = p.notes.find((n) => /unworn shirt carried/.test(n.quote));
  assert.deepEqual([both.questions, both.comment], [['a', 'b'], 'also relevant for the scenario with the jacket']);
  // The same PDF again adds nothing and keeps what was changed or removed here; a new highlight comes in.
  p.notes[0].comment = 'mine'; p.notes[0].questions = ['c']; p.notes[1].gone = true;
  const more = [...read[0].notes, { ...read[0].notes[0], page: 2, quote: 'new words' }];
  assert.equal(Calc.merge(p, read[0].info, more).added, 1);
  assert.deepEqual([p.papers.length, p.notes[0].comment, p.notes[0].questions, p.notes[1].gone], [3, 'mine', ['c'], true]);
  assert.equal(Calc.merge(p, { ...read[0].info, pages: 9 }, []).isNew, true); // a supplement with the same DOI is another paper
});

test('text from a PDF: line ends, split words and ligatures', () => {
  assert.equal(Calc.clean('identi-\nfication of ﬁve DNA-\nbased\n markers, 1–\n2'), 'identification of five DNA-based markers, 1–2');
});

test('colours of different programs get the same name', () => {
  for (const [name, ...list] of [['yellow', [255, 255, 0], [255, 237, 0], [255, 255, 153], [255, 212, 0]], ['green', [0, 152, 0], [125, 240, 102]], ['blue', [128, 235, 255], [75, 153, 255]], ['pink', [255, 128, 157]], ['red', [255, 0, 0]], ['purple', [150, 67, 252]], ['none', null], ['grey', [0, 0, 0]]]) for (const c of list) assert.equal(Calc.colour(c), name, String(c));
});

test('annotations: replies, copied text, drawings and scans', () => {
  const a = (id, type, quote, comment, more) => ({ id, page: 1, type, quote, comment, rgb: null, rects: [[0.1, 0.1 * id, 0.4, 0.1 * id + 0.02]], ...more });
  const notes = Calc.toNotes([a(1, 'Highlight', 'Some words', 'some  words'), a(2, 'Highlight', '', ''), a(3, 'Text', '', 'A thought'), a(4, 'Popup', '', 'A thought'), a(5, 'Ink', '', ''), a(6, 'Text', '', 'A reply', { replyTo: 3 }), a(7, 'Text', '', 'Loop', { replyTo: 7 })]);
  assert.deepEqual(notes.map((n) => [n.quote, n.comment, n.empty]), [['Some words', '', false], ['', '', true], ['', 'A thought\nA reply', false], ['', 'Loop', false]]);
});

test('question numbers in front of a note', () => {
  for (const [s, numbers, rest] of [['V2: text', [2], 'text'], ['q1, q3 - text', [1, 3], 'text'], ['Vraag 2', [2], ''], ['V1 2020 was dry', [], 'V1 2020 was dry'], ['3: no letter', [], '3: no letter'], ['V600E: a mutation', [], 'V600E: a mutation']]) assert.deepEqual(Calc.prefix(s), { numbers, rest }, s);
});

test('authors in short form', () => {
  for (const [from, to] of [['Thomas R. Freeman', 'Freeman'], ['Dr. Adhikari K.', 'Adhikari'], ['Tim van der Meij, Jo Smit', 'van der Meij & Smit'], ['Jansen, A.; Smit, B.; Bakker, C.', 'Jansen et al.'], [['A. One', 'B. Two'], 'One & Two'], ['MICHAEL EWER', 'Ewer'], ['', '']]) assert.equal(Calc.shortAuthor(from), to, String(from));
});

test('printed page number from the margins', () => {
  assert.equal(Calc.firstPage([[2021, 5], [2021, 5, 400], [401, 2021, 5], [402, 5, 2021]]), 399);
  assert.equal(Calc.firstPage([[2021], [2021, 7], [12]]), 1);
});

test('colour rules, removing a question, saving and opening', async () => {
  const { p } = await project();
  assert.equal(Calc.setRule(p, 'green', 'b'), 4);
  const back = Calc.load(JSON.stringify(p));
  assert.deepEqual(back, JSON.parse(JSON.stringify({ ...p, notes: p.notes.map((n) => ({ ...n, gone: false })) })));
  Calc.removeQuestion(p, 'b');
  assert.deepEqual([p.rules, p.questions.length, p.notes.some((n) => n.questions.includes('b'))], [{}, 2, false]);
  for (const bad of ['{}', '[]', 'null', '{"format":"paper-reader","version":2}']) assert.throws(() => Calc.load(bad));
});

test('Word and Excel files hold every note and only valid XML', async () => {
  const { p } = await project();
  p.notes[0].comment = 'a < b & "c"\u0001\nnext'; p.notes[0].questions = ['a'];
  for (const make of [Export.docx, Export.xlsx]) {
    const s = Buffer.from(make(p, t)).toString('utf8');
    assert.match(s, /a &lt; b &amp; &quot;c&quot;/);
    assert.doesNotMatch(s, /\u0001<|\u0001\n/);
    for (const n of p.notes) assert.ok(s.includes(n.quote.slice(0, 30)), n.quote);
  }
  const { execFileSync: run } = require('node:child_process'), file = require('node:path').join(require('node:os').tmpdir(), 'paper-reader-test.docx');
  fs.writeFileSync(file, Export.docx(p, t));
  if (process.platform === 'linux') run('unzip', ['-tq', file]); // checks the sums in the zip
  fs.unlinkSync(file);
});

// ---------- sources and Zotero ----------

const t = (k, v = {}) => TEXT.en[k].replace(/\{(\w+)\}/g, (_, x) => v[x]);
const paper = (id, doi, title, more) => ({ id, author: 'Guess et al.', year: '1999', title, doi, first: 11, pages: 4, file: `${id}.pdf`, ...more });
const article = { DOI: '10.5555/A', type: 'journal-article', title: ['Traces of <i>touch</i> DNA &amp; more'], subtitle: ['A test'], 'container-title': ['Journal of Tests'], volume: '2', issue: '3', page: '11-14', publisher: 'P', issued: { 'date-parts': [[2020, 12]] }, 'published-print': { 'date-parts': [[2021]] }, author: [{ given: 'Jean-Paul A.B.', family: 'de Wit' }, { given: 'Bo', family: 'Smit' }, { name: 'Test Group' }] };
const cited = () => {
  const p = Calc.create();
  p.title = 'Review & more';
  p.questions = [{ id: 'q', text: 'What <now>?' }, { id: 'r', text: 'Empty' }];
  p.papers = [paper('a', '10.5555/a', 'Traces of touch DNA and more'), paper('b', '10.5555/b', 'Something about glass fractures'), paper('c', '10.5555/c', 'Not at Crossref')];
  p.notes = ['a', 'a', 'b'].map((x, i) => ({ id: `n${i}`, paper: x, page: 2, quote: `quote ${i}`, comment: i ? '' : 'x < y\nz', colour: 'yellow', rects: [[0, i / 9, 1, 1]], source: 'here', questions: i === 1 ? [] : ['q'] }));
  Cite.apply(p.papers, [article, { ...article, DOI: '10.5555/b' }]);
  return p;
};
const text = (runs) => runs.map(([x, italic]) => (italic ? `*${x}*` : x)).join('');

test('details from Crossref: only for the right title, and what was typed here stays', () => {
  const p = cited(), [a, b, c] = p.papers;
  assert.deepEqual([a.found, a.author, a.year, a.title], ['ok', 'de Wit et al.', '2021', 'Traces of touch DNA & more: A test']);
  assert.deepEqual([b.found, b.author, b.year, c.found], ['other', 'Guess et al.', '1999', 'none']);
  assert.equal(text(Cite.apa(Cite.source(a), t)), 'de Wit, J.-P. A. B., Smit, B., & Test Group. (2021). Traces of touch DNA & more: A test. *Journal of Tests*, *2*(3), 11\u201314. https://doi.org/10.5555/a');
  assert.deepEqual(Calc.load(JSON.stringify(p)).papers.map((x) => [x.found, x.ref]), p.papers.map((x) => [x.found, x.ref]));
  a.author = 'Wit';
  assert.equal(text(Cite.apa(Cite.source(a), t)).slice(0, 12), 'Wit. (2021).');
  Cite.use(b, b.ref);
  assert.equal(b.author, 'de Wit et al.');
  assert.match(Cite.url(['10.1/a&b,c', '10.1/d']), /filter=doi:10\.1%2Fa%26b%2Cc,doi:10\.1%2Fd$/);
  assert.equal(Calc.tidyDoi(' https://doi.org/10.4103/0019\u20115545.1 '), '10.4103/0019-5545.1');
});

test('reference list: other kinds of sources, many authors, no author or year', () => {
  const s = (more) => ({ ...Cite.source({ ...paper('x', '', 'Title'), author: '', year: '' }), ...more }), who = { family: 'Bos', given: 'A' };
  assert.equal(text(Cite.apa(s({ type: 'chapter', authors: [who], editors: [{ family: 'Vos', given: 'C. D.' }, who], container: 'Book', page: '3-9', publisher: 'Pub', year: '2004' }), t)), 'Bos, A. (2004). Title. In C. D. Vos & A. Bos (Eds.), *Book* (pp. 3\u20139). Pub.');
  assert.equal(text(Cite.apa(s({ type: 'report', publisher: 'WHO' }), t)), '*Title.* (n.d.). WHO.');
  assert.match(text(Cite.apa(s({ authors: Array(22).fill(who), article: '7', container: 'J', volume: '1' }), t)), /^(Bos, A\., ){19}\u2026 Bos, A\. \(n\.d\.\)\. Title\. \*J\*, \*1\*, Article 7\.$/);
  assert.deepEqual(Cite.list([paper('x', '', 'B'), paper('y', '', 'A')]).map((x) => [x.paper.id, x.label]), [['y', 'Guess et al., 1999a'], ['x', 'Guess et al., 1999b']]);
});

test('Zotero file: papers, a note per question and collections', () => {
  const s = Cite.rdf(cited(), t), ids = new Set([...s.matchAll(/rdf:about="(.+?)"/g)].map((m) => m[1]));
  for (const [, id] of s.matchAll(/rdf:resource="(.+?)"/g)) assert.ok(ids.has(id), id);
  assert.equal([...s.matchAll(/<bib:Memo /g)].length, 3);
  assert.match(s, /&lt;blockquote&gt;&lt;p&gt;\u201cquote 0\u201d \(de Wit et al\., 2021, p\. 12\)&lt;\/p&gt;&lt;\/blockquote&gt;&lt;p&gt;x &amp;lt; y&lt;br&gt;z&lt;\/p&gt;/);
  assert.match(s, /<dc:title>Review &amp; more<\/dc:title>(<dcterms:hasPart[^>]+>){5}<\/z:Collection>/);
  assert.match(s, /<dc:title>1\. What &lt;now&gt;\?<\/dc:title>/);
  assert.doesNotMatch(s, /2\. Empty/);
});

test('Word file with Zotero citations', () => {
  const s = Buffer.from(Export.docx(cited(), t, true)).toString('utf8'), un = (x) => x.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const codes = [...s.matchAll(/<w:instrText[^>]*> ADDIN ZOTERO_ITEM CSL_CITATION (.+?) <\/w:instrText>/g)].map((m) => JSON.parse(un(m[1])));
  assert.equal(codes.length, 3);
  assert.deepEqual([codes[0].properties.plainCitation, codes[0].citationItems[0].locator], ['(de Wit et al., 2021, p. 12)', '12']);
  assert.deepEqual(codes[0].citationItems[0].itemData.author, [{ family: 'de Wit', given: 'Jean-Paul A.B.' }, { family: 'Smit', given: 'Bo' }, { literal: 'Test Group' }]);
  for (const type of ['begin', 'separate', 'end']) assert.equal([...s.matchAll(new RegExp(`fldCharType="${type}"`, 'g'))].length, 4, type);
  assert.match(s, /ZOTERO_PREF_1/);
  assert.doesNotMatch(Buffer.from(Export.docx(cited(), t)).toString('utf8'), /ZOTERO|fldChar/);
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
