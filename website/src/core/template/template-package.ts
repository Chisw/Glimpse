import {
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
  type FileEntry,
} from "@zip.js/zip.js";

export const templatePackageExtension = ".glimpse";
const entryName = "template.json";
const maxTemplateBytes = 6 * 1024 * 1024;
const maxPackageBytes = 7 * 1024 * 1024;
const textDecoder = new TextDecoder("utf-8", { fatal: true });

export async function packTemplate(json: string) {
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > maxTemplateBytes) throw new Error("模板 JSON 不得超过 6 MiB");
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false, zip64: false });
  await zip.add(entryName, new Uint8ArrayReader(bytes), { level: 6 });
  return zip.close();
}

export async function unpackTemplate(source: Blob | Uint8Array): Promise<string> {
  if ((source instanceof Blob ? source.size : source.length) > maxPackageBytes)
    throw new Error("模板文件不得超过 7 MiB");
  const bytes = source instanceof Blob ? new Uint8Array(await source.arrayBuffer()) : source;
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  if (!isZip) {
    if (bytes.length > maxTemplateBytes) throw new Error("模板 JSON 不得超过 6 MiB");
    return textDecoder.decode(bytes);
  }

  const entriesError = "模板包必须只包含一个 template.json";
  const zip = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
  try {
    let file: FileEntry | undefined;
    for await (const entry of zip.getEntriesGenerator()) {
      if (file || entry.directory || entry.filename !== entryName) throw new Error(entriesError);
      file = entry;
    }
    if (!file) throw new Error(entriesError);
    if (file.encrypted) throw new Error("模板包不能加密");
    if (file.uncompressedSize > maxTemplateBytes) throw new Error("解压后的模板不得超过 6 MiB");
    const chunks: Uint8Array[] = [];
    let size = 0;
    await file.getData(
      new WritableStream<Uint8Array>({
        write(chunk) {
          size += chunk.byteLength;
          if (size > maxTemplateBytes) throw new Error("解压后的模板不得超过 6 MiB");
          chunks.push(chunk);
        },
      }),
      { checkSignature: true },
    );
    const json = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      json.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return textDecoder.decode(json);
  } finally {
    await zip.close();
  }
}
