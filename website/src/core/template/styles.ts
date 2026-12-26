import type { BoxShadow, WidgetNode } from "./model";

export function borderWidth(node: WidgetNode): number {
  return node.borderStyle === "none"
    ? 0
    : Math.max(0, Math.min(node.borderWidth ?? 0, Number(node.width) / 2, Number(node.height) / 2));
}
export function borderDash(style: WidgetNode["borderStyle"], width: number): number[] {
  if (style === "dashed") return [width * 3, width * 2];
  if (style === "dotted") return [0, width * 2];
  return [];
}
export function shadowRgba(shadow: BoxShadow): string {
  const hex = shadow.color.slice(1);
  const channels = [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16));
  const alpha = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1;
  return `rgba(${channels.join(", ")}, ${shadow.opacity * alpha})`;
}
export function boxShadowCss(
  shadow: BoxShadow | undefined,
  canvasWidth: number,
): string | undefined {
  if (!shadow) return undefined;
  const unit = (value: number) => `${(value / canvasWidth) * 100}cqw`;
  return `${unit(shadow.offsetX)} ${unit(shadow.offsetY)} ${unit(shadow.blur)} ${unit(shadow.spread)} ${shadowRgba(shadow)}`;
}
