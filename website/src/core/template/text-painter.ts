import { fontFamilyToCss } from "./fonts";
import { graphemes, type layoutText } from "./text-layout";
import { truncatesText } from "./node-types";
import type { WidgetNode } from "./model";

/** Prefer the browser's shaping engine; fall back only for missing spacing APIs. */
export function textPainter(context: CanvasRenderingContext2D, node: WidgetNode) {
  const fontSize = node.fontSize ?? 14;
  context.font = `${node.fontStyle ?? "normal"} ${node.fontWeight === "bold" ? "bold" : "normal"} ${fontSize}px ${fontFamilyToCss(node.fontFamily)}`;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  const letter = node.letterSpacing ?? 0;
  const word = node.wordSpacing ?? 0;
  const nativeLetter = Reflect.has(context, "letterSpacing");
  const nativeWord = Reflect.has(context, "wordSpacing");
  if (nativeLetter) context.letterSpacing = `${letter}px`;
  if (nativeWord) context.wordSpacing = `${word}px`;
  const manualLetter = !nativeLetter && letter !== 0;
  const manualWord = !nativeWord && word !== 0;

  function measure(text: string): number {
    if (!manualLetter && !manualWord) return context.measureText(text).width;
    if (manualLetter) {
      const parts = graphemes(text);
      return (
        parts.reduce(
          (width, part) =>
            width + context.measureText(part).width + (manualWord && part === " " ? word : 0),
          0,
        ) +
        Math.max(0, parts.length - 1) * letter
      );
    }
    return context.measureText(text).width + (text.match(/ /g)?.length ?? 0) * word;
  }
  function draw(text: string, x: number, baseline: number) {
    if (!manualLetter && !manualWord) {
      context.fillText(text, x, baseline);
      return;
    }
    let cursor = x;
    const parts = manualLetter ? graphemes(text) : text.split(/( +)/).filter(Boolean);
    for (let index = 0; index < parts.length; index++) {
      const part = parts[index];
      context.fillText(part, cursor, baseline);
      cursor +=
        context.measureText(part).width + (manualWord ? (part.match(/ /g)?.length ?? 0) * word : 0);
      if (manualLetter && index < parts.length - 1) cursor += letter;
    }
  }
  const metrics = context.measureText("Mg国");
  const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.8;
  const descent = metrics.actualBoundingBoxDescent || fontSize * 0.2;
  return { measure, draw, ascent, descent };
}

export function paintText(
  native: CanvasRenderingContext2D,
  node: WidgetNode,
  layout: ReturnType<typeof layoutText>,
) {
  native.save();
  if (truncatesText(node)) {
    native.beginPath();
    native.rect(0, 0, layout.width, layout.height);
    native.clip();
  }
  native.fillStyle = node.color ?? "#302d39";
  native.strokeStyle = node.color ?? "#302d39";
  native.lineWidth = Math.max(0.75, (node.fontSize ?? 14) / 16);
  const painter = textPainter(native, node);
  for (const line of layout.lines) {
    const baseline =
      line.y + (layout.lineHeight - painter.ascent - painter.descent) / 2 + painter.ascent;
    painter.draw(line.text, line.x, baseline);
    if (!line.text) continue;
    for (const decoration of (node.textDecoration ?? "none").split(" ")) {
      if (decoration !== "underline" && decoration !== "line-through") continue;
      const y =
        decoration === "underline"
          ? baseline + Math.max(1, painter.descent / 2)
          : baseline - painter.ascent * 0.38;
      native.beginPath();
      native.moveTo(line.x, y);
      native.lineTo(line.x + line.width, y);
      native.stroke();
    }
  }
  native.restore();
}
