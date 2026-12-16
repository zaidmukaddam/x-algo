"use client";
/*
 * Share image templates for the Link Previews tool.
 *
 * Every template draws one 1200×630 frame that the tool previews and captures at 2× (2400×1260). To add one:
 *   1. Write a Frame component below from the shared parts (FrameRoot, TextColumn, FittedTitle, Panel).
 *   2. Add its name and `uses` to lib/link-previews/template-names.ts.
 *   3. Add one entry to TEMPLATES with label, uses, titleBox, imageBox and Frame.
 * Don't change existing templates: every saved image was drawn by one of them.
 *
 * Rules every template keeps:
 *   - Inline styles only, no classes: the capture serializes the frame's DOM, so its look has to travel with it.
 *     Every element carries its own box model (see `reset`).
 *   - Images are a plain <img> (never next/image), because the capture needs the real source URL to inline it.
 *     This file is the one deliberate exception to using the framework's image component.
 *   - The title is drawn through FittedTitle, which fits it to the template's titleBox with the site's real font.
 *   - Type only when entry.image is null, never a placeholder. Handle sheets and both themes.
 *   - The text's bottom inset is system.textBottom (clears the pill X draws over a link card's bottom left).
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { isSheet, layoutOf, type Entry, type EntryImage, type System, type Theme } from "./shared";
import { TEMPLATE_USES, templateOrDefault, type TemplateName } from "./template-names";

type Box = { x: number; y: number; width: number; height: number };
export type TitleSlot = (t: { text: string; style: CSSProperties; fit: Fit }) => ReactNode;
export type FrameProps = { entry: Entry; system: System; color?: string; renderTitle?: TitleSlot; onFit?: (f: Fit) => void };
export type Fit = { size: number; lines: number; overflow: boolean };

// ─── element reset ───────────────────────────────────────────────────────────────
const reset: CSSProperties = {
  boxSizing: "border-box",
  margin: 0,
  padding: 0,
  border: 0,
  minWidth: 0,
  letterSpacing: "normal",
  textTransform: "none",
  textAlign: "left",
  fontStyle: "normal",
};
export const familyCss = (family: string) =>
  family
    .split(",")
    .map((f) => f.trim().replace(/^["']|["']$/g, ""))
    .map((f) => (/^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-[a-z-]+)$/.test(f) ? f : `"${f}"`))
    .join(", ");

/** Where an image source loads from in the dev server: public files by path, sources through the source route. */
export function imageUrl(src: string) {
  if (src.startsWith("public/")) return "/" + src.slice("public/".length);
  return `/link-previews/source?file=${encodeURIComponent(src.split("/").pop()!)}`;
}

// ─── title fitting (browser, real font) ──────────────────────────────────────────
const fitCache = new Map<string, Fit>();
let measurer: HTMLDivElement | null = null;
if (typeof document !== "undefined") document.fonts?.addEventListener?.("loadingdone", () => fitCache.clear());

export function fitTitle(text: string, system: System, box: { width: number; height: number }): Fit {
  const { family, titleWeight } = system.font;
  const key = `${family}|${titleWeight}|${box.width}x${box.height}|${text}`;
  const hit = fitCache.get(key);
  if (hit) return hit;
  if (typeof document === "undefined") return { size: system.titleSize.min, lines: 1, overflow: false };
  measurer ??= Object.assign(document.createElement("div"), { ariaHidden: "true" });
  if (!measurer.isConnected) document.body.appendChild(measurer);
  const m = measurer;
  Object.assign(m.style, {
    position: "absolute",
    left: "-99999px",
    top: "0",
    visibility: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "normal",
    wordBreak: "normal",
    fontFamily: familyCss(family),
    fontWeight: String(titleWeight),
    fontOpticalSizing: "auto",
    lineHeight: String(system.lineHeight),
    width: `${box.width}px`,
    padding: "0",
    margin: "0",
    letterSpacing: "normal",
  } satisfies Partial<CSSStyleDeclaration>);
  m.textContent = text.endsWith("\n") ? text + "​" : text;
  const measure = (size: number) => {
    m.style.fontSize = `${size}px`;
    const h = m.getBoundingClientRect().height;
    const lines = Math.max(1, Math.round(h / (size * system.lineHeight)));
    const ok = !(m.scrollWidth > m.clientWidth + 0.5) && lines <= system.maxLines && h <= box.height + 0.5;
    return { ok, lines };
  };
  let fit: Fit = { size: system.titleSize.min, lines: measure(system.titleSize.min).lines, overflow: true };
  for (let s = system.titleSize.max; s >= system.titleSize.min; s--) {
    const r = measure(s);
    if (!r.ok) continue;
    fit = { size: s, lines: r.lines, overflow: false };
    // prefer fewer lines within 10% smaller
    for (let t = s - 1; t >= Math.max(system.titleSize.min, Math.ceil(0.9 * s)); t--) {
      const q = measure(t);
      if (q.ok && q.lines < r.lines) {
        fit = { size: t, lines: q.lines, overflow: false };
        break;
      }
    }
    break;
  }
  fitCache.set(key, fit);
  return fit;
}

