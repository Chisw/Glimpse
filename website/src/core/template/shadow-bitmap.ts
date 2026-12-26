import type { ResolvedNode } from "./model";
import { shapePath } from "./shape-path";
import { borderWidth, shadowRgba } from "./styles";

export function shadowBitmap(node: ResolvedNode) {
  const shadow = node.boxShadow;
  if (
    !shadow ||
    shadow.opacity === 0 ||
    (node.kind === "Shape" && node.geometry === "line" && borderWidth(node) === 0)
  )
    return undefined;
  const expandedWidth = node.width + shadow.spread * 2;
  const expandedHeight = node.height + shadow.spread * 2;
  if (expandedWidth <= 0 || expandedHeight <= 0) return undefined;
  const padding = Math.ceil(
    shadow.blur * 2 +
      Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY)) +
      Math.abs(shadow.spread) +
      4,
  );
  const width = node.width + padding * 2;
  const height = node.height + padding * 2;
  const scale = Math.min(1, 2048 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.scale(scale, scale);

  // Cast from outside the bitmap so the source fill does not paint over the node.
  const shift = width + 1000;
  context.shadowColor = shadowRgba(shadow);
  context.shadowBlur = shadow.blur * scale;
  context.shadowOffsetX = (shift + shadow.offsetX) * scale;
  context.shadowOffsetY = shadow.offsetY * scale;
  context.fillStyle = "#000000";
  shapePath(
    context,
    node,
    padding - shadow.spread - shift,
    padding - shadow.spread,
    expandedWidth,
    expandedHeight,
    shadow.spread,
  );
  if (node.kind === "Shape" && node.geometry === "line") {
    const thickness = Math.max(0, borderWidth(node) + shadow.spread * 2);
    context.strokeStyle = "#000000";
    if (thickness > 0) {
      context.lineWidth = thickness;
      context.stroke();
    }
  } else context.fill();

  // Mask only this isolated bitmap; erasing on the stage would damage siblings.
  context.shadowColor = "transparent";
  context.globalCompositeOperation = "destination-out";
  shapePath(context, node, padding, padding, node.width, node.height);
  if (node.kind === "Shape" && node.geometry === "line") {
    context.lineWidth = borderWidth(node);
    if (context.lineWidth > 0) context.stroke();
  } else context.fill();
  return { canvas, padding, width, height };
}
