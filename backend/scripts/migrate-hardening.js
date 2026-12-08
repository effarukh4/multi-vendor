// One-off cleanup for data created by the ORIGINAL tutorial code.
//   node scripts/migrate-hardening.js          -> dry run (reports only)
//   node scripts/migrate-hardening.js --apply  -> writes changes
// 1. products/events embedded the FULL seller document (bank details, balance, e-mail...)
//    -> replace with the public snapshot.
// 2. withdraw requests embedded the full seller document -> small snapshot.
// 3. e-mails -> lowercase (reports collisions instead of merging accounts).
require("dotenv").config({ path: "config/.env", quiet: true });
const mongoose = require("mongoose");
const { publicShop } = require("../utils/publicShop");

const APPLY = process.argv.includes("--apply");
const SENSITIVE = ["withdrawMethod", "availableBalance", "transections", "email", "resetPasswordToken", "resetPasswordTime", "password"];

(async () => {
  await mongoose.connect(process.env.DB_URL);
  const db = mongoose.connection.db;
  console.log(APPLY ? "APPLY mode" : "DRY RUN (add --apply to write)");

  for (const col of ["products", "events"]) {
    let n = 0;
    for await (const doc of db.collection(col).find({})) {
      if (doc.shop && SENSITIVE.some((k) => k in doc.shop)) {
        n++;
        if (APPLY) await db.collection(col).updateOne({ _id: doc._id }, { $set: { shop: publicShop(doc.shop) } });
      }
    }
    console.log(`${col}: ${n} document(s) leaked seller details${APPLY ? " -> cleaned" : ""}`);
  }

  let w = 0;
  for await (const doc of db.collection("withdraws").find({})) {
    if (doc.seller && ("withdrawMethod" in doc.seller || "availableBalance" in doc.seller)) {
      w++;
      if (APPLY) await db.collection("withdraws").updateOne({ _id: doc._id }, { $set: { seller: { _id: String(doc.seller._id), name: doc.seller.name, email: doc.seller.email } } });
    }
  }
  console.log(`withdraws: ${w} oversized seller snapshot(s)${APPLY ? " -> cleaned" : ""}`);

  // category names that had typos in the tutorial data
  const renames = { Accesories: "Accessories", Cloths: "Clothing", "cosmetics and body care": "Cosmetics and Body Care" };
  for (const col of ["products", "events"]) {
    for (const [from, to] of Object.entries(renames)) {
      const n = await db.collection(col).countDocuments({ category: from });
      if (n) console.log(`${col}: ${n} with category "${from}" -> "${to}"${APPLY ? "" : " (dry run)"}`);
      if (n && APPLY) await db.collection(col).updateMany({ category: from }, { $set: { category: to } });
    }
  }

  for (const col of ["users", "shops"]) {
    const seen = new Map();
    let changed = 0, collisions = 0;
    for await (const doc of db.collection(col).find({}, { projection: { email: 1 } })) {
      const lower = String(doc.email || "").trim().toLowerCase();
      if (seen.has(lower)) { collisions++; console.warn(`  ! ${col}: "${doc.email}" collides with an existing account - resolve manually`); continue; }
      seen.set(lower, doc._id);
      if (lower !== doc.email) {
        changed++;
        if (APPLY) await db.collection(col).updateOne({ _id: doc._id }, { $set: { email: lower } });
      }
    }
    console.log(`${col}: ${changed} e-mail(s) to lowercase, ${collisions} collision(s)`);
  }
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
