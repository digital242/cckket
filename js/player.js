/* Player side. */
const topBar = (title, back) => `<header class="bar">${back !== undefined ? `<a class="round" href="#/${back}" aria-label="Back">${icon('back')}</a>` : ''}<h1 tabindex="-1">${title}</h1></header>`;

pages[''] = () => `<main class="welcome">
  <section class="hero">
    <img src="assets/logo.png" width="68" height="86" alt="Kalaniketan Cricket Club, Living The Dream Cricket">
    <svg class="bigball" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" fill="#C8141C"/><g fill="none" stroke="#FFE3B0" stroke-width="4.5"><path d="M70 6q58 94 0 188" stroke-dasharray="9 6"/><path d="M86 3q60 97 0 194"/><path d="M102 2q62 98 0 196" stroke-dasharray="9 6"/></g></svg>
    <h1>Take guard for Kalaniketan</h1>
    <p>Register as a player with Kalaniketan Cricket Club. It takes about five minutes and costs ₹${FEE}.</p>
  </section>
  <section class="pad">
    ${link('Register as a player', '#/signup')}
    ${link('Log in', '#/login', 'line')}
    <h2>Six steps, one over</h2>
    <ol class="steps">${[['Create your account', 'You get a Player ID straight away. No OTP.'], ['Add your profile and photo', 'Date of birth, address and a clear photo.'], ['Verify your Aadhaar', 'Keep your 12-digit number ready.'], ['Pick your category', 'Batsman, bowler, all-rounder or wicketkeeper.'], [`Pay ₹${FEE} by UPI`, 'GPay, PhonePe, Paytm or BHIM. No cash.'], ['Submit and track', 'The club reviews it and updates you here.']].map(([a, b], i) => `<li>${ball('todo', i + 1)}<div><b>${a}</b><p>${b}</p></div></li>`).join('')}</ol>
    ${testNote('This is a preview for the club. Please don’t enter real Aadhaar numbers or passwords, and don’t send money.')}
    <a class="quiet" href="#/admin/login">Club admin login</a>
  </section></main>`;
pages[''].blue = true;

pages.signup = () => `${topBar('Create your account', '')}<main class="pad"><form data-form="signup" novalidate>
  ${field('name', 'Full name', { hint: 'Exactly as it appears on your Aadhaar', attrs: 'autocomplete="name" autocapitalize="words"' })}
  ${mobileField('mobile', 'Mobile number')}
  ${field('email', 'Email', { type: 'email', optional: true, attrs: 'autocomplete="email"' })}
  ${field('pw', 'Password', { type: 'password', hint: 'At least 8 characters', attrs: 'autocomplete="new-password"' })}
  ${field('pw2', 'Confirm password', { type: 'password', attrs: 'autocomplete="new-password"' })}
  ${testNote('Use a made-up password, not one you use elsewhere.')}
  <div class="dock"><button class="btn">Create account</button></div></form>
  <a class="quiet" href="#/login">I already have an account</a></main>`;
forms.signup = (f) => {
  const v = formData(f), email = v.email.toLowerCase();
  const ok = showErrors(f, {
    name: CHECK.name(v.name),
    mobile: CHECK.mobile(v.mobile) || (db.players.some((p) => p.mobile === v.mobile) ? 'This number already has an account. Log in instead.' : ''),
    email: CHECK.email(v.email) || (email && db.players.some((p) => p.email === email) ? 'This email already has an account. Log in instead.' : ''),
    pw: v.pw.length >= 8 ? '' : 'Use at least 8 characters.',
    pw2: v.pw2 && v.pw === v.pw2 ? '' : 'The two passwords don’t match.',
  });
  if (!ok) return;
  session.player = newPlayer({ ...v, email }).id; saveSession(); go('created', true);
};
pages.created = guard((p) => `<main class="pad created"><div class="bowled">${ball('done')}</div><h1 tabindex="-1">You’re in, ${esc(p.name.split(' ')[0])}</h1><p>This is your Player ID. You’ll find it on your home screen too.</p><p class="bigid">${p.id}</p>
  <div class="dock">${link('Continue to profile', '#/step/profile')}${link('Do this later', '#/home', 'plain')}</div></main>`);

