# Deployment Guide

| Part | Recommended host | Why |
|---|---|---|
| Frontend (Vite SPA) | **Vercel** | static build, global CDN, free tier |
| Backend API | **Render / Railway / Fly** (persistent Node) - or Vercel (see caveats) | webhooks, large uploads |
| Socket.IO server | **Render / Railway / Fly** | needs a long-lived process; **cannot run on Vercel** |
| Database | **MongoDB Atlas** | |

## 1. Database
Create an Atlas cluster + database user, allow network access, copy the connection string into `DB_URL`.

## 2. Backend
Environment variables: see `backend/config/.env.example` (the server **refuses to start** in production with weak or
missing secrets, swapped Stripe keys, or non-https `CLIENT_URLS`). Required in production: `FRONTEND_URL`, `CLIENT_URLS`
(exact frontend origin(s), comma separated, no trailing slash - add every domain incl. custom domain; wildcards are not supported).

### Option A - Render (recommended)
`render.yaml` is a Blueprint: root `backend`, `npm install`, `npm start`, health check `/health`. Node >= 20.

### Option B - Vercel (serverless)
`backend/vercel.json` + `backend/api/index.js` run the Express app as one serverless function (DB connection is reused
across warm invocations). Create a **separate Vercel project with Root Directory = `backend`** and set the same env vars.
Known limits of serverless you must accept (or choose Option A):
* **Request bodies are capped at ~4.5 MB** by Vercel. Product/avatar images are sent as base64 JSON (up to 15 MB on other hosts),
  so large photos fail. Resize images in the browser or use Option A.
* **Stripe webhook**: Vercel may consume the request body before Express reads it, which breaks signature verification.
  If webhooks fail, point Stripe's webhook at a Render/Railway deployment instead (orders do not depend on it - they are verified
  by re-fetching the payment from Stripe - the webhook only keeps payment records in sync).
* Cold starts add latency; functions time out after 30 s (`maxDuration`).

After deploy: `GET https://<api>/health` -> `{"status":"ok"}`; then once: `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed`.
If you have data from the original tutorial: `npm run migrate` (dry run) then `npm run migrate -- --apply`.

## 3. Stripe webhook
Dashboard -> Developers -> Webhooks -> endpoint `https://<api>/api/v2/payment/stripe/webhook`, events
`payment_intent.succeeded`, `payment_intent.processing`, `payment_intent.payment_failed`, `charge.refunded`;
put the signing secret in `STRIPE_WEBHOOK_SECRET`.

## 4. Socket server (Render/Railway/Fly)
Root `socket`, `npm start`, env `CLIENT_URLS` = the frontend origin. The app works without it (chat just shows no live updates).

## 5. Frontend on Vercel
1. Import the repo, **Root Directory = `frontend`**, Framework preset **Vite** (auto-detected; `frontend/vercel.json` is included).
2. Environment variables (Production *and* Preview):
   `VITE_SERVER_URL=https://<api-host>/api/v2` and `VITE_SOCKET_URL=https://<socket-host>` (optional `VITE_BRAND_NAME`).
3. Deploy. `npm install` is a plain install (no peer-dependency flags needed); Node 20+.
4. Client-side routes work via the rewrite in `vercel.json`; hashed assets are cached immutably; basic security headers are set.

## 6. Cookies / CORS
Auth cookies are `httpOnly; Secure; SameSite=None` in production, so frontend and API must both be **HTTPS**.
If login works locally but not in production, check `CLIENT_URLS` (exact origin), then `VITE_SERVER_URL`.
Safari/Brave block third-party cookies by default: for the most reliable sessions put the API on a sub-domain of the same
site as the frontend (e.g. `shop.example.com` and `api.example.com`) - then the cookie is first-party.

## 7. Post-deploy checklist
`/health` ok - register + activation e-mail arrives (set real `SMPT_*`, **not** `MAIL_MODE=log`) - login persists after refresh -
test card `4242 4242 4242 4242` creates an order - rotate every secret that was ever committed (the original tutorial zip
contained live-looking Stripe keys).
