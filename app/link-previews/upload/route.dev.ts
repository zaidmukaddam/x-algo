import { fail, guard, json, readBody, Refusal, storeUpload } from "@/lib/link-previews/server";

const LIMIT = Math.ceil((10 * 1024 * 1024 * 4) / 3) + 64 * 1024;

/** Dev only: puts an uploaded image into og/sources, never overwriting. */
export async function POST(req: Request) {
  try {
    guard(req, ["application/json"]);
    const raw = await readBody(req, LIMIT, "Images can be up to 10 MB.");
    let body: { name?: unknown; data?: unknown };
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      throw new Refusal(400, "Send JSON.");
    }
    return json({ source: await storeUpload(body.name, body.data) });
  } catch (e) {
    return fail(e, "The image could not be uploaded. Try again.");
  }
}
