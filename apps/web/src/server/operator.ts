import "server-only";

/**
 * Who runs this install. Customers' data is theirs to answer for, so the
 * privacy policy names them, and there is no policy until they are named.
 */
export function operator(): { name: string; email: string } | null {
  const name = process.env.OPERATOR_NAME?.trim();
  const email = process.env.OPERATOR_EMAIL?.trim();
  return name && email ? { name, email } : null;
}
