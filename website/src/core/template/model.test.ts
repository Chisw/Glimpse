import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, getTemplate } from "./samples";
import { applyVisibility, matchesVisibility } from "./field-rules";
import { resolveRenderTree } from "./repeat";
import { packTemplate, unpackTemplate } from "./template-package";

import { parseTemplate, parseMock, resolvePath, nodeContent, updateNode, findNode } from "./model";
test("all shipped templates pass import validation and round-trip", () => {
  for (const item of catalog)
    assert.deepEqual(parseTemplate(JSON.parse(JSON.stringify(item.template))), item.template);
});
test("query namespaces isolate identical field names", () => {
  const data = { first: { word: "A" }, second: { word: "B" } };
  assert.equal(resolvePath(data, "first.word"), "A");
  assert.equal(resolvePath(data, "second.word"), "B");
  assert.equal(resolvePath(data, "__proto__.toString"), undefined);
});
test("binding resolves false and zero, and shows missing fields explicitly", () => {
  const n = getTemplate("daily-word").root.children![1];
  assert.equal(nodeContent({ ...n, binding: "data.n" }, { data: { n: 0 } }), "0");
  assert.equal(nodeContent({ ...n, binding: "data.n" }, { data: { n: false } }), "false");
  assert.equal(nodeContent({ ...n, binding: "missing" }, {}), "{{missing}}");
});
test("text template parsing is opt-in, preserves unresolved placeholders and respects binding", () => {
  const template = getTemplate("daily-word");
  const content = "${quote.current}/${quote.all}";
  const data = { quote: { current: 23, all: 64, empty: 0, ready: false } };
  const node = {
    ...template.root.children![1],
    kind: "Text" as const,
    binding: undefined,
    content,
  };
  const enabled = { ...node, parseTextTemplate: true };

  assert.equal(nodeContent(node, data), content);
  assert.equal(nodeContent(enabled, data), "23/64");
  assert.equal(nodeContent(enabled, { quote: { current: 23 } }), "23/${quote.all}");
  assert.equal(
    nodeContent({ ...enabled, content: "${quote.empty}/${quote.ready}" }, data),
    "0/false",
  );
  assert.equal(nodeContent({ ...enabled, binding: "quote.current" }, data), "23");
  assert.equal(
    parseTemplate({ ...template, root: { ...template.root, children: [enabled] } }).root
      .children![0].parseTextTemplate,
    true,
  );
});
test("mock data rejects arrays and invalid JSON", () => {
  assert.throws(() => parseMock("[]"));
  assert.throws(() => parseMock("null"));
  assert.throws(() => parseMock("{"));
  assert.deepEqual(parseMock('{"weather":{}}'), { weather: {} });
});
test("nested updates are immutable", () => {
  const template = getTemplate("daily-word");
  const before = template.root;
  const after = updateNode(before, "word", { fontSize: 44 });
  assert.equal(findNode(after, "word")!.fontSize, 44);
  assert.equal(findNode(before, "word")!.fontSize, 35);
});
test("invalid imports fail before canvas rendering", () => {
  const t = getTemplate("daily-word");
  assert.throws(() => parseTemplate({ ...t, root: { ...t.root, width: NaN } }));
  const duplicate = structuredClone(t);
  duplicate.root.children![0].id = "panel";
  assert.throws(() => parseTemplate(duplicate));
  const bad = structuredClone(t);
  bad.root.children![0].action = { type: "query", queries: 42 } as never;
  assert.throws(() => parseTemplate(bad));
  const wrong = structuredClone(t);
  wrong.root.children![0].children = { length: 5 } as never;
  assert.throws(() => parseTemplate(wrong));
});

test("font lists preserve priority, deduplicate names and render generic families", async () => {
  const { normalizeFontFamily, fontFamilyToCss } = await import("./fonts");
  assert.deepEqual(normalizeFontFamily([" Custom Font ", "serif", "CUSTOM FONT", "MONOSPACE"]), [
    "Custom Font",
    "serif",
    "monospace",
  ]);
  assert.equal(fontFamilyToCss(["Custom Font", "serif"]), '\"Custom Font\", serif');
  assert.equal(fontFamilyToCss([]), "sans-serif");
  assert.throws(() => normalizeFontFamily(["serif", 123]));
});

test("legacy single fonts migrate without mutating the original template", () => {
  const source = getTemplate("daily-word");
  const legacy = structuredClone(source) as unknown as {
    root: { children: { fontFamily?: unknown }[] };
  };
  legacy.root.children[1].fontFamily = "Georgia";
  const migrated = parseTemplate(legacy);
  assert.deepEqual(findNode(migrated.root, "word")!.fontFamily, ["Georgia"]);
  assert.equal(legacy.root.children[1].fontFamily, "Georgia");
  const roundTrip = parseTemplate(JSON.parse(JSON.stringify(migrated)));
  assert.deepEqual(findNode(roundTrip.root, "word")!.fontFamily, ["Georgia"]);
});

test("URL bindings use current scalar values and encode parameters", async () => {
  const { resolveActionUrl } = await import("./action-url");
  const template = "https://example.com/search?q=${quote.key}&n=${quote.count}&flag=${quote.flag}";
  assert.deepEqual(
    resolveActionUrl(template, { quote: { key: "风 & rain", count: 0, flag: false } }),
    {
      url: "https://example.com/search?q=%E9%A3%8E%20%26%20rain&n=0&flag=false",
      unresolved: [],
    },
  );
  assert.equal(
    resolveActionUrl("https://example.com/?q=${quote.key}", { quote: { key: "new" } }).url,
    "https://example.com/?q=new",
  );
  assert.deepEqual(
    resolveActionUrl("https://example.com/?q=${quote.key}", { quote: { key: "" } }).unresolved,
    [],
  );
});

test("unresolved URL bindings remain visible and do not evaluate expressions", async () => {
  const { resolveActionUrl } = await import("./action-url");
  const template = "https://example.com/?a=${quote.missing}&b=${quote.object}&c=${__proto__.x}";
  const result = resolveActionUrl(template, { quote: { object: {} } });
  assert.equal(result.url, template);
  assert.deepEqual(result.unresolved, ["quote.missing", "quote.object", "__proto__.x"]);
});

test("rotation round-trips and rotated containers map drop coordinates correctly", async () => {
  const { pointInNode } = await import("./geometry");
  const template = getTemplate("blank");
  template.root.children = [
    {
      id: "frame",
      kind: "Frame",
      name: "rotated",
      x: 100,
      y: 80,
      width: 100,
      height: 60,
      rotation: 90,
      children: [],
    },
  ];
  assert.deepEqual(
    parseTemplate(JSON.parse(JSON.stringify(template))).root.children![0].rotation,
    90,
  );
  const point = pointInNode(template.root, "frame", { x: 160, y: 70 })!;
  assert.ok(Math.abs(point.x - 10) < 0.00001);
  assert.ok(Math.abs(point.y - 20) < 0.00001);
  const invalid = structuredClone(template);
  invalid.root.children![0].rotation = NaN;
  assert.throws(() => parseTemplate(invalid));
});

test("border and box shadow round-trip and reject malformed style parameters", () => {
  const template = getTemplate("daily-word");
  const node = findNode(template.root, "word")!;
  Object.assign(node, {
    borderWidth: 2,
    borderStyle: "dotted",
    borderColor: "#7744aa",
    boxShadow: { offsetX: 8, offsetY: 10, blur: 12, spread: 4, color: "#000000", opacity: 0.5 },
  });
  const result = parseTemplate(JSON.parse(JSON.stringify(template)));
  assert.deepEqual(findNode(result.root, "word")!.boxShadow, node.boxShadow);
  assert.equal(findNode(result.root, "word")!.borderStyle, "dotted");
  const invalid = structuredClone(template);
  findNode(invalid.root, "word")!.boxShadow!.blur = -1;
  assert.throws(() => parseTemplate(invalid));
  findNode(invalid.root, "word")!.boxShadow!.blur = 1;
  findNode(invalid.root, "word")!.borderWidth = -1;
  assert.throws(() => parseTemplate(invalid));
});

test("nudge follows artboard directions through rotated parents", async () => {
  const { nudgePosition } = await import("./geometry");
  const template = getTemplate("blank");
  template.root.children = [
    {
      id: "frame",
      kind: "Frame",
      name: "Frame",
      x: 20,
      y: 20,
      width: 200,
      height: 200,
      rotation: 90,
      children: [
        {
          id: "child",
          kind: "Text",
          name: "Text",
          x: 10,
          y: 20,
          width: 100,
          height: 40,
          rotation: 45,
        },
      ],
    },
  ];
  const position = nudgePosition(template.root, "child", { x: 5, y: 0 })!;
  assert.ok(Math.abs(position.x - 10) < 0.00001);
  assert.ok(Math.abs(position.y - 15) < 0.00001);
});

test("continuous slider edits are one undo operation", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const original = useDesigner.getState();
  try {
    useDesigner.getState().load(getTemplate("daily-word"));
    useDesigner.getState().beginEdit();
    useDesigner.getState().patch("word", { opacity: 0.9 });
    useDesigner.getState().patch("word", { opacity: 0.6 });
    useDesigner.getState().patch("word", { opacity: 0.4 });
    useDesigner.getState().endEdit();
    assert.equal(useDesigner.getState().past.length, 1);
    useDesigner.getState().undo();
    assert.equal(findNode(useDesigner.getState().template.root, "word")!.opacity, undefined);
    useDesigner.getState().redo();
    assert.equal(findNode(useDesigner.getState().template.root, "word")!.opacity, 0.4);
  } finally {
    useDesigner.setState(original, true);
  }
});

