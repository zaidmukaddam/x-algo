// Template names and what each one uses. Plain module (no React, no DOM): imported by the template registry,
// the tool and the save endpoint, which validates names and needs `uses.color` for the definition hash.

export const TEMPLATE_NAMES = ["plate", "poster", "inset"] as const;
export type TemplateName = (typeof TEMPLATE_NAMES)[number];
export const DEFAULT_TEMPLATE: TemplateName = "plate";

export const TEMPLATE_USES: Record<TemplateName, { theme: boolean; image: boolean; color: boolean }> = {
  plate: { theme: true, image: true, color: false },
  poster: { theme: false, image: false, color: true },
  inset: { theme: true, image: true, color: false },
};

export const isTemplateName = (n: unknown): n is TemplateName => typeof n === "string" && (TEMPLATE_NAMES as readonly string[]).includes(n);
export const templateOrDefault = (n: unknown): TemplateName => (isTemplateName(n) ? n : DEFAULT_TEMPLATE);
