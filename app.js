'use strict';
// The screen. kit.js supplies $, el, t, num, download, onFiles, seal, recall, remember and start. Calc does the work on the project.
let project = Calc.create();
let view = 'papers';      // 'papers', 'unsorted' or the id of a question
let message = null;       // function that gives the status text in the current language
let before = null;        // the project as it was before something was removed
let reading = null;       // { paper, doc, scale, now } while a paper is open
let fresh = true;         // draws the marker strokes once
const files = new Map();  // paper id -> File, for the PDFs opened since the page was loaded
const byId = (list, id) => list.find((x) => x.id === id);
const count = (n, one) => (n === 1 ? t(`${one}1`) : t(`${one}N`, { n: num(n) })); // notes1, notesN, papers1, papersN
const questionNumber = (id) => project.questions.findIndex((q) => q.id === id) + 1;
const say = (f) => { message = f; $('status').textContent = f ? f() : ''; $('undo').hidden = true; };

// ---------- keeping the project ----------
let timer = null;
function store() { clearTimeout(timer); timer = null; if (!remember('project', project)) say(() => t('full')); }
const changed = () => { timer ??= setTimeout(store, 400); };
addEventListener('pagehide', () => { if (timer) store(); });
addEventListener('storage', (e) => { if (e.key === `${TOOL.id}:project`) say(() => t('elsewhere')); });
function removing(act) {
  before = JSON.stringify(project);
  act();
  changed();
  render();
  say(() => t('removed'));
  $('undo').hidden = false;
}
$('undo').onclick = () => { project = Calc.load(before); if (view !== 'papers' && view !== 'unsorted' && !byId(project.questions, view)) view = 'papers'; say(null); changed(); render(); };

