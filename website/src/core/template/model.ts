import {
  comparisonOperators,
  isFieldValue,
  validFieldPath,
  type FieldFallbacks,
  type VisibilityCondition,
} from "./field-rules";
import { dateFormats, formatDateValue, validTimeZone, type DateDisplay } from "./date-format";
import { validateRequest } from "./request-action";
import { validateSvg, defaultSvg, type SvgData } from "./svg";
import {
  constantExpression,
  resolveNodeConstants,
  validateConstants,
  type Constants,
} from "./constants";
import { isColorValue } from "./colors";
import { normalizeFontFamily } from "./fonts";
import { defaultNodeName, hasTextContent } from "./node-types";
import { defaultBorderWidth } from "./styles";
import type { FrameRepeat } from "./repeat";
export const kinds = ["Text", "Img", "Svg", "Frame", "Control", "Shape"] as const;
export type Kind = "Panel" | (typeof kinds)[number];
export type Data = Record<string, unknown>;
export type Action =
  | {
      type: "request";
      url: string;
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      headers: Record<string, string>;
      body?: unknown;
    }
  | { type: "query"; queries: string[] }
  | { type: "url"; url: string }
  | { type: "refresh" };
export type BoxShadow = {
  offsetX: number;
  offsetY: number;
  blur: number;
  spread: number;
  color: string;
  opacity: number;
};
export type CornerRadii = [number, number, number, number];
export type BorderRadius = number | CornerRadii;
export type Length = number | `${number}%` | `${number}px` | `$${string}`;
export type WidgetNode = {
  id: string;
  kind: Kind;
  name: string;
  columns?: number;
  rows?: number;
  x: number;
  y: number;
  position?: "absolute";
  positionMode?: "coord" | "position";
  top?: Length;
  right?: Length;
  bottom?: Length;
  left?: Length;
  width: Length;
  height: Length;
  rotation?: number;
  opacity?: number;
  backgroundColor?: string;
  borderRadius?: BorderRadius;
  borderWidth?: number;
  borderStyle?: "solid" | "dashed" | "dotted";
  borderColor?: string;
  boxShadow?: BoxShadow;
  padding?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  zIndex?: number;
  locked?: boolean;
  hidden?: boolean;
  maxLines?: number;
  dateDisplay?: DateDisplay;
  content?: string;
  parseTextTemplate?: boolean;
  textTemplate?: string;
  textMode?: "fixed" | "dynamic";
  visibilityCondition?: VisibilityCondition;
  binding?: string;
  color?: string;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  wordSpacing?: number;
  textIndent?: number;
  textDecoration?: "none" | "underline" | "line-through" | "underline line-through";
  whiteSpace?: "normal" | "nowrap" | "pre" | "pre-wrap" | "pre-line";
  textWrap?: boolean;
  wordBreak?: "normal" | "break-all" | "keep-all";
  fontFamily?: string[];
  fontStyle?: string;
  fontWeight?: string;
  textAlign?: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
  maxWidth?: number;
  maxHeight?: number;
  overflow?: "auto" | "scroll" | "hidden" | "visible" | "truncate" | "none";
  src?: string;
  svg?: SvgData;
  objectFit?: "cover" | "contain" | "fill" | "none" | "scale-down";
  constants?: Constants;
  geometry?: "rectangle" | "ellipse" | "line";
  shape?: "bar" | "circle";
  value?: number;
  max?: number;
  type?: "button" | "progress";
  action?: Action;
  repeat?: FrameRepeat;
  children?: WidgetNode[];
};
export type ResolvedNode = Omit<WidgetNode, "width" | "height" | "children"> & {
  width: number;
  height: number;
  children?: ResolvedNode[];
};
export type Template = {
  schemaVersion: 1;
  fields?: Data;
  fieldFallbacks?: FieldFallbacks;
  id: string;
  name: string;
  root: WidgetNode & { width: number; height: number };
};
export function resolvePath(data: Data, path: string, fallbacks?: FieldFallbacks): unknown {
  const value = path.split(".").reduce<unknown>((value, key) => {
    if (["__proto__", "constructor", "prototype"].includes(key)) return undefined;
    return value !== null && typeof value === "object" && Object.hasOwn(value, key)
      ? (value as Record<string, unknown>)[key]
      : undefined;
  }, data);
  return value ?? (fallbacks && Object.hasOwn(fallbacks, path) ? fallbacks[path] : value);
}

