const { setAuthCookie } = require("./cookies");

const sendShopToken = (shop, statusCode, res) => {
  setAuthCookie(res, "seller_token", shop.getJwtToken());
  res.status(statusCode).json({ success: true, seller: shop });
};

module.exports = sendShopToken;
