"use client";
// The weights dial, the change timeline and the copyable command.
import { type KeyboardEvent, type PointerEvent, useState } from "react";
import type { Agent } from "@/lib/agents";
import { num, shortDate } from "@/lib/format";
import { a, BG, f, STACK, W } from "./art";

const focus = "rounded-sm outline-none focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-white/50";
const arrow = (e: KeyboardEvent, go: (d: number) => void) => {
  const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!d) return;
  e.preventDefault();
  go(d);
};

const minus = (v: string | number) => String(v).replace("-", "−").replace(/\.0$/, "");
// the ::after makes a small inline link a comfortable tap without moving anything
const link = "relative after:absolute after:-inset-x-2 after:-inset-y-2.5 text-white underline decoration-white/30 underline-offset-[3px] transition-colors duration-150 hover:decoration-white";

export type Weight = { name: string; does: string; value: number; href: string; since: string; history: { date: string; from: string; to: string }[] };

/** Every action as a spoke to pick from, with what the picked one is worth beside it. */
export function WeightDial({ weights, start }: { weights: Weight[]; start: number }) {
  const n = weights.length;
  const step = 360 / n;
  const [on, setOn] = useState(start);
  const [pinned, setPinned] = useState(start);
  const [turn, setTurn] = useState(start * step); // the needle's angle, never wrapped, so it always takes the short way round
  const w = weights[on];
  const scale = (v: number) => Math.log10(1 + Math.abs(v) * 20);
  const max = Math.max(...weights.map((x) => scale(x.value)));
  const last = w.history.at(-1);
  const show = (i: number) => {
    if (i === on) return;
    setOn(i);
    setTurn((t) => t + ((((i * step - t) % 360) + 540) % 360) - 180);
  };
  const pin = (i: number) => (show(i), setPinned(i));
  // picked by angle, so the whole dial is the target, not each thin bar
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 424 + 62 - 280;
    const y = ((e.clientY - r.top) / r.height) * 424 + 4 - 280;
    const far = Math.hypot(x, y);
    return far < 40 || far > 276 ? on : (Math.round((Math.atan2(x, -y) * 180) / Math.PI / step) + n) % n;
  };
  return (
    <div className="flex flex-col items-center gap-8 sm:flex-row sm:gap-12">
      {/* cropped to the spokes: the short ones always land at the bottom, because weights come sorted */}
      <svg
        viewBox="62 4 424 424"
        className={`block w-full max-w-[300px] shrink-0 cursor-pointer touch-pan-y overflow-visible sm:w-[300px] ${focus}`}
        fill="none"
        role="slider"
        tabIndex={0}
        aria-label="Action"
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={on + 1}
        aria-valuetext={`${w.does}, ${minus(w.value)}`}
        // a mouse previews and a click keeps, so crossing other bars on the way to Source doesn't lose the one you chose
        onPointerMove={(e) => (e.pointerType === "mouse" ? show : pin)(at(e))}
        onPointerDown={(e) => pin(at(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && show(pinned)}
        onKeyDown={(e) => arrow(e, (d) => pin((on + d + n) % n))}
      >
        <circle cx="280" cy="280" r="84" stroke={a(0.6)} strokeWidth="2" />
        <path
          d="M280 280V188"
          stroke={W}
          strokeWidth="2"
          strokeDasharray="4 6"
          className="transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
          style={{ transformOrigin: "280px 280px", transform: `rotate(${f(turn)}deg)` }}
        />
        {weights.map((x, i) => {
          const len = 10 + (scale(x.value) / max) * 156;
          const neg = x.value < 0;
          const sel = i === on;
          // solid pushes a post up, outlined pushes it down
          return (
            <rect
              key={x.name}
              x="272"
              y={f(280 - 96 - len)}
              width="16"
              height={f(len)}
              transform={`rotate(${f(i * step)} 280 280)`}
              fill={sel ? W : neg ? BG : "var(--bar)"}
              stroke={neg ? (sel ? W : a(0.55)) : "none"}
              strokeWidth="2.4"
            />
          );
        })}
      </svg>
      <div className="flex w-full min-w-0 flex-col gap-1" aria-live="polite">
        <div className={`${STACK} text-[16px] leading-6`}>
          {weights.map((x) => (
            <p key={x.name} className={x === w ? "" : "invisible"}>
              <span className="text-white/60">When a viewer </span>
              {x.does}
            </p>
          ))}
        </div>
        <p className="text-[56px] leading-[60px] font-medium tracking-[-0.04em] tabular-nums">{minus(w.value)}</p>
        {/* the link leads, so it stays put while the text after it changes length */}
        <p className="flex gap-3 text-[14px] leading-[22px] text-white/60 tabular-nums">
          <a href={w.href} className={link}>
            Source
          </a>
          {last ? `Was ${minus(last.from)} until ${shortDate(last.date)}` : `Unchanged since ${shortDate(w.since)}`}
        </p>
      </div>
    </div>
  );
}

export type Update = { sha: string; date: string; year?: string; lines: number; files: number; headline: string; values: { name: string; from: string; to: string }[]; more: number; systems: string[]; href: string };

/** The whole history as one strip. Scrub, click or use the arrow keys to read any update underneath. */
export function Timeline({ updates }: { updates: Update[] }) {
  const n = updates.length;
  // stays on the last one touched, so you can move straight down to its Diff link
  const [i, setI] = useState(() => updates.findLastIndex((u) => u.values.length > 1));
  const u = updates[i];
  const top = Math.sqrt(updates.map((x) => x.lines).sort((x, y) => y - x)[Math.min(2, n - 1)]);
  const at = (x: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.floor(((x - r.left) / r.width) * n)));
  };
  return (
    <div className="flex flex-col gap-5">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Update"
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={i + 1}
        aria-valuetext={`${shortDate(u.date)}: ${u.headline}`}
        className={`flex h-[88px] cursor-crosshair touch-pan-y items-end ${focus}`}
        onPointerMove={(e) => setI(at(e.clientX, e.currentTarget))}
        onPointerDown={(e) => setI(at(e.clientX, e.currentTarget))}
        onKeyDown={(e) => arrow(e, (d) => setI((p) => Math.max(0, Math.min(n - 1, p + d))))}
      >
        {updates.map((x, k) => (
          <span key={x.sha} className="flex h-full flex-1 items-end justify-center">
            <span className={`w-1/2 ${k === i ? "bg-white" : x.values.length ? "bg-(--bar-strong)" : "bg-(--bar-weak)"}`} style={{ height: `${Math.max(3, Math.min(1, Math.sqrt(x.lines) / top) * 100)}%` }} />
          </span>
        ))}
      </div>
      {/* The most an update can show: date 22, headline 2 × 26, systems 4 + 2 × 22 on the left; four values and "more"
          on the right, 136. Stacked on a phone, side by side above that. The clamps hold it for updates yet to come. */}
      <div className="grid min-h-[270px] content-start gap-x-12 gap-y-3 sm:min-h-[136px] sm:grid-cols-2" aria-live="polite">
        <div>
          {/* the link leads, so it stays put while you scrub */}
          <p className="flex gap-3 text-[14px] leading-[22px] text-white/60 tabular-nums">
            <a href={u.href} className={link}>
              Diff
            </a>
            {shortDate(u.date)}
            {u.year && `, ${u.year}`}
          </p>
          <p className="line-clamp-2 text-[18px] leading-[26px] font-medium tracking-[-0.01em] text-balance">{u.headline}</p>
          <p className="mt-1 line-clamp-2 text-[14px] leading-[22px] text-pretty text-white/60">
            {num(u.lines)} lines{u.systems.length > 0 && `, mostly ${u.systems.join(" and ")}`}.
          </p>
        </div>
        <dl className="flex flex-col gap-1 text-[15px] leading-6 tabular-nums">
          {u.values.map((v) => (
            <div key={v.name} className="flex justify-between gap-4">
              <dt className="min-w-0 truncate text-white/60">{v.name}</dt>
              <dd className="shrink-0">
                <span className="text-white/60">{minus(v.from)}</span>
                <span className="px-1.5 text-white/60" aria-label="to">
                  ›
                </span>
                <span className="font-medium">{minus(v.to)}</span>
              </dd>
            </div>
          ))}
          {u.more > 0 && <p className="text-[14px] text-white/60">and {u.more} more</p>}
        </dl>
      </div>
    </div>
  );
}

