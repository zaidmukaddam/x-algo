// Builds data/ from xai-org/x-algorithm: the map, every parameter's history, what each commit changed, and the
// source and patches the MCP tools serve. Runs before `next build`, so each deploy carries the latest commit.
//   bun scripts/index.ts [path to an existing clone]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { diffParams, parseParams, parseStages, parseSystems, parseUpdates, PARAM_FILES, REPO, type Commit, type Index, type Param, type ParamChange } from "../lib/parse";

const ROOT = path.join(import.meta.dir, "..");
const DATA = path.join(ROOT, "data");
const clone = process.argv[2] ?? path.join(ROOT, ".cache", "x-algorithm");
const MAX_FILE = 400_000; // bytes; bigger files are generated data, not something an agent should read
const MAX_PATCH_LINES = 60_000; // the initial import is 363K lines; it isn't a change worth serving as a diff

const git = (...args: string[]) => execFileSync("git", ["-C", clone, ...args], { encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });
const show = (ref: string) => {
  try {
    return git("show", ref);
  } catch {
    return ""; // the file doesn't exist at that commit
  }
};

if (!process.argv[2]) {
  if (existsSync(path.join(clone, ".git"))) {
    git("fetch", "-q", "origin", "main");
    git("reset", "-q", "--hard", "origin/main");
  } else execFileSync("git", ["clone", "-q", `https://github.com/${REPO}.git`, clone], { stdio: "inherit" });
}

// ── Files at HEAD ────────────────────────────────────────────────────────────────
const paths = git("ls-files").trim().split("\n");
const source: Record<string, string> = {};
for (const p of paths) {
  const text = show(`HEAD:${p}`);
  if (text.length <= MAX_FILE && !text.includes("\0")) source[p] = text;
}
const lineCount = (p: string) => source[p]?.split("\n").length ?? 0;

// ── History, oldest first ────────────────────────────────────────────────────────
const log = git("log", "--reverse", "--format=%h%x09%ad", "--date=short").trim().split("\n").map((l) => l.split("\t"));
rmSync(DATA, { recursive: true, force: true });
mkdirSync(path.join(DATA, "patches"), { recursive: true });

const before = new Map<string, Map<string, Param>>(); // file → params at the previous commit that had it
const history = new Map<string, ParamChange[]>(); // file:name → value changes
const added = new Map<string, { sha: string; date: string }>();
const commits: Commit[] = [];

for (const [i, [sha, date]] of log.entries()) {
  // numstat and status against the first parent; the root commit compares with the empty tree
  const range = i === 0 ? ["4b825dc642cb6eb9a060e54bf8d69288fbee4904", sha] : [`${sha}^`, sha];
  const files = git("diff", "--numstat", "--no-renames", ...range).trim().split("\n").filter(Boolean).map((l) => {
    const [a, d, p] = l.split("\t");
    return { path: p, ins: Number(a) || 0, del: Number(d) || 0 };
  });
  const status = git("diff", "--name-status", "--no-renames", ...range).trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
  const systems: Record<string, number> = {};
  for (const f of files) if (f.path.includes("/")) systems[f.path.split("/")[0]] = (systems[f.path.split("/")[0]] ?? 0) + f.ins + f.del;

  const params: Commit["params"] = { changed: [], added: [], removed: [] };
  for (const file of PARAM_FILES) {
    const now = new Map(parseParams(show(`${sha}:${file}`), file).map((p) => [p.name, p]));
    if (!now.size) continue;
    const prev = before.get(file);
    for (const p of now.values()) if (!prev?.has(p.name) && !added.has(`${file}:${p.name}`)) added.set(`${file}:${p.name}`, { sha, date });
    if (prev) {
      const d = diffParams(prev, now, file);
      params.changed.push(...d.changed);
      params.added.push(...d.added);
      params.removed.push(...d.removed);
      for (const c of d.changed) history.set(`${file}:${c.name}`, [...(history.get(`${file}:${c.name}`) ?? []), { sha, date, from: c.from, to: c.to }]);
    }
    before.set(file, now);
  }

  const ins = files.reduce((n, f) => n + f.ins, 0), del = files.reduce((n, f) => n + f.del, 0);
  const hasPatch = ins + del <= MAX_PATCH_LINES;
  if (hasPatch) {
    const patches: Record<string, string> = {};
    for (const part of git("diff", "--no-renames", ...range).split(/^(?=diff --git )/m)) {
      const p = part.match(/^diff --git a\/(.+?) b\/\1$/m)?.[1];
      if (p) patches[p] = part;
    }
    writeFileSync(path.join(DATA, "patches", `${sha}.json.gz`), gzipSync(JSON.stringify(patches)));
  }
  commits.push({
    sha, date, files: files.length, ins, del, systems, params, hasPatch,
    addedFiles: status.filter(([s]) => s === "A").map(([, p]) => p).slice(0, 400),
    removedFiles: status.filter(([s]) => s === "D").map(([, p]) => p).slice(0, 400),
    changedFiles: files.sort((a, b) => b.ins + b.del - a.ins - a.del).slice(0, 400),
  });
}

// ── The map ──────────────────────────────────────────────────────────────────────
const readme = source["README.md"];
const described = parseSystems(readme);
const dirs = [...new Set(paths.filter((p) => p.includes("/")).map((p) => p.split("/")[0]))];
const index: Index = {
  repo: REPO,
  head: { sha: log.at(-1)![0], date: log.at(-1)![1] },
  stats: { files: paths.length, lines: Object.keys(source).reduce((n, p) => n + lineCount(p), 0), commits: log.length, first: log[0][1] },
  systems: dirs.map((dir) => {
    const own = paths.filter((p) => p.startsWith(`${dir}/`));
    const langs: Record<string, number> = {};
    for (const p of own) langs[path.extname(p).slice(1) || "other"] = (langs[path.extname(p).slice(1) || "other"] ?? 0) + lineCount(p);
    const touched = commits.filter((c) => c.systems[dir]);
    return { dir, area: described[dir]?.area ?? "Other", description: described[dir]?.description ?? "", files: own.length, lines: own.reduce((n, p) => n + lineCount(p), 0), langs, commits: touched.length, lastChanged: touched.at(-1)?.date ?? "" };
  }),
  stages: parseStages(source, readme),
  params: PARAM_FILES.flatMap((file) =>
    parseParams(source[file] ?? "", file).map((p) => ({ ...p, added: added.get(`${file}:${p.name}`)!, history: history.get(`${file}:${p.name}`) ?? [] })),
  ),
  commits: commits.reverse(),
  updates: parseUpdates(readme),
};
writeFileSync(path.join(DATA, "index.json"), JSON.stringify(index));
writeFileSync(path.join(DATA, "source.json.gz"), gzipSync(JSON.stringify(source)));

// A map with holes is worse than a failed build: upstream reorganised and the parser needs a look.
const empty = [["systems", index.systems], ["stages", index.stages], ["params", index.params], ["updates", index.updates]].filter(([, v]) => !v.length).map(([k]) => k);
const emptyStages = index.stages.filter((s) => !s.components.length).map((s) => s.id);
if (empty.length || emptyStages.length) throw new Error(`x-algorithm changed shape; nothing parsed for: ${[...empty, ...emptyStages].join(", ")}`);
console.log(JSON.stringify({ head: index.head, ...index.stats, systems: index.systems.length, undescribed: index.systems.filter((s) => !s.description).map((s) => s.dir), stages: index.stages.map((s) => `${s.id}:${s.components.length}`), params: index.params.length, changes: index.params.reduce((n, p) => n + p.history.length, 0) }));
