import React from "react";
import { Link } from "react-router-dom";
import Header from "../components/Layout/Header";
import Footer from "../components/Layout/Footer";

const NotFoundPage = () => (
  <div>
    <Header />
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-6">
      <p className="text-[64px] font-[700] text-[#3321c8] leading-none">404</p>
      <h1 className="mt-3 text-[24px] font-[600] text-[#000000b1]">We can't find that page</h1>
      <p className="mt-2 text-[#00000080]">The link may be broken or the page may have been removed.</p>
      <Link to="/" className="mt-6 px-6 py-3 rounded bg-black text-white">
        Continue shopping
      </Link>
    </div>
    <Footer />
  </div>
);

export default NotFoundPage;