test("white-space modes collapse or preserve spaces and hard breaks", async () => {
  const { normalizeWhitespace } = await import("./text-layout");
  const content = " A\t B\r\n C  ";
  assert.equal(normalizeWhitespace(content, "normal"), "A B C");
  assert.equal(normalizeWhitespace(content, "nowrap"), "A B C");
  assert.equal(normalizeWhitespace(content, "pre-line"), "A B\nC");
  assert.equal(normalizeWhitespace(content, "pre"), " A     B\n C  ");
  assert.equal(normalizeWhitespace(content, "pre-wrap"), " A     B\n C  ");
  assert.equal(normalizeWhitespace("\u00a0A\u00a0", "normal"), "\u00a0A\u00a0");
});

test("normal, break-all and keep-all have distinct wrap behavior", async () => {
  const { layoutText, graphemes } = await import("./text-layout");
  const node = {
    ...findNode(getTemplate("daily-word").root, "word")!,
    fontSize: 10,
    lineHeight: 1,
    width: 30,
    height: 200,
    overflow: "truncate" as const,
  };
  const measure = (text: string) => graphemes(text).length * 10;
  assert.equal(layoutText("ABCDEFGHIJ", { ...node, wordBreak: "normal" }, measure).totalLines, 1);
  assert.deepEqual(
    layoutText("ABCDEFGHIJ", { ...node, wordBreak: "break-all" }, measure).lines.map(
      (line) => line.text,
    ),
    ["ABC", "DEF", "GHI", "J"],
  );
  assert.equal(
    layoutText("你好世界", { ...node, width: 20, wordBreak: "normal" }, measure).totalLines,
    2,
  );
  assert.equal(
    layoutText("你好世界", { ...node, width: 20, wordBreak: "keep-all" }, measure).totalLines,
    1,
  );
  assert.equal(
    layoutText("ABCDEFGHIJ", { ...node, wordBreak: "break-all", whiteSpace: "nowrap" }, measure)
      .totalLines,
    1,
  );
});

test("wrapping preserves emoji, combining characters and nonbreaking spaces", async () => {
  const { layoutText, graphemes } = await import("./text-layout");
  const node = {
    ...findNode(getTemplate("daily-word").root, "word")!,
    fontSize: 10,
    lineHeight: 1,
    width: 10,
    height: 200,
    wordBreak: "break-all" as const,
    overflow: "truncate" as const,
  };
  const measure = (text: string) => graphemes(text).length * 10;
  const text = "👩‍👩‍👧‍👦e\u0301👍🏽";
  assert.deepEqual(
    layoutText(text, node, measure).lines.map((line) => line.text),
    ["👩‍👩‍👧‍👦", "e\u0301", "👍🏽"],
  );
  const noBreak = layoutText(
    "hello\u00a0world",
    { ...node, width: 30, wordBreak: "normal" },
    measure,
  );
  assert.equal(noBreak.totalLines, 1);
  const punctuation = layoutText(
    "你好，世界",
    { ...node, width: 20, wordBreak: "normal" },
    measure,
  );
  assert.ok(punctuation.lines.every((line) => !line.text.startsWith("，")));
});

test("indent applies to each hard paragraph, not every wrapped line", async () => {
  const { layoutText, graphemes } = await import("./text-layout");
  const node = {
    ...findNode(getTemplate("daily-word").root, "word")!,
    fontSize: 10,
    lineHeight: 2,
    width: 40,
    height: 200,
    textIndent: 10,
    wordBreak: "break-all" as const,
    overflow: "truncate" as const,
  };
  const layout = layoutText("ABCDEFGH\nIJKLMNOP", node, (text) => graphemes(text).length * 10);
  assert.deepEqual(
    layout.lines.map((line) => line.indent),
    [10, 0, 0, 10, 0, 0],
  );
  assert.deepEqual(
    layout.lines.map((line) => line.text),
    ["ABC", "DEFG", "H", "IJK", "LMNO", "P"],
  );
  assert.equal(layout.lines[1].y - layout.lines[0].y, 20);
});

test("letter and word spacing participate in wrap measurement", async () => {
  const { layoutText, graphemes } = await import("./text-layout");
  const node = {
    ...findNode(getTemplate("daily-word").root, "word")!,
    fontSize: 10,
    lineHeight: 1,
    width: 50,
    height: 200,
    whiteSpace: "normal" as const,
    overflow: "truncate" as const,
  };
  const measure = (letter: number, word: number) => (text: string) =>
    graphemes(text).length * 10 +
    Math.max(0, graphemes(text).length - 1) * letter +
    (text.match(/ /g)?.length ?? 0) * word;
  assert.equal(layoutText("A B C", node, measure(0, 0)).totalLines, 1);
  assert.equal(layoutText("A B C", { ...node, wordSpacing: 10 }, measure(0, 10)).totalLines, 2);
  assert.equal(
    layoutText("ABCD", { ...node, width: 40, wordBreak: "break-all" }, measure(0, 0)).totalLines,
    1,
  );
  assert.equal(
    layoutText(
      "ABCD",
      { ...node, width: 40, wordBreak: "break-all", letterSpacing: 2 },
      measure(2, 0),
    ).totalLines,
    2,
  );
});

test("ellipsis uses the available width and final visible line", async () => {
  const { layoutText, graphemes } = await import("./text-layout");
  const node = {
    ...findNode(getTemplate("daily-word").root, "word")!,
    fontSize: 10,
    lineHeight: 1,
    width: 30,
    height: 10,
    whiteSpace: "nowrap" as const,
  };
  const measure = (text: string) => graphemes(text).length * 10;
  assert.equal(layoutText("hello", node, measure).lines[0].text, "he…");
  assert.equal(
    layoutText("abc\ndef", { ...node, width: 50, whiteSpace: "pre-wrap" }, measure).lines[0].text,
    "abc…",
  );
  const template = getTemplate("blank");
  assert.throws(() =>
    parseTemplate({
      ...template,
      root: { ...template.root, children: [{ ...createNode("Text"), overflow: "scroll" }] },
    }),
  );
});

test("typography serializes with validation and preserves legacy defaults", async () => {
  const template = getTemplate("daily-word");
  const node = findNode(template.root, "word")!;
  Object.assign(node, {
    lineHeight: 1.8,
    letterSpacing: 2,
    wordSpacing: 8,
    textIndent: 24,
    textDecoration: "underline line-through",
    whiteSpace: "pre-line",
    wordBreak: "keep-all",
  });
  const parsed = parseTemplate(JSON.parse(JSON.stringify(template)));
  assert.equal(findNode(parsed.root, "word")!.textIndent, 24);
  assert.equal(findNode(parsed.root, "word")!.textDecoration, "underline line-through");
  const invalid = structuredClone(template);
  findNode(invalid.root, "word")!.lineHeight = 0;
  assert.throws(() => parseTemplate(invalid));
  findNode(invalid.root, "word")!.lineHeight = 1;
  findNode(invalid.root, "word")!.wordBreak = "anything" as never;
  assert.throws(() => parseTemplate(invalid));
});

import { createNode, type Template, type WidgetNode } from "./model";
import { isColorValue, resolveColor, resolveNodeColors } from "./colors";
test("shape geometry round-trips independently from progress controls", () => {
  const template = getTemplate("blank");
  for (const geometry of ["rectangle", "ellipse", "line"] as const) {
    template.root.children = [{ ...createNode("Shape"), geometry }];
    assert.deepEqual(parseTemplate(JSON.parse(JSON.stringify(template))), template);
  }
  template.root.children![0].geometry = "triangle" as "line";
  assert.throws(() => parseTemplate(template), /geometry/);
  template.root.children = [
    { ...createNode("Control", 20, 20, { type: "progress" }), geometry: "ellipse" },
  ];
  assert.throws(() => parseTemplate(template), /geometry/);
});
test("color bindings validate values without evaluation or URL encoding", () => {
  assert.equal(
    resolveColor("${theme.primary}", { theme: { primary: "#12AbEF" } }, "#000000").color,
    "#12AbEF",
  );
  for (const value of [null, false, 0, {}, "red", "#123", "url(https://example.com)"]) {
    const result = resolveColor("${theme.primary}", { theme: { primary: value } }, "#123456");
    assert.equal(result.color, "#123456");
    assert.ok(result.error);
  }
  for (const value of ["${theme.primary || '#fff'}", "#${theme.hex}", "${constructor.name}"]) {
    assert.ok(resolveColor(value, {}, "#000000").error);
  }
  assert.equal(isColorValue("#123456"), true);
  assert.equal(isColorValue("${theme.primary}"), true);
  assert.equal(isColorValue("red"), false);
});
test("all node colors resolve from fresh data without changing exported bindings", () => {
  const node = {
    ...createNode("Shape"),
    backgroundColor: "${theme.fill}",
    borderColor: "${theme.stroke}",
    color: "${theme.text}",
    boxShadow: {
      offsetX: 0,
      offsetY: 2,
      blur: 4,
      spread: 0,
      color: "${theme.shadow}",
      opacity: 0.5,
    },
  };
  const before = structuredClone(node);
  const resolved = resolveNodeColors(node, {
    theme: { fill: "#112233", stroke: "#445566", text: "#778899", shadow: "#000000" },
  });
  assert.equal(resolved.backgroundColor, "#112233");
  assert.equal(resolved.borderColor, "#445566");
  assert.equal(resolved.color, "#778899");
  assert.equal(resolved.boxShadow!.color, "#000000");
  assert.deepEqual(node, before);
  assert.equal(resolveNodeColors(node, { theme: { fill: "#abcdef" } }).backgroundColor, "#abcdef");
  const template = getTemplate("blank");
  template.root.children = [node];
  assert.deepEqual(parseTemplate(JSON.parse(JSON.stringify(template))), template);
  template.root.children[0].backgroundColor = "url(https://example.com)";
  assert.throws(() => parseTemplate(template), /颜色/);
});

