import { Glob } from "bun";

/**
 * Reads every file of the app with nobody to say anything to, as the server does when it
 * starts, and names those that say something anyway: it would be in one language for all.
 */
for (const file of [...new Glob("src/**/*.{ts,tsx}").scanSync()].sort()) {
  const text = await Bun.file(file).text();
  // Pages of the server have `saying`, and cannot be read outside of it.
  if (/"server-only"|@\/server\/|@\/i18n\/server|\.css"/.test(text)) continue;
  try {
    await import(`../${file}`);
  } catch (error) {
    if (/resolveDispatcher|\buse\b/.test(String(error)))
      console.log(`${file}: ${String(error).split("\n")[0]}`);
  }
}
process.exit(0);
