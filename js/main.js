/* Routing and events. */
const app = $('#app');
function render(stay) {
  const path = location.hash.replace(/^#\/?/, ''), bits = path.split('/'), last = bits.pop();
  const view = pages[path] || pages[bits.join('/')] || pages[''], y = scrollY;
  const html = pages[path] ? view() : pages[bits.join('/')] ? view(last) : view();
  if (!html) return; // the screen redirected
  app.innerHTML = html;
  document.body.classList.toggle('admin', path.startsWith('admin'));
  document.title = ($('h1')?.textContent || '') + ' | Kalaniketan Cricket Club';
  scrollTo(0, stay === true ? y : 0);
}
addEventListener('hashchange', () => { closeSheet(); render(); $('h1[tabindex]')?.focus({ preventScroll: true }); });

document.addEventListener('click', (e) => {
  if (e.target.id === 'sheet') return closeSheet();
  const el = e.target.closest('[data-act]');
  if (el) act[el.dataset.act](el);
});
document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; if (!$('.busy', f)) forms[f.dataset.form](f); });
document.addEventListener('input', (e) => {
  const t = e.target, f = t.form;
  if ('digits' in t.dataset) { // also accepts a pasted +91 number
    let v = t.value.replace(/\D/g, ''); if (t.maxLength === 10 && v.length > 10) v = v.slice(-10); if (v !== t.value) t.value = v;
  }
  if ('aadhaar' in t.dataset) t.value = t.value.replace(/\D/g, '').slice(0, 12).replace(/(\d{4})(?=\d)/g, '$1 ');
  if (t.closest('[data-dob]')) { const s = readDob(formData(f)); $('.age', t.closest('[data-dob]')).textContent = s ? `Age ${ageOf(s)}` : ''; if (t.name === 'd' && t.value.length === 2) f.m.focus(); }
  if (f && 'keep' in f.dataset && me()) { const p = me(); p.typed = { ...p.typed, [t.name]: t.value }; save(); }
  if ('search' in t.dataset) { filters.q = t.value; $('#list').innerHTML = playerList(); }
  if (t.hasAttribute('aria-invalid')) { t.removeAttribute('aria-invalid'); const er = $(`#f-${t.name}-e`); if (er) er.textContent = ''; }
});
document.addEventListener('change', async (e) => {
  if (!('photo' in e.target.dataset) || !e.target.files[0]) return;
  const p = me();
  try { p.photo = await readPhoto(e.target.files[0]); if (!save()) toast('This phone’s storage is full, so the photo may be lost when you close the app.'); render(true); }
  catch (err) { $('#photo-err').textContent = err.message === 'small' ? 'That photo is too small. Choose a larger one.' : 'That file couldn’t be opened. Choose a JPG or PNG photo.'; }
});
/* A decision made in another tab shows up here straight away, unless the person is typing. */
addEventListener('storage', () => { load(); if (!$('form')) render(true); });

load(); render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
