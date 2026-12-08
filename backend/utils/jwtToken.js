const { setAuthCookie } = require("./cookies");

// Session token goes ONLY in an httpOnly cookie, never in the response body.
const sendToken = (user, statusCode, res, message) => {
  setAuthCookie(res, "token", user.getJwtToken());
  res.status(statusCode).json({ success: true, user, ...(message && { message }) });
};

module.exports = sendToken;
