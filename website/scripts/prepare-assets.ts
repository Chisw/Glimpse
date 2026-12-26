import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { catalog } from "../src/core/template/samples";
const destination = join(process.cwd(), "public/templates-data");
await mkdir(destination, { recursive: true });
for (const item of catalog)
  await writeFile(join(destination, `${item.id}.json`), JSON.stringify(item.template, null, 2));
console.log(`${catalog.length} template examples generated.`);
