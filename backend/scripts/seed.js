// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/seed.js
require("dotenv").config({ path: "config/.env", quiet: true });
const mongoose = require("mongoose");
const User = require("../model/user");
const Category = require("../model/category");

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

  const defaults = ["Computers and Laptops", "Cosmetics and Body Care", "Accessories", "Clothing", "Shoes", "Gifts", "Pet Care", "Mobile and Tablets", "Music and Instruments", "Others"];
  for (const name of defaults) await Category.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  console.log(`Categories ensured (${defaults.length})`);

  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
