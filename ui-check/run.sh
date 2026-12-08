#!/bin/bash
# Full-stack browser check: MongoDB + real backend + built frontend + headless Firefox.
# Requires: mongod, firefox, geckodriver, python3 + selenium, node >= 20.
#   MONGOD=/path/to/mongod FIREFOX_BIN=... GECKODRIVER=... ./ui-check/run.sh [shots_dir]
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SHOTS="${1:-$ROOT/ui-check/screenshots}"
MONGOD="${MONGOD:-mongod}"
LOG=/tmp/ui-backend.log; : > "$LOG"
cleanup() { kill $BACK $FRONT 2>/dev/null; $MONGOD --dbpath /tmp/ui-mongo --shutdown >/dev/null 2>&1; }
trap cleanup EXIT

rm -rf /tmp/ui-mongo && mkdir -p /tmp/ui-mongo
$MONGOD --dbpath /tmp/ui-mongo --port 27118 --bind_ip 127.0.0.1 --fork --logpath /tmp/ui-mongod.log >/dev/null || exit 2

export NODE_ENV=DEVELOPMENT PORT=8000 DB_URL=mongodb://127.0.0.1:27118/marketplace_ui
export JWT_SECRET_KEY=ui-check-jwt-secret-0123456789abcdef0123456789 ACTIVATION_SECRET=ui-check-act-secret-fedcba9876543210fedcba9876
export CLIENT_URLS=http://localhost:3000 FRONTEND_URL=http://localhost:3000 MAIL_MODE=log RATE_LIMIT_DISABLED=true
export CLOUDINARY_NAME=x CLOUDINARY_API_KEY=x CLOUDINARY_API_SECRET=x
export STRIPE_API_KEY=pk_test_uicheck STRIPE_SECRET_KEY=sk_test_uicheck
export ADMIN_EMAIL=admin@test.com ADMIN_PASSWORD='Adm1nPass!x'

( cd "$ROOT/backend" && node scripts/seed.js >/dev/null ) || exit 3
( cd "$ROOT/backend" && node tests/ui/start-with-fakes.js >> "$LOG" 2>&1 ) & BACK=$!
( cd "$ROOT/frontend" && VITE_SERVER_URL=http://localhost:8000/api/v2 npx vite build >/dev/null 2>&1 && npx vite preview --port 3000 --strictPort >/tmp/ui-front.log 2>&1 ) & FRONT=$!

for i in $(seq 1 60); do curl -sf localhost:8000/health >/dev/null && curl -sf localhost:3000 >/dev/null && break; sleep 1; done
curl -sf localhost:8000/health >/dev/null || { echo "backend did not start"; tail -20 "$LOG"; exit 4; }
curl -sf localhost:3000 >/dev/null || { echo "frontend did not start"; tail -20 /tmp/ui-front.log; exit 5; }

python3 "$ROOT/ui-check/journey.py" "$SHOTS" "$LOG"; CODE=$?
echo "--- backend errors during the journey ---"; grep -iE "error|unhandled|exception" "$LOG" | head -10 || true
exit $CODE