/** How to connect each agent. Code wraps instead of being cut off, because people read it before running it. */
export function Connect({ agents, reply }: { agents: Agent[]; reply: string }) {
  const [on, setOn] = useState(0);
  const [copied, setCopied] = useState(false);
  const agent = agents[on];
  const swap = "transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none";
  const away = "scale-25 opacity-0 blur-[4px]";
  return (
    <div className="relative rounded-2xl bg-(--code) py-1.5">
      <div role="radiogroup" aria-label="Your agent" className="flex justify-between px-4 sm:justify-start sm:gap-6 sm:px-5">
        {agents.map((x, i) => (
          <label key={x.name} className={`cursor-pointer py-3 text-[13px] leading-5 font-medium whitespace-nowrap transition-colors duration-150 has-focus-visible:underline has-focus-visible:underline-offset-4 sm:text-[14px] ${i === on ? "" : "text-white/60 hover:text-white"}`}>
            <input type="radio" name="agent" className="sr-only" checked={i === on} onChange={() => (setOn(i), setCopied(false))} />
            {x.name}
          </label>
        ))}
      </div>
      {/* beside the tabs where there's room, in the bottom corner on a phone */}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(agent.code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          } catch {} // clipboard blocked: the code stays selectable
        }}
        className="absolute right-1.5 bottom-1 z-10 sm:bottom-auto flex items-center gap-1.5 px-2.5 py-3 text-[13px] leading-5 font-medium text-white/60 transition-[color,scale] duration-150 ease-out hover:text-white active:scale-[0.96] sm:top-1.5 sm:right-2.5 sm:text-[14px]"
      >
        {/* both words hold the width, so the button never resizes */}
        <span className={`${STACK} text-right`} aria-live="polite">
          <span className={copied ? "invisible" : ""}>Copy</span>
          <span className={copied ? "" : "invisible"}>Copied</span>
        </span>
        <span aria-hidden className={`${STACK} size-4`}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" className={`${swap} ${copied ? away : ""}`}>
            <rect x="5.75" y="5.75" width="8" height="8" rx="2" />
            <path d="M10.25 3.25a1.5 1.5 0 0 0-1.5-1h-4.5a2 2 0 0 0-2 2v4.5a1.5 1.5 0 0 0 1 1.5" strokeLinecap="round" />
          </svg>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${swap} ${copied ? "" : away}`}>
            <path d="m3 8.5 3.25 3.25L13 4.75" />
          </svg>
        </span>
      </button>
      <div className={`${STACK} items-center px-4 pt-3 pb-12 sm:px-5 sm:pb-5`}>
        {agents.map((x) => (
          <div key={x.name} className={x === agent ? "" : "invisible"}>
            {x.kind === "chat" ? (
              // keyed on being shown, so the reply is typed again each time you come back
              <Chat key={String(x === agent)} text={x.code} reply={reply} />
            ) : x.kind === "url" ? (
              <p className="text-[20px] leading-8 font-medium tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-[28px] sm:leading-9">
                <span className="text-white/40">{x.code.match(/^https?:\/\//)?.[0]}</span>
                {x.code.replace(/^https?:\/\//, "")}
              </p>
            ) : (
              <Code agent={x} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A shell gets prompts and a cursor, a file gets its name and line numbers. */
function Code({ agent: { kind, file, lines } }: { agent: Agent }) {
  const shell = kind === "shell";
  return (
    <figure>
      {file && <figcaption className="mb-1.5 text-[13px] leading-5 text-white/60">{file}</figcaption>}
      <pre className="font-mono text-[13px] leading-6 sm:text-[14px] sm:leading-7">
        <code>
          {lines.map((line, i) => (
            <span key={i} className="flex">
              <span aria-hidden className={`w-6 shrink-0 select-none ${shell ? "text-(--prompt)" : "text-white/35"}`}>
                {shell ? "❯" : i + 1}
              </span>
              <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {line.map((t, k) => (
                  <span key={k} style={{ color: t.color }}>
                    {t.text}
                  </span>
                ))}
                {shell && i === lines.length - 1 && <span aria-hidden className="caret ml-1 inline-block h-[1.15em] w-[0.55em] bg-white align-text-bottom" />}
              </span>
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}

/** The message as you'd send it, and the kind of thing that comes back. The reply is an example, with a real number in it. */
function Chat({ text, reply }: { text: string; reply: string }) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-[22px]">
      <p className="max-w-[88%] self-end rounded-[20px] rounded-br-[6px] bg-white px-4 py-2.5 whitespace-pre-line text-black [overflow-wrap:anywhere]">{text}</p>
      <div className={`${STACK} items-center`}>
        <p className="said">{reply}</p>
        <span aria-hidden className="dots flex gap-1">
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}
