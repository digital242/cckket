/* Excel, CSV, PDF and ZIP files, written without extra packages. */
import { FEE } from './config.js';
import { STATUS } from './players.js';

/* Routine export fields. Aadhaar numbers and photos are deliberately absent. */
const PAY = { none: 'Not paid', pending: 'Pending', failed: 'Failed', paid: 'Paid' }, KYC = { none: 'Not started', pending: 'Not finished', failed: 'Failed', verified: 'Verified' };
const EXPORT_COLS = [
  ['Player ID', (r) => r.code, 62], ['Full name', (r) => r.name, 82], ['Date of birth', (r) => r.dob || '', 54],
  ['Contact', (r) => r.contact, 50], ['Email', (r) => r.email || '', 86], ['Category', (r) => r.category, 52],
  ['Registered', (r) => istDay(r.created), 48], ['Payment', (r) => PAY[r.pay_status], 38],
  ['Amount (INR)', (r) => (r.pay_status === 'paid' ? FEE : ''), 48], ['Txn reference', (r) => r.pay_ref || '', 66],
  ['Verification', (r) => KYC[r.kyc_status], 50], ['Application status', (r) => STATUS[r.status], 100],
];
export const istDay = (t) => new Date(+t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const exportRows = (list) => [EXPORT_COLS.map((c) => c[0]), ...list.map((r) => EXPORT_COLS.map((c) => c[1](r)))];

export function toCsv(rows) {
  const cell = (v) => {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // stop spreadsheet apps running typed-in formulas
    return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return Buffer.from('\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
}

const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zip(files) { // [name, string | Uint8Array], stored without compression
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0, centralSize = 0;
  for (const [name, content] of files) {
    const n = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content;
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, 0], [6, 0], [8, 0x21]].forEach(([o, v]) => common.setUint16(o, v, true));
    common.setUint32(10, crc32(data), true); common.setUint32(14, data.length, true); common.setUint32(18, data.length, true);
    common.setUint16(22, n.length, true);
    parts.push(new Uint8Array([80, 75, 3, 4]), common.buffer, n, data);
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, offset, true);
    central.push(new Uint8Array([80, 75, 1, 2, 20, 0]), common.buffer, tail.buffer, n);
    offset += 30 + n.length + data.length; centralSize += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return Buffer.concat([...parts, ...central, end].map((x) => (x.buffer ? Buffer.from(x.buffer, x.byteOffset, x.byteLength) : Buffer.from(x))));
}

export function toXlsx(rows) {
  const x = (v) => String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cell = (v, c, r) => { const at = String.fromCharCode(65 + c) + (r + 1); return typeof v === 'number' ? `<c r="${at}"><v>${v}</v></c>` : `<c r="${at}" t="inlineStr"><is><t>${x(v)}</t></is></c>`; };
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/', R = M + 'officeDocument/2006/relationships';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${M}spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="Players" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${M}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${EXPORT_COLS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.round(c[2] / 3.8)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => cell(v, ci, ri)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ]);
}

export function toPdf(rows, title) { // A4 landscape table in Helvetica
  const clean = (s) => String(s).replace(/[‘’]/g, "'").replace(/₹/g, 'Rs ').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
  const lit = (s) => '(' + s.replace(/[\\()]/g, '\\$&') + ')';
  const fit = (s, w) => { s = clean(s); const max = Math.floor(w / 3.45); return s.length > max ? s.slice(0, max - 2) + '..' : s; };
  const perPage = 32, body = rows.slice(1), pages = Math.max(1, Math.ceil(body.length / perPage));
  const text = (x, y, s, font = 'F1', size = 6.6, col = '0.04 0.09 0.19') => `BT ${col} rg /${font} ${size} Tf ${x} ${y} Td ${lit(s)} Tj ET\n`;
  const line = (r, y, font, col) => { let x = 30; return r.map((v, i) => { const w = EXPORT_COLS[i][2], out = text(x, y, fit(v, w - 4), font, 6.6, col); x += w + 4; return out; }).join(''); };
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>'];
  const kids = [];
  for (let i = 0; i < pages; i++) {
    let s = text(30, 556, 'Kalaniketan Cricket Club', 'F2', 15) + text(30, 541, clean(title), 'F1', 8.5) + text(752, 24, `Page ${i + 1} of ${pages}`, 'F1', 8);
    s += '0.067 0.275 0.706 rg 24 518 794 15 re f\n' + line(rows[0], 523, 'F2', '1 1 1');
    body.slice(i * perPage, (i + 1) * perPage).forEach((r, k) => { const y = 507 - k * 14.6; s += line(r, y, 'F1') + `0.85 0.89 0.95 RG 0.5 w 24 ${y - 4.6} m 818 ${y - 4.6} l S\n`; });
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${objs.length + 2} 0 R>>`);
    kids.push(`${objs.length} 0 R`);
    objs.push(`<</Length ${s.length}>>\nstream\n${s}endstream`);
  }
  objs[1] = `<</Type/Pages/Kids[${kids.join(' ')}]/Count ${pages}>>`;
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

