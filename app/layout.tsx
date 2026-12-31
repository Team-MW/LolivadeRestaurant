import type { Metadata, Viewport } from "next";
import { description, urlSite } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";
import { alegreya, enseigne, garamond } from "./polices";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(urlSite),
  title: { default: textes.titreSite, template: `%s, ${restaurant.nom}` },
  description,
  applicationName: restaurant.nom,
  alternates: { canonical: "/" },
  // titre et description de partage : ceux de chaque page, repris par Next
  openGraph: { type: "website", locale: "fr_FR", siteName: restaurant.nom },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${enseigne.variable} ${garamond.variable} ${alegreya.variable}`}>
      <body>{children}</body>
    </html>
  );
}