/** True once the title and label weights are loaded; the title stays hidden until then. */
export function useFontsReady(system: System) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const fam = familyCss(system.font.family);
    Promise.all([document.fonts.load(`${system.font.titleWeight} 150px ${fam}`), document.fonts.load(`${system.font.labelWeight} 24px ${fam}`)])
      .catch(() => undefined)
      .then(() => document.fonts.ready)
      .then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [system.font.family, system.font.titleWeight, system.font.labelWeight]);
  return ready;
}

// ─── shared parts ────────────────────────────────────────────────────────────────
function FrameRoot({ background, system, children }: { background: string; system: System; children: ReactNode }) {
  return (
    <div data-og-frame="" style={{ ...reset, position: "relative", display: "flex", width: 1200, height: 630, overflow: "hidden", background, fontFamily: familyCss(system.font.family), fontOpticalSizing: "auto" }}>
      {children}
    </div>
  );
}

function TextColumn({ width, padding, label, children, system }: { width: number; padding: string; label: string; children: ReactNode; system: System }) {
  return (
    <div style={{ ...reset, position: "relative", display: "flex", flexDirection: "column", flex: "none", width, height: 630, padding }}>
      <div style={{ ...reset, flex: "none", fontWeight: system.font.labelWeight, fontSize: system.labelSize, lineHeight: system.labelLineHeight, color: label, whiteSpace: "nowrap" }}>{system.domain}</div>
      <div style={{ ...reset, flexGrow: 1 }} />
      {children}
    </div>
  );
}

export function FittedTitle({ text, ink, box, system, renderTitle, onFit }: { text: string; ink: string; box: { width: number; height: number }; system: System; renderTitle?: TitleSlot; onFit?: (f: Fit) => void }) {
  const ready = useFontsReady(system);
  const fit = ready ? fitTitle(text, system, box) : { size: system.titleSize.min, lines: 1, overflow: false };
  useEffect(() => {
    if (ready) onFit?.(fit);
  }, [ready, fit.size, fit.lines, fit.overflow]);
  const style: CSSProperties = {
    ...reset,
    display: "block",
    width: box.width,
    fontFamily: familyCss(system.font.family),
    fontOpticalSizing: "auto",
    fontWeight: system.font.titleWeight,
    fontSize: fit.size,
    lineHeight: system.lineHeight,
    color: ink,
    whiteSpace: "pre-wrap",
    overflowWrap: "normal",
    wordBreak: "normal",
    visibility: ready ? "visible" : "hidden",
  };
  if (renderTitle) return <>{renderTitle({ text, style, fit })}</>;
  return (
    <div data-og-title="" style={style}>
      {text}
    </div>
  );
}

