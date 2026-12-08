const Product = require("../model/product");

// Atomic reservation: the update only matches while enough stock remains, so two
// buyers can never both take the last unit (no overselling).
async function reserveStock(items) {
  const done = [];
  for (const it of items) {
    const r = await Product.updateOne(
      { _id: it._id, stock: { $gte: it.qty } },
      { $inc: { stock: -it.qty, sold_out: it.qty } }
    );
    if (r.modifiedCount !== 1) {
      await releaseStock(done);
      return false;
    }
    done.push(it);
  }
  return true;
}

async function releaseStock(items) {
  for (const it of items) {
    await Product.updateOne({ _id: it._id }, { $inc: { stock: it.qty, sold_out: -it.qty } });
  }
}

module.exports = { reserveStock, releaseStock };
