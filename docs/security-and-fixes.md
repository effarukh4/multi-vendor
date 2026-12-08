# Security Hardening & Bug-Fix Changelog (vs. tutorial baseline)

| # | Problem in the tutorial | Fix |
|---|---|---|
| 1 | `create-order`, `get-all-orders/:id`, `get-seller-all-orders/:id`, `order-refund` had **no auth** (anyone could read any buyer's/seller's orders or create orders) | Auth + ownership checks on every order route |
| 2 | Order total, prices and shipping were taken from the browser | `services/pricing.js` recomputes everything from the DB |
| 3 | Stripe amount from client; currency `inr`; PayPal in USD | Amount computed server-side; one `CURRENCY` for both |
| 4 | PayPal never verified by the backend | Backend creates + captures + verifies amount/status/currency |
| 5 | No webhook | Signed Stripe webhook, idempotent |
| 6 | Card orders stored no payment info (`paymnentInfo` typo) | Fixed; `Payment` collection added |
| 7 | A payment could be reused for many orders | `Payment.consumed` atomic flag |
| 8 | Multi-seller checkout copied the **full** total onto each seller order | Per-seller totals that sum to the charged amount; shared `checkoutId` |
| 9 | Stock decremented only when shipped, non-atomic, in an un-awaited `forEach(async)` | Atomic `$gte` reservation at order time; restore on cancel/refund |
| 10 | Seller balance overwritten (`=`) on delivery | `$inc`; reversed on refund |
| 11 | Seller could update/refund **any** order | `order.shopId === session seller` |
| 12 | Any status string / backwards transitions accepted | Forward-only whitelist |
| 13 | `create-product`/`create-event` unauthenticated and trusted `shopId`/`sold_out` from body | `isSeller`, shop from session, field whitelist, numeric validation |
| 14 | `doc.remove()` (removed in Mongoose 7) and `1 < images.length` loop broke deletes; event delete referenced undefined `product` | `deleteOne()`, correct loop, ownership check |
| 15 | Reviews: anyone could review; duplicate detection compared string to ObjectId | Delivered-order purchase check; correct compare; identity from session |
| 16 | Chat: anyone could read any conversation / post as anyone | `isUserOrSeller` + membership checks; sender forced to session identity |
| 17 | Withdraw: no balance check, double `res` | Atomic balance check, single response |
| 18 | `isAdmin` crashed when no user; wrong status codes | Guarded, 401/403 |
| 19 | JWT errors surfaced as 400/500 | Clean 401 |
| 20 | CORS hard-coded to one URL; no helmet / rate limit; real `.env` in repo | `CLIENT_URLS` env, helmet, login/register rate limit, `.env` removed + `.env.example` |
| 21 | `Date.now()` defaults evaluated once at boot | `Date.now` (function) |
| 22 | Order stored whole user object | Snapshot of non-sensitive buyer fields only |
| 23 | Socket: no CORS config, crash/no-op when receiver offline, stale sockets after reconnect | Fixed |
| 24 | Password hash hook missing `return` -> every unrelated `save()` re-hashed (locking users out) or crashed with an unhandled rejection | Fixed; test proves hash untouched |
| 25 | Public `get-shop-info` and **every product/event embedded the full seller document** (bank/withdraw details, balance, e-mail) | `publicShop()` whitelist; `npm run migrate` cleans old data |
| 26 | Seller could create a coupon for **another shop** (e.g. 100% off) and delete anyone's coupons | shopId from session; discount 1-90%; owner-only delete |
| 27 | Plaintext password inside the e-mailed activation JWT; links hard-coded to the tutorial's domain | Random single-use token, hashed password server-side, `FRONTEND_URL` |
| 28 | `update-user-info` edited the user found by the **body** e-mail | Bound to the session user |
| 29 | Login errors revealed which e-mails exist; timing differed | Uniform error, constant-time compare |
| 30 | JWT: 90-day life, no revocation, one token type for buyers and sellers, algorithm not pinned | 7d, HS256 pinned, `typ` claim, rejected after password change or suspension |
| 31 | Session token also returned in the JSON body | Cookie only |
| 32 | Cookies hard-coded `SameSite=None` even locally; lifetime unrelated to JWT | Env-aware options; lifetime = `JWT_EXPIRES` |
| 33 | No CSRF defence with cross-site cookies | Origin guard + JSON-only parser |
| 34 | NoSQL operator injection possible through JSON/query | `noSqlGuard` + string checks |
| 35 | Image fields accepted any string (remote URLs fetched by Cloudinary) | Inline base64 PNG/JPEG/GIF/WebP < 5 MB only |
| 36 | No account suspension | `isActive` + admin endpoints, enforced on every request |
| 37 | Admin withdraw update trusted `sellerId` from body and could be run twice | Seller from stored request; atomic one-time status change |
| 38 | Weak password rules (4+ chars), no e-mail normalisation | 8-72 bytes, lower-cased e-mails |
| 39 | No secret/env validation | `validateEnv` refuses unsafe config at boot |
| 40 | Generic request ceiling and body limit missing (50 MB JSON) | Rate limits, 15 MB limit |
| 41 | Customer could pay, then lose the item before the order was created and be left charged with no order | Auto-refund when the checkout can no longer be fulfilled (409); admin refund endpoint for orphaned payments |
| 42 | Admin dashboard under-reported refunds (fully refunded payments excluded) | gross / refunded / net payment volume |
| 43 | GET endpoints answered `201 Created`; thrown validation errors were re-wrapped as 500 | correct 200s; real status codes preserved |
| 44 | Express 5: `req.body` is undefined for non-JSON requests (handlers would 500) | body normalised; guard also handles flat `a[$ne]` keys |
| 45 | `npm install` of the old frontend needed `--legacy-peer-deps` (fails on Vercel): MUI v4, react-lottie, DataGrid alpha | MUI 7 / DataGrid 8 / lottie-react, plain install |
| 46 | Redux reducers used RTK object notation (removed in RTK 2) | converted to builder syntax, unit tested |
| 47 | Payment route only mounted if the Stripe key request succeeded (blank page if API/Stripe down); `loadStripe` on every render; no 404 page; no error boundary | route tables, scoped Stripe provider, 404, error boundary |
| 48 | Activation page showed "success" before the request finished and never signed the user in; logins did hard reloads; `err.response.data` crashed on network errors | proper states + redirect, SPA login, null-safe errors |
| 49 | Payment-method rows only reacted to the tiny radio circle | whole row clickable, ARIA radio semantics |
| 50 | Marketing claims contradicting the backend ("free shipping over 100$"), tutorial branding, lorem ipsum, remote images from third-party hosts | local logo/hero/icons, truthful copy, empty states |
| 51 | "Related products" contained the product being viewed | excluded |
