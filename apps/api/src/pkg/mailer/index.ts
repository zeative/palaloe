import { createTransport } from "nodemailer";
import { env, isMailerConfigured } from "$pkg/config";

/** Sends one email over SMTP. Throws when mail is not set up or refused. */
export async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) {
  if (!isMailerConfigured()) {
    throw new Error("Mail is not set up — set MAIL_HOST and MAIL_FROM");
  }
  const transport = createTransport({
    host: env.MAIL_HOST,
    port: env.MAIL_PORT,
    // 465 speaks TLS from the start; other ports upgrade with STARTTLS.
    secure: env.MAIL_PORT === 465,
    auth: env.MAIL_USER
      ? { user: env.MAIL_USER, pass: env.MAIL_PASSWORD ?? "" }
      : undefined,
  });
  try {
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
  } finally {
    transport.close();
  }
}
