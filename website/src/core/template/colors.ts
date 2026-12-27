import type { FieldFallbacks } from "./field-rules";
import { isProgressNode } from "./node-types";
import { constantReference } from "./constants";
import { resolvePath, type Data, type WidgetNode } from "./model";
const literal = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;
const binding = /^\$\{\s*(\$root\.[\w]+(?:\.[\w]+)*|[a-zA-Z_][\w]*(?:\.[\w]+)*)\s*\}$/;
export function isColorValue(value: string): boolean {
  return literal.test(value) || binding.test(value) || constantReference.test(value);
}
export function resolveColor(
  value: string | undefined,
  data: Data,
  fallback: string,
  fallbacks?: FieldFallbacks,
) {
  if (value === undefined) return { color: fallback };
  const match = binding.exec(value);
  const resolved = match ? resolvePath(data, match[1], fallbacks) : value;
  if (typeof resolved === "string" && literal.test(resolved)) return { color: resolved };
  return {
    color: fallback,
    error: match
      ? `字段 ${match[1]} 缺失或不是 #RRGGBB 或 #RRGGBBAA 色值`
      : "请输入 HEX 色值或 ${query.field}",
  };
}
// Rendering resolves a copy so exports keep the original data references.
export function resolveNodeColors<T extends WidgetNode>(
  node: T,
  data: Data,
  fallbacks?: FieldFallbacks,
): T {
  return {
    ...node,
    color: resolveColor(node.color, data, isProgressNode(node) ? "#8c79b4" : "#302d39", fallbacks)
      .color,
    backgroundColor: resolveColor(
      node.backgroundColor,
      data,
      isProgressNode(node)
        ? "#e9e3f2"
        : node.kind === "Panel"
          ? "#faf8f3"
          : node.backgroundColor === undefined
            ? "#ffffff00"
            : "#ffffff",
      fallbacks,
    ).color,
    borderColor: resolveColor(node.borderColor, data, "#8c79b4", fallbacks).color,
    boxShadow: node.boxShadow
      ? {
          ...node.boxShadow,
          color: resolveColor(node.boxShadow.color, data, "#000000", fallbacks).color,
        }
      : undefined,
  };
}
