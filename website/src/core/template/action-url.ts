import { resolvePath, type Data } from "./model";

export type ActionUrlPreview = { url: string; unresolved: string[] };

/** Only interpolate scalar data; encode it as a URL parameter, never evaluate code. */
export function resolveActionUrl(template: string, data: Data): ActionUrlPreview {
  const unresolved = new Set<string>();
  const url = template.replace(/\$\{([^{}]+)\}/g, (placeholder, expression: string) => {
    const key = expression.trim();
    const value = resolvePath(data, key);
    const scalar =
      typeof value === "string" ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value));
    if (!scalar) {
      unresolved.add(key);
      return placeholder;
    }
    return encodeURIComponent(String(value));
  });
  return { url, unresolved: [...unresolved] };
}
