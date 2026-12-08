// Fail fast at boot instead of failing mysteriously (or insecurely) at runtime.
module.exports = function validateEnv(env = process.env) {
  const prod = env.NODE_ENV === "PRODUCTION";
  const errors = [];
  const warnings = [];

  const required = ["DB_URL", "JWT_SECRET_KEY", "ACTIVATION_SECRET", "CLIENT_URLS", "CLOUDINARY_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  for (const k of required) if (!env[k]) errors.push(`${k} is not set`);

  if (env.JWT_SECRET_KEY && env.JWT_SECRET_KEY.length < 32) {
    (prod ? errors : warnings).push("JWT_SECRET_KEY should be at least 32 characters (openssl rand -hex 32)");
  }
  if (env.ACTIVATION_SECRET && env.ACTIVATION_SECRET.length < 32) {
    (prod ? errors : warnings).push("ACTIVATION_SECRET should be at least 32 characters");
  }
  if (env.JWT_SECRET_KEY && env.JWT_SECRET_KEY === env.ACTIVATION_SECRET) {
    errors.push("JWT_SECRET_KEY and ACTIVATION_SECRET must be different values");
  }
  if (/change.?me|secret|password|example/i.test(env.JWT_SECRET_KEY || "")) {
    (prod ? errors : warnings).push("JWT_SECRET_KEY looks like a placeholder");
  }

  // Stripe keys: right kind in the right slot (prevents leaking the secret key to browsers)
  if (env.STRIPE_API_KEY && !/^pk_(test|live)_/.test(env.STRIPE_API_KEY)) errors.push("STRIPE_API_KEY must be a publishable key (pk_...)");
  if (env.STRIPE_SECRET_KEY && !/^sk_(test|live)_/.test(env.STRIPE_SECRET_KEY)) errors.push("STRIPE_SECRET_KEY must be a secret key (sk_...)");
  if (env.STRIPE_SECRET_KEY && !env.STRIPE_WEBHOOK_SECRET) warnings.push("STRIPE_WEBHOOK_SECRET missing: Stripe webhooks will be rejected");
  const live = (env.STRIPE_SECRET_KEY || "").startsWith("sk_live_");
  if (live && !prod) warnings.push("LIVE Stripe key used while NODE_ENV is not PRODUCTION");
  if (!live && prod && env.STRIPE_SECRET_KEY) warnings.push("Stripe TEST key in PRODUCTION");
  if (env.PAYPAL_CLIENT_ID && !env.PAYPAL_CLIENT_SECRET) errors.push("PAYPAL_CLIENT_SECRET missing");
  if (env.PAYPAL_MODE === "live" && !prod) warnings.push("PayPal LIVE mode while NODE_ENV is not PRODUCTION");

  if (prod && env.MAIL_MODE === "log") errors.push("MAIL_MODE=log is for local development only (activation links would be written to the logs)");
  if (prod) {
    for (const o of (env.CLIENT_URLS || "").split(",")) {
      const u = o.trim();
      if (u && !u.startsWith("https://")) errors.push(`CLIENT_URLS entry "${u}" must be https:// in production (Secure cookies)`);
      if (/localhost|127\.0\.0\.1/.test(u)) warnings.push(`CLIENT_URLS contains a local address: ${u}`);
    }
    if (!env.FRONTEND_URL) errors.push("FRONTEND_URL is required in production (used in activation e-mail links)");
  }
  return { errors, warnings };
};
