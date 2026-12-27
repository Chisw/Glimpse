import { findNode, type Length, type ResolvedNode, type WidgetNode } from "./model";
import { paddingValues, type NodePadding } from "./padding";
import { round2 } from "./numeric";
import { resolveNodeConstants, type Constants } from "./constants";
export type Box = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export const isContainer = (node: WidgetNode) => node.kind === "Panel" || node.kind === "Frame";
export const clipsChildren = (node: WidgetNode) =>
  node.kind === "Panel" || node.overflow !== "visible";
export const canScrollContainer = (node: WidgetNode) =>
  isContainer(node) && (node.overflow === "auto" || node.overflow === "scroll");

// Children use the padded content frame; resolved coordinates remain in the parent border frame.
export function contentBox(node: { width: number; height: number } & NodePadding) {
  const { top, right, bottom, left } = paddingValues(node);
  return {
    x: left,
    y: top,
    width: Math.max(0.001, node.width - left - right),
    height: Math.max(0.001, node.height - top - bottom),
  };
}
export function pixels(value: Length | undefined, reference: number, fallback = 0): number {
  if (value === undefined) return fallback;
  return typeof value === "number"
    ? value
    : parseFloat(value) * (value.endsWith("%") ? reference / 100 : 1);
}
export function inUnit(value: number, original: Length | undefined, reference: number): Length {
  const rounded = (n: number) => Math.round(n * 1e6) / 1e6;
  if (typeof original === "string" && original.endsWith("%"))
    return `${rounded((value / reference) * 100)}%`;
  if (typeof original === "string" && original.endsWith("px")) return `${rounded(value)}px`;
  return rounded(value);
}
// Parent dimensions are resolved first and never depend on descendant content.
export function resolveLayout(
  node: WidgetNode,
  parentWidth = 360,
  parentHeight = 270,
  root = true,
  constants: Constants = node.constants ?? {},
): ResolvedNode {
  node = resolveNodeConstants(node, constants);
  const width = Math.max(0.001, pixels(node.width, parentWidth));
  const height = Math.max(0.001, pixels(node.height, parentHeight));
  const positioned = node.positionMode === "position";
  const x = root
    ? 0
    : positioned && node.left !== undefined
      ? pixels(node.left, parentWidth)
      : positioned && node.right !== undefined
        ? parentWidth - pixels(node.right, parentWidth) - width
        : node.x;
  const y = root
    ? 0
    : positioned && node.top !== undefined
      ? pixels(node.top, parentHeight)
      : positioned && node.bottom !== undefined
        ? parentHeight - pixels(node.bottom, parentHeight) - height
        : node.y;
  const content = contentBox({ ...node, width, height });
  return {
    ...node,
    x,
    y,
    width,
    height,
    children: node.children?.map((child) => {
      const resolved = resolveLayout(child, content.width, content.height, false, constants);
      return { ...resolved, x: resolved.x + content.x, y: resolved.y + content.y };
    }),
  };
}
export function parentOf(root: WidgetNode, id: string): WidgetNode | undefined {
  for (const child of root.children ?? []) {
    if (child.id === id) return root;
    const parent = parentOf(child, id);
    if (parent) return parent;
  }
}
export function boxPatch(
  node: WidgetNode,
  parent: { width: number; height: number } & NodePadding,
  box: Box,
  constants: Constants = {},
): Partial<WidgetNode> {
  const resolved = resolveNodeConstants(node, constants);
  const positioned = node.positionMode === "position";
  const content = contentBox(parent);
  const local = { ...box, x: box.x - content.x, y: box.y - content.y };
  const preserve = (
    value: number,
    original: Length | undefined,
    current: Length | undefined,
    reference: number,
  ): Length =>
    typeof original === "string" &&
    original.startsWith("$") &&
    Math.abs(value - pixels(current, reference)) < 0.00001
      ? original
      : inUnit(value, original, reference);
  const patch: Partial<WidgetNode> = {
    width: preserve(local.width, node.width, resolved.width, content.width),
    height: preserve(local.height, node.height, resolved.height, content.height),
  };
  if (positioned && node.left !== undefined)
    patch.left = preserve(local.x, node.left, resolved.left, content.width);
  else if (positioned && node.right !== undefined)
    patch.right = preserve(
      content.width - local.x - local.width,
      node.right,
      resolved.right,
      content.width,
    );
  else patch.x = local.x;
  if (positioned && node.top !== undefined)
    patch.top = preserve(local.y, node.top, resolved.top, content.height);
  else if (positioned && node.bottom !== undefined)
    patch.bottom = preserve(
      content.height - local.y - local.height,
      node.bottom,
      resolved.bottom,
      content.height,
    );
  else patch.y = local.y;
  // Keep the opposite anchor coherent if both are explicitly configured.
  if (positioned && node.left !== undefined && node.right !== undefined)
    patch.right = preserve(
      content.width - local.x - local.width,
      node.right,
      resolved.right,
      content.width,
    );
  if (positioned && node.top !== undefined && node.bottom !== undefined)
    patch.bottom = preserve(
      content.height - local.y - local.height,
      node.bottom,
      resolved.bottom,
      content.height,
    );
  return patch;
}
export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };
const identity: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
export function multiply(p: Matrix, q: Matrix): Matrix {
  return {
    a: p.a * q.a + p.c * q.b,
    b: p.b * q.a + p.d * q.b,
    c: p.a * q.c + p.c * q.d,
    d: p.b * q.c + p.d * q.d,
    e: p.a * q.e + p.c * q.f + p.e,
    f: p.b * q.e + p.d * q.f + p.f,
  };
}
export function transform(m: Matrix, p: Point): Point {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}
export function inverse(m: Matrix): Matrix {
  const det = m.a * m.d - m.b * m.c;
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}
export type LayoutEntry = {
  node: ResolvedNode;
  parent?: ResolvedNode;
  matrix: Matrix;
  parentMatrix: Matrix;
  bounds: Box;
};
function nodeMatrix(node: ResolvedNode, parentMatrix: Matrix): Matrix {
  const angle = ((node.rotation ?? 0) * Math.PI) / 180;
  const a = Math.cos(angle);
  const b = Math.sin(angle);
  return multiply(parentMatrix, {
    a,
    b,
    c: -b,
    d: a,
    e: node.x + node.width / 2 - (a * node.width) / 2 + (b * node.height) / 2,
    f: node.y + node.height / 2 - (b * node.width) / 2 - (a * node.height) / 2,
  });
}

