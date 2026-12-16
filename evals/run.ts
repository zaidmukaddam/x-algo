// Asks an agent the questions in questions.json twice: with this MCP server, and with only web search. A second model
// grades each answer against facts that were read from the upstream source by hand, not from our index.
//   bun run eval                       all questions, both ways
//   bun run eval mcp quote-weight      one way, chosen questions
// Uses the `claude` CLI you're signed in to. Needs the server running (MCP_URL, default http://localhost:3000/mcp).
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { head, questions } from "./questions.json";

type Question = (typeof questions)[number];
type Way = "mcp" | "web";
const MODEL = process.env.EVAL_MODEL ?? "sonnet";
const MCP = process.env.MCP_URL ?? "http://localhost:3000/mcp";
const empty = mkdtempSync(path.join(tmpdir(), "x-algo-eval-")); // an empty folder, so no project files leak into answers

const [first, ...rest] = process.argv.slice(2);
const ways: Way[] = first === "mcp" || first === "web" ? [first] : ["mcp", "web"];
const only = new Set(first === "mcp" || first === "web" ? rest : process.argv.slice(2));
const picked = questions.filter((q) => !only.size || only.has(q.id));

async function claude(prompt: string, args: string[]) {
  const p = Bun.spawn(["claude", "-p", prompt, "--model", MODEL, "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence", "--output-format", "stream-json", "--verbose", ...args], {
    cwd: empty,
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
    timeout: 240_000,
  });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  const events = out.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const end = events.find((e) => e.type === "result");
  if (!end || end.is_error) throw new Error(`claude failed: ${end?.result ?? err.slice(0, 400)}`);
  const calls = events
    .filter((e) => e.type === "assistant")
    .flatMap((e) => e.message.content)
    .filter((c) => c.type === "tool_use")
    .map((c) => `${c.name.replace("mcp__x-algo__", "")} ${JSON.stringify(c.input).slice(0, 160)}`);
  return { text: end.result as string, calls, seconds: Math.round(end.duration_ms / 1000), usd: end.total_cost_usd as number };
}

const ASK: Record<Way, string[]> = {
  mcp: ["--tools", "", "--mcp-config", JSON.stringify({ mcpServers: { "x-algo": { type: "http", url: MCP } } }), "--allowedTools", "mcp__x-algo"],
  web: ["--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch"],
};

async function grade(q: Question, answer: string) {
  const prompt = `Grade an answer strictly against these facts. The facts are correct even if they surprise you.

Question: ${q.ask}

<answer>
${answer}
</answer>

Must say (each one separately): ${JSON.stringify(q.must)}
Must not say (each one separately): ${JSON.stringify(q.mustNot)}

Different wording is fine. Reply with JSON only: {"said":[true or false for each must],"broke":[true or false for each must not],"why":"one short sentence"}`;
  const { text, usd } = await claude(prompt, ["--tools", ""]);
  const g = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { said: boolean[]; broke: boolean[]; why: string };
  if (g.said.length !== q.must.length || g.broke.length !== q.mustNot.length) throw new Error(`grader answered the wrong shape: ${text}`);
  return { pass: g.said.every(Boolean) && !g.broke.some(Boolean), wrong: g.broke.some(Boolean), ...g, usd };
}

const jobs = picked.flatMap((q) => ways.map((way) => ({ q, way })));
const results: ({ id: string; way: Way; pass: boolean; wrong?: boolean; why: string; calls: string[]; seconds: number; usd: number; answer: string })[] = [];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { q, way } = job;
      try {
        const a = await claude(q.ask, ASK[way]);
        const g = await grade(q, a.text);
        results.push({ id: q.id, way, pass: g.pass, wrong: g.wrong, why: g.why, calls: a.calls, seconds: a.seconds, usd: a.usd + g.usd, answer: a.text });
      } catch (e) {
        results.push({ id: q.id, way, pass: false, why: `ERROR ${e}`, calls: [], seconds: 0, usd: 0, answer: "" });
      }
      const r = results.at(-1)!;
      console.log(`${r.pass ? "pass" : "FAIL"}  ${way}  ${q.id.padEnd(18)} ${String(r.seconds).padStart(3)}s  ${r.calls.length} calls  ${r.pass ? "" : r.why}`);
    }
  }),
);

for (const way of ways) {
  const r = results.filter((x) => x.way === way);
  console.log(`\n${way}: ${r.filter((x) => x.pass).length}/${r.length} right, ${r.filter((x) => x.wrong).length} confidently wrong, ${Math.round(r.reduce((s, x) => s + x.seconds, 0) / r.length)}s and ${(r.reduce((s, x) => s + x.calls.length, 0) / r.length).toFixed(1)} calls on average`);
}
mkdirSync("evals/results", { recursive: true });
const file = `evals/results/${new Date().toISOString().slice(0, 16).replace(":", "")}.json`;
await Bun.write(file, JSON.stringify({ head, model: MODEL, results }, null, 2));
console.log(`\nAnswers were checked at upstream ${head}. Cost at API prices: $${results.reduce((s, x) => s + x.usd, 0).toFixed(2)}. Full answers: ${file}`);
