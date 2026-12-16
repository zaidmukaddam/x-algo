// Pure parsers over xai-org/x-algorithm's own files. Everything the site and the MCP server say comes from here,
// so nothing about the algorithm is typed in by hand.

export const REPO = "xai-org/x-algorithm";
/** The README names vm-ranker's copy as the one the ranking service uses; home-mixer's is its local fallback. */
export const PARAM_FILES = ["vm-ranker/params.rs", "home-mixer/params/param.rs"] as const;

export type Param = { name: string; type: string; key: string; value: string; file: string; line: number };
export type ParamChange = { sha: string; date: string; from: string; to: string };
export type ParamDiff = { name: string; file: string; from: string; to: string };
export type Commit = {
  sha: string;
  date: string;
  files: number;
  ins: number;
  del: number;
  /** top-level directory → changed lines */
  systems: Record<string, number>;
  params: { changed: ParamDiff[]; added: { name: string; file: string; value: string }[]; removed: { name: string; file: string; value: string }[] };
  /** lists are capped at 400 paths; `files` is the true count */
  addedFiles: string[];
  removedFiles: string[];
  changedFiles: { path: string; ins: number; del: number }[];
  hasPatch: boolean;
};
export type System = { dir: string; area: string; description: string; files: number; lines: number; langs: Record<string, number>; commits: number; lastChanged: string };
export type Stage = { id: string; title: string; summary: string; components: { name: string; path?: string; description?: string }[] };
export type Update = { date: string; title: string; body: string };
export type Index = {
  repo: string;
  head: { sha: string; date: string };
  stats: { files: number; lines: number; commits: number; first: string };
  systems: System[];
  stages: Stage[];
  params: (Param & { added: { sha: string; date: string }; history: ParamChange[] })[];
  commits: Commit[]; // newest first
  updates: Update[];
};

/** `param!(Name, type, "switch_key", default);` across one or several lines. */
export function parseParams(text: string, file: string): Param[] {
  return [...text.matchAll(/param!\(\s*(\w+)\s*,\s*([^,]+?)\s*,\s*"([^"]+)"\s*,\s*([\s\S]*?)\s*,?\s*\)\s*;/g)].map((m) => ({
    name: m[1],
    type: m[2],
    key: m[3],
    value: m[4],
    file,
    line: text.slice(0, m.index).split("\n").length,
  }));
}

export function diffParams(prev: Map<string, Param>, now: Map<string, Param>, file: string) {
  return {
    changed: [...now.values()].flatMap((p) => (prev.has(p.name) && prev.get(p.name)!.value !== p.value ? [{ name: p.name, file, from: prev.get(p.name)!.value, to: p.value }] : [])),
    added: [...now.values()].filter((p) => !prev.has(p.name)).map((p) => ({ name: p.name, file, value: p.value })),
    removed: [...prev.values()].filter((p) => !now.has(p.name)).map((p) => ({ name: p.name, file, value: p.value })),
  };
}

const plain = (md: string) => md.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();

/** The README's component tables: directory → area heading and description. */
export function parseSystems(readme: string) {
  const out: Record<string, { area: string; description: string }> = {};
  const section = readme.split(/^## Components$/m)[1]?.split(/^## /m)[0] ?? "";
  let area = "";
  for (const line of section.split("\n")) {
    const h = line.match(/^### (.+)/);
    if (h) area = h[1].trim();
    const row = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$/);
    const dir = row?.[1].match(/\]\(([\w-]+)\/\)/)?.[1];
    if (!row || !dir) continue;
    // phoenix has a retrieval row and a ranking row; keep both sentences
    out[dir] = out[dir] ? { area: out[dir].area, description: `${out[dir].description} ${plain(row[2])}` } : { area, description: plain(row[2]) };
  }
  return out;
}

/** README "Notable Updates": one entry per bullet under each dated heading. */
export function parseUpdates(readme: string): Update[] {
  const section = readme.split(/^## Notable Updates$/m)[1]?.split(/^## /m)[0] ?? "";
  return section.split(/^### /m).slice(1).flatMap((block) => {
    const [heading, ...rest] = block.split("\n");
    const at = new Date(`${heading.trim().replace(/(\d+)(st|nd|rd|th)/, "$1")} UTC`);
    const date = Number.isNaN(+at) ? heading.trim() : at.toISOString().slice(0, 10);
    return rest.join("\n").split(/^- /m).slice(1).map((b) => {
      const title = b.match(/^\*{2,3}([\s\S]+?)\*{2,3}/);
      return { date, title: plain(title?.[1] ?? b.slice(0, 80)).replace(/\.$/, ""), body: plain(title ? b.slice(title[0].length) : b) };
    });
  });
}

