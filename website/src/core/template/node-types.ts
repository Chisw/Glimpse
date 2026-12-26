import type { WidgetNode } from "./model";

export function isProgressNode(node: WidgetNode): boolean {
  return node.kind === "Control" && node.type === "progress";
}

export function hasTextContent(node: WidgetNode): boolean {
  return node.kind === "Text" || (node.kind === "Control" && !isProgressNode(node));
}
