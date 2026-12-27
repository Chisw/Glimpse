import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const context = browser.contexts()[0];
const report = [];
const errors = [];
const pass = (message) => {
  report.push(message);
  console.log("PASS:", message);
};
const makePage = async (path, width = 1440) => {
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.setViewportSize({ width, height: 1000 });
  await p.goto(`http://localhost:3000${path}`);
  return p;
};
const exportTemplate = async (p) => {
  const waiting = p.waitForEvent("download");
  await p.getByRole("button", { name: "导出模板", exact: true }).click();
  const file = await waiting;
  return JSON.parse(await unpackTemplate(await readFile(await file.path())));
};
const find = (n, id) =>
  n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean);
try {
  const gallery = await makePage("/templates");
  await gallery.getByRole("button", { name: "效率", exact: true }).click();
  assert.equal(await gallery.locator(".catalog-card").count(), 1);
  await gallery.getByRole("button", { name: "全部", exact: true }).click();
  await gallery.getByRole("textbox", { name: "搜索模板" }).fill("天气");
  assert.equal(await gallery.locator(".catalog-card").count(), 1);
  await gallery.getByRole("link", { name: "此刻天气", exact: true }).click();
  await gallery.getByRole("link", { name: "在设计器中打开" }).waitFor();
  assert.ok(gallery.url().endsWith("/templates/soft-weather"));
  pass("模板分类、搜索、详情导航通过");
  const download = await makePage("/download");
  assert.equal(
    await download.getByRole("link", { name: "前往 GitHub Releases" }).getAttribute("href"),
    "https://github.com/Chisw/Glimpse/releases",
  );
  assert.equal(await download.locator("a[download]").count(), 0);
  pass("客户端下载为 GitHub Releases 外链，无二进制直链");
  const designer = await makePage("/designer?template=daily-word");
  await designer.locator("canvas").first().waitFor();
  await designer.locator('[data-node-id="word"] .layer-select').click();
  await designer.getByLabel("绑定字段", { exact: true }).waitFor();
  await designer.getByRole("tab", { name: "字段", exact: true }).click();
  const mock = designer.getByRole("textbox", { name: "模拟查询数据 JSON" });
  const original = await mock.inputValue();
  const changed = JSON.parse(original);
  changed.quote.word = "Discovery";
  changed.weather.temperature = 18;
  await mock.fill(JSON.stringify(changed, null, 2));
  await mock.fill("{");
  await designer.locator(".mock-error").waitFor();
  assert.match(await designer.locator(".mock-error").textContent(), /保留上一次有效预览/);
  await mock.fill(JSON.stringify(changed, null, 2));
  await designer.locator(".mock-error").waitFor({ state: "hidden" });
  assert.deepEqual((await exportTemplate(designer)).fields, changed);
  pass("模拟 JSON 编辑、非法 JSON 提示及恢复通过");
  await designer.getByRole("tab", { name: "设计", exact: true }).click();
  const size = designer.getByLabel("字号", { exact: true });
  await size.fill("42");
  assert.equal(find((await exportTemplate(designer)).root, "word").fontSize, 42);
  await designer.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal(await size.inputValue(), "35");
  await designer.getByRole("button", { name: "重做", exact: true }).click();
  assert.equal(await size.inputValue(), "42");
  pass("节点配置、导出、撤销和重做通过");
  const canvasBox = await designer.locator(".canvas-artboard").boundingBox();
  const beforeX = Number(await designer.getByLabel("X", { exact: true }).inputValue());
  const beforeY = Number(await designer.getByLabel("Y", { exact: true }).inputValue());
  await designer.mouse.move(canvasBox.x + 120, canvasBox.y + 110);
  await designer.mouse.down();
  await designer.mouse.move(canvasBox.x + 150, canvasBox.y + 125, { steps: 8 });
  await designer.mouse.up();
  assert.ok(
    Number(await designer.getByLabel("X", { exact: true }).inputValue()) > beforeX ||
      Number(await designer.getByLabel("Y", { exact: true }).inputValue()) > beforeY,
  );
  pass("画板内节点实际拖动通过");
  await designer.locator(".layer-row").first().click();
  const before = (await exportTemplate(designer)).root.children.length;
  await designer
    .getByRole("button", { name: "添加文本节点", exact: true })
    .dragTo(designer.locator(".canvas-artboard"), { targetPosition: { x: 140, y: 180 } });
  const after = await exportTemplate(designer);
  assert.equal(after.root.children.length, before + 1);
  assert.equal(after.root.children.at(-1).kind, "Text");
  pass("从左侧面板实际拖入 Text 节点通过");
  await designer.getByRole("button", { name: "添加进度环节点", exact: true }).click();
  const ring = (await exportTemplate(designer)).root.children.at(-1);
  assert.deepEqual([ring.kind, ring.type, ring.shape], ["Control", "progress", "circle"]);
  await designer.getByRole("button", { name: "撤销", exact: true }).click();
  await designer.getByRole("button", { name: "添加进度条节点", exact: true }).click();
  await designer.getByLabel("旋转角度（°）", { exact: true }).fill("90");
  const bar = (await exportTemplate(designer)).root.children.at(-1);
  assert.deepEqual([bar.type, bar.shape, bar.rotation], ["progress", "bar", 90]);
  pass("直接添加进度条、进度环及旋转配置通过");
  await designer.getByRole("button", { name: "添加按钮节点", exact: true }).click();
  await designer.getByLabel("查询名称（逗号分隔）").fill("");
  await designer.getByLabel("查询名称（逗号分隔）").pressSequentially("weather, quote");
  assert.equal(await designer.getByLabel("查询名称（逗号分隔）").inputValue(), "weather, quote");
  await designer.getByRole("button", { name: "预览", exact: true }).click();
  const control = await exportTemplate(designer);
  const button = control.root.children.at(-1);
  const b = await designer.locator(".canvas-artboard").boundingBox();
  await designer.mouse.click(b.x + (button.x + 30) * 1.15, b.y + (button.y + 20) * 1.15);
  await designer.getByRole("status").filter({ hasText: "模拟触发查询：weather、quote" }).waitFor();
  await designer.getByRole("button", { name: "返回编辑", exact: true }).click();
  pass("多查询 action 配置及预览反馈通过（未发送请求）");
  await designer.waitForTimeout(850);
  await designer.goto("http://localhost:3000/designer");
  await designer.locator("canvas").first().waitFor();
  assert.equal((await exportTemplate(designer)).root.children.length, control.root.children.length);
  await designer.getByRole("tab", { name: "字段", exact: true }).click();
  assert.match(
    await designer.getByRole("textbox", { name: "模拟查询数据 JSON" }).inputValue(),
    /Discovery/,
  );
  pass("重新打开后本地草稿与模拟数据恢复通过");
  const imported = structuredClone(control);
  imported.name = "导入验收模板";
  await designer.locator('input[type=file][accept="application/json,.json"]').setInputFiles({
    name: "import-test.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(imported)),
  });
  await designer.getByRole("textbox", { name: "模板名称" }).filter({ visible: true }).waitFor();
  assert.equal(
    await designer.getByRole("textbox", { name: "模板名称" }).inputValue(),
    "导入验收模板",
  );
  pass("模板 JSON 导入通过");
  await designer.screenshot({ path: "test-results/designer-interactions.png", fullPage: true });
  const mobile = await makePage("/", 390);
  await mobile.locator("h1").waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await mobile.screenshot({ path: "test-results/home-mobile.png", fullPage: true });
  await mobile.goto("http://localhost:3000/templates");
  await mobile.locator(".catalog-card").first().waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  pass("390px 首页与模板列表无水平溢出");
  assert.deepEqual(errors, []);
  pass("页面无未捕获 JavaScript 错误");
  console.log(JSON.stringify({ passed: report, errors }, null, 2));
  await writeFile(
    "test-results/acceptance.json",
    JSON.stringify({ passed: report, errors }, null, 2),
  );
} finally {
  console.log("PAGE ERRORS", errors);
  await browser.close();
}
