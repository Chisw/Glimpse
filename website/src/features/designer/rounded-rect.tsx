"use client";
import type { ComponentProps } from "react";
import { Shape } from "react-konva";
import { fittedRadii } from "@/core/template/border-radius";
import type { BorderRadius } from "@/core/template/model";

type Props = Omit<ComponentProps<typeof Shape>, "width" | "height" | "sceneFunc"> & {
  width: number;
  height: number;
  radii?: BorderRadius;
};

export function RoundedRect({ width, height, radii, ...props }: Props) {
  // Native roundRect follows CSS corner normalization; Konva.Rect caps each corner at half-size.
  return (
    <Shape
      {...props}
      width={width}
      height={height}
      sceneFunc={(context, shape) => {
        context.beginPath();
        context.roundRect(0, 0, width, height, fittedRadii(radii, width, height));
        context.closePath();
        context.fillStrokeShape(shape);
      }}
    />
  );
}
