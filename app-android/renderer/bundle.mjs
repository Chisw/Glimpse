import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const website = createRequire(
  new URL("../../website/package.json", import.meta.url),
);
const tsx = createRequire(website.resolve("tsx/package.json"));
const { build } = tsx("esbuild");

await build({
  entryPoints: [fileURLToPath(new URL("render.ts", import.meta.url))],
  bundle: true,
  target: "chrome99",
  outfile: process.argv[2],
});
