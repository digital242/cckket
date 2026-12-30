/* Saving files, shrinking photos and drawing the receipt. */
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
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
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(url); }
}

const receiptLines = (p) => [['Receipt for', p.name], ['Player ID', p.id], ['Category', p.category], ['Paid on', fmtTime(p.pay.at)], ['Paid by', 'UPI'], ['Transaction reference', p.pay.ref]];
async function receiptImage(p) {
  await Promise.all(['700 60px "Club Arial"', '400 40px "Club Arial"'].map((f) => document.fonts.load(f, 'A₹'))).catch(() => {});
  const draw = (logo) => {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1360;
    const g = c.getContext('2d');
    const t = (s, x, y, font, col, align = 'left') => { g.font = font + ' "Club Arial", Arial, sans-serif'; g.fillStyle = col; g.textAlign = align; g.fillText(s, x, y, 940); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1080, 1360);
    const band = g.createLinearGradient(0, 0, 1080, 290); [[0, '#0B2F7E'], [.48, '#1146B4'], [.84, '#8A1C62'], [1, '#C8141C']].forEach((c) => band.addColorStop(...c)); g.fillStyle = band; g.fillRect(0, 0, 1080, 290);
    if (logo) g.drawImage(logo, 70, 64, 128, 161);
    t('Kalaniketan Cricket Club', logo ? 236 : 70, 145, '700 55px', '#fff');
    t('Registration fee receipt', logo ? 236 : 70, 205, '400 40px', '#D5E1F5');
    t(`₹${FEE}.00`, 70, 450, '700 114px', '#0A1730'); t('Paid', 1010, 440, '700 60px', '#1B7F4B', 'right');
    receiptLines(p).forEach(([k, v], i) => { const y = 575 + i * 108; g.fillStyle = '#D3DDED'; g.fillRect(70, y - 62, 940, 2); t(k, 70, y + 6, '400 36px', '#4A5A78'); t(v, 1010, y + 6, '700 40px', '#0A1730', 'right'); });
    t(CONFIG.payTest || CONFIG.sandbox ? 'Sample from the test version. No money was paid.' : 'Confirmed by the payment gateway. Keep this for your records.', 70, 1270, '400 32px', '#4A5A78');
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/png'));
  };
  const logo = new Image(); logo.src = 'assets/logo.png';
  try { await logo.decode(); return await draw(logo); } catch { return draw(null); }
}