function Panel({ image, box, system, radius = 0, absolute = false }: { image: Exclude<EntryImage, null>; box: Box; system: System; radius?: number; absolute?: boolean }) {
  const img = (src: string, style: CSSProperties) => (
    // plain <img> on purpose: the capture needs the real source URL (see the top comment)
    <img src={imageUrl(src)} alt="" draggable={false} style={{ ...reset, display: "block", maxWidth: "none", maxHeight: "none", objectFit: "cover", ...style }} />
  );
  const base: CSSProperties = { ...reset, position: absolute ? "absolute" : "relative", flex: "none", width: box.width, height: box.height, overflow: "hidden", background: system.colors.panel, borderRadius: radius, ...(absolute ? { left: box.x, top: box.y } : {}) };
  if (isSheet(image)) {
    const n = image.sheet.length, cols = Math.max(1, image.columns), rows = Math.ceil(n / cols);
    const cw = Math.floor(box.width / cols), ch = Math.floor(box.height / rows);
    return (
      <div data-og-panel="" style={base}>
        {image.sheet.map((src, i) => {
          const c = i % cols, r = Math.floor(i / cols);
          return (
            <div key={i} style={{ ...reset, position: "absolute", left: c * cw, top: r * ch, width: c === cols - 1 ? box.width - cw * (cols - 1) : cw, height: r === rows - 1 ? box.height - ch * (rows - 1) : ch, overflow: "hidden" }}>
              {img(src, { width: "100%", height: "100%" })}
            </div>
          );
        })}
      </div>
    );
  }
  const pos = `${image.focus.x * 100}% ${image.focus.y * 100}%`;
  return (
    <div data-og-panel="" style={base}>
      {img(image.src, { width: box.width, height: box.height, objectPosition: pos, transformOrigin: pos, transform: image.zoom && image.zoom !== 1 ? `scale(${image.zoom})` : "none" })}
    </div>
  );
}

// ─── geometry ────────────────────────────────────────────────────────────────────
const titleH = (s: System) => 630 - s.margin - s.textBottom - Math.round(s.labelSize * s.labelLineHeight) - s.labelGap;
const typeOnlyBox = (s: System) => ({ width: 1200 - 2 * s.margin, height: titleH(s) });
const pad = (s: System, right: number) => `${s.margin}px ${right}px ${s.textBottom}px ${s.margin}px`;
const INSET = (s: System) => {
  const h = 630 - 2 * s.margin, w = Math.round((h * s.panelWidth) / 630);
  return { x: 1200 - s.margin - w, y: s.margin, width: w, height: h };
};

// ─── templates ───────────────────────────────────────────────────────────────────
function Plate({ entry, system, renderTitle, onFit }: FrameProps) {
  const c = system.colors[entry.theme as Theme];
  const img = entry.image;
  const colW = img ? 1200 - system.panelWidth : 1200;
  return (
    <FrameRoot background={c.background} system={system}>
      <TextColumn width={colW} padding={pad(system, img ? system.panelGap : system.margin)} label={c.label} system={system}>
        <FittedTitle text={entry.title} ink={c.ink} box={TEMPLATES.plate.titleBox(entry, system)} system={system} renderTitle={renderTitle} onFit={onFit} />
      </TextColumn>
      {img && <Panel image={img} box={{ x: colW, y: 0, width: system.panelWidth, height: 630 }} system={system} />}
    </FrameRoot>
  );
}

