import { checkColor, checkPng, checkTemplate, fail, guard, json, readBody, Refusal, saveEntry, validateEntry } from "@/lib/link-previews/server";

/** Dev only: writes public/og/<id>.png and the entry into og-images.json. */
export async function POST(req: Request) {
  try {
    guard(req, ["application/json"]);
    const raw = await readBody(req, 10 * 1024 * 1024, "The image is too large to save.");
    let body: { entry?: unknown; png?: unknown; template?: unknown; color?: unknown };
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      throw new Refusal(400, "Send JSON.");
    }
    const entry = validateEntry(body.entry);
    const template = checkTemplate(body.template);
    const color = checkColor(body.color);
    const png = checkPng(body.png, entry);
    return json(await saveEntry(entry, png, template, color));
  } catch (e) {
    return fail(e, "The image could not be saved. Your draft is still here; try again.");
  }
}
