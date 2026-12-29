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
    <ol class="steps">${[['Create your account', 'You get a Player ID straight away. No OTP.'], ['Add your profile and photo', 'Date of birth, address and a clear photo.'], ['Verify your Aadhaar', 'Through DigiLocker, the government’s own service.'], ['Pick your category', 'Batsman, bowler, all-rounder or wicketkeeper.'], [`Pay ₹${FEE} by UPI`, 'GPay, PhonePe, Paytm or BHIM. No cash.'], ['Submit and track', 'The club reviews it and updates you here.']].map(([a, b], i) => `<li>${ball('todo', i + 1)}<div><b>${a}</b><p>${b}</p></div></li>`).join('')}</ol>
    ${testNote('This is a preview for the club. Please don’t use a real password.')}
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
forms.signup = async (f) => {
  const v = formData(f);
  if (!showErrors(f, { name: CHECK.name(v.name), mobile: CHECK.mobile(v.mobile), email: CHECK.email(v.email), pw: v.pw.length >= 8 ? '' : 'Use at least 8 characters.', pw2: v.pw2 && v.pw === v.pw2 ? '' : 'The two passwords don’t match.' })) return;
  await mine('POST', '/signup', { name: v.name, mobile: v.mobile, email: v.email, pw: f.pw.value }); go('created', true);
};
pages.created = guard((p) => `<main class="pad created"><div class="bowled">${ball('done')}</div><h1 tabindex="-1">You’re in, ${esc(p.name.split(' ')[0])}</h1><p>This is your Player ID. You’ll find it on your home screen too.</p><p class="bigid">${p.id}</p>
  <div class="dock">${link('Continue to profile', '#/step/profile')}${link('Do this later', '#/home', 'plain')}</div></main>`);

pages.login = () => `${topBar('Log in', '')}<main class="pad"><form data-form="login" novalidate>
  ${field('who', 'Mobile number or email', { attrs: 'autocomplete="username" autocapitalize="none"' })}
  ${field('pw', 'Password', { type: 'password', attrs: 'autocomplete="current-password"' })}
  <button class="btn">Log in</button></form>
  <p class="muted center">Forgot your password? Ask the club to reset it.</p>
  <a class="quiet" href="#/signup">Create a new account</a></main>`;
forms.login = async (f) => {
  const v = formData(f);
  if (!showErrors(f, { who: v.who ? '' : 'Enter your mobile number or email.', pw: v.pw ? '' : 'Enter your password.' })) return;
  await mine('POST', '/login', { who: v.who, pw: f.pw.value }); go('home', true);
};
act.logout = async () => { await api('POST', '/logout'); ME = null; typed.clear(); go('', true); };
act.changePw = () => openSheet('Change password', `<form data-form="changePw" novalidate>${field('old', 'Current password', { type: 'password', attrs: 'autocomplete="current-password"' })}${field('pw', 'New password', { type: 'password', hint: 'At least 8 characters', attrs: 'autocomplete="new-password"' })}<button class="btn">Change password</button></form>`);
forms.changePw = async (f) => { if (!showErrors(f, { old: f.old.value ? '' : 'Enter your current password.', pw: f.pw.value.length >= 8 ? '' : 'Use at least 8 characters.' })) return; await api('POST', '/me/password', { old: f.old.value, pw: f.pw.value }); closeSheet(); toast('Password changed'); };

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
const saved = () => { typed.clear(); go('step/' + nextStep(ME)); };
const draftOf = (p, key) => typed.all()[key === 'name' || key === 'gender' ? 'profile' : 'address']?.[key] ?? p[key];

views.profile = (p) => ['About you', 'Use the same details as your Aadhaar. We check them against DigiLocker in step 3.', `<form data-form="profile" data-keep novalidate>
  ${field('name', 'Full name', { value: draftOf(p, 'name'), attrs: 'autocomplete="name" autocapitalize="words"', hint: p.kyc.status === 'verified' ? 'If you change your name or date of birth, you’ll need to verify your Aadhaar again.' : '' })}
  ${dobField(p.dob)}${segmented('gender', 'Gender', GENDERS, draftOf(p, 'gender'))}
  <div class="dock"><button class="btn">Save and continue</button></div></form>`];