const PIPELINE = "home-mixer/candidate_pipeline/phoenix_candidate_pipeline.rs";
const STAGES: { id: string; title: string; summary: string; vec: string; dir: string }[] = [
  { id: "query", title: "Query hydration", summary: "Loads what is known about the viewer: recent engagements, follows, blocks, mutes and posts already seen.", vec: "query_hydrators", dir: "query_hydrators" },
  { id: "sources", title: "Candidate sources", summary: "Finds posts in parallel, from accounts the viewer follows and from accounts they don't.", vec: "sources", dir: "sources" },
  { id: "hydration", title: "Candidate hydration", summary: "Attaches text, media, author details and engagement counts to each post.", vec: "hydrators", dir: "candidate_hydrators" },
  { id: "filters", title: "Pre-scoring filters", summary: "Removes posts that should never be scored: duplicates, old posts, muted or blocked accounts, posts already seen.", vec: "filters", dir: "filters" },
  { id: "scoring", title: "Scoring", summary: "Predicts how likely the viewer is to take each action, then combines the predictions into one score.", vec: "scorers", dir: "scorers" },
  { id: "post-filters", title: "Post-selection filters", summary: "Runs on the chosen posts: visibility rules and collapsing branches of one conversation.", vec: "post_selection_filters", dir: "filters" },
];

/** Stage components in execution order, read from the `vec![…]` each stage is wired with in the pipeline file. */
export function parseStages(source: Record<string, string>, readme: string): Stage[] {
  const text = source[PIPELINE] ?? "";
  // struct name → file, so every component links to its code
  const where = new Map<string, string>();
  for (const [p, body] of Object.entries(source))
    if (p.startsWith("home-mixer/") && p.endsWith(".rs")) for (const m of body.matchAll(/^pub(?:\(crate\))? struct (\w+)/gm)) if (!where.has(m[1])) where.set(m[1], p);
  // "| `AgeFilter` | Posts older than 48 hours |"
  const removes = new Map([...readme.matchAll(/^\|\s*`(\w+)`\s*\|\s*(.+?)\s*\|\s*$/gm)].map((m) => [m[1], plain(m[2])]));
  return STAGES.map(({ vec, dir, ...stage }) => {
    const body = vecBody(text, vec);
    const names: string[] = [];
    // entries are `Box::new(Struct…)` or a bare variable at the vec's own indent (deeper ones are constructor arguments)
    for (const m of body.matchAll(/^ {12}Box::new\(\s*(\w+)|^ {12}(\w+),$/gm)) {
      if (m[1] && /^[A-Z]/.test(m[1])) names.push(m[1]);
      else {
        // a variable: find the struct it was built from
        const v = m[1] ?? m[2];
        const built = v && text.match(new RegExp(`let ${v}(?::[^=]+)?\\s*=\\s*(?:Box::new\\(\\s*)?(\\w+)`))?.[1];
        if (built && /^[A-Z]/.test(built)) names.push(built);
      }
    }
    return { ...stage, components: [...new Set(names)].map((name) => ({ name, path: where.get(name) ?? guessPath(source, dir, name), description: removes.get(name) ?? removes.get(name.replace(/^Viewer/, "")) })) };
  });
}

/** The text between the brackets of `let <name>…= vec![ … ]`, first (production) definition. */
function vecBody(text: string, name: string) {
  const start = text.search(new RegExp(`let ${name}\\s*:[^=]*=\\s*vec!\\[`));
  if (start < 0) return "";
  const open = text.indexOf("vec![", start) + 4;
  for (let i = open, depth = 0; i < text.length; i++) {
    if (text[i] === "[") depth++;
    if (text[i] === "]" && --depth === 0) return text.slice(open + 1, i);
  }
  return "";
}

function guessPath(source: Record<string, string>, dir: string, name: string) {
  const snake = name.replace(/([a-z0-9])([A-Z])|([A-Z]+)([A-Z][a-z])/g, "$1$3_$2$4").toLowerCase();
  return Object.keys(source).find((p) => p.startsWith(`home-mixer/${dir}/`) && p.endsWith(`/${snake}.rs`));
}
