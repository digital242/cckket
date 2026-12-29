// node tools/bundle.mjs  ->  dist/kalaniketan-cricket-club.html, the whole app in one file you can send to a phone.
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../', import.meta.url), file = (p) => new URL(p, root);
const mime = { png: 'image/png', woff2: 'font/woff2' };
const inline = (s) => s.replace(/(?:\.\.\/)?(assets\/[\w-]+\.(png|woff2))/g, (_, p, ext) => `data:${mime[ext]};base64,${read(file(p)).toString('base64')}`);
let html = read(file('index.html'), 'utf8').replace(/^<link rel="(manifest|icon|apple-touch-icon)".*\n/gm, '');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/, (_, p) => `<style>${inline(read(file(p), 'utf8'))}</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, p) => `<script>${inline(read(file(p), 'utf8'))}</script>`);
mkdirSync(file('dist'), { recursive: true });
writeFileSync(file('dist/kalaniketan-cricket-club.html'), html);
