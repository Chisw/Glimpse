import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const context = browser.contexts()[0];
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const input = (label) => page.getByLabel(label, { exact: true });
async function fill(label, value) {
  await input(label).fill(value);
  await input(label).press("Tab");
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
async function exported() {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  return JSON.parse(await unpackTemplate(await readFile(await (await waiting).path())));
}
async function loadGeometry(geometry) {
  const template = await exported();
  const shape = template.root.children.find((node) => node.kind === "Shape");
  shape.geometry = geometry;
  await input("导入模板文件").setInputFiles({
    name: "shape.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await page.locator(".layer-select").filter({ hasText: "矩形" }).click();
}
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  await page.getByRole("button", { name: "添加矩形节点", exact: true }).click();
  await fill("X", "40");
  await fill("Y", "40");
  await fill("宽度", "120");
  await fill("高度", "100");
  await fill("背景色", "#ff0000");
  await expect.poll(() => pixel(100, 90)).toEqual([255, 0, 0]);
  const background = await pixel(44, 44);
  assert.deepEqual(background, [255, 0, 0]);
  await loadGeometry("ellipse");
  await expect.poll(() => pixel(44, 44)).not.toEqual([255, 0, 0]);
  await expect.poll(() => pixel(100, 90)).toEqual([255, 0, 0]);
  await input("背景色模式").selectOption("binding");
  await fill("背景色", "${theme.fill}");
  await page.getByRole("tab", { name: "字段", exact: true }).click();
  const mock = input("模拟查询数据 JSON");
  await mock.fill(
    JSON.stringify({ theme: { fill: "#00ff00", stroke: "#0000ff", shadow: "#111111" } }),
  );
  await expect.poll(() => pixel(100, 90)).toEqual([0, 255, 0]);
  await expect(input("背景色当前预览")).toHaveText("#00ff00");
  await expect(input("背景色色板")).toBeDisabled();
  await mock.fill(
    JSON.stringify({ theme: { fill: "#0000ff", stroke: "#ff0000", shadow: "#222222" } }),
  );
  await expect.poll(() => pixel(100, 90)).toEqual([0, 0, 255]);
  await mock.fill(JSON.stringify({ theme: { fill: "invalid" } }));
  await expect(input("背景色当前预览")).toContainText("缺失或不是");
  await expect.poll(() => pixel(100, 90)).toEqual([255, 255, 255]);
  await mock.fill(
    JSON.stringify({ theme: { fill: "#00ff00", stroke: "#0000ff", shadow: "#111111" } }),
  );
  await page.getByRole("tab", { name: "设计", exact: true }).click();
  const border = page.getByRole("region", { name: "边框", exact: true });
  await border.getByRole("switch", { name: "启用边框", exact: true }).check();
  await border.getByLabel("颜色模式", { exact: true }).selectOption("binding");
  const borderColor = border.getByLabel("颜色", { exact: true });
  await borderColor.fill("${theme.stroke}");
  await borderColor.press("Enter");
  const borderWidth = border.getByLabel("宽度", { exact: true });
  await borderWidth.fill("8");
  await borderWidth.press("Enter");
  await loadGeometry("line");
  await expect.poll(() => pixel(100, 90)).toEqual([0, 0, 255]);
  await expect.poll(() => pixel(100, 60)).not.toEqual([0, 255, 0]);
  await input("启用阴影").check();
  await input("颜色模式").selectOption("binding");
  await fill("颜色", "${theme.shadow}");
  await expect(input("颜色当前预览")).toHaveText("#111111");
  await loadGeometry("ellipse");
  await fill("旋转角度（°）", "30");
  const template = await exported();
  const shape = template.root.children.find((n) => n.kind === "Shape");
  assert.equal(shape.geometry, "ellipse");
  assert.equal(shape.backgroundColor, "${theme.fill}");
  assert.equal(shape.borderColor, "${theme.stroke}");
  assert.equal(shape.boxShadow.color, "${theme.shadow}");
  assert.equal(shape.rotation, 30);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(input("旋转角度（°）")).toHaveValue("0");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(input("旋转角度（°）")).toHaveValue("30");
  await input("导入模板文件").setInputFiles({
    name: "shapes.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await expect(page.locator(".layer-row").filter({ hasText: "Shape" })).toHaveCount(1);
  await page.locator(".layer-row").filter({ hasText: "Shape" }).click();
  assert.equal(
    (await exported()).root.children.find((node) => node.kind === "Shape").geometry,
    "ellipse",
  );
  await expect(input("形状类型")).toHaveCount(0);
  await expect(input("背景色")).toHaveValue("${theme.fill}");
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(
          localStorage.getItem("glimpse.designer.draft.v1") || "{}",
        ).template?.root.children?.some((n) => n.kind === "Shape"),
      ),
    )
    .toBe(true);
  await page.evaluate(() => history.replaceState(null, "", "/designer"));
  await page.reload();
  await page.locator("canvas").first().waitFor();
  await page.locator(".layer-row").filter({ hasText: "Shape" }).click();
  await expect(input("背景色")).toHaveValue("${theme.fill}");
  await page.screenshot({ path: "test-results/shapes-colors.png" });
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/shapes-colors-acceptance.json",
    JSON.stringify(
      {
        passed: [
          "添加矩形、椭圆和直线",
          "真实画板像素随模拟颜色更新",
          "无效字段提示和默认颜色",
          "直线描边和绑定阴影",
          "旋转、撤销重做",
          "导出保留绑定、导入和刷新恢复",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS shapes and dynamic colors: geometry pixels, live bindings, fallback, shadow, rotation, history, JSON round-trip, persistence",
  );
} finally {
  await browser.close();
}
