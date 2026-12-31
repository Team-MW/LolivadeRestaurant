import type { MetadataRoute } from "next";
import { description } from "@/content/infos";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: textes.titreSite,
    short_name: restaurant.nom,
    description,
    lang: "fr",
    start_url: "/",
    display: "browser",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icones/icone-masque-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
