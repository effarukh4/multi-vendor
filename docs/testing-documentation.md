# Testing

## Three layers of automated checks (all passing when produced)

| Layer | Command | What it proves |
|---|---|---|
| Backend end-to-end `check.test.js` | `cd backend && npm run check` (needs MongoDB: `TEST_DB_URL=mongodb://127.0.0.1:27017`) | The **real app on a real database**: 68 scenarios across registration/activation, sessions, passwords, sellers, products (add/validate/delete), events, coupons, multi-vendor checkout pricing, Stripe (verified server-side, webhook signatures, replay/underpay protection, auto-refund when sold out), PayPal, overselling races (5 buyers vs 2 units), order lifecycle, cancel/refund (Stripe + PayPal), delivery balance, reviews, chat privacy, withdrawals, admin console, suspension, analytics, notifications, CSRF/NoSQL/forged tokens, Vercel entry. Only Cloudinary, SMTP and Stripe/PayPal REST calls are faked. |
| Backend unit/security | `cd backend && npm test` | 131 tests in total (the above + route-guard audit of every route, token/cookie/validators/env checks) |
| Frontend unit | `cd frontend && npm test` | 14 vitest tests (reducers, logo/footer) |
| Real browser, full stack | `./ui-check/run.sh` | 21 UI steps in headless Firefox against real backend + MongoDB: sign-up, e-mail activation, seller store, product creation with image upload, coupon, cart, checkout, order, delivery, admin console, 404, route guards, 390 px mobile layout |

Details of the original unit layer:
* 26 protected routes reject anonymous calls with 401 (orders, payments, products, events, chat, withdraw, analytics, notifications, categories)
* Forged JWT rejected · Stripe webhook rejects unsigned payload · CORS blocks unknown origin
* Route audit: every POST/PUT/DELETE has an auth guard or an allowlist entry; all `/admin` routes require `isAdmin`
* Tokens: wrong type / secret / expired / `alg=none` / HS512 / old format all rejected; cookie flags; env validator
* CSRF origin block, form-body rejection, NoSQL-operator rejection, helmet headers, data-URL image validation, no leaked seller fields, password hook regression
* Pricing: ignores browser prices, per-seller split sums to charged total, coupon scoped to its shop, stock/quantity/coupon/empty-cart validation

Frontend: production build (`npm run build`) compiles; no warnings in the files changed.

## Manual checklist (needs your Mongo/Stripe/PayPal/Cloudinary/SMTP test accounts)
Auth: [ ] buyer register+activate+login [ ] seller register+activate+login [ ] admin (via `npm run seed`) [ ] wrong password [ ] buyer cannot open seller/admin routes
Products: [ ] seller creates (images upload) [ ] seller deletes own [ ] seller A cannot delete seller B's product (expect 403) [ ] negative price/stock rejected
Checkout: [ ] cart with 2 sellers -> 2 orders, same `checkoutId`, totals sum to charge [ ] coupon discounts only its shop [ ] quantity > stock rejected
Stripe: [ ] `4242…` succeeds, order created, `Payment=Paid` [ ] `4000 0000 0000 0002` declines, no order [ ] re-posting the same `paymentRef` -> 409 [ ] webhook event received (Stripe CLI)
PayPal: [ ] sandbox buyer approves -> captured -> order created [ ] cancel at PayPal -> no order
Inventory: [ ] last unit bought by two browsers at once -> exactly one succeeds [ ] cancel restores stock
Orders: [ ] seller advances statuses; backwards change rejected [ ] other seller gets 403 [ ] buyer cancels while Processing (online payment refunded) [ ] cancel after shipping rejected
Delivery/refund: [ ] Delivered credits seller 90% [ ] buyer requests refund -> seller approves -> provider refund, stock back, balance reversed
Reviews: [ ] buyer of a delivered item can review [ ] non-buyer gets 403
Chat: [ ] buyer<->seller live [ ] third user cannot read conversation (404)
Admin: [ ] `/analytics/admin` numbers match DB [ ] `/payment/admin-all-payments` [ ] category CRUD
Deployment: [ ] `/health` [ ] cookies work cross-site over HTTPS [ ] CORS only allows your frontend

## Extra manual checks for the access-control work
[ ] Change password on device A -> device B is logged out on its next request, A stays logged in
[ ] Admin suspends a buyer/seller (`PUT /user|shop/admin-set-status/:id {"isActive":false}`) -> their next request is 403
[ ] Activation link works once, then "invalid or expired"; link older than 15 min fails
[ ] `GET /product/get-all-products` JSON contains no `withdrawMethod`, `availableBalance`, `email` under `shop`
[ ] Seller B cannot delete seller A's coupon/product/event (404/403) and cannot create a coupon for A's shop
[ ] From another origin (DevTools console on any other site) a POST to the API is rejected
[ ] Browser DevTools > Application > Cookies: `token` is HttpOnly + Secure; no token anywhere in localStorage
[ ] Run `npm run migrate` (dry-run) against any existing database, then `-- --apply`
