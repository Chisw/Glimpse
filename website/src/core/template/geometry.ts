import { inverse, layoutEntries, resolveLayout, transform } from "./layout";
import type { ResolvedNode, WidgetNode } from "./model";
export type Point = { x: number; y: number };

/** Convert artboard coordinates into the selected container's rotated local space. */
export function pointInNode(
  root: WidgetNode,
  id: string,
  point: Point,
  scroll: Record<string, Point> = {},
): Point | undefined {
  const entry = layoutEntries(root, scroll).find((item) => item.node.id === id);
  return entry ? transform(inverse(entry.matrix), point) : undefined;
}

/** Arrow keys follow artboard axes even when the selected node's parent is rotated. */
export function nudgePosition(root: WidgetNode, id: string, delta: Point): Point | undefined {
  function visit(node: ResolvedNode, parentRotation: number): Point | undefined {
    if (node.id === id) {
      const radians = (parentRotation * Math.PI) / 180;
      return {
        x: node.x + Math.cos(radians) * delta.x + Math.sin(radians) * delta.y,
        y: node.y - Math.sin(radians) * delta.x + Math.cos(radians) * delta.y,
      };
    }
    for (const child of node.children ?? []) {
      const result = visit(child, parentRotation + (node.rotation ?? 0));
      if (result) return result;
    }
  }
  return visit(resolveLayout(root), 0);
}
