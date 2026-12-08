import React, { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import { Elements } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import axios from "axios";
import Store from "./redux/store";
import { loadSeller, loadUser } from "./redux/actions/user";
import { getAllProducts } from "./redux/actions/product";
import { getAllEvents } from "./redux/actions/event";
import { server } from "./server";
import Loader from "./components/Layout/Loader";
import ErrorBoundary from "./components/Layout/ErrorBoundary";
import ProtectedRoute from "./routes/ProtectedRoute";
import ProtectedAdminRoute from "./routes/ProtectedAdminRoute";
import SellerProtectedRoute from "./routes/SellerProtectedRoute";
import * as Pages from "./routes/Routes";
import * as ShopPages from "./routes/ShopRoutes";
import * as AdminPages from "./routes/AdminRoutes";
import { ShopHomePage } from "./routes/ShopHomeRoute";

const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const PaymentPage = lazy(() => import("./pages/PaymentPage"));

// ---- route tables: one line per page, grouped by who may open it ----
const publicRoutes = [
  ["/", Pages.HomePage],
  ["/login", Pages.LoginPage],
  ["/sign-up", Pages.SignupPage],
  ["/activation/:activation_token", Pages.ActivationPage],
  ["/seller/activation/:activation_token", Pages.SellerActivationPage],
  ["/products", Pages.ProductsPage],
  ["/product/:id", Pages.ProductDetailsPage],
  ["/best-selling", Pages.BestSellingPage],
  ["/events", Pages.EventsPage],
  ["/faq", Pages.FAQPage],
  ["/order/success", Pages.OrderSuccessPage],
  ["/shop/preview/:id", ShopPages.ShopPreviewPage],
  ["/shop-create", Pages.ShopCreatePage],
  ["/shop-login", Pages.ShopLoginPage],
];

const buyerRoutes = [
  ["/checkout", Pages.CheckoutPage],
  ["/profile", Pages.ProfilePage],
  ["/inbox", Pages.UserInbox],
  ["/user/order/:id", Pages.OrderDetailsPage],
  ["/user/track/order/:id", Pages.TrackOrderPage],
];

const sellerRoutes = [
  ["/shop/:id", ShopHomePage],
  ["/settings", ShopPages.ShopSettingsPage],
  ["/dashboard", ShopPages.ShopDashboardPage],
  ["/dashboard-create-product", ShopPages.ShopCreateProduct],
  ["/dashboard-products", ShopPages.ShopAllProducts],
  ["/dashboard-orders", ShopPages.ShopAllOrders],
  ["/dashboard-refunds", ShopPages.ShopAllRefunds],
  ["/order/:id", ShopPages.ShopOrderDetails],
  ["/dashboard-create-event", ShopPages.ShopCreateEvents],
  ["/dashboard-events", ShopPages.ShopAllEvents],
  ["/dashboard-coupouns", ShopPages.ShopAllCoupouns],
  ["/dashboard-withdraw-money", ShopPages.ShopWithDrawMoneyPage],
  ["/dashboard-messages", ShopPages.ShopInboxPage],
];

const adminRoutes = [
  ["/admin/dashboard", AdminPages.AdminDashboardPage],
  ["/admin-users", AdminPages.AdminDashboardUsers],
  ["/admin-sellers", AdminPages.AdminDashboardSellers],
  ["/admin-orders", AdminPages.AdminDashboardOrders],
  ["/admin-products", AdminPages.AdminDashboardProducts],
  ["/admin-events", AdminPages.AdminDashboardEvents],
  ["/admin-withdraw-request", AdminPages.AdminDashboardWithdraw],
];

const guarded = (Guard, routes) =>
  routes.map(([path, Page]) => (
    <Route key={path} path={path} element={<Guard><Page /></Guard>} />
  ));

// Stripe Elements only wraps the payment page, and the app works even if Stripe is not configured.
const StripePayment = ({ stripePromise, failed }) => {
  if (failed) {
    return (
      <div className="min-h-screen flex items-center justify-center text-center px-6">
        <p className="text-[#00000099]">Card payments are currently unavailable. Please choose another method or try later.</p>
      </div>
    );
  }
  if (!stripePromise) return <Loader />;
  return (
    <Elements stripe={stripePromise}>
      <PaymentPage />
    </Elements>
  );
};

const App = () => {
  const [stripePromise, setStripePromise] = useState(null);
  const [stripeFailed, setStripeFailed] = useState(false);

  useEffect(() => {
    Store.dispatch(loadUser());
    Store.dispatch(loadSeller());
    Store.dispatch(getAllProducts());
    Store.dispatch(getAllEvents());

    axios
      .get(`${server}/payment/stripeapikey`)
      .then(({ data }) => (data.stripeApikey ? setStripePromise(loadStripe(data.stripeApikey)) : setStripeFailed(true)))
      .catch(() => setStripeFailed(true));
  }, []);

  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Suspense fallback={<Loader />}>
          <Routes>
            {publicRoutes.map(([path, Page]) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            {guarded(ProtectedRoute, buyerRoutes)}
            <Route
              path="/payment"
              element={
                <ProtectedRoute>
                  <StripePayment stripePromise={stripePromise} failed={stripeFailed} />
                </ProtectedRoute>
              }
            />
            {guarded(SellerProtectedRoute, sellerRoutes)}
            {guarded(ProtectedAdminRoute, adminRoutes)}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
      <ToastContainer
        position="bottom-center"
        autoClose={5000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="dark"
      />
    </BrowserRouter>
  );
};

export default App;
