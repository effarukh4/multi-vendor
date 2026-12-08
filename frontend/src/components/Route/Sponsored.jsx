import React from "react";
import { Link } from "react-router-dom";
import styles from "../../styles/styles";
import { brand } from "../../brand";

const Sponsored = () => (
  <section className={`${styles.section} mb-12`}>
    <div className="rounded-2xl bg-gradient-to-r from-[#1b1464] to-[#3321c8] px-6 py-10 800px:px-12 text-white flex flex-col 800px:flex-row items-start 800px:items-center justify-between gap-6">
      <div>
        <h2 className="text-[26px] 800px:text-[32px] font-[700] font-Poppins">Have something to sell?</h2>
        <p className="mt-2 max-w-[520px] text-white/80">
          Open your own store on {brand.name} in minutes. Reach new customers, manage orders and get paid.
        </p>
      </div>
      <Link to="/shop-create" className="rounded-xl bg-white px-8 py-3.5 font-[600] text-[#1b1464] hover:bg-gray-100 transition">
        Open your store
      </Link>
    </div>
  </section>
);

export default Sponsored;
