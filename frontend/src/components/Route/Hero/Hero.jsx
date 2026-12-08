import React from "react";
import { Link } from "react-router-dom";
import { brand } from "../../../brand";

const Hero = () => (
  <section className="relative w-full overflow-hidden bg-gradient-to-br from-[#eef0ff] via-white to-[#f3e8ff]">
    <div className="absolute -top-24 -right-24 h-[380px] w-[380px] rounded-full bg-[#3321c8]/10 blur-2xl" aria-hidden="true" />
    <div className="absolute -bottom-32 left-1/3 h-[300px] w-[300px] rounded-full bg-[#f63b60]/10 blur-2xl" aria-hidden="true" />
    <div className="relative w-11/12 mx-auto min-h-[60vh] 800px:min-h-[70vh] flex items-center">
      <div className="w-full 800px:w-[60%] py-12">
        <span className="inline-block rounded-full bg-[#3321c8]/10 px-4 py-1 text-[14px] font-[500] text-[#3321c8]">
          Many sellers · one cart · one checkout
        </span>
        <h1 className="mt-5 text-[34px] leading-[1.15] 800px:text-[58px] font-[700] text-[#1b1464] font-Poppins">
          Discover products you love from independent sellers
        </h1>
        <p className="mt-5 max-w-[560px] text-[16px] 800px:text-[18px] text-[#00000099]">
          {brand.tagline} Compare prices, chat with sellers and pay securely — all in one place.
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <Link to="/products" className="rounded-xl bg-[#3321c8] px-8 py-3.5 text-white font-[500] shadow hover:bg-[#2a1aa8] transition">
            Shop now
          </Link>
          <Link to="/shop-create" className="rounded-xl border border-[#3321c8] px-8 py-3.5 text-[#3321c8] font-[500] hover:bg-[#3321c8]/5 transition">
            Become a seller
          </Link>
        </div>
      </div>
      <div className="hidden 1000px:flex w-[40%] justify-center" aria-hidden="true">
        <svg viewBox="0 0 320 320" className="w-[360px]">
          <rect x="40" y="70" width="240" height="190" rx="24" fill="#3321c8" opacity=".92" />
          <rect x="72" y="104" width="176" height="14" rx="7" fill="#fff" opacity=".9" />
          <rect x="72" y="132" width="120" height="14" rx="7" fill="#fff" opacity=".6" />
          <circle cx="104" cy="214" r="26" fill="#f63b60" />
          <rect x="146" y="196" width="102" height="14" rx="7" fill="#fff" opacity=".9" />
          <rect x="146" y="222" width="70" height="12" rx="6" fill="#fff" opacity=".6" />
          <path d="M108 70v-10a52 52 0 0 1 104 0v10" fill="none" stroke="#1b1464" strokeWidth="10" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  </section>
);

export default Hero;
