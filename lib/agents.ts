import "server-only";
import { codeToTokens, pierreDark, pierreLight } from "@pierre/highlights";

// How to connect each agent. `kind` is the place the text goes, and the card draws it as that place.
const ASK = "What changed in X's algorithm this week?";
const AGENTS = [
  { name: "Grok Bot", kind: "chat", lang: "text", code: (url: string) => `Connect this MCP server: ${url}\nUse it when I ask how X's algorithm works.` },
  { name: "Grok Build", kind: "shell", lang: "bash", code: (url: string) => `grok mcp add --transport http x-algo ${url}\ngrok "${ASK}"` },
  { name: "Cursor", kind: "file", file: "~/.cursor/mcp.json", lang: "json", code: (url: string) => `{\n  "mcpServers": { "x-algo": { "url": "${url}" } }\n}` },
  { name: "Codex", kind: "shell", lang: "bash", code: (url: string) => `codex mcp add x-algo --url ${url}\ncodex "${ASK}"` },
  { name: "URL", kind: "url", lang: "text", code: (url: string) => url },
] as const;

export type Agent = { name: string; kind: "chat" | "shell" | "file" | "url"; file?: string; code: string; lines: { text: string; color: string }[][] };

/** Highlighted here, at build time, so the page ships coloured text and no highlighter. */
export const agents = (url: string): Agent[] =>
  AGENTS.map(({ lang, code, ...x }) => ({
    ...x,
    code: code(url),
    lines: codeToTokens(code(url), { lang, themes: { light: pierreLight, dark: pierreDark } }).tokens.map((line) =>
      line.map((t) => ({ text: t.content, color: `light-dark(${t.htmlStyle?.color}, ${t.htmlStyle?.["--hls-dark"]})` })),
    ),
  }));
