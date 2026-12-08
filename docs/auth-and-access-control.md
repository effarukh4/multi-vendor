# Keys, Tokens, Authentication & Authorization - how it works

## 1. Secrets and keys (what each one is, where it may live)

| Variable | What it is | Visible to browser? | Notes |
|---|---|---|---|
| `JWT_SECRET_KEY` | Signs login session tokens | **Never** | >= 32 random chars (`openssl rand -hex 32`). Rotating it logs everybody out. |
| `ACTIVATION_SECRET` | Reserved for signed e-mail tokens | Never | Must differ from `JWT_SECRET_KEY` (enforced at boot). Registration links now use random single-use tokens instead. |
| `STRIPE_API_KEY` (`pk_...`) | Stripe **publishable** key | Yes (by design) | Served at `/payment/stripeapikey`. |
| `STRIPE_SECRET_KEY` (`sk_...`) | Creates/refunds payments | **Never** | Boot fails if a `pk_` is put here or an `sk_` in the publishable slot. |
| `STRIPE_WEBHOOK_SECRET` (`whsec_...`) | Verifies webhooks really come from Stripe | Never | Unsigned webhook calls get 400. |
| `PAYPAL_CLIENT_ID` | PayPal public id | Yes | Needed by the PayPal button. |
| `PAYPAL_CLIENT_SECRET` | PayPal API secret | **Never** | Used only by the backend. |
| `CLOUDINARY_API_SECRET` | Image upload signing | Never | |
| `DB_URL` | MongoDB credentials | Never | |
| `SMPT_PASSWORD` | Mail account (app password) | Never | |

`backend/config/validateEnv.js` runs at start-up and **refuses to boot** on: missing required values, JWT/activation secret
shorter than 32 chars or reused, placeholder-looking secrets, swapped Stripe keys, `http://` frontend origins in production
(Secure cookies need HTTPS), missing `FRONTEND_URL`. It only *warns* about test keys in production / live keys in development.

Frontend env (`REACT_APP_*`) is baked into the public JS bundle, so it contains **only** URLs - never a secret.

## 2. Authentication - proving who you are

1. **Register** (buyer or seller): the server validates the input (e-mail format, password 8-72 bytes, image must be an inline
   PNG/JPEG/GIF/WebP < 5 MB), stores a *pending registration* with the password already **bcrypt-hashed**, and e-mails a link with a
   random 256-bit token. Only the token's SHA-256 is stored; the record expires after 15 minutes and is deleted atomically on first
   use (cannot be replayed). *(Before: the plaintext password sat inside the signed-but-readable JWT in the link.)*
2. **Login**: e-mail (lower-cased) + password. bcrypt always runs (even for unknown e-mails) and the error is always
   "Invalid email or password" - no account enumeration. 30 attempts / 15 min / IP. Suspended accounts get 403.
3. **Session token**: an HS256 JWT `{ id, typ: "user" | "seller", iat, exp }`, lifetime `JWT_EXPIRES` (default **7d**, was 90d), sent
   **only** in an `httpOnly` cookie - never in the JSON body, so JavaScript (and therefore XSS) can't read it.
   - buyer/admin cookie: `token`; seller cookie: `seller_token`
   - production: `Secure; SameSite=None` (cross-site SPA -> API); local dev: `SameSite=Lax`
4. **Every protected request** (`middleware/auth.js`) re-checks: signature + HS256 only + not expired + correct `typ` +
   account still exists + **not suspended** + token issued **after the last password change**.
   So: a stolen token dies when the password is changed, suspending an account takes effect immediately, and a seller token
   can never be used as a buyer token (or the reverse).
5. **Logout** clears the cookie with identical attributes. (JWTs are stateless: a copied token stays valid until it expires or the
   password changes - hence the shorter lifetime.)

## 3. Authorization - what you are allowed to do

