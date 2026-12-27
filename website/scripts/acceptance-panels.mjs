import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium } from "@playwright/test";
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
  await new Promise((resolve) => setTimeout(resolve, 100));
  for (const candidate of context.pages()) {
    const cdp = await context.newCDPSession(candidate);
    const { targetInfo } = await cdp.send("Target.getTargetInfo");
    await cdp.detach();
    if (targetInfo.targetId === targetId) page = candidate;
  }
}
assert.ok(page);
await page.setViewportSize({ width: 1440, height: 1000 });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const exportTemplate = async () => {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  return JSON.parse(await unpackTemplate(await readFile(await (await waiting).path())));
};
const tab = (name) => page.getByRole("tab", { name, exact: true });
const commit = async (name, value) => {
  const input = page.getByLabel(name, { exact: true });
  await input.fill(value);
  await input.press("Tab");
};
const addConstant = async (name, type, value) => {
  await page.getByRole("button", { name: "添加常量", exact: true }).click();
  await page.getByLabel("常量名称", { exact: true }).fill(name);
  await page.getByLabel("常量类型", { exact: true }).selectOption(type);
  await page.getByLabel("常量值", { exact: true }).fill(value);
  await page.getByRole("button", { name: "保存常量", exact: true }).click();
};
try {
  await page.goto("http://localhost:3000/designer?template=daily-word");
  await page.locator("canvas").first().waitFor();
  assert.equal(await page.locator(".palette-button").count(), 12);
  assert.equal(await page.getByText("BUILD YOUR GLIMPSE").count(), 0);
  assert.equal(await page.locator(".toolbar-breadcrumb").count(), 0);
  assert.ok((await page.locator(".designer-left").boundingBox()).width >= 360);
  await tab("字段").click();
  assert.equal(await page.getByRole("button", { name: /收起模拟数据|展开模拟数据/ }).count(), 0);
  const mock = page.getByLabel("模拟查询数据 JSON");
  const original = await mock.inputValue();
  await mock.fill("{");
  await page.locator(".mock-error").waitFor();
  await mock.fill(original);
  await page.locator(".mock-error").waitFor({ state: "hidden" });
  await tab("常量").click();
  await addConstant("cardWidth", "size", "140");
  await addConstant("primary", "color", "#cc3355");
  await addConstant("headline", "text", "常量标题");
  const fixture = {
    schemaVersion: 1,
    id: "panel-acceptance",
    name: "左面板验收",
    root: {
      id: "root",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      backgroundColor: "#faf8f3",
      constants: (await exportTemplate()).root.constants,
      children: [
        {
          id: "frame",
          kind: "Frame",
          name: "容器",
          x: 20,
          y: 20,
          width: 300,
          height: 230,
          children: [
            {
              id: "text",
              kind: "Text",
              name: "常量文本",
              x: 10,
              y: 10,
              width: "$cardWidth",
              height: 60,
              content: "$headline",
              color: "$primary",
              fontSize: 24,
            },
            {
              id: "image",
              kind: "Img",
              name: "测试图片",
              x: 10,
              y: 90,
              width: 180,
              height: 90,
              src: "/logo.png",
              objectFit: "cover",
            },
          ],
        },
      ],
    },
  };
  const importFile = page.locator('input[type=file][accept="application/json,.json"]');
  await importFile.setInputFiles({
    name: "test.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await tab("设计").click();
  await page.locator(".layer-row").filter({ hasText: "常量文本" }).click();
  assert.deepEqual(await page.locator(".node-breadcrumb button").allTextContents(), [
    "画板",
    "容器",
    "常量文本",
  ]);
  await page
    .getByRole("navigation", { name: "Node 层级" })
    .getByRole("button", { name: "容器", exact: true })
    .click();
  assert.equal(await page.getByLabel("名称", { exact: true }).inputValue(), "容器");
  await page.locator(".layer-row").filter({ hasText: "常量文本" }).click();
  assert.equal(await page.getByLabel("宽度", { exact: true }).inputValue(), "$cardWidth");
  const canvas = page.locator(".canvas-artboard");
  const before = await canvas.screenshot();
  await tab("常量").click();
  await commit("常量 cardWidth 的值", "220");
  await commit("常量 primary 的值", "#3355cc");
  await commit("常量 headline 的值", "更新后的标题");
  await page.waitForTimeout(300);
  const after = await canvas.screenshot();
  assert.ok(!before.equals(after));
  const output = await exportTemplate();
  assert.equal(output.root.children[0].children[0].width, "$cardWidth");
  assert.equal(output.root.children[0].children[0].color, "$primary");
  assert.equal(output.root.constants.cardWidth.value, "220");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal(await page.getByLabel("常量 headline 的值").inputValue(), "常量标题");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  assert.equal(await page.getByLabel("常量 headline 的值").inputValue(), "更新后的标题");
  await tab("设计").click();
  await page.locator(".layer-row").filter({ hasText: "测试图片" }).click();
  const images = [];
  for (const fit of ["contain", "cover", "fill", "none", "scale-down"]) {
    await page.getByLabel("object-fit", { exact: true }).selectOption(fit);
    assert.equal((await exportTemplate()).root.children[0].children[1].objectFit, fit);
    await page.waitForTimeout(100);
    images.push(await canvas.screenshot());
  }
  assert.ok(!images[0].equals(images[1]));
  await page.waitForTimeout(900);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  assert.equal((await exportTemplate()).root.constants.cardWidth.value, "220");
  await tab("常量").click();
  assert.equal(await page.getByLabel("常量 headline 的值").inputValue(), "更新后的标题");
  await page.getByRole("button", { name: "删除常量 primary", exact: true }).click();
  assert.equal((await exportTemplate()).root.constants.primary, undefined);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal((await exportTemplate()).root.constants.primary.value, "#3355cc");
  await page.reload();
  await page.locator("canvas").first().waitFor();
  await tab("设计").click();
  await page.locator(".layer-row").filter({ hasText: "常量文本" }).click();
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/designer-panels.png" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "test-results/designer-panels-wide.png" });
  assert.deepEqual(errors, []);
  const report = {
    passed: [
      "独立 Chrome 窗口与加宽左面板、三模块 Tab",
      "数据 JSON 校验且无折叠按钮",
      "常量创建、修改、删除、撤销重做、导出及刷新恢复",
      "嵌套 Node 面包屑点击切换",
      "常量修改影响真实画板且保留原始引用",
      "图片五种 object-fit 配置与画板差异",
      "1440px 与 1920px 页面截图",
      "无未捕获页面错误",
    ],
    errors,
  };
  await writeFile("test-results/panels-acceptance.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
