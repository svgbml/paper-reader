'use strict';
// Opens PDFs with pdf.js (vendor/pdfjs). In the finished program the files of pdf.js sit compressed in #pack and are unpacked when first needed.
const Reader = (() => {
  let lib = null;
  async function start() {
    const pack = JSON.parse(document.getElementById('pack').textContent);
    const file = async (name) => {
      if (!pack[name]) throw new Error(`missing ${name}`);
      const raw = Uint8Array.from(atob(pack[name]), (c) => c.charCodeAt(0));
      return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    };
    const code = async (name) => URL.createObjectURL(new Blob([await file(name)], { type: 'text/javascript' }));
    const pdfjs = await import(await code('pdf.min.mjs'));
    pdfjs.GlobalWorkerOptions.workerSrc = await code('pdf.worker.min.mjs');
    const folder = { cMapUrl: 'cmaps/', standardFontDataUrl: 'standard_fonts/', wasmUrl: 'wasm/' };
    class Files { fetch({ kind, filename }) { return file(folder[kind] + filename); } }
    return { pdfjs, options: { BinaryDataFactory: Files, useWorkerFetch: false, useSystemFonts: false, cMapUrl: 'x/', cMapPacked: true, standardFontDataUrl: 'x/', wasmUrl: 'x/', isEvalSupported: false, enableXfa: false } };
  }
  const load = () => (lib ??= start());

  async function open(bytes) {
    const { pdfjs, options } = await load();
    return pdfjs.getDocument({ ...options, data: bytes, verbosity: 0 }).promise;
  }
  // Lines of text with their font size, in the order of the PDF.
  function linesOf({ items }) {
    const lines = [];
    let line = null;
    for (const i of items) {
      if (i.str) {
        const size = Math.hypot(i.transform[2], i.transform[3]) || i.height;
        if (!line) lines.push(line = { text: '', size: 0, y: i.transform[5] });
        line.text += i.str;
        if (i.str.trim()) line.size = Math.max(line.size, size);
      }
      if (i.hasEOL) line = null;
    }
    return lines.filter((l) => l.text.trim());
  }
  // Everything the table needs from one PDF.
  async function read(doc, file) {
    const annots = [], lines = [], texts = [], edges = []; // edges: the numbers in the top and bottom margin per page
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), { width, height, transform: [a, b, c, d, e, f] } = page.getViewport({ scale: 1 });
      for (const x of await page.getAnnotations()) {
        if (x.subtype === 'Link' || x.subtype === 'Widget') continue;
        const q = x.quadPoints?.length ? Array.from({ length: x.quadPoints.length / 8 }, (_, i) => { const s = x.quadPoints.slice(i * 8, i * 8 + 8); return [0, 2, 4, 6].map((k) => [s[k], s[k + 1]]); }) : [[[x.rect[0], x.rect[1]], [x.rect[2], x.rect[3]]]];
        const rects = q.map((points) => {
          const p = points.map(([u, v]) => [(a * u + c * v + e) / width, (b * u + d * v + f) / height]), xs = p.map((z) => z[0]), ys = p.map((z) => z[1]);
          return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((z) => Math.round(z * 1e4) / 1e4);
        });
        const rich = (node) => (node ? (node.value || '') + (node.children || []).map(rich).join('') : '');
        annots.push({ id: x.id, page: n, type: x.subtype, quote: x.overlaidText || '', comment: x.contentsObj?.str || rich(x.richText?.html), rgb: x.color ? [...x.color] : null, replyTo: x.inReplyTo, rects });
      }
      if (n < 9) {
        const content = await page.getTextContent(), l = linesOf(content), [, low, , high] = page.view;
        edges.push(content.items.filter((z) => z.str && (z.transform[5] - low < (high - low) * 0.1 || high - z.transform[5] < (high - low) * 0.1)).map((z) => z.str).join(' ').match(/\b\d{1,6}\b/g)?.map(Number) || []);
        if (n === 1) lines.push(...l);
        if (n < 3) texts.push(l.map((z) => z.text).join('\n'));
      }
      page.cleanup();
    }
    const { info = {}, metadata } = await doc.getMetadata().catch(() => ({}));
    const xmp = (k) => metadata?.get(k), creators = xmp('dc:creator');
    const g = Calc.guess({ title: xmp('dc:title') || info.Title, authors: creators?.length ? creators : info.Author, doi: [xmp('prism:doi'), xmp('dc:identifier'), info.doi, info.Subject].filter((z) => typeof z === 'string').join(' '), created: info.CreationDate }, lines, texts.join('\n'));
    const labels = await doc.getPageLabels().catch(() => null), first = labels && /^\d+$/.test(labels[0]) && +labels[0] > 1 && labels.every((z, i) => +z === +labels[0] + i) ? +labels[0] : Calc.firstPage(edges);
    return { info: { ...g, first, pages: doc.numPages, file, fingerprint: doc.fingerprints[0] || '' }, notes: Calc.toNotes(annots) };
  }
  return { load, open, read, linesOf };
})();
if (typeof module !== 'undefined') globalThis.Reader = Reader;