| Layer | Rule |
|---|---|
| Role | `isAuthenticated` = any buyer/admin, `isSeller` = seller, `isAdmin("Admin")` = admin role on top of isAuthenticated, `isUserOrSeller` = chat/notifications |
| Ownership (sellers) | product / event / coupon / order / withdraw changes require `resource.shopId === session seller id` - the shop is **always taken from the session, never from the request body** |
| Ownership (buyers) | orders, refunds, cancellations, reviews, payments, addresses are bound to `req.user` |
| Conversations | only the two members can read/write; sender is forced to the session identity |
| Admin safeguards | admins can't delete/suspend admin accounts |
| Money | prices/totals computed server-side; payments verified with Stripe/PayPal; one payment = one checkout |

## 4. Request pipeline (order matters)

`helmet` (security headers) -> `CORS` allow-list (`CLIENT_URLS`) -> raw body for Stripe webhook only -> **JSON-only** body parser
(urlencoded removed) -> cookies -> **originGuard** (CSRF) -> **noSqlGuard** -> rate limits -> route -> auth middleware -> controller -> error handler.

- **CSRF**: cookies are SameSite=None in production, so every state-changing `/api/v2` request whose `Origin` header isn't in
  `CLIENT_URLS` is rejected with 403, and HTML-form posts can't reach the JSON-only parser.
- **NoSQL injection**: any key starting with `$` or containing `.` in body/query/params -> 400; login also requires string credentials.
- **Rate limits**: 600 req/min/IP overall; 30 / 15 min on login, register, activation, password change; 60 / 15 min on payments;
  30 / min on coupon-code lookups.

## 5. Data exposure rules

- Public shop endpoint and the shop snapshot embedded in products/events expose **only** name, description, avatar, address, phone, zip,
  created date. Bank/withdraw details, balance, transactions, e-mail and reset tokens never leave the server except to the owner/admin.
- `user-info/:id` returns just `{ _id, name, avatar }` and requires login.
- `password`, `resetPasswordToken`, `__v` are stripped from every User/Shop JSON response.

## 6. Verify it yourself

```bash
cd backend
npm test           # 131 tests incl. route-guard audit; npm run check = end-to-end on a real MongoDB
npm run audit      # prints the table below from the live router
```

`tests/routes.test.js` **fails the build** if any POST/PUT/DELETE route is added without an auth middleware (unless it is added to
the allowlist in `scripts/audit-routes.js` with a reason).

## 7. Route access matrix (generated)

