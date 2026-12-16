import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export type SkillDoc = { name: string; title: string; description: string; body: string };

let cached: SkillDoc[] | undefined;
/** The skills in skills/<name>/SKILL.md: what the site lists and what the MCP prompts return. */
export function readSkills(): SkillDoc[] {
  const root = path.join(process.cwd(), "skills");
  return (cached ??= readdirSync(root).sort().map((name) => {
    const [, front, body] = readFileSync(path.join(root, name, "SKILL.md"), "utf8").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)!;
    return { name, title: body.match(/^# (.+)$/m)![1], description: front.match(/^description: (.+)$/m)![1], body: body.trim() };
  }));
}
