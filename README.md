# Kalaniketan Cricket Club: phone app

Player registration and club admin, designed for phones only. On a wider screen it stays a phone-width column.

Plain HTML, CSS and JavaScript, with no build step and no dependencies. Serve the folder with any static web server:

```bash
python3 -m http.server 8000
```

To make one self-contained HTML file (`dist/kalaniketan-cricket-club.html`):

```bash
node tools/bundle.mjs
```

## Sample logins

| | Login | Password | 2FA code |
|---|---|---|---|
| Player | 9820112233 | password123 | |
| Admin | admin@kalaniketanclub.in | admin123 | 654321 |

## This is a test version: do not take real registrations with it

Data, including passwords, sits unprotected in the browser on one phone. The admin can only see players registered on that same phone. The Aadhaar check, payment confirmation and admin 2FA are simulated.

Before launch:

1. Move storage, logins (hashed passwords) and Player ID numbering to a backend. All data access is in `js/store.js`.
2. Replace `verifyAadhaar()` with an authorised e-KYC provider, called from the server.
3. Replace `gatewayResult()` with a payment gateway's signed webhook. Point the main pay button at `upiLink()` or the gateway.
4. Add real admin accounts with TOTP, HTTPS, rate limiting and backups.
5. Remove the sample data, the `testNote()` messages and the "sample" wording on receipts.

The supplied QR pays a personal UPI account and has no fixed amount, so players type ₹350 themselves. A merchant QR from the gateway would fix both.

## Files

- `js/store.js`: data, statuses, business rules
- `js/player.js`, `js/admin.js`: the screens
- `js/files.js`: Excel, CSV, PDF, photo ZIP and receipt image
- `js/ui.js`, `js/main.js`: shared pieces and routing
