"use client";
import { useMemo } from "react";
import { Shape } from "react-konva";
import type { ResolvedNode as WidgetNode } from "@/core/template/model";
import { shadowBitmap } from "@/core/template/shadow-bitmap";
import { RoundedRect } from "./rounded-rect";
import { fittedRadii } from "@/core/template/border-radius";
import { borderDash, borderWidth } from "@/core/template/styles";

export function NodeShadow({ node }: { node: WidgetNode }) {
  const bitmap = useMemo(() => {
    return shadowBitmap(node);
  }, [
    node.width,
    node.height,
    node.borderRadius,
    node.geometry,
    node.kind,
    node.borderWidth,
    node.borderStyle,
    node.boxShadow,
  ]);

  if (!bitmap) return null;
  return (
    <Shape
      width={node.width}
      height={node.height}
      listening={false}
      sceneFunc={(context) => {
        context.drawImage(
          bitmap.canvas,
          -bitmap.padding,
          -bitmap.padding,
          bitmap.width,
          bitmap.height,
        );
      }}
    />
  );
}

export function NodeBorder({ node }: { node: WidgetNode }) {
  const width = borderWidth(node);
  if (width <= 0) return null;
  return (
    <RoundedRect
      x={width / 2}
      y={width / 2}
      width={Math.max(0, node.width - width)}
      height={Math.max(0, node.height - width)}
      radii={fittedRadii(
        node.borderRadius,
        Math.max(0, node.width - width),
        Math.max(0, node.height - width),
        -width / 2,
      )}
      stroke={node.borderColor ?? "#8c79b4"}
      strokeWidth={width}
      dash={borderDash(node.borderStyle, width)}
      lineCap={node.borderStyle === "dotted" ? "round" : "butt"}
      listening={false}
    />
  );
}