forms.profile = async (f) => {
  const v = formData(f), dob = readDob(v);
  if (!showErrors(f, { name: CHECK.name(v.name), d: dob ? '' : 'Enter a real date, such as 21 August 2002.', gender: v.gender ? '' : 'Choose one.' })) return;
  await mine('PUT', '/me/profile', { name: v.name, dob, gender: v.gender }); saved();
};
views.address = (p) => ['How to reach you', '', `<form data-form="address" data-keep novalidate>
  ${mobileField('contact', 'Contact number', draftOf(p, 'contact'))}
  ${field('email', 'Email', { type: 'email', optional: true, value: draftOf(p, 'email'), attrs: 'autocomplete="email"' })}
  ${mobileField('emergency', 'Emergency contact number', draftOf(p, 'emergency'), { hint: 'A parent, partner or friend. Not your own number.' })}
  ${field('address', 'Home address', { area: true, value: draftOf(p, 'address'), attrs: 'autocomplete="street-address"' })}
  ${field('city', 'City', { value: draftOf(p, 'city'), attrs: 'autocomplete="address-level2"' })}
  ${field('state', 'State', { options: STATES, value: draftOf(p, 'state') })}
  <div class="dock"><button class="btn">Save and continue</button></div></form>`];
forms.address = async (f) => { const v = formData(f); if (!showErrors(f, addressErrors(v))) return; await mine('PUT', '/me/address', v); saved(); };
const addressErrors = (v) => ({
  contact: CHECK.mobile(v.contact), email: CHECK.email(v.email),
  emergency: CHECK.mobile(v.emergency) || (v.emergency === v.contact ? 'Use a different number from your own.' : ''),
  address: v.address.length >= 8 ? '' : 'Enter your house or flat, street and area.',
  city: v.city ? '' : 'Enter your city.', state: v.state ? '' : 'Choose your state.',
});

views.photo = (p) => ['Your photo', 'Face the camera in good light. No cap, no sunglasses.', `
  <div class="photo-frame">${p.photo ? `<img src="${p.photo}" alt="Your player photo">` : '<svg viewBox="0 0 80 100" aria-hidden="true"><ellipse cx="40" cy="42" rx="17" ry="21"/><path d="M8 100c0-22 13-31 32-31s32 9 32 31"/></svg>'}</div>
  <p class="err center" id="photo-err" role="alert"></p>
  <div class="two"><label class="btn line">${icon('camera')}Take photo<input type="file" accept="image/*" capture="user" data-photo></label><label class="btn line">${icon('image')}Choose photo<input type="file" accept="image/*" data-photo></label></div>
  <div class="dock">${btn('Save and continue', `data-act="photoNext" ${p.photo ? '' : 'disabled'}`)}</div>`];
act.photoNext = saved;

views.kyc = (p) => {
  if (p.kyc.status === 'verified') return ['Aadhaar verified', '', `${rows([['Aadhaar', p.kyc.masked], ['Verified on', fmtTime(p.kyc.at)]])}<div class="dock">${btn('Continue', 'data-act="photoNext"')}</div>`];
  const waiting = p.kyc.status === 'pending';
  return ['Verify your Aadhaar', 'We’ll send you to DigiLocker, the government’s document service. Log in there with your Aadhaar-linked mobile and allow access.', `<form data-form="kyc" novalidate>
  ${p.kyc.status === 'failed' ? `<div class="note red" role="alert"><b>The check didn’t pass</b><p>${esc(p.kyc.reason)}</p><a href="#/step/profile">Edit my profile</a></div>` : ''}
  ${waiting ? '<div class="note amber"><b>Your check isn’t finished</b><p>If you’ve already allowed access in DigiLocker, check the result. Otherwise start again below.</p></div>' + btn('Check the result', 'data-act="kycCheck"', 'line') : ''}
  <div><h2>What we compare</h2>${rows([['Name', esc(p.name)], ['Date of birth', fmtYmd(p.dob)]])}</div>
  <p class="muted">The club never sees your full Aadhaar number. We keep only the last four digits.</p>
  <label class="tick"><input type="checkbox" name="consent"><span>I agree to the club getting my name, date of birth and masked Aadhaar number from DigiLocker to confirm my identity.</span></label><p class="err" id="f-consent-e"></p>
  <div class="dock"><button class="btn">Continue to DigiLocker</button></div></form>`];
};
forms.kyc = async (f) => {
  if (!showErrors(f, { consent: f.consent.checked ? '' : 'Tick the box so we can run the check.' })) return;
  if (CONFIG.kycTest) return openSheet('Choose a test result', `<p>This version isn’t connected to DigiLocker. Pick what it should say.</p>${btn('Details match', 'data-act="kycTest" data-v="match"')}${btn('Name doesn’t match', 'data-act="kycTest" data-v="differ"', 'line')}`);
  const { url } = await api('POST', '/me/kyc/start', { consent: true }); location.href = url;
  await new Promise(() => {}); // keep the button busy until the page changes
};
const afterKyc = () => { if (ME.kyc.status === 'verified') toast('Aadhaar verified'); go(isOpen(ME) ? 'step/' + nextStep(ME) : 'home', true); };
act.kycTest = async (el) => { await mine('POST', '/me/kyc/test', { result: el.dataset.v }); closeSheet(); afterKyc(); };
act.kycCheck = async () => { await mine('POST', '/me/kyc/check'); if (ME.kyc.status === 'pending') toast('Not finished yet. Try again in a minute, or start again.'); else afterKyc(); };

