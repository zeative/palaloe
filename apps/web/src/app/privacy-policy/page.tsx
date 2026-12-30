import Link from "next/link";
import { notFound } from "next/navigation";
import { AppMark } from "@/components/app-mark";
import { APP_NAME } from "@/constants/brand";
import { saying, titled } from "@/i18n/server";
import { localeOf } from "@/i18n/say";
import { operator } from "@/server/operator";
import { appearance } from "@/server/site";

export const generateMetadata = titled("Privacy policy");
export const dynamic = "force-dynamic";

/** Change it whenever the text below says something new. */
const UPDATED = "2026-12-24";

/**
 * What this app does with customers' data, in the name of whoever runs it.
 * Meta's app review reads this page. It describes the software as it is:
 * change it together with the code, and an operator with other practices or
 * local rules to follow should have it checked.
 */
export default async function PrivacyPolicyPage() {
  const us = await operator();
  if (!us) notFound();
  const app = (await appearance()).name ?? APP_NAME;
  const { t, tx, language } = await saying();
  const contact = (
    <a
      href={`mailto:${us.email}`}
      className="text-foreground font-medium underline underline-offset-4"
    >
      {us.email}
    </a>
  );

  const sections: { title: string; body: React.ReactNode }[] = [
    {
      title: t("Who we are"),
      body: (
        <p>
          {tx(
            "{us} answers its customers with {app}, an inbox for WhatsApp, Instagram and marketplace chats. We decide what happens to the data described here. Questions go to {contact}.",
            { us: us.name, app, contact },
          )}
        </p>
      ),
    },
    {
      title: t("What we collect"),
      body: (
        <>
          <p>
            {t("When you write to us on one of those channels, we receive:")}
          </p>
          <ul>
            <li>
              {t(
                "your name on that channel, and your phone number, username or buyer ID;",
              )}
            </li>
            <li>
              {t(
                "the messages, photos and files you send us, with their times, and what we answer.",
              )}
            </li>
          </ul>
          <p>
            {t(
              "Our team may add your email address, tags and notes. If our shop is connected, the inbox looks up the orders made with your phone number or email. We do not ask the channels for anything else, such as your contacts or friends.",
            )}
          </p>
        </>
      ),
    },
    {
      title: t("Why we use it"),
      body: (
        <p>
          {t(
            "To read your messages and answer them, to keep the history so you do not have to repeat yourself, and to tell you about your orders. We may send you offers where the channel allows it, and you can tell us to stop at any time. We do not sell your data or give it to advertisers.",
          )}
        </p>
      ),
    },
    {
      title: t("AI assistance"),
      body: (
        <p>
          {t(
            "Some answers are written by an AI, or drafted by it for our team. For those, the recent messages of your chat, your name and the order details needed to answer are sent to the AI provider we use, which processes them for us. You can ask for a person at any time.",
          )}
        </p>
      ),
    },
    {
      title: t("Who else handles it"),
      body: (
        <ul>
          <li>
            {t(
              "The channel you write on: Meta for WhatsApp and Instagram, Shopee, or TikTok for Tokopedia and TikTok Shop, under their own policies.",
            )}
          </li>
          <li>
            {t(
              "Our AI provider, for the assistance described above. Ask us which one it is.",
            )}
          </li>
          <li>{t("The companies that host our servers and files.")}</li>
        </ul>
      ),
    },
    {
      title: t("How long we keep it"),
      body: (
        <p>
          {t(
            "For as long as we need it to serve you and to meet our legal duties. After that, or when you ask us to, we delete it.",
          )}
        </p>
      ),
    },
    {
      title: t("Your rights, and how to have your data deleted"),
      body: (
        <p>
          {tx(
            "Write to {contact} to see, correct or delete what we hold about you. Tell us which channel you used and your number or username there, so we can find it. We check that the request comes from you and delete the data within 30 days. What the channel itself stores has to be deleted there.",
            { contact },
          )}
        </p>
      ),
    },
    {
      title: t("Security"),
      body: (
        <p>
          {t(
            "Only our team can sign in to the inbox. Passwords are stored hashed, and the access we have to marketplace shops is stored encrypted. No system is perfectly secure; if something happens that affects you, we will tell you.",
          )}
        </p>
      ),
    },
  ];

  return (
    <main className="bg-canvas min-h-dvh w-full px-4 py-10 sm:py-14">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-10">
        <Link
          href="/"
          aria-label={t("Back to {page}", { page: app })}
          className="self-start"
        >
          <AppMark size={36} />
        </Link>
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-h1 font-bold">
            {t("Privacy policy")}
          </h1>
          <p className="text-muted-foreground text-sm">
            {us.name}.{" "}
            {t("Last updated {day}.", {
              day: new Date(UPDATED).toLocaleDateString(
                localeOf(language).dates,
                {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                },
              ),
            })}
          </p>
        </header>
        {sections.map(({ title, body }) => (
          <section key={title} className="flex flex-col gap-3">
            <h2 className="font-display text-h2 font-bold">{title}</h2>
            <div className="text-muted-foreground flex flex-col gap-3 text-[15px] leading-7 text-pretty [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
              {body}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
