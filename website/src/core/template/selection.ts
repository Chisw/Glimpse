import { createNode, findNode, removeNode, updateNode, type WidgetNode } from "./model";
import {
  boxPatch,
  contentBox,
  inverse,
  layoutEntries,
  multiply,
  parentOf,
  scrollPosition,
  topSelection,
  transform,
  type Point,
} from "./layout";
export type Alignment = "left" | "right" | "top" | "bottom";
export function alignNodes(
  root: WidgetNode,
  ids: string[],
  direction: Alignment,
  scroll: Record<string, Point> = {},
) {
  const selected = topSelection(root, ids);
  if (selected.length < 2) return root;
  const entries = layoutEntries(root, scroll),
    first = entries.find((e) => e.node.id === selected[0])!;
  let result = root;
  for (const id of selected.slice(1)) {
    const entry = entries.find((e) => e.node.id === id)!;
    if (!entry.parent) continue;
    const ref = first.bounds,
      box = entry.bounds;
    const dx =
      direction === "left"
        ? ref.x - box.x
        : direction === "right"
          ? ref.x + ref.width - box.x - box.width
          : 0;
    const dy =
      direction === "top"
        ? ref.y - box.y
        : direction === "bottom"
          ? ref.y + ref.height - box.y - box.height
          : 0;
    const inv = inverse(entry.parentMatrix),
      zero = transform(inv, { x: 0, y: 0 }),
      delta = transform(inv, { x: dx, y: dy });
    result = updateNode(
      result,
      id,
      boxPatch(
        findNode(root, id)!,
        entry.parent,
        {
          ...entry.node,
          x: entry.node.x + delta.x - zero.x,
          y: entry.node.y + delta.y - zero.y,
        },
        root.constants,
      ),
    );
  }
  return result;
}
export function frameNodes(root: WidgetNode, ids: string[], scroll: Record<string, Point> = {}) {
  const selected = topSelection(root, ids);
  if (selected.length < 2) return undefined;
  let parent = parentOf(root, selected[0])!;
  const contains = (container: WidgetNode, id: string) => !!findNode(container, id);
  while (!selected.every((id) => contains(parent, id))) parent = parentOf(root, parent.id)!;
  const entries = layoutEntries(root, scroll),
    ancestor = entries.find((e) => e.node.id === parent.id)!;
  const offset = scrollPosition(ancestor.node, scroll[parent.id]);
  const parentTransform = multiply(ancestor.matrix, {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: -offset.x,
    f: -offset.y,
  });
  const local = selected.map((id) => {
    const entry = entries.find((e) => e.node.id === id)!;
    const matrix = multiply(inverse(parentTransform), entry.matrix);
    return { entry, matrix };
  });
  const points = local.flatMap(({ entry, matrix }) =>
    [
      { x: 0, y: 0 },
      { x: entry.node.width, y: 0 },
      { x: 0, y: entry.node.height },
      { x: entry.node.width, y: entry.node.height },
    ].map((p) => transform(matrix, p)),
  );
  const x = Math.min(...points.map((p) => p.x)),
    y = Math.min(...points.map((p) => p.y));
  const width = Math.max(1, Math.max(...points.map((p) => p.x)) - x),
    height = Math.max(1, Math.max(...points.map((p) => p.y)) - y);
  const content = contentBox(ancestor.node);
  const frame = {
    ...createNode("Frame", x - content.x, y - content.y),
    width,
    height,
    backgroundColor: undefined,
    borderRadius: 0,
    overflow: "hidden" as const,
  };
  // Preserve document paint order, independent from the order used as alignment reference.
  const ordered = local.sort((a, b) => entries.indexOf(a.entry) - entries.indexOf(b.entry));
  frame.children = ordered.map(({ entry, matrix }) => {
    const raw = findNode(root, entry.node.id)!;
    const center = transform(matrix, { x: entry.node.width / 2, y: entry.node.height / 2 });
    const patch = boxPatch(
      raw,
      frame,
      {
        x: center.x - x - entry.node.width / 2,
        y: center.y - y - entry.node.height / 2,
        width: entry.node.width,
        height: entry.node.height,
      },
      root.constants,
    );
    let opacity = raw.opacity ?? 1;
    let p = parentOf(root, raw.id);
    while (p && p.id !== parent.id) {
      opacity *= p.opacity ?? 1;
      p = parentOf(root, p.id);
    }
    return {
      ...raw,
      ...patch,
      rotation: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
      opacity,
    };
  });
  const direct = parent.children ?? [];
  const selectedDirect = direct.filter((child) => selected.includes(child.id));
  const insertion = selectedDirect.length
    ? Math.min(...selectedDirect.map((child) => direct.indexOf(child)))
    : direct.length;
  let result = root;
  for (const id of selected) result = removeNode(result, id);
  const remaining = findNode(result, parent.id)!.children ?? [];
  const children = [...remaining];
  children.splice(Math.min(insertion, children.length), 0, frame);
  result = updateNode(result, parent.id, { children });
  return { root: result, frame };
}

export function unframeNodes(root: WidgetNode, ids: string[], scroll: Record<string, Point> = {}) {
  const selected = topSelection(root, ids);
  const targets = new Set(
    selected.filter((id) => {
      const node = findNode(root, id);
      return node?.kind === "Frame" && !node.repeat;
    }),
  );
  if (!targets.size) return undefined;
  const entries = new Map(layoutEntries(root, scroll).map((entry) => [entry.node.id, entry]));
  const replacements = new Map<string, string[]>();
  function visit(parent: WidgetNode): WidgetNode {
    if (!parent.children) return parent;
    return {
      ...parent,
      children: parent.children.flatMap((node) => {
        if (!targets.has(node.id)) return [visit(node)];
        const frameEntry = entries.get(node.id)!;
        const parentInverse = inverse(frameEntry.parentMatrix);
        const children = [...(node.children ?? [])]
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
          .map((child) => {
            const entry = entries.get(child.id)!;
            // World transforms include frame padding, rotation and current scrolling.
            const matrix = multiply(parentInverse, entry.matrix);
            const center = transform(matrix, { x: entry.node.width / 2, y: entry.node.height / 2 });
            const rotation = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
            return {
              ...child,
              ...boxPatch(
                child,
                frameEntry.parent!,
                {
                  x: center.x - entry.node.width / 2,
                  y: center.y - entry.node.height / 2,
                  width: entry.node.width,
                  height: entry.node.height,
                },
                root.constants,
              ),
              rotation: Math.round(rotation * 1e6) / 1e6,
              opacity: (child.opacity ?? 1) * (node.opacity ?? 1),
              // Lift the children as one paint-order block at the removed frame's layer.
              zIndex: node.zIndex ?? 0,
            };
          });
        replacements.set(
          node.id,
          children.map((child) => child.id),
        );
        return children;
      }),
    };
  }
  const result = visit(root);
  return { root: result, selectedIds: selected.flatMap((id) => replacements.get(id) ?? [id]) };
}
