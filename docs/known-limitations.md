# Known limitations / not done

Be upfront about these in your submission:

* **Not exercised against live services** (MongoDB, Stripe, PayPal, Cloudinary, SMTP). Logic is unit-tested; end-to-end flows need the manual checklist.
* **No transactions**: stock reservation, payment consumption and order creation use compensating actions (rollback code paths), not multi-document transactions. If the process dies mid-order, stock could stay reserved; a reconciliation job would harden this.
* **UI for new APIs is not built**: categories (the UI still uses the static list in `frontend/src/static/data.jsx`), notifications (API + DB only; no bell/page), admin analytics & payment monitor, seller analytics. They are ready to be consumed.
* **Real-time order notifications** are stored via REST; the socket server relays chat and has a generic `notify` event, but the backend does not push to it yet.
* **No e-mail notifications** for orders (Nodemailer is only used for activation/withdraw).
* **No seller approval workflow, password reset, or account suspend/activate** (not present in the tutorial; admin can delete users/sellers).
* Wishlist and cart live in the browser (localStorage) as in the tutorial.
* **Sessions are stateless JWTs**: a copied token works until expiry (7d) or the next password change; there is no "log out everywhere" button or server-side session list. No password-reset flow, MFA or login lockout per account (only per-IP rate limits).
* **Seller bank details are stored unencrypted** in MongoDB (as in the tutorial); encrypt at rest / use Stripe Connect payouts for real money.
* Socket connections are not authenticated; message *content* is protected by the REST API, the socket only relays live events.
* Returns (physical) are modelled as the tutorial's refund flow only; no partial refunds per item.
* Frontend: routes are code-split (initial JS ~100 kB gzip); the DataGrid/MUI chunk (~215 kB gzip) loads only on dashboards. Tailwind is on 3.4 (v4 needs a config migration). Some seller screens still use `window.location.reload()` after saving instead of refetching.
* **Backend on Vercel** is supported but limited (4.5 MB request cap for base64 images, webhook body handling, cold starts) - see `deployment-guide.md`; Render/Railway is recommended for the API.
* The browser check was run on Firefox only (no Chrome/Safari available here); screenshots live in `ui-check/`.
