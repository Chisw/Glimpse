import type { BorderRadius, CornerRadii } from "./model";

// Corner order follows CSS / Canvas: top-left, top-right, bottom-right, bottom-left.
export function radiusValues(radius: BorderRadius | undefined, spread = 0): CornerRadii {
  const values =
    typeof radius === "number" || radius === undefined
      ? [radius ?? 0, radius ?? 0, radius ?? 0, radius ?? 0]
      : radius;
  return values.map((value) => Math.max(0, value + spread)) as CornerRadii;
}
export function fittedRadii(
  radius: BorderRadius | undefined,
  width: number,
  height: number,
  spread = 0,
): CornerRadii {
  const values = radiusValues(radius, spread);
  const [tl, tr, br, bl] = values;
  const ratio = Math.min(
    1,
    ...[
      [width, tl + tr],
      [width, bl + br],
      [height, tl + bl],
      [height, tr + br],
    ].map(([size, sum]) => (sum ? Math.max(0, size) / sum : 1)),
  );
  return values.map((value) => value * ratio) as CornerRadii;
}
export function borderRadiusCss(
  radius: BorderRadius | undefined,
  canvasWidth: number,
  width: number,
  height: number,
): string {
  return fittedRadii(radius, width, height)
    .map((value) => `${(value / canvasWidth) * 100}cqw`)
    .join(" ");
}
export function rootRadiusCss(
  radius: BorderRadius | undefined,
  width: number,
  height: number,
): string {
  const values = fittedRadii(radius, width, height);
  return `${values.map((value) => `${(value / width) * 100}%`).join(" ")} / ${values.map((value) => `${(value / height) * 100}%`).join(" ")}`;
}
