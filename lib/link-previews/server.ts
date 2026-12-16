import "server-only";
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { link, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { COLOR_RE, definitionHash, fitsFrame, ID_RE, isSheet, layoutOf, normalizeImage, PATH_RE, pngSize, type Entry, type Layout, type Manifest } from "./shared";
import { isTemplateName, TEMPLATE_NAMES, TEMPLATE_USES, type TemplateName } from "./template-names";

export const ROOT = process.cwd();
export const MANIFEST = path.join(ROOT, "og-images.json");
export const SOURCES = "og/sources"; // outside public/: served only by the dev source route
export const SERVED = "public";
export const REGISTRY = "lib/link-previews/templates.tsx";
// Folders a source may come from: the sources folder, plus folders images already used at setup (none here).
const ALLOWED_FOLDERS = [SOURCES];

export class Refusal extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
export const fail = (e: unknown, fallback: string) => {
  if (e instanceof Refusal) return json({ error: e.message }, e.status);
  console.error("[link-previews]", e);
  return json({ error: fallback }, 500);
};

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const LOCAL_IPS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const isLocal = (req: Request) => {
  const host = req.headers.get("host") ?? "";
  const url = new URL(req.url);
  if (!LOCAL.test(host) || url.protocol !== "http:" || !LOCAL.test(url.host)) return false;
  if (req.headers.has("forwarded")) return false;
  const xfh = req.headers.get("x-forwarded-host");
  if (xfh && xfh !== host) return false;
  for (const h of ["x-forwarded-for", "x-real-ip"]) {
    const v = req.headers.get(h);
    if (v && v.split(",").some((ip) => !LOCAL_IPS.has(ip.trim()))) return false;
  }
  return true;
};

/** Who may call the write endpoints: dev only, POST only, local only, from the tool, with the right body type. */
export function guard(req: Request, types: string[]) {
  if (process.env.NODE_ENV !== "development") throw new Refusal(403, "Development only.");
  if (req.method !== "POST") throw new Refusal(403, "POST only.");
  if (!isLocal(req)) throw new Refusal(403, "Local requests only.");
  const host = req.headers.get("host");
  if (req.headers.get("origin") !== `http://${host}` || req.headers.get("sec-fetch-site") !== "same-origin" || req.headers.get("x-link-previews") !== "1")
    throw new Refusal(403, "Use the Link Previews tool.");
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!types.includes(type)) throw new Refusal(403, "Send JSON.");
  return type;
}
export const localOnly = (req: Request) => {
  if (process.env.NODE_ENV !== "development" || !isLocal(req)) throw new Refusal(403, "Local requests only");
};

/** Reads the body as a stream, refusing as soon as it passes the limit. */
export async function readBody(req: Request, limit: number, tooLarge: string) {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > limit) throw new Refusal(413, tooLarge);
  const chunks: Uint8Array[] = [];
  let n = 0;
  const reader = req.body?.getReader();
  if (reader)
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > limit) {
        await reader.cancel();
        throw new Refusal(413, tooLarge);
      }
      chunks.push(value);
    }
  return Buffer.concat(chunks);
}

// One manifest write at a time across the save and video endpoints.
let queue: Promise<unknown> = Promise.resolve();
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export const readManifest = async (): Promise<Manifest> => JSON.parse(await readFile(MANIFEST, "utf8"));
async function atomicWrite(file: string, data: string | Uint8Array) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}
export const writeManifest = (m: Manifest) => atomicWrite(MANIFEST, JSON.stringify(m, null, 2) + "\n");
export const writeFileAtomic = atomicWrite;
export const sha12 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex").slice(0, 12);

export const imageFile = (id: string) => path.join(ROOT, SERVED, "og", `${id}.png`);
export const videoFile = (id: string) => path.join(ROOT, SERVED, "og", `${id}.mp4`);
export const fileSize = (abs: string) => (existsSync(abs) ? statSync(abs).size : null);

