const nodemailer = require("nodemailer");

// MAIL_MODE=log prints e-mails to the console instead of sending them, so you can register
// accounts locally without an SMTP account. It is refused in production (links would leak into logs).
const sendMail = async (options) => {
  if (process.env.MAIL_MODE === "log") {
    console.log(`\n[mail:log] to=${options.email}\n[mail:log] subject=${options.subject}\n[mail:log] ${options.message}\n`);
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMPT_HOST,
    port: Number(process.env.SMPT_PORT),
    service: process.env.SMPT_SERVICE,
    auth: { user: process.env.SMPT_MAIL, pass: process.env.SMPT_PASSWORD },
  });

  await transporter.sendMail({
    from: process.env.SMPT_MAIL,
    to: options.email,
    subject: options.subject,
    text: options.message,
  });
};

module.exports = sendMail;
