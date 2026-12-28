import { prisma } from "$pkg/prisma";
import { newResetLink } from "./service";
import * as TwoStep from "./two-step";

/**
 * The way back in when the phone, the codes and the password are gone and nobody on
 * the team can help. It is run on the server itself: whoever can do that has all of
 * the data anyway.
 */
export async function rescue(email: string | undefined): Promise<number> {
  const say = (text: string) => process.stdout.write(`${text}\n`);
  const user = email
    ? await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
    : null;
  if (!user) {
    const people = await prisma.user.findMany({
      orderBy: { createdAt: "asc" },
    });
    say(
      email ? `Nobody here has ${email}. There is:` : "Whose account? There is:"
    );
    for (const person of people) say(`  ${person.email} (${person.role})`);
    return 1;
  }
  const hadTwoStep = await TwoStep.turnOff(user.id, user.fullName);
  const link = await newResetLink(user.id);
  if (hadTwoStep.ok) say(`${user.fullName}'s second step is off.`);
  say(
    link.startsWith("/")
      ? `Open this at the address you sign in at to choose a password:\n${link}`
      : `Choose a new password here:\n${link}`
  );
  say("It works once, for 30 minutes.");
  return 0;
}