pages.login = () => `${topBar('Log in', '')}<main class="pad"><form data-form="login" novalidate>
  ${field('who', 'Mobile number or email', { attrs: 'autocomplete="username" autocapitalize="none"' })}
  ${field('pw', 'Password', { type: 'password', attrs: 'autocomplete="current-password"' })}
  <button class="btn">Log in</button></form>
  ${testNote('Try the app as a sample player.')}${btn('Fill sample login', 'data-act="fillLogin"', 'line')}
  <a class="quiet" href="#/signup">Create a new account</a></main>`;
act.fillLogin = () => { const f = $('form'); f.who.value = TEST.player[0]; f.pw.value = TEST.player[1]; };
forms.login = (f) => {
  const v = formData(f), who = v.who.toLowerCase(), digits = who.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
  const p = db.players.find((x) => (x.mobile === digits || (x.email && x.email === who)) && x.pw === v.pw);
  if (!showErrors(f, { who: v.who ? '' : 'Enter your mobile number or email.', pw: !v.pw ? 'Enter your password.' : v.who && !p ? 'That login and password don’t match. Check both and try again.' : '' })) return;
  session.player = p.id; saveSession(); go('home', true);
};
act.logout = () => { session.player = null; saveSession(); go('', true); };

function guard(view) { return (...a) => { const p = me(); if (!p) { go('login', true); return ''; } return view(p, ...a); }; }

/* ---------- registration steps ---------- */
const stepIndex = { profile: 1, address: 1, photo: 1, kyc: 2, category: 3, pay: 4, review: 5 };
const views = {};
pages.step = guard((p, name) => {
  if (!views[name] || !isOpen(p)) { go('home', true); return ''; }
  if (!canOpen(p, name)) { go('step/' + nextStep(p), true); return ''; }
  const [title, lead, body] = views[name](p), i = stepIndex[name];
  return `<header class="bar steps-bar"><a class="round" href="#/home" aria-label="Save and close">${icon('close')}</a>${over(stepsDone(p), i)}</header>
    <main class="pad step"><p class="where">Step ${i + 1} of 6${i === 1 ? `, part ${['profile', 'address', 'photo'].indexOf(name) + 1} of 3` : ''}</p><h1 tabindex="-1">${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${p.app === 'correction' && name !== 'review' ? noteBox(p) : ''}${body}</main>`;
});
const noteBox = (p) => `<div class="note amber"><b>The club asked for a correction</b><p>${esc(p.note)}</p></div>`;
const saved = (p) => { if (!save()) toast('This phone’s storage is full, so changes may be lost when you close the app.'); go('step/' + nextStep(p)); };
/* Half-typed answers survive a closed tab. */
const draftOf = (p, key) => p.typed?.[key] ?? p[key];

views.profile = (p) => ['About you', 'Use the same details as your Aadhaar. We check them in the next step.', `<form data-form="profile" data-keep novalidate>
  ${field('name', 'Full name', { value: draftOf(p, 'name'), attrs: 'autocomplete="name" autocapitalize="words"', hint: p.kyc.status === 'verified' ? 'If you change your name or date of birth, you’ll need to verify your Aadhaar again.' : '' })}
  ${dobField(p.dob)}${segmented('gender', 'Gender', GENDERS, draftOf(p, 'gender'))}
  <div class="dock"><button class="btn">Save and continue</button></div></form>`];
forms.profile = (f) => {
  const p = me(), v = formData(f), dob = readDob(v);
  if (!showErrors(f, { name: CHECK.name(v.name), d: dob ? '' : 'Enter a real date, such as 21 August 2002.', gender: v.gender ? '' : 'Choose one.' })) return;
  if (p.kyc.status !== 'none' && (p.name !== v.name || p.dob !== dob)) p.kyc = { status: 'none' };
  Object.assign(p, { name: v.name, dob, gender: v.gender, typed: null });
  saved(p);
};
views.address = (p) => ['How to reach you', '', `<form data-form="address" data-keep novalidate>
  ${mobileField('contact', 'Contact number', draftOf(p, 'contact'))}
  ${field('email', 'Email', { type: 'email', optional: true, value: draftOf(p, 'email'), attrs: 'autocomplete="email"' })}
  ${mobileField('emergency', 'Emergency contact number', draftOf(p, 'emergency'), { hint: 'A parent, partner or friend. Not your own number.' })}
  ${field('address', 'Home address', { area: true, value: draftOf(p, 'address'), attrs: 'autocomplete="street-address"' })}
  ${field('city', 'City', { value: draftOf(p, 'city'), attrs: 'autocomplete="address-level2"' })}
  ${field('state', 'State', { options: STATES, value: draftOf(p, 'state') })}
  <div class="dock"><button class="btn">Save and continue</button></div></form>`];
