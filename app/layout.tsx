import type { Metadata, Viewport } from "next";
import { urlSite } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { alegreya, garamond } from "./polices";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(urlSite),
  title: { default: textes.titreSite, template: `%s, ${restaurant.nom}` },
  description: textes.description,
  applicationName: restaurant.nom,
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "fr_FR", siteName: restaurant.nom, title: textes.titreSite, description: textes.description, url: "/" },
  twitter: { card: "summary_large_image", title: textes.titreSite, description: textes.description },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#060814",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${garamond.variable} ${alegreya.variable}`}>
      <body>{children}</body>
    </html>
  );
}
