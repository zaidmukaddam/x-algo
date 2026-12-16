import type { MetadataRoute } from "next";

const SITE = process.env.APP_URL ?? "http://localhost:3000";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/mcp", "/refresh"] }, sitemap: `${SITE}/sitemap.xml` };
}
