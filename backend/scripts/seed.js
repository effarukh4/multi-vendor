// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/seed.js
require("dotenv").config({ path: "config/.env", quiet: true });
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const User = require("../model/user");
const Category = require("../model/category");
const Shop = require("../model/shop");
const Product = require("../model/product");

const categories = [
  "Computers and Laptops",
  "Cosmetics and Body Care",
  "Accessories",
  "Clothing",
  "Shoes",
  "Gifts",
  "Pet Care",
  "Mobile and Tablets",
  "Music and Instruments",
  "Others",
];

const demoProducts = [
  { name: "Lightweight Laptop", category: categories[0], originalPrice: 899, discountPrice: 799, stock: 12, ratings: 4.7, image: "photo-1496181133206-80ce9b88a853" },
  { name: "Daily Hydration Skincare Set", category: categories[1], originalPrice: 42, discountPrice: 34, stock: 20, ratings: 4.6, image: "photo-1608248543803-ba4f8c70ae0b" },
  { name: "Minimalist Everyday Watch", category: categories[2], originalPrice: 75, discountPrice: 59, stock: 18, ratings: 4.5, image: "photo-1523275335684-37898b6baf30" },
  { name: "Classic Cotton T-Shirt", category: categories[3], originalPrice: 32, discountPrice: 24, stock: 30, ratings: 4.8, image: "photo-1521572163474-6864f9cf17ab" },
  { name: "Everyday Running Shoes", category: categories[4], originalPrice: 110, discountPrice: 89, stock: 15, ratings: 4.7, image: "photo-1542291026-7eec264c27ff" },
  { name: "Handwrapped Gift Box", category: categories[5], originalPrice: 38, discountPrice: 29, stock: 25, ratings: 4.4, image: "photo-1513201099705-a9746e1e201f" },
  { name: "Comfort Pet Bed", category: categories[6], originalPrice: 54, discountPrice: 44, stock: 10, ratings: 4.8, image: "photo-1450778869180-41d0601e046e" },
  { name: "Pocket Smartphone", category: categories[7], originalPrice: 699, discountPrice: 649, stock: 8, ratings: 4.6, image: "photo-1511707171634-5f897ff02aa9" },
  { name: "Studio Over-Ear Headphones", category: categories[8], originalPrice: 120, discountPrice: 95, stock: 14, ratings: 4.7, image: "photo-1505740420928-5e560c06d30e" },
  { name: "Compact Digital Camera", category: categories[9], originalPrice: 480, discountPrice: 425, stock: 6, ratings: 4.5, image: "photo-1516035069371-29a1b244cc32" },
];

(async () => {
  await mongoose.connect(process.env.DB_URL);

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const existing = await User.findOne({ email });
    if (existing) {
      existing.role = "Admin";
      await existing.save({ validateBeforeSave: false });
      console.log(`Existing user ${email} promoted to Admin`);
    } else {
      await User.create({ name: "Admin", email, password, role: "Admin", avatar: { public_id: "seed", url: "https://via.placeholder.com/150" } });
      console.log(`Admin ${email} created`);
    }
  } else {
    console.log("ADMIN_EMAIL/ADMIN_PASSWORD not set - skipping admin");
  }

  for (const name of categories) await Category.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  console.log(`Categories ensured (${categories.length})`);

  let demoShop = await Shop.findOne({ email: "demo-store@marketplace.invalid" });
  if (!demoShop) {
    demoShop = await Shop.create({
      name: "Marketplace Demo Store",
      email: "demo-store@marketplace.invalid",
      password: crypto.randomBytes(32).toString("hex"),
      description: "Sample catalog products across every marketplace category.",
      address: "Online",
      phoneNumber: 1000000000,
      zipCode: 0,
      avatar: { public_id: "demo-store", url: "https://placehold.co/240x240?text=Demo+Store" },
    });
  }

  const shopId = String(demoShop._id);
  const shop = { _id: shopId, name: demoShop.name, avatar: demoShop.avatar };
  let insertedProducts = 0;
  for (const item of demoProducts) {
    const result = await Product.updateOne(
      { shopId, name: item.name },
      {
        $setOnInsert: {
          name: item.name,
          description: `Sample catalog listing for ${item.category}. Replace this demo item with a seller listing.`,
          category: item.category,
          tags: "demo",
          originalPrice: item.originalPrice,
          discountPrice: item.discountPrice,
          stock: item.stock,
          images: [{ public_id: `demo-${item.image}`, url: `https://images.unsplash.com/${item.image}?auto=format&fit=crop&w=800&q=80` }],
          ratings: item.ratings,
          shopId,
          shop,
          sold_out: 0,
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
    insertedProducts += result.upsertedCount;
  }
  console.log(`Demo products ensured (${demoProducts.length}; ${insertedProducts} added)`);

  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