```
GET /api/v2/analytics/admin                               isAuthenticated + isAdmin
GET /api/v2/analytics/seller                              isSeller
GET /api/v2/category/admin-all-categories                 isAuthenticated + isAdmin
POST /api/v2/category/create-category                     isAuthenticated + isAdmin
DELETE /api/v2/category/delete-category/:id               isAuthenticated + isAdmin
GET /api/v2/category/get-all-categories                   public (read)
PUT /api/v2/category/update-category/:id                  isAuthenticated + isAdmin
POST /api/v2/conversation/create-new-conversation         isUserOrSeller
GET /api/v2/conversation/get-all-conversation-seller/:id  isSeller
GET /api/v2/conversation/get-all-conversation-user/:id    isAuthenticated
PUT /api/v2/conversation/update-last-message/:id          isUserOrSeller
POST /api/v2/coupon/create-coupon-code                    isSeller
DELETE /api/v2/coupon/delete-coupon/:id                   isSeller
GET /api/v2/coupon/get-coupon-value/:name                 public (read)
GET /api/v2/coupon/get-coupon/:id                         isSeller
GET /api/v2/event/admin-all-events                        isAuthenticated + isAdmin
POST /api/v2/event/create-event                           isSeller
DELETE /api/v2/event/delete-shop-event/:id                isSeller
GET /api/v2/event/get-all-events                          public (read)
GET /api/v2/event/get-all-events/:id                      public (read)
POST /api/v2/message/create-new-message                   isUserOrSeller
GET /api/v2/message/get-all-messages/:id                  isUserOrSeller
PUT /api/v2/notification/:id/read                         isUserOrSeller
GET /api/v2/notification/my                               isUserOrSeller
PUT /api/v2/notification/read-all                         isUserOrSeller
GET /api/v2/order/admin-all-orders                        isAuthenticated + isAdmin
POST /api/v2/order/create-order                           isAuthenticated
GET /api/v2/order/get-all-orders/:userId                  isAuthenticated
GET /api/v2/order/get-seller-all-orders/:shopId           isSeller
PUT /api/v2/order/order-cancel/:id                        isAuthenticated
PUT /api/v2/order/order-refund-success/:id                isSeller
PUT /api/v2/order/order-refund/:id                        isAuthenticated
PUT /api/v2/order/update-order-status/:id                 isSeller
GET /api/v2/payment/:id                                   isAuthenticated
GET /api/v2/payment/admin-all-payments                    isAuthenticated + isAdmin
POST /api/v2/payment/admin-refund/:id                     isAuthenticated + isAdmin
POST /api/v2/payment/paypal/capture                       isAuthenticated
POST /api/v2/payment/paypal/create                        isAuthenticated
GET /api/v2/payment/paypalclientid                        public (read)
POST /api/v2/payment/process                              isAuthenticated
POST /api/v2/payment/stripe/webhook                       public (allowlisted)
GET /api/v2/payment/stripeapikey                          public (read)
GET /api/v2/product/admin-all-products                    isAuthenticated + isAdmin
PUT /api/v2/product/create-new-review                     isAuthenticated
POST /api/v2/product/create-product                       isSeller
DELETE /api/v2/product/delete-shop-product/:id            isSeller
GET /api/v2/product/get-all-products                      public (read)
GET /api/v2/product/get-all-products-shop/:id             public (read)
POST /api/v2/shop/activation                              public (allowlisted)
GET /api/v2/shop/admin-all-sellers                        isAuthenticated + isAdmin
PUT /api/v2/shop/admin-set-status/:id                     isAuthenticated + isAdmin
POST /api/v2/shop/create-shop                             public (allowlisted)
DELETE /api/v2/shop/delete-seller/:id                     isAuthenticated + isAdmin
DELETE /api/v2/shop/delete-withdraw-method/               isSeller
GET /api/v2/shop/get-shop-info/:id                        public (read)
GET /api/v2/shop/getSeller                                isSeller
POST /api/v2/shop/login-shop                              public (allowlisted)
GET /api/v2/shop/logout                                   public (read)
PUT /api/v2/shop/update-payment-methods                   isSeller
PUT /api/v2/shop/update-seller-info                       isSeller
PUT /api/v2/shop/update-shop-avatar                       isSeller
POST /api/v2/user/activation                              public (allowlisted)
GET /api/v2/user/admin-all-users                          isAuthenticated + isAdmin
PUT /api/v2/user/admin-set-status/:id                     isAuthenticated + isAdmin
POST /api/v2/user/create-user                             public (allowlisted)
DELETE /api/v2/user/delete-user-address/:id               isAuthenticated
DELETE /api/v2/user/delete-user/:id                       isAuthenticated + isAdmin
GET /api/v2/user/getuser                                  isAuthenticated
POST /api/v2/user/login-user                              public (allowlisted)
GET /api/v2/user/logout                                   public (read)
PUT /api/v2/user/update-avatar                            isAuthenticated
PUT /api/v2/user/update-user-addresses                    isAuthenticated
PUT /api/v2/user/update-user-info                         isAuthenticated
PUT /api/v2/user/update-user-password                     isAuthenticated
GET /api/v2/user/user-info/:id                            isUserOrSeller
POST /api/v2/withdraw/create-withdraw-request             isSeller
GET /api/v2/withdraw/get-all-withdraw-request             isAuthenticated + isAdmin
PUT /api/v2/withdraw/update-withdraw-request/:id          isAuthenticated + isAdmin
```
