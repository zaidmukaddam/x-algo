import path from "node:path";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { source } from "@/lib/algo";
import { getChanges, getDiff, getParams, getStage, overview, readFile, searchCode, ToolError } from "@/lib/tools";
import { readSkills } from "@/lib/skills";

const INSTRUCTIONS = `The open-source code behind X's For You feed (xai-org/x-algorithm), indexed from its latest commit.
Start with overview. Look values up with get_params instead of recalling them: they change most weeks.
Weights multiply one viewer's predicted probability of an action. They are not exchange rates between raw counts, so never say "one report cancels N likes".
The code shows published defaults. Model weights' training data, Grox prompts and some spam rules are not public, so say when an answer depends on them.`;

// Errors a caller can fix come back as a tool result the model can read, not as a protocol failure.
const reply = (run: () => string) => {
  try {
    return { content: [{ type: "text" as const, text: run() }] };
  } catch (e) {
    if (!(e instanceof ToolError)) throw e;
    return { content: [{ type: "text" as const, text: e.message }], isError: true };
  }
};
const annotations = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
const sha = z.string().max(40).describe('Commit hash from get_changes, or "latest"');

const skills = loadSkills(path.join(process.cwd(), "skills"), { strict: true, cacheHint: { ttlMs: 3_600_000, cacheScope: "public" } });

const handler = createMcpHandler(
  async (server) => {
    server.registerTool(
      "overview",
      { title: "Map of the algorithm", description: "The whole system at a glance: the request pipeline in order, every top-level system and what it does, and the latest commit. Call this first.", inputSchema: z.object({}), annotations },
      () => reply(overview),
    );
    server.registerTool(
      "get_stage",
      {
        title: "One pipeline stage",
        description: "Every component of one For You pipeline stage, in execution order, with its file and, where documented, what it removes.",
        inputSchema: z.object({ stage: z.enum(["query", "sources", "hydration", "filters", "scoring", "post-filters"]) }),
        annotations,
      },
      ({ stage }) => reply(() => getStage(stage)),
    );
    server.registerTool(
      "get_params",
      {
        title: "Ranking weights and settings",
        description: "Current value and full change history of the algorithm's parameters: scoring weights, limits, thresholds and feature switches. Search by name, for example 'weight', 'reply', 'oon', 'diversity'.",
        inputSchema: z.object({
          query: z.string().max(100).optional().describe("Words that must all appear in the parameter's name or switch key"),
          changedOnly: z.boolean().optional().describe("Only parameters whose value has changed since publication"),
          limit: z.number().int().min(1).max(100).optional(),
        }),
        annotations,
      },
      (args) => reply(() => getParams(args)),
    );
    server.registerTool(
      "get_changes",
      {
        title: "What changed",
        description: "What each commit actually changed: parameter values, new and deleted files, and which systems. Filter by date or system, or pass one sha for its file list. Upstream commit messages are nearly all identical, so use this as the changelog.",
        inputSchema: z.object({
          since: z.iso.date().optional().describe("YYYY-MM-DD, inclusive"),
          system: z.string().max(60).optional().describe("Top-level directory, for example home-mixer or phoenix"),
          sha: sha.optional(),
          limit: z.number().int().min(1).max(50).optional(),
        }),
        annotations,
      },
      (args) => reply(() => getChanges(args)),
    );
    server.registerTool(
      "get_diff",
      { title: "Diff of one file", description: "The patch one commit made to one file. Find the sha and path with get_changes.", inputSchema: z.object({ sha, path: z.string().max(300) }), annotations },
      (args) => reply(() => getDiff(args)),
    );
    server.registerTool(
      "search_code",
      {
        title: "Search the code",
        description: "Exact text search, ignoring case, across the repository at its latest commit. Returns path:line matches.",
        inputSchema: z.object({ text: z.string().min(2).max(200), path: z.string().max(300).optional().describe("Only under this directory, for example visibility-filtering/rules") }),
        annotations,
      },
      (args) => reply(() => searchCode(args)),
    );
    server.registerTool(
      "read_file",
      {
        title: "Read a file",
        description: "A file from the repository with line numbers, up to 400 lines a call. A directory path lists its files.",
        inputSchema: z.object({ path: z.string().min(1).max(300), from: z.number().int().min(1).optional(), to: z.number().int().min(1).optional() }),
        annotations,
      },
      (args) => reply(() => readFile(args)),
    );

    // Skills over MCP (SEP-2640), plus the same text as prompts for clients that don't load skills yet.
    (await skills).attach(server);
    for (const s of readSkills())
      server.registerPrompt(s.name, { title: s.title, description: s.description }, () => ({ messages: [{ role: "user", content: { type: "text", text: s.body } }] }));
  },
  { serverInfo: { name: "x-algo", version: "1.0.0" }, instructions: INSTRUCTIONS },
);

export { handler as GET, handler as POST, handler as DELETE };
