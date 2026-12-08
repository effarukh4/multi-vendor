# Multi-Vendor Marketplace (MERN)

Buyers shop from many sellers in one checkout; each seller manages only their own
products and orders; an admin oversees the platform. Built on the *Eshop-tutorial*
(becodemy) baseline and hardened/extended to meet multi-vendor requirements.

```
backend/   Express + Mongoose REST API  (/api/v2/*)
frontend/  React 19 + Vite 7 + Redux Toolkit 2 + MUI 7 + Tailwind (deploys to Vercel)
socket/    Socket.IO server (live chat / presence)
docs/      API, deployment, testing, security changelog, case study
```

## Quick start (local)

Requirements: Node >= 20, a MongoDB URI (Atlas free tier is fine), Cloudinary account,
Stripe test keys, (optional) PayPal sandbox app, SMTP account for activation e-mails.

```bash
# 1. API
cd backend
cp config/.env.example config/.env      # fill in values
npm install
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='ChangeMe123!' npm run seed   # admin + categories + demo products
npm run dev                              # http://localhost:8000/health

# 2. Socket server
cd ../socket && cp .env.example .env && npm install && npm start

# 3. Frontend
cd ../frontend && cp .env.example .env && npm install && npm run dev   # http://localhost:3000
```

Stripe webhooks locally: `stripe listen --forward-to localhost:8000/api/v2/payment/stripe/webhook`
and put the printed `whsec_...` in `STRIPE_WEBHOOK_SECRET`.

No SMTP yet? Put `MAIL_MODE=log` in `backend/config/.env`: activation e-mails are printed to the console (dev only).

Checks: `cd backend && npm test` (131 tests) · `npm run check` (end-to-end on a real MongoDB) · `cd frontend && npm test` ·
`./ui-check/run.sh` (real-browser journey) · `npm run audit` (route/guard table) · `npm run migrate` (clean old tutorial data)

## What this version adds over the tutorial

See `docs/security-and-fixes.md` (40 items) and `docs/auth-and-access-control.md` (how keys, tokens, middleware and every route are protected). Headlines:

* **Server-side pricing** - totals are recomputed from the database; the browser only sends product ids, quantities and a coupon name.
* **Verified payments** - Stripe PaymentIntent is re-fetched from Stripe; PayPal orders are created/captured by the backend; Stripe webhook with signature verification; `Payment` collection; one payment can pay for one checkout only; provider refunds on cancel/refund.
* **True multi-vendor orders** - one checkout -> one order per seller sharing a `checkoutId`; correct per-seller totals (the tutorial copied the full total onto every sub-order).
* **Overselling protection** - atomic stock reservation at order time, restored on cancel/refund.
* **Hardened auth** - httpOnly cookie sessions (7d, typed, revoked on password change/suspension), single-use hashed e-mail activation, CSRF origin guard, NoSQL-injection guard, rate limits, boot-time secret validation, no seller bank data leaked publicly.
* **Authorization everywhere** - ownership checks for sellers/buyers, chat membership checks, role-guarded admin routes.
* **New modules** - categories API, in-app notifications API, admin & seller analytics API, admin payment monitor, buyer order cancellation.
* **Bug fixes** that broke the tutorial (Mongoose 7 `doc.remove()`, undefined variable in event delete, `paymnentInfo` typo, withdraw without balance check, seller balance overwritten instead of incremented, review ownership check, etc).

## Honest status

**Verified here, against a real MongoDB 8 and a real headless Firefox:** backend end-to-end suite (68 scenarios), 131 backend tests
in total, 14 frontend unit tests, production build, and a 21-step browser journey (sign-up and e-mail activation, seller store,
product creation with image upload, coupon, cart, checkout, order, delivery, admin console, mobile layout) with screenshots.

**Not verified (needs your accounts):** live Stripe / PayPal / Cloudinary / SMTP calls (they are faked in tests; Stripe's webhook
signature code is real), real card payments, and the Vercel deployments themselves. Use the manual checklist in
`docs/testing-documentation.md`; limitations are listed in `docs/known-limitations.md`.
