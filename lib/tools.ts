import "server-only";
import { commitUrl, fileUrl, index, patches, source } from "./algo";
import type { Commit, Index } from "./parse";

// What each MCP tool answers, as plain text an agent can quote. Every answer names the commit it was read at, and
// is capped, so one call can't fill a context window.
const MAX_LINES = 400;
const MAX_HITS = 60;
const MAX_CHARS = 40_000;

export class ToolError extends Error {}

const stamp = () => `x-algorithm at ${index().head.sha} (${index().head.date})`;
const cap = (s: string, hint: string) => (s.length > MAX_CHARS ? `${s.slice(0, MAX_CHARS)}\n… cut at ${MAX_CHARS} characters. ${hint}` : s);
const oneLine = (v: string) => v.replace(/\s+/g, " ").slice(0, 160);
const which = (f: string) => (f.startsWith("vm-ranker") ? "vm-ranker, the ranking service" : "home-mixer, local fallback and everything else");

export function overview() {
  const { stats, systems, stages, commits, updates } = index();
  return [
    `${stamp()}. ${stats.files} files, ${stats.lines} lines, ${stats.commits} commits since ${stats.first}.`,
    "\n## Request path: what happens on every For You request, in order",
    ...stages.map((s, i) => `${i + 1}. ${s.title}: ${s.summary}\n   ${s.components.map((c) => c.name).join(", ")}`),
    "\n## Systems (directory: what it does, lines, last changed)",
    ...systems.map((s) => `- ${s.dir}/ [${s.area}]: ${s.description || "not described in the README"} (${s.lines} lines, ${s.lastChanged})`),
    "\n## Latest commit",
    describe(commits[0]),
    "\n## Latest notable updates from the README",
    ...updates.slice(0, 5).map((u) => `- ${u.date}: ${u.title}`),
  ].join("\n");
}

export function getStage(id: string) {
  const s = index().stages.find((x) => x.id === id);
  if (!s) throw new ToolError(`No stage "${id}". Stages: ${index().stages.map((x) => x.id).join(", ")}.`);
  return [`${stamp()}\n${s.title}: ${s.summary}\nComponents in execution order:`, ...s.components.map((c, i) => `${i + 1}. ${c.name}${c.description ? `: ${c.description}` : ""}${c.path ? `\n   ${c.path}` : ""}`)].join("\n");
}

// What a name alone gets wrong, read from the source. Also searched, so plain words find X's abbreviations.
const DIVERSITY = "For several posts by one author, best score first, post k (from 0) is multiplied by (1 - floor) * decay^k + floor: xai-value-model/scoring.rs, diversity_multiplier.";
const NOTES: Record<string, string> = {
  PostVideoWeight: "The predicted action is the viewer posting a video of their own (IsPostedVideo in phoenix). It is not a boost for posts that contain video.",
  AuthorDiversityDecay: DIVERSITY,
  AuthorDiversityFloor: DIVERSITY,
  OonWeightFactor: "Out-of-network multiplier: scales the score of posts from accounts the viewer doesn't follow.",
  NewUserOonWeightFactor: "Out-of-network multiplier for accounts younger than NewUserAgeThresholdSecs, used instead of OonWeightFactor. A threshold of 0 turns it off.",
  TopicOonWeightFactor: "Out-of-network multiplier on topic feeds, used instead of OonWeightFactor.",
};

export function getParams({ query, changedOnly = false, limit = 40 }: { query?: string; changedOnly?: boolean; limit?: number }) {
  const words = (query ?? "").toLowerCase().split(/[\s-]+/).filter(Boolean);
  const named = (p: { name: string; key: string }) => words.every((w) => `${p.name} ${p.key}`.toLowerCase().includes(w));
  const noted = (p: { name: string }) => words.every((w) => `${p.name} ${NOTES[p.name] ?? ""}`.toLowerCase().includes(w));
  const pool = index().params.filter((p) => !changedOnly || p.history.length);
  const hits = [...pool.filter(named), ...pool.filter((p) => !named(p) && noted(p))];
  if (!hits.length) return `${stamp()}\nNo parameter matches "${query}". Names are CamelCase, for example FavoriteWeight or OonWeightFactor; try one word.`;
  return cap(
    [
      `${stamp()}. ${hits.length} parameters${hits.length > limit ? `, first ${limit} shown` : ""}.`,
      "These are published defaults. Weights multiply a viewer's predicted probability of an action, never raw engagement counts.",
      ...hits.slice(0, limit).map((p) =>
        [
          `\n${p.name} = ${oneLine(p.value)} (${p.type})`,
          NOTES[p.name] && `  ${NOTES[p.name]}`,
          `  ${which(p.file)}: ${p.file}:${p.line}, switch ${p.key}`,
          p.history.length ? `  changes: ${p.history.map((h) => `${h.date} ${oneLine(h.from)} → ${oneLine(h.to)} (${h.sha})`).join("; ")}` : `  unchanged since ${p.added.date}`,
        ].filter(Boolean).join("\n"),
      ),
    ].join("\n"),
    "Use a narrower query.",
  );
}

