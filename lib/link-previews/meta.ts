import "server-only";
import { closeSync, existsSync, openSync, readSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import manifest from "@/og-images.json";
import { pngSize, type Manifest } from "./shared";

const SITE = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const SITE_NAME = "x-algo";
const m = manifest as unknown as Manifest;

/** Width and height from the saved PNG's header, or null when it hasn't been saved. */
function savedSize(id: string) {
  const file = path.join(process.cwd(), "public", "og", `${id}.png`);
  if (!existsSync(file)) return null;
  const fd = openSync(file, "r");
  try {
    const head = Buffer.alloc(24);
    readSync(fd, head, 0, 24, 0);
    return pngSize(head);
  } finally {
    closeSync(fd);
  }
}

/** The share image for a path: absolute, versioned, with its real size. Undefined when none is saved. */
export function shareImage(p: string) {
  const e = m.entries.find((x) => x.path === p);
  const size = e?.version ? savedSize(e.id) : null;
  if (!e || !size) return undefined;
  return { url: `${SITE}/og/${e.id}.png?v=${e.version}`, width: size.width, height: size.height, type: "image/png", alt: (e.alt ?? e.title).replace(/\s*\n\s*/g, " ") };
}

/** Everything a page's metadata needs for Open Graph and Twitter, in Next's shape. */
export function linkPreview(p: string, page: { title: string; description: string; type?: "website" | "article"; absoluteTitle?: boolean }): Metadata {
  const e = m.entries.find((x) => x.path === p);
  const image = shareImage(p);
  const video = e?.video && { url: `${SITE}/${e.video.src.replace(/^public\//, "")}${e.video.version ? `?v=${e.video.version}` : ""}`, type: e.video.type, width: e.video.width, height: e.video.height };
  return {
    title: page.absoluteTitle ? { absolute: page.title } : page.title,
    description: page.description,
    alternates: { canonical: `${SITE}${p}` },
    openGraph: {
      title: page.title,
      description: page.description,
      url: `${SITE}${p}`,
      siteName: SITE_NAME,
      type: page.type ?? "website",
      ...(image ? { images: [image] } : {}),
      ...(video ? { videos: [video] } : {}),
    },
    twitter: { card: "summary_large_image", title: page.title, description: page.description, ...(image ? { images: [{ url: image.url, alt: image.alt }] } : {}) },
  };
}

/** A manifest entry's title on one line, for page titles. */
export const entryTitle = (p: string) => m.entries.find((x) => x.path === p)?.title.replace(/\s*\n\s*/g, " ");