import {
  resolveLayout,
  layoutEntries,
  boxPatch,
  canNudgeSelection,
  contentExtent,
  scrollPosition,
  topSelection,
  movePatch,
} from "./layout";
import { frameNodes, alignNodes } from "./selection";
function containerFixture(): Template {
  const template = getTemplate("blank");
  template.root.children = [
    {
      ...createNode("Frame", 20, 20),
      id: "outer",
      width: 240,
      height: 180,
      children: [
        {
          ...createNode("Frame"),
          id: "inner",
          positionMode: "position" as const,
          left: "25%",
          top: "25%",
          width: "50%",
          height: "50%",
          overflow: "auto",
          children: [
            {
              ...createNode("Shape"),
              id: "leaf",
              positionMode: "position" as const,
              left: "50%",
              top: 0,
              width: "50%",
              height: "50%",
            },
            { ...createNode("Shape", 0, 100), id: "over", width: 120, height: 40 },
          ],
        },
      ],
    },
  ];
  return template;
}
test("nested containers resolve percentages against the immediate parent and do not grow", () => {
  const template = containerFixture(),
    root = resolveLayout(template.root);
  const inner = findNode(root, "inner")!,
    leaf = findNode(root, "leaf")!;
  assert.deepEqual([inner.x, inner.y, inner.width, inner.height], [60, 45, 120, 90]);
  assert.deepEqual([leaf.x, leaf.y, leaf.width, leaf.height], [60, 0, 60, 45]);
  assert.deepEqual([findNode(root, "outer")!.width, findNode(root, "outer")!.height], [240, 180]);
  assert.deepEqual(parseTemplate(JSON.parse(JSON.stringify(template))), template);
  const resized = resolveLayout(updateNode(template.root, "outer", { width: 200 }));
  assert.equal(findNode(resized, "inner")!.width, 100);
  assert.equal(findNode(resized, "leaf")!.width, 50);
});
test("right and bottom anchor fixed sizes and preserve units through geometry edits", () => {
  const node = {
    ...createNode("Shape"),
    width: "10%" as const,
    height: "10%" as const,
    positionMode: "position" as const,
    right: "10%" as const,
    bottom: "10%" as const,
  };
  const resolved = resolveLayout(node, 360, 270, false);
  assert.deepEqual([resolved.x, resolved.y, resolved.width, resolved.height], [288, 216, 36, 27]);
  const patch = boxPatch(
    node,
    { width: 360, height: 270 },
    { x: 300, y: 220, width: 36, height: 27 },
  );
  assert.ok(Math.abs(parseFloat(String(patch.right)) - 6.666667) < 1e-6);
  assert.equal(patch.width, "10%");
  assert.equal(patch.height, "10%");
  const both = resolveLayout({ ...node, left: 5, top: 6 }, 360, 270, false);
  assert.equal(both.x, 5);
  assert.equal(both.y, 6);
});
test("percentage positioning disables arrow nudges but percentage dimensions alone do not", () => {
  const template = getTemplate("blank");
  template.root.children = [
    { ...createNode("Shape"), id: "percent", positionMode: "position", left: "25%" },
    { ...createNode("Shape"), id: "pixels", positionMode: "position", left: 10, width: "50%" },
  ];
  assert.equal(canNudgeSelection(template.root, ["percent"]), false);
  assert.equal(canNudgeSelection(template.root, ["pixels"]), true);
  assert.equal(canNudgeSelection(template.root, ["pixels", "percent"]), false);
  assert.equal(canNudgeSelection(template.root, [template.root.id]), false);
});
test("container overflow measures direct child bounds and clamps transient scroll", () => {
  const node = resolveLayout(containerFixture().root).children![0].children![0];
  assert.deepEqual(contentExtent(node), { width: 120, height: 140 });
  assert.deepEqual(scrollPosition(node, { x: 10, y: 999 }), { x: 0, y: 50 });
  assert.deepEqual(scrollPosition({ ...node, overflow: "hidden" }, { x: 10, y: 30 }), {
    x: 0,
    y: 0,
  });
  const entries = layoutEntries(containerFixture().root, { inner: { x: 0, y: 999 } });
  assert.equal(entries.find((e) => e.node.id === "over")!.bounds.y, 115);
});
test("grouping preserves rotated nested nodes and rebases percent dimensions", () => {
  const template = containerFixture();
  template.root.children!.push({
    ...createNode("Shape", 290, 200),
    id: "other",
    width: 30,
    height: 20,
    rotation: 20,
  });
  template.root.children![0].rotation = 15;
  const ids = ["leaf", "other"],
    before = layoutEntries(template.root);
  const result = frameNodes(template.root, ids)!;
  assert.equal(result.frame.kind, "Frame");
  assert.equal(result.frame.children!.length, 2);
  const after = layoutEntries(result.root);
  for (const id of ids) {
    const a = before.find((e) => e.node.id === id)!.matrix,
      b = after.find((e) => e.node.id === id)!.matrix;
    for (const key of ["a", "b", "c", "d", "e", "f"] as const)
      assert.ok(Math.abs(a[key] - b[key]) < 1e-5, `${id} ${key}`);
  }
  assert.equal(typeof result.frame.children!.find((n) => n.id === "leaf")!.width, "string");
  const grouped = frameNodes(result.root, [result.frame.id, "other"]);
  assert.equal(grouped, undefined);
});
test("four-way alignment keeps the first selection stationary through rotated parents", () => {
  const template = containerFixture();
  template.root.children![0].rotation = 20;
  template.root.children!.push({
    ...createNode("Shape", 280, 200),
    id: "anchor",
    width: 30,
    height: 40,
  });
  for (const direction of ["left", "right", "top", "bottom"] as const) {
    const next = alignNodes(template.root, ["anchor", "leaf"], direction),
      entries = layoutEntries(next);
    const a = entries.find((e) => e.node.id === "anchor")!.bounds,
      b = entries.find((e) => e.node.id === "leaf")!.bounds;
    const edge = (box: typeof a) =>
      direction === "left"
        ? box.x
        : direction === "right"
          ? box.x + box.width
          : direction === "top"
            ? box.y
            : box.y + box.height;
    assert.ok(Math.abs(edge(a) - edge(b)) < 1e-5);
    assert.equal(findNode(next, "anchor")!.x, 280);
  }
  assert.deepEqual(topSelection(template.root, ["leaf", "outer", "inner", "anchor"]), [
    "outer",
    "anchor",
  ]);
});
test("pixel anchored nodes nudge in world axes even inside rotated containers", () => {
  const template = containerFixture();
  template.root.children![0].rotation = 90;
  const raw = findNode(template.root, "leaf")!;
  raw.left = 10;
  raw.top = 10;
  const patch = movePatch(template.root, "leaf", { x: 5, y: 0 });
  assert.ok(Math.abs(Number(patch.left) - 10) < 1e-8);
  assert.ok(Math.abs(Number(patch.top) - 5) < 1e-8);
  assert.equal(patch.width, "50%");
});
test("layout import rejects malformed units and root percentages", () => {
  for (const value of ["50vh", "calc(100% - 20px)", "-5%", "NaN", 0]) {
    const template = getTemplate("blank");
    template.root.children = [{ ...createNode("Shape"), width: value as never }];
    assert.throws(() => parseTemplate(template), /布局/);
  }
  const template = getTemplate("blank");
  template.root.width = "100%" as never;
  assert.throws(() => parseTemplate(template), /Panel/);
});

test("group undo restores ordered selection and redo restores the created group", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const original = useDesigner.getState();
  try {
    const template = getTemplate("blank");
    template.root.children = [
      { ...createNode("Shape"), id: "first" },
      { ...createNode("Shape", 100, 100), id: "second" },
    ];
    useDesigner.getState().load(template);
    useDesigner.getState().selectMany(["second", "first"]);
    useDesigner.getState().frameSelected();
    const groupId = useDesigner.getState().selectedId;
    assert.deepEqual(useDesigner.getState().selectedIds, [groupId]);
    useDesigner.getState().undo();
    assert.deepEqual(useDesigner.getState().selectedIds, ["second", "first"]);
    assert.equal(useDesigner.getState().selectedId, "second");
    useDesigner.getState().redo();
    assert.deepEqual(useDesigner.getState().selectedIds, [groupId]);
    useDesigner.getState().deleteSelected();
    useDesigner.getState().undo();
    assert.deepEqual(useDesigner.getState().selectedIds, [groupId]);
  } finally {
    useDesigner.setState(original, true);
  }
});