/** Every PNG, JPEG or WebP in the sources folder (and allowed folders), sorted by name. */
export async function listSources() {
  const out: { src: string; label: string; folder: string }[] = [];
  for (const folder of ALLOWED_FOLDERS) {
    const names = await readdir(path.join(ROOT, folder)).catch(() => [] as string[]);
    for (const name of names.sort()) if (/\.(png|jpe?g|webp)$/i.test(name) && !name.startsWith(".")) out.push({ src: `${folder}/${name}`, label: name, folder });
  }
  return out;
}

const sourceOk = (src: unknown): src is string => {
  if (typeof src !== "string" || src.length > 300 || path.posix.normalize(src) !== src) return false;
  const folder = path.posix.dirname(src), name = path.posix.basename(src);
  if (!ALLOWED_FOLDERS.includes(folder)) return false;
  if (!/^[A-Za-z0-9._-]+$/.test(name) || name.startsWith(".") || !/\.(png|jpe?g|webp)$/i.test(name)) return false;
  return existsSync(path.join(ROOT, src));
};
const num01 = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;

/** Validates a sent entry and returns it normalized the way it's written. */
export function validateEntry(raw: unknown): Entry {
  const e = raw as Record<string, unknown>;
  if (!e || typeof e !== "object") throw new Refusal(400, "Send the page.");
  if (typeof e.id !== "string" || e.id.length > 64 || !ID_RE.test(e.id)) throw new Refusal(400, "Choose a page.");
  if (typeof e.path !== "string" || e.path.length > 200 || !PATH_RE.test(e.path)) throw new Refusal(400, "Use a path such as /notes, lowercase, without a query or hash.");
  if (typeof e.title !== "string" || !e.title.trim() || e.title.length > 200) throw new Refusal(400, "Add a title.");
  let alt: string | undefined;
  if (e.alt !== undefined) {
    if (typeof e.alt !== "string" || e.alt.trim().length < 1 || e.alt.trim().length > 420) throw new Refusal(400, "The alt text must be 1 to 420 characters.");
    alt = e.alt;
  }
  if (typeof e.group !== "string" || !e.group.trim() || e.group.trim().length > 40) throw new Refusal(400, "Add a group.");
  if (e.theme !== "light" && e.theme !== "dark") throw new Refusal(400, "Choose a theme: light or dark.");

  let image: Entry["image"] = null;
  const i = e.image as Record<string, unknown> | null;
  if (i !== null && i !== undefined) {
    if (Array.isArray(i.sheet)) {
      if (i.sheet.length < 1 || i.sheet.length > 12 || !i.sheet.every(sourceOk)) throw new Refusal(400, "Use an image from the picker.");
      if (!Number.isInteger(i.columns) || (i.columns as number) < 1 || (i.columns as number) > 6) throw new Refusal(400, "Use an image from the picker.");
      image = { sheet: i.sheet as string[], columns: i.columns as number };
    } else {
      const f = i.focus as Record<string, unknown> | undefined;
      if (!sourceOk(i.src) || !f || !num01(f.x) || !num01(f.y)) throw new Refusal(400, "Use an image from the picker.");
      if (i.zoom !== undefined && (typeof i.zoom !== "number" || i.zoom < 1 || i.zoom > 4)) throw new Refusal(400, "Use an image from the picker.");
      image = normalizeImage({ src: i.src, focus: { x: f.x as number, y: f.y as number }, zoom: i.zoom as number | undefined });
    }
  }
  const layout = (e.layout ?? (image ? "type-and-image" : "type-only")) as Layout;
  if (!["type-only", "type-and-image", "image-only"].includes(layout)) throw new Refusal(400, "Choose a layout: type-only, type-and-image, image-only.");
  if (layout !== "type-only" && !image) throw new Refusal(400, "Choose an image for this layout.");

  const out: Entry = { id: e.id, path: e.path, title: e.title, group: e.group.trim(), theme: e.theme, image, layout, version: null, savedHash: null };
  if (alt !== undefined) out.alt = alt;
  return out;
}

