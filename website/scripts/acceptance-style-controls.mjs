import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9333", { noDefaults: true });
const context = browser.contexts()[0];
const page = await context.newPage();
const errors = [];
const passed = [];
page.on("pageerror", (error) => errors.push(error.message));
async function exported() {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  const file = await pending;
  return JSON.parse(await unpackTemplate(await readFile(await file.path())));
}
async function position() {
  return {
    x: Number(await page.getByLabel("X", { exact: true }).inputValue()),
    y: Number(await page.getByLabel("Y", { exact: true }).inputValue()),
  };
}
async function pixel(x, y) {
  return page
    .locator(".canvas-artboard canvas")
    .first()
    .evaluate(
      (canvas, point) => {
        const context = canvas.getContext("2d");
        return [
          ...context.getImageData(
            Math.floor((point.x / 360) * canvas.width),
            Math.floor((point.y / 270) * canvas.height),
            1,
            1,
          ).data,
        ];
      },
      { x, y },
    );
}
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  await page.getByRole("button", { name: "添加文本节点", exact: true }).click();
  const initial = await position();
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await position(), { x: initial.x + 1, y: initial.y });
  await page.keyboard.press("ArrowDown");
  assert.deepEqual(await position(), { x: initial.x + 1, y: initial.y + 1 });
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  assert.deepEqual(await position(), initial);
  await page.keyboard.press("Shift+ArrowRight");
  assert.equal((await position()).x, initial.x + 5);
  await page.keyboard.press("Shift+ArrowDown");
  assert.equal((await position()).y, initial.y + 5);
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowUp");
  assert.deepEqual(await position(), initial);
  await page.getByLabel("文本内容", { exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await position(), initial);
  await page.getByRole("tab", { name: "字段", exact: true }).click();
  await page.getByRole("textbox", { name: "模拟查询数据 JSON" }).focus();
  await page.keyboard.press("Shift+ArrowLeft");
  assert.deepEqual(await position(), initial);
  await page.getByRole("tab", { name: "设计", exact: true }).click();
  await page.getByRole("button", { name: "预览", exact: true }).click();
  await page.keyboard.press("ArrowDown");
  assert.deepEqual(await position(), initial);
  await page.getByRole("button", { name: "返回编辑", exact: true }).click();
  passed.push("四方向 1px、Shift 5px、输入区隔离和预览模式不移动通过");

  for (const [title, key, expected] of [
    ["右对齐", "textAlign", "right"],
    ["底部对齐", "verticalAlign", "bottom"],
  ]) {
    await page.getByTitle(title, { exact: true }).click();
    assert.equal(await page.getByRole("radio", { name: title, exact: true }).isChecked(), true);
    assert.equal((await exported()).root.children[0][key], expected);
  }
  const horizontal = page.getByRole("radiogroup", { name: "水平对齐", exact: true });
  assert.equal(await horizontal.getByRole("radio").count(), 3);
  await page.getByRole("radio", { name: "右对齐", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.getByRole("radio", { name: "水平居中", exact: true }).isChecked(), true);
  assert.deepEqual(await position(), initial);
  assert.equal(
    await page.locator('select[aria-label="水平对齐"],select[aria-label="垂直对齐"]').count(),
    0,
  );
  passed.push("图标 Radio Group 点击与键盘选择、对齐属性保存且不误移节点通过");

  const opacity = page.getByRole("slider", { name: "透明度", exact: true });
  await opacity.focus();
  await opacity.press("Home");
  assert.equal(await opacity.inputValue(), "0");
  await opacity.press("End");
  assert.equal(await opacity.inputValue(), "100");
  await opacity.scrollIntoViewIfNeeded();
  const range = await opacity.boundingBox();
  await page.mouse.move(range.x + range.width - 6, range.y + range.height / 2);
  await page.mouse.down();
  await page.mouse.move(range.x + range.width * 0.7, range.y + range.height / 2, { steps: 12 });
  await page.mouse.up();
  const percent = Number(await opacity.inputValue());
  assert.ok(percent >= 68 && percent <= 73, `slider result ${percent}`);
  assert.ok(Math.abs((await exported()).root.children[0].opacity - percent / 100) < 0.001);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal(await opacity.inputValue(), "100");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  assert.equal(Number(await opacity.inputValue()), percent);
  assert.deepEqual(await position(), initial);
  await opacity.focus();
  await opacity.press("End");
  passed.push("透明度 Slider 鼠标拖动、0/100 边界、实时属性和单次撤销通过");

  await page.getByLabel("X", { exact: true }).fill("80");
  await page.getByLabel("Y", { exact: true }).fill("80");
  await page.getByLabel("宽度", { exact: true }).fill("150");
  await page.getByLabel("高度", { exact: true }).fill("80");
  await page.getByLabel("背景色", { exact: true }).fill("#ffffff");
  await page.getByLabel("背景色", { exact: true }).press("Tab");
  const border = page.getByRole("region", { name: "边框", exact: true });
  const borderSwitch = border.getByRole("switch", { name: "启用边框", exact: true });
  await expect(borderSwitch).not.toBeChecked();
  await borderSwitch.check();
  await expect(border.getByLabel("宽度", { exact: true })).toHaveValue("1");
  await border.getByLabel("宽度", { exact: true }).fill("4");
  await border.getByLabel("颜色", { exact: true }).fill("#7744aa");
  await border.getByLabel("颜色", { exact: true }).press("Tab");
  for (const style of ["dashed", "dotted", "solid"]) {
    await border.getByLabel("样式", { exact: true }).selectOption(style);
    assert.equal((await exported()).root.children[0].borderStyle, style);
  }
  await page.waitForTimeout(80);
  const borderPixel = await pixel(82, 130);
  assert.ok(
    Math.abs(borderPixel[0] - 119) < 8 &&
      Math.abs(borderPixel[1] - 68) < 8 &&
      Math.abs(borderPixel[2] - 170) < 8,
    `border pixel ${borderPixel}`,
  );
  const borderWidth = border.getByLabel("宽度", { exact: true });
  await borderWidth.fill("0");
  await borderWidth.press("Enter");
  const hiddenBorder = (await exported()).root.children[0];
  assert.equal(hiddenBorder.borderWidth, 0);
  assert.equal(hiddenBorder.borderStyle, "solid");
  await expect.poll(() => pixel(82, 130)).toEqual([255, 255, 255, 255]);
  await borderWidth.fill("4");
  await borderWidth.press("Enter");
  const baseline = await pixel(236, 130);
  await page.getByRole("switch", { name: "启用阴影", exact: true }).check();
  for (const [label, value] of [
    ["水平偏移", "8"],
    ["垂直偏移", "10"],
    ["模糊", "0"],
    ["扩散", "4"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  const shadowOpacity = page
    .locator(".property-section")
    .filter({ has: page.getByRole("heading", { name: "阴影", exact: true }) })
    .getByRole("slider", { name: "透明度", exact: true });
  await shadowOpacity.focus();
  await shadowOpacity.press("End");
  await page.waitForTimeout(100);
  const shadowPixel = await pixel(236, 130);
  assert.ok(
    shadowPixel[0] < baseline[0] - 30,
    `shadow not rendered: ${baseline} -> ${shadowPixel}`,
  );
  const styled = (await exported()).root.children[0];
  assert.deepEqual(styled.boxShadow, {
    offsetX: 8,
    offsetY: 10,
    blur: 0,
    spread: 4,
    color: "#000000",
    opacity: 1,
  });
  assert.equal(styled.borderWidth, 4);
  assert.equal(styled.borderColor, "#7744aa");
  passed.push("边框三种样式、宽度为 0 时隐藏、真实 Canvas 边框像素、外阴影像素及完整配置导出通过");

  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  await page.locator(".layer-row").filter({ hasText: "Text" }).click();
  assert.equal(
    await page.getByRole("switch", { name: "启用阴影", exact: true }).isChecked(),
    true,
  );
  assert.equal(await border.getByLabel("宽度", { exact: true }).inputValue(), "4");
  assert.equal(await page.getByRole("radio", { name: "底部对齐", exact: true }).isChecked(), true);
  await page.getByRole("switch", { name: "启用阴影", exact: true }).uncheck();
  assert.equal((await exported()).root.children[0].boxShadow, undefined);
  passed.push("样式与对齐草稿恢复、禁用阴影通过");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight),
    "designer must not overflow vertically",
  );
  await page.screenshot({ path: "test-results/style-controls.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed, errors }, null, 2));
  await writeFile(
    "test-results/style-controls-acceptance.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
} finally {
  await browser.close();
}
