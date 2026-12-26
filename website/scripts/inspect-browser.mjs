import { chromium } from "@playwright/test";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const context = browser.contexts()[0];
const pages = context.pages();
const page =
  pages.find((p) => p.url().startsWith("http://localhost:3000")) || (await context.newPage());
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1440, height: 1000 });
await page.goto("http://localhost:3000");
await page.locator("h1").waitFor();
await page.screenshot({ path: "test-results/home.png", fullPage: true });
const designer = await context.newPage();
designer.on("pageerror", (e) => errors.push(e.message));
await designer.setViewportSize({ width: 1440, height: 1000 });
await designer.goto("http://localhost:3000/designer");
await designer.locator("canvas").first().waitFor();
await designer.screenshot({ path: "test-results/designer.png", fullPage: true });
console.log(
  JSON.stringify(
    { homeTitle: await page.title(), designerTitle: await designer.title(), errors },
    null,
    2,
  ),
);
await browser.close();
