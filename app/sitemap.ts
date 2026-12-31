import type { MetadataRoute } from "next";
import { models, siteUrl } from "../lib/data";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/upload`, changeFrequency: "monthly", priority: 0.5 },
    ...models.map((m) => ({ url: `${base}/models/${m.slug}`, lastModified: m.createdAt, changeFrequency: "monthly" as const, priority: 0.8 })),
  ];
}
