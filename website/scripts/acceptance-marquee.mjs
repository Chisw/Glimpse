import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = await browser.contexts()[0].newPage();
const errors = [],
  passed = [];
page.on("pageerror", (error) => errors.push(error.message));
const template = {
  schemaVersion: 1,
  id: "marquee",
  name: "框选与缩放验收",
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
        id: "a",
        kind: "Shape",
        name: "a",
        x: 60,
        y: 60,
        width: 80,
        height: 60,
        geometry: "rectangle",
        backgroundColor: "#bb91dc",
      },
      {
        id: "b",
        kind: "Shape",
        name: "b",
        x: 200,
        y: 160,
        width: 50,
        height: 50,
        geometry: "rectangle",
        backgroundColor: "#77bfa2",
      },
    ],
  },
};
const overlay = page.getByTestId("selection-marquee");
const row = (name) =>
  page
    .locator(".layer-row")
    .filter({ has: page.locator(".truncate", { hasText: new RegExp(`^${name}$`) }) });
async function point(x, y) {
  const rect = await page.locator(".canvas-artboard").boundingBox();
  return { x: rect.x + (x / 360) * rect.width, y: rect.y + (y / 270) * rect.height };
}
async function move(x, y) {
  const p = await point(x, y);
  await page.mouse.move(p.x, p.y, { steps: 12 });
}
async function begin(x, y) {
  const p = await point(x, y);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
}
async function selected(names) {
  await expect
    .poll(() => page.locator(".layer-row.selected .truncate").allTextContents())
    .toEqual(names);
}
async function load() {
  await page.getByLabel("导入模板文件", { exact: true }).setInputFiles({
    name: "marquee.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await row("b").waitFor();
  await selected(["画板"]);
}
async function exportTemplate() {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  return JSON.parse(await unpackTemplate(await readFile(await (await pending).path())));
}
try {
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  await load();
  await begin(20, 20);
  await move(100, 140);
  await expect(overlay).toHaveAttribute("data-mode", "contain");
  const originalStyle = await overlay.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      borderStyle: style.borderStyle,
      borderColor: style.borderColor,
      background: style.backgroundColor,
    };
  });
  assert.equal(originalStyle.borderStyle, "solid");
  assert.equal(originalStyle.borderColor, "rgb(155, 120, 189)");
  await page.mouse.up();
  await selected(["画板"]);
  await begin(100, 140);
  await move(20, 20);
  await expect(overlay).toHaveAttribute("data-mode", "intersect");
  assert.deepEqual(
    await overlay.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        borderStyle: style.borderStyle,
        borderColor: style.borderColor,
        background: style.backgroundColor,
      };
    }),
    originalStyle,
  );
  await page.screenshot({ path: "test-results/marquee-crossing.png" });
  await page.mouse.up();
  await selected(["a"]);
  passed.push(
    "相同选框，向右完整包含才选中，向左相交即选中，两种模式均保留原来的紫色实线与半透明填充",
  );
  await row("画板").click();
  await begin(20, 20);
  await move(160, 140);
  await page.mouse.up();
  await selected(["a"]);
  await begin(180, 140);
  await move(150, 130);
  await page.mouse.up();
  await selected(["画板"]);
  passed.push("完整包含和不相交的选择结果正确");
  await row("b").click();
  await page.keyboard.down("Shift");
  await begin(100, 140);
  await move(20, 20);
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await selected(["a", "b"]);
  await expect(row("b").locator("small")).toHaveText("基准");
  await row("b").click();
  await begin(100, 140);
  await move(20, 20);
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
  await page.mouse.up();
  await selected(["b"]);
  passed.push("Shift 相交框选追加并保留原有基准，Escape 取消不改变选择");
  await row("画板").click();
  await begin(160, 140);
  await move(40, 20);
  await expect(overlay).toHaveAttribute("data-mode", "intersect");
  await move(300, 240);
  await expect(overlay).toHaveAttribute("data-mode", "contain");
  await page.mouse.up();
  await selected(["b"]);
  passed.push("同一次拖动跨越起点可实时切换两种模式");
  await row("画板").click();
  await begin(10, 10);
  await move(380, 290);
  await expect(overlay).toBeVisible();
  await expect(overlay).toHaveAttribute("data-mode", "contain");
  await page.screenshot({ path: "test-results/marquee-outside-panel.png" });
  await page.mouse.up();
  await selected(["a", "b"]);
  await expect(overlay).toHaveCount(0);
  await row("画板").click();
  await begin(100, 140);
  await move(-20, -20);
  await expect(overlay).toBeVisible();
  await expect(overlay).toHaveAttribute("data-mode", "intersect");
  await page.mouse.up();
  await selected(["a"]);
  await row("画板").click();
  await begin(380, 290);
  await move(100, 80);
  await page.mouse.up();
  await selected(["a", "b"]);
  passed.push("从 Panel 内拖出边界仍持续框选并正确释放，从外部开始反向框选也正常");
  await load();
  await row("a").click();
  await begin(143, 90);
  await move(183, 90);
  await expect(overlay).toHaveCount(0);
  await page.mouse.up();
  await selected(["a"]);
  const width = Number(await page.getByLabel("宽度", { exact: true }).inputValue());
  assert.ok(width > 110);
  let exported = await exportTemplate();
  assert.equal(exported.root.children[0].width, width);
  assert.equal(exported.root.children[1].width, 50);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await selected(["a"]);
  await expect(page.getByLabel("宽度", { exact: true })).toHaveValue("80");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await selected(["a"]);
  await expect(page.getByLabel("宽度", { exact: true })).toHaveValue(String(width));
  await begin(60 + width / 2, 123);
  await move(60 + width / 2, 153);
  await expect(overlay).toHaveCount(0);
  await page.mouse.up();
  await selected(["a"]);
  assert.ok(Number(await page.getByLabel("高度", { exact: true }).inputValue()) > 80);
  passed.push("实际拖动宽高缩放手柄不触发框选，尺寸生效且选择与撤销重做保持");
  await page.screenshot({ path: "test-results/marquee-resize-selection.png" });
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/marquee-acceptance.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
  console.log(JSON.stringify({ passed, errors }, null, 2));
} finally {
  await browser.close();
}
