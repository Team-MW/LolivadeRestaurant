import localFont from "next/font/local";

/** Les titres et les plats : même lettre que l’enseigne, avec de vraies petites capitales. */
export const garamond = localFont({
  src: [
    { path: "../assets/polices/garamond.woff2", weight: "400 800", style: "normal" },
    { path: "../assets/polices/garamond-italique.woff2", weight: "400 800", style: "italic" },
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
