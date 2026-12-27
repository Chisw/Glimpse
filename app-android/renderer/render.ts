import { clipsChildren } from "../../website/src/core/template/layout";
import { resolveNodeColors } from "../../website/src/core/template/colors";
import { imageFit } from "../../website/src/core/template/image-fit";
import { resolveRenderTree, type RenderNode } from "../../website/src/core/template/repeat";
import {
  nodeContent,
  parseMock,
  parseTemplate,
  resolvePath,
  type ResolvedNode,
} from "../../website/src/core/template/model";
import {
  hasTextContent,
  isProgressNode,
} from "../../website/src/core/template/node-types";
import { defaultData } from "../../website/src/core/template/samples";
import { shadowBitmap } from "../../website/src/core/template/shadow-bitmap";
import { shapePath } from "../../website/src/core/template/shape-path";
import {
  borderDash,
  borderWidth,
} from "../../website/src/core/template/styles";
import { svgDataUrl } from "../../website/src/core/template/svg";
import { paddingValues } from "../../website/src/core/template/padding";
import { layoutText } from "../../website/src/core/template/text-layout";
import {
  paintText,
  textPainter,
} from "../../website/src/core/template/text-painter";

declare const Snapshot: {
  ready(token: number, png: string, name: string, warning: string): void;
  failed(token: number, message: string): void;
};

function loadImage(src: string, timeoutMs: number): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => {
      img.removeAttribute("src");
      finish();
    }, timeoutMs);
    function finish(image?: HTMLImageElement) {
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(image);
    }
    img.onload = () => finish(img);
    img.onerror = () => finish();
    img.src = src;
  });
}

type LocalFont = {
  aliases: string[];
  weight: string;
  style: string;
  url: string;
};

const registered = new Map<string, Promise<string | undefined>>();
const fontFamilies = new Map<string, string>();

function registerFont(font: LocalFont, family: string) {
  const key = `${font.url}:${family}`;
  let result = registered.get(key);
  if (!result) {
    result = (async () => {
      try {
        const face = new FontFace(family, `url(${font.url})`, {
          weight: font.weight,
          style: font.style,
        });
        await face.load();
        document.fonts.add(face);
        return family;
      } catch {
        return undefined;
      }
    })();
    registered.set(key, result);
  }
  return result;
}

async function loadFonts(root: ResolvedNode, fonts: LocalFont[]) {
  const aliases = new Map<string, LocalFont[]>();
  for (const font of fonts) {
    for (const alias of new Set(font.aliases.map((value) => value.trim().toLowerCase()))) {
      const options = aliases.get(alias) ?? [];
      options.push(font);
      aliases.set(alias, options);
    }
  }
  const used = new Map<string, string | undefined>();
  async function visit(node: ResolvedNode) {
    if (node.hidden) return;
    if (hasTextContent(node) && node.fontFamily) {
      const families: string[] = [];
      for (const family of node.fontFamily) {
        const key = family.trim().toLowerCase();
        if (["sans-serif", "serif", "monospace"].includes(key)) {
          families.push(family);
          continue;
        }
        const faces = aliases.get(key);
        if (!faces?.length) {
          families.push(family);
          continue;
        }
        if (!used.has(key)) {
          // Use internal names to avoid collisions with built-in families and other aliases.
          const id = `${faces[0].url}:${key}`;
          let internal = fontFamilies.get(id);
          if (!internal) {
            internal = `glimpse-local-${fontFamilies.size}`;
            fontFamilies.set(id, internal);
          }
          const styles = new Set<string>();
          const loaded = await Promise.all(faces.flatMap((font) => {
            const style = `${font.style}/${font.weight}`;
            if (styles.has(style)) return [];
            styles.add(style);
            return [registerFont(font, internal)];
          }));
          used.set(key, loaded.find(Boolean));
        }
        families.push(used.get(key) ?? family);
      }
      node.fontFamily = families;
    }
    for (const child of node.children ?? []) await visit(child);
  }
  await visit(root);
  return [...used.values()].some((font) => !font);
}

