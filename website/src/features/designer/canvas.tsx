"use client";
import { nodeFlags } from "@/core/template/editor-operations";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import {
  Stage,
  Layer,
  Group as KonvaGroup,
  Rect,
  Text,
  Image as KonvaImage,
  Circle,
  Arc,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import {
  canScrollContainer,
  clipsChildren,
  contentExtent,
  marqueeSelection,
  marqueeBounds,
  type Marquee,
  scrollPosition,
  topSelection,
  type Point,
} from "@/core/template/layout";
import { nodeContent, resolvePath, type Data } from "@/core/template/model";
import { resolveRenderTree, type RenderNode as WidgetNode } from "@/core/template/repeat";
import { resolveNodeColors } from "@/core/template/colors";
import { RoundedRect } from "./rounded-rect";
import { BasicShape } from "./basic-shape";
import { NodeText } from "./node-text";
import { NodeBorder, NodeShadow } from "./node-decoration";
import { fittedRadii } from "@/core/template/border-radius";
import { hasTextContent, isProgressNode } from "@/core/template/node-types";
import { svgDataUrl } from "@/core/template/svg";
import { imageFit } from "@/core/template/image-fit";
import { useDesigner } from "./state";
// Konva starts a drag on every attached selection node; persist the gesture once.
let dragOwner: string | undefined;
function safeImage(src: string): boolean {
  return /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,|\/(?!\/))/.test(src);
}
function Picture({ node }: { node: WidgetNode }) {
  const data = node.bindingData;
  const fallbacks = useDesigner((s) => s.template.fieldFallbacks);
  const [image, setImage] = useState<HTMLImageElement>();
  const src =
    node.kind === "Svg" && node.svg
      ? svgDataUrl(node.svg, node.color)
      : node.binding
        ? String(resolvePath(data, node.binding, fallbacks) ?? "")
        : (node.src ?? "");
  useEffect(() => {
    setImage(undefined);
    if (node.kind !== "Svg" && !safeImage(src)) return;
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    let active = true;
    img.onload = () => {
      if (active) setImage(img);
    };
    img.src = src;
    return () => {
      active = false;
    };
  }, [src, node.kind]);
  const fit = image
    ? imageFit(
        image.width,
        image.height,
        node.width,
        node.height,
        node.kind === "Svg" ? "contain" : node.objectFit,
      )
    : undefined;
  return image && fit ? (
    <KonvaGroup
      clipFunc={(context) => {
        context.beginPath();
        context.roundRect(
          0,
          0,
          node.width,
          node.height,
          fittedRadii(node.borderRadius, node.width, node.height),
        );
        context.closePath();
      }}
    >
      <KonvaImage image={image} {...fit} />
    </KonvaGroup>
  ) : (
    <>
      <Rect width={node.width} height={node.height} fill="#e9e3ef" cornerRadius={8} />
      <Text
        text="图片"
        width={node.width}
        height={node.height}
        align="center"
        verticalAlign="middle"
        fill="#b3a0c2"
        fontSize={12}
      />
    </>
  );
}
function NodeView({
  node,
  onAction,
  locked = false,
}: {
  node: WidgetNode;
  onAction: (node: WidgetNode, data: Data) => void;
  locked?: boolean;
}) {
  const data = node.bindingData;
  const fallbacks = useDesigner((s) => s.template.fieldFallbacks);
  const constants = useDesigner((s) => s.template.root.constants);
  node = resolveNodeColors(node, data, fallbacks);
  const preview = useDesigner((s) => s.preview);
  const toolMode = useDesigner((s) => s.toolMode);
  const setBox = useDesigner((s) => s.setBox);
  const selectedIds = useDesigner((s) => s.selectedIds);
  const scrollOffsets = useDesigner((s) => s.scrollOffsets);
  const setScroll = useDesigner((s) => s.setScroll);
  const drag = useRef<{ start: Point }>(undefined);
  const extent = contentExtent(node);
  const scrollKey = preview && node.instanceKey ? node.instanceKey : node.id;
  const scroll = scrollPosition(node, scrollOffsets[scrollKey]);
  const select = useDesigner((s) => s.select);
  const scrollable = canScrollContainer(node);
  const content = nodeContent(node, data, constants, fallbacks);
  const value =
    node.binding && isProgressNode(node)
      ? Number(resolvePath(data, node.binding, fallbacks))
      : (node.value ?? 0);
  const editingLocked = locked || !!node.locked;
  if (node.hidden) return null;
  const ratio = Math.max(0, Math.min(1, (Number.isFinite(value) ? value : 0) / (node.max || 100)));
  return (
    <KonvaGroup
      id={scrollKey}
      name="widget-node"
      x={(node.kind === "Panel" ? 0 : node.x) + node.width / 2}
      y={(node.kind === "Panel" ? 0 : node.y) + node.height / 2}
      width={node.width}
      height={node.height}
      offsetX={node.width / 2}
      offsetY={node.height / 2}
      rotation={node.rotation ?? 0}
      opacity={node.opacity ?? 1}
      listening={preview || !editingLocked}
      draggable={!preview && !editingLocked && toolMode === "select" && node.kind !== "Panel"}
      onClick={(e) => {
        e.cancelBubble = true;
        if (toolMode === "hand") return;
        if (node.kind === "Panel" && !preview) return;
        if (preview) onAction(node, data);
        else select(node.id, !!(e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        if (toolMode === "hand") return;
        if (node.kind !== "Panel" || preview) preview ? onAction(node, data) : select(node.id);
      }}
      onDragStart={(e) => {
        if (e.target.id() !== node.id) return;
        if (dragOwner && dragOwner !== node.id) {
          e.cancelBubble = true;
          return;
        }
        dragOwner = node.id;
        if (!selectedIds.includes(node.id)) select(node.id);
        drag.current = {
          start: e.target
            .getParent()!
            .getAbsoluteTransform()
            .point({ x: node.x + node.width / 2, y: node.y + node.height / 2 }),
        };
        e.cancelBubble = true;
      }}
      onWheel={(e) => {
        if (!scrollable) return;
        const dx = e.evt.shiftKey ? e.evt.deltaY : e.evt.deltaX,
          dy = e.evt.shiftKey ? 0 : e.evt.deltaY;
        const next = {
          x: Math.max(0, Math.min(extent.width - node.width, scroll.x + dx)),
          y: Math.max(0, Math.min(extent.height - node.height, scroll.y + dy)),
        };
        if (next.x !== scroll.x || next.y !== scroll.y) {
          e.evt.preventDefault();
          e.cancelBubble = true;
          setScroll(scrollKey, next);
        }
      }}
      onDragEnd={(e) => {
        if (e.target.id() !== node.id) return;
        if (dragOwner !== node.id) {
          e.cancelBubble = true;
          return;
        }
        dragOwner = undefined;
        e.cancelBubble = true;
        if (drag.current) {
          const current = e.target.getAbsolutePosition(),
            zoom = useDesigner.getState().zoom;
          useDesigner.getState().moveSelected({
            x: (current.x - drag.current.start.x) / zoom,
            y: (current.y - drag.current.start.y) / zoom,
          });
          drag.current = undefined;
        }
      }}
      onTransformEnd={(e) => {
        if (e.target.id() !== node.id) return;
        e.cancelBubble = true;
        const target = e.target;
        const width = Math.max(8, Math.round(node.width * target.scaleX()));
        const height = Math.max(8, Math.round(node.height * target.scaleY()));
        target.scaleX(1);
        target.scaleY(1);
        setBox(
          node.id,
          {
            x: Math.round(target.x() - width / 2),
            y: Math.round(target.y() - height / 2),
            width,
            height,
          },
          Math.round(target.rotation() * 10) / 10,
        );
      }}
    >
      <NodeShadow node={node} />
      {node.kind === "Shape" ? (
        <BasicShape node={node} />
      ) : (
        <RoundedRect
          width={node.width}
          height={node.height}
          fill={
            isProgressNode(node) && node.shape === "circle"
              ? "#ffffff00"
              : (node.backgroundColor ?? "#ffffff00")
          }
          radii={node.borderRadius}
        />
      )}
      {(node.kind === "Img" || node.kind === "Svg") && <Picture node={node} />}
      {hasTextContent(node) && <NodeText node={node} content={content} />}
      {isProgressNode(node) &&
        (node.shape === "circle" ? (
          <>
            <Circle
              x={node.width / 2}
              y={node.height / 2}
              radius={Math.max(1, Math.min(node.width, node.height) / 2 - 5)}
              stroke={node.backgroundColor ?? "#e9e3ef"}
              strokeWidth={6}
            />
            <Arc
              x={node.width / 2}
              y={node.height / 2}
              innerRadius={Math.max(1, Math.min(node.width, node.height) / 2 - 8)}
              outerRadius={Math.max(2, Math.min(node.width, node.height) / 2 - 2)}
              angle={ratio * 360}
              rotation={-90}
              fill={node.color ?? "#8c79b4"}
            />
          </>
        ) : (
          <RoundedRect
            x={0}
            y={0}
            width={node.width * ratio}
            height={node.height}
            fill={node.color ?? "#8c79b4"}
            radii={node.borderRadius}
          />
        ))}
      <KonvaGroup
        clipFunc={
          clipsChildren(node)
            ? (context) => {
                context.beginPath();
                context.roundRect(
                  0,
                  0,
                  node.width,
                  node.height,
                  fittedRadii(node.borderRadius, node.width, node.height),
                );
                context.closePath();
              }
            : undefined
        }
      >
        <KonvaGroup x={-scroll.x} y={-scroll.y}>
          {node.children
            ?.slice()
            .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
            .map((child) => (
              <NodeView
                key={child.instanceKey ?? JSON.stringify([child.id])}
                node={child}
                onAction={onAction}
                locked={editingLocked}
              />
            ))}
        </KonvaGroup>
      </KonvaGroup>
      {scrollable && (
        <>
          {(node.overflow === "scroll" || extent.height > node.height) && (
            <Rect
              x={node.width - 5}
              y={(scroll.y / Math.max(1, extent.height)) * node.height}
              width={4}
              height={Math.max(8, (node.height * node.height) / extent.height)}
              cornerRadius={2}
              fill="#9283a0"
              opacity={0.65}
              listening={false}
            />
          )}
          {(node.overflow === "scroll" || extent.width > node.width) && (
            <Rect
              y={node.height - 5}
              x={(scroll.x / Math.max(1, extent.width)) * node.width}
              height={4}
              width={Math.max(8, (node.width * node.width) / extent.width)}
              cornerRadius={2}
              fill="#9283a0"
              opacity={0.65}
              listening={false}
            />
          )}
        </>
      )}
      {node.kind !== "Shape" && <NodeBorder node={node} />}
    </KonvaGroup>
  );
}
export default function Canvas({ onAction }: { onAction: (node: WidgetNode, data: Data) => void }) {
  const template = useDesigner((s) => s.template);
  const selectedIds = useDesigner((s) => s.selectedIds);
  const scrollOffsets = useDesigner((s) => s.scrollOffsets);
  const data = useDesigner((s) => s.data);
  const selectionStart = useRef<Point>(undefined);
  const [marquee, setMarquee] = useState<Marquee>();
  const zoom = useDesigner((s) => s.zoom);
  const preview = useDesigner((s) => s.preview);
  const root = resolveRenderTree(template.root, data, !preview);
  const toolMode = useDesigner((s) => s.toolMode);
  const transformer = useRef<Konva.Transformer>(null);
  const stage = useRef<Konva.Stage>(null);
  useEffect(() => {
    const targets = topSelection(template.root, selectedIds)
      .filter((id) => {
        const flags = nodeFlags(template.root, id);
        return !flags.locked && !flags.hidden;
      })
      .map((id) => stage.current?.findOne((node: Konva.Node) => node.id() === id))
      .filter((target): target is Konva.Node => !!target);
    transformer.current?.nodes(!preview && toolMode === "select" ? targets : []);
  }, [selectedIds, preview, toolMode, template, scrollOffsets, data]);
  const beginSelection = (event: MouseEvent) => {
    if (preview || toolMode === "hand" || event.button !== 0 || !stage.current) return;
    const rect = stage.current.container().getBoundingClientRect();
    const origin = { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
    selectionStart.current = origin;
    setMarquee(marqueeBounds(origin, origin));
    event.preventDefault();
  };
  useEffect(() => {
    const stageNode = stage.current;
    if (!stageNode || preview || toolMode === "hand") return;
    const surface = stageNode.container().closest(".canvas-surface");
    if (!surface) return;
    const locate = (event: MouseEvent) => {
      const rect = stageNode.container().getBoundingClientRect();
      return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
    };
    const cancel = () => {
      selectionStart.current = undefined;
      setMarquee(undefined);
    };
    const down = (event: Event) => {
      if (!(event instanceof MouseEvent) || event.button !== 0 || event.target !== surface) return;
      const origin = locate(event);
      selectionStart.current = origin;
      setMarquee(marqueeBounds(origin, origin));
      event.preventDefault();
    };
    const move = (event: MouseEvent) => {
      const origin = selectionStart.current;
      if (!origin) return;
      event.preventDefault();
      setMarquee(marqueeBounds(origin, locate(event)));
    };
    const up = (event: MouseEvent) => {
      const origin = selectionStart.current;
      if (!origin) return;
      const box = marqueeBounds(origin, locate(event)),
        state = useDesigner.getState();
      if (box.width > 2 && box.height > 2)
        state.selectMany(
          marqueeSelection(
            state.template.root,
            box,
            state.scrollOffsets,
            box.mode,
            resolveRenderTree(state.template.root, state.data, true),
          ),
          event.shiftKey || event.ctrlKey || event.metaKey,
        );
      else if (!event.shiftKey && !event.ctrlKey && !event.metaKey)
        state.select(state.template.root.id);
      cancel();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && selectionStart.current) {
        event.preventDefault();
        cancel();
      }
    };
    surface.addEventListener("mousedown", down);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key);
    return () => {
      surface.removeEventListener("mousedown", down);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key);
      selectionStart.current = undefined;
    };
  }, [preview, zoom, toolMode]);
  return (
    <>
      <Stage
        ref={stage}
        onMouseDown={(e) => {
          if (preview || toolMode === "hand" || e.evt.button !== 0) return;
          // Transformer anchors and its bounding border are manipulation controls, not blank canvas.
          if (e.target.findAncestor((node: Konva.Node) => node === transformer.current, true))
            return;
          const owner = e.target.findAncestor(".widget-node", true);
          if (owner && owner.id() !== root.id) return;
          beginSelection(e.evt);
        }}
        width={root.width * zoom}
        height={root.height * zoom}
        scaleX={zoom}
        scaleY={zoom}
      >
        <Layer>
          <NodeView node={root} onAction={onAction} />
          <Transformer
            ref={transformer}
            rotateAnchorOffset={25}
            rotateEnabled={selectedIds.length === 1 && selectedIds[0] !== root.id}
            resizeEnabled={selectedIds.length === 1 && selectedIds[0] !== root.id}
            rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
            rotationSnapTolerance={4}
            flipEnabled={false}
            padding={0}
            borderStroke="#ab8fce"
            anchorFill="#ffffff"
            anchorStroke="#ab8fce"
            anchorSize={7}
            anchorCornerRadius={2}
            boundBoxFunc={(oldBox, newBox) =>
              newBox.width < 8 || newBox.height < 8 ? oldBox : newBox
            }
          />
        </Layer>
      </Stage>
      {marquee &&
        stage.current &&
        createPortal(
          <div
            aria-hidden
            data-testid="selection-marquee"
            data-mode={marquee.mode}
            style={{
              position: "fixed",
              pointerEvents: "none",
              zIndex: 1000,
              left: stage.current.container().getBoundingClientRect().left + marquee.x * zoom,
              top: stage.current.container().getBoundingClientRect().top + marquee.y * zoom,
              width: marquee.width * zoom,
              height: marquee.height * zoom,
              border: "1px solid #9b78bd",
              background: "#a98aca22",
            }}
          />,
          document.body,
        )}
    </>
  );
}
