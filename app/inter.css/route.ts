import { readFileSync } from "node:fs";
import path from "node:path";

// Inter inside its stylesheet. A separate font file always lands after the first paint on a phone, and swapping it in
// re-wraps text and moves the page. Here the font is ready when the styles are, so there is nothing to swap.
//
// inter.woff2 is Google's latin Inter cut down to what the site sets, 73 KB to 27: weights 400–600, optical sizes
// kept, printable ASCII plus the punctuation below. Anything else falls back to the system font. To add characters:
//   fonttools varLib.instancer inter-latin.woff2 wght=400:600 -o step.ttf
//   pyftsubset step.ttf --flavor=woff2 --layout-features=kern,liga,calt,ccmp,locl,mark,tnum --output-file=inter.woff2 \
//     --unicodes=U+20-7E,U+A0,U+B7,U+D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2026,U+203A,U+2212
const font = readFileSync(path.join(process.cwd(), "app/inter.css/inter.woff2"), "base64");

export function GET() {
  return new Response(`@font-face{font-family:Inter;font-weight:400 600;font-display:block;src:url(data:font/woff2;base64,${font})format("woff2")}`, {
    headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" },
  });
}
