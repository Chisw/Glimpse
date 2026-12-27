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
  const pixel = async (x, y) =>
    page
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
  const shape = (id, name, x, y, width, height, color, rotation = 0) => ({
    id,
    kind: "Shape",
    name,
    x,
    y,
    width,
    height,
    geometry: "rectangle",
    backgroundColor: color,
    rotation,
  });
  const fixture = {
    schemaVersion: 1,
    id: "unframe",
    name: "取消框架验收",
    root: {
      id: "panel",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      padding: 10,
      backgroundColor: "#ffffff",
      children: [
        {
          id: "frame",
          kind: "Frame",
          name: "旋转框架",
          x: 20,
          y: 25,
          width: 260,
          height: 190,
          padding: 12,
          rotation: 15,
          opacity: 0.8,
          children: [
            shape("a", "红色节点", 10, 20, 80, 30, "#ff0000"),
            shape("b", "蓝色节点", 120, 80, 60, 30, "#0000ff", 20),
          ],
        },
      ],
    },
  };
  await load(fixture);
  await layer("画板").click();
  const center = (child) => {
    const f = fixture.root.children[0],
      r = (f.rotation * Math.PI) / 180;
    const x = f.padding + child.x + child.width / 2 - f.width / 2,
      y = f.padding + child.y + child.height / 2 - f.height / 2;
    return {
      x: 10 + f.x + f.width / 2 + Math.cos(r) * x - Math.sin(r) * y,
      y: 10 + f.y + f.height / 2 + Math.sin(r) * x + Math.cos(r) * y,
    };
  };
  const points = fixture.root.children[0].children.map(center);
  const colors = await Promise.all(points.map(({ x, y }) => pixel(x, y)));
  await layer("旋转框架").click();
  await expect(cancel()).toBeVisible();
  await cancel().focus();
  await page.keyboard.press("Meta+Shift+f");
  let result = await exported();
  assert.deepEqual(
    result.root.children.map((n) => n.id),
    ["a", "b"],
  );
  assert.equal(result.root.children[0].rotation, 15);
  assert.equal(result.root.children[1].rotation, 35);
  assert.equal(result.root.children[0].opacity, 0.8);
  await expect(page.locator(".layer-row.selected")).toHaveCount(2);
  await layer("画板").click();
  for (let i = 0; i < points.length; i++)
    await expect.poll(() => pixel(points[i].x, points[i].y)).toEqual(colors[i]);
  passed.push(
    "Command+Shift+F 取消旋转且带 padding 的框架，保留子节点、坐标、旋转、透明度及真实画板颜色",
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(layer("旋转框架")).toHaveCount(1);
  await expect(page.locator(".layer-row.selected")).toHaveCount(1);
  await page.getByRole("button", { name: "重做", exact: true }).click();
  assert.deepEqual(
    (await exported()).root.children.map((n) => n.id),
    ["a", "b"],
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(
    page.locator(".designer-right").getByRole("button", { name: "取消框架", exact: true }),
  ).toHaveCount(0);
  await cancel().click();
  assert.deepEqual(
    (await exported()).root.children.map((n) => n.id),
    ["a", "b"],
  );
  passed.push("单步撤销重做及顶部取消框架按钮");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  const unchanged = (await exported()).root;
  await input("名称").focus();
  await page.keyboard.press("Meta+Shift+f");
  await page.keyboard.press("Escape");
  assert.deepEqual((await exported()).root, unchanged);
  await page.getByRole("button", { name: "预览", exact: true }).click();
  await expect(page.getByRole("button", { name: "取消框架", exact: true })).toBeDisabled();
  await page.keyboard.press("Meta+Shift+f");
  await page.keyboard.press("Escape");
  assert.deepEqual((await exported()).root, unchanged);
  await page.getByRole("button", { name: "返回编辑", exact: true }).click();
  await cancel().focus();
  await page.keyboard.press("Control+Shift+f");
  assert.deepEqual(
    (await exported()).root.children.map((n) => n.id),
    ["a", "b"],
  );
  passed.push("Ctrl+Shift+F 支持，输入框和预览模式不误操作");
  const multi = {
    ...fixture,
    name: "批量取消框架验收",
    root: {
      ...fixture.root,
      padding: 0,
      children: [
        {
          id: "f1",
          kind: "Frame",
          name: "框架一",
          x: 20,
          y: 20,
          width: 140,
          height: 100,
          children: [shape("left", "左节点", 10, 10, 40, 40, "#ff0000")],
        },
        {
          id: "f2",
          kind: "Frame",
          name: "框架二",
          x: 180,
          y: 100,
          width: 140,
          height: 100,
          children: [shape("right", "右节点", 10, 10, 40, 40, "#0000ff")],
        },
      ],
    },
  };
  await load(multi);
  await layer("框架一").click();
  await layer("框架二").click({ modifiers: ["Shift"] });
  await cancel().focus();
  await page.keyboard.press("Meta+Shift+f");
  assert.deepEqual(
    (await exported()).root.children.map((n) => n.id),
    ["left", "right"],
  );
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.deepEqual(
    (await exported()).root.children.map((n) => n.id),
    ["f1", "f2"],
  );
  await page.getByRole("button", { name: "重做", exact: true }).click();
  const saved = await exported();
  await load({ ...saved, name: "取消结果持久化验收" });
  await expect(input("模板名称")).toHaveValue("取消结果持久化验收");
  await page.waitForTimeout(900);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  assert.deepEqual((await exported()).root, saved.root);
  passed.push("批量取消框架、单步撤销及模板导出内容、导入与草稿恢复");
  await layer("画板").click();
  await expect(cancel()).toHaveCount(0);
  await expect(page.getByRole("button", { name: "取消框架", exact: true })).toHaveCount(0);
  const empty = {
    ...fixture,
    name: "空框架验收",
    root: {
      ...fixture.root,
      children: [{ ...fixture.root.children[0], name: "空框架", children: [] }],
    },
  };
  await load(empty);
  await layer("空框架").click();
  await cancel().click();
  assert.deepEqual((await exported()).root.children, []);
  await expect(page.locator(".layer-row.selected")).toHaveCount(1);
  passed.push("根画板无取消入口，空框架取消后回到根画板选择");
  await load(fixture);
  await layer("旋转框架").click();
  await page.locator(".designer-right").evaluate((e) => (e.scrollTop = 550));
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/unframe.png" });
  assert.deepEqual(errors, []);
  await writeFile("test-results/unframe.json", JSON.stringify({ passed, errors }, null, 2));
  console.log(JSON.stringify({ passed, errors }, null, 2));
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
