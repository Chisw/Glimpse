import type { WidgetNode } from "./model";
import { truncatesText, wrapsText } from "./node-types";
import { paddingValues } from "./padding";

export type TextLine = { text: string; x: number; y: number; width: number; indent: number };
export type TextLayout = {
  lines: TextLine[];
  totalLines: number;
  lineHeight: number;
  width: number;
  height: number;
  truncated: boolean;
};
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const eastAsian =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u;
const closing = /^[，。！？、；：）】》〉」』”’％%,.!?;:)]/u;
const opening = /[（【《〈「『“‘([]$/u;
export const graphemes = (text: string): string[] =>
  Array.from(graphemeSegmenter.segment(text), (part) => part.segment);

export function normalizeWhitespace(
  text: string,
  mode: WidgetNode["whiteSpace"] = "pre-wrap",
): string {
  const normalized = text.replace(/\r\n?/g, "\n");
  if (mode === "normal" || mode === "nowrap")
    return normalized.replace(/[ \t\n\f]+/g, " ").replace(/^ +| +$/g, "");
  if (mode === "pre-line")
    return normalized
      .split("\n")
      .map((line) => line.replace(/[ \t\f]+/g, " ").replace(/^ +| +$/g, ""))
      .join("\n");
  return normalized.replace(/\t/g, "    ");
}

function wrapTokens(text: string, rule: WidgetNode["wordBreak"], preserve: boolean): string[] {
  let tokens: string[];
  if (rule === "break-all") tokens = graphemes(text);
  else if (rule === "keep-all") tokens = text.split(/( +|[-‐–]|[，。！？、；：])/u).filter(Boolean);
  else
    tokens = Array.from(wordSegmenter.segment(text), (part) => part.segment).flatMap((part) =>
      eastAsian.test(part) ? graphemes(part) : [part],
    );
  if (preserve) tokens = tokens.flatMap((part) => (/^ +$/.test(part) ? graphemes(part) : [part]));
  const merged: string[] = [];
  for (const token of tokens) {
    const last = merged.length - 1;
    if (
      last >= 0 &&
      (closing.test(token) ||
        opening.test(merged[last]) ||
        /^[\u00a0\u202f\u2060]/u.test(token) ||
        /[\u00a0\u202f\u2060]$/u.test(merged[last]) ||
        /^[-‐–]$/.test(token))
    )
      merged[last] += token;
    else merged.push(token);
  }
  return merged;
}

function ellipsize(text: string, width: number, measure: (text: string) => number): string {
  if (measure("…") > width) return "";
  const characters = graphemes(text);
  let left = 0;
  let right = characters.length;
  while (left < right) {
    const middle = Math.ceil((left + right) / 2);
    if (measure(characters.slice(0, middle).join("") + "…") <= width) left = middle;
    else right = middle - 1;
  }
  return characters.slice(0, left).join("") + "…";
}

/** Layout is independent of Canvas/DOM; each renderer supplies actual font measurements. */
export function layoutText(
  content: string,
  node: WidgetNode,
  measureText: (text: string) => number,
): TextLayout {
  const { top: paddingTop, right, bottom, left } = paddingValues(node);
  const width = Math.max(
    0,
    Math.min(Number(node.width), node.maxWidth ?? Number(node.width)) - left - right,
  );
  const truncate = truncatesText(node);
  const boxHeight = Number(node.height);
  const heightLimit = truncate ? (node.maxHeight ?? boxHeight) : boxHeight;
  const height = Math.max(0, Math.min(boxHeight, heightLimit) - paddingTop - bottom);
  const lineHeight = (node.fontSize ?? 14) * (node.lineHeight ?? 1.35);
  const mode = node.whiteSpace ?? "pre-wrap";
  const preserve = mode === "pre" || mode === "pre-wrap";
  const wrap = wrapsText(node);
  const normalized = normalizeWhitespace(content, mode);
  if (!normalized || (truncate && (width <= 0 || height <= 0)))
    return { lines: [], totalLines: 0, lineHeight, width, height, truncated: false };
  const measured = new Map<string, number>();
  const measure = (text: string) => {
    if (!measured.has(text)) measured.set(text, Math.max(0, measureText(text)));
    return measured.get(text)!;
  };
  const raw: { text: string; indent: number }[] = [];
  for (const paragraph of normalized.split("\n")) {
    let current = "";
    let first = true;
    const indent = () => (first ? (node.textIndent ?? 0) : 0);
    const emit = () => {
      raw.push({ text: preserve ? current : current.replace(/ +$/g, ""), indent: indent() });
      first = false;
    };
    if (!wrap) {
      raw.push({ text: paragraph, indent: node.textIndent ?? 0 });
      continue;
    }
    for (const token of wrapTokens(paragraph, node.wordBreak ?? "normal", preserve)) {
      if (!preserve && !current && /^ +$/.test(token)) continue;
      const candidate = current + token;
      if (current && measure(candidate) > width - indent()) {
        emit();
        current = preserve ? token : token.replace(/^ +/g, "");
      } else current = candidate;
    }
    emit();
  }
  const visible = truncate
    ? raw.slice(
        0,
        Math.min(node.maxLines ?? Infinity, Math.max(1, Math.floor(height / lineHeight))),
      )
    : raw;
  const cropped = visible.length < raw.length;
  const blockHeight = visible.length * lineHeight;
  const vertical = node.verticalAlign ?? (node.kind === "Control" ? "middle" : "top");
  const top =
    vertical === "middle"
      ? (height - blockHeight) / 2
      : vertical === "bottom"
        ? height - blockHeight
        : 0;
  let truncated = cropped;
  const lines = visible.map((line, index) => {
    const available = Math.max(0, width - line.indent);
    const overflowing = truncate && measure(line.text) > available;
    truncated ||= overflowing;
    const needsEllipsis = overflowing || (cropped && index === visible.length - 1);
    const text = needsEllipsis ? ellipsize(line.text, available, measure) : line.text;
    const textWidth = measure(text);
    const align =
      node.textAlign ??
      (node.kind === "Control" && (!node.type || node.type === "button") ? "center" : "left");
    const x =
      line.indent +
      (align === "center"
        ? (available - textWidth) / 2
        : align === "right"
          ? available - textWidth
          : 0);
    return { text, x, y: top + index * lineHeight, width: textWidth, indent: line.indent };
  });
  return { lines, totalLines: raw.length, lineHeight, width, height, truncated };
}
