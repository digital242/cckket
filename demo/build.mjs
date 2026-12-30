// node demo/build.mjs OUT_DIR: the phone app with an in-browser stand-in for the server. For showing the design only.
import { cpSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname, out = process.argv[2]; if (!out) throw new Error('Give an output folder.');
mkdirSync(out, { recursive: true }); cpSync(root + 'public', out, { recursive: true });
const labels = readFileSync(root + 'server/players.js', 'utf8').match(/export const (STATUS = \{.*?\};)/)[1];
const exportsJs = readFileSync(root + 'server/exports.js', 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, '');
const shim = `const Buffer = { from: (x, a, b) => typeof x === 'string' ? (a === 'latin1' ? Uint8Array.from(x, (c) => c.charCodeAt(0)) : new TextEncoder().encode(x)) : x instanceof ArrayBuffer ? new Uint8Array(x, a, b) : new Uint8Array(x), concat: (l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; } };`;
writeFileSync(out + '/js/demo-api.js', `window.DEMO_EXPORTS = (() => {\nconst FEE = 350, ${labels}\n${shim}\n${exportsJs}\nreturn { zip, toCsv, toXlsx, toPdf, exportRows };\n})();\n${readFileSync(root + 'demo/demo-api.js', 'utf8')}`);
const html = readFileSync(out + '/index.html', 'utf8').replace('<script src="js/main.js">', '<script src="js/demo-api.js"></script>\n<script src="js/main.js">').replace('<meta name="theme-color"', '<meta name="robots" content="noindex">\n<meta name="theme-color"');
writeFileSync(out + '/index.html', html);
writeFileSync(out + '/_headers', `/*\n  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: same-origin\n  X-Robots-Tag: noindex\n  Cache-Control: no-cache\n`);
