# Kalaniketan Cricket Club: player registration

A phone-only web app for players and club admins, with a Node.js server and a MySQL database.

## Run it on your computer

Needs Node.js 20 or newer and MySQL 8 or MariaDB 10.6+, with an empty database.

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in the database details, `APP_KEY` and `SETUP_TOKEN` in `.env`, then add sample players (optional) and start:

```bash
npm run seed
```

```bash
npm run dev
```

Tables are created on first start. Make the first admin at `/#/admin/setup`, using `SETUP_TOKEN`.

Tests need a database user allowed to create `kcc_test`. **They erase that database each run.**

```bash
TEST_DB_USER=kcc TEST_DB_PASSWORD=kcc npm test
```

## Put it online

1. Host it as a Node.js app: start command `npm start`, with a MySQL database (on Hostinger, `DB_HOST=127.0.0.1`).
2. Set every variable in `.env.example` in the hosting panel, with `NODE_ENV=production` and an `https://` `BASE_URL`.
3. For a preview site, leave both providers on `test` and set `ALLOW_TEST_PROVIDERS=yes`. Without that, production refuses to start with fake payments or fake Aadhaar checks.
4. Create the admins, then remove `SETUP_TOKEN` and restart. To recover a lost authenticator, put it back and set the same email up again.
5. Turn on daily database backups in the hosting panel, and keep `APP_KEY` somewhere safe. Without it, admins must be set up again.

### Going live with Cashfree

One Cashfree account covers both services, but each needs its own activation and keys.

- **Payments:** set `PAY_PROVIDER=cashfree` and the `CASHFREE_PG_*` keys. Register the webhook `https://YOUR-SITE/api/webhooks/cashfree`, and whitelist the site's domain for checkout.
- **Aadhaar:** ask Cashfree to activate Secure ID with DigiLocker, set `KYC_PROVIDER=cashfree` and the `CASHFREE_KYC_*` keys, and whitelist the server's IP address.
- Try everything with `CASHFREE_ENV=sandbox` first, then switch to `production`.

The Cashfree calls follow its published SDKs and pass tests against a stand-in. **They have not yet been run against Cashfree itself**, so do a full sandbox registration before launch.

## Demo without a server

`demo/` builds a copy of the phone app that keeps sample data on the phone and fakes the server. It is for showing the design, never for real registrations.

```bash
node demo/build.mjs OUT_DIR
```

Upload `OUT_DIR` to any static host such as Netlify. `demo/android/build.sh` wraps the same demo as an Android app.

## How the important rules work

- **Payment** is marked paid only after the server asks the gateway about the order and hears "paid, ₹350, INR". Webhooks must be signed, and only trigger that question. Missed webhooks are picked up every 5 minutes. Second payments are logged as `REFUND NEEDED`.
- **Aadhaar** numbers never reach this app. DigiLocker returns a masked number; the last four digits, name and date of birth are used, and the photo and address are discarded.
- **Steps** are enforced on the server, so none can be skipped. Details lock during review.
- **Passwords** are hashed with bcrypt. Admins also need a one-time code. Repeated failures are slowed down.
- **Admin actions and exports** go in the audit log. Exports never include Aadhaar digits.

## Files

- `server/app.js`: every web address the app answers, `server/players.js`: rules and statuses
- `server/payments.js`, `server/kyc.js`, `server/providers.js`: payment and Aadhaar
- `server/security.js`: sessions, passwords, 2FA, rate limits, `server/exports.js`: Excel, CSV, PDF
- `public/`: the phone app
