// What the PUBLIC may see about a shop. Anything not listed here (email, balance,
// withdrawMethod/bank details, transactions, reset tokens...) is never exposed.
function publicShop(shop) {
  if (!shop) return null;
  const s = typeof shop.toObject === "function" ? shop.toObject() : shop;
  return {
    _id: String(s._id),
    name: s.name,
    description: s.description,
    avatar: s.avatar,
    address: s.address,
    phoneNumber: s.phoneNumber,
    zipCode: s.zipCode,
    createdAt: s.createdAt,
  };
}
module.exports = { publicShop };
