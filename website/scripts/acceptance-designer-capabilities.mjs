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

  const button = (name) => page.getByRole("button", { name, exact: true });
  const edit = async (name, value) => {
    await input(name).fill(value);
    await input(name).press("Enter");
  };
  const fixture = {
    schemaVersion: 1,
    id: "refinements",
    name: "设计器能力收敛验收",
    fields: { theme: { primary: "#123456" }, query: { id: "a/b", count: 0, enabled: false } },
    root: {
      id: "root",
      kind: "Panel",
      name: "画板",
      x: 0,
      y: 0,
      width: 360,
      height: 270,
      backgroundColor: "#ffffff",
      constants: {
        primary: { type: "color", value: "#123456" },
        free: { type: "text", value: "unused" },
      },
      children: [
        {
          id: "black",
          kind: "Shape",
          name: "黑色背景",
          geometry: "rectangle",
          x: 0,
          y: 0,
          width: 180,
          height: 270,
          backgroundColor: "#000000",
        },
        {
          id: "glass",
          kind: "Frame",
          name: "透明框架",
          x: 100,
          y: 50,
          width: 160,
          height: 140,
          backgroundColor: "#ffffff00",
          borderRadius: 20,
          children: [
            {
              id: "text",
              kind: "Text",
              name: "清晰文字",
              x: 12,
              y: 40,
              width: 130,
              height: 45,
              content: "Text Test",
              fontSize: 25,
              color: "$primary",
            },
          ],
        },
        {
          id: "image",
          kind: "Img",
          name: "图片节点",
          x: 20,
          y: 200,
          width: 50,
          height: 50,
          src: "/logo.png",
        },
        {
          id: "button",
          kind: "Control",
          type: "button",
          name: "接口按钮",
          x: 220,
          y: 210,
          width: 120,
          height: 40,
          content: "调用接口",
        },
      ],
    },
  };
  await load(fixture);
  await layer("画板").click();
  for (const name of ["W", "H", "旋转角度（°）", "层级"]) await expect(input(name)).toHaveCount(0);
  await expect(input("列数")).toHaveValue("4");
  await expect(input("行数")).toHaveValue("3");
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
  assert.deepEqual(await pixel(178, 75), [0, 0, 0]);
  assert.deepEqual(await pixel(80, 75), [0, 0, 0]);
  assert.deepEqual(await pixel(280, 75), [255, 255, 255]);
  passed.push("透明框架内的背景边缘保持清晰");
  await layer("清晰文字").click();
  const consecutive = await page
    .locator(".designer-toolbar > .toolbar-group")
    .evaluate((e) =>
      [...e.children].some(
        (item, i, items) =>
          i > 0 &&
          item.classList.contains("toolbar-separator") &&
          items[i - 1].classList.contains("toolbar-separator"),
      ),
    );
  assert.equal(consecutive, false);
  assert.equal(
    await page
      .getByRole("group", { name: "文本水平对齐", exact: true })
      .evaluate((e) => e.nextElementSibling.classList.contains("toolbar-separator")),
    true,
  );
  await expect(page.getByRole("option", { name: "scroll · 滚动需求", exact: true })).toHaveCount(0);
  const group = page.getByRole("group", { name: "文字颜色 InputGroup", exact: true });
  const selectBox = await input("文字颜色模式").boundingBox();
  const valueBox = await input("文字颜色").boundingBox();
  assert.ok(Math.abs(selectBox.y - valueBox.y) < 1);
  await input("文字颜色模式").selectOption("fixed");
  await button("文字颜色色板").click();
  await expect(page.getByRole("dialog", { name: "文字颜色颜色选择器" })).toBeVisible();
  await edit("文字颜色HEX", "#44556680");
  await expect(input("文字颜色")).toHaveValue("#44556680");
  await page.keyboard.press("Escape");
  await input("文字颜色模式").selectOption("binding");
  await edit("文字颜色", "${theme.primary}");
  await expect(page.getByLabel("文字颜色当前预览", { exact: true })).toContainText("#123456");
  await input("文字颜色模式").selectOption("constant");
  passed.push("无连续分隔线、水平垂直独立分隔，整行颜色组、HEX 选色及绑定预览");
  await page.getByRole("tab", { name: "常量", exact: true }).click();
  await button("删除常量 primary").click();
  await expect(page.locator(".toast")).toContainText("清晰文字（text）");
  assert.ok((await exported()).root.constants.primary);
  await button("删除常量 free").click();
  assert.equal((await exported()).root.constants.free, undefined);
  await page.getByRole("tab", { name: "设计", exact: true }).click();
  await layer("清晰文字").click();
  await input("文字颜色模式").selectOption("fixed");
  await page.getByRole("tab", { name: "常量", exact: true }).click();
  await button("删除常量 primary").click();
  assert.equal((await exported()).root.constants.primary, undefined);
  await page.getByRole("tab", { name: "设计", exact: true }).click();
  passed.push("引用常量禁止删除并定位到节点名称，解除引用后可删除");
  await layer("接口按钮").click();
  await input("Action").selectOption("request");
  await input("接口 URL").fill("https://example.com/items/${query.id}");
  await input("Headers JSON").fill(JSON.stringify({ "X-Name": "${query.id}" }));
  await input("Headers JSON").press("Tab");
  await input("Body JSON").fill(
    JSON.stringify({ count: "${query.count}", enabled: "${query.enabled}" }),
  );
  await input("Body JSON").press("Tab");
  const request = JSON.parse(await page.getByLabel("接口请求预览", { exact: true }).textContent());
  assert.equal(request.request.url, "https://example.com/items/a%2Fb");
  assert.deepEqual(request.request.body, { count: 0, enabled: false });
  const border = page.getByRole("region", { name: "边框", exact: true });
  await border.getByRole("switch", { name: "启用边框", exact: true }).check();
  const borderWidth = border.getByLabel("宽度", { exact: true });
  await borderWidth.fill("2.26");
  await borderWidth.press("Enter");
  await expect(borderWidth).toHaveValue("2");
  await expect(borderWidth).toHaveAttribute("step", "1");
  const exportedAction = (await exported()).root.children.at(-1).action;
  assert.equal(exportedAction.type, "request");
  assert.equal(exportedAction.body.count, "${query.count}");
  passed.push("接口 URL/Headers/Body 注入及类型保留，导出原表达式，边框步进与整数");
  await layer("图片节点").click();
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({
    name: "test.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"),
  });
  await expect(page.locator(".toast")).toContainText("仅支持 PNG、JPEG、WebP");
  await expect(button("添加时钟节点")).toHaveCount(0);
  await expect(button("添加倒计时节点")).toHaveCount(0);
  await layer("画板").click();
  await button("预览").click();
  await edit("列数", "6");
  await edit("行数", "4");
  await expect(page.locator(".canvas-title")).toContainText("6 × 4");
  let saved = await exported();
  assert.equal(saved.root.width, 540);
  assert.equal(saved.root.height, 360);
  assert.equal(saved.root.columns, 6);
  assert.equal(saved.root.rows, 4);
  await button("返回编辑").click();
  await page.waitForTimeout(800);
  await page.goto("http://localhost:3000/designer");
  await page.locator("canvas").first().waitFor();
  assert.deepEqual((await exported()).root, saved.root);
  passed.push("GIF 文件拒绝，移除控件入口，预览行列切换及模板持久化");
  assert.deepEqual(errors, []);
  await page.screenshot({ path: "test-results/designer-capabilities.png" });
  await writeFile(
    "test-results/designer-capabilities.json",
    JSON.stringify({ passed, errors }, null, 2),
  );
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
