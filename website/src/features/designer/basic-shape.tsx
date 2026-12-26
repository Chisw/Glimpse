"use client";
import { Shape } from "react-konva";
import type { ResolvedNode as WidgetNode } from "@/core/template/model";
import { borderDash, borderWidth } from "@/core/template/styles";
import { shapePath } from "@/core/template/shape-path";
export function BasicShape({ node }: { node: WidgetNode }) {
  const width = borderWidth(node);
  const line = node.geometry === "line";
  return (
    <Shape
      width={node.width}
      height={node.height}
      fill={line ? undefined : node.backgroundColor}
      stroke={node.borderColor}
      strokeWidth={width}
      strokeEnabled={width > 0}
      dash={borderDash(node.borderStyle, width)}
      lineCap={node.borderStyle === "dotted" ? "round" : "butt"}
      hitStrokeWidth={Math.max(12, width)}
      sceneFunc={(context, shape) => {
        const inset = line ? 0 : width / 2;
        shapePath(
          context._context,
          node,
          inset,
          inset,
          node.width - inset * 2,
          node.height - inset * 2,
          -inset,
        );
        context.fillStrokeShape(shape);
      }}
    />
  );
}
