import localFont from "next/font/local";

/** Tous les titres : les lettres mêmes de l’enseigne. Les minuscules s’y dessinent en petites capitales. */
export const enseigne = localFont({
  src: "../assets/polices/olivade.woff2",
  weight: "700",
  variable: "--font-enseigne",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

/** Les textes et les plats. */
export const garamond = localFont({
  src: [
    { path: "../assets/polices/garamond.woff2", weight: "400 800", style: "normal" },
    { path: "../assets/polices/garamond-italique.woff2", weight: "500", style: "italic" },
  ],
  variable: "--font-garamond",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

/** Les boutons et la ligne « Restaurant - Pizzeria - Grillades - Pâtes ». */
export const alegreya = localFont({
  src: [
    { path: "../assets/polices/alegreya-sans-500.woff2", weight: "500", style: "normal" },
    { path: "../assets/polices/alegreya-sans-700.woff2", weight: "700", style: "normal" },
    { path: "../assets/polices/alegreya-sans-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-alegreya",
  display: "swap",
  adjustFontFallback: "Arial",
});
