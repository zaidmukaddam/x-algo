"use client";
// Browser capture: render the clean frame offscreen, inline its images and font, draw it through an SVG
// foreignObject onto a 2400×1260 canvas, export a PNG. No library.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { CAPTURE, pngSize, type Entry, type System } from "./shared";
import { familyCss, fitTitle, PageFrame, titleBoxFor } from "./templates";
import type { TemplateName } from "./template-names";

const FIT_FAIL = "The title doesn’t fit, even at 40px. Shorten it or break it differently, then save.";
const fontCache = new Map<string, Promise<string>>();

const toDataUrl = async (url: string) => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${url}.`);
  const blob = await res.blob();
  return new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => bad(new Error(`Could not load ${url}.`));
    r.readAsDataURL(blob);
  });
};

/** @font-face rules for the frame's family, inlined as data URLs. Empty for installed fonts. */
function inlineFont(family: string) {
  const hit = fontCache.get(family);
  if (hit) return hit;
  const names = family.split(",").map((f) => f.trim().replace(/^["']|["']$/g, ""));
  const p = (async () => {
    const found: { url: string; format: string; weight: string }[] = [];
    let any = false;
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const fam = rule.style.getPropertyValue("font-family").trim().replace(/^["']|["']$/g, "");
        if (!names.includes(fam) || (rule.style.getPropertyValue("font-style") || "normal") !== "normal") continue;
        any = true;
        for (const part of rule.style.getPropertyValue("src").split(/,(?![^(]*\))/)) {
          if (/local\(/.test(part)) continue;
          const url = part.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
          if (!url) continue;
          const fmt = part.match(/format\(["']?([a-z0-9-]+)["']?\)/i)?.[1]?.replace(/-variations$/, "") ?? url.match(/\.(woff2|woff|ttf|otf)(\?|$)/)?.[1]?.replace("ttf", "truetype").replace("otf", "opentype");
          if (!fmt || !["woff2", "woff", "truetype", "opentype"].includes(fmt)) continue;
          found.push({ url: new URL(url, sheet.href ?? document.baseURI).href, format: fmt, weight: rule.style.getPropertyValue("font-weight") || "400" });
          break;
        }
      }
    }
    if (!any) return ""; // installed fonts: the capturing machine resolves the stack
    if (!found.length) throw new Error(`Could not find the ${names[0]} font on this page.`);
    const css = await Promise.all(found.map(async (f) => `@font-face{font-family:"${names[0]}";src:url(${await toDataUrl(f.url)}) format("${f.format}");font-weight:${f.weight};font-style:normal;}`));
    return css.join("");
  })();
  fontCache.set(family, p);
  p.catch(() => fontCache.delete(family));
  return p;
}

export async function capture(entry: Entry, system: System, template: TemplateName, color?: string): Promise<string> {
  const fam = familyCss(system.font.family);
  await Promise.all([document.fonts.load(`${system.font.titleWeight} 150px ${fam}`), document.fonts.load(`${system.font.labelWeight} 24px ${fam}`)]);
  await document.fonts.ready;
  const box = titleBoxFor(entry, system, template);
  if (box && fitTitle(entry.title, system, box).overflow) throw new Error(FIT_FAIL);

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.inert = true;
  Object.assign(host.style, { position: "fixed", left: "-20000px", top: "0", width: "1200px", height: "630px", pointerEvents: "none" });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<PageFrame entry={entry} system={system} template={template} color={color} />));
    // fonts were ready before mounting, so the title renders visible; give React one frame for effects
    await new Promise((r) => requestAnimationFrame(r));
    const frame = host.querySelector<HTMLElement>("[data-og-frame]");
    if (!frame) throw new Error("The frame did not render.");
    const imgs = Array.from(frame.querySelectorAll("img"));
    await Promise.all(imgs.map((i) => i.decode().catch(() => Promise.reject(new Error(`Could not load ${i.getAttribute("src")}.`)))));

    const clone = frame.cloneNode(true) as HTMLElement;
    const cloned = Array.from(clone.querySelectorAll("img"));
    await Promise.all(cloned.map(async (c, i) => c.setAttribute("src", await toDataUrl(imgs[i].currentSrc || imgs[i].src))));
    const fontCss = await inlineFont(system.font.family);

    const xhtml = new XMLSerializer().serializeToString(clone);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${CAPTURE.width}" height="${CAPTURE.height}" viewBox="0 0 1200 630">` +
      `<foreignObject x="0" y="0" width="1200" height="630"><div xmlns="http://www.w3.org/1999/xhtml" style="width:1200px;height:630px;margin:0;padding:0;overflow:hidden">` +
      `<style>${fontCss}</style>${xhtml}</div></foreignObject></svg>`;
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = CAPTURE.width;
    canvas.height = CAPTURE.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, CAPTURE.width, CAPTURE.height);
    // Safari may paint a foreignObject's fonts and images only on a later draw
    await new Promise((r) => requestAnimationFrame(r));
    ctx.clearRect(0, 0, CAPTURE.width, CAPTURE.height);
    ctx.drawImage(image, 0, 0, CAPTURE.width, CAPTURE.height);

    const png = canvas.toDataURL("image/png");
    const bytes = Uint8Array.from(atob(png.slice(png.indexOf(",") + 1, png.indexOf(",") + 1 + 44)), (c) => c.charCodeAt(0));
    const size = pngSize(bytes);
    if (!size || size.width !== CAPTURE.width || size.height !== CAPTURE.height) throw new Error(`The capture came out ${size?.width ?? 0}×${size?.height ?? 0}, not 2400×1260.`);
    return png;
  } finally {
    root.unmount();
    host.remove();
  }
}

/** Image only with one source at zoom 1 that already has the frame's shape: send it as made. */
export async function sourcePng(src: string, method: "source-bytes" | "source-redraw"): Promise<string> {
  const res = await fetch(src, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${src}.`);
  const blob = await res.blob();
  if (method === "source-bytes") return toDataUrl(URL.createObjectURL(blob));
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return c.toDataURL("image/png");
}
