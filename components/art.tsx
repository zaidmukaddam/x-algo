// Shared bits of the line art.

// Line art follows the theme: foreground at full strength, or at an opacity for construction lines.
export const W = "var(--fg)";
export const a = (o: number) => `color-mix(in srgb, var(--fg) ${Math.round(o * 100)}%, transparent)`;
export const BG = "var(--bg)";
// Every option laid out in one cell with only the chosen one visible, so the box is as tall as the tallest at any
// width and choosing never moves the page. Hide the others with `invisible`, which also takes them out of tab order.
export const STACK = "grid grid-cols-[minmax(0,1fr)] [&>*]:[grid-area:1/1]";
export const f = (n: number) => n.toFixed(1);

// A lowercase x with a dot resting in its top notch, so the letter is also the person the feed is for. A 38 × 36 block
// with a circle of 11 bitten from the top and 9 from the other sides, and a head of 7.5. Also in app/icon.svg.
const MARK =
  "M5 10H13C13 16.08 17.92 21 24 21C30.08 21 35 16.08 35 10H43V19C38.03 19 34 23.03 34 28C34 32.97 38.03 37 43 37V46H33C33 41.03 28.97 37 24 37C19.03 37 15 41.03 15 46H5V37C9.97 37 14 32.97 14 28C14 23.03 9.97 19 5 19ZM31.5 9.5C31.5 13.64 28.14 17 24 17C19.86 17 16.5 13.64 16.5 9.5C16.5 5.36 19.86 2 24 2C28.14 2 31.5 5.36 31.5 9.5Z";

/** The mark. Literal white by default, because it's also drawn into PNG icons where CSS variables don't exist. */
export function Mark({ size, color = "#FFFFFF" }: { size: number; color?: string }) {
  return (
    <svg viewBox="2 2 44 44" width={size} height={size} aria-hidden>
      <path d={MARK} fill={color} />
    </svg>
  );
}
