const mongoose = require("mongoose");
const Product = require("../model/product");
const Coupon = require("../model/coupounCode");
const ErrorHandler = require("../utils/ErrorHandler");

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const shippingRate = () => (process.env.SHIPPING_RATE !== undefined ? Number(process.env.SHIPPING_RATE) : 0.1);

/**
 * Server-side checkout calculation. NEVER trusts prices/totals from the browser:
 * only product ids + quantities (and a coupon name) are used; prices, stock and
 * seller come from the database.
 *
 * Returns { groups:[{shopId, items, itemsPrice, shippingPrice, discountPrice, totalPrice}], totalPrice, couponCode }
 * One group = one seller = one Order document.
 */
async function buildCheckout(cartInput, couponName) {
  if (!Array.isArray(cartInput) || cartInput.length === 0) {
    throw new ErrorHandler("Your cart is empty", 400);
  }

  const qtyById = new Map();
  for (const it of cartInput) {
    const id = String(it && it._id);
    const qty = Number(it && it.qty);
    if (!mongoose.isValidObjectId(id)) throw new ErrorHandler("Invalid product in cart", 400);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) throw new ErrorHandler("Invalid quantity in cart", 400);
    qtyById.set(id, (qtyById.get(id) || 0) + qty);
  }

  const ids = [...qtyById.keys()];
  const products = await Product.find({ _id: { $in: ids } });
  if (products.length !== ids.length) {
    throw new ErrorHandler("One or more products in your cart are no longer available", 409);
  }

  const byShop = new Map();
  for (const p of products) {
    const qty = qtyById.get(String(p._id));
    if (p.stock < qty) {
      throw new ErrorHandler(`"${p.name}" has only ${p.stock} item(s) in stock`, 409);
    }
    const item = {
      _id: String(p._id),
      name: p.name,
      images: p.images,
      qty,
      discountPrice: p.discountPrice,
      originalPrice: p.originalPrice,
      shopId: p.shopId,
      shop: p.shop,
    };
    if (!byShop.has(p.shopId)) byShop.set(p.shopId, []);
    byShop.get(p.shopId).push(item);
  }

  let coupon = null;
  if (couponName) {
    coupon = await Coupon.findOne({ name: String(couponName) });
    if (!coupon) throw new ErrorHandler("Coupon code doesn't exist", 400);
    if (!byShop.has(coupon.shopId)) throw new ErrorHandler("Coupon code is not valid for the products in your cart", 400);
  }

  const rate = shippingRate();
  const groups = [];
  let exactGrand = 0;
  for (const [shopId, items] of byShop) {
    const itemsPrice = items.reduce((a, i) => a + i.qty * i.discountPrice, 0);
    const shipping = itemsPrice * rate;
    const discount = coupon && coupon.shopId === shopId ? (itemsPrice * coupon.value) / 100 : 0;
    const total = itemsPrice + shipping - discount;
    exactGrand += total;
    groups.push({
      shopId,
      items,
      itemsPrice: round2(itemsPrice),
      shippingPrice: round2(shipping),
      discountPrice: round2(discount),
      totalPrice: round2(total),
    });
  }

  // absorb rounding drift so the per-seller totals always add up to the charged total
  const totalPrice = round2(exactGrand);
  const drift = round2(totalPrice - groups.reduce((a, g) => a + g.totalPrice, 0));
  if (drift !== 0) groups[groups.length - 1].totalPrice = round2(groups[groups.length - 1].totalPrice + drift);

  return { groups, totalPrice, couponCode: coupon ? coupon.name : undefined };
}

module.exports = { buildCheckout, round2 };
