import { borderRadiusCss, rootRadiusCss } from "@/core/template/border-radius";
import {
  hasTextContent,
  isProgressNode,
  truncatesText,
  wrapsText,
} from "@/core/template/node-types";
import { svgDataUrl } from "@/core/template/svg";
import type { FieldFallbacks } from "@/core/template/field-rules";
import type { Constants } from "@/core/template/constants";
import { resolveNodeColors } from "@/core/template/colors";
import { fontFamilyToCss } from "@/core/template/fonts";
import { borderWidth, boxShadowCss } from "@/core/template/styles";
import { canScrollContainer, clipsChildren, isContainer } from "@/core/template/layout";
import { paddingValues } from "@/core/template/padding";
import { resolveRenderTree, type RenderNode as WidgetNode } from "@/core/template/repeat";
import type { Template, Data } from "@/core/template/model";
import { nodeContent, resolvePath } from "@/core/template/model";
import { normalizeWhitespace } from "@/core/template/text-layout";
import { defaultData } from "@/core/template/samples";
import { useId, type CSSProperties } from "react";

function PreviewNode({
  node,
  constants,
  fallbacks,
  parentWidth,
  parentHeight,
  canvasWidth,
}: {
  node: WidgetNode;
  constants?: Constants;
  fallbacks?: FieldFallbacks;
  parentWidth: number;
  parentHeight: number;
  canvasWidth: number;
}) {
  const shadowId = useId();
  if (node.hidden) return null;
  const data = node.bindingData;
  node = resolveNodeColors(node, data, fallbacks);
  const line = node.kind === "Shape" && node.geometry === "line";
  const unit = (value: number) => `${(value / canvasWidth) * 100}cqw`;
  const circle = isProgressNode(node) && node.shape === "circle";
  const style: CSSProperties = {
    position: "absolute",
    left: `${(node.x / parentWidth) * 100}%`,
    top: `${(node.y / parentHeight) * 100}%`,
    width: `${(node.width / parentWidth) * 100}%`,
    height: `${(node.height / parentHeight) * 100}%`,
    color: node.color,
    background: circle || line ? "transparent" : node.backgroundColor,
    borderRadius:
      node.kind === "Shape" && node.geometry === "ellipse"
        ? "50%"
        : borderRadiusCss(node.borderRadius, canvasWidth, node.width, node.height),
    opacity: node.opacity,
    transform: `rotate(${node.rotation ?? 0}deg)`,
    transformOrigin: "center",
    fontSize: unit(node.fontSize ?? 14),
    fontFamily: fontFamilyToCss(node.fontFamily),
    fontWeight: node.fontWeight === "bold" ? 700 : 400,
    fontStyle: node.fontStyle,
    textAlign:
      node.textAlign ??
      (node.kind === "Control" && (!node.type || node.type === "button") ? "center" : "left"),
    whiteSpace: node.whiteSpace ?? "pre-wrap",
    wordBreak: node.wordBreak ?? "normal",
    overflowWrap: "normal",
    lineHeight: node.lineHeight ?? 1.35,
    letterSpacing: unit(node.letterSpacing ?? 0),
    wordSpacing: unit(node.wordSpacing ?? 0),
    textIndent: unit(node.textIndent ?? 0),
    textDecoration: node.textDecoration ?? "none",
    boxShadow: line ? undefined : boxShadowCss(node.boxShadow, canvasWidth),
  };
  const width = borderWidth(node);
  const textNode = hasTextContent(node);
  const truncate = truncatesText(node);
  const textOverflow = truncate ? "hidden" : "visible";
  const preserveSpaces =
    node.whiteSpace === undefined || node.whiteSpace === "pre" || node.whiteSpace === "pre-wrap";
  const whiteSpace = preserveSpaces
    ? wrapsText(node)
      ? "pre-wrap"
      : "pre"
    : wrapsText(node)
      ? "normal"
      : "nowrap";
  const { top, right, bottom, left } = paddingValues(node);
  const alignment = node.verticalAlign ?? (node.kind === "Control" ? "middle" : "top");
  const value = node.binding
    ? Number(resolvePath(data, node.binding, fallbacks))
    : (node.value ?? 0);
  const ratio = Math.max(0, Math.min(1, (Number.isFinite(value) ? value : 0) / (node.max || 100)));
  return (
    <div style={style}>
      {line && (
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${node.width} ${node.height}`}
          style={{ overflow: "visible" }}
        >
          {node.boxShadow && (
            <defs>
              <filter
                id={shadowId}
                x="-500%"
                y="-500%"
                width="1100%"
                height="1100%"
                colorInterpolationFilters="sRGB"
              >
                <feMorphology
                  operator={node.boxShadow.spread < 0 ? "erode" : "dilate"}
                  radius={Math.abs(node.boxShadow.spread)}
                  in="SourceAlpha"
                  result="spread"
                />
                <feGaussianBlur in="spread" stdDeviation={node.boxShadow.blur / 2} result="blur" />
                <feOffset
                  in="blur"
                  dx={node.boxShadow.offsetX}
                  dy={node.boxShadow.offsetY}
                  result="offset"
                />
                <feFlood
                  floodColor={node.boxShadow.color}
                  floodOpacity={node.boxShadow.opacity}
                  result="color"
                />
                <feComposite in="color" in2="offset" operator="in" result="shadow" />
                <feMerge>
                  <feMergeNode in="shadow" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
          )}
          <line
            x1={width / 2}
            y1={node.height / 2}
            x2={node.width - width / 2}
            y2={node.height / 2}
            stroke={node.borderColor}
            strokeWidth={width}
            strokeDasharray={
              node.borderStyle === "dashed"
                ? `${width * 3} ${width * 2}`
                : node.borderStyle === "dotted"
                  ? `0 ${width * 2}`
                  : undefined
            }
            strokeLinecap={node.borderStyle === "dotted" ? "round" : "butt"}
            filter={node.boxShadow ? `url(#${shadowId})` : undefined}
          />
        </svg>
      )}
      {node.kind === "Svg" && node.svg && (
        <img
          src={svgDataUrl(node.svg, node.color)}
          alt=""
          className="size-full object-contain"
          style={{ borderRadius: "inherit" }}
        />
      )}
      {node.kind === "Img" && (
        <img
          src={
            node.binding
              ? String(resolvePath(data, node.binding, fallbacks) ?? "")
              : node.src || "/logo.png"
          }
          alt=""
          className="size-full object-cover"
          style={{ borderRadius: "inherit", objectFit: node.objectFit ?? "cover" }}
        />
      )}
      {textNode && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: unit(Math.min(node.width, node.maxWidth ?? node.width)),
            height: unit(
              truncate ? Math.min(node.height, node.maxHeight ?? node.height) : node.height,
            ),
            display: "flex",
            flexDirection: "column",
            justifyContent:
              alignment === "middle"
                ? "center"
                : alignment === "bottom"
                  ? "flex-end"
                  : "flex-start",
            paddingTop: unit(top),
            paddingRight: unit(right),
            paddingBottom: unit(bottom),
            paddingLeft: unit(left),
            overflow: textOverflow,
          }}
        >
          <div
            style={{
              width: "100%",
              whiteSpace,
              overflow: textOverflow,
              ...(truncate && node.maxLines
                ? {
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: node.maxLines,
                    maxHeight: unit(
                      node.maxLines * (node.fontSize ?? 14) * (node.lineHeight ?? 1.35),
                    ),
                  }
                : {}),
            }}
          >
            {normalizeWhitespace(nodeContent(node, data, constants, fallbacks), node.whiteSpace)
              .split("\n")
              .map((paragraph, index) => (
                <div
                  key={index}
                  style={{ minHeight: unit((node.fontSize ?? 14) * (node.lineHeight ?? 1.35)) }}
                >
                  {paragraph || "\u200b"}
                </div>
              ))}
          </div>
        </div>
      )}
      {isProgressNode(node) &&
        (circle ? (
          <svg className="size-full" viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke={node.backgroundColor}
              strokeWidth="8"
            />
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke={node.color}
              strokeWidth="8"
              strokeDasharray={`${ratio * 264} 264`}
              transform="rotate(-90 50 50)"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <div
            style={{
              position: "absolute",
              left: 0,
              bottom: 0,
              background: node.color,
              borderRadius: "inherit",
              width: `${ratio * 100}%`,
              height: "100%",
            }}
          />
        ))}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "inherit",
          overflow: isContainer(node)
            ? canScrollContainer(node)
              ? node.overflow
              : clipsChildren(node)
                ? "hidden"
                : "visible"
            : undefined,
        }}
      >
        {node.children
          ?.slice()
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
          .map((child) => (
            <PreviewNode
              key={child.instanceKey ?? JSON.stringify([child.id])}
              node={child}
              constants={constants}
              fallbacks={fallbacks}
              parentWidth={node.width}
              parentHeight={node.height}
              canvasWidth={canvasWidth}
            />
          ))}
      </div>
      {!line && width > 0 && (
        <div
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            borderWidth: unit(width),
            borderStyle: node.borderStyle ?? "solid",
            borderColor: node.borderColor ?? "#8c79b4",
            borderRadius: "inherit",
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}

export function WidgetPreview({
  template,
  data = template.fields ?? defaultData,
}: {
  template: Template;
  data?: Data;
}) {
  return (
    <div
      className="widget-preview"
      style={{
        aspectRatio: `${template.root.width} / ${template.root.height}`,
        borderRadius: rootRadiusCss(
          template.root.borderRadius,
          template.root.width,
          template.root.height,
        ),
      }}
    >
      <PreviewNode
        node={resolveRenderTree(template.root, data)}
        constants={template.root.constants}
        fallbacks={template.fieldFallbacks}
        parentWidth={template.root.width}
        parentHeight={template.root.height}
        canvasWidth={template.root.width}
      />
    </div>
  );
}
