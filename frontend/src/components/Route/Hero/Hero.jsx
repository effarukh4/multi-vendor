import React from "react";
import { Link } from "react-router-dom";
import { brand } from "../../../brand";
import ProductImage from "../../Products/ProductImage";

const Hero = () => (
  <section className="w-full bg-white">
    <div className="mx-auto grid w-11/12 grid-cols-1 items-center gap-7 py-8 md:min-h-[500px] md:grid-cols-[1.05fr_0.95fr] md:gap-10 md:py-12">
      <div className="py-2 md:py-8">
        <span className="inline-block rounded-full bg-[#3321c8]/10 px-4 py-1 text-[14px] font-[500] text-[#3321c8]">
          Many sellers · one cart · one checkout
        </span>
        <h1 className="mt-5 max-w-[620px] text-[34px] leading-[1.15] font-[700] text-[#1b1464] font-Poppins md:text-[52px]">
          Discover products you love from independent sellers
        </h1>
        <p className="mt-5 max-w-[560px] text-[16px] 800px:text-[18px] text-[#00000099]">
          {brand.tagline} Compare prices, chat with sellers and pay securely — all in one place.
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <Link to="/products" className="rounded-md bg-[#3321c8] px-7 py-3.5 text-white font-[500] shadow-sm transition hover:bg-[#2a1aa8]">
            Shop now
          </Link>
          <Link to="/shop-create" className="rounded-md border border-[#3321c8] px-7 py-3.5 text-[#3321c8] font-[500] transition hover:bg-[#3321c8]/5">
            Become a seller
          </Link>
        </div>
      </div>
      <div className="h-[190px] overflow-hidden rounded-md bg-[#f0f1f5] sm:h-[260px] md:h-[390px]">
        <ProductImage
          src="https://images.unsplash.com/photo-1607082349566-187342175e2f?auto=format&fit=crop&w=1200&q=85"
          alt="A selection of products ready to shop"
          loading="eager"
          className="h-full w-full object-cover"
        />
      </div>
    </div>
  </section>
);

export default Hero;
