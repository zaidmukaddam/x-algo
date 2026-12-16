import type { ReactNode } from "react";
import { Mark } from "@/components/art";
import { Connect, Timeline, WeightDial } from "@/components/live-art";
import { Pipeline } from "@/components/pipeline";
import { agents } from "@/lib/agents";
import { commitUrl, fileUrl, index } from "@/lib/algo";
import { shortDate } from "@/lib/format";
import { linkPreview } from "@/lib/link-previews/meta";
import { headline, label, scoringWeights, valueChanges } from "@/lib/view";

export const metadata = linkPreview("/", {
  title: "x-algo: X's algorithm for your agent",
  absoluteTitle: true,
  description: "Connect your agent to the open-source code behind X's For You feed. See how the pipeline works, what each action counts for and what changed.",
});

const SHORT: Record<string, string> = { query: "You", sources: "Find", hydration: "Load", filters: "Filter", scoring: "Score", "post-filters": "Check" };
const VALUES = 4;

/** "PreviouslySeenPostsFilter" → "previously seen posts": the stage already says what kind of part it is. */
const readable = (name: string) =>
  name
    .replace(/(CandidateHydrator|QueryHydrator|Hydrator|Source|Filter|Scorer)$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(" ")
    .map((w) => ({ Ip: "IP", OON: "out-of-network", Nsfw: "NSFW", NSFW: "NSFW", Sid: "semantic ID", VF: "visibility", MOE: "MoE", Ctr: "CTR" })[w] ?? w.toLowerCase())
    .join(" ");

const Section = ({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) => (
  <section className="flex flex-col gap-7">
    <div>
      <h2 className="text-[20px] leading-7 font-medium tracking-[-0.015em]">{title}</h2>
      <p className="mt-1 max-w-[560px] text-[16px] leading-[25px] text-pretty text-white/65">{intro}</p>
    </div>
    {children}
  </section>
);

export default function Home() {
  const { stages, commits, head, repo, params } = index();
  const weights = scoringWeights();
  const newest = weights.flatMap((w) => w.history.map((h) => h.date)).sort().at(-1);
  // open the dial on something that just moved and already counted before
  const start = Math.max(0, weights.findIndex((w) => w.history.at(-1)?.date === newest && Number(w.history.at(-1)!.from) !== 0));
  const moved = weights[start], step = moved.history.at(-1);
  const reply = step ? `Connected. The weight on ${label(moved.name).toLowerCase()} went from ${Number(step.from)} to ${Number(step.to)} on ${shortDate(step.date)}. Want the rest?` : "Connected. What do you want to know?";

  // Example answers come from the index, so they stay true as upstream moves.
  const oon = params.find((p) => p.name === "OonWeightFactor" && p.file.startsWith("vm-ranker"));
  const filters = stages.find((s) => s.id === "filters")!.components;
  const age = filters.find((f) => f.name === "AgeFilter")?.description;
  const examples = [
    { ask: "Review this post before I publish it", answer: "It works out which reactions the draft is built for, then checks them against today's weights." },
    oon && { ask: "Do people who don't follow me see my posts less?", answer: `Yes. For them, a post's score is multiplied by ${oon.value}.` },
    age && { ask: "Why didn't my post show up?", answer: `It walks through the ${filters.length} filters that run before scoring. One removes ${age[0].toLowerCase()}${age.slice(1)}.` },
  ].filter((x) => !!x);

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-20 px-5 pt-8 pb-12 sm:gap-24 sm:px-8 sm:pt-14">
      <header className="flex flex-col gap-10">
        <div className="flex items-center justify-between text-[15px] leading-5">
          <span className="flex items-center gap-2.5 font-medium">
            <Mark size={20} color="currentColor" />
            x-algo
          </span>
          <a href={`https://github.com/${repo}`} className="-my-3 py-3 text-white/60 transition-colors duration-150 hover:text-white">
            X&apos;s source on GitHub
          </a>
        </div>
        <div>
          <h1 className="text-[32px] leading-[38px] font-medium tracking-[-0.025em] text-balance sm:text-[40px] sm:leading-[46px]">X&apos;s algorithm, for your agent</h1>
          <p className="mt-3 max-w-[560px] text-[17px] leading-[27px] text-balance text-white/65">
            The code behind the For You feed is public, but it&apos;s {Math.round(index().stats.lines / 1000)},000 lines and changes most weekdays. This MCP server lets your agent look things up in it.
          </p>
        </div>
        <Connect agents={agents(`${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/mcp`)} reply={reply} />
      </header>

      <Section title="How a post reaches your feed" intro="Six steps run every time someone opens For You. Pick one to see its parts.">
        <Pipeline
          stages={stages.map((s) => ({
            id: s.id,
            title: s.title,
            short: SHORT[s.id] ?? s.title,
            summary: s.summary,
            components: s.components.map((c) => ({ name: readable(c.name), href: c.path ? fileUrl(c.path) : `https://github.com/${repo}`, what: c.description })),
          }))}
        />
      </Section>

      <Section title="What changed" intro={`${commits.length} updates so far, nearly all published under the same title. These are read from the diffs. The bolder bars changed a setting.`}>
        <Timeline
          updates={[...commits].reverse().map((c) => {
            const all = valueChanges(c);
            const values = all.filter((p) => p.to.length <= 14 && p.from.length <= 14);
            return {
              sha: c.sha,
              date: c.date,
              year: c.date.slice(0, 4) === head.date.slice(0, 4) ? undefined : c.date.slice(0, 4),
              lines: c.ins + c.del,
              files: c.files,
              headline: headline(c),
              values: values.slice(0, VALUES).map((p) => ({ name: label(p.name), from: p.from, to: p.to })),
              more: all.length - Math.min(VALUES, values.length),
              systems: Object.entries(c.systems).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([d]) => d),
              href: commitUrl(c.sha),
            };
          })}
        />
      </Section>

      <Section
        title="What each action counts for"
        intro="Each number multiplies how likely the model thinks one viewer is to do it. It isn't a trade rate: one report doesn't cancel hundreds of likes, because reports are predicted far less often. Outlined bars push a post down."
      >
        <WeightDial
          start={start}
          weights={weights.map((w) => ({ name: w.name, does: w.does, value: w.n, href: fileUrl(w.file, w.line), since: w.added.date, history: w.history.map(({ date, from, to }) => ({ date, from, to })) }))}
        />
      </Section>

      <Section title="Things to ask" intro="Seven tools read the code. Three skills teach your agent how to use them.">
        <ul className="flex flex-col gap-6">
          {examples.map((x) => (
            <li key={x.ask} className="text-[16px] leading-[25px]">
              <p className="font-medium">&ldquo;{x.ask}&rdquo;</p>
              <p className="max-w-[560px] text-pretty text-white/65">{x.answer}</p>
            </li>
          ))}
        </ul>
      </Section>

      <footer className="flex flex-wrap justify-between gap-x-8 gap-y-1 text-[14px] leading-[22px] text-white/60">
        <a href={commitUrl(head.sha)} className="hover:text-white">
          Up to date with {shortDate(head.date)}
        </a>
        <span>Not affiliated with X</span>
      </footer>
    </div>
  );
}
