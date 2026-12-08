import React, { useEffect } from "react";
import { useSelector } from "react-redux";
import styles from "../../../styles/styles";
import ProductCard from "../ProductCard/ProductCard";

const FeaturedProduct = () => {
  const { allProducts, error } = useSelector((state) => state.products);
   
  return (
    <div>
      <div className={`${styles.section}`}>
        <div className={`${styles.heading}`}>
          <h1>Featured Products</h1>
        </div>
        <div className="mb-6 grid grid-cols-2 gap-3 border-0 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {
            allProducts && allProducts.length !== 0 &&(
              <>
               {allProducts && allProducts.map((i, index) => <ProductCard data={i} key={index} />)}
              </>
            )
           }
        </div>
        {(!allProducts || allProducts.length === 0) && !error && (
          <p className="pb-12 text-center text-gray-500">No products yet. Check back soon, or be the first to <a href="/shop-create" className="text-[#3321c8] underline">open a store</a>.</p>
        )}
      </div>
    </div>
  );
};

export default FeaturedProduct;
