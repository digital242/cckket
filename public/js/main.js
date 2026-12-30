/* Routing and events. */
const app = $('#app');
let turn = 0;
async function render(stay) {
  const mineTurn = ++turn, path = location.hash.replace(/^#\/?/, ''), bits = path.split('/'), last = bits.pop();
  const exact = Object.hasOwn(pages, path), parent = !exact && Object.hasOwn(pages, bits.join('/')) && bits.length;
  const view = exact ? pages[path] : parent ? pages[bits.join('/')] : pages[''];
  let html;
  try { html = await (parent ? view(decodeURIComponent(last)) : view()); }
  catch (e) {
    if (mineTurn !== turn) return;
    if (e.status === 401) return go(path.startsWith('admin') ? 'admin/login' : 'login', true);
    html = `${topBar('Can’t load this', path.startsWith('admin') ? 'admin' : 'home')}<main class="pad">${empty('This page didn’t load', esc(e.message))}${btn('Try again', 'data-act="retry"')}</main>`;
  }
  if (!html || mineTurn !== turn) return; // the screen redirected, or the person has moved on
  const y = scrollY;
  app.innerHTML = html;
  document.body.classList.toggle('admin', path.startsWith('admin'));
  document.title = ($('h1')?.textContent || '') + ' | Kalaniketan Cricket Club';
  scrollTo(0, stay === true ? y : 0);
}
act.retry = () => render();
function failed(e, form) {
  if (e.status === 401) { const adm = location.hash.startsWith('#/admin'); if (!adm) ME = null; closeSheet(); toast(e.message); return go(adm ? 'admin/login' : 'login', true); }
  if (e.fields && form?.isConnected) return showErrors(form, e.fields);
  if (!e.status) console.error(e);
  toast(e.message);
}
/* One action at a time: a second tap while the first is still working does nothing. */
let working = false;
async function run(work, button, form) {
  if (working) return;
  working = true; const wait = setTimeout(() => button?.classList.add('busy'), 150);
  try { await work(); } catch (e) { failed(e, form); } finally { working = false; clearTimeout(wait); button?.classList.remove('busy'); }
}
addEventListener('hashchange', async () => { closeSheet(); await render(); $('h1[tabindex]')?.focus({ preventScroll: true }); refresh(); });

const INSTANT = new Set(['closeSheet', 'peek', 'quick', 'byCategory']);
document.addEventListener('click', (e) => {
  if (e.target.id === 'sheet') return closeSheet();
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = act[el.dataset.act]; INSTANT.has(el.dataset.act) ? fn(el) : run(() => fn(el), el);
});
document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; run(() => forms[f.dataset.form](f), f.querySelector('.btn:not([type=button])'), f); });
document.addEventListener('input', (e) => {
  const t = e.target, f = t.form;
  if ('digits' in t.dataset) { // also accepts a pasted +91 number
    let v = t.value.replace(/\D/g, ''); if (t.maxLength === 10 && v.length > 10) v = v.slice(-10); if (v !== t.value) t.value = v;
  }
  if (t.closest('[data-dob]')) { const s = readDob(formData(f)); $('.age', t.closest('[data-dob]')).textContent = s ? `Age ${ageOf(s)}` : ''; if (t.name === 'd' && t.value.length === 2) f.m.focus(); }
  if (f && 'keep' in f.dataset) typed.put(f.dataset.form, t.name, t.value);
  if ('search' in t.dataset) searchSoon(t.value);
  if (t.hasAttribute('aria-invalid')) { t.removeAttribute('aria-invalid'); const er = $(`#f-${t.name}-e`); if (er) er.textContent = ''; }
});
document.addEventListener('change', (e) => {
  if (!('photo' in e.target.dataset) || !e.target.files[0]) return;
  const file = e.target.files[0]; $('#photo-err').textContent = '';
  run(async () => {
    let photo;
    try { photo = await readPhoto(file); } catch (err) { $('#photo-err').textContent = err.message === 'small' ? 'That photo is too small. Choose a larger one.' : 'That file couldn’t be opened. Choose a JPG or PNG photo.'; return; }
    await mine('PUT', '/me/photo', photo); await render(true);
  }, e.target.closest('.btn'));
});

/* Admin decisions reach the player's dashboard on their own: every 20 seconds, and whenever they return to the app. */
async function refresh() {
  if (document.hidden || working || !ME || !/^#\/(home|me|receipt|updates)$/.test(location.hash) || $('#sheet').open) return;
  const before = JSON.stringify(ME); try { await mine('GET', '/me'); } catch (e) { if (e.status === 401) failed(e); return; }
  if (JSON.stringify(ME) !== before) render(true);
}
setInterval(refresh, 20000);
document.addEventListener('visibilitychange', refresh);

(async () => {
  try { CONFIG = await api('GET', '/config'); await mine('GET', '/me'); } catch (e) { if (e.status !== 401) toast(e.message); }
  render();
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// Pressing Back from DigiLocker or the payment page can restore this page mid-action.
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
