"use client";
// The Link Previews tool (dev only; imported only by page.dev.tsx). Spec: the link-previews skill's tool.md.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { capture, sourcePng } from "@/lib/link-previews/capture";
import { canonical, definitionHash, draftFor, isSheet, isSingle, layoutOf, saveMethod, type Entry, type Layout, type System, type Theme } from "@/lib/link-previews/shared";
import { fitTitle, imageBoxFor, imageUrl, PageFrame, TEMPLATES, titleBoxFor, type Fit, type TitleSlot } from "@/lib/link-previews/templates";
import { TEMPLATE_NAMES, TEMPLATE_USES, templateOrDefault, type TemplateName } from "@/lib/link-previews/template-names";
import { TOOL_CSS } from "./tool-css";

type Source = { src: string; label: string; folder: string };
type Props = { system: System; entries: Entry[]; exists: Record<string, boolean>; sizes: Record<string, { image: number | null; video: number | null }>; sources: Source[]; registry: string };
type View = { kind: "all" } | { kind: "template" } | { kind: "page"; id: string };
type Snapshot = { drafts: Record<string, Entry | undefined>; template: TemplateName; color: string | undefined; view: View };
type Step = { key: string; at: number; meta?: number; before: Snapshot; after: Snapshot };
type Status = "missing" | "draft" | "saved" | "stale";

const STATUS_LABEL: Record<Status, string> = { missing: "Missing", draft: "Draft", saved: "Saved", stale: "Stale" };
const OVERFLOW = "The title doesn’t fit, even at 40px. Shorten it or break it differently.";
const mbs = (n: number) => `${(n / 1e6).toFixed(n < 1e5 ? 2 : 1)} MB`;
const same = (a?: Entry, b?: Entry) => canonical(a) === canonical(b);
const headers = { "content-type": "application/json", "x-link-previews": "1" };

