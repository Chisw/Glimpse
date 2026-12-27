import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = await browser.contexts()[0].newPage();
const errors = [],
  passed = [];
page.on("pageerror", (e) => errors.push(e.message));
const input = (label) => page.getByLabel(label, { exact: true });
async function fill(label, value) {
  await input(label).fill(value);
  await input(label).press("Tab");
}
async function exported() {
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  return JSON.parse(await unpackTemplate(await readFile(await (await wait).path())));
}
const shape = (id, x, y, width, height, backgroundColor) => ({
  id,
  kind: "Shape",
  name: id,
  x,
  y,
  width,
  height,
  geometry: "rectangle",
  backgroundColor,
});
const root = (children) => ({
  schemaVersion: 1,
  id: "containers",
  name: "容器与多选",
  root: {
    id: "panel",
    kind: "Panel",
    name: "画板",
    x: 0,
    y: 0,
    width: 360,
    height: 270,
    backgroundColor: "#ffffff",
    children,
  },
});
async function load(template) {
  await input("导入模板文件").setInputFiles({
    name: "containers.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await expect(page.locator(".layer-row")).toHaveCount(
    (function count(n) {
      return 1 + (n.children ?? []).reduce((s, c) => s + count(c), 0);
    })(template.root),
  );
}
async function select(name, modifiers = []) {
  await page
    .locator(".layer-row")
    .filter({ has: page.locator(".truncate", { hasText: new RegExp(`^${name}$`) }) })
    .click({ modifiers });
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
async function canvasPoint(x, y) {
  const b = await page.locator(".canvas-artboard canvas").first().boundingBox();
  return { x: b.x + (x / 360) * b.width, y: b.y + (y / 270) * b.height };
}
async function drag(x, y, dx, dy) {
  const a = await canvasPoint(x, y),
    b = await canvasPoint(x + dx, y + dy);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
}
try {
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  const nested = root([
    {
      id: "outer",
      kind: "Frame",
      name: "outer",
      x: 20,
      y: 20,
      width: 240,
      height: 180,
      backgroundColor: "#eeeeee",
      overflow: "hidden",
      children: [
        {
          id: "inner",
          kind: "Frame",
          name: "inner",
          x: 0,
          y: 0,
          positionMode: "position",
          left: "25%",
          top: "25%",
          width: "50%",
          height: "50%",
          backgroundColor: "#cccccc",
          overflow: "auto",
          children: [
            { ...shape("leaf", 0, 0, "50%", "50%", "#00ff00"), positionMode: "position", left: "50%", top: 0 },
            shape("over", 0, 100, 120, 40, "#ff0000"),
          ],
        },
      ],
    },
  ]);
  await load(nested);
  await expect.poll(() => pixel(150, 75)).toEqual([0, 255, 0]);
  await expect.poll(() => pixel(90, 170)).toEqual([238, 238, 238]);
  await select("leaf");
  await expect(input("Left")).toHaveValue("50%");
  await page.keyboard.press("ArrowRight");
  await expect(input("Left")).toHaveValue("50%");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(input("Top")).toHaveValue("0");
  passed.push("嵌套 Frame 百分比定位和尺寸、百分比定位不响应方向键");
  await fill("Left", "10");
  await page.locator(".designer-label").click();
  await page.keyboard.press("ArrowRight");
  await expect(input("Left")).toHaveValue("11");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(input("Top")).toHaveValue("5");
  await expect(input("宽度")).toHaveValue("50%");
  passed.push("像素定位支持 1px / Shift 5px，百分比宽高不会禁用像素位置移动");
  await select("outer");
  await fill("宽度", "200");
  await expect.poll(() => pixel(140, 75)).toEqual([204, 204, 204]);
  await expect(input("高度")).toHaveValue("180");
  await load(nested);
  const scrollPoint = await canvasPoint(100, 100);
  await page.mouse.move(scrollPoint.x, scrollPoint.y);
  await page.mouse.wheel(0, 60);
  await expect.poll(() => pixel(100, 120)).toEqual([255, 0, 0]);
  await select("inner");
  await expect(input("高度")).toHaveValue("50%");
  await input("溢出处理").selectOption("hidden");
  await expect.poll(() => pixel(100, 120)).toEqual([204, 204, 204]);
  await input("溢出处理").selectOption("scroll");
  await expect(input("溢出处理")).toHaveValue("scroll");
  passed.push("容器独立尺寸、auto 实际滚动、hidden 裁剪、scroll 配置");
  const anchored = root([
    { ...shape("anchored", 0, 0, "10%", "10%", "#112233"), positionMode: "position", right: "10%", bottom: "10%" },
  ]);
  await load(anchored);
  await expect.poll(() => pixel(300, 225)).toEqual([17, 34, 51]);
  await select("anchored");
  await page.keyboard.press("ArrowLeft");
  await expect(input("Right")).toHaveValue("10%");
  await fill("Right", "20px");
  await fill("Bottom", "20");
  await page.locator(".designer-label").click();
  await page.keyboard.press("ArrowRight");
  await expect(input("Right")).toHaveValue("19px");
  await page.keyboard.press("Shift+ArrowUp");
  await expect(input("Bottom")).toHaveValue("25");
  passed.push("Right / Bottom 百分比及 px 锚点、方向键单位与反向边距更新");
  const simple = root([
    shape("a", 30, 30, 40, 30, "#ff0000"),
    shape("b", 100, 90, 60, 50, "#0000ff"),
  ]);
  for (const [direction, expected] of [
    ["左", "100"],
    ["右", "120"],
    ["顶", "90"],
    ["底", "110"],
  ]) {
    await load(simple);
    await select("b");
    await select("a", ["Shift"]);
    await expect(
      page.getByRole("button", { name: `${direction}对齐到首选节点`, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: `${direction}对齐到首选节点`, exact: true }).click();
    const t = await exported();
    const a = t.root.children.find((n) => n.id === "a"),
      b = t.root.children.find((n) => n.id === "b");
    assert.equal(String(direction === "左" || direction === "右" ? a.x : a.y), expected);
    assert.equal(b.x, 100);
    assert.equal(b.y, 90);
    await page.getByRole("button", { name: "撤销", exact: true }).click();
    const undo = await exported();
    assert.equal(undo.root.children[0].x, 30);
    assert.equal(undo.root.children[0].y, 30);
  }
  passed.push("Shift 多选、四方向对齐以首选为准，每次操作可单步撤销");
  await load(simple);
  await drag(10, 10, 170, 145);
  await expect(page.locator(".layer-row.selected")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "创建框架（Ctrl/⌘+F）", exact: true })).toBeVisible();
  await page.keyboard.press("Control+f");
  let grouped = await exported();
  assert.equal(grouped.root.children.length, 1);
  const group = grouped.root.children[0];
  assert.equal(group.kind, "Frame");
  assert.equal(group.children.length, 2);
  assert.deepEqual([group.x, group.y, group.width, group.height], [30, 30, 130, 110]);
  await expect.poll(() => pixel(45, 45)).toEqual([255, 0, 0]);
  await expect.poll(() => pixel(120, 110)).toEqual([0, 0, 255]);
  await page.keyboard.press("ArrowRight");
  grouped = await exported();
  assert.equal(grouped.root.children[0].x, 31);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal((await exported()).root.children.length, 2);
  await page.getByRole("button", { name: "重做", exact: true }).click();
  assert.equal((await exported()).root.children.length, 1);
  passed.push("真实画板框选、Ctrl+F 创建框架不跳位、Frame 移动、单步撤销重做");
  await load(simple);
  await drag(-15, -15, 195, 170);
  await expect(page.locator(".layer-row.selected")).toHaveCount(2);
  passed.push("支持从画板周围空白区域开始框选");

  await load(simple);
  await select("a");
  await select("b", ["Shift"]);
  await drag(45, 45, 20, 15);
  let moved = await exported();
  assert.ok(Math.abs(moved.root.children[0].x - 50) < 1);
  assert.ok(Math.abs(moved.root.children[1].x - 120) < 1);
  const beforeY = moved.root.children.map((n) => n.y);
  assert.ok(Math.abs(beforeY[0] - 45) < 1);
  assert.ok(Math.abs(beforeY[1] - 105) < 1);
  await page.keyboard.press("Shift+ArrowDown");
  moved = await exported();
  assert.ok(Math.abs(moved.root.children[0].y - beforeY[0] - 5) < 0.00001);
  assert.ok(Math.abs(moved.root.children[1].y - beforeY[1] - 5) < 0.00001);

  passed.push("多选整体拖动和方向键整体移动");
  await page.getByRole("button", { name: "创建框架（Ctrl/⌘+F）", exact: true }).click();
  await page.getByRole("button", { name: "添加框架节点", exact: true }).click();
  assert.equal((await exported()).root.children[0].children.at(-1).kind, "Frame");
  await page.screenshot({ path: "test-results/containers-selection.png" });
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/containers-acceptance.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
  console.log(JSON.stringify({ passed, errors }, null, 2));
} finally {
  await browser.close();
}