async function render(json: string, input: string, fonts: LocalFont[]) {
  const template = parseTemplate(JSON.parse(json));
  const data = input.trim() ? parseMock(input) : (template.fields ?? defaultData);
  const { fieldFallbacks: fallbacks } = template;
  const root = resolveRenderTree(template.root, data);
  const canvas = document.createElement("canvas");
  const scale = 640 / Math.max(root.width, root.height);
  canvas.width = Math.max(1, Math.round(root.width * scale));
  canvas.height = Math.max(1, Math.round(root.height * scale));
  const context = canvas.getContext("2d")!;
  context.scale(canvas.width / root.width, canvas.height / root.height);
  const warnings = new Set<string>();
  if (fonts.length > 0 && await loadFonts(root, fonts))
    warnings.add("部分本地字体无法加载，已使用备用字体");
  const images = new Map<string, Promise<HTMLImageElement | undefined>>();

  const imageDeadline = performance.now() + 12000;

  function imageSource(node: RenderNode): string | undefined {
    if (node.kind === "Svg" && node.svg) return svgDataUrl(node.svg, node.color);
    if (node.kind !== "Img") return;
    const src = node.binding
      ? String(resolvePath(node.bindingData, node.binding, fallbacks) ?? "")
      : (node.src ?? "");
    if (/^https?:\/\//i.test(src)) return `/remote-image?src=${encodeURIComponent(src)}`;
    if (src === "/logo.png" || /^data:image\/(png|jpeg|webp);base64,/i.test(src)) return src;
  }

  function preloadImages(node: RenderNode) {
    if (node.hidden) return;
    const src = imageSource(node);
    if (src && !images.has(src)) {
      images.set(src, loadImage(src, Math.max(0, imageDeadline - performance.now())));
    }
    for (const child of node.children ?? []) preloadImages(child);
  }
  preloadImages(root);

  async function drawImage(ctx: CanvasRenderingContext2D, node: RenderNode) {
    const src = imageSource(node);
    const image = src ? await images.get(src) : undefined;
    if (!image?.naturalWidth || !image.naturalHeight) {
      warnings.add("部分图片无法显示，请检查图片地址、网络和图片格式（PNG、JPEG 或 WebP）");
      return;
    }
    ctx.save();
    shapePath(ctx, node, 0, 0, node.width, node.height);
    ctx.clip();
    const fit = imageFit(
      image.naturalWidth,
      image.naturalHeight,
      node.width,
      node.height,
      node.kind === "Svg" ? "contain" : node.objectFit,
    );
    ctx.drawImage(image, fit.x, fit.y, fit.width, fit.height);
    ctx.restore();
  }

  async function draw(ctx: CanvasRenderingContext2D, raw: RenderNode) {
    if (raw.hidden) return;
    const data = raw.bindingData;
    const node = resolveNodeColors(raw, data, fallbacks);
    const { width, height } = node;
    const line = node.kind === "Shape" && node.geometry === "line";
    const stroke = borderWidth(node);
    const inset = node.kind === "Shape" && !line ? stroke / 2 : 0;
    if (node.action) warnings.add("桌面可通过顶部入口打开模板动作");
    if (node.overflow === "auto" || node.overflow === "scroll")
      warnings.add("滚动容器在桌面上显示初始区域");

    // Composite opacity once so overlapping children do not show through their siblings.
    const opacity = node.opacity ?? 1;
    if (opacity === 0) return;
    if (opacity < 1) {
      const layer = document.createElement("canvas");
      layer.width = canvas.width;
      layer.height = canvas.height;
      const layerContext = layer.getContext("2d")!;
      layerContext.setTransform(ctx.getTransform());
      await draw(layerContext, { ...raw, opacity: 1 });
      ctx.save();
      ctx.resetTransform();
      ctx.globalAlpha *= opacity;
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
      layer.width = 0;
      return;
    }

    ctx.save();
    ctx.translate(node.x + width / 2, node.y + height / 2);
    ctx.rotate(((node.rotation ?? 0) * Math.PI) / 180);
    ctx.translate(-width / 2, -height / 2);

    const shadow = shadowBitmap(node);
    if (shadow)
      ctx.drawImage(
        shadow.canvas,
        -shadow.padding,
        -shadow.padding,
        shadow.width,
        shadow.height,
      );
    if (!line && !(isProgressNode(node) && node.shape === "circle")) {
      shapePath(
        ctx,
        node,
        inset,
        inset,
        width - inset * 2,
        height - inset * 2,
        -inset,
      );
      ctx.fillStyle = node.backgroundColor ?? "transparent";
      ctx.fill();
    }
    if (node.kind === "Img" || node.kind === "Svg") await drawImage(ctx, node);
    if (hasTextContent(node)) {
      ctx.save();
      const { left, top } = paddingValues(node);
      ctx.translate(left, top);
      const content = nodeContent(
        node,
        data,
        template.root.constants,
        fallbacks,
      );
      paintText(
        ctx,
        node,
        layoutText(content, node, textPainter(ctx, node).measure),
      );
      ctx.restore();
    }
    if (isProgressNode(node)) {
      const value = node.binding
        ? Number(resolvePath(data, node.binding, fallbacks))
        : (node.value ?? 0);
      const ratio = Math.max(
        0,
        Math.min(1, (Number.isFinite(value) ? value : 0) / (node.max || 100)),
      );
      ctx.fillStyle = node.color ?? "#8c79b4";
      if (node.shape === "circle") {
        const radius = Math.max(1, Math.min(width, height) / 2 - 5);
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, radius, 0, 2 * Math.PI);
        ctx.strokeStyle = node.backgroundColor ?? "#e9e3ef";
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(
          width / 2,
          height / 2,
          radius,
          -Math.PI / 2,
          (ratio * 2 - 0.5) * Math.PI,
        );
        ctx.strokeStyle = ctx.fillStyle;
        ctx.stroke();
      } else {
        shapePath(ctx, node, 0, 0, width * ratio, height);
        ctx.fill();
      }
    }
    if (node.children?.length) {
      ctx.save();
      if (clipsChildren(node)) {
        shapePath(ctx, node, 0, 0, width, height);
        ctx.clip();
      }
      for (const child of node.children
        .slice()
        .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)))
        await draw(ctx, child);
      ctx.restore();
    }
    if (stroke > 0) {
      const inner = line ? 0 : stroke / 2;
      shapePath(
        ctx,
        node,
        inner,
        inner,
        width - 2 * inner,
        height - 2 * inner,
        -inner,
      );
      ctx.strokeStyle = node.borderColor ?? "#8c79b4";
      ctx.lineWidth = stroke;
      ctx.setLineDash(borderDash(node.borderStyle, stroke));
      ctx.lineCap = node.borderStyle === "dotted" ? "round" : "butt";
      ctx.stroke();
    }
    ctx.restore();
  }

  await draw(context, root);
  return {
    png: canvas.toDataURL("image/png").split(",")[1],
    name: template.name,
    warning: [...warnings].join("\n"),
  };
}

// Android 6 can run a newer System WebView independently of its OS version.
Object.assign(window, {
  async renderTemplate(token: number, json: string, data: string, fonts: LocalFont[]) {
    try {
      if (
        !CanvasRenderingContext2D.prototype.roundRect ||
        !window.structuredClone ||
        !Object.hasOwn
      )
        throw new Error("请更新 Android System WebView 后再预览模板");
      const { png, name, warning } = await render(json, data, fonts);
      Snapshot.ready(token, png, name, warning);
    } catch (error) {
      Snapshot.failed(
        token,
        error instanceof Error ? error.message : String(error),
      );
    }
  },
});