forms.address = (f) => {
  const p = me(), v = formData(f);
  if (!showErrors(f, addressErrors(p, v))) return;
  Object.assign(p, v, { email: v.email.toLowerCase(), typed: null }); saved(p);
};
const addressErrors = (p, v) => ({
  contact: CHECK.mobile(v.contact),
  email: CHECK.email(v.email) || (v.email && db.players.some((x) => x !== p && x.email === v.email.toLowerCase()) ? 'Another player already uses this email.' : ''),
  emergency: CHECK.mobile(v.emergency) || (v.emergency === v.contact ? 'Use a different number from your own.' : ''),
  address: v.address.length >= 8 ? '' : 'Enter your house or flat, street and area.',
  city: v.city ? '' : 'Enter your city.', state: v.state ? '' : 'Choose your state.',
});

views.photo = (p) => ['Your photo', 'Face the camera in good light. No cap, no sunglasses.', `
  <div class="photo-frame">${p.photo ? `<img src="${p.photo}" alt="Your player photo">` : '<svg viewBox="0 0 80 100" aria-hidden="true"><ellipse cx="40" cy="42" rx="17" ry="21"/><path d="M8 100c0-22 13-31 32-31s32 9 32 31"/></svg>'}</div>
  <p class="err center" id="photo-err" role="alert"></p>
  <div class="two"><label class="btn line">${icon('camera')}Take photo<input type="file" accept="image/*" capture="user" data-photo></label><label class="btn line">${icon('image')}Choose photo<input type="file" accept="image/*" data-photo></label></div>
  <div class="dock">${btn('Save and continue', `data-act="photoNext" ${p.photo ? '' : 'disabled'}`)}</div>`];
act.photoNext = () => saved(me());

views.kyc = (p) => {
  if (p.kyc.status === 'verified') return ['Aadhaar verified', '', `${rows([['Aadhaar', p.kyc.masked], ['Verified on', fmtTime(p.kyc.at)]])}<div class="dock">${btn('Continue', 'data-act="photoNext"')}</div>`];
  return ['Verify your Aadhaar', 'You can pay once this check passes. We keep only the last four digits.', `<form data-form="kyc" novalidate autocomplete="off">
  ${p.kyc.status === 'failed' ? `<div class="note red" role="alert"><b>The check didn’t pass</b><p>${esc(p.kyc.reason)}</p><a href="#/step/profile">Edit my profile</a></div>` : ''}
  ${field('number', 'Aadhaar number', { attrs: 'inputmode="numeric" maxlength="14" placeholder="0000 0000 0000" data-aadhaar autocomplete="off"' })}
  ${field('name', 'Name on Aadhaar', { value: p.name, attrs: 'autocapitalize="words"' })}
  ${dobField(p.dob)}
  <label class="tick"><input type="checkbox" name="consent"><span>I agree to my Aadhaar details being used to confirm my identity for this registration.</span></label><p class="err" id="f-consent-e"></p>
  ${testNote('No real check is made. Use a sample number: one ending 0000 fails, any other passes.')}${btn('Fill sample number', 'data-act="fillAadhaar"', 'line')}
  <div class="dock"><button class="btn">Verify Aadhaar</button></div></form>`];
};
act.fillAadhaar = () => { const f = $('form'); f.number.value = '2345 6789 1234'; f.consent.checked = true; };
forms.kyc = (f) => {
  const p = me(), v = formData(f), number = v.number.replace(/\D/g, ''), dob = readDob(v);
  if (!showErrors(f, { number: /^[2-9]\d{11}$/.test(number) ? '' : 'Enter all 12 digits. Aadhaar numbers don’t start with 0 or 1.', name: CHECK.name(v.name), d: dob ? '' : 'Enter the date of birth on your Aadhaar.', consent: v.consent ? '' : 'Tick the box so we can run the check.' })) return;
  busy(f, 'Checking', () => { if (verifyAadhaar(p, { number, name: v.name, dob })) { toast('Aadhaar verified'); go('step/' + nextStep(p)); } else render(); });
};
function busy(f, label, done) { const b = $('.dock .btn', f); b.disabled = true; b.classList.add('busy'); b.textContent = label; setTimeout(done, 900); }

