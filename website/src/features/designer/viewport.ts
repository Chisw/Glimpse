import type { Point } from "@/core/template/layout";
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 2.5;
export type Viewport = { zoom: number; viewPan: Point };
export function clampZoom(zoom: number) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}
// Anchor coordinates are relative to the viewport center, not the artboard's top-left.
export function zoomAt(view: Viewport, anchor: Point, zoom: number): Viewport {
  const next = clampZoom(zoom),
    ratio = next / view.zoom;
  return {
    zoom: next,
    viewPan: {
      x: anchor.x - (anchor.x - view.viewPan.x) * ratio,
      y: anchor.y - (anchor.y - view.viewPan.y) * ratio,
    },
  };
}
export function fittedViewport(
  width: number,
  height: number,
  artboardWidth: number,
  artboardHeight: number,
): Viewport {
  return {
    zoom: clampZoom(
      Math.min(Math.max(1, width - 96) / artboardWidth, Math.max(1, height - 96) / artboardHeight),
    ),
    viewPan: { x: 0, y: 0 },
  };
}
