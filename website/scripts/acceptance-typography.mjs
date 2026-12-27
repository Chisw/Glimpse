import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const context = browser.contexts()[0];
const page = await context.newPage();
const errors = [];
const passed = [];
page.on("pageerror", (error) => errors.push(error.message));
const fill = async (label, value) => {
  await page.getByLabel(label, { exact: true }).fill(String(value));
};
const choose = async (label, value) => {
  await page.getByLabel(label, { exact: true }).selectOption(value);
};
async function exported() {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  const file = await pending;
  return JSON.parse(await unpackTemplate(await readFile(await file.path())));
}
async function ink() {
  await page.waitForTimeout(60);
  return page
    .locator(".canvas-artboard canvas")
    .first()
    .evaluate((canvas) => {
      const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      let minX = Infinity,
        maxX = -1,
        count = 0;
      const rows = [];
      for (let y = 0; y < canvas.height; y++) {
        let row = false;
        for (let x = 0; x < canvas.width; x++) {
          const p = (y * canvas.width + x) * 4;
          if (data[p] < 80 && data[p + 1] < 80 && data[p + 2] < 80 && data[p + 3] > 150) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            count++;
            row = true;
          }
        }
        if (row) rows.push(y);
      }
      const bands = [];
      for (const y of rows) {
        if (!bands.length || y > bands.at(-1).end + 1) bands.push({ start: y, end: y });
        else bands.at(-1).end = y;
      }
      return {
        left: (minX / canvas.width) * 360,
        width: ((maxX - minX) / canvas.width) * 360,
        count,
        bands: bands.map((band) => ((band.start + band.end) / 2 / canvas.height) * 270),
      };
    });
}
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3000/designer?template=blank");
  await page.locator("canvas").first().waitFor();
  await page.getByRole("button", { name: "添加文本节点", exact: true }).click();
  for (const [label, value] of [
    ["X", 40],
    ["Y", 40],
    ["宽度", 240],
    ["高度", 170],
    ["字号", 20],
  ])
    await fill(label, value);
  await fill("背景色", "#ffffff");
  await page.getByLabel("背景色", { exact: true }).press("Tab");
  await fill("文字颜色", "#000000");
  await page.getByLabel("文字颜色", { exact: true }).press("Tab");
  await fill("文本内容", "A\nB\nC");
  await fill("行高（%）", 100);
  const compact = await ink();
  await fill("行高（%）", 200);
  const loose = await ink();
  assert.equal(compact.bands.length, 3);
  assert.equal(loose.bands.length, 3);
  assert.ok(loose.bands[1] - loose.bands[0] > compact.bands[1] - compact.bands[0] + 15);
  passed.push("行高输入实际改变 Canvas 多行基线距离");

  await choose("空白处理", "nowrap");
  await fill("文本内容", "ABCD");
  const noLetter = await ink();
  await fill("字间距（px）", 6);
  const spacedLetter = await ink();
  assert.ok(spacedLetter.width > noLetter.width + 15, JSON.stringify({ noLetter, spacedLetter }));
  await fill("字间距（px）", 0);
  await fill("文本内容", "A B C");
  const noWord = await ink();
  await fill("词间距（px）", 12);
  const spacedWord = await ink();
  assert.ok(spacedWord.width > noWord.width + 20);
  await fill("词间距（px）", 0);
  await choose("空白处理", "pre-wrap");
  await fill("文本内容", "A\nB");
  const beforeIndent = await ink();
  await fill("首行缩进（px）", 30);
  const afterIndent = await ink();
  assert.ok(Math.abs(afterIndent.left - beforeIndent.left - 30) < 2);
  passed.push("字间距、词间距、每段首行缩进均改变实际绘制位置");

  await fill("首行缩进（px）", 0);
  await fill("文本内容", "ABCDE");
  await choose("文本装饰", "none");
  const plain = await ink();
  await choose("文本装饰", "underline");
  const underline = await ink();
  assert.ok(underline.count > plain.count + 20);
  await choose("文本装饰", "underline line-through");
  const both = await ink();
  assert.ok(both.count >= underline.count);
  passed.push("下划线与删除线在 Canvas 真实绘制");

  await choose("文本装饰", "none");
  await fill("行高（%）", 150);
  await fill("文本内容", "A  B\nC");
  for (const mode of ["normal", "nowrap", "pre", "pre-wrap", "pre-line"]) {
    await choose("空白处理", mode);
    const stats = await ink();
    assert.equal(stats.bands.length, mode === "normal" || mode === "nowrap" ? 1 : 2, mode);
    assert.equal((await exported()).root.children[0].whiteSpace, mode);
  }
  await choose("空白处理", "pre");
  const keptSpaces = await ink();
  await choose("空白处理", "pre-line");
  const foldedSpaces = await ink();
  assert.ok(keptSpaces.width > foldedSpaces.width + 3);
  passed.push("五种空白模式保留/折叠空格与硬换行通过");

  await choose("空白处理", "pre-wrap");
  await fill("宽度", 60);
  await fill("文本内容", "ABCDEFGHIJKLMNO");
  await choose("断词规则", "normal");
  const unbroken = await ink();
  await choose("断词规则", "break-all");
  const broken = await ink();
  assert.ok(broken.bands.length > unbroken.bands.length);
  await fill("文本内容", "你好世界");
  await choose("断词规则", "normal");
  const chineseNormal = await ink();
  await choose("断词规则", "keep-all");
  const chineseKeep = await ink();
  assert.ok(chineseNormal.bands.length > chineseKeep.bands.length);
  passed.push("长英文与中文在三种断词规则下有真实断行差异");

  await fill("宽度", 240);
  await fill("文本内容", "当前排版示例\nSecond paragraph 👩‍👩‍👧‍👦");
  for (const [label, value] of [
    ["行高（%）", 180],
    ["字间距（px）", 2],
    ["词间距（px）", 8],
    ["首行缩进（px）", 24],
  ])
    await fill(label, value);
  await choose("文本装饰", "underline line-through");
  await choose("空白处理", "pre-line");
  await choose("断词规则", "keep-all");
  const template = await exported();
  const node = template.root.children[0];
  assert.equal(node.lineHeight, 1.8);
  assert.equal(node.letterSpacing, 2);
  assert.equal(node.wordSpacing, 8);
  assert.equal(node.textIndent, 24);
  assert.equal(node.textDecoration, "underline line-through");
  assert.equal(node.whiteSpace, "pre-line");
  assert.equal(node.wordBreak, "keep-all");
  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  await page.locator(".layer-row").filter({ hasText: "Text" }).click();
  assert.equal(await page.getByLabel("行高（%）", { exact: true }).inputValue(), "180");
  assert.equal(await page.getByLabel("首行缩进（px）", { exact: true }).inputValue(), "24");
  await fill("首行缩进（px）", 36);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal(await page.getByLabel("首行缩进（px）", { exact: true }).inputValue(), "24");
  await page.getByRole("button", { name: "重做", exact: true }).click();
  assert.equal(await page.getByLabel("首行缩进（px）", { exact: true }).inputValue(), "36");
  await page
    .locator('input[type=file][accept="application/json,.json"]')
    .setInputFiles({
      name: "typography.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(template)),
    });
  await page.locator(".layer-row").filter({ hasText: "Text" }).click();
  assert.equal(await page.getByLabel("首行缩进（px）", { exact: true }).inputValue(), "24");
  passed.push("七项排版属性导出、草稿恢复、撤销重做及 JSON 导入通过");
  await page.getByLabel("断词规则", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/typography.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed, errors }, null, 2));
  await writeFile(
    "test-results/typography-acceptance.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
} finally {
  await browser.close();
}