import { marqueeBounds, marqueeSelection } from "./layout";
test("marquee drag direction switches full containment and crossing selection", () => {
  const template = getTemplate("blank");
  template.root.children = [{ ...createNode("Shape", 60, 60), id: "a", width: 80, height: 60 }];
  const forward = marqueeBounds({ x: 20, y: 20 }, { x: 80, y: 80 });
  const reverse = marqueeBounds({ x: 80, y: 80 }, { x: 20, y: 20 });
  assert.equal(forward.mode, "contain");
  assert.equal(reverse.mode, "intersect");
  assert.deepEqual(marqueeSelection(template.root, forward, {}, forward.mode), []);
  assert.deepEqual(marqueeSelection(template.root, reverse, {}, reverse.mode), ["a"]);
  assert.deepEqual(marqueeSelection(template.root, { x: 50, y: 50, width: 100, height: 80 }), [
    "a",
  ]);
  assert.deepEqual(
    marqueeSelection(template.root, { x: 200, y: 200, width: 10, height: 10 }, {}, "intersect"),
    [],
  );
});
test("crossing marquee tests rotated node polygons instead of empty bounding-box corners", () => {
  const template = getTemplate("blank");
  template.root.children = [
    { ...createNode("Shape", 100, 100), id: "rotated", width: 80, height: 40, rotation: 45 },
  ];
  assert.deepEqual(
    marqueeSelection(template.root, { x: 98, y: 78, width: 2, height: 2 }, {}, "intersect"),
    [],
  );
  assert.deepEqual(
    marqueeSelection(template.root, { x: 138, y: 118, width: 4, height: 4 }, {}, "intersect"),
    ["rotated"],
  );
});
test("crossing marquee excludes intersections with content clipped outside its container", () => {
  const template = getTemplate("blank");
  template.root.children = [
    {
      ...createNode("Frame", 0, 0),
      id: "frame",
      width: 100,
      height: 100,
      children: [{ ...createNode("Shape", 80, 20), id: "child", width: 80, height: 50 }],
    },
  ];
  assert.deepEqual(
    marqueeSelection(template.root, { x: 130, y: 30, width: 10, height: 10 }, {}, "intersect"),
    [],
  );
  template.root.children[0].rotation = 25;
  const entries = layoutEntries(template.root),
    entry = entries.find((item) => item.node.id === "child")!;
  const all = { x: -100, y: -100, width: 600, height: 600 };
  assert.deepEqual(marqueeSelection(template.root, all), ["frame"]);
  assert.ok(entry.bounds.width > 0);
});

import { imageFit } from "./image-fit";
import { validateConstants } from "./constants";

test("template constants resolve sizes, colors and text without rewriting references", () => {
  const template = getTemplate("daily-word");
  template.root.constants = {
    card: { type: "size", value: "50%" },
    primary: { type: "color", value: "#123456" },
    title: { type: "text", value: "Constant title" },
  };
  template.root.children = [
    { ...createNode("Text"), width: "$card", content: "$title", color: "$primary" },
  ];
  const parsed = parseTemplate(template);
  const resolved = resolveLayout(parsed.root);
  assert.equal(resolved.children![0].width, template.root.width / 2);
  assert.equal(resolved.children![0].color, "#123456");
  assert.equal(resolved.children![0].content, "Constant title");
  assert.equal(parsed.root.children![0].width, "$card");
  parsed.root.constants!.card.value = "120px";
  assert.equal(resolveLayout(parsed.root).children![0].width, 120);
  assert.equal(parsed.root.children![0].width, "$card");
});

test("constants validate definitions and provide deterministic missing or mismatched fallbacks", () => {
  assert.throws(() => validateConstants({ invalid: { type: "color", value: "red" } }));
  assert.throws(() => validateConstants(JSON.parse('{"constructor":{"type":"text","value":"x"}}')));
  const template = getTemplate("daily-word");
  template.root.children = [
    { ...createNode("Text"), width: "$missing", content: "$missing", color: "$missing" },
  ];
  const node = resolveLayout(parseTemplate(template).root).children![0];
  assert.deepEqual([node.width, node.content, node.color], [1, "", "#000000"]);
  template.root.constants = { missing: { type: "text", value: "100" } };
  assert.equal(resolveLayout(template.root).children![0].width, 1);
});

test("moving a constant-sized node preserves size references, resizing detaches only the changed size", () => {
  const template = getTemplate("daily-word");
  template.root.constants = { size: { type: "size", value: "100" } };
  const child = { ...createNode("Text"), width: "$size" as const, height: "$size" as const };
  template.root.children = [child];
  const moved = movePatch(template.root, child.id, { x: 5, y: 0 });
  assert.deepEqual([moved.width, moved.height], ["$size", "$size"]);
  const resized = boxPatch(
    child,
    template.root,
    { x: child.x, y: child.y, width: 120, height: 100 },
    template.root.constants,
  );
  assert.deepEqual([resized.width, resized.height], [120, "$size"]);
});

test("image object-fit centers and sizes images for all five modes", () => {
  assert.deepEqual(imageFit(200, 100, 100, 100, "contain"), {
    x: 0,
    y: 25,
    width: 100,
    height: 50,
  });
  assert.deepEqual(imageFit(200, 100, 100, 100, "cover"), {
    x: -50,
    y: 0,
    width: 200,
    height: 100,
  });
  assert.deepEqual(imageFit(200, 100, 100, 100, "fill"), { x: 0, y: 0, width: 100, height: 100 });
  assert.deepEqual(imageFit(20, 10, 100, 100, "none"), { x: 40, y: 45, width: 20, height: 10 });
  assert.deepEqual(imageFit(20, 10, 100, 100, "scale-down"), imageFit(20, 10, 100, 100, "none"));
  const template = getTemplate("daily-word");
  template.root.children = [{ ...createNode("Img"), objectFit: "contain" }];
  assert.equal(parseTemplate(template).root.children![0].objectFit, "contain");
  assert.throws(() =>
    parseTemplate({
      ...template,
      root: {
        ...template.root,
        children: [{ ...template.root.children![0], objectFit: "stretch" }],
      },
    }),
  );
});

import { defaultSvg, svgMarkup, validateSvg } from "./svg";

test("nested percentage sizes and anchors use the padded parent content box", () => {
  const template = getTemplate("blank");
  template.root.padding = 20;
  template.root.children = [
    {
      ...createNode("Frame", 0, 0),
      id: "padded",
      width: "100%",
      height: "100%",
      padding: 10,
      children: [
        {
          ...createNode("Shape", 0, 0),
          id: "inside",
          width: "50%",
          height: "50%",
          positionMode: "position" as const,
          right: "0%",
          bottom: "0%",
        },
      ],
    },
  ];
  const root = resolveLayout(parseTemplate(template).root),
    group = root.children![0],
    child = group.children![0];
  assert.deepEqual(
    [group.x, group.y, group.width, group.height].map((n) => Math.round(n * 1e6) / 1e6),
    [20, 20, 320, 230],
  );
  assert.deepEqual(
    [child.x, child.y, child.width, child.height].map((n) => Math.round(n * 1e6) / 1e6),
    [160, 115, 150, 105],
  );
  const patch = boxPatch(template.root.children[0].children![0], group, child);
  assert.deepEqual(
    [patch.width, patch.height, patch.right, patch.bottom],
    ["50%", "50%", "0%", "0%"],
  );
  const moved = movePatch(template.root, "inside", { x: -5, y: -5 });
  const changed = resolveLayout(updateNode(template.root, "inside", moved)).children![0]
    .children![0];
  assert.deepEqual(
    [changed.x, changed.y, changed.width].map((n) => Math.round(n * 1e4) / 1e4),
    [155, 110, 150],
  );
});

test("grouping inside a padded parent preserves world positions and undoable original units", () => {
  const template = getTemplate("blank");
  template.root.padding = 20;
  template.root.children = [
    { ...createNode("Shape", 10, 20), id: "a", width: "25%", height: 30 },
    { ...createNode("Shape", 150, 80), id: "b", width: "25%", height: 30 },
  ];
  const before = layoutEntries(template.root);
  const grouped = frameNodes(template.root, ["a", "b"])!;
  const after = layoutEntries(grouped.root);
  for (const id of ["a", "b"]) {
    const actual = after.find((e) => e.node.id === id)!.bounds;
    const expected = before.find((e) => e.node.id === id)!.bounds;
    for (const key of ["x", "y", "width", "height"] as const)
      assert.ok(Math.abs(actual[key] - expected[key]) < 1e-5);
  }
  assert.equal(grouped.frame.name, "框架");
});

test("template JSON includes mock results and constants and load restores both", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const previous = useDesigner.getState();
  try {
    const template = getTemplate("blank");
    template.fields = { quote: { word: "Imported", count: 0, enabled: false } };
    template.root.constants = { primary: { type: "color", value: "#123456" } };
    const imported = parseTemplate(JSON.parse(JSON.stringify(template)));
    useDesigner.getState().load(imported);
    assert.deepEqual(useDesigner.getState().data, template.fields);
    assert.deepEqual(JSON.parse(useDesigner.getState().mockText), template.fields);
    assert.deepEqual(useDesigner.getState().template.root.constants, template.root.constants);
    useDesigner.getState().load(getTemplate("blank"));
    assert.notDeepEqual(useDesigner.getState().data, template.fields);
    assert.throws(() => parseTemplate({ ...template, fields: [] }));
  } finally {
    useDesigner.setState(previous, true);
  }
});

test("layer deletion removes only the requested subtree and preserves unrelated selection", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const previous = useDesigner.getState();
  try {
    const template = getTemplate("blank");
    template.root.children = [
      { ...createNode("Frame"), id: "frame", children: [{ ...createNode("Text"), id: "child" }] },
      { ...createNode("Text"), id: "other" },
    ];
    useDesigner.getState().load(template);
    useDesigner.getState().select("other");
    useDesigner.getState().deleteNode("frame");
    assert.equal(findNode(useDesigner.getState().template.root, "child"), undefined);
    assert.equal(useDesigner.getState().selectedId, "other");
    useDesigner.getState().undo();
    assert.ok(findNode(useDesigner.getState().template.root, "child"));
    const unchanged = useDesigner.getState().template;
    useDesigner.getState().deleteNode(template.root.id);
    assert.equal(useDesigner.getState().template, unchanged);
    useDesigner.getState().select("child");
    useDesigner.getState().deleteNode("frame");
    assert.equal(useDesigner.getState().selectedId, template.root.id);
  } finally {
    useDesigner.setState(previous, true);
  }
});

