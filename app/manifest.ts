import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "x-algo",
    short_name: "x-algo",
    description: "X's open-source For You algorithm as an MCP server.",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    // Cached for good: change v when the mark changes.
    icons: [
      { src: "/icon.svg?v=2", type: "image/svg+xml", sizes: "any" },
      { src: "/icons/192.png?v=2", type: "image/png", sizes: "192x192", purpose: "any" },
      { src: "/icons/512.png?v=2", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}