export function describe(c: Commit) {
  const top = Object.entries(c.systems).sort((a, b) => b[1] - a[1]);
  const list = (xs: string[], n: number) => `${xs.slice(0, n).join(", ")}${xs.length > n ? ` and ${xs.length - n} more` : ""}`;
  return [
    `${c.sha} · ${c.date} · ${c.files} files, +${c.ins} −${c.del} · ${commitUrl(c.sha)}`,
    `  systems (changed lines): ${list(top.map(([d, n]) => `${d} ${n}`), 8)}`,
    c.params.changed.length && `  parameter values: ${c.params.changed.map((p) => `${p.name} ${oneLine(p.from)} → ${oneLine(p.to)} [${p.file.split("/")[0]}]`).join("; ")}`,
    c.params.added.length && `  new parameters: ${list(c.params.added.map((p) => `${p.name}=${oneLine(p.value).slice(0, 40)}`), 12)}`,
    c.params.removed.length && `  removed parameters: ${list(c.params.removed.map((p) => p.name), 12)}`,
    c.addedFiles.length && `  new files: ${list(c.addedFiles, 8)}`,
    c.removedFiles.length && `  deleted files: ${list(c.removedFiles, 8)}`,
  ].filter(Boolean).join("\n");
}

export function getChanges({ since, sha, system, limit = 10 }: { since?: string; sha?: string; system?: string; limit?: number }) {
  if (sha) {
    const c = find(sha);
    return cap(`${describe(c)}\n  files by size of change:\n${c.changedFiles.slice(0, 120).map((f) => `  ${f.path} +${f.ins} −${f.del}`).join("\n")}${c.files > 120 ? `\n  … ${c.files - 120} more` : ""}`, "Ask for one file with get_diff.");
  }
  if (system && !index().systems.some((s) => s.dir === system)) throw new ToolError(`No system "${system}". Systems: ${index().systems.map((s) => s.dir).join(", ")}.`);
  const hits = index().commits.filter((c) => (!since || c.date >= since) && (!system || c.systems[system]));
  if (!hits.length) return `${stamp()}\nNo commits match${since ? ` since ${since}` : ""}${system ? ` in ${system}` : ""}.`;
  return cap(`${stamp()}. ${hits.length} commits${hits.length > limit ? `, newest ${limit} shown` : ""}. Upstream gives nearly every commit the same message, so this is read from the diffs.\n\n${hits.slice(0, limit).map(describe).join("\n\n")}`, "Lower the limit or name a system.");
}

export function searchCode({ text, path: within = "" }: { text: string; path?: string }) {
  // plain substring on purpose: a caller's regex could hang a public endpoint
  const needle = text.toLowerCase();
  const hits: string[] = [];
  let total = 0, files = 0;
  for (const [p, body] of Object.entries(source())) {
    if (!p.startsWith(within) || !body.toLowerCase().includes(needle)) continue;
    files++;
    body.split("\n").forEach((l, i) => {
      if (l.toLowerCase().includes(needle) && ++total <= MAX_HITS) hits.push(`${p}:${i + 1}: ${l.trim().slice(0, 200)}`);
    });
  }
  return total ? `${stamp()}. ${total} lines in ${files} files${total > MAX_HITS ? `, first ${MAX_HITS} shown; narrow with path` : ""}.\n${hits.join("\n")}` : `${stamp()}\nNothing contains "${text}"${within ? ` under ${within}` : ""}. This is an exact substring search, ignoring case.`;
}

export function readFile({ path: p, from = 1, to }: { path: string; from?: number; to?: number }) {
  const body = Object.hasOwn(source(), p) ? source()[p] : undefined;
  if (body === undefined) {
    const inside = Object.keys(source()).filter((x) => x.startsWith(p.endsWith("/") ? p : `${p}/`));
    if (inside.length) return `${stamp()}\n${p} is a directory with ${inside.length} files:\n${inside.slice(0, 200).join("\n")}${inside.length > 200 ? `\n… ${inside.length - 200} more` : ""}`;
    const near = Object.keys(source()).filter((x) => x.endsWith(`/${p.split("/").at(-1)}`)).slice(0, 5);
    throw new ToolError(`No file at ${p}.${near.length ? ` Did you mean ${near.join(" or ")}?` : " Find paths with search_code or overview."}`);
  }
  const lines = body.split("\n");
  const end = Math.min(lines.length, to ?? Infinity, from + MAX_LINES - 1);
  return `${fileUrl(p, from)}\n${p}, lines ${from}–${end} of ${lines.length}\n${lines.slice(from - 1, end).map((l, i) => `${from + i}\t${l.slice(0, 500)}`).join("\n")}${end < lines.length ? `\n… continue with from=${end + 1}` : ""}`;
}

export function getDiff({ sha, path: p }: { sha: string; path: string }) {
  const c = find(sha);
  const all = patches(c.sha);
  if (!all) throw new ToolError(`${c.sha} changed ${c.ins + c.del} lines, too many to serve as a diff. See ${commitUrl(c.sha)}.`);
  if (!Object.hasOwn(all, p)) throw new ToolError(`${c.sha} didn't change ${p}. It changed: ${c.changedFiles.slice(0, 20).map((f) => f.path).join(", ")}${c.files > 20 ? "…" : ""}`);
  return cap(`${c.sha} · ${c.date}\n${all[p]}`, `The full diff is at ${commitUrl(c.sha)}.`);
}

function find(sha: string): Index["commits"][number] {
  const c = sha === "latest" ? index().commits[0] : sha.length >= 4 ? index().commits.find((x) => x.sha.startsWith(sha) || sha.startsWith(x.sha)) : undefined;
  if (!c) throw new ToolError(`No commit ${sha}. The newest is ${index().commits[0].sha}; list them with get_changes.`);
  return c;
}