// ---------- drawing ----------
function render() { // called at the start and after a change of language
  const empty = !project.papers.length && !project.questions.length;
  $('start').hidden = !empty;
  $('work').hidden = empty;
  for (const b of ['word', 'excel', 'zotero', 'save', 'clear']) $(b).disabled = empty;
  $('title').hidden = empty;
  $('title').value = project.title;
  $('title').placeholder = $('title').ariaLabel = t('titleHint');
  $('ask').placeholder = t('askHint');
  $('how').replaceChildren(...TEXT[lang].how.map((x) => el('li', {}, x)));
  $('search').placeholder = $('search').ariaLabel = t('search');
  $('smaller').ariaLabel = t('smaller');
  $('larger').ariaLabel = t('larger');
  $('pages').ariaLabel = t('pagesLabel');
  if (message) $('status').textContent = message();
  if (reading) $('viewerTitle').textContent = Calc.label(reading.paper);
  if (!empty) { renderTabs(); renderSheet(); }
  renderDetails();
}
function renderTabs() {
  const tab = (id, no, text, total) => {
    const b = el('button', { type: 'button', title: text }, ...(no ? [el('span', { className: 'no' }, no)] : []), el('span', { className: no ? 'q' : '' }, text), ...(total === null ? [] : [el('span', { className: 'total' }, num(total))]));
    if (id === view) b.setAttribute('aria-current', 'page');
    b.onclick = () => { view = id; $('search').value = ''; renderTabs(); renderSheet(); $('sheet').scrollTop = 0; };
    return b;
  };
  const add = el('button', { type: 'button', id: 'addQuestion', title: t('addQuestion') }, el('span', { className: 'no' }, '+'), el('span', { className: 'q' }, t('addQuestion')));
  add.onclick = () => { const q = { id: Calc.id(), text: '' }; project.questions.push(q); view = q.id; changed(); render(); $('questionText').focus(); };
  const at = $('tabs').scrollTop;
  $('tabs').replaceChildren(tab('papers', '', t('papers'), project.papers.length), tab('unsorted', '', t('unsorted'), Calc.rows(project, null).length),
    ...project.questions.map((q, i) => tab(q.id, String(i + 1), q.text || t('question', { n: i + 1 }), Calc.rows(project, q.id).length)), add);
  $('tabs').scrollTop = at;
}
function renderSheet() {
  const q = byId(project.questions, view), n = questionNumber(view);
  $('heading').hidden = !!q;
  $('heading').textContent = q ? '' : t(view);
  $('questionText').hidden = $('removeQuestion').hidden = !q;
  $('rules').replaceChildren();
  $('searchRow').hidden = view === 'papers';
  if (view === 'papers') return renderPapers();
  if (q) { $('questionText').value = q.text; $('questionText').placeholder = t('question', { n }); $('questionText').ariaLabel = t('questionLabel', { n }); }
  else renderRules();
  renderNotes();
}
function renderRules() {
  const inUse = ['yellow', 'green', 'blue', 'pink', 'red', 'orange', 'purple', 'grey'].filter((c) => project.rules[c] || project.notes.some((n) => !n.gone && n.source === 'pdf' && n.colour === c));
  if (!inUse.length || !project.questions.length) return;
  $('rules').replaceChildren(el('p', {}, t('rulesText')), ...inUse.map((c) => {
    const pick = el('select', { ariaLabel: t('ruleFor', { colour: t('c_' + c) }) }, el('option', { value: '' }, t('rulePick')), ...project.questions.map((q, i) => el('option', { value: q.id }, `${i + 1}. ${q.text || t('question', { n: i + 1 })}`)));
    pick.value = project.rules[c] || '';
    pick.onchange = () => {
      const moved = Calc.setRule(project, c, pick.value), n = questionNumber(pick.value);
      changed();
      render();
      say(moved ? () => t('ruleDone', { notes: count(moved, 'notes'), n }) : null);
    };
    const swatch = el('span', { className: 'mark' }, t('c_' + c));
    swatch.dataset.c = c;
    return el('label', {}, swatch, pick);
  }));
}
function renderNotes() {
  const loose = view === 'unsorted', words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean), papers = new Map(project.papers.map((p) => [p.id, p]));
  const all = Calc.rows(project, loose ? null : view), shown = all.filter((n) => { const s = `${n.quote} ${n.comment} ${Calc.label(papers.get(n.paper))}`.toLowerCase(); return words.every((w) => s.includes(w)); });
  $('count').textContent = !all.length ? '' : words.length ? t('found', { n: num(shown.length) }) : t('count', { notes: count(all.length, 'notes'), papers: count(new Set(all.map((n) => n.paper)).size, 'papers') });
  if (!shown.length) return $('table').replaceChildren(el('p', { className: 'none' }, t(all.length ? 'noneSearch' : loose ? 'noneLoose' : 'noneQuestion')));
  const table = el('table', { className: `notes${fresh ? ' fresh' : ''}` }, el('thead', {}, el('tr', {}, ...['paper', 'quote', 'note', 'questions'].map((k) => el('th', { scope: 'col' }, t(k))), el('td'))),
    el('tbody', {}, ...shown.map((n) => noteRow(n, papers.get(n.paper)))));
  $('table').replaceChildren(table);
  fresh = false;
}
function noteRow(n, paper) {
  const vars = { paper: Calc.label(paper), n: Calc.pageOf(paper, n.page) };
  const page = el('button', { type: 'button', ariaLabel: t('openPage', vars) }, t('pageShort', vars));
  page.onclick = () => openPaper(paper, n.page, n);
  const quote = el('blockquote', { className: 'quote', role: 'textbox', ariaLabel: t('quoteFor', vars), contentEditable: 'plaintext-only', spellcheck: false });
  const mark = el('span', { className: 'mark' }, n.quote);
  mark.dataset.c = n.colour;
  if (n.quote) quote.append(mark); else if (n.empty) quote.append(el('span', { className: 'dim' }, t('noQuote')));
  quote.onfocus = () => { if (!n.quote) quote.textContent = ''; };
  quote.onblur = () => { const s = Calc.clean(quote.textContent); if (s !== n.quote) { n.quote = s; changed(); } quote.replaceWith(noteRow(n, paper).querySelector('.quote')); };
  quote.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); quote.blur(); } };
  const comment = el('textarea', { value: n.comment, rows: 2, ariaLabel: t('noteFor', vars) });
  comment.oninput = () => { n.comment = comment.value; changed(); };
  const picks = project.questions.map((q, i) => {
    const b = el('button', { type: 'button', title: q.text, ariaLabel: t('toQuestion', { n: i + 1, q: q.text }), ariaPressed: String(n.questions.includes(q.id)) }, String(i + 1));
    b.onclick = () => { // the row stays where it is until another tab is opened, so a second question can be chosen
      n.questions = n.questions.includes(q.id) ? n.questions.filter((x) => x !== q.id) : [...n.questions, q.id];
      b.ariaPressed = String(n.questions.includes(q.id));
      changed();
      renderTabs();
    };
    return b;
  });
  const remove = el('button', { type: 'button', title: t('remove'), ariaLabel: t('remove') }, '×');
  remove.onclick = () => { removing(() => { if (n.source === 'pdf') n.gone = true; else project.notes = project.notes.filter((x) => x !== n); }); strokes(); };
  const row = el('tr', {}, el('td', {}, el('div', { className: 'source' }, el('span', {}, vars.paper), page)), el('td', {}, quote), el('td', {}, comment), el('td', {}, el('div', { className: 'pick-q' }, ...picks)), el('td', {}, remove));
  row.dataset.note = n.id;
  return row;
}
function renderPapers() {
  $('count').textContent = project.papers.length ? t('papersText') : '';
  if (!project.papers.length) return $('table').replaceChildren(el('p', { className: 'none' }, t('nonePapers')));
  const field = (p, key, className) => {
    const input = el('input', { type: 'text', value: p[key], ariaLabel: t('field', { field: t(key === 'title' ? 'paperTitle' : key), paper: Calc.label(p) }) });
    if (key === 'first') input.inputMode = 'numeric';
    input.onchange = () => { p[key] = key === 'first' ? Math.max(1, parseInt(input.value, 10) || 1) : input.value.trim(); input.value = p[key]; changed(); if (reading) $('viewerTitle').textContent = Calc.label(reading.paper); };
    return el('td', { className }, input);
  };
  const total = (p, q) => project.notes.filter((n) => !n.gone && n.paper === p.id && n.questions.includes(q.id)).length;
  $('table').replaceChildren(el('table', { className: 'papers' },
    el('thead', {}, el('tr', {}, ...['author', 'year', 'paperTitle', 'first'].map((k) => el('th', { scope: 'col' }, t(k))), ...project.questions.map((q, i) => el('th', { scope: 'col', className: 'n', title: q.text, ariaLabel: t('toQuestion', { n: i + 1, q: q.text }) }, String(i + 1))), el('td'), el('td'))),
    el('tbody', {}, ...project.papers.map((p) => {
      const open = el('button', { type: 'button' }, t('read')), remove = el('button', { type: 'button', title: t('remove'), ariaLabel: `${t('remove')}: ${Calc.label(p)}` }, '×');
      open.onclick = () => openPaper(p, 1);
      remove.onclick = () => { if (reading?.paper === p) closePaper(); removing(() => { project.papers = project.papers.filter((x) => x !== p); project.notes = project.notes.filter((n) => n.paper !== p.id); }); };
      return el('tr', {}, field(p, 'author'), field(p, 'year', 'num'), field(p, 'title', 'wide'), field(p, 'first', 'num'), ...project.questions.map((q, i) => {
        const n = total(p, q), vars = { n: n || i + 1, q: i + 1, paper: Calc.label(p) };
        if (!n) return el('td', { className: 'n gap', title: t('gap', vars), ariaLabel: t('gap', vars) }, '0');
        const b = el('button', { type: 'button', ariaLabel: t('cell', vars) }, num(n));
        b.onclick = () => { view = q.id; renderTabs(); renderSheet(); };
        return el('td', { className: 'n' }, b);
      }), el('td', {}, open), el('td', {}, remove));
    }))));
}

