import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const session = await browser.newBrowserCDPSession();
const { targetId } = await session.send("Target.createTarget", {
  url: "about:blank",
  newWindow: true,
});
const context = browser.contexts()[0];
let page;
for (let attempt = 0; attempt < 30 && !page; attempt++) {
  await new Promise((r) => setTimeout(r, 100));
  for (const candidate of context.pages()) {
    const cdp = await context.newCDPSession(candidate);
    const { targetInfo } = await cdp.send("Target.getTargetInfo");
    await cdp.detach();
    if (targetInfo.targetId === targetId) page = candidate;
  }
}
assert.ok(page);
await mkdir("test-results", { recursive: true });
await writeFile("test-results/node-refinements-target.json", JSON.stringify({ targetId }));
const errors = [],
  passed = [];
page.on("pageerror", (e) => errors.push(e.message));
const input = (name) => page.getByLabel(name, { exact: true });
const tab = (name) => page.getByRole("tab", { name, exact: true });
const layer = (name) =>
  page
    .locator(".layer-select")
    .filter({ has: page.locator(".truncate", { hasText: new RegExp(`^${name}$`) }) });
async function fill(name, value) {
  await input(name).fill(value);
  await input(name).press("Tab");
}
async function exported() {
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  return JSON.parse(await unpackTemplate(await readFile(await (await wait).path())));
}
async function load(template) {
  await input("导入模板文件").setInputFiles({
    name: "refinements.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await expect(input("模板名称")).toHaveValue(template.name);
}
async function svgFile(svg) {
  await input("导入 SVG 图标").setInputFiles({
    name: "test-icon.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
}
async function pixel(x, y) {
  return page
    .locator(".canvas-artboard canvas")
    .first()
    .evaluate(
      (canvas, { x, y }) =>
        [
          ...canvas
            .getContext("2d")
            .getImageData(
              Math.round((x / 360) * canvas.width),
              Math.round((y / 270) * canvas.height),
              1,
              1,
            ).data,
        ].slice(0, 3),
      { x, y },
    );
}
async function point(x, y) {
  const b = await page.locator(".canvas-artboard").boundingBox();
  return { x: b.x + (x * b.width) / 360, y: b.y + (y * b.height) / 270 };
}
let backup;
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3000/");
  backup = await page.evaluate(() => localStorage.getItem("glimpse.designer.draft.v1"));
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  const top = page.locator(".designer-top-actions");
  const labels = await top.locator("button").allTextContents();
  assert.ok(labels.indexOf("导入模板") === labels.indexOf("导出模板") - 1);
  assert.equal(
    await page.locator(".designer-toolbar").getByRole("button", { name: /导入/ }).count(),
    0,
  );
  assert.equal(
    await top.getByRole("button", { name: "预览", exact: true }).locator(".ri-eye-line").count(),
    1,
  );
  assert.equal(await page.getByRole("button", { name: "添加框架节点", exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "添加SVG节点", exact: true }).count(), 1);
  passed.push("导入移至顶部导出左侧、眼睛预览图标及框架名称");
  const template = {
    schemaVersion: 1,
    id: "refinements",
    name: "节点细节验收",
    fields: { quote: { title: "测试模拟数据" } },
    root: {
      id: "root",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      padding: 20,
      backgroundColor: "#ffffff",
      constants: { primary: { type: "color", value: "#ff0000" } },
      children: [
        {
          id: "frame",
          kind: "Frame",
          name: "内层框架",
          x: 0,
          y: 0,
          width: "100%",
          height: "100%",
          padding: 10,
          backgroundColor: "#eeeeee",
          children: [
            {
              id: "shape",
              kind: "Shape",
              name: "百分比形状",
              x: 0,
              y: 0,
              width: "50%",
              height: 50,
              backgroundColor: "#ff0000",
              geometry: "rectangle",
            },
            {
              id: "other",
              kind: "Text",
              name: "另一节点",
              x: 180,
              y: 100,
              width: 80,
              height: 30,
              content: "保留",
            },
          ],
        },
      ],
    },
  };
  await load(template);
  await expect(page.locator(".layer-row")).toHaveCount(4);
  await tab("数据").click();
  assert.deepEqual(JSON.parse(await input("模拟查询数据 JSON").inputValue()), template.fields);
  await input("模拟查询数据 JSON").fill(
    JSON.stringify({ quote: { title: "随模板导出", count: 0, enabled: false } }),
  );
  const output = await exported();
  assert.equal(output.fields.quote.title, "随模板导出");
  assert.equal(output.root.constants.primary.value, "#ff0000");
  await load({ ...output, name: "导出再导入验收" });
  assert.deepEqual(JSON.parse(await input("模拟查询数据 JSON").inputValue()), output.fields);
  await input("模拟查询数据 JSON").fill("{");
  let downloads = 0;
  const onDownload = () => downloads++;
  page.on("download", onDownload);
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  await page.waitForTimeout(200);
  assert.equal(downloads, 0);
  page.off("download", onDownload);
  await input("模拟查询数据 JSON").fill(JSON.stringify(output.fields));
  await tab("设计").click();
  await layer("画板").click();
  await expect.poll(() => pixel(10, 50)).toEqual([255, 255, 255]);
  await expect.poll(() => pixel(25, 50)).toEqual([238, 238, 238]);
  await expect.poll(() => pixel(40, 50)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(175, 50)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(185, 50)).toEqual([238, 238, 238]);
  passed.push("嵌套 padding 内容区百分比宽度的真实画板边界");
  passed.push("模拟数据与常量导出、导入恢复以及无效 JSON 阻止导出");
  await layer("百分比形状").click();
  // At the stage top, the shortened handle must be visible and interactive.
  const center = await point(105, 55);
  const handle = await point(105, 30);
  handle.y -= 28;
  const rect = await page.locator(".canvas-artboard").boundingBox();
  assert.ok(handle.y >= rect.y);
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  const radius = center.y - handle.y;
  await page.mouse.move(center.x + radius * Math.SQRT1_2, center.y - radius * Math.SQRT1_2, {
    steps: 15,
  });
  await page.mouse.up();
  const rotation = Number(await input("旋转角度（°）").inputValue());
  assert.ok(rotation > 30 && rotation < 60, `rotation ${rotation}`);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(input("旋转角度（°）")).toHaveValue("0");
  passed.push("缩短一半的旋转手柄实际拖动、角度导出与撤销");
  await layer("百分比形状").click();
  const from = await point(100, 55);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 11.5, from.y + 5.75, { steps: 10 });
  await page.mouse.up();
  const moved = await exported();
  assert.equal(moved.root.children[0].children[0].width, "50%");
  assert.ok(Math.abs(moved.root.children[0].children[0].x - 10) < 1);
  assert.ok(Math.abs(moved.root.children[0].children[0].y - 5) < 1);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await layer("百分比形状").click();
  await layer("另一节点").click({ modifiers: ["Shift"] });
  const before = await page.locator(".canvas-artboard").screenshot();
  await page.getByRole("button", { name: "创建框架（Ctrl/⌘+F）", exact: true }).click();
  const grouped = await exported();
  assert.equal(grouped.root.children[0].children[0].kind, "Frame");
  assert.equal(grouped.root.children[0].children[0].name, "框架");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  passed.push("padding 下拖动保留百分比尺寸、创建框架及撤销");
  await layer("百分比形状").click();
  const row = page.locator(".layer-row").filter({ has: layer("另一节点") });
  await row.hover();
  await expect(row.locator(".layer-delete")).toHaveCSS("opacity", "1");
  await expect(row.locator("small")).toHaveCSS("visibility", "hidden");
  assert.equal(
    await page
      .locator(".layer-row")
      .filter({ has: layer("画板") })
      .locator(".layer-delete")
      .count(),
    0,
  );
  await row.locator(".layer-delete").click();
  assert.equal(await layer("另一节点").count(), 0);
  assert.equal(await input("名称").inputValue(), "百分比形状");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(layer("另一节点")).toHaveCount(1);
  passed.push("悬停类型处显示删除图标、根不可删、仅删目标且可撤销");
  await layer("画板").click();
  await page.getByRole("button", { name: "添加SVG节点", exact: true }).click();
  await fill("X", "200");
  await fill("Y", "0");
  await fill("宽度", "80");
  await fill("高度", "80");
  await svgFile(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g transform="translate(2 2)"><rect x="0" y="0" width="20" height="20" rx="2" fill="currentColor"/></g></svg>',
  );
  await input("图标颜色模式").selectOption("constant");
  await fill("图标颜色", "$primary");
  await layer("画板").click();
  await expect.poll(() => pixel(255, 60)).toEqual([255, 0, 0]);
  await layer("test-icon").click();
  await input("图标颜色模式").selectOption("fixed");
  await fill("图标颜色", "#0000ff");
  await layer("画板").click();
  await expect.poll(() => pixel(255, 60)).toEqual([0, 0, 255]);
  await layer("test-icon").click();
  const good = await exported();
  const icon = good.root.children.at(-1);
  assert.equal(icon.kind, "Svg");
  assert.equal(icon.svg.paths.length, 1);
  assert.equal(icon.color, "#0000ff");
  for (const bad of [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path style="fill:red" d="M0 0h20v20z"/></svg>',
  ]) {
    await svgFile(bad);
    await page.waitForTimeout(100);
    assert.deepEqual((await exported()).root.children.at(-1).svg, icon.svg);
  }
  const samples = [
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="4" ry="6"/><line x1="2" y1="12" x2="22" y2="12"/><polyline points="2,2 12,12 22,2"/><polygon points="2,22 12,12 22,22"/></svg>',
  ];
  for (const sample of samples) {
    await svgFile(sample);
    assert.equal((await exported()).root.children.at(-1).svg.paths.length, 5);
  }
  await load(good);
  await layer("test-icon").click();
  assert.equal(await input("图标颜色").inputValue(), "#0000ff");
  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  const restored = await exported();
  assert.deepEqual(restored.fields, good.fields);
  assert.deepEqual(restored.root.children.at(-1).svg, icon.svg);
  passed.push("SVG 图标导入、基本几何转换、固定/常量换色、像素预览、导出重导入与刷新恢复");
  passed.push("SVG 脚本、外部资源和样式表导入被拒绝且保留原图标");
  await layer("画板").click();
  await page.screenshot({ path: "test-results/node-refinements.png" });
  await tab("设计").click();
  await layer("test-icon").click();
  await page.screenshot({ path: "test-results/svg-node.png" });
  await page.waitForTimeout(800);
  if (backup !== undefined)
    await page.evaluate(
      (value) =>
        value === null
          ? localStorage.removeItem("glimpse.designer.draft.v1")
          : localStorage.setItem("glimpse.designer.draft.v1", value),
      backup,
    );
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/node-refinements.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
  console.log(JSON.stringify({ passed, errors }, null, 2));
} finally {
  await browser.close();
}
