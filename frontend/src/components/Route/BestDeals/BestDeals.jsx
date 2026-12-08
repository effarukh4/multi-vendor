import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import styles from "../../../styles/styles";
import ProductCard from "../ProductCard/ProductCard";

const BestDeals = () => {
  const [data, setData] = useState([]);
  const { allProducts, error, isLoading } = useSelector((state) => state.products);
  useEffect(() => {
    const allProductsData = allProducts ? [...allProducts] : [];
    const sortedData = allProductsData?.sort((a,b) => b.sold_out - a.sold_out); 
    const firstFive = sortedData && sortedData.slice(0, 5);
    setData(firstFive);
  }, [allProducts]);
  

  return (
    <div>
      <div className={`${styles.section}`}>
        <div className={`${styles.heading}`}>
          <h1>Best Deals</h1>
        </div>
        <div className="grid grid-cols-1 gap-[20px] md:grid-cols-2 md:gap-[25px] lg:grid-cols-4 lg:gap-[25px] xl:grid-cols-5 xl:gap-[30px] mb-6 border-0">
           {
            data && data.length !== 0 &&(
              <>
               {data && data.map((i, index) => <ProductCard data={i} key={index} />)}
              </>
            )
           }
        </div>
        {isLoading && <p role="status" className="pb-12 text-center text-gray-500">Loading products...</p>}
        {!isLoading && error && (
          <p role="alert" className="pb-12 text-center text-red-600">Products couldn&apos;t load: {error}</p>
        )}
        {!isLoading && !error && (!data || data.length === 0) && (
          <p className="pb-12 text-center text-gray-500">No products yet. Check back soon, or be the first to <a href="/shop-create" className="text-[#3321c8] underline">open a store</a>.</p>
        )}
      </div>
    </div>
  );
};

export default BestDeals;