test("SVG paths serialize with configurable colors and reject markup or external resources", () => {
  const template = getTemplate("blank");
  template.root.children = [{ ...createNode("Svg"), color: "#ff0000" }];
  assert.deepEqual(parseTemplate(template).root.children![0].svg, defaultSvg);
  assert.match(svgMarkup(defaultSvg, "#ff0000"), /fill="#ff0000"/);
  assert.match(svgMarkup(defaultSvg, '" onload="alert(1)'), /fill="#000000"/);
  assert.throws(() =>
    validateSvg({
      ...defaultSvg,
      paths: [{ ...defaultSvg.paths[0], d: '\"/><script>alert(1)</script>' }],
    }),
  );
  assert.throws(() =>
    validateSvg({
      ...defaultSvg,
      paths: [{ ...defaultSvg.paths[0], transform: "url(https://example.com)" }],
    }),
  );
  assert.throws(() => validateSvg({ ...defaultSvg, viewBox: [0, 0, 0, 24] }));
  assert.throws(() =>
    parseTemplate({
      ...template,
      root: {
        ...template.root,
        children: [{ ...template.root.children![0], svg: { ...defaultSvg, paths: [] } }],
      },
    }),
  );
});

import { createPresetNode, presetGroups } from "./node-presets";
import { hasTextContent, isProgressNode } from "./node-types";

test("palette groups expose the concrete presets and persist each subtype", () => {
  assert.deepEqual(
    presetGroups.map((group) => [group.label, group.items.map((item) => item.label)]),
    [
      ["元素", ["文本", "图片", "SVG"]],
      ["形状", ["直线", "椭圆", "矩形"]],
      ["控件", ["按钮", "进度条", "进度环"]],
      ["容器", ["框架"]],
    ],
  );
  for (const group of presetGroups)
    for (const preset of group.items) {
      const template = getTemplate("blank");
      const node = createPresetNode(preset.id, 12, 34);
      template.root.children = [node];
      const parsed = parseTemplate(template).root.children![0];
      assert.equal(parsed.kind, preset.kind);
      assert.equal(parsed.name, preset.label);
      assert.deepEqual([parsed.x, parsed.y], [12, 34]);
      if ("variant" in preset)
        for (const [key, value] of Object.entries(preset.variant))
          assert.equal(parsed[key as keyof WidgetNode], value);
    }
  const progress = createPresetNode("progress-bar");
  assert.equal(isProgressNode(progress), true);
  assert.equal(hasTextContent(progress), false);
  assert.equal(progress.action, undefined);
  assert.equal(progress.content, undefined);
  assert.equal(progress.fontSize, undefined);
  assert.equal(hasTextContent(createPresetNode("button")), true);
});

test("progress presets create through the store with one undo frame and retain exact type on redo", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const previous = useDesigner.getState();
  try {
    useDesigner.getState().load(getTemplate("blank"));
    useDesigner.getState().add("progress-ring", 10, 20);
    const id = useDesigner.getState().selectedId;
    const node = findNode(useDesigner.getState().template.root, id)!;
    assert.deepEqual([node.kind, node.type, node.shape], ["Control", "progress", "circle"]);
    assert.equal(useDesigner.getState().past.length, 1);
    useDesigner.getState().undo();
    assert.equal(findNode(useDesigner.getState().template.root, id), undefined);
    useDesigner.getState().redo();
    assert.equal(findNode(useDesigner.getState().template.root, id)!.shape, "circle");
  } finally {
    useDesigner.setState(previous, true);
  }
});

test("subtype validation rejects progress shapes on text and non-progress controls", () => {
  const template = getTemplate("blank");
  for (const node of [
    { ...createPresetNode("text"), shape: "bar" },
    { ...createPresetNode("button"), shape: "circle" },
    { ...createPresetNode("progress-bar"), shape: "vertical" },
    { ...createPresetNode("text"), type: "progress" },
  ]) {
    assert.throws(() =>
      parseTemplate({ ...template, root: { ...template.root, children: [node] } }),
    );
  }
});

import { unframeNodes } from "./selection";

test("unframe preserves rotated and padded nested node geometry, percent anchors and opacity", () => {
  const template = getTemplate("blank");
  template.root.padding = 12;
  template.root.children = [
    {
      ...createPresetNode("frame"),
      id: "outer",
      width: 300,
      height: 230,
      rotation: 17,
      padding: 9,
      children: [
        {
          ...createPresetNode("frame"),
          id: "remove",
          width: 180,
          height: 140,
          rotation: 23,
          padding: 7,
          opacity: 0.6,
          children: [
            {
              ...createPresetNode("frame"),
              id: "keep",
              width: "35%",
              height: "50%",
              positionMode: "position" as const,
              right: "10%",
              bottom: "20%",
              rotation: 11,
              opacity: 0.5,
              children: [
                {
                  ...createPresetNode("text"),
                  id: "leaf",
                  width: "70%",
                  height: 20,
                  binding: "quote.title",
                },
              ],
            },
          ],
        },
      ],
    },
  ];
  const snapshot = JSON.stringify(template.root),
    before = layoutEntries(template.root);
  const result = unframeNodes(template.root, ["remove"])!;
  assert.equal(findNode(result.root, "remove"), undefined);
  assert.deepEqual(result.selectedIds, ["keep"]);
  assert.equal(findNode(result.root, "keep")!.opacity, 0.3);
  assert.equal(findNode(result.root, "leaf")!.binding, "quote.title");
  const after = layoutEntries(result.root);
  for (const id of ["keep", "leaf"]) {
    const a = before.find((entry) => entry.node.id === id)!,
      b = after.find((entry) => entry.node.id === id)!;
    for (const key of ["a", "b", "c", "d", "e", "f"] as const)
      assert.ok(Math.abs(a.matrix[key] - b.matrix[key]) < 1e-4, `${id} ${key}`);
    assert.ok(Math.abs(a.node.width - b.node.width) < 1e-4);
    assert.ok(Math.abs(a.node.height - b.node.height) < 1e-4);
  }
  assert.equal(JSON.stringify(template.root), snapshot);
  assert.ok(parseTemplate({ ...template, root: result.root as Template["root"] }));
});

test("unframe uses the frame's current scroll offset while preserving remaining siblings", () => {
  const template = getTemplate("blank");
  template.root.children = [
    {
      ...createPresetNode("frame"),
      id: "scrolled",
      x: 30,
      y: 25,
      width: 160,
      height: 100,
      padding: 10,
      overflow: "scroll",
      rotation: 15,
      children: [
        { ...createPresetNode("rectangle"), id: "visible", x: 80, y: 120, width: 30, height: 20 },
        { ...createPresetNode("rectangle"), id: "far", x: 250, y: 220, width: 30, height: 20 },
      ],
    },
    { ...createPresetNode("text"), id: "sibling", x: 5, y: 5 },
  ];
  const scroll = { scrolled: { x: 40, y: 100 } },
    before = layoutEntries(template.root, scroll);
  const result = unframeNodes(template.root, ["scrolled"], scroll)!;
  const after = layoutEntries(result.root, scroll);
  for (const id of ["visible", "far", "sibling"])
    for (const key of ["a", "b", "c", "d", "e", "f"] as const)
      assert.ok(
        Math.abs(
          before.find((e) => e.node.id === id)!.matrix[key] -
            after.find((e) => e.node.id === id)!.matrix[key],
        ) < 1e-4,
      );
});

test("unframe keeps children in a contiguous paint-order block and lifts multiple frames", () => {
  const template = getTemplate("blank");
  template.root.children = [
    { ...createPresetNode("text"), id: "behind", zIndex: 1 },
    {
      ...createPresetNode("frame"),
      id: "a",
      zIndex: 2,
      children: [
        { ...createPresetNode("text"), id: "a-high", zIndex: 8 },
        { ...createPresetNode("text"), id: "a-low", zIndex: -8 },
      ],
    },
    {
      ...createPresetNode("frame"),
      id: "b",
      zIndex: 2,
      children: [{ ...createPresetNode("text"), id: "b-child", zIndex: -10 }],
    },
    { ...createPresetNode("text"), id: "front", zIndex: 3 },
  ];
  const result = unframeNodes(template.root, ["b", "front", "a"])!;
  assert.deepEqual(
    result.root.children!.map((node) => node.id),
    ["behind", "a-low", "a-high", "b-child", "front"],
  );
  assert.deepEqual(result.selectedIds, ["b-child", "front", "a-low", "a-high"]);
  for (const id of ["a-low", "a-high", "b-child"])
    assert.equal(findNode(result.root, id)!.zIndex, 2);
});

test("unframe only removes the selected outer level, supports empty frames and protects the root", () => {
  const template = getTemplate("blank");
  template.root.children = [
    {
      ...createPresetNode("frame"),
      id: "outer",
      children: [{ ...createPresetNode("frame"), id: "inner", children: [] }],
    },
  ];
  const result = unframeNodes(template.root, ["outer", "inner"])!;
  assert.equal(result.root.children![0].id, "inner");
  assert.deepEqual(result.selectedIds, ["inner"]);
  const empty = unframeNodes(result.root, ["inner"])!;
  assert.deepEqual(empty.root.children, []);
  assert.deepEqual(empty.selectedIds, []);
  assert.equal(unframeNodes(template.root, [template.root.id]), undefined);
  assert.equal(unframeNodes(template.root, ["missing"]), undefined);
});

