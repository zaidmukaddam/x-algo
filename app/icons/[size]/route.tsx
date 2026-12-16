import { ImageResponse } from "next/og";
import { Mark } from "@/components/art";

const SIZES = new Set([192, 512]);

/** The web manifest's PNG icons: the mark on black, with room for maskable crops. */
export async function GET(_req: Request, { params }: RouteContext<"/icons/[size]">) {
  const n = Number((await params).size.replace(/\.png$/, ""));
  if (!SIZES.has(n)) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#000" }}>
        <Mark size={Math.round(n * 0.58)} />
      </div>
    ),
    { width: n, height: n, headers: { "cache-control": "public, max-age=31536000, immutable" } },
  );
}
