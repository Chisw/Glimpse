import type { WidgetNode } from "./model";

export function isProgressNode(node: WidgetNode): boolean {
  return node.kind === "Control" && node.type === "progress";
}

export function hasTextContent(node: WidgetNode): boolean {
  return node.kind === "Text" || (node.kind === "Control" && !isProgressNode(node));
}

const nodeTypeNames = {
  Panel: "画板",
  Text: "文本",
  Img: "图片",
  Svg: "SVG",
  Frame: "框架",
  Control: "按钮",
  Shape: "矩形",
} satisfies Record<WidgetNode["kind"], string>;

export function defaultNodeName(node: Pick<WidgetNode, "kind" | "type" | "shape" | "geometry">) {
  if (node.kind === "Control" && node.type === "progress")
    return node.shape === "circle" ? "进度环" : "进度条";
  if (node.kind === "Shape") {
    if (node.geometry === "line") return "直线";
    if (node.geometry === "ellipse") return "椭圆";
  }
  return nodeTypeNames[node.kind];
}

export function wrapsText(node: Pick<WidgetNode, "whiteSpace" | "textWrap">): boolean {
  return node.textWrap ?? (node.whiteSpace !== "nowrap" && node.whiteSpace !== "pre");
}

export function truncatesText(node: Pick<WidgetNode, "overflow">): boolean {
  return node.overflow !== "none";
}
