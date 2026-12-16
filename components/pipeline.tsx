"use client";
import { useEffect, useRef, useState } from "react";
import { STACK } from "./art";

export type StageView = { id: string; title: string; short: string; summary: string; components: { name: string; href: string; what?: string }[] };

// One pass from source to feed, in milliseconds, and how many posts are in flight.
const LIFE = 15_000;
const POSTS = 150;
const FEW = 5; // parts named before "and N more"
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The For You pipeline in motion. Each column is a stage, and each segment in it is one real component, in running
 * order. Posts leave a source, get filled in, lose some to the filters, take the size and height of their score, and
 * line up as a feed. The posts themselves are an illustration: upstream doesn't publish how many pass each stage.
 */
export function Pipeline({ stages }: { stages: StageView[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(3);
  const [part, setPart] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const pick = (i: number) => {
    if (i === open) return;
    setOpen(i);
    setPart(null);
    setAll(false);
  };
  const focus = useRef({ open, part });
  focus.current = { open, part };

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    let ink = "", raf = 0, w = 0, h = 0, visible = true;
    const counts = stages.map((s) => s.components.length);
    const glow = stages.map(() => 0); // how lit each column is, eased toward the open stage

    const read = () => (ink = getComputedStyle(el).color);
    const size = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = w * dpr;
      el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const gate = (i: number) => ((i + 0.5) / stages.length) * w;
    const slot = (i: number, k: number) => ((k + 0.5) / counts[i]) * h;

    const draw = (now: number) => {
      const t = still.matches ? LIFE * 3.4 : now + LIFE * 3;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ctx.strokeStyle = ink;
      const small = w < 640;
      const unit = small ? 3 : 5;

      // the viewer, and the request fanning out to every source
      const vx = gate(0), sx = gate(1);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.lineDashOffset = -t / 60;
      ctx.globalAlpha = 0.3;
      for (let k = 0; k < counts[1]; k++) {
        ctx.beginPath();
        ctx.moveTo(vx, h / 2);
        ctx.bezierCurveTo(mix(vx, sx, 0.5), h / 2, mix(vx, sx, 0.5), slot(1, k), sx, slot(1, k));
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // columns: one segment per component
      stages.forEach((_, i) => {
        glow[i] += ((focus.current.open === i ? 1 : 0) - glow[i]) * (still.matches ? 1 : 0.12);
        const gap = counts[i] > 12 ? 3 : 6;
        const seg = h / counts[i] - gap;
        for (let k = 0; k < counts[i]; k++) {
          const hot = focus.current.open === i && focus.current.part === k;
          ctx.globalAlpha = hot ? 1 : focus.current.open === i && focus.current.part !== null ? 0.28 : mix(0.34, 0.95, glow[i]);
          const sw = hot ? unit + 4 : mix(1.5, small ? 2.5 : 4, glow[i]);
          ctx.fillRect(gate(i) - sw / 2, slot(i, k) - seg / 2, sw, seg);
        }
      });
      ctx.globalAlpha = 1;
      const vs = small ? 12 : 18;
      ctx.clearRect(vx - vs, h / 2 - vs, vs * 2, vs * 2);
      ctx.fillRect(vx - vs / 2, h / 2 - vs / 2, vs, vs);

      // posts
      const from = gate(1), to = w + 20;
      for (let n = 0; n < POSTS; n++) {
        const clock = t / LIFE + n / POSTS;
        const id = n + Math.floor(clock) * POSTS; // a new post each time round
        const p = clock % 1;
        const score = hash(id + 0.3) ** 1.6;
        const fate = hash(id + 0.7);
        const dies = fate < 0.52 ? 3 : fate < 0.58 ? 5 : -1;
        let x = mix(from, to, p);
        const start = slot(1, Math.floor(hash(id) * counts[1]));
        const drift = h * (0.06 + 0.88 * hash(id + 0.1));
        let y = mix(start, drift, ease((x - from) / (gate(2) - from)));
        // past scoring, height is the score: best at the top
        const ranked = ease((x - gate(4)) / (gate(5) - gate(4)));
        y = mix(y, h * (0.05 + 0.9 * (1 - score)), ranked);
        let s = unit * mix(1, 0.6 + 1.7 * score, ranked);
        let alpha = Math.min(1, (x - from) / 24) * mix(0.75, 0.25 + 0.75 * score, ranked) * Math.min(1, (w - x) / 60 + 0.15);
        if (dies >= 0 && x > gate(dies)) {
          // filtered out: stops at the column, then falls away
          const gone = (x - gate(dies)) / (w * 0.07);
          if (gone > 1) continue;
          x = gate(dies) + 6 * gone;
          y += 46 * gone * gone;
          alpha *= 1 - gone;
          s *= 1 - 0.5 * gone;
        }
        ctx.globalAlpha = Math.max(0, alpha);
        if (x < gate(2)) {
          ctx.lineWidth = 1.2;
          ctx.strokeRect(x - s / 2, y - s / 2, s, s); // hollow until its details are loaded
        } else ctx.fillRect(x - s / 2, y - s / 2, s * mix(1, 2.2, ranked * score), s);
      }
      ctx.globalAlpha = 1;
      if (visible && !still.matches) raf = requestAnimationFrame(draw);
    };
    const kick = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };
    const theme = () => (read(), kick());
    read();
    size();
    kick();
    const ro = new ResizeObserver(() => (size(), kick()));
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => ((visible = e.isIntersecting), visible && kick()));
    io.observe(el);
    scheme.addEventListener("change", theme);
    still.addEventListener("change", kick);
    el.addEventListener("redraw", kick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      scheme.removeEventListener("change", theme);
      still.removeEventListener("change", kick);
      el.removeEventListener("redraw", kick);
    };
  }, [stages]);
  // with reduced motion nothing loops, so a new selection has to ask for a frame
  useEffect(() => void canvas.current?.dispatchEvent(new Event("redraw")), [open, part]);

  const removes = (what: string) => `Removes: ${what[0].toLowerCase()}${what.slice(1)}.`;
  // one stage's panel; the five you're not looking at are laid out too, short and invisible, to hold the height
  const panel = (s: StageView, i: number) => {
    const on = i === open;
    const what = on && part !== null ? s.components[part]?.what : undefined;
    const longest = s.components.map((c) => c.what ?? "").reduce((a, b) => (b.length > a.length ? b : a), "");
    const shown = on && all ? s.components : s.components.slice(0, FEW);
    return (
      <div key={s.id} {...(on && { id: "stage", role: "tabpanel" })} className={`grid content-start gap-x-12 gap-y-3 sm:grid-cols-2 ${on ? "" : "invisible"}`}>
        <div>
          <h3 className="text-[16px] leading-6 font-medium">{s.title}</h3>
          <div className={`${STACK} text-[15px] leading-6 text-pretty text-white/65`}>
            <p>{what ? removes(what) : s.summary}</p>
            {/* room for the longest thing hovering a part can say here */}
            <p aria-hidden className="invisible">{s.summary}</p>
            {longest && <p aria-hidden className="invisible">{removes(longest)}</p>}
          </div>
        </div>
        <p className="text-[15px] leading-6 text-pretty text-white/60" onPointerLeave={() => setPart(null)}>
          {shown.map((c, k) => (
            <span key={c.name}>
              {k > 0 && ", "}
              <a href={c.href} onPointerEnter={() => setPart(k)} onFocus={() => setPart(k)} onBlur={() => setPart(null)} className="text-white/85 transition-colors duration-100 hover:text-white hover:underline">
                {c.name}
              </a>
            </span>
          ))}
          {shown.length < s.components.length && (
            <>
              {" "}and{" "}
              <button type="button" onClick={() => setAll(true)} className="relative font-medium text-white underline after:absolute after:-inset-x-2 after:-inset-y-2.5 decoration-white/30 underline-offset-4 hover:decoration-white">
                {s.components.length - FEW} more
              </button>
            </>
          )}
        </p>
      </div>
    );
  };
  return (
    <section className="flex flex-col" aria-label="The For You pipeline">
      <div className="relative">
        <canvas ref={canvas} aria-hidden className="block h-[190px] w-full sm:h-[220px]" />
        {/* The columns themselves are clickable. Hovering picks one too, unless the full list is open: closing that
            moves the page, so it takes a click. */}
        <div className="absolute inset-0 grid grid-cols-6" aria-hidden>
          {stages.map((x, i) => (
            <div key={x.id} className="cursor-pointer" onPointerEnter={(e) => e.pointerType === "mouse" && !all && pick(i)} onClick={() => pick(i)} />
          ))}
        </div>
      </div>
      <div role="tablist" aria-label="Stages" className="grid grid-cols-6">
        {stages.map((x, i) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={i === open}
            aria-controls="stage"
            onClick={() => pick(i)}
            className={`flex min-h-11 items-start justify-center pt-3 text-center text-[14px] leading-5 transition-colors duration-150 ${i === open ? "font-medium" : "text-white/60 hover:text-white"}`}
          >
            {x.short}
          </button>
        ))}
      </div>
      <div className={`${STACK} mt-3`}>{stages.map(panel)}</div>
    </section>
  );
}
