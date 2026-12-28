// Makes the finished program in dist/: one file that opens with a double click.
// The content security policy makes the browser refuse every connection except to its own updates and the addresses in tool.js.
// Differs from the starter kit: Crossref is an allowed address but not in tool.js, because the tool still blocks internet once a file is open; pdf.js goes in compressed (#pack), fonts go in as data, and pdf.js may run its worker and its image decoders.
const fs = require('node:fs');
const { gzipSync } = require('node:zlib');
const TOOL = require('./tool.js');
const hosts = [`https://raw.githubusercontent.com/svgbml/${TOOL.id}/program/`, 'https://api.crossref.org/works', ...TOOL.connect]; // updates, and details of papers when that button is used
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src ${hosts.join(' ')}; form-action 'none'; base-uri 'none'">`;
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');
const pdfjs = `${__dirname}/vendor/pdfjs`;
const pack = Object.fromEntries(fs.readdirSync(pdfjs, { recursive: true }).map((f) => f.replaceAll('\\', '/')).sort()
  .filter((f) => /\.(mjs|bcmap|pfb|ttf|wasm)$/.test(f)).map((f) => [f, gzipSync(fs.readFileSync(`${pdfjs}/${f}`), { level: 9 }).toString('base64')]));
const html = read('index.html').replace('<!-- CSP -->', () => csp)
  .replace('<!-- PACK -->', () => `<!-- pdf.js, Copyright Mozilla Foundation, Apache License 2.0: https://github.com/mozilla/pdf.js -->\n<script type="application/json" id="pack">${JSON.stringify(pack)}</script>`)
  .replace(/<link rel="stylesheet" href="(.+?)">/g, (_, f) => `<style>\n${read(f).replace(/url\((vendor\/.+?)\)/g, (_, u) => `url(data:font/woff2;base64,${fs.readFileSync(`${__dirname}/${u}`, 'base64')})`)}</style>`)
  .replace(/<script src="(.+?)"><\/script>/g, (_, f) => `<script>\n${read(f)}</script>`);
// The licences of fonts and libraries ask that their text travels along, so it goes in at the end as a comment.
const licences = fs.readdirSync(__dirname, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => /licen[cs]e[^/]*$/i.test(f) && f !== 'LICENSE' && !/^(\.git|node_modules|dist|shots)\//.test(f)).sort()
  .map((f) => `<!-- ${f}\n${read(f).replaceAll('--' + '>', '-- >')}\n-->\n`).join('');
fs.mkdirSync(`${__dirname}/dist`, { recursive: true });
fs.writeFileSync(`${__dirname}/dist/${TOOL.file}`, html + licences);
console.log(`dist/${TOOL.file}  ${(html.length / 1024).toFixed(0)} kB`);
