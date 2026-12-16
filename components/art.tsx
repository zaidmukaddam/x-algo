// Shared bits of the line art.

// Line art follows the theme: foreground at full strength, or at an opacity for construction lines.
export const W = "var(--fg)";
export const a = (o: number) => `color-mix(in srgb, var(--fg) ${Math.round(o * 100)}%, transparent)`;
export const BG = "var(--bg)";
// Every option laid out in one cell with only the chosen one visible, so the box is as tall as the tallest at any
// width and choosing never moves the page. Hide the others with `invisible`, which also takes them out of tab order.
export const STACK = "grid grid-cols-[minmax(0,1fr)] [&>*]:[grid-area:1/1]";
export const f = (n: number) => n.toFixed(1);

// An x made of four spokes from the weights dial, each with its own length. Also drawn by hand in app/icon.svg.
const SPOKES = [[45, 50], [135, 34], [225, 44], [315, 23]] as const;

/** The mark. Literal white by default, because it's also drawn into PNG icons where CSS variables don't exist. */
export function Mark({ size, color = "#FFFFFF" }: { size: number; color?: string }) {
  return (
    <svg viewBox="2 -2 100 100" width={size} height={size} aria-hidden>
      {SPOKES.map(([deg, len]) => (
        <rect key={deg} x="40.5" y={38 - len} width="19" height={len} transform={`rotate(${deg} 50 50)`} fill={color} />
      ))}
    </svg>
  );
}
