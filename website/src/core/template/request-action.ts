import { resolvePath, type Action, type Data } from "./model";
import { constantExpression, constantReference, type Constants } from "./constants";

export type RequestAction = Extract<Action, { type: "request" }>;
export const requestMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export function validateRequest(action: RequestAction) {
  if (typeof action.url !== "string" || !/^https?:\/\//i.test(action.url))
    throw new Error("接口 URL 需使用 http 或 https");
  if (!requestMethods.includes(action.method)) throw new Error("接口请求方式无效");
  if (!action.headers || typeof action.headers !== "object" || Array.isArray(action.headers))
    throw new Error("Headers 需为 JSON 对象");
  for (const [key, value] of Object.entries(action.headers)) {
    if (!/^[!#$%&'*+.^_`|~\w-]+$/.test(key) || typeof value !== "string" || /[\r\n]/.test(value))
      throw new Error("Headers 名称或值无效");
  }
}

// Exact JSON placeholders preserve value types; partial strings only accept scalars.
export function resolveRequest(action: RequestAction, data: Data, constants: Constants = {}) {
  validateRequest(action);
  const missing = new Set<string>();
  const lookup = (expression: string): unknown => {
    const key = expression.trim();
    const reference = constantExpression.exec(key);
    const value = reference
      ? Object.hasOwn(constants, reference[1])
        ? constants[reference[1]].value
        : undefined
      : resolvePath(data, key);
    if (value === undefined) missing.add(key);
    return value;
  };
  const text = (template: string): string => {
    if (constantReference.test(template)) {
      const value = lookup("$CONSTS." + template);
      return value === undefined ? template : String(value);
    }
    return template.replace(/\$\{([^{}]+)\}/g, (match, key: string) => {
      const value = lookup(key);
      if (value === null || ["string", "number", "boolean"].includes(typeof value))
        return String(value);
      missing.add(key.trim());
      return match;
    });
  };
  const json = (value: unknown): unknown => {
    if (typeof value === "string") {
      if (constantReference.test(value)) return lookup("$CONSTS." + value) ?? value;
      const exact = /^\$\{([^{}]+)\}$/.exec(value);
      if (!exact) return text(value);
      const resolved = lookup(exact[1]);
      return resolved === undefined ? value : resolved;
    }
    if (Array.isArray(value)) return value.map(json);
    if (value && typeof value === "object")
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, json(child)]));
    return value;
  };
  const url = action.url.replace(/\$\{([^{}]+)\}/g, (match, key: string) => {
    const value = lookup(key);
    if (["string", "number", "boolean"].includes(typeof value))
      return encodeURIComponent(String(value));
    missing.add(key.trim());
    return match;
  });
  const headers = Object.fromEntries(
    Object.entries(action.headers).map(([key, value]) => [key, text(value)]),
  );
  if (Object.values(headers).some((value) => /[\r\n]/.test(value)))
    throw new Error("注入后的 Headers 不允许换行");
  const result = {
    url,
    method: action.method,
    headers,
    ...(action.method !== "GET" && action.body !== undefined ? { body: json(action.body) } : {}),
  };
  return { request: result, unresolved: [...missing] };
}
