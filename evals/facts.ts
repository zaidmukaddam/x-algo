// The half of the evals that needs no model: when an agent makes the obvious call for each question, is the fact in
// what comes back? Expected text was read from the upstream source by hand.   bun run eval:facts
export {}; // a module, so top-level await type-checks

const MCP = process.env.MCP_URL ?? "http://localhost:3000/mcp";

const checks: { q: string; tool: string; args: Record<string, unknown>; has: RegExp[] }[] = [
  { q: "quote-weight", tool: "get_params", args: { query: "quote" }, has: [/QuoteWeight = 7\.0/, /2026-12-15 5\.0 → 7\.0/] },
  { q: "dec-15", tool: "get_changes", args: { since: "2026-12-15" }, has: [/QuoteWeight 5\.0 → 7\.0/, /PostVideoWeight 0\.0 → 25\.0/, /NotInterestedWeight -55\.72 → -61\.8/] },
  { q: "trap-report-likes", tool: "get_params", args: { query: "report" }, has: [/ReportWeight = -234/, /predicted probability/, /never raw/] },
  { q: "trap-post-video", tool: "get_params", args: { query: "post video" }, has: [/PostVideoWeight = 25/, /viewer posting a video/] },
  { q: "out-of-network", tool: "get_params", args: { query: "out of network" }, has: [/\nOonWeightFactor = 0\.75/] },
  { q: "age-limit", tool: "get_stage", args: { stage: "filters" }, has: [/AgeFilter.*48 hours/] },
  { q: "age-limit", tool: "get_params", args: { query: "age" }, has: [/48/] },
  { q: "author-diversity", tool: "get_params", args: { query: "author diversity" }, has: [/AuthorDiversityDecay = 0\.5/, /AuthorDiversityFloor = 0\.25/, /\(1 - floor\) \* decay\^k/] },
  { q: "copy-link-history", tool: "get_params", args: { query: "copy link" }, has: [/2026-11-13 20\.0 → 0\.0/, /2026-11-18 0\.0 → 20\.0/] },
  { q: "trap-links", tool: "get_params", args: { query: "link" }, has: [/OpenLinkWeight = 0\.2/] },
  { q: "trap-bookmarks", tool: "get_params", args: { query: "bookmark" }, has: [/No parameter matches/] },
  { q: "after-scoring", tool: "get_stage", args: { stage: "post-filters" }, has: [/VFFilter/, /DedupConversationFilter/, /VideoCarouselFilter/] },
];

let failed = 0;
for (const c of checks) {
  const r = await fetch(MCP, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: c.tool, arguments: c.args } }),
  });
  const raw = await r.text();
  const msg = JSON.parse(raw.startsWith("{") ? raw : raw.match(/^data: (.*)$/m)![1]);
  const text: string = msg.result?.content?.[0]?.text ?? JSON.stringify(msg);
  const missing = c.has.filter((re) => !re.test(text));
  if (missing.length) failed++;
  console.log(`${missing.length ? "FAIL" : "pass"}  ${c.q.padEnd(18)} ${c.tool} ${JSON.stringify(c.args)}  ${text.length} chars${missing.length ? `  missing ${missing.join(" ")}` : ""}`);
}
console.log(`\n${checks.length - failed}/${checks.length} calls return the facts`);
process.exit(failed ? 1 : 0);
