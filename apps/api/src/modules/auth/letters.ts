import type { TLanguage } from "@palaloe/contracts";
import { escaped } from "$lib/html";
import { installName, languageOf } from "$pkg/install";
import { sendMail } from "$pkg/mailer";

/** What is emailed to someone on the team, in the language they read the app in. */

type TReader = { email: string; language: string | null };
type TLetter = { subject: string; lines: string[] };

const RESET: Record<TLanguage, (name: string) => TLetter & { link: string }> = {
  en: (name) => ({
    subject: `Reset your ${name} password`,
    link: "Choose a new password",
    lines: [
      `Choose a new password for your ${name} account.`,
      "The link works once, for 30 minutes. If you did not ask for it, ignore this email.",
    ],
  }),
  id: (name) => ({
    subject: `Atur ulang kata sandi ${name}`,
    link: "Buat kata sandi baru",
    lines: [
      `Buat kata sandi baru untuk akun ${name} Anda.`,
      "Link ini hanya bisa dipakai sekali, selama 30 menit. Kalau Anda tidak memintanya, abaikan email ini.",
    ],
  }),
};

const MOVED: Record<TLanguage, (name: string, now: string) => TLetter> = {
  en: (name, now) => ({
    subject: `Your ${name} email was changed`,
    lines: [
      `Your ${name} account is signed in to with ${now} from now on, instead of this address.`,
      `If that was not you, tell the owner of ${name}.`,
    ],
  }),
  id: (name, now) => ({
    subject: `Email akun ${name} Anda diganti`,
    lines: [
      `Mulai sekarang akun ${name} Anda memakai ${now} untuk masuk, bukan alamat ini.`,
      `Kalau bukan Anda yang menggantinya, beri tahu pemilik ${name}.`,
    ],
  }),
};

const paragraph = (html: string) => `<p>${html}</p>`;

/** With `address`, the page where they choose a new password. */
export async function sendReset(to: TReader, address: string) {
  const [language, name] = await Promise.all([languageOf(to), installName()]);
  const { subject, link, lines } = RESET[language](name);
  const [what = "", rules = ""] = lines;
  await sendMail({
    to: to.email,
    subject,
    text: `${what}\n${address}\n\n${rules}`,
    html: [
      paragraph(escaped(what)),
      paragraph(`<a href="${address}">${escaped(link)}</a>`),
      paragraph(escaped(rules)),
    ].join(""),
  });
}

/** To the address an account had until now, in case it was not them. */
export async function sendMoved(to: TReader, now: string) {
  const [language, name] = await Promise.all([languageOf(to), installName()]);
  const { subject, lines } = MOVED[language](name, now);
  await sendMail({
    to: to.email,
    subject,
    text: lines.join("\n\n"),
    html: lines.map((line) => paragraph(escaped(line))).join(""),
  });
}
