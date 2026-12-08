# API Documentation  (base: `/api/v2`)

Auth: httpOnly cookies. `token` = buyer/admin session, `seller_token` = seller session.
Errors: `{ "success": false, "message": "..." }`.

Legend: 🌐 public · 👤 buyer · 🏪 seller · 🛡 admin

## Users `/user`
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | /create-user, /activation | 🌐 | Register + e-mail activation |
| POST | /login-user | 🌐 | Login (rate limited) |
| GET | /getuser, /logout | 👤 | Session |
| PUT | /update-user-info, /update-avatar, /update-user-addresses, /update-user-password | 👤 | Profile |
| DELETE | /delete-user-address/:id | 👤 | |
| GET | /admin-all-users · DELETE /delete-user/:id | 🛡 | |

## Shops (sellers) `/shop`
| Method | Path | Auth |
|---|---|---|
| POST | /create-shop, /activation, /login-shop | 🌐 |
| GET | /getSeller, /logout | 🏪 |
| PUT | /update-shop-avatar, /update-seller-info, /update-payment-methods | 🏪 |
| GET | /get-shop-info/:id | 🌐 |
| GET | /admin-all-sellers · DELETE /delete-seller/:id | 🛡 |

## Products `/product`
| Method | Path | Auth |
|---|---|---|
| GET | /get-all-products, /get-all-products-shop/:id | 🌐 |
| POST | /create-product | 🏪 (shop taken from session) |
| DELETE | /delete-shop-product/:id | 🏪 owner only |
| PUT | /create-new-review | 👤 only if the order is **Delivered** and contains the product |
| GET | /admin-all-products | 🛡 |

## Categories `/category`
GET /get-all-categories 🌐 · GET /admin-all-categories, POST /create-category, PUT /update-category/:id, DELETE /delete-category/:id 🛡

## Checkout & payments `/payment`
| Method | Path | Auth | Body → Result |
|---|---|---|---|
| POST | /process | 👤 | `{cart:[{_id,qty}], couponCode?}` → Stripe `client_secret`, `paymentIntentId`, server `amount` |
| POST | /stripe/webhook | Stripe signature | updates `Payment.status` (idempotent) |
| POST | /paypal/create | 👤 | same body → `paypalOrderId`, `amount` |
| POST | /paypal/capture | 👤 | `{paypalOrderId}` → captured + amount/currency verified |
| GET | /stripeapikey, /paypalclientid | 🌐 | publishable config |
| GET | /:id | 👤 owner | payment details |
| GET | /admin-all-payments | 🛡 | |
| POST | /admin-refund/:id | 🛡 | refund a payment that was captured but never became an order |

## Orders `/order`
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /create-order | 👤 | `{cart:[{_id,qty}], shippingAddress, couponCode?, paymentMethod:"Stripe"|"Paypal"|"Cash On Delivery", paymentRef}` → creates **one order per seller** (`checkoutId` shared) |
| GET | /get-all-orders/:userId | 👤 self | |
| GET | /get-seller-all-orders/:shopId | 🏪 self | |
| PUT | /update-order-status/:id | 🏪 owner | forward-only: Processing → Transferred to delivery partner → Shipping → Received → On the way → Delivered |
| PUT | /order-cancel/:id | 👤 owner | only while *Processing*; restores stock; refunds online payment |
| PUT | /order-refund/:id | 👤 owner | only when *Delivered* → "Processing refund" |
| PUT | /order-refund-success/:id | 🏪 owner | `{status:"Refund Success"}`; provider refund, stock restored, seller balance reversed |
| GET | /admin-all-orders | 🛡 | |

## Other
| Path | Auth | Purpose |
|---|---|---|
| `/conversation/*`, `/message/*` | 👤/🏪 | only participants of a conversation may read/write it |
| `/notification/my`, PUT `/notification/read-all`, PUT `/notification/:id/read` | 👤/🏪 | in-app notifications (order placed, new order, status change, low stock, refunds) |
| `/analytics/admin` | 🛡 | users, sellers, products, orders by status, delivered revenue, gross/refunded/net payment volume, top sellers, low-stock count |
| `/analytics/seller` | 🏪 | totals, pending/completed, sales, best sellers, low stock, recent orders |
| `/coupon/*`, `/event/*`, `/withdraw/*` | mixed | seller coupons/events, withdraw requests (balance-checked, atomic) |

## Pricing rules (server)
`items = Σ qty × product.discountPrice` per seller · `shipping = items × SHIPPING_RATE (10%)` ·
coupon `value`% applies to the coupon shop's items · `total = items + shipping − discount`.
Seller earns `total × 90%` when an order is **Delivered**.