/* Where DigiLocker and the payment page send people back to. */
pages.back = guard((p, what) => {
  const kycBack = what === 'kyc', waiting = () => (kycBack ? ME.kyc.status === 'pending' : !['paid', 'failed'].includes(ME.pay.status));
  (async () => {
    for (let i = 0; i < 6 && location.hash === '#/back/' + what; i++) { // results can take a few seconds to arrive
      try { await mine('POST', kycBack ? '/me/kyc/check' : '/me/pay/check'); } catch (e) { if (i === 5) toast(e.message); }
      if (!waiting()) break;
      await new Promise((r) => setTimeout(r, 2500));
    }
    if (location.hash !== '#/back/' + what) return;
    if (!kycBack && ME.pay.status === 'paid') toast(`₹${FEE} received`);
    kycBack ? afterKyc() : go(isOpen(ME) ? 'step/' + nextStep(ME) : 'home', true);
  })();
  return `<main class="pad created"><div class="bowled turning">${ball('done')}</div><h1 tabindex="-1">${kycBack ? 'Getting your result from DigiLocker' : 'Checking your payment'}</h1><p>This takes a few seconds. Keep this page open.</p></main>`;
});

views.category = (p) => ['What do you play as?', 'Choose the one you’re strongest at.', `<form data-form="category" novalidate><fieldset class="cats"><legend class="sr">Category</legend>${Object.entries(CATEGORIES).map(([c, d]) => `<label><input type="radio" name="category" value="${c}" ${p.category === c ? 'checked' : ''}><span>${catArt(c)}<b>${c}</b><small>${d}</small></span></label>`).join('')}</fieldset><p class="err" id="f-category-e"></p>
  <div class="dock"><button class="btn">Save and continue</button></div></form>`];
forms.category = async (f) => { const v = formData(f); if (!showErrors(f, { category: v.category ? '' : 'Choose one category to continue.' })) return; await mine('PUT', '/me/category', { category: v.category }); saved(); };

