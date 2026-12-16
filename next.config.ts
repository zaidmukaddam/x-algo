import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Read from disk at runtime, so they have to ship with the functions that read them.
  outputFileTracingIncludes: { "/*": ["./data/index.json", "./skills/**/*"], "/mcp": ["./data/**/*", "./skills/**/*"] },
  outputFileTracingExcludes: { "/*": ["./.cache/**/*"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Files named *.dev.tsx / *.dev.ts (the Link Previews tool and its endpoints) exist only on the dev server,
// because those endpoints write into the repo. Production builds never see them, so they 404 there.
export default function config(phase: string): NextConfig {
  return {
    ...nextConfig,
    pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ["dev.tsx", "dev.ts", "tsx", "ts", "jsx", "js"] : ["tsx", "ts", "jsx", "js"],
  };
}
