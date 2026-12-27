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
  await page.addInitScript(() => {
    window.textPaint = [];
    window.layerEvents = [];
    for (const type of ["dragstart", "dragover", "drop", "dragend"])
      document.addEventListener(type, (event) => {
        const row = event.target.closest?.(".layer-row");
        window.layerEvents.push({
          type,
          x: event.clientX,
          y: event.clientY,
          row: row?.innerText,
          value: event.dataTransfer?.getData("application/glimpse-layer"),
          prevented: event.defaultPrevented,
        });
      });
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      window.textPaint.push(String(text));
      if (window.textPaint.length > 3000) window.textPaint.shift();
      return fill.call(this, text, ...args);
    };
  });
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

  const btn = (name) => page.getByRole("button", { name, exact: true });
  const edit = async (name, value) => {
    await input(name).fill(value);
    await input(name).press("Enter");
  };
  const fixture = {
    schemaVersion: 1,
    id: "editor",
    name: "编辑能力验收",
    fields: { event: { createdAt: "2026-12-31T20:30:05Z" } },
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
          id: "red",
          kind: "Shape",
          geometry: "rectangle",
          name: "红色块",
          x: 20,
          y: 20,
          width: 90,
          height: 60,
          backgroundColor: "#ff0000",
          zIndex: 1,
        },
        {
          id: "blue",
          kind: "Shape",
          geometry: "rectangle",
          name: "蓝色块",
          x: 20,
          y: 20,
          width: 90,
          height: 60,
          backgroundColor: "#0000ff",
          zIndex: 2,
        },
        {
          id: "frame",
          kind: "Frame",
          name: "嵌套框架",
          x: 140,
          y: 20,
          width: 180,
          height: 100,
          padding: 10,
          rotation: 15,
          backgroundColor: "#eeeeee",
          zIndex: 3,
          children: [
            {
              id: "child",
              kind: "Text",
              name: "子文本",
              x: 10,
              y: 10,
              width: "60%",
              height: 40,
              content: "Nested",
            },
          ],
        },
        {
          id: "lines",
          kind: "Text",
          name: "多行文本",
          x: 20,
          y: 140,
          width: 130,
          height: 90,
          fontSize: 16,
          lineHeight: 1,
          content: "Line 1\nLine 2\nLine 3",
          zIndex: 4,
        },
        {
          id: "date",
          kind: "Text",
          name: "日期文本",
          x: 160,
          y: 150,
          width: 190,
          height: 70,
          fontSize: 14,
          content: "",
          binding: "event.createdAt",
          zIndex: 5,
        },
      ],
    },
  };
  await load(fixture);
  await layer("嵌套框架").click();
  await btn("复制节点（Ctrl/⌘+C）").click();
  await btn("粘贴节点（Ctrl/⌘+V）").click();
  let saved = await exported();
  let first = saved.root.children.at(-1);
  assert.notEqual(first.id, "frame");
  assert.notEqual(first.children[0].id, "child");
  assert.equal(first.children[0].width, "60%");
  await btn("粘贴节点（Ctrl/⌘+V）").click();
  saved = await exported();
  assert.equal(saved.root.children.length, 7);
  assert.equal(saved.root.children.at(-1).children.length, 1);
  await btn("撤销").click();
  assert.equal((await exported()).root.children.length, 6);
  await btn("撤销").click();
  assert.equal((await exported()).root.children.length, 5);
  await layer("红色块").click();
  await btn("复制节点（Ctrl/⌘+C）").focus();
  await page.keyboard.press("Meta+c");
  await page.keyboard.press("Meta+v");
  assert.equal((await exported()).root.children.length, 6);
  await btn("撤销").click();
  await input("名称").focus();
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Meta+c");
  await page.keyboard.press("Meta+v");
  assert.equal((await exported()).root.children.length, 5);
  await input("名称").press("Escape");
  await layer("红色块").click();
  passed.push("复制粘贴含嵌套与百分比尺寸，连续粘贴保持同级，Command 快捷键、输入框保护及单步撤销");
  await btn("锁定节点 红色块").click();
  await expect(input("名称")).toBeDisabled();
  await expect(btn("删除选中节点")).toBeDisabled();
  const locked = (await exported()).root;
  await btn("解锁节点 红色块").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Backspace");
  assert.deepEqual((await exported()).root, locked);
  await btn("解锁节点 红色块").click();
  await expect(input("名称")).toBeEnabled();
  await btn("锁定节点 嵌套框架").click();
  await layer("子文本").click();
  await expect(input("名称")).toBeDisabled();
  await expect(btn("锁定节点 子文本")).toBeDisabled();
  await btn("解锁节点 嵌套框架").click();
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
  await layer("画板").click();
  assert.deepEqual(await pixel(60, 50), [0, 0, 255]);
  await btn("隐藏节点 蓝色块").click();
  await expect.poll(() => pixel(60, 50)).toEqual([255, 0, 0]);
  await btn("预览").click();
  await expect.poll(() => pixel(60, 50)).toEqual([255, 0, 0]);
  await btn("返回编辑").click();
  await btn("显示节点 蓝色块").click();
  passed.push("锁定阻止属性、删除和移动，祖先锁定向下生效，隐藏影响编辑与预览并可恢复");
  const handle = btn("排序节点 蓝色块");
  const redRow = layer("红色块").locator("..");
  await handle.dragTo(redRow, { targetPosition: { x: 100, y: 8 } });
  saved = await exported();
  if (saved.root.children[0].id !== "blue")
    console.log(JSON.stringify(await page.evaluate(() => window.layerEvents), null, 2));
  assert.deepEqual(
    saved.root.children.slice(0, 2).map((node) => node.id),
    ["blue", "red"],
  );
  assert.deepEqual(
    saved.root.children.map((node) => node.zIndex),
    [0, 1, 2, 3, 4],
  );
  await expect.poll(() => pixel(60, 50)).toEqual([255, 0, 0]);
  await layer("红色块").click();
  await expect(input("层级")).toHaveCount(0);
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = (await exported()).root.children.slice(0, 2).map((node) => node.id);
    const source = current[1] === "red" ? "红色块" : "蓝色块";
    const target = current[0] === "red" ? "红色块" : "蓝色块";
    await page.evaluate(() => (window.layerEvents = []));
    await btn(`排序节点 ${source}`).dragTo(layer(target).locator(".."), {
      targetPosition: { x: 100, y: 8 },
    });
    const ordered = (await exported()).root.children.slice(0, 2).map((node) => node.id);
    if (ordered[0] !== current[1])
      console.log(
        JSON.stringify(
          { attempt, current, ordered, events: await page.evaluate(() => window.layerEvents) },
          null,
          2,
        ),
      );
    assert.deepEqual(ordered, [current[1], current[0]]);
  }
  await btn("排序节点 红色块").focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => pixel(60, 50)).toEqual([0, 0, 255]);
  await btn("撤销").click();
  passed.push("真实拖拽和键盘同级排序更新 zIndex 及像素遮挡，右侧无层级输入");
  await layer("多行文本").click();
  await page.evaluate(() => (window.textPaint = []));
  await edit("最大行数", "2");
  await page.waitForFunction(() => window.textPaint.includes("Line 2…"));
  assert.ok(!(await page.evaluate(() => window.textPaint)).includes("Line 3"));
  assert.equal((await exported()).root.children.find((node) => node.id === "lines").maxLines, 2);
  await layer("日期文本").click();
  await input("日期格式").selectOption("YYYY-MM-DD HH:mm:ss");
  await edit("日期时区", "Asia/Shanghai");
  await page.waitForFunction(() => window.textPaint.some((text) => text.includes("2027-01-01")));
  saved = await exported();
  assert.equal(
    saved.root.children.find((node) => node.id === "date").dateDisplay.timeZone,
    "Asia/Shanghai",
  );
  await page.getByRole("tab", { name: "字段", exact: true }).click();
  await input("模拟查询数据 JSON").fill(JSON.stringify({ event: { createdAt: 0 } }));
  await page.getByRole("tab", { name: "设计", exact: true }).click();
  await input("日期输入类型").selectOption("seconds");
  await edit("日期时区", "UTC");
  await page.waitForFunction(() => window.textPaint.some((text) => text.includes("1970-01-01")));
  passed.push("最大行数真实画板省略号，ISO 与秒时间戳数据绑定及指定时区格式化");
  await btn("隐藏节点 蓝色块").click();
  await btn("锁定节点 红色块").click();
  saved = await exported();
  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  assert.deepEqual((await exported()).root, saved.root);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: "test-results/editor-tools.png" });
  await writeFile("test-results/editor-tools.json", JSON.stringify({ passed, errors }, null, 2));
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
