import { constantPlaceholder, constantReference, constantReferences } from "./constants";
import { findNode, updateNode, type WidgetNode } from "./model";
import {
  boxPatch,
  inverse,
  layoutEntries,
  multiply,
  parentOf,
  scrollPosition,
  topSelection,
  transform,
  type Point,
} from "./layout";

export function nodeFlags(root: WidgetNode, id: string): { locked: boolean; hidden: boolean } {
  const visit = (
    node: WidgetNode,
    locked: boolean,
    hidden: boolean,
  ): { locked: boolean; hidden: boolean } | undefined => {
    locked ||= !!node.locked;
    hidden ||= !!node.hidden;
    if (node.id === id) return { locked, hidden };
    for (const child of node.children ?? []) {
      const result = visit(child, locked, hidden);
      if (result) return result;
    }
  };
  return visit(root, false, false) ?? { locked: false, hidden: false };
}
export const orderedChildren = (node: WidgetNode) =>
  (node.children ?? []).slice().sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

export function reorderLayer(
  root: WidgetNode,
  id: string,
  targetId: string,
  after = false,
): WidgetNode {
  if (id === targetId || nodeFlags(root, id).locked) return root;
  const parent = parentOf(root, id),
    targetParent = parentOf(root, targetId);
  if (!parent || parent.id !== targetParent?.id || nodeFlags(root, parent.id).locked) return root;
  const ordered = orderedChildren(parent),
    moving = ordered.find((node) => node.id === id)!;
  const remaining = ordered.filter((node) => node.id !== id),
    index = remaining.findIndex((node) => node.id === targetId);
  remaining.splice(index + (after ? 1 : 0), 0, moving);
  return updateNode(root, parent.id, {
    children: remaining.map((node, index) => ({ ...node, zIndex: index })),
  });
}
export type NodeClipboard = { root: WidgetNode; ids: string[]; scroll: Record<string, Point> };
export function copyNodes(
  root: WidgetNode,
  ids: string[],
  scroll: Record<string, Point> = {},
): NodeClipboard | undefined {
  const selected = topSelection(root, ids);
  return selected.length
    ? { root: structuredClone(root), ids: selected, scroll: structuredClone(scroll) }
    : undefined;
}
export function pasteNodes(
  root: WidgetNode,
  clipboard: NodeClipboard,
  selectedId: string,
  offset = 16,
  scroll: Record<string, Point> = {},
) {
  const selected = findNode(root, selectedId);
  const target =
    selected?.kind === "Frame" && !clipboard.ids.includes(selected.id)
      ? selected
      : (parentOf(root, selectedId) ?? root);
  if (nodeFlags(root, target.id).locked) return undefined;
  const entries = layoutEntries(root, scroll),
    targetEntry = entries.find((entry) => entry.node.id === target.id)!;
  const position = scrollPosition(targetEntry.node, scroll[target.id]);
  const destination = multiply(targetEntry.matrix, {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: -position.x,
    f: -position.y,
  });
  const sourceEntries = layoutEntries(clipboard.root, clipboard.scroll);
  const constants = { ...root.constants };
  const names = new Map<string, string>();
  for (const [name, constant] of Object.entries(clipboard.root.constants ?? {})) {
    const used = constantReferences(clipboard.root, name).some((reference) =>
      clipboard.ids.some((id) => !!findNode(findNode(clipboard.root, id)!, reference.id)),
    );
    if (!used) continue;
    let next = name;
    if (constants[next] && JSON.stringify(constants[next]) !== JSON.stringify(constant)) {
      let suffix = 1;
      while (constants[`${name}_${suffix}`]) suffix++;
      next = `${name}_${suffix}`;
    }
    names.set(name, next);
    constants[next] = constant;
  }
  const rewrite = (value: unknown): unknown => {
    if (typeof value === "string") {
      const exact = constantReference.exec(value);
      if (exact && names.has(exact[1])) return `$${names.get(exact[1])}`;
      return value.replace(constantPlaceholder, (match, name: string) =>
        names.has(name) ? "${$CONSTS.$" + names.get(name) + "}" : match,
      );
    }
    if (Array.isArray(value)) return value.map(rewrite);
    if (value && typeof value === "object")
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, rewrite(child)]));
    return value;
  };
  const clone = (node: WidgetNode): WidgetNode => ({
    ...(rewrite({ ...node, children: undefined }) as WidgetNode),
    id: crypto.randomUUID(),
    children: node.children?.map(clone),
  });
  const nodes = clipboard.ids
    .slice()
    .sort(
      (a, b) =>
        sourceEntries.findIndex((entry) => entry.node.id === a) -
        sourceEntries.findIndex((entry) => entry.node.id === b),
    )
    .map((id) => {
      const entry = sourceEntries.find((item) => item.node.id === id)!,
        raw = clone(findNode(clipboard.root, id)!);
      const shifted = { ...entry.matrix, e: entry.matrix.e + offset, f: entry.matrix.f + offset };
      const local = multiply(inverse(destination), shifted);
      const center = transform(local, { x: entry.node.width / 2, y: entry.node.height / 2 });
      return {
        ...raw,
        ...boxPatch(
          raw,
          targetEntry.node,
          {
            x: center.x - entry.node.width / 2,
            y: center.y - entry.node.height / 2,
            width: entry.node.width,
            height: entry.node.height,
          },
          constants,
        ),
        rotation: (Math.atan2(local.b, local.a) * 180) / Math.PI,
        locked: false,
        name: `${raw.name} 副本`,
      };
    });
  const children = [...orderedChildren(target), ...nodes].map((node, index) => ({
    ...node,
    zIndex: index,
  }));
  const next = updateNode(root, target.id, { children });
  return { root: { ...next, constants }, ids: nodes.map((node) => node.id) };
}
