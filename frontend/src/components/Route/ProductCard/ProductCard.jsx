import React, { useState } from "react";
import {
  AiFillHeart,
  AiFillStar,
  AiOutlineEye,
  AiOutlineHeart,
  AiOutlineShoppingCart,
  AiOutlineStar,
} from "react-icons/ai";
import { Link } from "react-router-dom";
import styles from "../../../styles/styles";
import { useDispatch, useSelector } from "react-redux";
import ProductDetailsCard from "../ProductDetailsCard/ProductDetailsCard";
import {
  addToWishlist,
  removeFromWishlist,
} from "../../../redux/actions/wishlist";
import { useEffect } from "react";
import { addTocart } from "../../../redux/actions/cart";
import { toast } from "react-toastify";
import Ratings from "../../Products/Ratings";
import ProductImage from "../../Products/ProductImage";

const ProductCard = ({ data,isEvent }) => {
  const { wishlist } = useSelector((state) => state.wishlist);
  const { cart } = useSelector((state) => state.cart);
  const [click, setClick] = useState(false);
  const [open, setOpen] = useState(false);
  const dispatch = useDispatch();

  useEffect(() => {
    if (wishlist && wishlist.find((i) => i._id === data._id)) {
      setClick(true);
    } else {
      setClick(false);
    }
  }, [wishlist]);

  const removeFromWishlistHandler = (data) => {
    setClick(!click);
    dispatch(removeFromWishlist(data));
  };

  const addToWishlistHandler = (data) => {
    setClick(!click);
    dispatch(addToWishlist(data));
  };

  const addToCartHandler = (id) => {
    const isItemExists = cart && cart.find((i) => i._id === id);
    if (isItemExists) {
      toast.error("Item already in cart!");
    } else {
      if (data.stock < 1) {
        toast.error("Product stock limited!");
      } else {
        const cartData = { ...data, qty: 1 };
        dispatch(addTocart(cartData));
        toast.success("Item added to cart successfully!");
      }
    }
  };

  return (
    <>
      <article className="relative flex h-full min-h-[350px] flex-col rounded-lg border border-gray-100 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
        <Link className="block overflow-hidden rounded-md bg-[#f0f1f5]" to={`${isEvent === true ? `/product/${data._id}?isEvent=true` : `/product/${data._id}`}`}>
          <ProductImage
            src={data.images?.[0]?.url}
            alt={data.name}
            className="h-[150px] w-full object-cover sm:h-[170px]"
          />
        </Link>
        <Link className="mt-3 text-sm text-gray-500 hover:text-[#3321c8]" to={`/shop/preview/${data?.shop?._id}`}>
          {data.shop?.name}
        </Link>
        <Link to={`${isEvent === true ? `/product/${data._id}?isEvent=true` : `/product/${data._id}`}`}>
          <h4 className="mt-1 min-h-10 pb-1 font-[500] leading-5">
            {data.name.length > 40 ? data.name.slice(0, 40) + "..." : data.name}
          </h4>

          <div className="flex">
            <Ratings rating={data?.ratings} />
          </div>

          <div className="flex items-center justify-between gap-2 py-2">
            <div className="flex">
              <h5 className={`${styles.productDiscountPrice}`}>
                {data.originalPrice === 0
                  ? data.originalPrice
                  : data.discountPrice}
                $
              </h5>
              <h4 className={`${styles.price}`}>
                {data.originalPrice ? data.originalPrice + " $" : null}
              </h4>
            </div>
            <span className="whitespace-nowrap text-sm font-[400] text-[#39865a]">
              {data?.sold_out} sold
            </span>
          </div>
        </Link>

        <div className="absolute right-5 top-5 flex flex-col gap-2">
          {click ? (
            <button type="button" className="rounded-full bg-white p-2 shadow" aria-label="Remove from wishlist" title="Remove from wishlist" onClick={() => removeFromWishlistHandler(data)}>
              <AiFillHeart size={20} color="red" />
            </button>
          ) : (
            <button type="button" className="rounded-full bg-white p-2 shadow" aria-label="Add to wishlist" title="Add to wishlist" onClick={() => addToWishlistHandler(data)}>
              <AiOutlineHeart size={20} />
            </button>
          )}
          <button type="button" className="rounded-full bg-white p-2 shadow" aria-label="Quick view" title="Quick view" onClick={() => setOpen(!open)}>
            <AiOutlineEye size={20} />
          </button>
          <button type="button" className="rounded-full bg-white p-2 shadow" aria-label="Add to cart" title="Add to cart" onClick={() => addToCartHandler(data._id)}>
            <AiOutlineShoppingCart size={20} />
          </button>
          {open ? <ProductDetailsCard setOpen={setOpen} data={data} /> : null}
        </div>
      </article>
    </>
  );
};

export default ProductCard;
