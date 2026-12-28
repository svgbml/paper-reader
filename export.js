'use strict';
// Writes the tables as a Word document or an Excel workbook. Both are zip files with XML inside.
const Export = (() => {
  // Characters that XML does not allow would make Word refuse the file.
  const esc = (s) => String(s ?? '').replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc32 = (b) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) { // stored, without compression
    const enc = new TextEncoder(), parts = [], dir = [];
    let at = 0;
    for (const [name, text] of Object.entries(files)) {
      const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
      const l = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      l.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true);
      for (const [v, o] of [[l, 4], [c, 6]]) { // version, UTF-8 names, date 1-1-2000, checksum, sizes, length of the name
        v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x2821, true);
        v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true);
      }
      c.setUint16(4, 20, true); c.setUint32(42, at, true);
      parts.push(new Uint8Array(l.buffer), n, data); dir.push(new Uint8Array(c.buffer), n);
      at += 30 + n.length + data.length;
    }
    const size = dir.reduce((s, b) => s + b.length, 0), e = new DataView(new ArrayBuffer(22)), count = dir.length / 2;
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, count, true); e.setUint16(10, count, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    const out = new Uint8Array(at + size + 22);
    let o = 0;
    for (const b of [...parts, ...dir, new Uint8Array(e.buffer)]) { out.set(b, o); o += b.length; }
    return out;
  }
  // The same content for both: [{ name, title, rows: [[source, page, quote, note], ...] }] per question, and the papers.
  function sections(p, t) {
    const papers = new Map(p.papers.map((x) => [x.id, x]));
    const table = (q) => Calc.rows(p, q).map((n) => { const x = papers.get(n.paper); return [Calc.label(x), Calc.pageOf(x, n.page), n.quote, n.comment]; });
    const list = p.questions.map((q, i) => ({ name: t('sheet', { n: i + 1 }), title: `${i + 1}. ${q.text || t('question', { n: i + 1 })}`, rows: table(q.id) }));
    const loose = table(null);
    if (loose.length) list.push({ name: t('unsorted'), title: t('unsorted'), rows: loose });
    return list;
  }

  // zotero: every source becomes a citation of the Zotero plug-in for Word, and so does the reference list
  function docx(p, t, zotero = false) {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const run = (s) => String(s ?? '').split('\n').map((x) => `<w:r><w:t xml:space="preserve">${esc(x)}</w:t></w:r>`).join('<w:r><w:br/></w:r>');
    const para = (s, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${s?.xml ?? run(s)}</w:p>`; // text, or { xml } with finished runs
    const char = (type) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`, code = (s) => `${char('begin')}<w:r><w:instrText xml:space="preserve">${esc(s)}</w:instrText></w:r>${char('separate')}`;
    const table = (widths, head, rows) => {
      const row = (cells, style) => `<w:tr><w:trPr><w:cantSplit/>${style ? '<w:tblHeader/>' : ''}</w:trPr>${cells.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/></w:tcPr>${para(c, style || 'Cell')}</w:tc>`).join('')}</w:tr>`;
      return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${widths.reduce((a, b) => a + b)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${row(head, 'CellHead')}${rows.map((r) => row(r)).join('')}</w:tbl>`;
    };
    const body = [para(p.title || t('untitled'), 'Title')], sources = Cite.list(p.papers), of = new Map(sources.map((x) => [x.paper.id, x]));
    let cites = 0;
    const cite = (n) => { const { paper, label } = of.get(n.paper), at = Calc.pageOf(paper, n.page), text = `(${label}, ${t('pageShort', { n: at })})`; return { xml: `${code(Cite.field(paper, at, text, `PR${++cites}`))}${run(text)}${char('end')}` }; };
    const tables = [...p.questions.map((q, i) => [`${i + 1}. ${q.text || t('question', { n: i + 1 })}`, Calc.rows(p, q.id)]), [t('unsorted'), Calc.rows(p, null)]].filter(([, notes], i) => i < p.questions.length || notes.length);
    for (const [title, notes] of tables) body.push(para(title, 'Heading1'), !notes.length ? para(t('none')) : zotero ? table([6600, 3000, 4400], ['quote', 'paper', 'note'].map((k) => t(k)), notes.map((n) => [n.quote, cite(n), n.comment]))
      : table([2300, 900, 6400, 4400], ['paper', 'page', 'quote', 'note'].map((k) => t(k)), notes.map((n) => { const { paper, label } = of.get(n.paper); return [label, Calc.pageOf(paper, n.page), n.quote, n.comment]; })));
    // Zotero only lists what is cited; the plain list has every paper.
    const used = new Set(tables.flatMap(([, notes]) => notes.map((n) => n.paper))), listed = zotero ? sources.filter((x) => used.has(x.paper.id)) : sources;
    const lines = listed.map(({ s, suffix }) => Cite.apa(s, t, suffix).map(([x, italic]) => `<w:r>${italic ? '<w:rPr><w:i/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(x)}</w:t></w:r>`).join(''));
    if (lines.length) body.push(para(t('references'), 'Heading1'), ...(listed.some((x) => !x.s.complete) ? [para(t('refsIncomplete'))] : []),
      ...lines.map((x, i) => para({ xml: `${zotero && !i ? code(Cite.LIST) : ''}${x}${zotero && i === lines.length - 1 ? char('end') : ''}` }, 'Bibliography')));
    const custom = zotero ? Cite.prefs(t('locale')).match(/[^]{1,250}/g) : null;
    const style = (id, name, ppr, rpr, base = 'Normal') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${base}"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    const side = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="A6A6B8"/>`).join('');
    return zip({
      '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${custom ? '<Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/>' : ''}</Types>`,
      ...(custom ? { 'docProps/custom.xml': `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">${custom.map((s, i) => `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="${i + 2}" name="ZOTERO_PREF_${i + 1}"><vt:lpwstr>${esc(s)}</vt:lpwstr></property>`).join('')}</Properties>` } : {}),
      '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>${custom ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/>' : ''}</Relationships>`,
      'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      'word/styles.xml': `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="${t('locale')}"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Title', 'Title', '<w:spacing w:after="200"/>', '<w:b/><w:sz w:val="40"/>')}${style('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="28"/>')}${style('Cell', 'Cell', '<w:spacing w:before="40" w:after="40"/>', '<w:sz w:val="20"/>')}${style('CellHead', 'Cell head', '<w:keepNext/>', '<w:b/>', 'Cell')}${style('Bibliography', 'Bibliography', '<w:spacing w:after="120"/><w:ind w:left="720" w:hanging="720"/>', '')}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${side}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
      'word/document.xml': `${HEAD}<w:document ${W}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1134" w:right="1418" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    });
  }

  function xlsx(p, t) {
    const ref = (c, r) => `${String.fromCharCode(65 + Math.floor(c / 26) - 1).replace('@', '')}${String.fromCharCode(65 + (c % 26))}${r}`;
    const cell = (v, c, r, s) => (typeof v === 'number' ? `<c r="${ref(c, r)}" s="${s}"><v>${v}</v></c>` : v ? `<c r="${ref(c, r)}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32767))}</t></is></c>` : '');
    // lines: [style, cells]; styles: 0 plain, 1 wrapped, 2 bold
    const sheet = (widths, lines, freeze) => `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${lines.map(([s, cells], i) => `<row r="${i + 1}">${cells.map((v, c) => cell(v, c, i + 1, s)).join('')}</row>`).join('')}</sheetData></worksheet>`;
    const sheets = sections(p, t).map((s) => [s.name, sheet([24, 9, 80, 50], [[2, [s.title]], [2, ['paper', 'page', 'quote', 'note'].map((k) => t(k))], ...s.rows.map((r) => [1, r])], 2)]);
    const count = (x, q) => p.notes.filter((n) => !n.gone && n.paper === x.id && n.questions.includes(q.id)).length;
    sheets.push([t('papers'), sheet([24, 60, 32, ...p.questions.map(() => 11)], [[2, [t('paper'), t('paperTitle'), 'DOI', ...p.questions.map((_, i) => t('sheet', { n: i + 1 }))]], ...p.papers.map((x) => [1, [Calc.label(x), x.title, x.doi, ...p.questions.map((q) => count(x, q))]])], 1)]);
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', SS = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    return zip({
      '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SS}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${SS}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${SS}.worksheet+xml"/>`).join('')}</Types>`,
      '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
      'xl/workbook.xml': `${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${sheets.map(([name], i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
      'xl/styles.xml': `${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
      ...Object.fromEntries(sheets.map(([, xml], i) => [`xl/worksheets/sheet${i + 1}.xml`, xml])),
    });
  }
  return { docx, xlsx, zip, esc };
})();
if (typeof module !== 'undefined') globalThis.Export = Export;