function luminance(hex: string) {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const contrast = (a: string, b: string) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
const mix = (ink: string, bg: string, a: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(ink.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");

export function posterColors(system: System, color?: string) {
  const bg = color && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : "#000000";
  const light = system.colors.dark.ink, dark = system.colors.light.ink;
  const ink = contrast(light, bg) >= contrast(dark, bg) ? light : dark;
  const label = mix(ink, bg, ink === light ? 0.72 : 0.6);
  return { bg, ink, label: contrast(label, bg) >= 4.5 ? label : ink };
}

function Poster({ entry, system, color, renderTitle, onFit }: FrameProps) {
  const p = posterColors(system, color ?? system.color);
  return (
    <FrameRoot background={p.bg} system={system}>
      <TextColumn width={1200} padding={pad(system, system.margin)} label={p.label} system={system}>
        <FittedTitle text={entry.title} ink={p.ink} box={typeOnlyBox(system)} system={system} renderTitle={renderTitle} onFit={onFit} />
      </TextColumn>
    </FrameRoot>
  );
}

function Inset({ entry, system, renderTitle, onFit }: FrameProps) {
  const c = system.colors[entry.theme as Theme];
  const img = entry.image;
  const card = INSET(system);
  return (
    <FrameRoot background={c.background} system={system}>
      <TextColumn width={img ? card.x : 1200} padding={pad(system, img ? system.panelGap : system.margin)} label={c.label} system={system}>
        <FittedTitle text={entry.title} ink={c.ink} box={TEMPLATES.inset.titleBox(entry, system)} system={system} renderTitle={renderTitle} onFit={onFit} />
      </TextColumn>
      {img && <Panel image={img} box={card} system={system} radius={24} absolute />}
    </FrameRoot>
  );
}

/** Image only skips the template: the image covers the whole frame, no label or title. */
function ImageOnly({ entry, system }: FrameProps) {
  return (
    <FrameRoot background={system.colors.panel} system={system}>
      {entry.image && <Panel image={entry.image} box={{ x: 0, y: 0, width: 1200, height: 630 }} system={system} absolute />}
    </FrameRoot>
  );
}

type Template = {
  label: string;
  uses: { theme: boolean; image: boolean; color: boolean };
  titleBox: (e: Entry, s: System) => { width: number; height: number };
  imageBox: (e: Entry, s: System) => Box | null;
  Frame: (p: FrameProps) => ReactNode;
};

export const TEMPLATES: Record<TemplateName, Template> = {
  plate: {
    label: "Plate",
    uses: TEMPLATE_USES.plate,
    titleBox: (e, s) => (e.image ? { width: 1200 - s.panelWidth - s.margin - s.panelGap, height: titleH(s) } : typeOnlyBox(s)),
    imageBox: (e, s) => (e.image ? { x: 1200 - s.panelWidth, y: 0, width: s.panelWidth, height: 630 } : null),
    Frame: Plate,
  },
  poster: {
    label: "Poster",
    uses: TEMPLATE_USES.poster,
    titleBox: (_e, s) => typeOnlyBox(s),
    imageBox: () => null,
    Frame: Poster,
  },
  inset: {
    label: "Inset",
    uses: TEMPLATE_USES.inset,
    titleBox: (e, s) => (e.image ? { width: INSET(s).x - s.margin - s.panelGap, height: titleH(s) } : typeOnlyBox(s)),
    imageBox: (e, s) => (e.image ? INSET(s) : null),
    Frame: Inset,
  },
};

/** The entry as its template sees it: Type only pages arrive with no image; templates without images too. */
export function drawn(entry: Entry, template: TemplateName): Entry {
  const layout = layoutOf(entry);
  if (layout === "type-only" || !TEMPLATE_USES[template].image) return { ...entry, image: null };
  return entry;
}

/** Draws a page's frame: Image only, or its template. */
export function PageFrame(p: FrameProps & { template: TemplateName }) {
  const t = templateOrDefault(p.template);
  if (layoutOf(p.entry) === "image-only") return <ImageOnly {...p} />;
  const T = TEMPLATES[t].Frame;
  return <T {...p} entry={drawn(p.entry, t)} />;
}

/** The box the title fits into for a page, or null in Image only. */
export function titleBoxFor(entry: Entry, system: System, template: TemplateName) {
  if (layoutOf(entry) === "image-only") return null;
  const t = templateOrDefault(template);
  return TEMPLATES[t].titleBox(drawn(entry, t), system);
}
/** The crop target's box: the template's image box, or the whole frame in Image only. */
export function imageBoxFor(entry: Entry, system: System, template: TemplateName): Box | null {
  if (!entry.image || isSheet(entry.image)) return null;
  if (layoutOf(entry) === "image-only") return { x: 0, y: 0, width: 1200, height: 630 };
  const t = templateOrDefault(template);
  return TEMPLATES[t].imageBox(drawn(entry, t), system);
}
