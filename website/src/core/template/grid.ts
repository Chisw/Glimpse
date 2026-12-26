import type { WidgetNode } from "./model";
export const GRID_UNIT = 90;
export function panelGrid(root: WidgetNode) {
  return {
    columns: root.columns ?? Math.max(1, Math.round(Number(root.width) / GRID_UNIT)),
    rows: root.rows ?? Math.max(1, Math.round(Number(root.height) / GRID_UNIT)),
  };
}
export function panelGridPatch(root: WidgetNode, axis: "columns" | "rows", value: number) {
  const grid = { ...panelGrid(root), [axis]: Math.max(1, Math.min(12, Math.round(value))) };
  return { ...grid, width: grid.columns * GRID_UNIT, height: grid.rows * GRID_UNIT, rotation: 0 };
}
