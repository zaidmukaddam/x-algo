// Shared by the tool (browser) and the endpoints (server). No DOM, no Node APIs.
import { TEMPLATE_USES, templateOrDefault, type TemplateName } from "./template-names";

export type Focus = { x: number; y: number };
export type Single = { src: string; focus: Focus; zoom?: number };
export type Sheet = { sheet: string[]; columns: number };
export type EntryImage = Single | Sheet | null;
export type Layout = "type-only" | "type-and-image" | "image-only";
export type Theme = "light" | "dark";
export type Video = { src: string; type: "video/mp4"; width: number; height: number; version?: string };

export type Entry = {
  id: string;
  path: string;
  title: string;
  group: string;
  theme: Theme;
  image: EntryImage;
  alt?: string;
  layout?: Layout;
  video?: Video;
  version: string | null;
  savedHash: string | null;
};

export type Palette = { background: string; ink: string; label: string };
export type System = {
  template: TemplateName;
  color?: string;
  domain: string;
  font: { family: string; titleWeight: number; labelWeight: number };
  colors: { light: Palette; dark: Palette; panel: string };
  margin: number;
  textBottom: number;
  panelGap: number;
  panelWidth: number;
  labelSize: number;
  labelLineHeight: number;
  labelGap: number;
  lineHeight: number;
  titleSize: { min: number; max: number };
  maxLines: number;
};
export type Manifest = { system: System; entries: Entry[] };

export const FRAME = { width: 1200, height: 630 };
export const CAPTURE = { width: 2400, height: 1260 };

export const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PATH_RE = /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/;
export const COLOR_RE = /^#[0-9a-f]{6}$/i;

export const isSheet = (i: EntryImage): i is Sheet => !!i && "sheet" in i;
export const isSingle = (i: EntryImage): i is Single => !!i && "src" in i;

/** The layout a page is drawn with. A page without an image is Type only whatever it says. */
export function layoutOf(e: Pick<Entry, "image" | "layout">): Layout {
  if (!e.image) return "type-only";
  return e.layout ?? "type-and-image";
}

/** JSON with keys sorted and undefined dropped, so key order never makes a draft. */
export function canonical(v: unknown): string {
  return JSON.stringify(sortKeys(v));
}
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = sortKeys(x);
    }
    return out;
  }
  return v;
}

/** 32-bit FNV-1a over UTF-16 code units, as 8 hex digits. */
export function fnv1a(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Normalize the way the server writes it: no zoom of 1, lowercase colors, no undefined keys. */
export function normalizeImage(i: EntryImage): EntryImage {
  if (!i) return null;
  if (isSheet(i)) return { sheet: [...i.sheet], columns: i.columns };
  const out: Single = { src: i.src, focus: { x: i.focus.x, y: i.focus.y } };
  if (i.zoom !== undefined && i.zoom !== 1) out.zoom = i.zoom;
  return out;
}

/** What a saved image was made from. Changes to anything here make the saved file Stale. */
export function definitionHash(entry: Entry, system: System, template: TemplateName, color?: string) {
  const layout = layoutOf(entry);
  const image = normalizeImage(entry.image);
  if (layout === "image-only") return fnv1a(canonical({ title: entry.title, layout, image, alt: entry.alt }));
  const uses = TEMPLATE_USES[templateOrDefault(template)];
  const sys: Record<string, unknown> = { ...system, template };
  if (uses.color) sys.color = (color ?? system.color ?? "#000000").toLowerCase();
  else delete sys.color;
  return fnv1a(canonical({ title: entry.title, theme: entry.theme, layout, image: layout === "type-only" ? null : image, system: sys, alt: entry.alt }));
}

/** At most 2400×1260 and within 1% of the frame's shape. */
export function fitsFrame(w: number, h: number) {
  return w > 0 && h > 0 && w <= CAPTURE.width && h <= CAPTURE.height && Math.abs(w / h / (FRAME.width / FRAME.height) - 1) <= 0.01;
}

/** How Save makes the PNG: capture the frame, or send an Image only source as made. */
export function saveMethod(o: { width: number; height: number; zoom?: number; sheet: boolean; layout: Layout; png: boolean }) {
  if (o.layout === "image-only" && !o.sheet && (o.zoom ?? 1) === 1 && fitsFrame(o.width, o.height)) return o.png ? "source-bytes" : "source-redraw";
  return "capture";
}

/** PNG width and height from its header, or null when it isn't a PNG. */
export function pngSize(b: Uint8Array) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || sig.some((v, i) => b[i] !== v)) return null;
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== "IHDR") return null;
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  return { width: u32(16), height: u32(20) };
}

/** Default draft for a sitemap page with no entry. */
export function draftFor(path: string, taken: Set<string>): Entry {
  let id = path === "/" ? "home" : path.slice(1).replace(/\//g, "-");
  for (let n = 2; taken.has(id); n++) id = `${path === "/" ? "home" : path.slice(1).replace(/\//g, "-")}-${n}`;
  const last = path.split("/").filter(Boolean).pop();
  const title = last ? last.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "Home";
  return { id, path, title, group: groupFor(path), theme: "light", image: null, version: null, savedHash: null };
}
export const groupFor = (path: string) => {
  const segs = path.split("/").filter(Boolean);
  return segs.length > 1 ? segs[0].charAt(0).toUpperCase() + segs[0].slice(1) : "Pages";
};
