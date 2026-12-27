import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const context = browser.contexts()[0];
const errors = [];
const passed = [];
const open = async (route) => {
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`http://localhost:3000${route}`);
  return page;
};
const exported = async (page) => {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  const download = await waiting;
  return JSON.parse(await unpackTemplate(await readFile(await download.path())));
};
try {
  const home = await open("/");
  assert.equal((await home.locator(".brand > span").first().innerText()).trim(), "Glimpse");
  const popupWaiting = home.waitForEvent("popup");
  await home.locator(".site-header").getByRole("link", { name: "打开设计器", exact: true }).click();
  const popup = await popupWaiting;
  await popup.waitForURL("**/designer");
  assert.equal(home.url(), "http://localhost:3000/");
  await popup.close();
  passed.push("品牌首字母大写、顶部设计器入口新标签打开且原页面保留");

  for (const route of ["/", "/templates", "/templates/daily-word", "/download"]) {
    const page = await open(route);
    const endingPeriods = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const bad = [];
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (
          !parent ||
          parent.closest("script,style,textarea,[aria-hidden=true]") ||
          !parent.getClientRects().length
        )
          continue;
        const text = node.textContent.trim();
        if (/[。.]+$/.test(text)) bad.push(text);
      }
      return bad;
    });
    assert.deepEqual(endingPeriods, [], `${route}: trailing punctuation`);
    await page.close();
  }
  passed.push("首页、模板列表/详情和下载页面文案无结尾句号");

  const designer = await open("/designer?template=blank");
  await designer.locator("canvas").first().waitFor();
  const separators = await designer
    .locator(".designer-toolbar .toolbar-separator")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        const css = getComputedStyle(node);
        return {
          width: rect.width,
          height: rect.height,
          paddingLeft: css.paddingLeft,
          paddingRight: css.paddingRight,
        };
      }),
    );
  assert.ok(separators.length > 0);
  for (const separator of separators)
    assert.deepEqual(separator, { width: 1, height: 16, paddingLeft: "0px", paddingRight: "0px" });
  passed.push("工具栏分隔元素实际尺寸为 1×16px 线条");

  await designer.getByRole("button", { name: "添加按钮节点", exact: true }).click();
  await designer.getByLabel("Action", { exact: true }).selectOption("url");
  const raw =
    "https://example.com/search?word=${quote.key}&count=${quote.count}&enabled=${quote.enabled}";
  await designer.getByLabel("URL", { exact: true }).fill(raw);
  await designer.getByRole("tab", { name: "字段", exact: true }).click();
  const mock = designer.getByRole("textbox", { name: "模拟查询数据 JSON" });
  await mock.fill(JSON.stringify({ quote: { key: "风 & 雨", count: 0, enabled: false } }, null, 2));
  const urlPreview = designer.getByLabel("当前链接预览", { exact: true });
  assert.equal(
    await urlPreview.innerText(),
    "https://example.com/search?word=%E9%A3%8E%20%26%20%E9%9B%A8&count=0&enabled=false",
  );
  await mock.fill(JSON.stringify({ quote: { key: "updated", count: 0, enabled: false } }, null, 2));
  assert.equal(
    await urlPreview.innerText(),
    "https://example.com/search?word=updated&count=0&enabled=false",
  );
  await mock.fill(JSON.stringify({ quote: { count: 0, enabled: false } }, null, 2));
  await designer.getByText("待提供有效字段：quote.key", { exact: true }).waitFor();
  await mock.fill(JSON.stringify({ quote: { key: "updated", count: 0, enabled: false } }, null, 2));
  assert.equal((await exported(designer)).root.children[0].action.url, raw);
  passed.push(
    "动态 URL 预览随当前参数更新、编码特殊字符和保留 0/false，缺失字段提示且导出保留表达式",
  );

  await designer.getByRole("tab", { name: "设计", exact: true }).click();
  await designer.getByRole("button", { name: "预览", exact: true }).click();
  let box = await designer.locator(".canvas-artboard").boundingBox();
  await designer.mouse.click(box.x + (24 + 30) * 1.15, box.y + (24 + 20) * 1.15);
  await designer
    .getByRole("status")
    .filter({ hasText: "链接动作：https://example.com/search?word=updated&count=0&enabled=false" })
    .waitFor();
  await designer.getByRole("button", { name: "返回编辑", exact: true }).click();
  const angle = designer.getByLabel("旋转角度（°）", { exact: true });
  await angle.fill("30");
  assert.equal((await exported(designer)).root.children[0].rotation, 30);
  await angle.fill("0");
  await designer.getByLabel("X", { exact: true }).fill("80");
  await designer.getByLabel("Y", { exact: true }).fill("100");
  box = await designer.locator(".canvas-artboard").boundingBox();
  const centerX = box.x + 155 * 1.15;
  const centerY = box.y + 121 * 1.15;
  const radius = 21 * 1.15 + 28;
  await designer.mouse.move(centerX, centerY - radius);
  await designer.mouse.down();
  await designer.mouse.move(centerX + radius * Math.SQRT1_2, centerY - radius * Math.SQRT1_2, {
    steps: 15,
  });
  await designer.mouse.up();
  const rotation = Number(await angle.inputValue());
  assert.ok(rotation > 30 && rotation < 60, `rotation handle result: ${rotation}`);
  const template = await exported(designer);
  assert.equal(template.root.children[0].rotation, rotation);
  await designer.waitForTimeout(800);
  await designer.goto("http://localhost:3000/designer");
  await designer.locator("canvas").first().waitFor();
  await designer.locator(".layer-row").filter({ hasText: "Control" }).click();
  assert.equal(
    Number(await designer.getByLabel("旋转角度（°）", { exact: true }).inputValue()),
    rotation,
  );
  passed.push("角度输入、实际画板旋转手柄、角度导出与草稿恢复通过");

  await designer.screenshot({ path: "test-results/node-updates.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed, errors }, null, 2));
  await writeFile(
    "test-results/node-updates-acceptance.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
} finally {
  await browser.close();
}
