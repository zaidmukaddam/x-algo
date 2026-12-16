# x-algo

X's open-source For You algorithm ([xai-org/x-algorithm](https://github.com/xai-org/x-algorithm)) as an MCP server, with a site that maps it.

Upstream publishes almost every weekday and gives nearly every commit the same message. This project reads the repository and its history, and serves the pipeline in order, every parameter with the values it has had, and what each commit changed.

## Connect

```bash
grok mcp add --transport http x-algo https://xalgo.scira.ai/mcp
```

## Run

```bash
bun install
bun run index   # clones upstream into .cache and writes data/ (about 30 seconds)
bun run dev
```

`bun run build` indexes first, so every deployment carries the latest upstream commit. A daily cron calls `/refresh`, which triggers a new deployment when upstream has moved. It needs `CRON_SECRET` and `DEPLOY_HOOK_URL`.

## Where things are

- `scripts/index.ts`, `lib/parse.ts`: turn the upstream repository into `data/`
- `lib/tools.ts`: what each MCP tool answers
- `app/mcp/route.ts`: the MCP server
- `skills/`: skills served over MCP, and as prompts for clients without skill support
- `app/`: the site
- `evals/`: `bun run eval:facts` checks the tools return the right facts, no model needed. `bun run eval` asks an agent the questions with this server and with only web search, then grades both

Not affiliated with X. The upstream code is Apache-2.0.
