import { nodePresets } from "@/core/template/node-presets";
import type { Kind, WidgetNode } from "@/core/template/model";
export const registry: Record<Kind, { label: string; icon: string; hint: string }> = {
  Panel: { label: "画板", icon: "artboard-line", hint: "模板根容器" },
  Text: { label: "文本", icon: "text", hint: "文字与字段绑定" },
  Svg: { label: "SVG", icon: "code-s-slash-line", hint: "可换色矢量图标" },
  Img: { label: "图片", icon: "image-line", hint: "图片资源" },
  Frame: { label: "框架", icon: "layout-2-line", hint: "嵌套节点" },
  Control: { label: "控件", icon: "cursor-line", hint: "按钮与进度" },
  Shape: { label: "形状", icon: "shape-line", hint: "矩形、椭圆、直线" },
};

export function nodeInfo(node: WidgetNode) {
  const preset = nodePresets.find(
    (item) =>
      item.kind === node.kind &&
      (!item.variant?.geometry || item.variant.geometry === (node.geometry ?? "rectangle")) &&
      (!item.variant?.type || item.variant.type === (node.type ?? "button")) &&
      (!item.variant?.shape || item.variant.shape === (node.shape ?? "bar")),
  );
  return { ...registry[node.kind], ...(preset ? { label: preset.label, icon: preset.icon } : {}) };
}
