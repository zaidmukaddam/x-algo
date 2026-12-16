import type { MetadataRoute } from "next";
import { index } from "@/lib/algo";

const SITE = process.env.APP_URL ?? "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE, lastModified: index().head.date }];
}
