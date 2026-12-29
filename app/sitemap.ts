import type { MetadataRoute } from "next";
import { urlSite } from "@/content/infos";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: urlSite, changeFrequency: "monthly", priority: 1 },
    { url: `${urlSite}/carte`, changeFrequency: "weekly", priority: 0.9 },
  ];
}
