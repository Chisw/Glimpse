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
  const fixture = {
    schemaVersion: 1,
    id: "viewport",
    name: "视图布局验收",
    root: {
      id: "root",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      backgroundColor: "#ffffff",
      children: [
        {
          id: "frame",
          kind: "Frame",
          name: "框架",
          x: 40,
          y: 40,
          width: 200,
          height: 160,
          padding: 12,
          backgroundColor: "#eeeeee",
          children: [
            {
              id: "child",
              kind: "Shape",
              name: "红色节点",
              geometry: "rectangle",
              positionMode: "coord",
              x: 20,
              y: 20,
              width: 100,
              height: 60,
              backgroundColor: "#ff0000",
            },
          ],
        },
      ],
    },
  };
  await load(fixture);
  await layer("红色节点").click();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const artboard = page.locator(".canvas-artboard");
  const surface = page.locator(".canvas-surface");
  const edit = async (name, value) => {
    await input(name).fill(value);
    await input(name).press("Tab");
  };
  await expect(button("光标模式")).toHaveAttribute("aria-pressed", "true");
  const baseline = (await exported()).root;
  await button("拖拽模式").click();
  let before = await artboard.boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 80, before.y + before.height / 2 + 45, {
    steps: 8,
  });
  await page.mouse.up();
  let after = await artboard.boundingBox();
  assert.ok(Math.abs(after.x - before.x - 80) < 1 && Math.abs(after.y - before.y - 45) < 1);
  assert.deepEqual((await exported()).root, baseline);
  passed.push("小手平移画板，节点数据保持不变");
  await button("适应画板").click();
  const bounds = await surface.boundingBox();
  after = await artboard.boundingBox();
  assert.ok(Math.abs(after.x + after.width / 2 - bounds.x - bounds.width / 2) < 1);
  assert.ok(Math.abs(after.y + after.height / 2 - bounds.y - bounds.height / 2) < 1);
  await button("光标模式").click();
  const pointer = { x: bounds.x + bounds.width / 2 + 40, y: bounds.y + bounds.height / 2 - 30 };
  const local = (pointer.x - after.x) / after.width;
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.wheel(0, -160);
  await page.waitForTimeout(65);
  const mid = await artboard.boundingBox();
  await page.waitForTimeout(700);
  const final = await artboard.boundingBox();
  assert.ok(mid.width > after.width && final.width > mid.width);
  assert.ok(Math.abs((pointer.x - final.x) / final.width - local) < 0.001);
  passed.push("适应画板居中，滚轮渐进缩放并保持指针锚点");
  await edit("X", "12.345");
  await edit("Y", "-7.235");
  await expect(input("X")).toHaveValue("12");
  await expect(input("Y")).toHaveValue("-7");
  await page.getByRole("radio", { name: "定位", exact: true }).locator("..").click();
  await expect(input("X")).toHaveCount(0);
  const bBox = await input("Bottom").boundingBox();
  const wBox = await input("W").boundingBox();
  assert.ok(bBox.y < wBox.y);
  assert.ok((await input("W").locator("..").getAttribute("class")).includes("inline-input"));
  await edit("Left", "10.255%");
  await edit("Top", "18.555px");
  let node = (await exported()).root.children[0].children[0];
  assert.equal(node.left, "10%");
  assert.equal(node.top, "19px");
  await page.getByRole("radio", { name: "坐标", exact: true }).locator("..").click();
  node = (await exported()).root.children[0].children[0];
  assert.equal(node.x, 17.6);
  assert.equal(node.y, 19);
  assert.equal(node.left, undefined);
  passed.push("坐标与定位切换保留位置，百分比扣减父框架 padding，输入四舍五入为整数");
  const appearance = page.locator(".property-section").filter({
    has: page.getByRole("heading", { name: "外观", exact: true }),
  });
  const corners = appearance.locator(".corner-inputs");
  await expect(corners).toBeVisible();
  await expect(appearance.locator(":scope > :last-child")).toHaveClass("corner-inputs");
  const [all, tl, tr, bl, br] = await Promise.all(
    ["圆角", "左上圆角", "右上圆角", "左下圆角", "右下圆角"].map((name) =>
      corners.getByLabel(name, { exact: true }).boundingBox(),
    ),
  );
  assert.ok(all.y < tl.y && tl.y === tr.y && tl.y < bl.y && bl.y === br.y);
  assert.ok(all.x === tl.x && tl.x === bl.x && tr.x === br.x && tl.x < tr.x);
  assert.ok(Math.abs(all.x + all.width - tr.x - tr.width) < 1);
  await edit("左上圆角", "40.555");
  await edit("右上圆角", "0");
  await edit("左下圆角", "10.225");
  await edit("右下圆角", "24.999");
  node = (await exported()).root.children[0].children[0];
  assert.deepEqual(node.borderRadius, [41, 0, 25, 10]);
  await layer("画板").click();
  const pixel = async (x, y) =>
    page
      .locator(".canvas-artboard canvas")
      .first()
      .evaluate(
        (c, { x, y }) =>
          [
            ...c
              .getContext("2d")
              .getImageData(Math.round((x / 360) * c.width), Math.round((y / 270) * c.height), 1, 1)
              .data,
          ].slice(0, 3),
        { x, y },
      );
  assert.deepEqual(await pixel(72.06, 72.56), [238, 238, 238]);
  assert.deepEqual(await pixel(168.06, 72.56), [255, 0, 0]);
  assert.deepEqual(await pixel(168.06, 128.56), [238, 238, 238]);
  await layer("红色节点").click();
  await edit("圆角", "8.888");
  assert.deepEqual(
    (await exported()).root.children[0].children[0].borderRadius,
    [9, 9, 9, 9],
  );
  passed.push("四角圆角独立渲染与统一设置，导出保留顺时针四角数组");
  const saved = await exported();
  await page.waitForTimeout(900);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  assert.deepEqual((await exported()).root, saved.root);
  assert.deepEqual(errors, []);
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/viewport-layout.png" });
  await writeFile("test-results/viewport-layout.json", JSON.stringify({ passed, errors }, null, 2));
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
