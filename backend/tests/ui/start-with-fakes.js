// Starts the REAL backend, but with Cloudinary replaced so image uploads work offline:
// the "uploaded" image URL is simply the data URL that was sent (so it renders in the browser).
// Used only by ui-check/run.sh. Never use this in production.
const cloudinary = require("cloudinary");
let n = 0;
cloudinary.v2.uploader.upload = async (data, opts = {}) => ({
  public_id: `${opts.folder || "x"}/fake${++n}`,
  secure_url: data,
  url: data,
});
cloudinary.v2.uploader.destroy = async () => ({ result: "ok" });
require("../../server");