export function layoutEntries(
  root: WidgetNode,
  scroll: Record<string, Point> = {},
  resolved = resolveLayout(root),
): LayoutEntry[] {
  const entries: LayoutEntry[] = [];
  function visit(node: ResolvedNode, parentMatrix: Matrix, parent?: ResolvedNode) {
    const matrix = nodeMatrix(node, parentMatrix);
    const corners = [
      { x: 0, y: 0 },
      { x: node.width, y: 0 },
      { x: node.width, y: node.height },
      { x: 0, y: node.height },
    ].map((p) => transform(matrix, p));
    const x = Math.min(...corners.map((p) => p.x)),
      y = Math.min(...corners.map((p) => p.y));
    entries.push({
      node,
      parent,
      matrix,
      parentMatrix,
      bounds: {
        x,
        y,
        width: Math.max(...corners.map((p) => p.x)) - x,
        height: Math.max(...corners.map((p) => p.y)) - y,
      },
    });
    const offset = scrollPosition(node, scroll[node.id]);
    const childMatrix = multiply(matrix, { ...identity, e: -offset.x, f: -offset.y });
    node.children
      ?.slice()
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
      .forEach((child) => visit(child, childMatrix, node));
  }
  visit(resolved, identity);
  return entries;
}
export function topSelection(root: WidgetNode, ids: string[]): string[] {
  const valid = [...new Set(ids)].filter((id) => id !== root.id && !!findNode(root, id));
  return valid.filter((id) => {
    let p = parentOf(root, id);
    while (p) {
      if (valid.includes(p.id)) return false;
      p = parentOf(root, p.id);
    }
    return true;
  });
}
export function contentExtent(node: ResolvedNode) {
  const { right, bottom } = paddingValues(node);
  let width = node.width,
    height = node.height;
  function visit(child: ResolvedNode, parentMatrix: Matrix) {
    if (child.hidden) return;
    const matrix = nodeMatrix(child, parentMatrix);
    for (const corner of rectanglePoints({
      x: 0,
      y: 0,
      width: child.width,
      height: child.height,
    })) {
      const point = transform(matrix, corner);
      width = Math.max(width, point.x + right);
      height = Math.max(height, point.y + bottom);
    }
    // Visible descendants can extend the nearest scrollable ancestor's content.
    if (!clipsChildren(child)) {
      for (const descendant of child.children ?? []) visit(descendant, matrix);
    }
  }
  for (const child of node.children ?? []) visit(child, identity);
  return { width, height };
}
export function scrollPosition(node: ResolvedNode, stored: Point = { x: 0, y: 0 }): Point {
  if (!canScrollContainer(node)) return { x: 0, y: 0 };
  const extent = contentExtent(node);
  return {
    x: Math.max(0, Math.min(extent.width - node.width, stored.x)),
    y: Math.max(0, Math.min(extent.height - node.height, stored.y)),
  };
}
export function movePatch(
  root: WidgetNode,
  id: string,
  delta: Point,
  scroll: Record<string, Point> = {},
) {
  const entry = layoutEntries(root, scroll).find((e) => e.node.id === id);
  const raw = findNode(root, id);
  if (!entry?.parent || !raw) return {};
  const local = transform(inverse(entry.parentMatrix), delta),
    origin = transform(inverse(entry.parentMatrix), { x: 0, y: 0 });
  return boxPatch(
    raw,
    entry.parent,
    {
      ...entry.node,
      x: entry.node.x + local.x - origin.x,
      y: entry.node.y + local.y - origin.y,
    },
    root.constants,
  );
}

