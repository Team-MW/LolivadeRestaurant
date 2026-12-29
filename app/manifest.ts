import type { MetadataRoute } from "next";
import { restaurant } from "@/content/restaurant";
import { textes } from "@/content/textes";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: textes.titreSite,
    short_name: restaurant.nom,
    description: textes.description,
    lang: "fr",
    start_url: "/",
    display: "browser",
    background_color: "#060814",
    theme_color: "#060814",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
