import { matchesVisibility } from "./field-rules";
import { resolveLayout } from "./layout";
import { resolvePath, type Data, type ResolvedNode, type WidgetNode } from "./model";

export type FrameRepeat = {
  source: string;
  direction: "horizontal" | "vertical";
  gap: number;
};

export const repeatLimit = 50;

export function repeatItems(data: Data, source: string): Data[] | undefined {
  if (!source) return undefined;
  const value = resolvePath(data, source);
  if (
    !Array.isArray(value) ||
    !value.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))
  )
    return undefined;
  return value;
}

export function repeatBindingData(data: Data, item?: Data): Data {
  return { ...item, $root: data };
}

export type RenderNode = Omit<ResolvedNode, "children"> & {
  instanceKey?: string;
  bindingData: Data;
  children?: RenderNode[];
};

export function resolveRenderTree(root: WidgetNode, data: Data, editing = false): RenderNode {
  function visit(node: ResolvedNode, bindingData: Data, instance?: [string, number]): RenderNode {
    return {
      ...node,
      instanceKey: instance ? JSON.stringify([...instance, node.id]) : undefined,
      bindingData,
      hidden:
        node.hidden ||
        (node.visibilityCondition && !matchesVisibility(node.visibilityCondition, bindingData)),
      children: node.children?.flatMap((child) => {
        const repeat = child.repeat;
        if (!repeat || instance) return [visit(child, bindingData, instance)];
        const items = repeatItems(data, repeat.source);
        const visibleItems = editing ? [items?.[0]] : (items ?? []).slice(0, repeatLimit);
        const horizontal = repeat.direction === "horizontal";
        // Anchors and percentages are resolved against the parent before placing later copies.
        return visibleItems.map((item, index) => {
          const offset = index * ((horizontal ? child.width : child.height) + repeat.gap);
          return visit(
            {
              ...child,
              x: child.x + (horizontal ? offset : 0),
              y: child.y + (horizontal ? 0 : offset),
            },
            repeatBindingData(data, item),
            [child.id, index],
          );
        });
      }),
    };
  }
  return visit(resolveLayout(root), data);
}
