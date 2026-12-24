import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import { ThemeScript } from "@/components/theme";
import { APP_NAME, APP_TAGLINE } from "@/constants/brand";
import "@/styles/globals.css";

// Both self-hosted, so the build never needs fonts.googleapis.com. Inter is
// the interface (OFL, src/styles/fonts/OFL-Inter.txt); Figtree, the
// wordmark's typeface, sets display titles (OFL, OFL-Figtree.txt).
const fontInter = localFont({
  src: [{ path: "../styles/fonts/InterVariable.woff2", weight: "100 900" }],
  variable: "--font-inter",
  display: "swap",
});
const fontFigtree = localFont({
  src: [{ path: "../styles/fonts/FigtreeVariable.woff2", weight: "300 900" }],
  variable: "--font-figtree",
  display: "swap",
});

/** Absolute, because link previews are fetched from elsewhere. */
const webUrl = process.env.WEB_URL;

export const metadata: Metadata = {
  ...(webUrl ? { metadataBase: new URL(webUrl) } : {}),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_TAGLINE,
  applicationName: APP_NAME,
  openGraph: { siteName: APP_NAME, type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#19191c" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // ThemeScript sets a class here before React takes over.
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body
        className={`${fontInter.variable} ${fontFigtree.variable} font-sans antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
