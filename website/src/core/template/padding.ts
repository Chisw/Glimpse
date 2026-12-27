import type { WidgetNode } from "./model";

export type NodePadding = Pick<
  WidgetNode,
  "padding" | "paddingTop" | "paddingRight" | "paddingBottom" | "paddingLeft"
>;

export function paddingValues(node: NodePadding) {
  const total = node.padding ?? 0;
  return {
    top: node.paddingTop ?? total,
    right: node.paddingRight ?? total,
    bottom: node.paddingBottom ?? total,
    left: node.paddingLeft ?? total,
  };
}
