import { resolvePath, type Data, type WidgetNode } from "./model";

export type FieldValue = string | number | boolean;
export type FieldFallbacks = Record<string, FieldValue>;

export const comparisonOperators = ["=", "!=", ">", ">=", "<", "<="] as const;
export type VisibilityCondition = {
  path: string;
  operator: (typeof comparisonOperators)[number];
  value?: FieldValue | null;
};

export function validFieldPath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.length <= 512 &&
    path
      .split(".")
      .every(
        (key) =>
          key.trim() !== "" &&
          key === key.trim() &&
          !["__proto__", "constructor", "prototype"].includes(key),
      )
  );
}

export function isFieldValue(value: unknown): value is FieldValue {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

export function matchesVisibility(condition: VisibilityCondition, data: Data): boolean {
  if (!validFieldPath(condition.path)) return true;
  const field = resolvePath(data, condition.path);
  const { operator, value } = condition;
  if (operator === "=") return field === value;
  if (operator === "!=") return field !== value;
  if (typeof field !== "number" || typeof value !== "number") return false;
  if (operator === ">") return field > value;
  if (operator === ">=") return field >= value;
  if (operator === "<") return field < value;
  return field <= value;
}

// Preserve the source tree for editing and history, applying visibility to the render tree.
export function applyVisibility(node: WidgetNode, data: Data): WidgetNode {
  const hiddenByCondition =
    node.visibilityCondition && !matchesVisibility(node.visibilityCondition, data);
  return {
    ...node,
    hidden: hiddenByCondition ? true : node.hidden,
    children: node.children?.map((child) => applyVisibility(child, data)),
  };
}