views.category = (p) => ['What do you play as?', 'Choose the one you’re strongest at.', `<form data-form="category" novalidate><fieldset class="cats"><legend class="sr">Category</legend>${Object.entries(CATEGORIES).map(([c, d]) => `<label><input type="radio" name="category" value="${c}" ${p.category === c ? 'checked' : ''}><span>${catArt(c)}<b>${c}</b><small>${d}</small></span></label>`).join('')}</fieldset><p class="err" id="f-category-e"></p>
  <div class="dock"><button class="btn">Save and continue</button></div></form>`];
forms.category = (f) => { const p = me(), v = formData(f); if (!showErrors(f, { category: v.category ? '' : 'Choose one category to continue.' })) return; p.category = v.category; saved(p); };

views.pay = (p) => {
  if (p.pay.status === 'paid') return ['Fee paid', '', `${rows([['Amount', `₹${FEE}`], ['Reference', p.pay.ref]])}<div class="dock">${btn('Continue', 'data-act="photoNext"')}</div>`];
  const s = p.pay.status;
  return [`Pay ₹${FEE}`, 'One fixed fee, paid by UPI. The club doesn’t take cash.', `
  ${s === 'pending' ? '<div class="note amber"><b>Waiting for your bank</b><p>We haven’t had confirmation yet. Check again in a minute before you pay a second time.</p></div>' : ''}
  ${s === 'failed' ? '<div class="note red"><b>That payment didn’t go through</b><p>No fee was recorded. You can try again below.</p></div>' : ''}
  ${btn(`Pay ₹${FEE} with a UPI app`, 'data-act="payApp"')}
  <div class="qr"><h2>Or use the club’s QR</h2><img src="assets/upi-qr.png" width="232" height="232" alt="Club UPI QR code">
  <p>Enter <b>₹${FEE}</b> yourself. Your UPI app will show the name <b>${UPI.shown}</b>.</p>
  <a class="btn line" href="assets/upi-qr.png" download="kalaniketan-upi-qr.png">${icon('down')}Save QR image</a>
  <details><summary>I only have this phone</summary><p>Save the QR image. Open GPay, PhonePe, Paytm or BHIM, tap scan, then choose the image from your gallery.</p></details></div>
  <p class="muted">Your payment is confirmed by the bank, so you don’t need to send a screenshot.</p>
  <div class="dock">${btn('I’ve paid, check now', 'data-act="paySheet"', 'line')}</div>`];
};
const upiLink = (p) => `upi://pay?pa=${UPI.pa}&pn=${encodeURIComponent(UPI.pn)}&am=${FEE}.00&cu=INR&tn=${p.id}`;
act.payApp = act.paySheet = () => {
  const p = me();
  openSheet('Choose a test result', `<p>This version isn’t connected to a payment gateway, so no money moves. Pick what the bank should say.</p>
    ${btn('Payment successful', 'data-act="gateway" data-v="paid"')}${btn('Still pending', 'data-act="gateway" data-v="pending"', 'line')}${btn('Payment failed', 'data-act="gateway" data-v="failed"', 'line')}
    <p class="muted small">Club testers: <a href="${esc(upiLink(p))}">open a real UPI app with ₹${FEE} filled in</a>. Money sent this way is real and won’t be recorded here.</p>`);
};
act.gateway = (el) => { const p = me(); closeSheet(); gatewayResult(p, el.dataset.v); if (p.pay.status === 'paid') { toast(`₹${FEE} received`); go('step/' + nextStep(p)); } else render(); };

