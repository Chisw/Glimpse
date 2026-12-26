// Persist validated paths rather than imported XML, so clients can draw the same icon.
export type SvgPath = {
  d: string;
  fill: boolean;
  stroke: boolean;
  strokeWidth: number;
  opacity: number;
  fillRule: "nonzero" | "evenodd";
  linecap: "butt" | "round" | "square";
  linejoin: "miter" | "round" | "bevel";
  transform: string;
};
export type SvgData = { viewBox: [number, number, number, number]; paths: SvgPath[] };
const defaults: Omit<SvgPath, "d"> = {
  fill: true,
  stroke: false,
  strokeWidth: 1,
  opacity: 1,
  fillRule: "nonzero",
  linecap: "butt",
  linejoin: "miter",
  transform: "",
};
export const defaultSvg: SvgData = {
  viewBox: [0, 0, 24, 24],
  paths: [{ ...defaults, d: "M12 2 L15 9 L22 12 L15 15 L12 22 L9 15 L2 12 L9 9 Z" }],
};
const numbers = (value: string) =>
  value
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
const safeNumbers = (value: string) =>
  (value.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) ?? []).every(
    (n) => Number.isFinite(Number(n)) && Math.abs(Number(n)) <= 1e6,
  );
function validTransform(value: string) {
  if (value.length > 2000) return false;
  const pattern = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)/g;
  const matches = [...value.matchAll(pattern)];
  if (value.replace(pattern, "").trim()) return false;
  const arities: Record<string, number[]> = {
    matrix: [6],
    translate: [1, 2],
    scale: [1, 2],
    rotate: [1, 3],
    skewX: [1],
    skewY: [1],
  };
  return matches.every(
    ([, name, args]) =>
      /^[\d\s.,eE+\-]+$/.test(args) &&
      numbers(args).every(Number.isFinite) &&
      safeNumbers(args) &&
      arities[name].includes(numbers(args).length),
  );
}
export function validateSvg(svg: SvgData | undefined): asserts svg is SvgData {
  if (
    !svg ||
    !Array.isArray(svg.viewBox) ||
    svg.viewBox.length !== 4 ||
    svg.viewBox.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6) ||
    svg.viewBox[2] <= 0 ||
    svg.viewBox[3] <= 0 ||
    !Array.isArray(svg.paths) ||
    svg.paths.length < 1 ||
    svg.paths.length > 256
  )
    throw new Error("SVG 需要有效的 viewBox 和 1–256 条路径");
  let size = 0;
  for (const path of svg.paths) {
    if (
      !path ||
      typeof path.d !== "string" ||
      !/^[MmLlHhVvCcSsQqTtAaZz\d\s.,eE+\-]+$/.test(path.d) ||
      !/^[Mm]/.test(path.d.trim()) ||
      !safeNumbers(path.d) ||
      (size += path.d.length) > 100000 ||
      typeof path.fill !== "boolean" ||
      typeof path.stroke !== "boolean" ||
      !Number.isFinite(path.strokeWidth) ||
      path.strokeWidth < 0 ||
      path.strokeWidth > 1000 ||
      !Number.isFinite(path.opacity) ||
      path.opacity < 0 ||
      path.opacity > 1 ||
      !["nonzero", "evenodd"].includes(path.fillRule) ||
      !["butt", "round", "square"].includes(path.linecap) ||
      !["miter", "round", "bevel"].includes(path.linejoin) ||
      typeof path.transform !== "string" ||
      !validTransform(path.transform)
    )
      throw new Error("SVG 路径或样式无效，仅支持静态单色图标");
  }
}
export function svgMarkup(svg: SvgData, color: string): string {
  validateSvg(svg);
  if (!/^#[0-9a-f]{6}$/i.test(color)) color = "#000000";
  const scale = 512 / Math.max(svg.viewBox[2], svg.viewBox[3]);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svg.viewBox[2] * scale}" height="${svg.viewBox[3] * scale}" viewBox="${svg.viewBox.join(" ")}">${svg.paths.map((p) => `<path d="${p.d}" fill="${p.fill ? color : "none"}" stroke="${p.stroke ? color : "none"}" stroke-width="${p.strokeWidth}" opacity="${p.opacity}" fill-rule="${p.fillRule}" stroke-linecap="${p.linecap}" stroke-linejoin="${p.linejoin}" transform="${p.transform}"/>`).join("")}</svg>`;
}
export function svgDataUrl(svg: SvgData, color = "#7863b2") {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup(svg, color))}`;
}

// Only the file importer uses DOMParser; persisted data validation works on every platform.
export function importSvg(text: string): SvgData {
  if (text.length > 200000 || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw new Error("SVG 文件需在 200 KB 内，且不能包含外部实体");
  const document = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = document.documentElement;
  if (document.querySelector("parsererror") || root.localName !== "svg")
    throw new Error("不是有效的 SVG 文件");
  const viewBox = root.hasAttribute("viewBox")
    ? numbers(root.getAttribute("viewBox")!)
    : [
        0,
        0,
        parseFloat(root.getAttribute("width") ?? "24"),
        parseFloat(root.getAttribute("height") ?? "24"),
      ];
  const paths: SvgPath[] = [];
  let count = 0;
  const allowed = new Set([
    "xmlns",
    "xmlns:xlink",
    "version",
    "viewBox",
    "width",
    "height",
    "fill",
    "stroke",
    "stroke-width",
    "fill-rule",
    "stroke-linecap",
    "stroke-linejoin",
    "opacity",
    "transform",
    "d",
    "x",
    "y",
    "rx",
    "ry",
    "cx",
    "cy",
    "r",
    "x1",
    "x2",
    "y1",
    "y2",
    "points",
    "id",
    "class",
    "role",
    "aria-hidden",
    "aria-label",
    "focusable",
  ]);
  function visit(element: Element, inherited: Omit<SvgPath, "d">, depth: number) {
    if (++count > 512 || depth > 12) throw new Error("SVG 元素数量或层级超出限制");
    const tag = element.localName;
    if (["title", "desc"].includes(tag)) return;
    if (
      !["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"].includes(
        tag,
      ) ||
      (tag === "svg" && depth > 0)
    )
      throw new Error(`不支持 SVG ${tag}，请使用静态路径图标`);
    for (const attribute of element.attributes)
      if (!allowed.has(attribute.name)) throw new Error(`不支持 SVG 属性 ${attribute.name}`);
    const n = (key: string, fallback = 0) => {
      const raw = element.getAttribute(key);
      if (raw !== null && !/^[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?$/i.test(raw.trim()))
        throw new Error(`SVG ${key} 需要数值`);
      const value = raw === null ? fallback : Number(raw);
      if (!Number.isFinite(value) || Math.abs(value) > 1e6) throw new Error(`SVG ${key} 超出范围`);
      return value;
    };
    const paint = (key: "fill" | "stroke") => {
      const value = element.getAttribute(key);
      if (value === null || value === "inherit") return inherited[key];
      if (!/^(none|currentColor|#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i.test(value))
        throw new Error("SVG 不支持渐变或外部颜色引用");
      return value !== "none" && value !== "transparent";
    };
    const style = {
      ...inherited,
      fill: paint("fill"),
      stroke: paint("stroke"),
      strokeWidth: n("stroke-width", inherited.strokeWidth),
      opacity: inherited.opacity * n("opacity", 1),
      fillRule: element.getAttribute("fill-rule") ?? inherited.fillRule,
      linecap: element.getAttribute("stroke-linecap") ?? inherited.linecap,
      linejoin: element.getAttribute("stroke-linejoin") ?? inherited.linejoin,
      transform: `${inherited.transform} ${element.getAttribute("transform") ?? ""}`.trim(),
    } as Omit<SvgPath, "d">;
    if (tag === "svg" || tag === "g") {
      if (element.hasAttribute("opacity") && n("opacity", 1) !== 1)
        throw new Error("暂不支持 SVG <g> 元素透明度，请先展开为路径");
      for (const child of element.children) visit(child, style, depth + 1);
      return;
    }
    if (element.children.length) throw new Error("SVG 路径不能包含子元素");
    let d = element.getAttribute("d") ?? "";
    if (tag === "rect") {
      const x = n("x"),
        y = n("y"),
        w = n("width"),
        h = n("height");
      if (w <= 0 || h <= 0) throw new Error("SVG 矩形尺寸必须大于 0");
      const rx = Math.max(0, Math.min(w / 2, n("rx", n("ry")))),
        ry = Math.max(0, Math.min(h / 2, n("ry", n("rx"))));
      d =
        rx && ry
          ? `M${x + rx} ${y} H${x + w - rx} A${rx} ${ry} 0 0 1 ${x + w} ${y + ry} V${y + h - ry} A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h} H${x + rx} A${rx} ${ry} 0 0 1 ${x} ${y + h - ry} V${y + ry} A${rx} ${ry} 0 0 1 ${x + rx} ${y} Z`
          : `M${x} ${y} h${w} v${h} h${-w} Z`;
    }
    if (tag === "circle" || tag === "ellipse") {
      const cx = n("cx"),
        cy = n("cy"),
        rx = tag === "circle" ? n("r") : n("rx"),
        ry = tag === "circle" ? rx : n("ry");
      if (rx <= 0 || ry <= 0) throw new Error("SVG 半径必须大于 0");
      d = `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
    }
    if (tag === "line") d = `M${n("x1")} ${n("y1")} L${n("x2")} ${n("y2")}`;
    if (tag === "polygon" || tag === "polyline") {
      const points = numbers(element.getAttribute("points") ?? "");
      if (points.length < 4 || points.length % 2 || points.some((v) => !Number.isFinite(v)))
        throw new Error("SVG points 无效");
      d = `M${points[0]} ${points[1]} ${points.slice(2).reduce((s, v, i) => s + (i % 2 ? ` ${v} ` : `L${v}`), "")}${tag === "polygon" ? "Z" : ""}`;
    }
    paths.push({ ...style, d });
  }
  visit(root, defaults, 0);
  const result = { viewBox: viewBox as SvgData["viewBox"], paths };
  validateSvg(result);
  for (const path of paths) new Path2D(path.d);
  return result;
}
