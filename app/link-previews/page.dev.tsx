import type { Metadata } from "next";
import { connection } from "next/server";
import { fileSize, imageFile, listSources, readManifest, REGISTRY, ROOT } from "@/lib/link-previews/server";
import path from "node:path";
import { Tool } from "./tool";

// Dev only (.dev.tsx): production builds never see this page or its endpoints.
export const instant = false; // reads the manifest and the files on disk on every load
export const metadata: Metadata ={ title: { absolute: "Link Previews" }, robots: { index: false, follow: false } };

export default async function LinkPreviewsPage() {
  await connection();
  const manifest = await readManifest();
  const exists: Record<string, boolean> = {};
  const sizes: Record<string, { image: number | null; video: number | null }> = {};
  for (const e of manifest.entries) {
    const image = fileSize(imageFile(e.id));
    exists[e.id] = image !== null;
    sizes[e.id] = { image, video: e.video ? fileSize(path.join(ROOT, e.video.src)) : null };
  }
  return <Tool system={manifest.system} entries={manifest.entries} exists={exists} sizes={sizes} sources={await listSources()} registry={REGISTRY} />;
}
