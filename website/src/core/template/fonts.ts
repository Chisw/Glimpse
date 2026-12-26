export const genericFonts = ["sans-serif", "serif", "monospace"] as const;
export type GenericFont = (typeof genericFonts)[number];
export const genericFontLabels: Record<GenericFont, string> = {
  "sans-serif": "无衬线",
  serif: "衬线",
  monospace: "等宽",
};

/** Accept the previous single-family format at the import boundary only. */
export function normalizeFontFamily(value: unknown): string[] {
  const input = typeof value === "string" ? [value] : value;
  if (!Array.isArray(input) || input.some((family) => typeof family !== "string")) {
    throw new Error("fontFamily 必须是字体名称数组");
  }
  const seen = new Set<string>();
  return input.reduce<string[]>((families, family: string) => {
    const trimmed = family.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) return families;
    seen.add(key);
    families.push(genericFonts.includes(key as GenericFont) ? key : trimmed);
    return families;
  }, []);
}

export function fontFamilyToCss(families?: string[]): string {
  const stack = families?.length ? families : ["sans-serif"];
  return stack
    .map((family) => {
      if (genericFonts.includes(family as GenericFont)) return family;
      // Quoting a custom family keeps whitespace and CSS punctuation inside its name.
      return JSON.stringify(family);
    })
    .join(", ");
}