const editRow = (title, text, step) => `<li><div><b>${title}</b><p>${text}</p></div><a href="#/step/${step}" aria-label="Edit ${title.toLowerCase()}">Edit</a></li>`;
views.review = (p) => {
  const fix = p.app === 'correction';
  return [fix ? 'Fix and resubmit' : 'Check and submit', fix ? '' : 'Make sure everything is right. You can’t edit it while the club is reviewing.', `${fix ? noteBox(p) : ''}
  <ul class="review">
    ${editRow('About you', `${esc(p.name)}<br>${fmtYmd(p.dob)}, age ${ageOf(p.dob)}<br>${p.gender}`, 'profile')}
    ${editRow('Contact', `${p.contact}${p.email ? '<br>' + esc(p.email) : ''}<br>Emergency: ${p.emergency}<br>${esc(p.address)}, ${esc(p.city)}, ${p.state}`, 'address')}
    ${editRow('Photo', `<img src="${p.photo}" alt="Your player photo">`, 'photo')}
    ${editRow('Category', p.category, 'category')}
    <li><div><b>Aadhaar</b><p>${p.kyc.masked}, verified</p></div></li>
    <li><div><b>Fee</b><p>₹${FEE} paid, ref ${p.pay.ref}</p></div></li>
  </ul><div class="dock">${btn(fix ? 'Resubmit application' : 'Submit application', 'data-act="submitApp"')}</div>`];
};
act.submitApp = () => { const p = me(), again = p.app === 'correction'; submitApp(p); toast(again ? 'Application resubmitted' : 'Application submitted'); go('home'); };

/* ---------- dashboard ---------- */
const unread = (p) => p.notifs.filter((n) => !n.read).length;
const tabs = (items, now) => `<nav class="tabs" aria-label="Main">${items.map(([href, ic, label, count]) => `<a href="#/${href}" ${href === now ? 'aria-current="page"' : ''}>${icon(ic)}${count ? `<i>${count}<span class="sr"> new</span></i>` : ''}<span>${label}</span></a>`).join('')}</nav>`;
const playerPage = (p, now, title, body) => `${topBar(title)}<main class="pad tabbed">${body}</main>${tabs([['home', 'home', 'Home'], ['me', 'user', 'Profile'], ['receipt', 'receipt', 'Payment'], ['updates', 'bell', 'Updates', unread(p)]], now)}`;
const photoOf = (p, cls = '') => p.photo ? `<img class="${cls}" src="${p.photo}" alt="">` : `<span class="${cls} noface" aria-hidden="true">${esc(p.name[0])}</span>`;

const NEXT = {
  profile: ['Add your profile', 'Start with your name, date of birth and gender.'], address: ['Add your contact details', 'Your address and an emergency number.'], photo: ['Add your photo', 'One clear, front-facing picture.'],
  kyc: ['Verify your Aadhaar', 'Keep your 12-digit number ready.'], category: ['Pick your category', 'Choose the one you’re strongest at.'], pay: [`Pay the ₹${FEE} fee`, 'By UPI. It only takes a minute.'], review: ['Check and submit', 'Everything is filled in. Send it to the club.'],
};
function statusBlock(p) {
  if (p.app === 'submitted') return `<section class="say"><h2>The club is reviewing your application</h2><p>Nothing to do for now. The decision will show up here.</p></section>`;
  if (p.app === 'approved') return `<section class="say"><h2>You’re approved. Welcome to the club</h2><p>Keep your Player ID handy for the club.</p></section>`;
  if (p.app === 'rejected') return `<section class="say"><h2>Your application was rejected</h2><p>Reason from the club: ${esc(p.note)}</p></section>`;
  if (p.app === 'correction') return `<section class="say">${noteBox(p)}${link('Fix and resubmit', '#/step/' + nextStep(p))}</section>`;
  const n = nextStep(p), [t, d] = NEXT[n];
  return `<section class="say"><h2>Next: ${t[0].toLowerCase() + t.slice(1)}</h2><p>${n === 'kyc' && p.kyc.status === 'failed' ? 'The last check didn’t pass. Fix the details and try again.' : n === 'pay' && p.pay.status === 'failed' ? 'The last payment didn’t go through. You can try again.' : d}</p>${link(t, '#/step/' + n)}</section>`;
}
pages.home = guard((p) => {
  const done = stepsDone(p), cur = done.indexOf(false);
  const detail = [`Player ID ${p.id}`, done[1] ? 'Profile and photo saved' : 'Your details and photo', done[2] ? `${p.kyc.masked} verified` : 'Aadhaar check', p.category || 'Batsman, bowler, all-rounder or wicketkeeper', p.pay.status === 'paid' ? `₹${FEE} paid on ${fmtDate(p.pay.at)}` : `₹${FEE} by UPI`, p.submittedAt && !isOpen(p) ? `Sent on ${fmtDate(p.submittedAt)}` : 'Send to the club'];
  return playerPage(p, 'home', 'My registration', `
    <section class="pass"><div class="pass-main">${photoOf(p, 'face')}<div><h2>${esc(p.name)}</h2><p class="id">${p.id}</p>${p.category ? `<p class="cat">${catArt(p.category)}${p.category}</p>` : ''}</div></div><div class="pass-stub">${chip(STATUS[statusOf(p)])}</div></section>
    ${statusBlock(p)}
    <section><h2 class="sr">Progress</h2><ol class="steps">${STEPS.map((s, i) => `<li>${ball(done[i] ? 'done' : i === cur ? 'now' : 'todo', i + 1)}<div><b>${s}</b><p>${detail[i]}</p></div></li>`).join('')}</ol></section>`);
});
const profileRows = (p) => rows([['Name', esc(p.name)], ['Date of birth', p.dob && `${fmtYmd(p.dob)}, age ${ageOf(p.dob)}`], ['Gender', p.gender], ['Contact number', p.contact], ['Email', esc(p.email)], ['Emergency contact', p.emergency], ['Address', p.address && `${esc(p.address)}, ${esc(p.city)}, ${p.state}`]]);
pages.me = guard((p) => playerPage(p, 'me', 'My profile', `
  <div class="who">${photoOf(p, 'face')}<div><h2>${esc(p.name)}</h2><p>${p.id}</p></div></div>
  ${profileRows(p)}${isOpen(p) ? link('Edit profile', '#/step/profile', 'line') : `<p class="muted">Your details are locked ${p.app === 'submitted' ? 'while the club reviews them' : 'now that the club has decided'}.</p>`}
  <h2>Registration</h2>${rows([['Status', chip(STATUS[statusOf(p)])], ['Category', p.category], ['Registered on', fmtDate(p.created)]])}
  <h2>Identity check</h2>${rows([['Status', chip(KYC[p.kyc.status])], p.kyc.masked && ['Aadhaar', p.kyc.masked], p.kyc.at && ['Checked on', fmtTime(p.kyc.at)], p.kyc.reason && ['Reason', esc(p.kyc.reason)]])}
  ${btn('Log out', 'data-act="logout"', 'plain')}`));
