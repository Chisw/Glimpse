"use client";
import { useMemo } from "react";
import { Shape } from "react-konva";
import type { ResolvedNode as WidgetNode } from "@/core/template/model";
import { layoutText } from "@/core/template/text-layout";
import { paintText, textPainter } from "@/core/template/text-painter";

export function NodeText({ node, content }: { node: WidgetNode; content: string }) {
  const layout = useMemo(() => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    return layoutText(content, node, textPainter(context, node).measure);
  }, [node, content]);
  if (!layout || !layout.lines.length) return null;
  return (
    <Shape
      x={node.padding ?? 0}
      y={node.padding ?? 0}
      width={layout.width}
      height={layout.height}
      listening={false}
      sceneFunc={(context) => {
        paintText(context._context, node, layout);
      }}
    />
  );
}
