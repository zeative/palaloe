import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { IconSprite } from "@/components/icon";
import { ThemeScript } from "@/components/theme";
import { PAGE_URL, SITE_URL } from "@/lib/links";
import "@/styles/globals.css";

// The app's own two, with their OFL licences beside them.
const inter = localFont({
  src: [{ path: "../styles/fonts/InterLatin.woff2", weight: "100 900" }],
  variable: "--font-inter",
  display: "swap",
});
const figtree = localFont({
  src: [{ path: "../styles/fonts/FigtreeVariable.woff2", weight: "300 900" }],
  variable: "--font-figtree",
  display: "swap",
});

const TITLE = "Palaloe: the open-source CRM that lives in your chats";
const DESCRIPTION =
  "WhatsApp, Instagram, Facebook, Threads, TikTok, Discord, email and marketplace chats in one inbox, with deals, tasks and an AI you can check. Open source, on your own server.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · Palaloe" },
  description: DESCRIPTION,
  applicationName: "Palaloe",
  alternates: { canonical: PAGE_URL },
  openGraph: {
    type: "website",
    siteName: "Palaloe",
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#f5be2e",
  // Like the app: on a phone it does not zoom.
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // ThemeScript sets a class here before React takes over.
    <html
      lang="en"
      className={`${inter.variable} ${figtree.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        <IconSprite />
        {children}
      </body>
    </html>
  );
}