export function canNudgeSelection(root: WidgetNode, ids: string[]): boolean {
  const selected = topSelection(root, ids);
  return (
    selected.length > 0 &&
    selected.every((id) => {
      const node = resolveNodeConstants(findNode(root, id)!, root.constants);
      let ancestor: WidgetNode | undefined = node;
      while (ancestor) {
        if (ancestor.locked) return false;
        ancestor = parentOf(root, ancestor.id);
      }
      return (
        node.positionMode !== "position" ||
        ![node.left ?? node.right, node.top ?? node.bottom].some(
          (value) => typeof value === "string" && value.endsWith("%"),
        )
      );
    })
  );
}

export type MarqueeMode = "contain" | "intersect";
export type Marquee = Box & { mode: MarqueeMode };
export function marqueeBounds(start: Point, end: Point): Marquee {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
    mode: end.x < start.x ? "intersect" : "contain",
  };
}
function rectanglePoints(box: Box): Point[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ];
}
function entryPoints(entry: LayoutEntry): Point[] {
  return rectanglePoints({ x: 0, y: 0, width: entry.node.width, height: entry.node.height }).map(
    (point) => transform(entry.matrix, point),
  );
}
// Clip against each rotated viewport so crossing selection cannot hit hidden content.
function clipPolygon(subject: Point[], clip: Point[]): Point[] {
  let output = subject;
  for (let i = 0; i < clip.length && output.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length],
      input = output;
    output = [];
    const distance = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    let previous = input[input.length - 1],
      previousDistance = distance(previous);
    for (const current of input) {
      const currentDistance = distance(current),
        previousInside = previousDistance >= -1e-7,
        currentInside = currentDistance >= -1e-7;
      if (previousInside !== currentInside) {
        const fraction = previousDistance / (previousDistance - currentDistance);
        output.push({
          x: previous.x + (current.x - previous.x) * fraction,
          y: previous.y + (current.y - previous.y) * fraction,
        });
      }
      if (currentInside) output.push(current);
      previous = current;
      previousDistance = currentDistance;
    }
  }
  return output;
}
export function marqueeSelection(
  root: WidgetNode,
  box: Box,
  scroll: Record<string, Point> = {},
  mode: MarqueeMode = "contain",
  resolved?: ResolvedNode,
): string[] {
  const entries = layoutEntries(root, scroll, resolved),
    byId = new Map(entries.map((entry) => [entry.node.id, entry]));
  return topSelection(
    root,
    entries
      .filter((entry) => {
        if (entry.node.kind === "Panel" || entry.node.hidden || entry.node.locked) return false;
        let ancestor = entry.parent;
        while (ancestor) {
          if (ancestor.hidden || ancestor.locked) return false;
          ancestor = byId.get(ancestor.id)?.parent;
        }
        const polygon = entryPoints(entry);
        if (
          mode === "contain" &&
          !polygon.every(
            (point) =>
              point.x >= box.x - 1e-7 &&
              point.y >= box.y - 1e-7 &&
              point.x <= box.x + box.width + 1e-7 &&
              point.y <= box.y + box.height + 1e-7,
          )
        )
          return false;
        let visible = polygon,
          parent = entry.parent;
        while (parent && visible.length) {
          const ancestor = byId.get(parent.id)!;
          if (clipsChildren(ancestor.node)) visible = clipPolygon(visible, entryPoints(ancestor));
          parent = ancestor.parent;
        }
        return (
          visible.length > 0 &&
          (mode === "contain" || clipPolygon(visible, rectanglePoints(box)).length > 0)
        );
      })
      .map((entry) => entry.node.id),
  );
}

export function positionModePatch(
  root: WidgetNode,
  id: string,
  mode: "coord" | "position",
): Partial<WidgetNode> {
  const entry = layoutEntries(root).find((item) => item.node.id === id);
  if (!entry?.parent) return {};
  const content = contentBox(entry.parent);
  const x = round2(entry.node.x - content.x),
    y = round2(entry.node.y - content.y);
  return {
    positionMode: mode,
    x,
    y,
    left: mode === "position" ? x : undefined,
    top: mode === "position" ? y : undefined,
    right: undefined,
    bottom: undefined,
  };
}
