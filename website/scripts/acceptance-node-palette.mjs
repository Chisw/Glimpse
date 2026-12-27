import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333", { noDefaults: true });
const session = await browser.newBrowserCDPSession();
const { targetId } = await session.send("Target.createTarget", {
  url: "about:blank",
  newWindow: true,
});
const context = browser.contexts()[0];
let page;
for (let attempt = 0; attempt < 30 && !page; attempt++) {
  await new Promise((resolve) => setTimeout(resolve, 100));
  for (const candidate of context.pages()) {
    const cdp = await context.newCDPSession(candidate);
    const { targetInfo } = await cdp.send("Target.getTargetInfo");
    await cdp.detach();
    if (targetInfo.targetId === targetId) page = candidate;
  }
}
assert.ok(page);
const errors = [],
  passed = [];
await page.addInitScript(() => {
  window.paletteDragEvents = [];
  for (const type of ["dragstart", "dragover", "drop", "dragend"])
    document.addEventListener(type, (event) => {
      if (type !== "dragover" || window.paletteDragEvents.length < 8)
        window.paletteDragEvents.push({
          type,
          target: event.target.className,
          value: event.dataTransfer?.getData("application/glimpse-node"),
        });
    });
});
page.on("pageerror", (error) => errors.push(error.message));
const input = (name) => page.getByLabel(name, { exact: true });
const tab = (name) => page.getByRole("tab", { name, exact: true });
const selectRoot = () => page.locator(".node-breadcrumb button").first().click();
const selectLayer = (name) =>
  page
    .locator(".layer-select")
    .filter({ has: page.locator(".truncate", { hasText: new RegExp(`^${name}$`) }) })
    .click();
