const jwt = require("jsonwebtoken");

const ALG = "HS256";

// typ separates buyer sessions from seller sessions: a seller cookie can never be
// replayed as a buyer cookie (or vice versa) even though one secret signs both.
exports.sign = (id, typ) =>
  jwt.sign({ id: String(id), typ }, process.env.JWT_SECRET_KEY, {
    algorithm: ALG,
    expiresIn: process.env.JWT_EXPIRES || "7d",
  });

// returns the payload or null; pins the algorithm (blocks alg=none / downgrade tricks)
exports.verify = (token, typ) => {
  try {
    const p = jwt.verify(token, process.env.JWT_SECRET_KEY, { algorithms: [ALG] });
    return p && p.typ === typ && p.id ? p : null;
  } catch (e) {
    return null;
  }
};