// ---------- opening files ----------
let working = Promise.resolve();
const open = (list) => (working = working.then(() => openAll(list)));
async function openAll(list) {
  const lines = [], quiet = { noMarks: [], again: [] }, first = !project.papers.length, touched = new Set();
  let added = 0;
  const pdfs = list.filter((f) => !/\.json$/i.test(f.name));
  for (const f of list) if (!pdfs.includes(f)) {
    try { const p = Calc.load(await f.text()); closePaper(); project = p; files.clear(); view = 'papers'; lines.push(() => t('projectOpen')); } catch { lines.push(() => t('badProject', { name: f.name })); }
  }
  for (const [i, f] of pdfs.entries()) {
    say(() => t('busy', { n: i + 1, all: pdfs.length, name: f.name }));
    let doc = null;
    try {
      doc = await Reader.open(new Uint8Array(await f.arrayBuffer()));
      const { info, notes } = await Reader.read(doc, f.name), r = Calc.merge(project, info, notes);
      files.set(r.paper.id, f);
      added += r.added;
      if (r.added) touched.add(r.paper.id);
      const blank = notes.filter((n) => n.empty).length;
      if (!notes.length && r.isNew) quiet.noMarks.push(f.name);
      else if (!r.added && !r.isNew) quiet.again.push(f.name);
      if (blank && r.added) lines.push(() => t('noText', { name: f.name, n: num(blank) }));
    } catch (e) {
      console.warn(e);
      lines.push(() => t(e?.name === 'PasswordException' ? 'locked' : 'bad', { name: f.name }));
    }
    await doc?.loadingTask.destroy();
  }
  for (const [k, names] of Object.entries(quiet)) if (names.length > 2) lines.push(() => t(k, { name: count(names.length, 'papers') })); else for (const name of names) lines.push(() => t(k, { name }));
  if (added) { const n = touched.size; lines.unshift(() => t('added', { notes: count(added, 'notes'), papers: count(n, 'papers') })); fresh = true; }
  if (first && added && project.questions.length) view = Calc.rows(project, null).length ? 'unsorted' : project.questions[0].id;
  changed();
  render();
  say(() => lines.map((f) => f()).join('\n'));
}

