import { createTransport } from "nodemailer";
import { webAddress } from "$pkg/address";
import { accountsOf, keysOf, type TConnectionKeys } from "$pkg/connections";
import { smtpOf } from "$pkg/mailbox/services";

/** The server set up for it, or else a mailbox customers write to. */
function sender(): TConnectionKeys["email"] | null {
  const own = keysOf("email");
  if (own) return own;
  const [mailbox] = accountsOf("mailbox");
  if (!mailbox) return null;
  const { server, user, password } = smtpOf(mailbox.keys);
  const [host = "", port = "465"] = server.split(":");
  return { host, port, user, password, from: mailbox.keys.address };
}

/** A reset email needs a mailer, and a web app to link to. */
export const isPasswordResetConfigured = () =>
  sender() !== null && webAddress() !== null;

/**
 * Sends one email over SMTP. Throws when mail is not set up or refused. With
 * `keys`, through a server that is not connected yet.
 */
export async function sendMail(
  message: { to: string; subject: string; text: string; html: string },
  keys: TConnectionKeys["email"] | null = sender()
) {
  if (!keys) throw new Error("Email is not connected");
  const port = Number(keys.port);
  const transport = createTransport({
    host: keys.host,
    port,
    // 465 speaks TLS from the start; other ports upgrade with STARTTLS.
    secure: port === 465,
    auth: keys.user
      ? { user: keys.user, pass: keys.password ?? "" }
      : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({ from: keys.from, ...message });
  } finally {
    transport.close();
  }
}
