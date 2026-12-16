import { index } from "@/lib/algo";

/**
 * Called by the cron in vercel.json. data/ is built at deploy time, so when upstream has a newer commit than this
 * build, it asks Vercel for a new deployment through a deploy hook.
 */
export async function GET(req: Request) {
  const { CRON_SECRET, DEPLOY_HOOK_URL } = process.env;
  if (!CRON_SECRET || req.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) return new Response("Unauthorized", { status: 401 });
  if (!DEPLOY_HOOK_URL) return new Response("DEPLOY_HOOK_URL is not set", { status: 500 });

  const res = await fetch(`https://api.github.com/repos/${index().repo}/commits/main`, { headers: { accept: "application/vnd.github.sha" }, cache: "no-store" });
  if (!res.ok) return new Response(`GitHub answered ${res.status}`, { status: 502 });
  const latest = (await res.text()).trim();
  const built = index().head.sha;
  if (latest.startsWith(built)) return Response.json({ built, upToDate: true });

  const hook = await fetch(DEPLOY_HOOK_URL, { method: "POST" });
  return Response.json({ built, latest: latest.slice(0, 7), deploying: hook.ok }, { status: hook.ok ? 200 : 502 });
}
