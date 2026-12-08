# Case Study - Multi-Vendor E-commerce Platform (MERN)

## 1. Problem
Small sellers need a shared marketplace; buyers want one cart across sellers; operators need oversight.

## 2. Goals
Multi-role auth · seller stores & products · one checkout across sellers · verified payments (Stripe, PayPal, COD) · order lifecycle with refunds · inventory integrity · chat · admin control.

## 3. Architecture
React SPA ⇄ Express REST API ⇄ MongoDB; Cloudinary for images; Stripe/PayPal for payments; Socket.IO server for live chat. Cookie-based JWT sessions (`token` buyer/admin, `seller_token` seller).

## 4. Key design decisions
1. **Parent/child orders** - a checkout creates one `Order` per seller sharing `checkoutId`; sellers only ever see their own; buyer sees all.
2. **Server is the source of truth** - prices, shipping, coupon and totals are recomputed server-side; only ids/quantities cross the wire.
3. **Payment verification** - the backend asks Stripe/PayPal, never believes the browser; `Payment` records are single-use.
4. **Atomic inventory** - `updateOne({stock:{$gte:qty}}, {$inc})` prevents overselling without needing transactions.
5. **Compensating actions** over transactions to stay compatible with any MongoDB deployment.

## 5. Challenges & solutions
See `docs/security-and-fixes.md` (23 concrete defects found in the baseline and how each was fixed).

## 6. Testing
See `docs/testing-documentation.md`.

## 7. Deployment
See `docs/deployment-guide.md`.

## 8. Screenshots
_Add after running the app: home, product, cart, checkout, payment, seller dashboard, admin dashboard, chat._

## 9. Future work
Transactions + reconciliation job · UI for categories/notifications/analytics · e-mail & push notifications · seller approval workflow · per-item returns · search/indexing · code splitting.