// ---------- reading a paper ----------
let watcher = null;
function closePaper() {
  $('pop').hidden = true;
  if (!reading) return;
  watcher?.disconnect();
  reading.doc.loadingTask.destroy();
  reading = null;
  $('pages').replaceChildren();
  $('viewer').hidden = true;
  $('work').classList.remove('reading');
}
async function openPaper(paper, page, note) {
  if (reading?.paper !== paper) {
    const file = files.get(paper.id);
    if (!file) return say(() => t('needFile', { file: paper.file }));
    const doc = await Reader.open(new Uint8Array(await file.arrayBuffer()));
    closePaper();
    reading = { paper, doc, zoom: 1 };
    $('viewer').hidden = false;
    $('work').classList.add('reading');
    $('viewerTitle').textContent = Calc.label(paper);
    await layout();
  }
  reading.now = note?.id;
  strokes();
  const target = $('pages').children[page - 1], y = note?.rects[0] ? note.rects[0][1] * target.offsetHeight - 80 : 0;
  $('pages').scrollTo({ top: target.offsetTop + Math.max(0, y) });
}
async function layout() { // places empty pages; a page is drawn when it comes into view
  const mine = reading, { doc, zoom } = mine, { pdfjs } = await Reader.load();
  watcher?.disconnect();
  const sizes = [];
  for (let n = 1; n <= doc.numPages; n++) sizes.push((await doc.getPage(n)).getViewport({ scale: 1 }));
  if (reading !== mine) return;
  const width = Math.max(240, $('pages').clientWidth - 16) * zoom, widest = Math.max(...sizes.map((v) => v.width));
  $('pages').replaceChildren(...sizes.map((v, i) => {
    const scale = width / widest, box = el('div', { className: 'page' });
    box.dataset.page = i + 1;
    box.style.width = `${v.width * scale}px`;
    box.style.height = `${v.height * scale}px`;
    box.style.setProperty('--total-scale-factor', scale);
    return box;
  }));
  watcher = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) draw(s.target); else if (s.target.drawn) { s.target.drawn = false; s.target.replaceChildren(); } }, { root: $('pages'), rootMargin: '150% 0px' });
  for (const box of $('pages').children) watcher.observe(box);
  async function draw(box) {
    if (box.drawn) return;
    box.drawn = true;
    const page = await doc.getPage(+box.dataset.page), scale = width / widest, canvas = el('canvas'), layer = el('div', { className: 'textLayer' });
    const viewport = page.getViewport({ scale }), sharp = Math.min(devicePixelRatio || 1, Math.sqrt(16e6 / (viewport.width * viewport.height)));
    canvas.width = Math.round(viewport.width * sharp);
    canvas.height = Math.round(viewport.height * sharp);
    box.replaceChildren(canvas, layer);
    strokes(box);
    try {
      await Promise.all([
        page.render({ canvas, viewport: page.getViewport({ scale: scale * sharp }), annotationMode: pdfjs.AnnotationMode.ENABLE }).promise,
        new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport }).render(),
      ]);
      layer.append(el('div', { className: 'end' })); // while selecting, this keeps the selection from jumping when the pointer is between two lines
      layer.onpointerdown = () => layer.classList.add('selecting');
    } catch (e) { if (reading === mine) console.warn(e); }
  }
}
function strokes(only) { // what was highlighted here; highlights of the PDF itself are drawn by pdf.js
  if (!reading) return;
  for (const box of only ? [only] : $('pages').children) {
    box.querySelectorAll('.stroke').forEach((s) => s.remove());
    if (!box.drawn) continue;
    for (const n of project.notes) if (!n.gone && n.paper === reading.paper.id && n.page === +box.dataset.page && (n.source === 'here' || n.id === reading.now)) for (const [l, tp, r, b] of n.rects) {
      const s = el('div', { className: `stroke${n.id === reading.now ? ' now' : ''}` });
      Object.assign(s.style, { left: `${l * 100}%`, top: `${tp * 100}%`, width: `${(r - l) * 100}%`, height: `${(b - tp) * 100}%`, background: n.source === 'here' ? '' : 'none' });
      box.querySelector('.textLayer').before(s);
    }
  }
}
async function zoom(by) {
  const box = $('pages'), at = box.scrollTop / box.scrollHeight;
  reading.zoom = Math.min(4, Math.max(0.5, reading.zoom * by));
  await layout();
  box.scrollTop = at * box.scrollHeight;
}
function currentPage() {
  const top = $('pages').scrollTop + $('pages').clientHeight / 3;
  return [...$('pages').children].findLastIndex((p) => p.offsetTop <= top) + 1 || 1;
}
// Turns the selected text into { page, quote, rects }. Only the page where the selection starts counts.
function selected() {
  const s = getSelection();
  if (!reading || !s.rangeCount || s.isCollapsed) return null;
  const range = s.getRangeAt(0), from = range.startContainer.parentElement?.closest('.page') || range.startContainer.closest?.('.page');
  if (!from) return null;
  const part = range.cloneRange(), layer = from.querySelector('.textLayer');
  if (!layer) return null;
  if (!layer.contains(range.endContainer)) part.setEndAfter(layer.lastChild);
  const holder = el('div');
  holder.append(part.cloneContents());
  holder.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  const quote = Calc.clean(holder.textContent), box = from.getBoundingClientRect(), lines = [];
  if (!quote) return null;
  const spans = [...layer.querySelectorAll('span')].filter((x) => !x.classList.contains('markedContent') && x.textContent.trim() && part.intersectsNode(x));
  for (const x of spans) {
    const r = document.createRange();
    r.selectNodeContents(x);
    if (x.contains(part.startContainer)) r.setStart(part.startContainer, part.startOffset);
    if (x.contains(part.endContainer)) r.setEnd(part.endContainer, part.endOffset);
    const c = r.getBoundingClientRect();
    if (c.width < 1) continue;
    const z = [(c.left - box.left) / box.width, (c.top - box.top) / box.height, (c.right - box.left) / box.width, (c.bottom - box.top) / box.height], last = lines.at(-1);
    if (last && Math.abs(last[1] - z[1]) < 0.004 && z[0] >= last[0] && z[0] - last[2] < 0.03) { last[2] = Math.max(last[2], z[2]); last[3] = Math.max(last[3], z[3]); } else lines.push(z);
  }
  return { page: +from.dataset.page, quote, rects: lines.map((l) => l.map((v) => Math.round(v * 1e4) / 1e4)) };
}
function addNote(found, question) {
  const n = { id: Calc.id(), paper: reading.paper.id, comment: '', srcQuote: '', srcComment: '', colour: found.quote ? 'yellow' : 'none', source: 'here', empty: false, questions: question ? [question] : [], ...found };
  project.notes.push(n);
  changed();
  return n;
}
function popup() {
  const found = selected(), pop = $('pop');
  pop.hidden = !found;
  if (!found) return;
  const choice = (text, title, question) => {
    const b = el('button', { type: 'button', title }, text);
    b.onpointerdown = (e) => e.preventDefault(); // keeps the selection
    b.onclick = () => {
      addNote(found, question);
      getSelection().removeAllRanges();
      pop.hidden = true;
      render();
      strokes();
      const n = questionNumber(question);
      say(() => (question ? t('addedTo', { n }) : t('addedLoose')));
    };
    return b;
  };
  pop.replaceChildren(...(project.questions.length ? [el('span', {}, t('addTo'))] : []), ...project.questions.map((q, i) => choice(String(i + 1), q.text, q.id)), choice(t('loose'), '', null));
  const rects = getSelection().getRangeAt(0).getClientRects(), end = rects[rects.length - 1] || { left: 0, bottom: 0, top: 0 }, w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, end.left))}px`;
  pop.style.top = `${end.bottom + 10 + h < innerHeight ? end.bottom + 10 : Math.max(8, end.top - h - 10)}px`;
}

// ---------- buttons ----------
let settle = null;
document.addEventListener('selectionchange', () => { clearTimeout(settle); settle = setTimeout(popup, 250); });
addEventListener('pointerup', () => document.querySelectorAll('.selecting').forEach((x) => x.classList.remove('selecting')));
$('pages').addEventListener('scroll', () => { $('pop').hidden = true; }, { passive: true });
$('closeViewer').onclick = closePaper;
$('smaller').onclick = () => zoom(1 / 1.2);
$('larger').onclick = () => zoom(1.2);
$('pageNote').onclick = () => {
  const n = addNote({ page: currentPage(), quote: '', rects: [] }, byId(project.questions, view)?.id);
  if (view === 'papers') view = 'unsorted';
  $('search').value = '';
  render();
  if (innerWidth < 900) closePaper();
  const box = document.querySelector(`[data-note="${n.id}"] textarea`);
  box.scrollIntoView({ block: 'center' });
  box.focus();
};
$('search').oninput = renderNotes;
$('title').oninput = () => { project.title = $('title').value; changed(); };
$('questionText').oninput = () => { byId(project.questions, view).text = $('questionText').value.replace(/\n/g, ' '); changed(); renderTabs(); };
$('questionText').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('questionText').blur(); } };
$('removeQuestion').onclick = () => { const q = view; view = 'papers'; removing(() => Calc.removeQuestion(project, q)); };
const addQuestions = (text) => text.split('\n').map((x) => x.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean).forEach((x) => project.questions.push({ id: Calc.id(), text: x }));
$('begin').onclick = () => { addQuestions($('ask').value); if (!project.questions.length) return $('ask').focus(); changed(); render(); };
$('example').onclick = () => {
  project = Calc.create();
  project.title = t('exampleTitle');
  addQuestions(t('exampleQuestions'));
  return open(Example.map((x) => new File([Uint8Array.from(atob(x.pdf), (c) => c.charCodeAt(0))], x.name)));
};
const fileName = (ext) => `${(project.title.trim() || t('projectFile')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 80)}.${ext}`;
const saveProject = () => download(fileName('json'), JSON.stringify(project), 'application/json');
$('save').onclick = $('freshSave').onclick = saveProject;
$('word').onclick = () => download(fileName('docx'), Export.docx(project, t), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
$('excel').onclick = () => download(fileName('xlsx'), Export.xlsx(project, t), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

// ---------- sources and Zotero ----------
// Once a file is open the browser blocks internet (seal in kit.js). Looking up then needs a fresh page: the project is kept, the PDFs are not.
const sealed = () => document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').length > 1;
const wanted = () => project.papers.filter((p) => p.doi && !p.found);
let looking = null; // function that gives the text below the button
function renderDetails() {
  const n = wanted().length;
  $('lookup').textContent = t('lookup', { papers: count(n, 'papers') });
  $('lookup').hidden = $('lookupText').hidden = !n;
  $('lookup').disabled = $('sources').ariaBusy === 'true';
  $('lookupText').textContent = [t('lookupText'), ...(sealed() ? [t('lookupReload')] : [])].join(' ');
  $('lookupState').textContent = looking ? looking() : '';
  $('details').replaceChildren(...[...project.papers].sort((a, b) => (a.found === 'ok') - (b.found === 'ok')).map((p) => { // what needs attention first
    const doi = el('input', { type: 'text', value: p.doi, placeholder: 'DOI', spellcheck: false, ariaLabel: t('field', { field: 'DOI', paper: Calc.label(p) }) });
    doi.onchange = () => {
      const s = Calc.tidyDoi(doi.value);
      if (s === p.doi) return;
      p.doi = s;
      delete p.ref;
      delete p.found;
      changed();
      renderDetails();
    };
    const state = p.found === 'ok' ? t(Cite.source(p).complete ? 'd_ok' : 'd_own') : p.found === 'none' ? t('d_none') : p.found === 'other' ? t('d_other', { title: p.ref.title }) : t(p.doi ? 'd_new' : 'd_noDoi');
    const pick = el('button', { type: 'button' }, t('useAnyway'));
    pick.onclick = () => { Cite.use(p, p.ref); changed(); render(); };
    return el('div', { className: 'paper' }, el('strong', {}, Calc.label(p)), doi, el('span', {}, state, ...(p.found === 'other' ? [pick] : [])));
  }));
}
async function ask(papers) { // Crossref often answers 'too many requests', and then without the header that lets a page read that answer
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(Cite.url(papers.map((p) => p.doi)), { referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (r.ok) return (await r.json()).message.items;
      if (r.status !== 429 && r.status < 500) throw Object.assign(new Error(`Crossref ${r.status}`), { final: true });
    } catch (e) { if (e.final) throw e; }
    if (i > 7) throw new Error('Crossref');
    await new Promise((done) => setTimeout(done, 1000 + i * 500));
  }
}
async function lookup() {
  const list = wanted();
  $('sources').ariaBusy = 'true';
  looking = () => t('lookupBusy');
  renderDetails();
  let failed = false;
  for (let i = 0; i < list.length && !failed; i += 20) {
    const part = list.slice(i, i + 20);
    try { Cite.apply(part, await ask(part)); changed(); } catch (e) { console.warn(e); failed = true; }
  }
  $('sources').ariaBusy = 'false';
  const ok = list.filter((p) => p.found === 'ok').length;
  looking = () => t(failed ? 'lookupFail' : 'lookupDone', { n: num(ok), papers: count(list.length, 'papers') });
  render();
}
$('zotero').onclick = () => { looking = null; renderDetails(); $('sources').showModal(); };
$('lookup').onclick = () => {
  if (!sealed()) return lookup();
  clearTimeout(timer);
  timer = null;
  if (!remember('project', project)) { looking = () => t('full'); return renderDetails(); }
  try { sessionStorage.setItem(`${TOOL.id}:lookup`, '1'); } catch { /* then the button has to be used once more */ }
  location.reload();
};
$('rdf').onclick = () => download(fileName('rdf'), Cite.rdf(project, t), 'application/rdf+xml');
$('live').onclick = () => download(`${fileName('docx').slice(0, -5)} (Zotero).docx`, Export.docx(project, t, true), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
onFiles((list) => { addQuestions($('ask').value); $('ask').value = ''; return open(list); });
{
  const kept = recall('project');
  if (kept) try { project = Calc.load(JSON.stringify(kept)); view = Calc.rows(project, null).length ? 'unsorted' : project.questions[0]?.id || 'papers'; } catch { /* from a newer version: start empty */ }
}
start();
try {
  if (sessionStorage.getItem(`${TOOL.id}:lookup`)) { sessionStorage.removeItem(`${TOOL.id}:lookup`); $('sources').showModal(); lookup(); }
} catch { /* no storage */ }
// The kit's Clear only loads the page again. Here the project is kept between visits, so starting over asks first.
$('clear').onclick = () => $('fresh').showModal();
$('freshGo').onclick = () => { clearTimeout(timer); timer = null; remember('project', null); location.reload(); };