test("unframe detaches percentage size constants when a new parent would change their displayed size", () => {
  const template = getTemplate("blank");
  template.root.constants = { width: { type: "size", value: "50%" } };
  template.root.children = [
    {
      ...createPresetNode("frame"),
      id: "container",
      width: 200,
      height: 100,
      children: [{ ...createPresetNode("text"), id: "child", width: "$width", height: 30 }],
    },
  ];
  const result = unframeNodes(template.root, ["container"])!;
  assert.equal(findNode(result.root, "child")!.width, 100);
  assert.deepEqual(result.root.constants, template.root.constants);
});

test("unframe is one undo step, restores selection on undo and selects lifted children on redo", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const previous = useDesigner.getState();
  try {
    useDesigner.setState({ preview: false });
    const template = getTemplate("blank");
    template.root.children = [
      {
        ...createPresetNode("frame"),
        id: "frame",
        children: [{ ...createPresetNode("text"), id: "child" }],
      },
    ];
    useDesigner.getState().load(template);
    useDesigner.getState().select("frame");
    useDesigner.getState().unframeSelected();
    assert.deepEqual(useDesigner.getState().selectedIds, ["child"]);
    assert.equal(useDesigner.getState().past.length, 1);
    useDesigner.getState().undo();
    assert.deepEqual(useDesigner.getState().selectedIds, ["frame"]);
    assert.equal(useDesigner.getState().template, template);
    useDesigner.getState().redo();
    assert.deepEqual(useDesigner.getState().selectedIds, ["child"]);
    assert.equal(findNode(useDesigner.getState().template.root, "frame"), undefined);
    const unchanged = useDesigner.getState().template;
    useDesigner.getState().unframeSelected();
    assert.equal(useDesigner.getState().template, unchanged);
    useDesigner.getState().undo();
    useDesigner.setState({ preview: true });
    useDesigner.getState().unframeSelected();
    assert.equal(useDesigner.getState().template, template);
  } finally {
    useDesigner.setState(previous, true);
  }
});

import { round2, roundedLength } from "./numeric";
import { radiusValues, fittedRadii, rootRadiusCss } from "./border-radius";
import { positionModePatch } from "./layout";
import { zoomAt, fittedViewport } from "../../features/designer/viewport";

test("layout input rounding keeps two decimals for signed values and length units", () => {
  assert.deepEqual(
    [round2(1.005), round2(-1.235), round2(2.344), round2(-0.001)],
    [1.01, -1.24, 2.34, 0],
  );
  assert.equal(roundedLength("12.345%"), "12.35%");
  assert.equal(roundedLength("-12.345px"), "-12.35px");
  assert.equal(roundedLength("$size"), "$size");
});

test("position mode switches preserve parent content coordinates and ignore inactive anchors", () => {
  const template = getTemplate("blank");
  template.root.padding = 20;
  template.root.children = [
    {
      ...createPresetNode("frame"),
      id: "parent",
      width: 250,
      height: 200,
      padding: 12,
      rotation: 20,
      children: [
        {
          ...createPresetNode("rectangle"),
          id: "child",
          x: 20.125,
          y: 30.555,
          width: "50%",
          height: 30,
        },
      ],
    },
  ];
  const toPosition = positionModePatch(template.root, "child", "position");
  assert.deepEqual(
    [toPosition.positionMode, toPosition.left, toPosition.top],
    ["position", 20.13, 30.56],
  );
  const positioned = updateNode(template.root, "child", toPosition);
  const entry = layoutEntries(positioned).find((item) => item.node.id === "child")!;
  const toCoord = positionModePatch(positioned, "child", "coord");
  assert.deepEqual(
    [toCoord.x, toCoord.y, toCoord.left, toCoord.top],
    [20.13, 30.56, undefined, undefined],
  );
  const after = layoutEntries(updateNode(positioned, "child", toCoord)).find(
    (item) => item.node.id === "child",
  )!;
  assert.deepEqual(after.bounds, entry.bounds);
  const inactive = updateNode(template.root, "child", {
    positionMode: "coord",
    left: 999,
    top: 999,
  });
  assert.equal(layoutEntries(inactive).find((item) => item.node.id === "child")!.node.x, 32.125);
  assert.deepEqual(positionModePatch(template.root, template.root.id, "position"), {});
});

test("zoom keeps the pointer's logical point fixed, clamps zoom and fit returns to center", () => {
  const view = { zoom: 1.15, viewPan: { x: 35, y: -22 } },
    anchor = { x: -110, y: 190 };
  const next = zoomAt(view, anchor, 2.2);
  for (const key of ["x", "y"] as const)
    assert.ok(
      Math.abs(
        (anchor[key] - view.viewPan[key]) / view.zoom -
          (anchor[key] - next.viewPan[key]) / next.zoom,
      ) < 1e-9,
    );
  assert.equal(zoomAt(view, anchor, 100).zoom, 2.5);
  assert.equal(zoomAt(view, anchor, 0.001).zoom, 0.05);
  const fit = fittedViewport(600, 400, 4000, 4000);
  assert.deepEqual(fit.viewPan, { x: 0, y: 0 });
  assert.ok(fit.zoom * 4000 <= 304.00001);
});

test("corner radii use CSS clockwise ordering and normalize overlapping corners consistently", () => {
  assert.deepEqual(radiusValues(8), [8, 8, 8, 8]);
  assert.deepEqual(radiusValues([10, 20, 30, 40], -15), [0, 5, 15, 25]);
  assert.deepEqual(fittedRadii([100, 0, 0, 0], 100, 100), [100, 0, 0, 0]);
  assert.deepEqual(fittedRadii([80, 80, 0, 0], 100, 60), [50, 50, 0, 0]);
  assert.equal(rootRadiusCss([20, 10, 0, 5], 100, 50), "20% 10% 0% 5% / 40% 20% 0% 10%");
});

test("template validation round-trips four-corner radii and explicit position mode", () => {
  const template = getTemplate("blank");
  template.root.children = [
    {
      ...createPresetNode("image"),
      borderRadius: [10, 20, 30, 40],
      positionMode: "position",
      top: "10%",
      left: 20,
    },
  ];
  assert.deepEqual(parseTemplate(JSON.parse(JSON.stringify(template))), template);
  for (const radius of [[1, 2, 3], [-1, 0, 0, 0], [Infinity, 0, 0, 0], "20"])
    assert.throws(() =>
      parseTemplate({
        ...template,
        root: {
          ...template.root,
          children: [{ ...template.root.children![0], borderRadius: radius }],
        },
      }),
    );
  assert.throws(() =>
    parseTemplate({
      ...template,
      root: {
        ...template.root,
        children: [{ ...template.root.children![0], positionMode: "invalid" }],
      },
    }),
  );
});

import { panelGridPatch } from "./grid";
import { resolveRequest } from "./request-action";
import { constantReferences } from "./constants";

test("panel grid updates dimensions without changing children and validates integer bounds", () => {
  const template = getTemplate("blank");
  const patch = panelGridPatch(template.root, "columns", 6);
  assert.deepEqual(patch, { columns: 6, rows: 3, width: 540, height: 270, rotation: 0 });
  assert.equal(panelGridPatch(template.root, "rows", 20).rows, 12);
  template.root = { ...template.root, ...patch };
  assert.equal(parseTemplate(template).root.columns, 6);
  assert.throws(() => parseTemplate({ ...template, root: { ...template.root, rows: 1.5 } }));
});

test("request action injects URL, headers, typed JSON and constants without mutating input", () => {
  const action = {
    type: "request",
    method: "POST",
    url: "https://example.com/items/${query.id}?name=${query.name}",
    headers: { "X-Token": "Bearer ${query.token}", "X-Theme": "${$CONSTS.$primary}" },
    body: {
      count: "${query.count}",
      enabled: "${query.enabled}",
      record: "${query.record}",
      nil: "${query.nil}",
      title: "Hi ${query.name}",
    },
  } as const;
  const data = {
    query: {
      id: "a/b",
      name: "小 明",
      token: "demo",
      count: 0,
      enabled: false,
      record: { items: [1, 2] },
      nil: null,
    },
  };
  const result = resolveRequest(action, data, { primary: { type: "color", value: "#123456" } });
  assert.equal(result.request.url, "https://example.com/items/a%2Fb?name=%E5%B0%8F%20%E6%98%8E");
  assert.equal(result.request.headers["X-Token"], "Bearer demo");
  assert.equal(result.request.headers["X-Theme"], "#123456");
  assert.deepEqual(result.request.body, {
    count: 0,
    enabled: false,
    record: { items: [1, 2] },
    nil: null,
    title: "Hi 小 明",
  });
  assert.deepEqual(result.unresolved, []);
  assert.equal(action.body.count, "${query.count}");
  assert.equal(resolveRequest({ ...action, method: "GET" }, data).request.body, undefined);
  const template = getTemplate("blank");
  template.root.action = action;
  assert.equal(parseTemplate(template).root.action?.type, "request");
});

