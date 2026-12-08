import React, { useState } from "react";
import { useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import Footer from "../components/Layout/Footer";
import Header from "../components/Layout/Header";
import Loader from "../components/Layout/Loader";
import ProductCard from "../components/Route/ProductCard/ProductCard";
import styles from "../styles/styles";

const ProductsPage = () => {
  const [searchParams] = useSearchParams();
  const [sortBy, setSortBy] = useState("newest");
  const categoryData = searchParams.get("category");
  const { allProducts, error, isLoading } = useSelector((state) => state.products);
  const filteredProducts = categoryData === null
    ? allProducts
    : allProducts?.filter((product) => product.category === categoryData);
  const products = [...(filteredProducts || [])].sort((first, second) => {
    if (sortBy === "price-low") return first.discountPrice - second.discountPrice;
    if (sortBy === "price-high") return second.discountPrice - first.discountPrice;
    if (sortBy === "rating") return (second.ratings || 0) - (first.ratings || 0);
    if (sortBy === "popular") return (second.sold_out || 0) - (first.sold_out || 0);
    return new Date(second.createdAt || 0) - new Date(first.createdAt || 0);
  });

  return (
  <>
  {
    isLoading ? (
      <Loader />
    ) : (
      <div>
      <Header activeHeading={3} />
      <main className={`${styles.section} py-8`}>
        <div className="mb-7 flex flex-col gap-4 border-b border-gray-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-2 text-sm text-gray-500">
              <Link to="/" className="hover:text-[#3321c8]">Home</Link>
              <span aria-hidden="true">/</span>
              <span>{categoryData || "Shop"}</span>
            </nav>
            <h1 className="text-2xl font-semibold text-[#25243a] sm:text-3xl">
              {categoryData || "All products"}
            </h1>
            <p className="mt-1 text-sm text-gray-500" aria-live="polite">
              {products.length} {products.length === 1 ? "product" : "products"}
            </p>
          </div>
          <label className="flex items-center gap-3 text-sm text-gray-600">
            <span>Sort by</span>
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              className="h-10 min-w-44 rounded-md border border-gray-300 bg-white px-3 text-gray-800 focus:border-[#3321c8] focus:outline-none focus:ring-2 focus:ring-[#3321c8]/20"
            >
              <option value="newest">Newest</option>
              <option value="popular">Most popular</option>
              <option value="rating">Top rated</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
            </select>
          </label>
        </div>
        {error ? (
          <p role="alert" className="py-16 text-center text-red-700">Products couldn&apos;t load: {error}</p>
        ) : products.length > 0 ? (
          <div className="mb-12 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => <ProductCard data={product} key={product._id} />)}
          </div>
        ) : (
          <div className="mb-12 py-16 text-center">
            <h2 className="text-xl font-semibold text-gray-800">No products in this category yet</h2>
            <p className="mt-2 text-gray-500">Try another category or browse the full catalog.</p>
            <Link to="/products" className="mt-5 inline-flex rounded-md bg-[#3321c8] px-5 py-3 font-medium text-white hover:bg-[#2a1aa8]">
              Browse all products
            </Link>
          </div>
        )}
      </main>
      <Footer />
    </div>
    )
  }
  </>
  );
};

export default ProductsPage;
