const app = require("./app"); // loads dotenv first
const connectDatabase = require("./db/Database");
const validateEnv = require("./config/validateEnv");

const { errors, warnings } = validateEnv();
warnings.forEach((w) => console.warn(`[config warning] ${w}`));
if (errors.length) {
  console.error("Refusing to start - fix your environment:\n - " + errors.join("\n - "));
  process.exit(1);
}

process.on("uncaughtException", (err) => {
  console.error(`Uncaught exception: ${err.message}`);
  process.exit(1);
});

require("./config/cloudinary");

const port = process.env.PORT || 8000;
let server;

connectDatabase()
  .then(() => {
    server = app.listen(port, () => console.log(`API listening on port ${port}`));
  })
  .catch((err) => {
    console.error(`Database connection failed: ${err.message}`);
    process.exit(1);
  });

process.on("unhandledRejection", (err) => {
  console.error(`Unhandled rejection: ${err && err.message}`);
  if (server) server.close(() => process.exit(1));
  else process.exit(1);
});