test("request action reports missing values and rejects invalid headers and URL", () => {
  const action = {
    type: "request",
    method: "POST",
    url: "https://example.com/${query.id}",
    headers: { "X-Test": "${query.value}" },
    body: { data: "${query.missing}" },
  } as const;
  assert.deepEqual(resolveRequest(action, {}).unresolved, [
    "query.id",
    "query.value",
    "query.missing",
  ]);
  assert.throws(() => resolveRequest({ ...action, url: "javascript:alert(1)" }, {}));
  assert.throws(() => resolveRequest(action, { query: { value: "a\r\nInjected: true" } }));
  assert.throws(() => resolveRequest({ ...action, headers: { "Bad Key": "x" } }, {}));
});

test("constant reference discovery covers nested nodes, shadows and request JSON", () => {
  const root = getTemplate("blank").root;
  root.constants = { primary: { type: "color", value: "#123456" } };
  root.children = [
    {
      ...createNode("Frame"),
      id: "f",
      name: "父框架",
      children: [{ ...createNode("Text"), id: "t", name: "引用文字", color: "$primary" }],
    },
    {
      ...createNode("Control"),
      id: "b",
      name: "请求按钮",
      action: {
        type: "request",
        method: "POST",
        url: "https://example.com",
        headers: {},
        body: { theme: "${$CONSTS.$primary}" },
      },
    },
  ];
  assert.deepEqual(
    constantReferences(root, "primary").map((node) => node.id),
    ["t", "b"],
  );
  root.children![1].action = {
    type: "request",
    method: "POST",
    url: "https://example.com",
    headers: { "X-Theme": "${ $CONSTS.$primary }" },
  };
  root.children![0].name = "$unused";
  assert.deepEqual(
    constantReferences(root, "primary").map((node) => node.id),
    ["t", "b"],
  );
  assert.deepEqual(constantReferences(root, "unused"), []);
});

test("one-decimal borders and transparent HEX colors validate and serialize", () => {
  const template = getTemplate("blank");
  template.root.borderWidth = 1.2;
  assert.equal(parseTemplate(template).root.borderWidth, 1.2);
  assert.throws(() =>
    parseTemplate({ ...template, root: { ...template.root, borderWidth: 1.23 } }),
  );
  assert.ok(isColorValue("#ffffff80"));
  assert.equal(resolveColor("#ffffff80", {}, "#000000").color, "#ffffff80");
});

import { copyNodes, pasteNodes, nodeFlags, reorderLayer } from "./editor-operations";
import { formatDateValue } from "./date-format";

test("copy/paste regenerates subtree IDs, preserves world geometry and is one undo step", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const template = getTemplate("blank");
  const frame = {
    ...createNode("Frame"),
    id: "copy-frame",
    name: "原框架",
    x: 40,
    y: 30,
    width: 200,
    height: 160,
    padding: 12,
    rotation: 20,
    children: [
      {
        ...createNode("Text"),
        id: "nested",
        name: "子节点",
        x: 20,
        y: 10,
        width: "50%" as const,
        content: "copy",
      },
    ],
  };
  template.root.children = [frame];
  const clipboard = copyNodes(template.root, [frame.id, "nested"])!;
  assert.deepEqual(clipboard.ids, [frame.id]);
  const result = pasteNodes(template.root, clipboard, frame.id)!;
  assert.equal(result.root.children!.length, 2);
  const pasted = result.root.children![1];
  assert.notEqual(pasted.id, frame.id);
  assert.notEqual(pasted.children![0].id, "nested");
  const before = layoutEntries(template.root).find((entry) => entry.node.id === frame.id)!.bounds;
  const after = layoutEntries(result.root).find((entry) => entry.node.id === pasted.id)!.bounds;
  assert.ok(Math.abs(after.x - before.x - 16) < 1e-6);
  assert.ok(Math.abs(after.y - before.y - 16) < 1e-6);
  assert.equal(pasted.children![0].width, "50%");
  assert.equal(copyNodes(template.root, [template.root.id]), undefined);
  const previous = useDesigner.getState();
  try {
    useDesigner.getState().load(template);
    useDesigner.getState().select(frame.id);
    assert.equal(useDesigner.getState().copySelected(), true);
    assert.equal(useDesigner.getState().pasteSelected(), true);
    assert.equal(useDesigner.getState().past.length, 1);
    useDesigner.getState().undo();
    assert.equal(useDesigner.getState().template, template);
    useDesigner.getState().redo();
    assert.equal(useDesigner.getState().template.root.children!.length, 2);
  } finally {
    useDesigner.setState(previous, true);
  }
});

test("paste converts nested rotated coordinates and preserves conflicting constant definitions", () => {
  const source = getTemplate("blank");
  source.root.constants = { theme: { type: "color", value: "#ff0000" } };
  source.root.children = [
    {
      ...createNode("Frame"),
      id: "source",
      x: 40,
      y: 30,
      width: 200,
      height: 150,
      padding: 10,
      rotation: 30,
      children: [
        {
          ...createNode("Text"),
          id: "source-child",
          name: "拷贝文字",
          x: 20,
          y: 20,
          width: 80,
          height: 30,
          color: "$theme",
          textMode: "dynamic",
          parseTextTemplate: true,
          textTemplate: "${$CONSTS.$theme}",
        },
      ],
    },
  ];
  const destination = getTemplate("blank");
  destination.root.constants = { theme: { type: "color", value: "#0000ff" } };
  destination.root.children = [
    {
      ...createNode("Frame"),
      id: "target",
      x: 10,
      y: 20,
      width: 180,
      height: 200,
      padding: 8,
      rotation: -15,
    },
  ];
  const result = pasteNodes(destination.root, copyNodes(source.root, ["source-child"])!, "target")!;
  const pasted = findNode(result.root, result.ids[0])!;
  assert.equal(pasted.color, "$theme_1");
  assert.equal(pasted.textTemplate, "${$CONSTS.$theme_1}");
  assert.equal(result.root.constants!.theme_1.value, "#ff0000");
  const before = layoutEntries(source.root).find(
    (entry) => entry.node.id === "source-child",
  )!.bounds;
  const after = layoutEntries(result.root).find((entry) => entry.node.id === pasted.id)!.bounds;
  assert.ok(Math.abs(after.x - before.x - 16) < 1e-6);
  assert.ok(Math.abs(after.y - before.y - 16) < 1e-6);
});

test("locking blocks edits, deletes and sorting; hidden descendants are excluded from selection", async () => {
  const { useDesigner } = await import("../../features/designer/state");
  const template = getTemplate("blank");
  template.root.children = [
    {
      ...createNode("Frame"),
      id: "locked",
      locked: true,
      children: [{ ...createNode("Text"), id: "inside", x: 10, y: 10 }],
    },
    { ...createNode("Text"), id: "hidden", hidden: true, x: 20, y: 20 },
    { ...createNode("Text"), id: "free", x: 30, y: 30 },
  ];
  assert.equal(nodeFlags(template.root, "inside").locked, true);
  const selected = marqueeSelection(template.root, { x: 0, y: 0, width: 360, height: 270 });
  assert.ok(
    !selected.includes("locked") && !selected.includes("inside") && !selected.includes("hidden"),
  );
  const previous = useDesigner.getState();
  try {
    useDesigner.getState().load(template);
    useDesigner.getState().select("inside");
    useDesigner.getState().patch("inside", { content: "changed" });
    useDesigner.getState().deleteSelected();
    assert.equal(useDesigner.getState().template, template);
    useDesigner.getState().toggleNodeFlag("locked", "locked");
    assert.equal(nodeFlags(useDesigner.getState().template.root, "inside").locked, false);
  } finally {
    useDesigner.setState(previous, true);
  }
  assert.equal(reorderLayer(template.root, "locked", "free"), template.root);
});

test("sibling reordering normalizes zIndex and protects parent boundaries", () => {
  const template = getTemplate("blank");
  template.root.children = [
    { ...createNode("Text"), id: "a", zIndex: 30 },
    { ...createNode("Text"), id: "b", zIndex: 2 },
    {
      ...createNode("Frame"),
      id: "f",
      zIndex: 10,
      children: [{ ...createNode("Text"), id: "nested" }],
    },
  ];
  const result = reorderLayer(template.root, "a", "b");
  assert.deepEqual(
    result.children!.map((node) => [node.id, node.zIndex]),
    [
      ["a", 0],
      ["b", 1],
      ["f", 2],
    ],
  );
  assert.equal(reorderLayer(template.root, "nested", "a"), template.root);
});

test("maximum lines truncates at the last allowed line with ellipsis and validates bounds", async () => {
  const { layoutText, graphemes } = await import("./text-layout");
  const node = {
    ...createNode("Text"),
    width: 100,
    height: 200,
    fontSize: 10,
    lineHeight: 1,
    maxLines: 2,
  };
  const result = layoutText("one\ntwo\nthree", node, (text) => graphemes(text).length * 10);
  assert.deepEqual(
    result.lines.map((line) => line.text),
    ["one", "two…"],
  );
  assert.equal(result.totalLines, 3);
  const template = getTemplate("blank");
  template.root.children = [node];
  assert.equal(parseTemplate(template).root.children![0].maxLines, 2);
  assert.throws(() =>
    parseTemplate({
      ...template,
      root: { ...template.root, children: [{ ...node, maxLines: 1.5 }] },
    }),
  );
});

