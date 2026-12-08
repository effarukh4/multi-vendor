# Real-browser check (`ui-check/`)

Boots **MongoDB + the real backend + the built frontend + headless Firefox** and walks the journeys a visitor,
buyer, seller and admin take, saving screenshots to `ui-check/screenshots/`.

```bash
# needs: mongod, firefox, geckodriver, python3 + `pip install selenium`, node >= 20
MONGOD=/path/to/mongod FIREFOX_BIN=/path/to/firefox GECKODRIVER=/path/to/geckodriver ./ui-check/run.sh
```
Only Cloudinary is faked (so uploads work offline) and e-mails are printed to the backend log (`MAIL_MODE=log`);
everything else - API, auth cookies, CORS, database - is real. Steps (21): home/brand, 404, route guards, buyer sign-up +
activation, weak password, login errors, seller shop sign-up + activation, product creation with image upload, coupon,
browse, cart drawer, checkout, payment (cash on delivery), buyer orders, seller orders, delivery + balance,
admin console, admin-only protection, 390 px mobile layout (no horizontal scroll).
