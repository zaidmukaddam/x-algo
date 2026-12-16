import { readFile } from "node:fs/promises";
import path from "node:path";
import { localOnly, ROOT, SOURCES } from "@/lib/link-previews/server";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** Dev only: serves one file from og/sources, which the site doesn't otherwise serve. */
export async function GET(req: Request) {
  try {
    localOnly(req);
  } catch {
    return new Response("Local requests only", { status: 403 });
  }
  const file = new URL(req.url).searchParams.get("file") ?? "";
  if (!/^[a-z0-9-]+\.(png|jpe?g|webp)$/.test(file)) return new Response("Not found", { status: 404 });
  try {
    const bytes = await readFile(path.join(ROOT, SOURCES, file));
    return new Response(bytes, { headers: { "content-type": TYPES[file.split(".").pop()!], "cache-control": "no-store", "x-robots-tag": "noindex" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
