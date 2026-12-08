# Frontend (React 19 + Vite)

```bash
cp .env.example .env     # VITE_SERVER_URL, VITE_SOCKET_URL (and optionally VITE_BRAND_NAME)
npm install              # plain install - no --legacy-peer-deps needed
npm run dev              # http://localhost:3000
npm test                 # vitest unit tests
npm run build            # -> dist/  (deploy to Vercel as a Vite project)
```

Stack: React 19, Vite 7, React Router 7, Redux Toolkit 2 / react-redux 9, MUI 7 + DataGrid 8, Tailwind 3.4,
Stripe (react-stripe-js 4), PayPal (react-paypal-js 8), Socket.IO client, React-Toastify 11.

Structure
```
src/
  main.jsx            entry (createRoot, axios sends the httpOnly session cookie)
  App.jsx             route tables (public / buyer / seller / admin), lazy pages, error boundary, 404
  brand.js            store name + tagline (rename here or via VITE_BRAND_NAME)
  server.js           API / socket URLs from VITE_* env
  routes/             lazy page modules + guards (ProtectedRoute, SellerProtectedRoute, ProtectedAdminRoute)
  pages/  components/ UI
  redux/              actions + reducers (Redux Toolkit 2 builder syntax)
```
Branding, logo, hero, footer and category icons are local (no third-party image hosts).
Only variables prefixed `VITE_` reach the browser - never put a secret in them.
