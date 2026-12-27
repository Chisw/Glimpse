import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333", { noDefaults: true });
let page, backup;
const passed = [],
  errors = [];
try {
  const session = await browser.newBrowserCDPSession();
  const { targetId } = await session.send("Target.createTarget", {
    url: "about:blank",
    newWindow: true,
  });
  for (let i = 0; i < 30 && !page; i++) {
    await new Promise((r) => setTimeout(r, 100));
    for (const candidate of browser.contexts()[0].pages()) {
      const cdp = await browser.contexts()[0].newCDPSession(candidate);
      const { targetInfo } = await cdp.send("Target.getTargetInfo");
      await cdp.detach();
      if (targetInfo.targetId === targetId) page = candidate;
    }
  }
  assert.ok(page);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3000/");
  backup = await page.evaluate(() => localStorage.getItem("glimpse.designer.draft.v1"));
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  const input = (name) => page.getByLabel(name, { exact: true });
  const layer = (name) =>
    page
      .locator(".layer-select")
      .filter({ has: page.locator(".truncate", { hasText: new RegExp(`^${name}$`) }) });
  const cancel = () =>
    page.getByRole("button", { name: "取消框架（Ctrl/⌘+Shift+F）", exact: true });
  const exported = async () => {
    // Inspect the archive produced by the real export button without changing Chrome download settings.
    await page.evaluate(() => {
      window.unframeExport = null;
      if (window.captureUnframeExport) return;
      window.captureUnframeExport = true;
      const make = URL.createObjectURL;
      URL.createObjectURL = function (blob) {
        if (blob.type === "application/zip")
          blob.arrayBuffer().then((bytes) => (window.unframeExport = Array.from(new Uint8Array(bytes))));
        return make.call(this, blob);
      };
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download && this.href.startsWith("blob:")) return;
        return click.call(this);
      };
    });
    await page.getByRole("button", { name: "导出模板", exact: true }).click();
    await page.waitForFunction(() => window.unframeExport !== null);
    return JSON.parse(await unpackTemplate(Uint8Array.from(await page.evaluate(() => window.unframeExport))));
  };
  const load = async (template) => {
    await input("导入模板文件").setInputFiles({
      name: "unframe.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(template)),
    });
    await expect(input("模板名称")).toHaveValue(template.name);
  };

  const text = (id, name, x) => ({
    id,
    kind: "Text",
    name,
    x,
    y: 20,
    width: 100,
    height: 50,
    content: name,
  });
  await load({
    schemaVersion: 1,
    id: "toolbar",
    name: "文字操作栏验收",
    root: {
      id: "root",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      children: [text("a", "文本一", 20), text("b", "文本二", 160)],
    },
  });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  await layer("文本一").click();
  for (const label of ["字重", "字形", "文本装饰", "水平对齐", "垂直对齐"])
    await expect(page.locator(".designer-right").getByLabel(label, { exact: true })).toHaveCount(0);
  await btn("水平居中").click();
  await btn("垂直居中").click();
  await btn("加粗").click();
  await btn("倾斜").click();
  await btn("下划线").click();
  await btn("删除线").click();
  let root = (await exported()).root;
  let n = root.children[0];
  assert.equal(n.textAlign, "center");
  assert.equal(n.verticalAlign, "middle");
  assert.equal(n.fontWeight, "bold");
  assert.equal(n.fontStyle, "italic");
  assert.equal(n.textDecoration, "underline line-through");
  await btn("下划线").click();
  assert.equal((await exported()).root.children[0].textDecoration, "line-through");
  await btn("撤销").click();
  assert.equal((await exported()).root.children[0].textDecoration, "underline line-through");
  await layer("文本二").click({ modifiers: ["Shift"] });
  await btn("加粗").click();
  root = (await exported()).root;
  assert.ok(root.children.every((n) => n.fontWeight === "bold"));
  await btn("撤销").click();
  root = (await exported()).root;
  assert.equal(root.children[0].fontWeight, "bold");
  assert.equal(root.children[1].fontWeight, undefined);
  const del = await btn("删除选中节点").boundingBox();
  for (const name of ["创建框架（Ctrl/⌘+F）", "左对齐到首选节点", "下划线", "删除线"]) {
    const b = await btn(name).boundingBox();
    assert.ok(b.x < del.x);
  }
  assert.ok(await btn("创建框架（Ctrl/⌘+F）").locator("i.ri-artboard-2-line").count());
  await btn("创建框架（Ctrl/⌘+F）").click();
  await expect(cancel()).toBeVisible();
  await btn("撤销").click();
  await btn("预览").click();
  await expect(btn("加粗")).toBeDisabled();
  await btn("返回编辑").click();
  assert.deepEqual(errors, []);
  await page.screenshot({ path: "test-results/text-toolbar.png" });
  console.log("Chrome: 单选格式、装饰组合、多选单步撤销、按钮顺序、框架创建及预览禁用均通过");
} finally {
  if (page && backup !== undefined) {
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
