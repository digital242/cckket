/* File downloads: CSV, XLSX, PDF, photo ZIP and receipt image, all made on the phone. */
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/* Routine export fields. Aadhaar numbers and photos are deliberately absent. */
const EXPORT_COLS = [
  ['Player ID', (p) => p.id, 62], ['Full name', (p) => p.name, 82], ['Date of birth', (p) => p.dob, 54],
  ['Contact', (p) => p.contact, 50], ['Email', (p) => p.email, 86], ['Category', (p) => p.category, 52],
  ['Registered', (p) => localDay(p.created), 48], ['Payment', (p) => PAY[p.pay.status][0], 38],
  ['Amount (INR)', (p) => (p.pay.status === 'paid' ? FEE : ''), 48], ['Txn reference', (p) => p.pay.ref || '', 66],
  ['Verification', (p) => KYC[p.kyc.status][0], 50], ['Application status', (p) => STATUS[statusOf(p)][0], 100],
];
const exportRows = (players) => [EXPORT_COLS.map((c) => c[0]), ...players.map((p) => EXPORT_COLS.map((c) => c[1](p)))];

function toCsv(rows) {
  const cell = (v) => {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // stop spreadsheet apps running typed-in formulas
    return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
}

const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zip(files, type = 'application/zip') { // [name, string | Uint8Array], stored without compression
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
  return new Blob([...parts, ...central, end.buffer], { type });
}

function toXlsx(rows) {
  const x = (v) => String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cell = (v, c, r) => { const at = String.fromCharCode(65 + c) + (r + 1); return typeof v === 'number' ? `<c r="${at}"><v>${v}</v></c>` : `<c r="${at}" t="inlineStr"><is><t>${x(v)}</t></is></c>`; };
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/', R = M + 'officeDocument/2006/relationships';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${M}spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="Players" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', `${head}<worksheet xmlns="${M}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${EXPORT_COLS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.round(c[2] / 3.8)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => cell(v, ci, ri)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

function toPdf(rows, title) { // A4 landscape table in Helvetica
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
  return new Blob([Uint8Array.from(out, (c) => c.charCodeAt(0))], { type: 'application/pdf' });
}

function photoZip(players) {
  return zip(players.filter((p) => p.photo).map((p) => {
    const [head, body] = [p.photo.slice(0, p.photo.indexOf(',')), p.photo.slice(p.photo.indexOf(',') + 1)];
    return head.includes('base64') ? [p.id + '.jpg', Uint8Array.from(atob(body), (c) => c.charCodeAt(0))] : [p.id + '.svg', decodeURIComponent(body)];
  }));
}

/* Shrink to a 4:5 portrait so uploads stay quick on mobile data. */
async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    if (Math.min(img.naturalWidth, img.naturalHeight) < 240) throw new Error('small');
    const w = Math.min(img.naturalWidth, img.naturalHeight * 0.8), h = w * 1.25;
    const c = document.createElement('canvas'); c.width = 480; c.height = 600;
    c.getContext('2d').drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) * 0.35, w, h, 0, 0, 480, 600);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

const receiptLines = (p) => [['Receipt for', p.name], ['Player ID', p.id], ['Category', p.category], ['Paid on', fmtTime(p.pay.at)], ['Paid by', 'UPI'], ['Transaction reference', p.pay.ref]];
async function receiptImage(p) {
  await Promise.all(['800 60px "Anek Latin"', '500 40px "Anek Latin"'].map((f) => document.fonts.load(f, 'A₹'))).catch(() => {});
  const draw = (logo) => {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1360;
    const g = c.getContext('2d');
    const t = (s, x, y, font, col, align = 'left') => { g.font = font + ' "Anek Latin", sans-serif'; g.fillStyle = col; g.textAlign = align; g.fillText(s, x, y, 940); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1080, 1360);
    g.fillStyle = '#1146B4'; g.fillRect(0, 0, 1080, 290);
    if (logo) g.drawImage(logo, 70, 64, 128, 161);
    t('Kalaniketan Cricket Club', logo ? 236 : 70, 145, '800 62px', '#fff');
    t('Registration fee receipt', logo ? 236 : 70, 205, '500 40px', '#D5E1F5');
    t(`₹${FEE}.00`, 70, 450, '800 130px', '#0A1730'); t('Paid', 1010, 440, '700 60px', '#1B7F4B', 'right');
    receiptLines(p).forEach(([k, v], i) => { const y = 575 + i * 108; g.fillStyle = '#D3DDED'; g.fillRect(70, y - 62, 940, 2); t(k, 70, y + 6, '500 36px', '#4A5A78'); t(v, 1010, y + 6, '700 40px', '#0A1730', 'right'); });
    t('Sample from the test version. No money was paid.', 70, 1270, '500 32px', '#4A5A78');
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/png'));
  };
  const logo = new Image(); logo.src = 'assets/logo.png';
  try { await logo.decode(); return await draw(logo); } catch { return draw(null); } // opened straight from disk, browsers block the logo
}