async function exported() {
  await page.evaluate(() => {
    window.paletteExport = null;
    if (window.capturePaletteExport) return;
    window.capturePaletteExport = true;
    const make = URL.createObjectURL;
    URL.createObjectURL = function (blob) {
      if (blob.type === "application/zip")
        blob.arrayBuffer().then((bytes) => (window.paletteExport = Array.from(new Uint8Array(bytes))));
      return make.call(this, blob);
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && this.href.startsWith("blob:")) return;
      return click.call(this);
    };
  });
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  await page.waitForFunction(() => window.paletteExport !== null);
  return JSON.parse(await unpackTemplate(Uint8Array.from(await page.evaluate(() => window.paletteExport))));
}
async function load(template) {
  await input("导入模板文件").setInputFiles({
    name: "palette.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await expect(input("模板名称")).toHaveValue(template.name);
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
async function fill(name, value) {
  await input(name).fill(value);
  await input(name).press("Tab");
}
const presets = [
  ["文本", "Text", {}],
  ["图片", "Img", {}],
  ["SVG", "Svg", {}],
  ["直线", "Shape", { geometry: "line" }],
  ["椭圆", "Shape", { geometry: "ellipse" }],
  ["矩形", "Shape", { geometry: "rectangle" }],
  ["按钮", "Control", { type: "button" }],
  ["进度条", "Control", { type: "progress", shape: "bar" }],
  ["进度环", "Control", { type: "progress", shape: "circle" }],
  ["框架", "Frame", {}],
];
let backup;
try {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto("http://localhost:3000/");
  backup = await page.evaluate(() => localStorage.getItem("glimpse.designer.draft.v1"));
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  assert.deepEqual(await page.locator(".palette-category h3").allTextContents(), [
    "元素",
    "形状",
    "控件",
    "容器",
  ]);
  assert.deepEqual(
    await page.locator(".palette-button span").allTextContents(),
    presets.map(([name]) => name),
  );
  for (const [name, kind, variant] of presets) {
    console.log("PRESET", name);
    await selectRoot();
    await page.getByRole("button", { name: `添加${name}节点`, exact: true }).click();
    const node = (await exported()).root.children.at(-1);
    assert.equal(node.kind, kind);
    assert.equal(node.name, name);
    for (const [key, value] of Object.entries(variant)) assert.equal(node[key], value);
    await expect(page.locator(".node-breadcrumb button").last()).toHaveText(name);
    for (const label of ["形状类型", "类型", "Shape"]) assert.equal(await input(label).count(), 0);
    if (variant.type === "progress") {
      assert.equal(await input("静态内容").count(), 0);
      await expect(input("当前值")).toHaveCount(1);
    }
    await page.getByRole("button", { name: "撤销", exact: true }).click();
    assert.equal((await exported()).root.children.length, 0);
    await selectRoot();
    await page
      .getByRole("button", { name: `添加${name}节点`, exact: true })
      .dragTo(page.locator(".canvas-artboard"), { targetPosition: { x: 120, y: 140 } });
    await expect(page.locator(".layer-row")).toHaveCount(2);
    const dragged = (await exported()).root.children.at(-1);
    if (!dragged) {
      await page.screenshot({ path: "test-results/palette-drag-failure.png" });
      console.log(await page.evaluate(() => window.paletteDragEvents));
    }
    assert.ok(dragged, `drag did not create ${name}`);
    assert.equal(dragged.kind, kind);
    for (const [key, value] of Object.entries(variant)) assert.equal(dragged[key], value);
    assert.ok(
      Math.abs(dragged.x - 104) < 2 && Math.abs(dragged.y - 122) < 2,
      `drop ${name}: ${dragged.x},${dragged.y}`,
    );
    await page.getByRole("button", { name: "撤销", exact: true }).click();
  }
  passed.push("四类入口顺序及十种节点逐项点击、拖入、子类型与默认属性、单步撤销");
  passed.push("右侧无形状、控件或进度子类型下拉；进度不显示文字属性");
  await page.getByRole("button", { name: "预览", exact: true }).click();
  await expect(page.locator(".palette-button:disabled")).toHaveCount(presets.length);
  await page.getByRole("button", { name: "返回编辑", exact: true }).click();
  const fixture = {
    schemaVersion: 1,
    id: "palette-progress",
    name: "分类节点与进度控件验收",
    fields: { focus: { progress: 25 } },
    root: {
      id: "panel",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      backgroundColor: "#ffffff",
      children: [
        {
          id: "bar",
          kind: "Control",
          type: "progress",
          shape: "bar",
          name: "进度条",
          x: 20,
          y: 100,
          width: 160,
          height: 20,
          color: "#ff0000",
          backgroundColor: "#eeeeee",
          value: 0,
          max: 100,
          binding: "focus.progress",
        },
        {
          id: "ring",
          kind: "Control",
          type: "progress",
          shape: "circle",
          name: "进度环",
          x: 220,
          y: 20,
          width: 80,
          height: 80,
          color: "#ff0000",
          backgroundColor: "#eeeeee",
          value: 50,
          max: 100,
        },
      ],
    },
  };
  await load(fixture);
  await selectRoot();
  await expect.poll(() => pixel(40, 110)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(100, 110)).toEqual([238, 238, 238]);
  await expect.poll(() => pixel(295, 60)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(225, 60)).toEqual([238, 238, 238]);
  await tab("数据").click();
  await input("模拟查询数据 JSON").fill(JSON.stringify({ focus: { progress: 75 } }));
  await expect.poll(() => pixel(100, 110)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(150, 110)).toEqual([238, 238, 238]);
  await tab("设计").click();
  await selectLayer("进度条");
  await fill("旋转角度（°）", "-90");
  await selectRoot();
  await expect.poll(() => pixel(100, 160)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(100, 40)).toEqual([238, 238, 238]);
  const saved = await exported();
  assert.deepEqual(
    [
      saved.root.children[0].kind,
      saved.root.children[0].type,
      saved.root.children[0].shape,
      saved.root.children[0].rotation,
    ],
    ["Control", "progress", "bar", -90],
  );
  await load(saved);
  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  assert.deepEqual((await exported()).root, saved.root);
  assert.deepEqual((await exported()).fields, { focus: { progress: 75 } });
  passed.push("进度条与进度环真实像素、数值绑定、旋转方向、模板导出重导入及草稿恢复");
  await load({ ...fixture, name: "添加节点分类验收" });
  await selectLayer("进度环");
  await page.locator(".designer-left-content").evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.locator(".designer-right").evaluate((element) => {
    element.scrollTop = 0;
  });
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/node-palette.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "test-results/node-palette-wide.png" });
  assert.deepEqual(errors, []);
  await writeFile("test-results/node-palette.json", JSON.stringify({ passed, errors }, null, 2));
  console.log(JSON.stringify({ passed, errors }, null, 2));
} finally {
  if (backup !== undefined) {
    await page.waitForTimeout(800);
    await page.evaluate(
      (value) =>
        value === null
          ? localStorage.removeItem("glimpse.designer.draft.v1")
          : localStorage.setItem("glimpse.designer.draft.v1", value),
      backup,
    );
  }
  await browser.close();
}
