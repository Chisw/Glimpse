import { unpackTemplate } from "../src/core/template/template-package.ts";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const context = browser.contexts()[0];
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const passed = [];
const find = (node, id) =>
  node.id === id ? node : (node.children ?? []).map((child) => find(child, id)).find(Boolean);
async function exportedTemplate() {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出模板", exact: true }).click();
  const download = await pending;
  return JSON.parse(await unpackTemplate(await readFile(await download.path())));
}
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3000/designer?template=daily-word");
  await page.locator("canvas").first().waitFor();
  assert.equal(await page.locator(".designer-label").innerText(), "DESIGNER");
  assert.equal(await page.getByText("STUDIO", { exact: true }).count(), 0);
  await page.locator('[data-node-id="word"] .layer-select').click();
  const input = page.getByRole("combobox", { name: "添加推荐字体" });
  await input.click();
  const list = page.getByRole("listbox", { name: "默认字体选项" });
  assert.equal(await list.getByRole("option").count(), 3);
  for (const family of ["sans-serif", "serif", "monospace"]) {
    assert.ok((await list.innerText()).includes(family));
  }
  const safeSerif = list.getByRole("option", { name: "serif 衬线", exact: true });
  assert.equal(await safeSerif.isDisabled(), true);
  await input.press("Escape");
  await page.getByRole("button", { name: "移除字体 serif", exact: true }).click();
  await input.click();
  assert.equal(await safeSerif.isDisabled(), false);
  await safeSerif.click();
  await list.getByRole("option", { name: "monospace 等宽", exact: true }).click();
  await list.getByRole("option", { name: "sans-serif 无衬线", exact: true }).click();
  assert.equal(
    await page.getByRole("button", { name: "移除字体 monospace", exact: true }).count(),
    1,
  );
  assert.equal(
    await page.getByRole("button", { name: "移除字体 sans-serif", exact: true }).count(),
    1,
  );
  for (const option of await list.getByRole("option").all())
    assert.equal(await option.isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: /提高字体|降低字体/ }).count(), 0);
  passed.push("DESIGNER 更名、多选标签、已选安全字体禁用及移除后恢复通过");

  await input.fill("Noto Serif SC");
  await input.press("Enter");
  await page.getByRole("button", { name: "移除字体 Noto Serif SC", exact: true }).waitFor();
  await input.fill("  noto serif sc  ");
  await input.press("Enter");
  assert.equal(
    await page.locator(".font-family-tag").filter({ hasText: "Noto Serif SC" }).count(),
    1,
  );
  await input.fill("   ");
  await input.press("Enter");
  assert.equal(await page.locator(".font-family-tag").count(), 5);
  assert.match(
    await page.locator(".font-family-warning").innerText(),
    /自定义字体需要客户端持有对应字体文件/,
  );
  passed.push("自定义字体回车成标签、空值与重复值处理、字体文件提示通过");

  await input.press("Escape");
  await page.locator(".font-family-tags").scrollIntoViewIfNeeded();
  const sourceHandle = page.getByRole("button", {
    name: "拖拽排序字体 Noto Serif SC",
    exact: true,
  });
  const targetHandle = page.getByRole("button", { name: "拖拽排序字体 sans-serif", exact: true });
  const sourceBounds = await sourceHandle.boundingBox();
  const targetBounds = await targetHandle.boundingBox();
  const sourceX = sourceBounds.x + sourceBounds.width / 2;
  const sourceY = sourceBounds.y + sourceBounds.height / 2;
  await page.mouse.move(sourceX, sourceY);
  await page.mouse.down();
  await page.mouse.move(sourceX, sourceY - 8, { steps: 3 });
  await page.mouse.move(sourceX, targetBounds.y + targetBounds.height / 2, { steps: 12 });
  await page.mouse.up();
  // Let the drop animation and the sensor's post-drag click suppression finish.
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "移除字体 Georgia", exact: true }).click();
  await page
    .getByRole("button", { name: "移除字体 Georgia", exact: true })
    .waitFor({ state: "detached" });
  let template = await exportedTemplate();
  assert.deepEqual(find(template.root, "word").fontFamily, [
    "serif",
    "monospace",
    "Noto Serif SC",
    "sans-serif",
  ]);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  assert.equal(
    await page.getByRole("button", { name: "移除字体 Georgia", exact: true }).count(),
    1,
  );
  await page.getByRole("button", { name: "重做", exact: true }).click();
  assert.equal(
    await page.getByRole("button", { name: "移除字体 Georgia", exact: true }).count(),
    0,
  );
  passed.push("dnd-kit 实际拖拽排序、删除、撤销重做与数组导出通过");

  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  await page.locator('[data-node-id="word"] .layer-select').click();
  assert.equal(
    await page.getByRole("button", { name: "移除字体 Noto Serif SC", exact: true }).count(),
    1,
  );
  assert.deepEqual(find((await exportedTemplate()).root, "word").fontFamily, [
    "serif",
    "monospace",
    "Noto Serif SC",
    "sans-serif",
  ]);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: "font-template.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await page.getByRole("status").filter({ hasText: "模板已导入" }).waitFor();
  assert.deepEqual(find((await exportedTemplate()).root, "word").fontFamily, [
    "serif",
    "monospace",
    "Noto Serif SC",
    "sans-serif",
  ]);
  passed.push("字体数组的草稿恢复与 JSON 导入通过");

  const legacy = structuredClone(template);
  find(legacy.root, "word").fontFamily = "Georgia";
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: "legacy-font.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacy)),
  });
  await page.locator('[data-node-id="word"] .layer-select').click();
  assert.deepEqual(find((await exportedTemplate()).root, "word").fontFamily, ["Georgia"]);
  passed.push("旧版单字体模板迁移通过");

  // A legacy key belongs only to compatibility, never to displayed UI or new writes.
  await page.evaluate(() => {
    const current = JSON.parse(localStorage.getItem("glimpse.designer.draft.v1"));
    current.template.name = "旧草稿字体验收";
    current.template.root.children.find((node) => node.id === "word").fontFamily = "monospace";
    localStorage.setItem("glimpse.studio.draft.v1", JSON.stringify(current));
    localStorage.removeItem("glimpse.designer.draft.v1");
  });
  await page.reload();
  await page.locator("canvas").first().waitFor();
  assert.equal(
    await page.getByRole("textbox", { name: "模板名称" }).inputValue(),
    "旧草稿字体验收",
  );
  assert.deepEqual(find((await exportedTemplate()).root, "word").fontFamily, ["monospace"]);
  passed.push("更名前的本地草稿兼容通过");

  await page.locator('[data-node-id="word"] .layer-select').click();
  await page.getByRole("combobox", { name: "添加推荐字体" }).click();
  await page.screenshot({ path: "test-results/font-family-select.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed, errors }, null, 2));
  await writeFile(
    "test-results/fonts-acceptance.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
} finally {
  await browser.close();
}