export function textMode(node: WidgetNode): "fixed" | "dynamic" {
  return node.textMode ?? (node.binding || node.parseTextTemplate ? "dynamic" : "fixed");
}

export function textTemplateEnabled(node: WidgetNode): boolean {
  return (
    node.kind === "Text" &&
    textMode(node) === "dynamic" &&
    node.parseTextTemplate === true &&
    (node.textMode === "dynamic" || !node.binding)
  );
}

export function nodeContent(
  node: WidgetNode,
  data: Data,
  constants: Constants = {},
  fallbacks?: FieldFallbacks,
): string {
  const fixedText = node.kind === "Text" && textMode(node) === "fixed";
  const parseTemplate = textTemplateEnabled(node);
  const binding = fixedText || parseTemplate ? undefined : node.binding;
  let value = binding
    ? resolvePath(data, binding, fallbacks)
    : parseTemplate
      ? (node.textTemplate ?? node.content)
      : node.kind === "Text" && node.textMode === "dynamic"
        ? undefined
        : node.content;
  if (parseTemplate && typeof value === "string") {
    value = value.replace(/\$\{([^{}]+)\}/g, (placeholder, expression: string) => {
      const path = expression.trim();
      const constant = constantExpression.exec(path);
      const field = constant
        ? Object.hasOwn(constants, constant[1])
          ? constants[constant[1]].value
          : undefined
        : resolvePath(data, path, fallbacks);
      return isFieldValue(field) ? String(field) : placeholder;
    });
  }
  if (node.dateDisplay && value !== undefined && value !== null)
    return formatDateValue(value, node.dateDisplay);
  return value === undefined || value === null
    ? binding
      ? `{{${binding}}}`
      : ""
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);
}
export function findNode(node: WidgetNode, id: string): WidgetNode | undefined {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
}
export function updateNode(node: WidgetNode, id: string, patch: Partial<WidgetNode>): WidgetNode {
  return node.id === id
    ? { ...node, ...patch }
    : { ...node, children: node.children?.map((child) => updateNode(child, id, patch)) };
}
export function removeNode(node: WidgetNode, id: string): WidgetNode {
  return {
    ...node,
    children: node.children
      ?.filter((child) => child.id !== id)
      .map((child) => removeNode(child, id)),
  };
}
export function createNode(
  kind: Kind,
  x = 20,
  y = 20,
  variant: Pick<Partial<WidgetNode>, "type" | "shape" | "geometry"> = {},
): WidgetNode {
  const node: WidgetNode = {
    id: `${kind.toLowerCase()}-${crypto.randomUUID()}`,
    kind,
    name: defaultNodeName({ kind, ...variant }),
    x,
    y,
    width: 150,
    height: 42,
    opacity: 1,
    borderRadius: 0,
    position: "absolute",
    positionMode: "coord",
  };
  if (kind === "Text")
    Object.assign(node, {
      content: "一点新的发现",
      fontSize: 20,
      color: "#29263d",
      fontFamily: ["sans-serif"],
    });
  if (kind === "Img")
    Object.assign(node, { width: 100, height: 90, src: "/logo.png", borderRadius: 12 });
  if (kind === "Svg")
    Object.assign(node, {
      width: 48,
      height: 48,
      color: "#7863b2",
      svg: structuredClone(defaultSvg),
    });
  if (kind === "Frame")
    Object.assign(node, {
      width: 180,
      height: 110,
      backgroundColor: "#e9e5f0",
      children: [],
      overflow: "hidden",
      borderRadius: 12,
    });
  if (kind === "Control" && variant.type !== "progress")
    Object.assign(node, {
      type: "button",
      textAlign: "center",
      verticalAlign: "middle",
      content: "发现下一个 →",
      fontSize: 14,
      color: "#ffffff",
      backgroundColor: "#7863b2",
      borderRadius: 12,
      action: { type: "query", queries: ["quote"] },
    });
  if (kind === "Shape")
    Object.assign(node, {
      width: variant.geometry === "ellipse" ? 100 : 120,
      height: variant.geometry === "line" ? 8 : 100,
      geometry: variant.geometry ?? "rectangle",
      backgroundColor: "#c5b3df",
      borderColor: "#7863b2",
      // A line is drawn entirely with its stroke.
      ...(variant.geometry === "line" ? { borderWidth: defaultBorderWidth } : {}),
    });
  if (kind === "Control" && variant.type === "progress")
    Object.assign(node, {
      type: "progress",
      width: variant.shape === "circle" ? 80 : 180,
      height: variant.shape === "circle" ? 80 : 12,
      shape: variant.shape ?? "bar",
      value: 65,
      max: 100,
      color: "#8c79b4",
      backgroundColor: "#e9e3f2",
      borderRadius: 8,
    });
  return node;
}
// Import is a trust boundary: limit tree depth and size before recursive rendering.
export function parseTemplate(input: unknown): Template {
  if (!input || typeof input !== "object") throw new Error("模板必须是 JSON 对象");
  const template = structuredClone(input) as Template;
  if (
    template.schemaVersion !== 1 ||
    typeof template.name !== "string" ||
    typeof template.id !== "string"
  )
    throw new Error("需要 schemaVersion: 1、id 和 name");
  validateConstants(template.root?.constants);
  if (template.fields !== undefined)
    template.fields = parseMock(JSON.stringify(template.fields));
  const fallbacks = template.fieldFallbacks;
  if (
    fallbacks !== undefined &&
    (!fallbacks ||
      typeof fallbacks !== "object" ||
      Array.isArray(fallbacks) ||
      Object.entries(fallbacks).some(
        ([path, value]) => !validFieldPath(path) || !isFieldValue(value),
      ))
  )
    throw new Error("查询字段兜底值必须是字符串、数值或布尔值");
  const ids = new Set<string>();
  let count = 0;
  function visit(raw: WidgetNode, depth: number, inLoop = false) {
    const node = raw && resolveNodeConstants(raw, template.root.constants);
    if (!node || typeof node !== "object" || depth > 12 || ++count > 200)
      throw new Error("节点层级或数量超出限制");
    if (depth > 0 && raw.constants !== undefined) throw new Error("常量仅定义在根 Panel");
    if (depth > 0 && node.kind === "Panel") throw new Error("Panel 只能作为顶层根容器");
    if (typeof node.id !== "string" || ids.has(node.id)) throw new Error("节点 ID 必须唯一");
    ids.add(node.id);
    if (node.repeat !== undefined) {
      if (node.kind !== "Frame" || inLoop) throw new Error("循环渲染仅支持单层框架");
      const repeat = node.repeat;
      if (
        !repeat ||
        typeof repeat !== "object" ||
        (repeat.source !== "" && !validFieldPath(repeat.source)) ||
        !["horizontal", "vertical"].includes(repeat.direction) ||
        !Number.isInteger(repeat.gap) ||
        repeat.gap < 0 ||
        repeat.gap > 4000
      ) throw new Error("循环渲染配置无效");
    }
    if (!["Panel", ...kinds].includes(node.kind)) throw new Error("不支持的节点类型");
    for (const key of ["x", "y"] as const) {
      node[key] ??= 0;
      raw[key] ??= 0;
      if (!Number.isFinite(node[key]) || Math.abs(node[key]) > 4000)
        throw new Error("节点位置无效");
    }
    if (node.position !== undefined && node.position !== "absolute")
      throw new Error("仅支持 absolute 定位");
    for (const key of ["width", "height", "top", "right", "bottom", "left"] as const) {
      const value = node[key];
      if (value === undefined && !["width", "height"].includes(key)) continue;
      const valid =
        typeof value === "number"
          ? Number.isFinite(value)
          : typeof value === "string" && /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:%|px)$/.test(value);
      const numeric = typeof value === "number" ? value : parseFloat(String(value));
      if (!valid || Math.abs(numeric) > 4000 || (["width", "height"].includes(key) && numeric <= 0))
        throw new Error(`无效的布局 ${key}`);
    }
    for (const key of [
      "rotation",
      "opacity",
      "fontSize",
      "lineHeight",
      "letterSpacing",
      "wordSpacing",
      "textIndent",
      "borderWidth",
      "maxWidth",
      "maxHeight",
      "value",
      "max",
      "zIndex",
    ] as const) {
      if (node[key] !== undefined && !Number.isFinite(node[key])) throw new Error(`无效的 ${key}`);
    }
    for (const key of ["columns", "rows"] as const) {
      if (
        node[key] !== undefined &&
        (depth !== 0 || !Number.isInteger(node[key]) || node[key]! < 1 || node[key]! > 12)
      )
        throw new Error("画板行列数需为 1–12 的整数");
    }
    for (const key of ["locked", "hidden"] as const)
      if (node[key] !== undefined && (depth === 0 || typeof node[key] !== "boolean"))
        throw new Error("锁定与隐藏仅用于非根节点的布尔配置");
    if (
      node.maxLines !== undefined &&
      ((node.kind !== "Text" && !(node.kind === "Control" && node.type !== "progress")) ||
        !Number.isInteger(node.maxLines) ||
        node.maxLines < 1 ||
        node.maxLines > 1000)
    )
      throw new Error("最大行数需为 1–1000 的整数");
    if (
      node.parseTextTemplate !== undefined &&
      (node.kind !== "Text" || typeof node.parseTextTemplate !== "boolean")
    )
      throw new Error("启用模板解析仅支持文本节点的布尔配置");
    if (
      node.textMode !== undefined &&
      (node.kind !== "Text" || !["fixed", "dynamic"].includes(node.textMode))
    )
      throw new Error("文本模式无效");
    if (node.visibilityCondition !== undefined) {
      const condition = node.visibilityCondition;
      if (
        depth === 0 ||
        !condition ||
        (condition.path !== "" && !validFieldPath(condition.path)) ||
        !comparisonOperators.includes(condition.operator) ||
        (condition.value !== undefined &&
          condition.value !== null &&
          !isFieldValue(condition.value)) ||
        (!["=", "!="].includes(condition.operator) && typeof condition.value !== "number")
      )
        throw new Error("节点显示条件无效");
    }
    if (
      node.textTemplate !== undefined &&
      (node.kind !== "Text" || typeof node.textTemplate !== "string")
    )
      throw new Error("动态模板文本无效");
    if (node.dateDisplay !== undefined) {
      const display = node.dateDisplay;
      if (
        node.kind !== "Text" ||
        !display ||
        !dateFormats.includes(display.format) ||
        !["iso", "seconds", "milliseconds"].includes(display.input) ||
        (display.timeZone !== undefined &&
          (typeof display.timeZone !== "string" || !validTimeZone(display.timeZone)))
      )
        throw new Error("日期时间格式配置无效");
    }
    if (node.borderRadius !== undefined) {
      const radius = node.borderRadius;
      if (
        !(typeof radius === "number" || (Array.isArray(radius) && radius.length === 4)) ||
        (typeof radius === "number" ? [radius] : radius).some(
          (value) => !Number.isFinite(value) || value < 0 || value > 4000,
        )
      )
        throw new Error("圆角需为 0–4000 的数值或四角数组");
    }
    if (node.content !== undefined && typeof node.content !== "string")
      throw new Error("content 必须是字符串");
    if (node.binding !== undefined && typeof node.binding !== "string")
      throw new Error("binding 必须是字符串");
    for (const key of [
      "name",
      "src",
      "color",
      "backgroundColor",
      "borderColor",
      "fontStyle",
      "fontWeight",
    ] as const) {
      if (node[key] !== undefined && typeof node[key] !== "string")
        throw new Error(`无效的 ${key}`);
    }
    for (const key of ["color", "backgroundColor", "borderColor"] as const) {
      if (node[key] !== undefined && !isColorValue(node[key])) throw new Error(`无效的颜色 ${key}`);
    }
    if (node.kind === "Svg") validateSvg(node.svg);
    else if (node.svg !== undefined) throw new Error("svg 仅用于 Svg 节点");
    for (const key of ["padding", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const) {
      const value = node[key];
      if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 100))
        throw new Error(`内边距 ${key} 需在 0–100 之间`);
    }
    if (node.geometry !== undefined && node.kind !== "Shape")
      throw new Error("geometry 仅用于 Shape 节点");
    if (node.fontFamily !== undefined) {
      raw.fontFamily = normalizeFontFamily(node.fontFamily);
    }
    if (node.opacity !== undefined && (node.opacity < 0 || node.opacity > 1))
      throw new Error("透明度需在 0–1 之间");
    if (
      node.borderWidth !== undefined &&
      (node.borderWidth < 0 ||
        node.borderWidth > 100 ||
        Math.abs(node.borderWidth * 10 - Math.round(node.borderWidth * 10)) > 1e-8)
    ) {
      throw new Error("边框宽度需在 0–100 之间且最多一位小数");
    }
    if (node.boxShadow !== undefined) {
      const shadow = node.boxShadow;
      if (!shadow || typeof shadow !== "object" || Array.isArray(shadow))
        throw new Error("无效的 boxShadow");
      for (const key of ["offsetX", "offsetY", "blur", "spread", "opacity"] as const) {
        if (!Number.isFinite(shadow[key])) throw new Error(`无效的阴影 ${key}`);
      }
      if (
        shadow.blur < 0 ||
        shadow.blur > 100 ||
        Math.abs(shadow.spread) > 100 ||
        Math.abs(shadow.offsetX) > 200 ||
        Math.abs(shadow.offsetY) > 200 ||
        shadow.opacity < 0 ||
        shadow.opacity > 1 ||
        typeof shadow.color !== "string" ||
        !isColorValue(shadow.color)
      )
        throw new Error("阴影参数超出范围");
    }
    const typographyRanges = {
      lineHeight: [0.5, 5],
      letterSpacing: [-20, 100],
      wordSpacing: [-50, 200],
      textIndent: [-500, 500],
    } as const;
    for (const key of Object.keys(typographyRanges) as (keyof typeof typographyRanges)[]) {
      const value = node[key];
      const [minimum, maximum] = typographyRanges[key];
      if (value !== undefined && (value < minimum || value > maximum))
        throw new Error(`${key} 超出范围`);
    }
    const enums = {
      textDecoration: ["none", "underline", "line-through", "underline line-through"],
      whiteSpace: ["normal", "nowrap", "pre", "pre-wrap", "pre-line"],
      wordBreak: ["normal", "break-all", "keep-all"],
      borderStyle: ["solid", "dashed", "dotted"],
      objectFit: ["cover", "contain", "fill", "none", "scale-down"],
      geometry: ["rectangle", "ellipse", "line"],
      shape: ["bar", "circle"],
      overflow: ["auto", "scroll", "hidden", "visible", "truncate", "none"],
      textAlign: ["left", "center", "right"],
      verticalAlign: ["top", "middle", "bottom"],
      positionMode: ["coord", "position"],
      type: ["button", "progress"],
    };
    for (const key of Object.keys(enums) as (keyof typeof enums)[]) {
      if (node[key] !== undefined && !enums[key].includes(node[key] as string))
        throw new Error(`无效的 ${key}`);
    }
    if (node.type !== undefined && node.kind !== "Control")
      throw new Error("type 仅用于 Control 节点");
    if (node.shape !== undefined && !(node.kind === "Control" && node.type === "progress"))
      throw new Error("shape 仅用于进度控件");
    if (node.kind === "Control" && node.type === "progress" && node.shape === undefined)
      raw.shape = "bar";
    if (
      node.textWrap !== undefined &&
      (!hasTextContent(node) || typeof node.textWrap !== "boolean")
    )
      throw new Error("自动换行仅支持文本节点和按钮的布尔配置");
    if (
      hasTextContent(node) &&
      node.overflow !== undefined &&
      node.overflow !== "truncate" &&
      node.overflow !== "none"
    )
      throw new Error("文本溢出仅支持截断或不处理");
    if (!hasTextContent(node) && node.overflow === "none")
      throw new Error("不处理文本溢出仅适用于文本节点和按钮");
    if (["Panel", "Frame"].includes(node.kind) && node.overflow === "truncate")
      throw new Error("容器 overflow 需为 auto / scroll / hidden / visible");
    if (!["Panel", "Frame"].includes(node.kind) && ["auto", "hidden", "visible"].includes(node.overflow ?? ""))
      throw new Error("auto / hidden / visible 仅用于容器");
    if (node.action !== undefined) {
      const action = node.action;
      if (!action || !["query", "refresh", "url", "request"].includes(action.type))
        throw new Error("无效的 action");
      if (
        action.type === "query" &&
        (!Array.isArray(action.queries) || action.queries.some((q) => typeof q !== "string"))
      )
        throw new Error("查询引用必须是字符串数组");
      if (action.type === "request") validateRequest(action);
      if (action.type === "url" && typeof action.url !== "string")
        throw new Error("URL 必须是字符串");
    }
    if (
      node.children !== undefined &&
      (!Array.isArray(node.children) || !["Panel", "Frame"].includes(node.kind))
    )
      throw new Error("只有容器节点可以包含 children");
    for (const child of raw.children ?? []) visit(child, depth + 1, inLoop || !!node.repeat);
  }
  visit(template.root, 0);
  if (typeof template.root.width !== "number" || typeof template.root.height !== "number")
    throw new Error("顶层 Panel 宽高必须使用像素数值");
  if (template.root.kind !== "Panel") throw new Error("根节点必须是 Panel");
  return template;
}
export function parseMock(text: string): Data {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("模拟数据必须是 JSON 对象");
  return parsed as Data;
}
