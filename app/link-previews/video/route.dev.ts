import path from "node:path";
import { fail, guard, json, readBody, readManifest, Refusal, ROOT, serial, sha12, videoFile, writeFileAtomic, writeManifest } from "@/lib/link-previews/server";
import { ID_RE } from "@/lib/link-previews/shared";

const MAX = 8 * 1024 * 1024;
const BRANDS = new Set(["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "mmp4", "MSNV", "dash"]);
const mb = (n: number) => `${(n / 1e6).toFixed(n < 1e5 ? 2 : 1)} MB`;

/** Dev only: adds, replaces or removes a page's optional MP4 (Messages plays og:video). */
export async function POST(req: Request) {
  try {
    const type = guard(req, ["video/mp4", "application/json"]);
    if (type === "application/json") {
      const raw = await readBody(req, 4 * 1024, "Send a video, or { id, remove: true }.");
      let body: { id?: unknown; remove?: unknown };
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        throw new Refusal(400, "Send a video, or { id, remove: true }.");
      }
      if (body.remove !== true) throw new Refusal(400, "Send a video, or { id, remove: true }.");
      if (typeof body.id !== "string" || !ID_RE.test(body.id)) throw new Refusal(400, "Choose a page.");
      const id = body.id;
      return json(
        await serial(async () => {
          const m = await readManifest();
          const e = m.entries.find((x) => x.id === id);
          if (!e) throw new Refusal(404, `No page has the id ${id}.`);
          const kept = e.video?.src;
          delete e.video;
          await writeManifest(m);
          return { kept };
        }),
      );
    }

    const url = new URL(req.url);
    const id = url.searchParams.get("id") ?? "";
    if (!ID_RE.test(id)) throw new Refusal(400, "Choose a page.");
    const width = Number(url.searchParams.get("width")), height = Number(url.searchParams.get("height"));
    if (!Number.isInteger(width) || width < 1 || width > 8192) throw new Refusal(400, "Send the video's width in pixels.");
    if (!Number.isInteger(height) || height < 1 || height > 8192) throw new Refusal(400, "Send the video's height in pixels.");
    const declared = Number(req.headers.get("content-length") ?? 0);
    const bytes = await readBody(req, MAX, declared ? `Videos can be up to 8.4 MB. This one is ${mb(declared)}.` : "Videos can be up to 8.4 MB.");
    if (!bytes.length) throw new Refusal(400, "Nothing was sent.");
    if (bytes.toString("ascii", 4, 8) !== "ftyp" || !BRANDS.has(bytes.toString("ascii", 8, 12))) throw new Refusal(415, "That isn’t an MP4 video.");

    return json(
      await serial(async () => {
        const m = await readManifest();
        const e = m.entries.find((x) => x.id === id);
        if (!e) throw new Refusal(404, `No page has the id ${id}. Save the page's image first.`);
        const src = path.relative(ROOT, videoFile(id));
        if (m.entries.some((x) => x.id !== id && x.video?.src === src)) throw new Refusal(409, `Another page already uses ${src}.`);
        e.video = { src, type: "video/mp4", width, height, version: sha12(bytes) };
        await writeFileAtomic(videoFile(id), bytes);
        await writeManifest(m);
        return { video: e.video, bytes: bytes.length };
      }),
    );
  } catch (e) {
    return fail(e, "The video could not be saved. Try again.");
  }
}