test("date formatting accepts explicit ISO and timestamp units, timezone and invalid dates", () => {
  const display = {
    format: "YYYY-MM-DD HH:mm:ss",
    input: "iso",
    timeZone: "Asia/Shanghai",
  } as const;
  assert.equal(formatDateValue("2026-12-31T20:30:05Z", display), "2027-01-01 04:30:05");
  assert.equal(
    formatDateValue(0, { format: "YYYY-MM-DD HH:mm:ss", input: "seconds", timeZone: "UTC" }),
    "1970-01-01 00:00:00",
  );
  assert.equal(formatDateValue("2026-02-30", display), "无效日期");
  assert.equal(formatDateValue("2026-12-31T20:30:05", display), "无效日期");
  const template = getTemplate("blank");
  template.root.children = [
    { ...createNode("Text"), content: "2026-12-31T20:30:05Z", dateDisplay: display },
  ];
  assert.equal(nodeContent(template.root.children[0], {}), "2027-01-01 04:30:05");
  assert.deepEqual(parseTemplate(template).root.children![0].dateDisplay, display);
  assert.throws(() =>
    parseTemplate({
      ...template,
      root: {
        ...template.root,
        children: [
          { ...template.root.children![0], dateDisplay: { ...display, timeZone: "Bad/Zone" } },
        ],
      },
    }),
  );
});

test("text modes preserve legacy binding and resolve template constants with field fallbacks", () => {
  const template = getTemplate("daily-word");
  const content = "${quote.current}/${quote.all} ${$CONSTS.$unit}";
  const constants = { unit: { type: "text" as const, value: "件" } };
  const fallbacks = { "quote.current": 99, "quote.all": 64 };
  const data = { quote: { current: 0, all: null } };
  const legacy = {
    ...template.root.children![1],
    kind: "Text" as const,
    binding: "quote.current",
    content: "固定内容",
    parseTextTemplate: true,
  };
  const dynamic = { ...legacy, textMode: "dynamic" as const, textTemplate: content };
  assert.equal(nodeContent(legacy, data, constants, fallbacks), "0");
  assert.equal(nodeContent(dynamic, data, constants, fallbacks), "0/64 件");
  assert.equal(nodeContent({ ...dynamic, textMode: "fixed" }, data), "固定内容");
  assert.equal(nodeContent({ ...dynamic, parseTextTemplate: false }, data), "0");
  assert.equal(resolvePath({ quote: { all: "" } }, "quote.all", fallbacks), "");
  assert.equal(resolvePath({ quote: { all: false } }, "quote.all", fallbacks), false);

  const condition = { path: "quote.all", operator: "!=" as const, value: null };
  const node = { ...dynamic, visibilityCondition: condition };
  const parsed = parseTemplate({
    ...template,
    fieldFallbacks: fallbacks,
    root: { ...template.root, constants, children: [node] },
  });
  assert.deepEqual(parsed.fieldFallbacks, fallbacks);
  assert.deepEqual(parsed.root.children![0], node);
  assert.equal(applyVisibility(node, data).hidden, true);
  assert.equal(applyVisibility(node, { quote: { all: 0 } }).hidden, undefined);
  assert.equal(applyVisibility({ ...node, hidden: true }, { quote: { all: 64 } }).hidden, true);
  assert.equal(
    matchesVisibility({ ...condition, operator: "=", value: "" }, { quote: { all: "" } }),
    true,
  );
  assert.equal(
    matchesVisibility({ ...condition, operator: ">", value: 2 }, { quote: { all: 3 } }),
    true,
  );
  assert.equal(
    matchesVisibility({ ...condition, operator: ">", value: 2 }, { quote: { all: "3" } }),
    false,
  );
});

test("visibility distinguishes missing fields from null after JSON round-trip", () => {
  const template = getTemplate("daily-word");
  const condition = { path: "quote.word", operator: "=" as const };
  const node = { ...template.root.children![1], visibilityCondition: condition };
  const stored = JSON.stringify({ ...template, root: { ...template.root, children: [node] } });
  const restored = parseTemplate(JSON.parse(stored)).root.children![0].visibilityCondition!;

  assert.equal(matchesVisibility(restored, { quote: {} }), true);
  assert.equal(matchesVisibility(restored, { quote: { word: null } }), false);
  assert.equal(matchesVisibility({ ...restored, value: null }, { quote: {} }), false);
  assert.equal(matchesVisibility({ ...restored, value: null }, { quote: { word: null } }), true);
});

test("repeat frames expand resolved anchors with item scope and preserve the source tree", () => {
  const data = {
    quote: {
      title: "Global",
      list: [
        { name: "a", active: true },
        { name: "b", active: false },
      ],
    },
  };
  const template = parseTemplate({
    schemaVersion: 1,
    id: "repeat",
    name: "repeat",
    root: {
      id: "root",
      kind: "Panel",
      name: "Panel",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      paddingLeft: 20,
      paddingRight: 40,
      children: [
        {
          id: "frame",
          kind: "Frame",
          name: "Frame",
          x: 0,
          y: 0,
          width: "20%",
          height: 40,
          positionMode: "position",
          right: "50%",
          top: 10,
          repeat: { source: "quote.list", direction: "horizontal", gap: 10 },
          children: [
            {
              id: "text",
              kind: "Text",
              name: "Text",
              x: 0,
              y: 0,
              width: "100%",
              height: 20,
              binding: "name",
              visibilityCondition: { path: "active", operator: "=", value: true },
            },
          ],
        },
      ],
    },
  });
  const [first, second] = resolveRenderTree(template.root, data).children!;
  assert.deepEqual([first.x, second.x, first.y, second.y], [110, 180, 10, 10]);
  const firstText = first.children![0];
  const secondText = second.children![0];
  assert.equal(nodeContent(firstText, firstText.bindingData), "a");
  assert.equal(nodeContent(secondText, secondText.bindingData), "b");
  assert.equal(resolvePath(secondText.bindingData, "$root.quote.title"), "Global");
  assert.equal(resolvePath(secondText.bindingData, "quote.title"), undefined);
  assert.equal(firstText.hidden, false);
  assert.equal(secondText.hidden, true);
  assert.notEqual(firstText.instanceKey, secondText.instanceKey);
  assert.equal(template.root.children!.length, 1);
  assert.equal(resolveRenderTree(template.root, {}).children!.length, 0);
  assert.equal(
    resolveRenderTree(template.root, { quote: { list: [{ name: "a" }, 2] } }).children!.length,
    0,
  );
  assert.equal(resolveRenderTree(template.root, {}, true).children!.length, 1);
  const frame = template.root.children![0];
  frame.repeat!.direction = "vertical";
  assert.deepEqual(
    resolveRenderTree(template.root, data).children!.map(({ x, y }) => [x, y]),
    [
      [110, 10],
      [110, 60],
    ],
  );
  assert.equal(
    resolveRenderTree(template.root, { quote: { list: Array.from({ length: 51 }, () => ({})) } })
      .children!.length,
    50,
  );
  frame.children = [{ ...frame, id: "nested", children: [] }];
  assert.throws(() => parseTemplate(template), /仅支持单层框架/);
});

test("template packages compress the original UTF-8 JSON and reject corrupt archives", async () => {
  const template = getTemplate("daily-word");
  const json = JSON.stringify(template);
  const packed = await packTemplate(json);
  assert.deepEqual([...packed.slice(0, 4)], [0x50, 0x4b, 3, 4]);
  assert.ok(packed.byteLength < new TextEncoder().encode(json).byteLength);
  assert.deepEqual(parseTemplate(JSON.parse(await unpackTemplate(packed))), template);
  assert.equal(await unpackTemplate(new TextEncoder().encode(json)), json);
  await assert.rejects(unpackTemplate(packed.slice(0, 40)));
  await assert.rejects(packTemplate(" ".repeat(6 * 1024 * 1024 + 1)), /6 MiB/);
});

test("visible frame overflow extends its scrollable ancestor and allows selecting overflowing children", () => {
  const template = getTemplate("blank");
  template.root.overflow = "auto";
  const child = { ...createNode("Text", 90, 20), id: "outside", width: 50, height: 20 };
  const frame = {
    ...createNode("Frame", 260, 30),
    width: 70,
    height: 60,
    overflow: "visible" as const,
    children: [child],
  };
  template.root.children = [frame];
  assert.equal(parseTemplate(template).root.children![0].overflow, "visible");
  const root = resolveLayout(template.root);
  assert.equal(contentExtent(root).width, 400);
  assert.deepEqual(scrollPosition(root.children![0], { x: 30, y: 30 }), { x: 0, y: 0 });
  const box = { x: 352, y: 52, width: 5, height: 5 };
  assert.deepEqual(marqueeSelection(template.root, box, {}, "intersect"), ["outside"]);
  template.root.children = [{ ...frame, overflow: "hidden" }];
  assert.deepEqual(marqueeSelection(template.root, box, {}, "intersect"), []);
  assert.equal(contentExtent(resolveLayout(template.root)).width, 360);
});

test("text can preserve manual line breaks with wrapping off and show overflow without ellipsis", async () => {
  const { layoutText } = await import("./text-layout");
  const content = "abcdef\nxy";
  const node = {
    ...createNode("Text"),
    width: 30,
    height: 15,
    fontSize: 10,
    lineHeight: 1,
    maxLines: 1,
    whiteSpace: "pre-line" as const,
    textWrap: false,
    overflow: "none" as const,
  };
  const measure = (text: string) => text.length * 10;
  const full = layoutText(content, node, measure);
  assert.deepEqual(
    full.lines.map((line) => line.text),
    ["abcdef", "xy"],
  );
  assert.equal(full.truncated, false);
  const truncated = layoutText(content, { ...node, overflow: undefined }, measure);
  assert.deepEqual(
    truncated.lines.map((line) => line.text),
    ["ab…"],
  );
  assert.equal(truncated.truncated, true);
  const template = getTemplate("blank");
  template.root.children = [node];
  assert.equal(parseTemplate(template).root.children![0].textWrap, false);
});
