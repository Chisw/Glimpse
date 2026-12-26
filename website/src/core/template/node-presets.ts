import { createNode, type Kind, type WidgetNode } from "./model";

type Preset = {
  id: string;
  label: string;
  icon: string;
  kind: Kind;
  variant?: Pick<Partial<WidgetNode>, "type" | "shape" | "geometry">;
};
export const presetGroups = [
  {
    label: "元素",
    items: [
      { id: "text", label: "文本", icon: "text", kind: "Text" },
      { id: "image", label: "图片", icon: "image-line", kind: "Img" },
      { id: "svg", label: "SVG", icon: "code-s-slash-line", kind: "Svg" },
    ],
  },
  {
    label: "形状",
    items: [
      {
        id: "line",
        label: "直线",
        icon: "subtract-line",
        kind: "Shape",
        variant: { geometry: "line" },
      },
      {
        id: "ellipse",
        label: "椭圆",
        icon: "checkbox-blank-circle-line",
        kind: "Shape",
        variant: { geometry: "ellipse" },
      },
      {
        id: "rectangle",
        label: "矩形",
        icon: "checkbox-blank-line",
        kind: "Shape",
        variant: { geometry: "rectangle" },
      },
    ],
  },
  {
    label: "控件",
    items: [
      {
        id: "button",
        label: "按钮",
        icon: "cursor-hand",
        kind: "Control",
        variant: { type: "button" },
      },
      {
        id: "progress-bar",
        label: "进度条",
        icon: "separator",
        kind: "Control",
        variant: { type: "progress", shape: "bar" },
      },
      {
        id: "progress-ring",
        label: "进度环",
        icon: "progress-3-line",
        kind: "Control",
        variant: { type: "progress", shape: "circle" },
      },
    ],
  },
  { label: "容器", items: [{ id: "frame", label: "框架", icon: "layout-2-line", kind: "Frame" }] },
] as const satisfies readonly { label: string; items: readonly Preset[] }[];
export type NodePresetId = (typeof presetGroups)[number]["items"][number]["id"];
export const nodePresets: readonly Preset[] = presetGroups.flatMap(
  (category) => [...category.items] as Preset[],
);
export function findPreset(id: string): Preset | undefined {
  return nodePresets.find((item) => item.id === id);
}
export function createPresetNode(id: NodePresetId, x = 20, y = 20): WidgetNode {
  const preset = findPreset(id);
  if (!preset) throw new Error("不支持的节点预设");
  return { ...createNode(preset.kind, x, y, preset.variant), name: preset.label };
}
