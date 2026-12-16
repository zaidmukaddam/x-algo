import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { Index } from "./parse";

// data/ is written by scripts/index.ts before every build. Each file is read once per server instance.
const file = (...p: string[]) => path.join(process.cwd(), "data", ...p);
const gz = (...p: string[]) => JSON.parse(gunzipSync(readFileSync(file(...p))).toString("utf8")) as Record<string, string>;
const once = <T>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};

export const index = once(() => JSON.parse(readFileSync(file("index.json"), "utf8")) as Index);
export const source = once(() => gz("source.json.gz"));
/** One commit's patches by path, or null when it's too large to serve. `sha` must come from the index, never from a caller. */
export const patches = (sha: string) => (index().commits.find((c) => c.sha === sha)?.hasPatch ? gz("patches", `${sha}.json.gz`) : null);

export const fileUrl = (p: string, line?: number, sha = index().head.sha) => `https://github.com/${index().repo}/blob/${sha}/${p}${line ? `#L${line}` : ""}`;
export const commitUrl = (sha: string) => `https://github.com/${index().repo}/commit/${sha}`;
