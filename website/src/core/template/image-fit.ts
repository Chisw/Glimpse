import type { WidgetNode } from "./model";

export function imageFit(
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  mode: WidgetNode["objectFit"] = "cover",
) {
  let scale =
    mode === "cover"
      ? Math.max(width / sourceWidth, height / sourceHeight)
      : Math.min(width / sourceWidth, height / sourceHeight);
  if (mode === "scale-down") scale = Math.min(1, scale);
  if (mode === "none") scale = 1;
  const fittedWidth = mode === "fill" ? width : sourceWidth * scale;
  const fittedHeight = mode === "fill" ? height : sourceHeight * scale;
  return {
    x: (width - fittedWidth) / 2,
    y: (height - fittedHeight) / 2,
    width: fittedWidth,
    height: fittedHeight,
  };
}
