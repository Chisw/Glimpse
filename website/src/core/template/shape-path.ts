import { fittedRadii } from "./border-radius";
import type { WidgetNode } from "./model";
export function shapePath(
  context: CanvasRenderingContext2D,
  node: WidgetNode,
  x: number,
  y: number,
  width: number,
  height: number,
  spread = 0,
) {
  context.beginPath();
  if (node.kind === "Shape" && node.geometry === "ellipse")
    context.ellipse(
      x + width / 2,
      y + height / 2,
      Math.max(0, width / 2),
      Math.max(0, height / 2),
      0,
      0,
      Math.PI * 2,
    );
  else if (node.kind === "Shape" && node.geometry === "line") {
    const inset =
      Math.max(
        0,
        Math.min(node.borderWidth ?? 0, Number(node.width) / 2, Number(node.height) / 2),
      ) / 2;
    context.moveTo(x + inset, y + height / 2);
    context.lineTo(x + width - inset, y + height / 2);
  } else
    context.roundRect(
      x,
      y,
      width,
      height,
      fittedRadii(node.borderRadius, width, height, spread),
    );
}