pages.receipt = guard((p) => playerPage(p, 'receipt', 'Payment', p.pay.status === 'paid' ? `
  <section class="slip"><img src="assets/logo.png" width="44" height="56" alt=""><p>Kalaniketan Cricket Club</p><h2>₹${FEE}.00</h2>${chip(PAY.paid)}${rows(receiptLines(p).map(([k, v]) => [k, esc(v)]))}</section>
  ${testNote('This is a sample receipt. No money was paid.')}
  ${btn(icon('down') + 'Download receipt', 'data-act="saveReceipt"')}${navigator.canShare ? btn(icon('share') + 'Share receipt', 'data-act="shareReceipt"', 'line') : ''}`
  : `${empty(`₹${FEE} not paid yet`, 'Your receipt will appear here once the bank confirms your payment.')}${isOpen(p) ? (nextStep(p) === 'pay' ? link(`Pay ₹${FEE}`, '#/step/pay') : link('Continue registration', '#/step/' + nextStep(p))) : ''}
  ${p.txns.length ? `<h2>Attempts</h2>${rows(p.txns.map((t) => [fmtTime(t.at), chip(PAY[t.status])]))}` : ''}`));
act.saveReceipt = async () => { const p = me(); download(await receiptImage(p), `receipt-${p.id}.png`); toast('Receipt downloaded'); };
act.shareReceipt = async () => {
  const p = me(), file = new File([await receiptImage(p)], `receipt-${p.id}.png`, { type: 'image/png' });
  if (!navigator.canShare({ files: [file] })) return act.saveReceipt();
  try { await navigator.share({ files: [file], title: 'Kalaniketan Cricket Club receipt' }); } catch (e) { if (e.name !== 'AbortError') act.saveReceipt(); }
};
pages.updates = guard((p) => {
  const fresh = new Set(p.notifs.filter((n) => !n.read));
  p.notifs.forEach((n) => { n.read = true; }); if (fresh.size) save();
  return playerPage(p, 'updates', 'Updates', p.notifs.length ? `<ul class="feed">${p.notifs.map((n) => `<li class="${n.tone || 'blue'} ${fresh.has(n) ? 'new' : ''}"><b>${esc(n.title)}</b><p>${esc(n.body)}</p><time>${fmtTime(n.t)}</time></li>`).join('')}</ul>` : empty('No updates yet', 'Messages about your registration will appear here.'));
});
