import type { WidgetNode } from "./model";

export type Constant = { type: "size" | "color" | "text"; value: string };
export type Constants = Record<string, Constant>;
export const constantReference = /^\$([a-zA-Z_][a-zA-Z0-9_]*)$/;
export const constantExpression = /^\$CONSTS\.\$([a-zA-Z_]\w*)$/;
export const constantPlaceholder = /\$\{\s*\$CONSTS\.\$([a-zA-Z_]\w*)\s*\}/g;
export const constantName = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export function validConstant(constant: Constant): boolean {
  if (!constant || typeof constant.value !== "string") return false;
  if (constant.type === "color") return /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(constant.value);
  if (constant.type === "size")
    return /^\d+(?:\.\d+)?(?:px|%)?$/.test(constant.value) && parseFloat(constant.value) <= 4000;
  return constant.type === "text" && constant.value.length <= 10000;
}
export function validateConstants(constants: Constants | undefined) {
  if (constants === undefined) return;
  if (
    !constants ||
    typeof constants !== "object" ||
    Array.isArray(constants) ||
    Object.keys(constants).length > 100
  )
    throw new Error("常量必须是最多 100 项的对象");
  for (const [name, constant] of Object.entries(constants)) {
    if (
      !constantName.test(name) ||
      ["__proto__", "constructor", "prototype"].includes(name) ||
      !validConstant(constant)
    )
      throw new Error(`无效的常量 ${name}`);
  }
}
// Resolve only supported fields, keeping the persisted Node references intact.
export function resolveNodeConstants<T extends WidgetNode>(node: T, constants: Constants = {}): T {
  const result = { ...node };
  const resolve = (value: unknown, type: Constant["type"]) => {
    const match = typeof value === "string" && constantReference.exec(value);
    if (!match) return value;
    const constant = Object.hasOwn(constants, match[1]) ? constants[match[1]] : undefined;
    if (!constant || constant.type !== type || !validConstant(constant))
      return type === "size" ? 1 : type === "color" ? "#000000" : "";
    return type === "size" && !/px|%/.test(constant.value)
      ? Number(constant.value)
      : constant.value;
  };
  for (const key of ["width", "height", "top", "right", "bottom", "left"] as const)
    if (node[key] !== undefined) Object.assign(result, { [key]: resolve(node[key], "size") });
  for (const key of ["color", "backgroundColor", "borderColor"] as const)
    if (node[key] !== undefined) Object.assign(result, { [key]: resolve(node[key], "color") });
  for (const key of ["content", "src"] as const)
    if (node[key] !== undefined) Object.assign(result, { [key]: resolve(node[key], "text") });
  if (node.boxShadow)
    result.boxShadow = {
      ...node.boxShadow,
      color: resolve(node.boxShadow.color, "color") as string,
    };
  return result;
}

export function constantReferences(root: WidgetNode, name: string): { id: string; name: string }[] {
  const exact = `$${name}`;
  const includesPlaceholder = (text: string) =>
    Array.from(text.matchAll(constantPlaceholder)).some((match) => match[1] === name);
  const contains = (value: unknown): boolean => {
    if (typeof value === "string") return value === exact || includesPlaceholder(value);
    if (Array.isArray(value)) return value.some(contains);
    return !!value && typeof value === "object" && Object.values(value).some(contains);
  };
  const nodes: { id: string; name: string }[] = [];
  const visit = (node: WidgetNode) => {
    const fields = [
      node.width,
      node.height,
      node.top,
      node.right,
      node.bottom,
      node.left,
      node.color,
      node.backgroundColor,
      node.borderColor,
      node.content,
      node.src,
      node.boxShadow?.color,
    ];
    const referenced =
      fields.some((value) => value === exact) ||
      (node.kind === "Text" && includesPlaceholder(node.textTemplate ?? node.content ?? "")) ||
      (node.action?.type === "request" && contains(node.action));
    if (referenced) nodes.push({ id: node.id, name: node.name || node.kind });
    node.children?.forEach(visit);
  };
  visit(root);
  return nodes;
}