export function Tool(props: Props) {
  const { system, registry } = props;
  const [saved, setSaved] = useState<Record<string, Entry>>(() => Object.fromEntries(props.entries.map((e) => [e.id, e])));
  const [order] = useState(() => props.entries.map((e) => e.id));
  const [exists, setExists] = useState(props.exists);
  const [sizes, setSizes] = useState(props.sizes);
  const [sources, setSources] = useState(props.sources);
  const [drafts, setDrafts] = useState<Record<string, Entry | undefined>>({});
  const [template, setTemplate] = useState<TemplateName>(templateOrDefault(system.template));
  const [color, setColor] = useState<string | undefined>(system.color);
  const [view, setView] = useState<View>({ kind: "all" });
  const [past, setPast] = useState<Step[]>([]);
  const [future, setFuture] = useState<Step[]>([]);
  const [sitemap, setSitemap] = useState<string[]>([]);
  const [saving, setSaving] = useState<{ id?: string; i?: number; n?: number } | null>(null);
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [batchNote, setBatchNote] = useState("");
  const loadedSheets = useMemo(() => Object.fromEntries(props.entries.filter((e) => isSheet(e.image)).map((e) => [e.id, e.image])), [props.entries]);

  // ── pages: entries in manifest order, then sitemap pages with no entry ─────────
  useEffect(() => {
    (async () => {
      const paths = new Set<string>();
      const read = async (url: string, depth: number) => {
        const res = await fetch(url);
        if (!res.ok) return;
        const doc = new DOMParser().parseFromString(await res.text(), "application/xml");
        if (doc.querySelector("parsererror")) return;
        const locs = Array.from(doc.getElementsByTagName("loc")).map((l) => l.textContent?.trim() ?? "");
        if (doc.documentElement.nodeName === "sitemapindex") {
          if (depth === 0) for (const l of locs) await read(new URL(l).pathname, 1);
          return;
        }
        for (const l of locs) {
          try {
            let p = decodeURIComponent(new URL(l).pathname);
            if (p.length > 1) p = p.replace(/\/$/, "");
            paths.add(p);
          } catch {}
        }
      };
      await read("/sitemap.xml", 0).catch(() => undefined);
      setSitemap([...paths]);
    })();
  }, []);

  const missing = useMemo(() => {
    const taken = new Set([...order, ...Object.keys(saved)]);
    const have = new Set(Object.values(saved).map((e) => e.path));
    const out: Entry[] = [];
    for (const p of sitemap) {
      if (have.has(p) || !/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(p)) continue;
      const d = draftFor(p, taken);
      taken.add(d.id);
      out.push(d);
    }
    return out;
  }, [sitemap, saved, order]);

  const allIds = useMemo(() => {
    const ids = [...order, ...Object.keys(saved).filter((id) => !order.includes(id)), ...missing.map((m) => m.id).filter((id) => !saved[id])];
    return ids;
  }, [order, saved, missing]);
  const base = (id: string) => saved[id] ?? missing.find((m) => m.id === id);
  const current = (id: string): Entry | undefined => drafts[id] ?? base(id);
  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const id of allIds) {
      const e = current(id);
      if (!e) continue;
      g.set(e.group, [...(g.get(e.group) ?? []), id]);
    }
    return g;
  }, [allIds, drafts, saved, missing]);
  const sidebarIds = [...groups.values()].flat();

  const status = useCallback(
    (id: string): Status => {
      const s = saved[id];
      const d = drafts[id];
      if (!s && !d) return "missing";
      if (!s || (d && !same(d, s)) || !exists[id]) return "draft";
      if (!s.savedHash) return layoutOf(s) === "image-only" ? "saved" : "stale";
      return s.savedHash === definitionHash(s, system, template, TEMPLATE_USES[template].color ? color : undefined) ? "saved" : "stale";
    },
    [saved, drafts, exists, system, template, color],
  );
  const needsSaving = sidebarIds.filter((id) => status(id) !== "saved");

  if (view.kind === "page" && !current(view.id)) setView({ kind: "all" });

  // ── history ────────────────────────────────────────────────────────────────────
  const snap = (over?: Partial<Snapshot>): Snapshot => ({ drafts: { ...drafts }, template, color, view, ...over });
  const apply = (s: Snapshot) => {
    setDrafts(s.drafts);
    setTemplate(s.template);
    setColor(s.color);
    setView(s.view.kind === "page" && !current(s.view.id) && !s.drafts[s.view.id] ? { kind: "all" } : s.view);
  };
  const record = (key: string, after: Snapshot, merge?: (prev: Step) => boolean, meta?: number) => {
    const before = snap();
    if (canonical(before.drafts) === canonical(after.drafts) && before.template === after.template && before.color === after.color) return;
    const now = Date.now();
    setPast((p) => {
      const last = p[p.length - 1];
      if (last && last.key === key && now - last.at <= 1000 && (!merge || merge(last))) return [...p.slice(0, -1), { ...last, at: now, meta, after }];
      return [...p, { key, at: now, meta, before, after }];
    });
    setFuture([]);
    apply(after);
  };
  const editEntry = (id: string, kind: string, fn: (e: Entry) => Entry, merge?: (prev: Step) => boolean, meta?: number) => {
    const e = current(id);
    if (!e) return;
    const next = fn(e);
    if (same(next, e)) return;
    const d = { ...drafts };
    if (saved[id] && same(next, saved[id])) delete d[id];
    else d[id] = next;
    record(`${kind}:${id}`, snap({ drafts: d }), merge, meta);
  };
  const undo = () => {
    const s = past[past.length - 1];
    if (!s) return;
    setPast(past.slice(0, -1));
    setFuture([s, ...future]);
    apply(s.before);
  };
  const redo = () => {
    const s = future[0];
    if (!s) return;
    setFuture(future.slice(1));
    setPast([...past, s]);
    apply(s.after);
  };
  const undoRef = useRef({ undo, redo });
  undoRef.current = { undo, redo };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.altKey || !(e.metaKey || e.ctrlKey)) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && ["text", "search", "url", "tel", "email", "password", "number"].includes((t as HTMLInputElement).type))) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undoRef.current.undo();
      } else if ((k === "z" && e.shiftKey) || (k === "y" && e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        undoRef.current.redo();
      }
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);

  // ── saving ─────────────────────────────────────────────────────────────────────
  const saveOne = async (id: string): Promise<string | null> => {
    const e = current(id)!;
    try {
      const layout = layoutOf(e);
      let png: string;
      const img = e.image;
      if (layout === "image-only" && isSingle(img)) {
        const url = imageUrl(img.src);
        const blob = await (await fetch(url, { cache: "no-store" })).blob();
        const bmp = await createImageBitmap(blob);
        const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
        const method = saveMethod({ width: bmp.width, height: bmp.height, zoom: img.zoom, sheet: false, layout, png: head[0] === 0x89 && head[1] === 0x50 });
        png = method === "capture" ? await capture(e, system, template, color) : await sourcePng(url, method);
      } else png = await capture(e, system, template, color);
      const sendColor = TEMPLATE_USES[template].color || system.color !== undefined ? color : undefined;
      const res = await fetch("/link-previews/save", { method: "POST", headers, body: JSON.stringify({ entry: e, png, template, ...(sendColor ? { color: sendColor } : {}) }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The image could not be saved. Your draft is still here; try again.");
      const out = body.entry as Entry;
      setSaved((s) => ({ ...s, [id]: out }));
      setExists((x) => ({ ...x, [id]: true }));
      setSizes((x) => ({ ...x, [id]: { image: body.bytes, video: x[id]?.video ?? null } }));
      // edits made during the save stay a draft; adopt only the stamps, everywhere in history
      const stamp = (x?: Entry) => (x && x.id === id ? { ...x, version: out.version, savedHash: out.savedHash } : x);
      setDrafts((d) => {
        const cur = d[id];
        const n = { ...d };
        if (!cur || same(cur, e)) delete n[id];
        else n[id] = stamp(cur);
        return n;
      });
      const fix = (s: Step): Step => ({ ...s, before: { ...s.before, drafts: Object.fromEntries(Object.entries(s.before.drafts).map(([k, v]) => [k, stamp(v)])) }, after: { ...s.after, drafts: Object.fromEntries(Object.entries(s.after.drafts).map(([k, v]) => [k, stamp(v)])) } });
      setPast((p) => p.map(fix));
      setFuture((f) => f.map(fix));
      setFailures((f) => {
        const n = { ...f };
        delete n[id];
        return n;
      });
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFailures((f) => ({ ...f, [id]: msg }));
      return msg;
    }
  };
  const save = async (id: string) => {
    setSaving({ id });
    await saveOne(id);
    setSaving(null);
  };
  const saveAll = async () => {
    const queue = [...needsSaving];
    let failed = 0, first = "";
    setBatchNote("");
    for (const [i, id] of queue.entries()) {
      setSaving({ i: i + 1, n: queue.length });
      const r = await saveOne(id);
      if (r) {
        failed++;
        first ||= r;
      }
    }
    setSaving(null);
    if (failed) setBatchNote(`${failed} of ${queue.length} couldn’t be saved: ${first}`);
  };

  // ── render ─────────────────────────────────────────────────────────────────────
  const selected = view.kind === "page" ? current(view.id) : undefined;
  const pageNeeds = view.kind === "page" && status(view.id) !== "saved";
  const heading = view.kind === "all" ? "All" : view.kind === "template" ? "Template" : (selected?.path ?? "");

  return (
    <div className="lp">
      <style>{TOOL_CSS}</style>
      <aside className="lp-sidebar">
        <nav aria-label="Link previews">
          <Row label="All" active={view.kind === "all"} onClick={() => setView({ kind: "all" })} />
          <Row label="Template" active={view.kind === "template"} onClick={() => setView({ kind: "template" })} />
          {[...groups.entries()].map(([g, ids]) => (
            <div key={g}>
              {groups.size > 1 && <h2 className="lp-group">{g}</h2>}
              {ids.map((id) => (
                <Row key={id} label={current(id)!.path} active={view.kind === "page" && view.id === id} status={status(id)} onClick={() => setView({ kind: "page", id })} />
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <main className="lp-canvas">
        <header className="lp-header">
          <h1>{heading}</h1>
          <div className="lp-actions">
            {view.kind === "page" ? (
              <>
                {failures[view.id] && <span className="lp-note" role="status">{failures[view.id]}</span>}
                {(pageNeeds || saving?.id === view.id) && (
                  <button className="lp-primary" disabled={!!saving} onClick={() => save(view.id)}>
                    {saving?.id === view.id ? "Saving…" : "Save"}
                  </button>
                )}
              </>
            ) : (
              <>
                {batchNote && <span className="lp-note" role="status">{batchNote}</span>}
                {(needsSaving.length > 0 || saving?.n) && (
                  <button className="lp-primary" disabled={!!saving} onClick={saveAll}>
                    {saving?.n ? `Saving ${saving.i} of ${saving.n}…` : "Save all"}
                  </button>
                )}
              </>
            )}
          </div>
        </header>
        <div className="lp-content">
          {view.kind === "all" && (
            <div className="lp-grid">
              {sidebarIds.map((id) => {
                const e = current(id)!;
                const st = status(id);
                return (
                  <figure key={id} className="lp-card">
                    <Scaled>
                      <PageFrame entry={e} system={system} template={template} color={color} />
                    </Scaled>
                    <figcaption className="lp-caption">
                      <span className="lp-path">{e.path}</span>
                      {e.video && <span>Video</span>}
                      {st !== "saved" && <Dot status={st} />}
                    </figcaption>
                    <button className="lp-cover" onClick={() => setView({ kind: "page", id })}>
                      <span className="lp-sr">Edit {e.path}</span>
                    </button>
                  </figure>
                );
              })}
            </div>
          )}
          {view.kind === "template" && (
            <TemplateGallery
              system={system}
              template={template}
              color={color}
              sample={sampleEntry(sidebarIds.map((id) => current(id)!))}
              registry={registry}
              onTemplate={(t) => record("template", snap({ template: t }))}
              onColor={(c) => record("color", snap({ color: c }))}
            />
          )}
          {view.kind === "page" && selected && (
            <PageView
              key={selected.id}
              entry={selected}
              system={system}
              template={template}
              color={color}
              sources={sources}
              loadedSheet={loadedSheets[selected.id]}
              hasEntry={!!saved[selected.id]}
              savedFile={!!exists[selected.id]}
              sizes={sizes[selected.id]}
              edit={(kind, fn, merge, meta) => editEntry(selected.id, kind, fn, merge, meta)}
              onUploaded={(s) => setSources((x) => (x.some((y) => y.src === s.src) ? x : [...x, s].sort((a, b) => a.label.localeCompare(b.label))))}
              onVideo={(video, bytes) => {
                setSaved((s) => {
                  const cur = s[selected.id];
                  if (!cur) return s;
                  const n = { ...cur };
                  if (video) n.video = video;
                  else delete n.video;
                  return { ...s, [selected.id]: n };
                });
                setDrafts((d) => {
                  const cur = d[selected.id];
                  if (!cur) return d;
                  const n = { ...cur };
                  if (video) n.video = video;
                  else delete n.video;
                  return { ...d, [selected.id]: n };
                });
                setSizes((x) => ({ ...x, [selected.id]: { image: x[selected.id]?.image ?? null, video: bytes } }));
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function sampleEntry(pages: Entry[]): Entry {
  return (
    pages.find((e) => layoutOf(e) === "type-and-image" && isSingle(e.image)) ??
    pages[0] ?? { id: "sample", path: "/", title: "Your page title", group: "Pages", theme: "light", image: null, version: null, savedHash: null }
  );
}

function Row({ label, active, status, onClick }: { label: string; active: boolean; status?: Status; onClick: () => void }) {
  return (
    <button className="lp-row" aria-current={active ? "page" : undefined} onClick={onClick}>
      <span className="lp-row-label">{label}</span>
      {status && status !== "saved" && <Dot status={status} />}
    </button>
  );
}
function Dot({ status }: { status: Status }) {
  return <span className={`lp-dot lp-dot-${status}`} role="img" aria-label={STATUS_LABEL[status]} title={STATUS_LABEL[status]} />;
}

/** A 1200×630 frame scaled to its box's width. */
function Scaled({ children, layer }: { children: ReactNode; layer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1200));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="lp-frame">
      <div className="lp-layer" style={{ transform: `scale(${scale ?? 1})`, visibility: scale === null ? "hidden" : "visible", ["--frame-scale" as string]: scale ?? 1 } as CSSProperties}>
        {children}
        {layer}
      </div>
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current?.querySelector<HTMLElement>('[aria-checked="true"]');
      if (el) setThumb({ x: el.offsetLeft, w: el.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, [value]);
  useEffect(() => {
    if (thumb) placed.current = true;
  }, [thumb]);
  const move = (dir: number) => {
    const i = options.findIndex(([v]) => v === value);
    const n = options[(i + dir + options.length) % options.length][0];
    onChange(n);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-v="${n}"]`)?.focus());
  };
  return (
    <div ref={ref} className="lp-seg" role="radiogroup" aria-label={label}>
      <span className="lp-seg-thumb" style={{ transform: `translateX(${thumb?.x ?? 0}px)`, width: thumb?.w ?? 0, transition: placed.current ? undefined : "none" }} />
      {options.map(([v, l]) => (
        <button
          key={v}
          data-v={v}
          role="radio"
          aria-checked={v === value}
          tabIndex={v === value ? 0 : -1}
          className="lp-seg-opt"
          onClick={() => v !== value && onChange(v)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(-1));
            if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(1));
          }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

const Chevron = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden style={{ flex: "none", color: "var(--lp-muted)" }}>
    <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// ── page view ────────────────────────────────────────────────────────────────────
type EditFn = (kind: string, fn: (e: Entry) => Entry, merge?: (prev: Step) => boolean, meta?: number) => void;
const natural = new Map<string, Promise<{ w: number; h: number }>>();
const naturalSize = (src: string) => {
  let p = natural.get(src);
  if (!p) {
    p = new Promise((ok) => {
      const i = new Image();
      i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight });
      i.onerror = () => ok({ w: 0, h: 0 });
      i.src = imageUrl(src);
    });
    natural.set(src, p);
  }
  return p;
};

function PageView({
  entry, system, template, color, sources, loadedSheet, hasEntry, savedFile, sizes, edit, onUploaded, onVideo,
}: {
  entry: Entry; system: System; template: TemplateName; color?: string; sources: Source[]; loadedSheet?: Entry["image"]; hasEntry: boolean; savedFile: boolean;
  sizes?: { image: number | null; video: number | null }; edit: EditFn; onUploaded: (s: Source) => void; onVideo: (v: Entry["video"] | undefined, bytes: number | null) => void;
}) {
  const uses = TEMPLATE_USES[template];
  const layout = layoutOf(entry);
  const [fit, setFit] = useState<Fit | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [note, setNote] = useState("");
  const [videoNote, setVideoNote] = useState("");
  const [videoBusy, setVideoBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pendingLayout, setPendingLayout] = useState<Layout | null>(null);
  const box = titleBoxFor(entry, system, template);
  const overflow = layout !== "image-only" && !!box && (fit?.overflow ?? fitTitle(entry.title, system, box).overflow);
  const imgBox = imageBoxFor(entry, system, template);
  const canImage = uses.image || layout === "image-only";

  const firstSource = (): Entry["image"] => entry.image ?? loadedSheet ?? (sources[0] ? { src: sources[0].src, focus: { x: 0.5, y: 0.5 } } : null);
  const chooseLayout = (l: Layout) => {
    if (l === "type-only") return edit("layout", (e) => ({ ...e, layout: "type-only" }));
    const img = firstSource();
    if (!img) {
      setPendingLayout(l);
      setPickerOpen(true);
      return;
    }
    edit("layout", (e) => ({ ...e, image: e.image ?? img, layout: l }));
  };
  const chooseSource = (src: string | "sheet") => {
    setPickerOpen(false);
    const img: Entry["image"] = src === "sheet" ? loadedSheet! : { src, focus: { x: 0.5, y: 0.5 } };
    if (src !== "sheet" && isSingle(entry.image) && entry.image.src === src && layout !== "type-only") return;
    edit("source", (e) => {
      const next: Layout = pendingLayout ?? (layoutOf(e) === "type-only" ? (uses.image ? "type-and-image" : "image-only") : layoutOf(e));
      return { ...e, image: img, layout: next };
    });
    setPendingLayout(null);
  };

  const upload = async (file: File): Promise<boolean> => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setNote("Upload a PNG, JPEG or WebP image.");
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      setNote("Images can be up to 10 MB.");
      return false;
    }
    setNote("Uploading…");
    const data = await new Promise<string>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result as string);
      r.readAsDataURL(file);
    });
    const res = await fetch("/link-previews/upload", { method: "POST", headers, body: JSON.stringify({ name: file.name, data }) });
    const body = await res.json().catch(() => ({ error: "The image could not be uploaded. Try again." }));
    if (!res.ok) {
      setNote(body.error);
      return false;
    }
    setNote("");
    onUploaded(body.source);
    chooseSource(body.source.src);
    return true;
  };

  const sendVideo = async (file: File) => {
    if (!hasEntry || !savedFile) return setVideoNote("Save this page’s image before adding a video.");
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const brand = String.fromCharCode(...head.slice(8, 12));
    if (String.fromCharCode(...head.slice(4, 8)) !== "ftyp" || !["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "mmp4", "MSNV", "dash"].includes(brand))
      return setVideoNote("That isn’t an MP4 video. Export it as MP4 (H.264) and try again.");
    if (file.size > 8 * 1024 * 1024) return setVideoNote(`Videos can be up to 8.4 MB. This one is ${mbs(file.size)}.`);
    const dims = await new Promise<{ w: number; h: number } | null>((ok) => {
      const v = document.createElement("video");
      v.muted = true;
      v.preload = "metadata";
      v.onloadedmetadata = () => ok({ w: v.videoWidth, h: v.videoHeight });
      v.onerror = () => ok(null);
      v.src = URL.createObjectURL(file);
    });
    if (!dims) return setVideoNote("This browser can’t read that video.");
    if (!dims.w || !dims.h) return setVideoNote("This video has no picture.");
    setVideoBusy(true);
    setVideoNote("Uploading the video…");
    const res = await fetch(`/link-previews/video?id=${entry.id}&width=${dims.w}&height=${dims.h}`, { method: "POST", headers: { "content-type": "video/mp4", "x-link-previews": "1" }, body: file });
    const body = await res.json().catch(() => ({}));
    setVideoBusy(false);
    if (!res.ok) return setVideoNote(body.error ?? "The video could not be saved. Try again.");
    setVideoNote("");
    onVideo(body.video, body.bytes);
  };
  const removeVideo = async () => {
    setVideoBusy(true);
    const res = await fetch("/link-previews/video", { method: "POST", headers, body: JSON.stringify({ id: entry.id, remove: true }) });
    const body = await res.json().catch(() => ({}));
    setVideoBusy(false);
    if (!res.ok) return setVideoNote(body.error ?? "The video could not be removed. Try again.");
    onVideo(undefined, null);
    setVideoNote(`Video removed. The file is still at ${body.kept ?? entry.video?.src}.`);
  };

  const onDrop = async (files: FileList) => {
    const list = Array.from(files);
    const video = list.find((f) => f.type.startsWith("video/") || /\.(mp4|m4v|mov|webm)$/i.test(f.name));
    if (video) return sendVideo(video);
    const img = list.find((f) => ["image/png", "image/jpeg", "image/webp"].includes(f.type));
    if (img && canImage) return void upload(img);
    setNote(!canImage ? "Drop an MP4 video." : hasEntry ? "Drop a PNG, JPEG or WebP image, or an MP4 video." : "Drop a PNG, JPEG or WebP image. A video can be added once this page’s image is saved.");
  };

  const renderTitle: TitleSlot = ({ text, style }) => <EditableTitle value={text} style={style} onChange={(v) => edit("title", (e) => ({ ...e, title: v }), (prev) => prev.meta === (v.match(/\n/g)?.length ?? 0), v.match(/\n/g)?.length ?? 0)} />;

  const layoutOptions: [Layout, string][] = uses.image ? [["type-only", "Text"], ["type-and-image", "Text & Image"], ["image-only", "Image"]] : [["type-only", "Text"], ["image-only", "Image"]];
  const layoutValue: Layout = !uses.image && layout === "type-and-image" ? "type-only" : layout;
  const showPicker = layout !== "type-only" || pendingLayout !== null;
  const vfile = entry.video;

  return (
    <div className="lp-work">
      <div
        className="lp-drop"
        data-over={dragOver || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void onDrop(e.dataTransfer.files);
        }}
      >
        <Scaled layer={imgBox && isSingle(entry.image) ? <CropTarget entry={entry} box={imgBox} edit={edit} /> : null}>
          <PageFrame entry={entry} system={system} template={template} color={color} renderTitle={renderTitle} onFit={setFit} />
        </Scaled>
      </div>
      <div className="lp-controls">
        {uses.theme && layout !== "image-only" && (
          <Segmented<Theme> label="Theme" value={entry.theme} options={[["light", "Light"], ["dark", "Dark"]]} onChange={(t) => edit("theme", (e) => ({ ...e, theme: t }))} />
        )}
        <Segmented<Layout> label="Layout" value={layoutValue} options={layoutOptions} onChange={chooseLayout} />
        {showPicker && (
          <Picker
            entry={entry}
            sources={sources}
            loadedSheet={loadedSheet}
            open={pickerOpen}
            setOpen={(o) => {
              setPickerOpen(o);
              if (!o) setPendingLayout(null);
            }}
            onChoose={chooseSource}
            onUpload={upload}
            note={note}
          />
        )}
        {(hasEntry || savedFile) && (
          <>
            {vfile ? (
              <>
                <VideoButton label="Replace video" busy={videoBusy} onFile={sendVideo} />
                <button className="lp-quiet" disabled={videoBusy} onClick={removeVideo}>
                  Remove video
                </button>
              </>
            ) : (
              <VideoButton label="Add video" busy={videoBusy} onFile={sendVideo} />
            )}
          </>
        )}
      </div>
      {vfile && (
        <div className="lp-video">
          <video src={`/${vfile.src.replace(/^public\//, "")}${vfile.version ? `?v=${vfile.version}` : ""}`} muted loop autoPlay playsInline aria-label="Video preview" />
          <div className="lp-video-meta">
            <span className="lp-tnum" style={{ color: "var(--lp-text)" }}>
              {sizes?.video == null ? `File missing: ${vfile.src}, ` : `${mbs(sizes.video)}, `}
              {vfile.width}×{vfile.height}
            </span>
            <span>Plays in Messages. Other apps show the image.</span>
            {(sizes?.image ?? 0) + (sizes?.video ?? 0) > 10_000_000 && (
              <span role="alert" className="lp-alert">
                <Dot status="stale" />
                The saved image and this video come to {mbs((sizes?.image ?? 0) + (sizes?.video ?? 0))}, over the 10 MB Messages loads for one link.
              </span>
            )}
          </div>
        </div>
      )}
      {(overflow || note || videoNote) && (
        <div className="lp-status">
          {overflow && (
            <span role="alert" className="lp-alert" style={{ color: "var(--lp-text)" }}>
              <Dot status="stale" />
              {OVERFLOW}
            </span>
          )}
          {(note || videoNote) && !pickerOpen && <span role="status">{note || videoNote}</span>}
        </div>
      )}
    </div>
  );
}

function VideoButton({ label, busy, onFile }: { label: string; busy: boolean; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="lp-quiet" disabled={busy} onClick={() => ref.current?.click()}>
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="video/mp4"
        aria-label="Video file"
        className="lp-sr"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </>
  );
}

/** The template's title slot, editable in place with the exact title style. */
function EditableTitle({ value, style, onChange }: { value: string; style: CSSProperties; onChange: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const paint = (el: HTMLElement, v: string) => {
    el.textContent = v;
    if (v.endsWith("\n")) el.appendChild(document.createElement("br"));
  };
  useLayoutEffect(() => {
    const el = ref.current!;
    if (last.current === value) return;
    const focused = document.activeElement === el;
    paint(el, value);
    last.current = value;
    if (focused) {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      const s = getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
    }
  }, [value]);
  const read = () => {
    const el = ref.current!;
    const v = (el.textContent ?? "").replace(/ /g, " ");
    const br = el.lastChild?.nodeName === "BR";
    if (v.endsWith("\n") && !br) el.appendChild(document.createElement("br"));
    if (!v.endsWith("\n") && br) el.lastChild!.remove();
    last.current = v;
    onChange(v);
  };
  const insert = (text: string) => document.execCommand("insertText", false, text);
  return (
    <div
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label="Title"
      aria-multiline="true"
      tabIndex={0}
      spellCheck={false}
      className="lp-title"
      style={{ ...style, position: "relative", zIndex: 2, cursor: "text" }}
      onInput={read}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          insert("\n");
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        insert(e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
      }}
      onDrop={(e) => e.preventDefault()}
    />
  );
}

/** Drag (or arrow keys) to move the image inside its box. */
function CropTarget({ entry, box, edit }: { entry: Entry; box: { x: number; y: number; width: number; height: number }; edit: EditFn }) {
  const img = entry.image as Extract<Entry["image"], { src: string }>;
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ x: number; y: number; focus: { x: number; y: number }; started: number; moved: number } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  useEffect(() => {
    let live = true;
    naturalSize(img.src).then((n) => live && setNat(n));
    return () => {
      live = false;
    };
  }, [img.src]);
  const slack = () => {
    if (!nat?.w) return { x: 0, y: 0 };
    const cover = Math.max(box.width / nat.w, box.height / nat.h) * (img.zoom ?? 1);
    return { x: nat.w * cover - box.width, y: nat.h * cover - box.height };
  };
  const moveBy = (dx: number, dy: number, start: { x: number; y: number }, kind: string, key?: number) => {
    const s = slack();
    const r = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    const fx = s.x > 0.5 ? r(start.x - dx / s.x) : start.x;
    const fy = s.y > 0.5 ? r(start.y - dy / s.y) : start.y;
    edit(kind, (e) => ({ ...e, image: { ...(e.image as typeof img), focus: { x: fx, y: fy } } }), (prev) => (key === undefined ? true : prev.meta === key), key);
  };
  return (
    <div
      role="group"
      aria-label="Image crop. Drag or use the arrow keys to move the image."
      tabIndex={0}
      className="lp-crop"
      style={{ left: box.x, top: box.y, width: box.width, height: box.height, cursor: grabbing ? "grabbing" : "grab" }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.focus();
        drag.current = { x: e.clientX, y: e.clientY, focus: { ...img.focus }, started: Date.now(), moved: Date.now() };
        setGrabbing(true);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const scale = e.currentTarget.getBoundingClientRect().width / box.width;
        if (Date.now() - d.moved > 1000) d.started = Date.now(); // holding still mid-drag starts a new step
        d.moved = Date.now();
        moveBy((e.clientX - d.x) / scale, (e.clientY - d.y) / scale, d.focus, "crop", d.started);
      }}
      onPointerUp={() => {
        drag.current = null;
        setGrabbing(false);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setGrabbing(false);
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 50 : 10;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (!d) return;
        e.preventDefault();
        moveBy(d[0], d[1], img.focus, "nudge");
      }}
    />
  );
}

function Picker({
  entry, sources, loadedSheet, open, setOpen, onChoose, onUpload, note,
}: {
  entry: Entry; sources: Source[]; loadedSheet?: Entry["image"]; open: boolean; setOpen: (o: boolean) => void; onChoose: (src: string | "sheet") => void; onUpload: (f: File) => Promise<boolean>; note: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const used = isSingle(entry.image) ? entry.image.src : isSheet(entry.image) ? "sheet" : null;
  const options: { key: string; label: string; thumb: string }[] = [
    ...(isSheet(loadedSheet ?? null) ? [{ key: "sheet", label: `Sheet of ${(loadedSheet as { sheet: string[] }).sheet.length}`, thumb: (loadedSheet as { sheet: string[] }).sheet[0] }] : []),
    ...sources.map((s) => ({ key: s.src, label: s.label, thumb: s.src })),
  ];
  const name = used === "sheet" ? options[0]?.label : (used?.split("/").pop() ?? "Choose an image");
  const thumb = used === "sheet" ? options[0]?.thumb : used;
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => (ref.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? ref.current?.querySelector<HTMLElement>('[role="option"]'))?.focus());
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div style={{ position: "relative" }}>
      <button ref={btn} className="lp-picker" aria-haspopup="listbox" aria-expanded={open} aria-label={`Image source: ${name}`} onClick={() => setOpen(!open)}>
        {thumb ? <img src={imageUrl(thumb)} alt="" width={24} height={24} /> : <span className="lp-picker-empty" />}
        <span className="lp-path">{name}</span>
        <Chevron />
      </button>
      {open && (
        <div ref={ref} className="lp-pop">
          <div className="lp-pop-grid" role="listbox" aria-label="Image source">
            {options.map((o) => (
              <button
                key={o.key}
                role="option"
                aria-selected={used === o.key}
                className="lp-opt"
                onClick={() => {
                  onChoose(o.key);
                  btn.current?.focus();
                }}
              >
                <img src={imageUrl(o.thumb)} alt="" loading="lazy" />
                <span className="lp-path">{o.label}</span>
              </button>
            ))}
          </div>
          <div className="lp-pop-foot">
            <button className="lp-quiet" disabled={busy} onClick={() => file.current?.click()}>
              {busy ? "Uploading…" : "Upload"}
            </button>
            <span>{note && note !== "Uploading…" ? note : "PNG, JPEG or WebP, up to 10 MB"}</span>
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="lp-sr"
              aria-label="Image file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setBusy(true);
                await onUpload(f);
                setBusy(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ── template gallery ─────────────────────────────────────────────────────────────
function TemplateGallery({ system, template, color, sample, registry, onTemplate, onColor }: { system: System; template: TemplateName; color?: string; sample: Entry; registry: string; onTemplate: (t: TemplateName) => void; onColor: (c: string) => void }) {
  const [copied, setCopied] = useState(false);
  const prompt = `I want a new share image template for this site.\n\nWhat I want: [Describe it: where the title and image go, the colors, the type, anything else.]\n\nRead the comment at the top of ${registry || "the file that defines the share image templates"} first. It explains how templates work and the rules to keep. Add mine there as a new template, and don't change the existing ones. It will appear in the Template gallery of the Link Previews tool.`;
  const [pre, slot, post] = prompt.split(/(\[Describe it:[^\]]*\])/);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const t = document.createElement("textarea");
      t.value = prompt;
      t.className = "lp-sr";
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="lp-gallery">
      {TEMPLATE_NAMES.map((name) => {
        const t = TEMPLATES[name];
        const cur = name === template;
        return (
          <figure key={name} className="lp-card">
            <div className={cur ? "lp-current" : undefined}>
              <Scaled>
                <PageFrame entry={sample} system={system} template={name} color={color} />
              </Scaled>
            </div>
            <figcaption className="lp-caption" style={{ minHeight: 36 }}>
              <span className="lp-path">{t.label}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {t.uses.color && (
                  <label className="lp-color">
                    <span className="lp-swatch" style={{ background: color ?? "#000000" }} />
                    {(color ?? "#000000").toUpperCase()}
                    <Chevron />
                    <input type="color" aria-label={`${t.label} background color`} value={color ?? "#000000"} onChange={(e) => onColor(e.target.value.toLowerCase())} />
                  </label>
                )}
                {cur && <span style={{ color: "var(--lp-text)", fontWeight: 500 }}>Current</span>}
              </span>
            </figcaption>
            <button className="lp-cover" aria-pressed={cur} onClick={() => !cur && onTemplate(name)}>
              <span className="lp-sr">{cur ? `${t.label}, the current template` : `Use ${t.label} for every page`}</span>
            </button>
          </figure>
        );
      })}
      <figure className="lp-card">
        <div className="lp-prompt">
          <p>
            {pre}
            <mark>{slot}</mark>
            {post}
          </p>
          <button className="lp-quiet" onClick={copy}>
            {copied ? "Copied" : "Copy prompt"}
          </button>
        </div>
        <figcaption className="lp-caption">Make your own</figcaption>
      </figure>
    </div>
  );
}

