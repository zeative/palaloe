import "server-only";
import { appearance } from "./site";

/**
 * Who runs this install. Customers' data is theirs to answer for, so the
 * privacy policy names them, and there is no policy until they are named: in
 * the app (Appearance), or in this server's environment.
 */
export async function operator(): Promise<{
  name: string;
  email: string;
} | null> {
  const { operatorName, operatorEmail } = await appearance();
  const name = operatorName ?? process.env.OPERATOR_NAME?.trim();
  const email = operatorEmail ?? process.env.OPERATOR_EMAIL?.trim();
  return name && email ? { name, email } : null;
}