views.pay = (p) => {
  if (p.pay.status === 'paid') return ['Fee paid', '', `${rows([['Amount', `₹${FEE}`], ['Reference', p.pay.ref]])}<div class="dock">${btn('Continue', 'data-act="photoNext"')}</div>`];
  const s = p.pay.status;
  return [`Pay ₹${FEE}`, 'One fixed fee, paid by UPI. The club doesn’t take cash.', `
  ${s === 'pending' ? '<div class="note amber"><b>Waiting for your bank</b><p>We haven’t had confirmation yet. Check again in a minute before you pay a second time.</p></div>' : ''}
  ${s === 'failed' ? '<div class="note red"><b>That payment didn’t go through</b><p>No fee was recorded. You can try again below.</p></div>' : ''}
  <ol class="steps how">${[['Tap the button below', 'It opens the club’s secure payment page.'], ['Choose your UPI app', 'GPay, PhonePe, Paytm or BHIM. The amount is already filled in.'], ['Come back here', 'We confirm it with the bank and make your receipt.']].map(([a, b], i) => `<li>${ball('todo', i + 1)}<div><b>${a}</b><p>${b}</p></div></li>`).join('')}</ol>
  <p class="muted">Paying from someone else’s phone? The payment page can also show a QR code to scan.</p>
  <p class="muted">You don’t need to send a screenshot. The bank confirms your payment to us.</p>
  <div class="dock">${btn(`Pay ₹${FEE} by UPI`, 'data-act="payNow"')}${s === 'none' ? '' : btn('I’ve paid, check now', 'data-act="payCheck"', 'plain')}</div>`];
};
const loadScript = (src) => new Promise((ok, no) => { if (window.Cashfree) return ok(); const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => { el.remove(); no(new Error('The payment page didn’t load. Check your connection and try again.')); }; document.head.append(el); });
act.payNow = async () => {
  if (CONFIG.payTest) return openSheet('Choose a test result', `<p>This version isn’t connected to a payment gateway, so no money moves. Pick what the bank should say.</p>${btn('Payment successful', 'data-act="payTest" data-v="paid"')}${btn('Still pending', 'data-act="payTest" data-v="pending"', 'line')}${btn('Payment failed', 'data-act="payTest" data-v="failed"', 'line')}`);
  const r = await api('POST', '/me/pay/start');
  if (r.paid) { await mine('GET', '/me'); return afterPay(); }
  await loadScript('https://sdk.cashfree.com/js/v3/cashfree.js');
  const out = await window.Cashfree({ mode: CONFIG.sandbox ? 'sandbox' : 'production' }).checkout({ paymentSessionId: r.session, redirectTarget: '_self' });
  if (out?.error) throw new Error('The payment page didn’t open. No money was taken. Try again.');
};
const afterPay = () => { if (ME.pay.status === 'paid') { toast(`₹${FEE} received`); go('step/' + nextStep(ME)); } else return render(); };
act.payTest = async (el) => { await mine('POST', '/me/pay/test', { result: el.dataset.v }); closeSheet(); return afterPay(); };
act.payCheck = async () => { await mine('POST', '/me/pay/check'); if (ME.pay.status !== 'paid') toast('Not confirmed yet. Give it a minute and check again.'); return afterPay(); };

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
act.submitApp = async () => { const again = ME.app === 'correction'; await mine('POST', '/me/submit'); toast(again ? 'Application resubmitted' : 'Application submitted'); go('home'); };

/* ---------- dashboard ---------- */
const unread = (p) => p.notifs.filter((n) => !n.read).length;
const tabs = (items, now) => `<nav class="tabs" aria-label="Main">${items.map(([href, ic, label, count]) => `<a href="#/${href}" ${href === now ? 'aria-current="page"' : ''}>${icon(ic)}${count ? `<i>${count}<span class="sr"> new</span></i>` : ''}<span>${label}</span></a>`).join('')}</nav>`;
const playerPage = (p, now, title, body) => `${topBar(title)}<main class="pad tabbed">${body}</main>${tabs([['home', 'home', 'Home'], ['me', 'user', 'Profile'], ['receipt', 'receipt', 'Payment'], ['updates', 'bell', 'Updates', unread(p)]], now)}`;
const photoOf = (p, cls = '') => p.photo ? `<img class="${cls}" src="${p.photo}" alt="">` : `<span class="${cls} noface" aria-hidden="true">${esc(p.name[0])}</span>`;

const NEXT = {
  profile: ['Add your profile', 'Start with your name, date of birth and gender.'], address: ['Add your contact details', 'Your address and an emergency number.'], photo: ['Add your photo', 'One clear, front-facing picture.'],
  kyc: ['Verify your Aadhaar', 'Through DigiLocker. Keep your Aadhaar-linked mobile nearby.'], category: ['Pick your category', 'Choose the one you’re strongest at.'], pay: [`Pay the ₹${FEE} fee`, 'By UPI. It only takes a minute.'], review: ['Check and submit', 'Everything is filled in. Send it to the club.'],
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
  <h2>Identity check</h2>${rows([['Status', chip(KYC[p.kyc.status])], p.kyc.masked && ['Aadhaar', p.kyc.masked], p.kyc.name && ['Name on Aadhaar', esc(p.kyc.name)], p.kyc.at && ['Checked on', fmtTime(p.kyc.at)], p.kyc.reason && ['Reason', esc(p.kyc.reason)]])}
  ${btn('Change password', 'data-act="changePw"', 'line')}${btn('Log out', 'data-act="logout"', 'plain')}`));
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
  if (fresh.size) { p.notifs.forEach((n) => { n.read = true; }); api('POST', '/me/seen', { upTo: p.notifs[0].id }).catch(() => {}); }
  return playerPage(p, 'updates', 'Updates', p.notifs.length ? `<ul class="feed">${p.notifs.map((n) => `<li class="${n.tone || 'blue'} ${fresh.has(n) ? 'new' : ''}"><b>${esc(n.title)}</b><p>${esc(n.body)}</p><time>${fmtTime(n.t)}</time></li>`).join('')}</ul>` : empty('No updates yet', 'Messages about your registration will appear here.'));
});
