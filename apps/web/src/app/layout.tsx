import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import { Providers } from "@/components/providers";
import { ThemeScript } from "@/components/theme";
import { isPlain, linkCardVersion, linkSays } from "@/components/link-card";
import { APP_NAME, pictureUrl } from "@/constants/brand";
import { LanguageProvider } from "@/i18n";
import { readersLanguage } from "@/i18n/server";
import { originOf } from "@/server/origin";
import { appearance, repositoryStars } from "@/server/site";
import { SiteProvider } from "@/stores/site";
import "@/styles/globals.css";

// Both self-hosted, so the build never needs fonts.googleapis.com. Inter is
// the interface (OFL, src/styles/fonts/OFL-Inter.txt); Figtree, the
// wordmark's typeface, sets display titles (OFL, OFL-Figtree.txt).
const fontInter = localFont({
  src: [{ path: "../styles/fonts/InterLatin.woff2", weight: "100 900" }],
  variable: "--font-inter-latin",
  display: "swap",
});
// A fifth of the size covers what is written here. The whole of it is only
// fetched when a page has a letter that part does not.
const fontInterRest = localFont({
  src: [{ path: "../styles/fonts/InterVariable.woff2", weight: "100 900" }],
  variable: "--font-inter-rest",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "unicode-range", value: "U+0100-22FF, U+2400-25FF, U+2C60-A7FF" },
  ],
});
const fontFigtree = localFont({
  src: [{ path: "../styles/fonts/FigtreeVariable.woff2", weight: "300 900" }],
  variable: "--font-figtree",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const look = await appearance();
  const name = look.name ?? APP_NAME;
  const link = linkSays(look);
  const icon = look.icon
    ? pictureUrl("icon", look.icon)
    : look.logo && pictureUrl("logo", look.logo);
  const { isSafe, host } = originOf(await headers());
  return {
    // Absolute, because link previews are fetched from elsewhere.
    metadataBase: new URL(`${isSafe ? "https" : "http"}://${host}`),
    title: { default: name, template: `%s · ${name}` },
    description: link.text,
    applicationName: name,
    icons: icon
      ? { icon, apple: icon }
      : {
          icon: [
            { url: "/favicon.ico", sizes: "48x48" },
            { url: "/brand/icon.svg", type: "image/svg+xml" },
          ],
          apple: "/brand/apple-icon.png",
        },
    // The same for every page: whoever gets a link sees the sign-in page.
    openGraph: {
      siteName: name,
      type: "website",
      title: link.title,
      description: link.text,
      images: {
        url: look.preview
          ? pictureUrl("preview", look.preview)
          : isPlain(look)
            ? "/brand/link-preview.png"
            : `/brand/card?v=${linkCardVersion(look)}`,
        width: 1200,
        height: 630,
        alt: link.title,
      },
    },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = {
  // On a phone it is an app: as wide as the screen, and it does not zoom.
  // Under a keyboard the page gets smaller, so the reply box stays in sight.
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#19191c" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [look, language] = await Promise.all([appearance(), readersLanguage()]);
  return (
    // ThemeScript sets a class here before React takes over.
    <html lang={language} data-theme={look.theme} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body
        className={`${fontInter.variable} ${fontInterRest.variable} ${fontFigtree.variable} font-sans antialiased`}
      >
        <LanguageProvider language={language}>
          <SiteProvider
            appearance={look}
            stars={look.showGithub ? repositoryStars() : null}
          >
            <Providers>{children}</Providers>
          </SiteProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