/** Checks the PNG against the entry: frame-shaped as made for an Image only source, else exactly 2400×1260. */
export function checkPng(png: unknown, entry: Entry) {
  if (typeof png !== "string" || !png.startsWith("data:image/png;base64,")) throw new Refusal(400, "The PNG must be exactly 2400×1260.");
  const bytes = Buffer.from(png.slice("data:image/png;base64,".length), "base64");
  const size = pngSize(bytes);
  if (!size) throw new Refusal(400, "The PNG must be exactly 2400×1260.");
  const asMade = layoutOf(entry) === "image-only" && entry.image && !isSheet(entry.image) && (entry.image.zoom ?? 1) === 1;
  if (asMade && !fitsFrame(size.width, size.height)) throw new Refusal(400, "The PNG must have the frame’s shape (1200:630, within 1%) and be at most 2400×1260.");
  if (!asMade && (size.width !== 2400 || size.height !== 1260)) throw new Refusal(400, "The PNG must be exactly 2400×1260.");
  return bytes;
}

export function checkTemplate(t: unknown): TemplateName {
  if (!isTemplateName(t)) throw new Refusal(400, `Choose a template: ${TEMPLATE_NAMES.join(", ")}.`);
  return t;
}
export function checkColor(c: unknown) {
  if (c === undefined) return undefined;
  if (typeof c !== "string" || !COLOR_RE.test(c)) throw new Refusal(400, "The color must be a six-digit hex, such as #000000.");
  return c.toLowerCase();
}

/** Pages the router can serve: static routes plus the demo chapters. */
export function hasPage(p: string) {
  return p === "/" || p === "/leaderboard" || /^\/demo\/[1-7]$/.test(p);
}

/** Writes the PNG and the entry (keeping its video) in the shared queue. */
export function saveEntry(entry: Entry, png: Uint8Array, template: TemplateName, color: string | undefined) {
  return serial(async () => {
    const m = await readManifest();
    const clash = m.entries.find((x) => x.path === entry.path && x.id !== entry.id);
    if (clash) throw new Refusal(409, `Another page already uses ${entry.path}.`);
    if (!hasPage(entry.path)) throw new Refusal(422, `${entry.path} has no page yet. Create the page first, then save its image.`);
    m.system.template = template;
    if (color !== undefined) m.system.color = color;
    const old = m.entries.find((x) => x.id === entry.id);
    const saved: Entry = { ...entry, version: sha12(png), savedHash: null };
    if (old?.video) saved.video = old.video;
    saved.savedHash = definitionHash(saved, m.system, template, TEMPLATE_USES[template].color ? m.system.color : undefined);
    m.entries = old ? m.entries.map((x) => (x.id === entry.id ? saved : x)) : [...m.entries, saved];
    await writeFileAtomic(imageFile(entry.id), png);
    await writeManifest(m);
    return { entry: saved, file: path.relative(ROOT, imageFile(entry.id)), bytes: png.length };
  });
}

/** Uploads into the sources folder under a cleaned, never-overwritten name. */
export async function storeUpload(name: unknown, data: unknown) {
  if (typeof name !== "string" || name.length > 200 || typeof data !== "string") throw new Refusal(400, "Upload a PNG, JPEG or WebP image.");
  const b = Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
  if (b.length > 10 * 1024 * 1024) throw new Refusal(413, "Images can be up to 10 MB.");
  const ext =
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png"
    : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "jpg"
    : b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" ? "webp"
    : null;
  if (!ext) throw new Refusal(415, "Upload a PNG, JPEG or WebP image.");
  const base =
    name
      .replace(/\.[^.]*$/, "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "image";
  const dir = path.join(ROOT, SOURCES);
  await mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.upload-${process.pid}-${Date.now()}.tmp`);
  await writeFile(tmp, b);
  try {
    for (let n = 1; n <= 999; n++) {
      const file = `${n === 1 ? base : `${base}-${n}`}.${ext}`;
      try {
        await link(tmp, path.join(dir, file));
        return { src: `${SOURCES}/${file}`, label: file, folder: SOURCES };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
    }
    throw new Refusal(409, "Too many files with this name.");
  } finally {
    await rm(tmp, { force: true });
  }
}
