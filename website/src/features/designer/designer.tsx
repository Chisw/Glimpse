"use client";
import { nodeFlags, orderedChildren } from "@/core/template/editor-operations";
import { parentOf } from "@/core/template/layout";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Brand } from "@/components/site-header";
import { Icon } from "@/components/icon";
import {
  findNode,
  updateNode,
  parseMock,
  parseTemplate,
  type WidgetNode,
} from "@/core/template/model";
import { defaultData, getTemplate } from "@/core/template/samples";
import { clampZoom, fittedViewport, zoomAt, type Viewport } from "./viewport";
import { useDesigner } from "./state";
import { presetGroups, findPreset, type NodePresetId } from "@/core/template/node-presets";
import { hasTextContent, wrapsText } from "@/core/template/node-types";
import { nodeInfo } from "./node-registry";
import { FieldFallbacksPanel } from "./field-fallbacks-panel";
import { ConstantsPanel } from "./constants-panel";
import { Inspector } from "./inspector";
import { panelGrid } from "@/core/template/grid";
import { resolveRequest } from "@/core/template/request-action";
import { resolveActionUrl } from "@/core/template/action-url";
import {
  canNudgeSelection,
  contentBox,
  layoutEntries,
  resolveLayout,
  scrollPosition,
} from "@/core/template/layout";
import { pointInNode } from "@/core/template/geometry";
const Canvas = dynamic(() => import("./canvas"), {
  ssr: false,
  loading: () => <div className="p-20 text-center text-xs text-muted">正在准备画板…</div>,
});
function TextTools() {
  const template = useDesigner((state) => state.template);
  const selectedIds = useDesigner((state) => state.selectedIds);
  const preview = useDesigner((state) => state.preview);
  const nodes = selectedIds
    .map((id) => findNode(template.root, id))
    .filter(
      (node): node is WidgetNode =>
        !!node && hasTextContent(node) && !nodeFlags(template.root, node.id).locked,
    );
  if (!nodes.length) return null;
  const apply = (patch: (node: WidgetNode) => Partial<WidgetNode>) => {
    const state = useDesigner.getState();
    let root: WidgetNode = state.template.root;
    for (const node of nodes) root = updateNode(root, node.id, patch(node));
    state.commit({ ...state.template, root: root as typeof state.template.root });
  };
  const wrapping = nodes.every(wrapsText);
  const decorations = (node: WidgetNode) => (node.textDecoration ?? "none").split(" ");
  const decorationTool = (value: "underline" | "line-through", label: string, icon: string) => {
    const active = nodes.every((node) => decorations(node).includes(value));
    return (
      <Tool
        icon={icon}
        label={label}
        active={active}
        disabled={preview}
        onClick={() =>
          apply((node) => {
            const enabled = new Set(decorations(node).filter((item) => item !== "none"));
            if (active) enabled.delete(value);
            else enabled.add(value);
            return {
              textDecoration: (["underline", "line-through"]
                .filter((item) => enabled.has(item))
                .join(" ") || "none") as WidgetNode["textDecoration"],
            };
          })
        }
      />
    );
  };
  return (
    <>
      <div className="toolbar-group" role="group" aria-label="文本水平对齐">
        {(
          [
            ["left", "左对齐", "align-left"],
            ["center", "水平居中", "align-center"],
            ["right", "右对齐", "align-right"],
          ] as const
        ).map(([value, label, icon]) => (
          <Tool
            key={value}
            icon={icon}
            label={label}
            disabled={preview}
            active={nodes.every(
              (node) =>
                (node.textAlign ??
                  (node.kind === "Control" && (!node.type || node.type === "button")
                    ? "center"
                    : "left")) === value,
            )}
            onClick={() => apply(() => ({ textAlign: value }))}
          />
        ))}
      </div>
      <span className="toolbar-separator" />
      <div className="toolbar-group" role="group" aria-label="文本垂直对齐">
        {(
          [
            ["top", "顶部对齐", "align-top"],
            ["middle", "垂直居中", "align-vertically"],
            ["bottom", "底部对齐", "align-bottom"],
          ] as const
        ).map(([value, label, icon]) => (
          <Tool
            key={value}
            icon={icon}
            label={label}
            disabled={preview}
            active={nodes.every(
              (node) =>
                (node.verticalAlign ?? (node.kind === "Control" ? "middle" : "top")) === value,
            )}
            onClick={() => apply(() => ({ verticalAlign: value }))}
          />
        ))}
      </div>
      <span className="toolbar-separator" />
      <Tool
        icon="bold"
        label="加粗"
        disabled={preview}
        active={nodes.every((node) => node.fontWeight === "bold")}
        onClick={() =>
          apply(() => ({
            fontWeight: nodes.every((node) => node.fontWeight === "bold") ? "normal" : "bold",
          }))
        }
      />
      <Tool
        icon="italic"
        label="倾斜"
        disabled={preview}
        active={nodes.every((node) => node.fontStyle === "italic")}
        onClick={() =>
          apply(() => ({
            fontStyle: nodes.every((node) => node.fontStyle === "italic") ? "normal" : "italic",
          }))
        }
      />
      {decorationTool("underline", "下划线", "underline")}
      {decorationTool("line-through", "删除线", "strikethrough")}
      <Tool
        icon="text-wrap"
        label="自动换行"
        active={wrapping}
        disabled={preview}
        onClick={() => {
          const nextWrap = !wrapping;
          apply((node) => ({
            textWrap: wrapsText({ whiteSpace: node.whiteSpace }) === nextWrap ? undefined : nextWrap,
          }));
        }}
      />
      <span className="toolbar-separator" />
    </>
  );
}
const DRAFT_KEY = "glimpse.designer.draft.v1";
// Read the previous key once so renaming the editor does not lose the user's draft.
const LEGACY_DRAFT_KEY = "glimpse.studio.draft.v1";
function flatten(node: WidgetNode, depth = 0): { node: WidgetNode; depth: number }[] {
  return [{ node, depth }, ...orderedChildren(node).flatMap((child) => flatten(child, depth + 1))];
}
function Tool({
  icon,
  label,
  onClick,
  disabled = false,
  active,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tool-button ${active ? "active" : ""}`}
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
    </button>
  );
}
export default function Designer() {
  const template = useDesigner((s) => s.template);
  const selectedId = useDesigner((s) => s.selectedId);
  const selectedIds = useDesigner((s) => s.selectedIds);
  const layout = resolveLayout(template.root);
  const mockText = useDesigner((s) => s.mockText);
  const mockError = useDesigner((s) => s.mockError);
  const data = useDesigner((s) => s.data);
  const zoom = useDesigner((s) => s.zoom);
  const viewPan = useDesigner((s) => s.viewPan);
  const toolMode = useDesigner((s) => s.toolMode);
  const preview = useDesigner((s) => s.preview);
  const past = useDesigner((s) => s.past);
  const future = useDesigner((s) => s.future);
  const [ready, setReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState("准备就绪");
  const [toast, setToast] = useState("");
  const [jsonPreview, setJsonPreview] = useState<{ text: string } | { error: string }>();
  const [copyStatus, setCopyStatus] = useState("");
  const jsonDialog = useRef<HTMLDialogElement>(null);
  const jsonText = useRef<HTMLTextAreaElement>(null);
  const [leftTab, setLeftTab] = useState("design");
  const layerDrag = useRef<string>(undefined);
  const [layerDrop, setLayerDrop] = useState<{ id: string; after: boolean }>();
  const clipboard = useDesigner((state) => state.clipboard);
  const fileInput = useRef<HTMLInputElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const artboard = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const zoomTarget = useRef<Viewport>(undefined);
  const zoomAnimation = useRef<number>(undefined);
  const zoomFrameTime = useRef<number>(undefined);
  const panDrag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    pan: { x: number; y: number };
  }>(undefined);
  const [panning, setPanning] = useState(false);
  function stopZoom() {
    if (zoomAnimation.current !== undefined) cancelAnimationFrame(zoomAnimation.current);
    zoomAnimation.current = undefined;
    zoomFrameTime.current = undefined;
    zoomTarget.current = undefined;
  }
  function changeZoom(next: number) {
    stopZoom();
    const state = useDesigner.getState();
    useDesigner.setState(zoomAt(state, { x: 0, y: 0 }, next));
  }
  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    const animate = (now: number) => {
      const target = zoomTarget.current;
      if (!target) return;
      const state = useDesigner.getState();
      const elapsed =
        zoomFrameTime.current === undefined ? 16 : Math.min(50, now - zoomFrameTime.current);
      zoomFrameTime.current = now;
      const amount = 1 - Math.exp(-elapsed / 55);
      const done =
        Math.abs(state.zoom - target.zoom) < 0.0001 &&
        Math.hypot(state.viewPan.x - target.viewPan.x, state.viewPan.y - target.viewPan.y) < 0.1;
      if (done) {
        useDesigner.setState(target);
        stopZoom();
        return;
      }
      useDesigner.setState({
        zoom: state.zoom + (target.zoom - state.zoom) * amount,
        viewPan: {
          x: state.viewPan.x + (target.viewPan.x - state.viewPan.x) * amount,
          y: state.viewPan.y + (target.viewPan.y - state.viewPan.y) * amount,
        },
      });
      zoomAnimation.current = requestAnimationFrame(animate);
    };
    const wheel = (event: WheelEvent) => {
      const state = useDesigner.getState();
      // Preview keeps native node scrolling; editor wheel gestures control the viewport.
      if (state.preview && state.toolMode === "select") return;
      event.preventDefault();
      event.stopPropagation();
      const rect = element.getBoundingClientRect();
      const delta =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      const view = zoomTarget.current ?? state;
      zoomTarget.current = zoomAt(
        view,
        {
          x: event.clientX - rect.left - rect.width / 2,
          y: event.clientY - rect.top - rect.height / 2,
        },
        clampZoom(view.zoom * Math.exp(-delta * 0.0015)),
      );
      if (zoomAnimation.current === undefined)
        zoomAnimation.current = requestAnimationFrame(animate);
    };
    element.addEventListener("wheel", wheel, { passive: false, capture: true });
    return () => {
      element.removeEventListener("wheel", wheel, true);
      stopZoom();
    };
  }, []);
  useEffect(() => {
    const cancelPan = () => {
      panDrag.current = undefined;
      setPanning(false);
    };
    window.addEventListener("blur", cancelPan);
    return () => {
      window.removeEventListener("blur", cancelPan);
      cancelPan();
    };
  }, [toolMode]);
  function notify(message: string) {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 3500);
  }
  useEffect(() => {
    try {
      const requested = new URLSearchParams(window.location.search).get("template");
      if (requested) useDesigner.getState().load(getTemplate(requested));
      else {
        const stored = localStorage.getItem(DRAFT_KEY) ?? localStorage.getItem(LEGACY_DRAFT_KEY);
        if (stored) {
          const draft = JSON.parse(stored);
          useDesigner
            .getState()
            .load(
              parseTemplate(draft.template),
              String(draft.mockText ?? JSON.stringify(defaultData, null, 2)),
              parseMock(JSON.stringify(draft.data ?? defaultData)),
            );
          try {
            parseMock(String(draft.mockText));
          } catch (error) {
            useDesigner.setState({
              mockError: error instanceof Error ? error.message : "JSON 格式错误",
            });
          }
          setSaveStatus("已恢复本地草稿");
        }
      }
    } catch {
      setSaveStatus("草稿无法恢复，已打开示例");
    }
    setReady(true);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const timeout = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ template, mockText, data }));
        setSaveStatus("已保存到本机");
      } catch {
        setSaveStatus("本机保存失败，请导出模板");
      }
    }, 600);
    return () => clearTimeout(timeout);
  }, [template, mockText, data, ready]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || event.defaultPrevented || event.isComposing) return;
      if (target.isContentEditable || target.closest("input,textarea,select,[data-no-node-nudge]"))
        return;
      const state = useDesigner.getState();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        event.shiftKey ? state.redo() : state.undo();
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !state.preview) {
        if (event.key.toLowerCase() === "c" && state.copySelected()) {
          event.preventDefault();
          notify("节点已复制，可在编辑器内粘贴");
        }
        if (event.key.toLowerCase() === "v" && state.pasteSelected()) {
          event.preventDefault();
          notify("节点已粘贴");
        }
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        try {
          localStorage.setItem(
            DRAFT_KEY,
            JSON.stringify({
              template: state.template,
              mockText: state.mockText,
              data: state.data,
            }),
          );
          notify("草稿已保存到本机");
        } catch {
          notify("保存失败，请导出模板 JSON");
        }
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "f" &&
        !state.preview
      ) {
        const hasFrame = state.selectedIds.some(
          (id) => findNode(state.template.root, id)?.kind === "Frame",
        );
        if (event.shiftKey && hasFrame) {
          event.preventDefault();
          state.unframeSelected();
        } else if (!event.shiftKey && state.selectedIds.length > 1) {
          event.preventDefault();
          state.frameSelected();
        }
      }
      const directions: Record<string, { x: number; y: number }> = {
        ArrowLeft: { x: -1, y: 0 },
        ArrowRight: { x: 1, y: 0 },
        ArrowUp: { x: 0, y: -1 },
        ArrowDown: { x: 0, y: 1 },
      };
      const direction = directions[event.key];
      if (
        direction &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !state.preview &&
        state.selectedId !== state.template.root.id
      ) {
        if (!canNudgeSelection(state.template.root, state.selectedIds)) {
          event.preventDefault();
          return;
        }
        const step = event.shiftKey ? 5 : 1;
        event.preventDefault();
        state.moveSelected({ x: direction.x * step, y: direction.y * step });
      }
      if (!state.preview && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault();
        state.deleteSelected();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const selected = findNode(template.root, selectedId);
  const canUnframeSelection = selectedIds.some((id) => {
    const node = findNode(template.root, id);
    return node?.kind === "Frame" && !node.repeat;
  });
  const layers = flatten(template.root);
  function fit() {
    if (!surface.current) return;
    stopZoom();
    useDesigner.setState(
      fittedViewport(
        surface.current.clientWidth,
        surface.current.clientHeight,
        layout.width,
        layout.height,
      ),
    );
  }
  function serializeTemplate() {
    const exported = parseTemplate({ ...template, fields: parseMock(mockText) });
    return JSON.stringify(exported, null, 2);
  }

  function openJsonPreview() {
    setCopyStatus("");
    try {
      setJsonPreview({ text: serializeTemplate() });
    } catch (error) {
      setJsonPreview({ error: error instanceof Error ? error.message : "模板 JSON 生成失败" });
    }
    jsonDialog.current?.showModal();
  }

  async function copyJsonPreview() {
    if (!jsonPreview || !("text" in jsonPreview)) return;
    try {
      await navigator.clipboard.writeText(jsonPreview.text);
      setCopyStatus("JSON 已复制");
    } catch {
      jsonText.current?.focus();
      jsonText.current?.select();
      setCopyStatus("无法自动复制，已选中 JSON，可手动复制");
    }
  }

  async function exportTemplate() {
    try {
      const json = serializeTemplate();
      const { packTemplate, templatePackageExtension } = await import("@/core/template/template-package");
      const blob = new Blob([await packTemplate(json)], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${template.name || "glimpse-template"}${templatePackageExtension}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify("模板包已导出，包含模拟查询数据和常量");
    } catch (error) {
      notify(error instanceof Error ? error.message : "导出失败");
    }
  }
  async function importTemplate(file?: File) {
    if (!file) return;
    try {
      const { unpackTemplate } = await import("@/core/template/template-package");
      const json = await unpackTemplate(file);
      const parsed = parseTemplate(JSON.parse(json));
      stopZoom();
      useDesigner.getState().load(parsed);
      notify("模板已导入");
    } catch (error) {
      notify(`导入失败：${error instanceof Error ? error.message : "无效文件"}`);
    }
  }
  function updateMock(value: string) {
    try {
      const parsed = parseMock(value);
      useDesigner.setState({ mockText: value, data: parsed, mockError: "" });
    } catch (error) {
      useDesigner.setState({
        mockText: value,
        mockError: error instanceof Error ? error.message : "JSON 格式不正确",
      });
    }
  }
  function onAction(node: WidgetNode, actionData: typeof data) {
    if (!node.action) {
      notify("此节点没有配置交互动作");
      return;
    }
    if (node.action.type === "query")
      notify(`模拟触发查询：${node.action.queries.join("、") || "尚未配置查询名"}（未发送请求）`);
    if (node.action.type === "refresh") notify("模拟刷新：使用当前左侧数据重新预览，未发送请求");
    if (node.action.type === "request") {
      try {
        const resolved = resolveRequest(node.action, actionData, template.root.constants);
        notify(
          resolved.unresolved.length
            ? `接口参数未就绪：${resolved.unresolved.join("、")}`
            : `模拟调用接口：${resolved.request.method} ${resolved.request.url}（未发送请求）`,
        );
      } catch (error) {
        notify(error instanceof Error ? error.message : "接口配置无效");
      }
    }
    if (node.action.type === "url") {
      const preview = resolveActionUrl(node.action.url, actionData);
      notify(
        preview.unresolved.length
          ? `链接参数未就绪：${preview.unresolved.join("、")}`
          : `链接动作：${preview.url}（预览不跳转）`,
      );
    }
  }
  return (
    <div className="designer">
      <header className="designer-top">
        <div className="designer-brand">
          <Brand compact />
          <span className="designer-divider" />
          <span className="designer-label">DESIGNER</span>
        </div>
        <div className="designer-title">
          <input
            aria-label="模板名称"
            value={template.name}
            onChange={(e) => useDesigner.getState().commit({ ...template, name: e.target.value })}
          />
          <Icon name="arrow-down-s-line" />
          <span className="save-state">
            <Icon name="checkbox-circle-line" />
            {saveStatus}
          </span>
        </div>
        <div className="designer-top-actions">
          <button
            className="button button-light"
            onClick={() => useDesigner.setState({ preview: !preview })}
          >
            <Icon name={preview ? "edit-line" : "eye-line"} />
            {preview ? "返回编辑" : "预览"}
          </button>
          <button className="button button-light" onClick={() => fileInput.current?.click()}>
            <Icon name="upload-2-line" />
            导入模板
          </button>
          <button className="button button-light" aria-haspopup="dialog" onClick={openJsonPreview}>
            查看模板 JSON
          </button>
          <button className="button button-dark" onClick={exportTemplate}>
            <Icon name="download-2-line" />
            导出模板
          </button>
        </div>
      </header>
      <div className="designer-mobile-note">建议在电脑或横屏大尺寸设备上使用设计器</div>
      <input
        ref={fileInput}
        type="file"
        accept=".glimpse,.json,application/zip,application/json"
        className="hidden-file"
        aria-label="导入模板文件"
        onChange={(e) => {
          void importTemplate(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="designer-workspace">
        <aside className="designer-left" aria-label="设计器左面板">
          <div
            className="designer-tabs"
            role="tablist"
            aria-label="设计器模块"
            aria-orientation="vertical"
          >
            {[
              { id: "design", label: "设计", icon: "layout-line" },
              { id: "data", label: "字段", icon: "list-unordered" },
              { id: "constants", label: "常量", icon: "braces-line" },
            ].map((tab, index, tabs) => (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                role="tab"
                aria-selected={leftTab === tab.id}
                aria-controls={`panel-${tab.id}`}
                tabIndex={leftTab === tab.id ? 0 : -1}
                onClick={() => setLeftTab(tab.id)}
                onKeyDown={(event) => {
                  const next =
                    event.key === "ArrowDown"
                      ? (index + 1) % tabs.length
                      : event.key === "ArrowUp"
                        ? (index + tabs.length - 1) % tabs.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? tabs.length - 1
                            : undefined;
                  if (next === undefined) return;
                  event.preventDefault();
                  setLeftTab(tabs[next].id);
                  document.getElementById(`tab-${tabs[next].id}`)?.focus();
                }}
              >
                <Icon name={tab.icon} />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
          <div
            className={`designer-left-content ${leftTab === "design" ? "designer-left-design" : ""}`}
            role="tabpanel"
            id={`panel-${leftTab}`}
            aria-labelledby={`tab-${leftTab}`}
          >
            {leftTab === "design" && (
              <>
                <section className="node-add-panel" aria-label="添加节点面板">
                  <div className="panel-heading">
                    <h2>添加节点</h2>
                  </div>
                  <div className="palette-scroll">
                    <div className="palette-groups">
                      {presetGroups.map((group) => (
                        <section
                          className="palette-category"
                          key={group.label}
                          aria-label={group.label}
                        >
                          <h3>{group.label}</h3>
                          <div className="palette">
                            {group.items.map((preset) => (
                              <button
                                key={preset.id}
                                className="palette-button"
                                title="拖入画板，或点击添加到选中的框架"
                                aria-label={`添加${preset.label}节点`}
                                draggable={!preview}
                                disabled={preview}
                                onDragStart={(event) => {
                                  event.dataTransfer.setData("application/glimpse-node", preset.id);
                                  event.dataTransfer.effectAllowed = "copy";
                                }}
                                onClick={() => useDesigner.getState().add(preset.id)}
                              >
                                <Icon name={preset.icon} />
                                <span>{preset.label}</span>
                              </button>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  </div>
                </section>
                <section className="layers-panel" aria-label="图层面板">
                  <div className="panel-heading">
                    <h2>图层</h2>
                    <span>{layers.length} NODES</span>
                  </div>
                  <div className="layer-list">
                    {layers.map(({ node, depth }) => (
                      <div
                        key={node.id}
                        data-node-id={node.id}
                        className={`layer-row ${selectedIds.includes(node.id) ? "selected" : ""} ${node.hidden ? "is-hidden" : ""} ${layerDrop?.id === node.id ? (layerDrop.after ? "drop-after" : "drop-before") : ""}`}
                        onDragOver={(event) => {
                          const id = layerDrag.current;
                          if (
                            !id ||
                            node.id === template.root.id ||
                            id === node.id ||
                            parentOf(template.root, id)?.id !== parentOf(template.root, node.id)?.id
                          )
                            return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          const box = event.currentTarget.getBoundingClientRect();
                          setLayerDrop({
                            id: node.id,
                            after: event.clientY > box.y + box.height / 2,
                          });
                        }}
                        onDrop={(event) => {
                          const id = layerDrag.current;
                          if (!id) return;
                          event.preventDefault();
                          // Use the actual drop position rather than the previous drag-over render.
                          const box = event.currentTarget.getBoundingClientRect();
                          useDesigner
                            .getState()
                            .reorderLayer(id, node.id, event.clientY > box.y + box.height / 2);
                          layerDrag.current = undefined;
                          setLayerDrop(undefined);
                        }}
                      >
                        {node.kind !== "Panel" && (
                          <button
                            className="layer-drag tool-button"
                            aria-label={`排序节点 ${node.name}`}
                            title="拖拽调整同级顺序，方向键上移或下移"
                            draggable={!preview && !nodeFlags(template.root, node.id).locked}
                            disabled={preview || nodeFlags(template.root, node.id).locked}
                            onDragStart={(event) => {
                              layerDrag.current = node.id;
                              event.dataTransfer.setData("application/glimpse-layer", node.id);
                              event.dataTransfer.effectAllowed = "move";
                            }}
                            onDragEnd={() => {
                              layerDrag.current = undefined;
                              setLayerDrop(undefined);
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                              event.preventDefault();
                              const parent = parentOf(template.root, node.id);
                              if (!parent) return;
                              const siblings = orderedChildren(parent),
                                index = siblings.findIndex((item) => item.id === node.id),
                                next = siblings[index + (event.key === "ArrowUp" ? -1 : 1)];
                              if (next)
                                useDesigner
                                  .getState()
                                  .reorderLayer(node.id, next.id, event.key === "ArrowDown");
                            }}
                          >
                            <Icon name="draggable" />
                          </button>
                        )}
                        <button
                          className="layer-select"
                          title={node.name || nodeInfo(node).label}
                          style={{ paddingLeft: 8 + depth * 12 }}
                          onClick={(event) =>
                            useDesigner
                              .getState()
                              .select(node.id, event.shiftKey || event.ctrlKey || event.metaKey)
                          }
                        >
                          <Icon name={nodeInfo(node).icon} />
                          <span className="truncate">{node.name || nodeInfo(node).label}</span>
                        </button>
                        <span className="layer-end">
                          {selectedIds.length > 1 && selectedId === node.id && <small>基准</small>}
                          {node.kind !== "Panel" && (
                            <span className="layer-actions">
                              <button
                                className="layer-action"
                                aria-label={`${node.locked ? "解锁" : "锁定"}节点 ${node.name}`}
                                title={node.locked ? "解锁节点" : "锁定节点"}
                                aria-pressed={!!node.locked}
                                disabled={
                                  preview ||
                                  (!!parentOf(template.root, node.id) &&
                                    nodeFlags(template.root, parentOf(template.root, node.id)!.id)
                                      .locked)
                                }
                                onClick={() =>
                                  useDesigner.getState().toggleNodeFlag(node.id, "locked")
                                }
                              >
                                <Icon name={node.locked ? "lock-line" : "lock-unlock-line"} />
                              </button>
                              <button
                                className="layer-action"
                                aria-label={`${node.hidden ? "显示" : "隐藏"}节点 ${node.name}`}
                                title={node.hidden ? "显示节点" : "隐藏节点"}
                                aria-pressed={!!node.hidden}
                                disabled={
                                  preview ||
                                  (!!parentOf(template.root, node.id) &&
                                    nodeFlags(template.root, parentOf(template.root, node.id)!.id)
                                      .locked)
                                }
                                onClick={() =>
                                  useDesigner.getState().toggleNodeFlag(node.id, "hidden")
                                }
                              >
                                <Icon name={node.hidden ? "eye-off-line" : "eye-line"} />
                              </button>
                              <button
                                className="layer-action layer-delete"
                                aria-label={`删除节点 ${node.name || nodeInfo(node).label}`}
                                title="删除节点"
                                disabled={preview || nodeFlags(template.root, node.id).locked}
                                onClick={() => useDesigner.getState().deleteNode(node.id)}
                              >
                                <Icon name="delete-bin-6-line" />
                              </button>
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
            {leftTab === "data" && (
              <section className="mock-panel">
                <div className="panel-heading">
                  <h2>字段</h2>
                </div>
                <p className="panel-helper !pb-2">编辑 JSON，为绑定字段提供模拟值</p>
                <textarea
                  aria-label="模拟查询数据 JSON"
                  spellCheck={false}
                  className="mock-editor"
                  value={mockText}
                  onChange={(e) => updateMock(e.target.value)}
                />
                {mockError && (
                  <p className="mock-error" role="alert">
                    JSON 错误：{mockError}；保留上一次有效预览
                  </p>
                )}
                <FieldFallbacksPanel key={template.id} />
              </section>
            )}
            {leftTab === "constants" && <ConstantsPanel notify={notify} />}
          </div>
        </aside>
        <main className="canvas-workspace" aria-label="模板画板">
          <div className="designer-toolbar">
            <div className="toolbar-group">
              <Tool
                icon="arrow-go-back-line"
                label="撤销"
                onClick={() => useDesigner.getState().undo()}
                disabled={!past.length}
              />
              <Tool
                icon="arrow-go-forward-line"
                label="重做"
                onClick={() => useDesigner.getState().redo()}
                disabled={!future.length}
              />
              <span className="toolbar-separator" />
              <Tool
                icon="file-copy-line"
                label="复制节点（Ctrl/⌘+C）"
                disabled={preview || selectedIds.every((id) => id === template.root.id)}
                onClick={() => {
                  if (useDesigner.getState().copySelected()) notify("节点已复制，可在编辑器内粘贴");
                }}
              />
              <Tool
                icon="clipboard-line"
                label="粘贴节点（Ctrl/⌘+V）"
                disabled={preview || !clipboard}
                onClick={() => {
                  if (useDesigner.getState().pasteSelected()) notify("节点已粘贴");
                  else notify("无法粘贴，请检查目标锁定状态或模板数量、层级限制");
                }}
              />
              <span className="toolbar-separator" />
              {selectedIds.length > 1 && !preview && (
                <div className="toolbar-group" aria-label="节点操作">
                  {selectedIds.length > 1 && (
                    <Tool
                      icon="merge-cells-horizontal"
                      label="创建框架（Ctrl/⌘+F）"
                      onClick={() => useDesigner.getState().frameSelected()}
                    />
                  )}
                  {selectedIds.length > 1 && (
                    <>
                      <span className="toolbar-separator" />
                      <Tool
                        icon="align-left"
                        label="左对齐到首选节点"
                        onClick={() => useDesigner.getState().alignSelected("left")}
                      />
                      <Tool
                        icon="align-right"
                        label="右对齐到首选节点"
                        onClick={() => useDesigner.getState().alignSelected("right")}
                      />
                      <Tool
                        icon="align-top"
                        label="顶对齐到首选节点"
                        onClick={() => useDesigner.getState().alignSelected("top")}
                      />
                      <Tool
                        icon="align-bottom"
                        label="底对齐到首选节点"
                        onClick={() => useDesigner.getState().alignSelected("bottom")}
                      />
                    </>
                  )}
                </div>
              )}
              {selectedIds.length > 1 && !preview && <span className="toolbar-separator" />}
              <TextTools />
              {canUnframeSelection && !preview && (
                <Tool
                  icon="split-cells-horizontal"
                  label="取消框架（Ctrl/⌘+Shift+F）"
                  onClick={() => useDesigner.getState().unframeSelected()}
                />
              )}
              <Tool
                icon="delete-bin-6-line"
                label="删除选中节点"
                onClick={() => useDesigner.getState().deleteSelected()}
                disabled={
                  selectedId === template.root.id ||
                  preview ||
                  selectedIds.every((id) => nodeFlags(template.root, id).locked)
                }
              />
            </div>
          </div>
          <div className="canvas-meta">
            <span className="canvas-title">
              <Icon name="artboard-line" />
              {template.name}
              <span>
                · {panelGrid(template.root).columns} × {panelGrid(template.root).rows}
              </span>
            </span>
            <span className="meta-dim">
              {layout.width} × {layout.height} px
            </span>
          </div>
          <div
            ref={surface}
            className="canvas-surface"
            data-tool-mode={toolMode}
            data-panning={panning}
            onPointerDownCapture={(event) => {
              if (toolMode !== "hand" || event.button !== 0) return;
              event.preventDefault();
              event.stopPropagation();
              stopZoom();
              panDrag.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                pan: useDesigner.getState().viewPan,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
              setPanning(true);
            }}
            onPointerMoveCapture={(event) => {
              const drag = panDrag.current;
              if (!drag || drag.pointerId !== event.pointerId) return;
              event.preventDefault();
              event.stopPropagation();
              useDesigner.setState({
                viewPan: {
                  x: drag.pan.x + event.clientX - drag.x,
                  y: drag.pan.y + event.clientY - drag.y,
                },
              });
            }}
            onPointerUpCapture={(event) => {
              if (!panDrag.current) return;
              event.preventDefault();
              event.stopPropagation();
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
              panDrag.current = undefined;
              setPanning(false);
            }}
            onPointerCancel={() => {
              panDrag.current = undefined;
              setPanning(false);
            }}
            onLostPointerCapture={() => {
              panDrag.current = undefined;
              setPanning(false);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (preview) return;
              const presetId = e.dataTransfer.getData("application/glimpse-node");
              if (!findPreset(presetId)) return;
              const rect = artboard.current?.getBoundingClientRect();
              if (!rect) return;
              const resolvedSelected = layoutEntries(template.root).find(
                (entry) => entry.node.id === selectedId,
              )?.node;
              const container =
                resolvedSelected && ["Panel", "Frame"].includes(resolvedSelected.kind)
                  ? resolvedSelected
                  : layout;
              const offsets = useDesigner.getState().scrollOffsets;
              const local = pointInNode(
                template.root,
                container.id,
                {
                  x: (e.clientX - rect.left) / zoom,
                  y: (e.clientY - rect.top) / zoom,
                },
                offsets,
              );
              if (!local) return;
              const offset = scrollPosition(container, offsets[container.id]);
              const content = contentBox(container);
              const x =
                offset.x + Math.max(0, Math.min(content.width - 8, local.x - content.x));
              const y =
                offset.y + Math.max(0, Math.min(content.height - 8, local.y - content.y));
              useDesigner.getState().add(presetId as NodePresetId, Math.round(x), Math.round(y));
            }}
          >
            <div
              ref={artboard}
              className="canvas-artboard"
              style={{
                width: layout.width * zoom,
                height: layout.height * zoom,
                transform: `translate(-50%, -50%) translate(${viewPan.x}px, ${viewPan.y}px)`,
              }}
            >
              {ready && <Canvas onAction={onAction} />}
            </div>
          </div>
          <p className="canvas-tip">
            {preview
              ? "点击带 action 的节点模拟交互 · 不执行真实数据查询"
              : toolMode === "hand"
                ? "拖动画板移动视图 · 滚轮平滑缩放"
                : "向右拖包含框选 · 向左拖相交框选 · 滚轮缩放 · Ctrl/⌘+F 创建框架"}
          </p>
          <div className="canvas-bottom">
            <Tool
              icon="cursor-line"
              label="光标模式"
              active={toolMode === "select"}
              onClick={() => useDesigner.setState({ toolMode: "select" })}
            />
            <Tool
              icon="hand"
              label="拖拽模式"
              active={toolMode === "hand"}
              onClick={() => useDesigner.setState({ toolMode: "hand" })}
            />
            <span className="toolbar-separator" />
            <Tool icon="subtract-line" label="缩小画板" onClick={() => changeZoom(zoom - 0.1)} />
            <span className="zoom-value">{Math.round(zoom * 100)}%</span>
            <Tool icon="add-line" label="放大画板" onClick={() => changeZoom(zoom + 0.1)} />
            <span className="toolbar-separator" />
            <Tool icon="fullscreen-line" label="适应画板" onClick={fit} />
          </div>
        </main>
        <aside className="designer-right" aria-label="节点详细配置">
          <Inspector notify={notify} />
        </aside>
      </div>
      <footer className="designer-status">
        <span>
          <span className="status-dot" />
          {selected ? `已选择 ${nodeInfo(selected).label} · ${selected.name}` : "未选择节点"}
        </span>
        <span>WEB PREVIEW · 模板 JSON 草案 · {saveStatus}</span>
      </footer>
      <dialog
        className="template-json-dialog"
        ref={jsonDialog}
        aria-labelledby="template-json-title"
        data-no-node-nudge
        onClose={() => {
          setJsonPreview(undefined);
          setCopyStatus("");
        }}
      >
        <div className="template-json-header">
          <h2 id="template-json-title">模板 JSON</h2>
          <button
            type="button"
            className="tool-button"
            aria-label="关闭 JSON 预览"
            onClick={() => jsonDialog.current?.close()}
          >
            <Icon name="close-line" />
          </button>
        </div>
        {jsonPreview &&
          ("text" in jsonPreview ? (
            <>
              <textarea
                ref={jsonText}
                className="template-json-source"
                aria-label="模板 JSON 内容"
                value={jsonPreview.text}
                readOnly
                spellCheck={false}
                wrap="off"
              />
              <div className="template-json-footer">
                <span role="status">{copyStatus}</span>
                <button type="button" className="button button-dark" onClick={copyJsonPreview}>
                  复制 JSON
                </button>
              </div>
            </>
          ) : (
            <p className="template-json-error" role="alert">
              {jsonPreview.error}
            </p>
          ))}
      </dialog>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
