"use client";
import { dateFormats, validTimeZone } from "@/core/template/date-format";
import { nodeFlags } from "@/core/template/editor-operations";
import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icon";
import {
  comparisonOperators,
  validFieldPath,
  type VisibilityCondition,
} from "@/core/template/field-rules";
import {
  findNode,
  textMode,
  textTemplateEnabled,
  type BoxShadow,
  type Data,
  type Length,
  type WidgetNode,
} from "@/core/template/model";
import { useDesigner } from "./state";
import { resolveActionUrl } from "@/core/template/action-url";
import { FontFamilySelect } from "./font-family-select";
import { ColorInputGroup } from "@/components/ui/color-input-group";
import { panelGrid, panelGridPatch } from "@/core/template/grid";
import { requestMethods, resolveRequest } from "@/core/template/request-action";
import { Slider } from "@/components/ui/slider";
import { IconRadioGroup } from "@/components/ui/icon-radio-group";
import { isColorValue, resolveColor } from "@/core/template/colors";
import { radiusValues } from "@/core/template/border-radius";
import { defaultBorderWidth } from "@/core/template/styles";
import { integerLength, roundInteger } from "@/core/template/numeric";
import { canNudgeSelection, positionModePatch } from "@/core/template/layout";
import { resolveNodeConstants, constantReference } from "@/core/template/constants";
import { parentOf } from "@/core/template/layout";
import { importSvg } from "@/core/template/svg";
import { hasTextContent, isProgressNode, truncatesText } from "@/core/template/node-types";
import { repeatBindingData, repeatItems, repeatLimit } from "@/core/template/repeat";
import { nodeInfo } from "./node-registry";

function hasRepeat(node: WidgetNode): boolean {
  return !!node.repeat || !!node.children?.some(hasRepeat);
}
function BoxModelCorners() {
  return ["top-left", "top-right", "bottom-left", "bottom-right"].map((corner) => (
    <span
      key={corner}
      aria-hidden="true"
      className={`box-model-corner box-model-corner-${corner}`}
    />
  ));
}

function FieldHint({ label, children }: { label: string; children: string }) {
  const id = useId();
  const [position, setPosition] = useState<{ left: number; top: number }>();
  const hide = () => setPosition(undefined);
  function show(target: HTMLButtonElement) {
    const rect = target.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 24);
    setPosition({
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      top: rect.top - 6,
    });
  }
  useEffect(() => {
    if (!position) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [position]);
  return (
    <>
      <button
        type="button"
        className="field-hint-trigger"
        aria-label={`${label}说明`}
        aria-describedby={position ? id : undefined}
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={hide}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={hide}
        onClick={(event) => show(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && position) {
            event.stopPropagation();
            hide();
          }
        }}
      >
        <Icon name="information-line" />
      </button>
      {position &&
        createPortal(
          <div id={id} role="tooltip" className="field-hint-tooltip" style={position}>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

function Field({
  label,
  children,
  full = false,
  inline = false,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
  inline?: boolean;
  hint?: string;
}) {
  const id = useId();
  const className = `field ${full ? "full" : ""} ${inline ? "inline-input" : ""}`;
  const controls = Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === DraftInput)
      return hint ? cloneElement(child as ReactElement<{ id?: string }>, { id }) : child;
    if (typeof child.type === "string" && ["input", "select", "textarea"].includes(child.type))
      return cloneElement(child as ReactElement<{ id?: string; "aria-label"?: string }>, {
        "aria-label": label,
        ...(hint ? { id } : {}),
      });
    return child;
  });
  return hint ? (
    <div className={className}>
      <span className="field-label-with-hint">
        <label htmlFor={id}>{label}</label>
        <FieldHint label={label}>{hint}</FieldHint>
      </span>
      {controls}
    </div>
  ) : (
    <label className={className}>
      <span>{label}</span>
      {controls}
    </label>
  );
}
function DraftInput({
  id,
  value,
  label,
  onCommit,
  validate,
  normalize,
  type = "text",
  min,
  max,
  placeholder,
}: {
  id?: string;
  value: string;
  label: string;
  onCommit: (value: string) => void;
  validate?: (value: string) => boolean;
  normalize?: (value: string) => string;
  type?: "text" | "number";
  min?: number;
  max?: number;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      id={id}
      aria-label={label}
      type={type}
      min={min}
      max={max}
      step={type === "number" ? 1 : undefined}
      placeholder={placeholder}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (validate && !validate(draft)) {
          setDraft(value);
          return;
        }
        let committed = normalize?.(draft) ?? draft;
        if (type === "number" && committed !== "") {
          const number = Number(committed);
          committed = String(
            roundInteger(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, number))),
          );
        }
        setDraft(committed);
        if (draft !== value) onCommit(committed);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

const relativeFieldHint = "相对字段 · 默认读取当前数组项，全局字段用 $root 开头";

function InspectorSwitch({
  label,
  checked,
  onChange,
  disabled = false,
  hideLabel = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  hideLabel?: boolean;
}) {
  return (
    <label className="inspector-switch">
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function VisibilityEditor({
  condition,
  relative,
  onChange,
}: {
  condition?: VisibilityCondition;
  relative: boolean;
  onChange: (condition?: VisibilityCondition) => void;
}) {
  const value = condition?.value;
  const valueType = value === null ? "null" : typeof value;
  const equality = condition?.operator === "=" || condition?.operator === "!=";
  return (
    <section className="property-section">
      <div className="property-section-heading">
        <h3>可见性</h3>
        <InspectorSwitch
          label="启用显示条件"
          checked={!!condition}
          hideLabel
          onChange={(enabled) =>
            onChange(enabled ? { path: "", operator: "!=", value: null } : undefined)
          }
        />
      </div>
      {condition && (
        <div className="property-grid mt-3">
          <Field
            label="条件字段"
            full
            hint={relative ? relativeFieldHint : "条件成立时显示，比较查询原值"}
          >
            <DraftInput
              label="条件字段"
              value={condition.path}
              placeholder={relative ? "例如 active" : "例如 quote.current"}
              validate={(path) => path === "" || validFieldPath(path.trim())}
              onCommit={(path) => onChange({ ...condition, path: path.trim() })}
            />
          </Field>
          <Field label="算子">
            <select
              value={condition.operator}
              onChange={(event) => {
                const operator = event.target.value as VisibilityCondition["operator"];
                const needsNumber = operator !== "=" && operator !== "!=";
                onChange({
                  ...condition,
                  operator,
                  value: needsNumber && typeof value !== "number" ? 0 : condition.value,
                });
              }}
            >
              {comparisonOperators.map((operator) => (
                <option key={operator}>{operator}</option>
              ))}
            </select>
          </Field>
          <Field label="比较值类型">
            <select
              value={value === undefined ? "" : valueType}
              disabled={!equality}
              onChange={(event) => {
                const defaults = {
                  string: "",
                  number: 0,
                  boolean: false,
                  null: null,
                };
                onChange({
                  ...condition,
                  value: defaults[event.target.value as keyof typeof defaults],
                });
              }}
            >
              {value === undefined && (
                <option value="" disabled>
                  请选择类型
                </option>
              )}
              <option value="null">null</option>
              <option value="string">文本</option>
              <option value="number">数字</option>
              <option value="boolean">布尔值</option>
            </select>
          </Field>
          {typeof value === "boolean" && (
            <Field label="比较值" full>
              <select
                value={String(value)}
                onChange={(event) =>
                  onChange({ ...condition, value: event.target.value === "true" })
                }
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            </Field>
          )}
          {(typeof value === "string" || typeof value === "number") && (
            <Field label="比较值" full>
              <DraftInput
                label="比较值"
                value={String(typeof value === "number" ? roundInteger(value) : value)}
                type={typeof value === "number" ? "number" : "text"}
                validate={(input) =>
                  typeof value === "string" ||
                  (input.trim() !== "" && Number.isFinite(Number(input)))
                }
                onCommit={(input) =>
                  onChange({
                    ...condition,
                    value: typeof value === "number" ? Number(input) : input,
                  })
                }
              />
            </Field>
          )}
        </div>
      )}
    </section>
  );
}

function ColorField({
  label,
  value,
  onChange,
  fallback = "#000000",
  data,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  fallback?: string;
  data: Data;
}) {
  const constants = useDesigner((s) => s.template.root.constants);
  const resolved = resolveNodeConstants({ color: value } as WidgetNode, constants).color;
  const fallbacks = useDesigner((s) => s.template.fieldFallbacks);
  const result = resolveColor(resolved, data, fallback, fallbacks);
  const beginEdit = useDesigner((state) => state.beginEdit);
  const endEdit = useDesigner((state) => state.endEdit);
  return (
    <ColorInputGroup
      label={label}
      value={value}
      color={result.color}
      error={result.error}
      validate={isColorValue}
      onChange={onChange}
      onEditStart={beginEdit}
      onEditEnd={endEdit}
    />
  );
}
const defaultShadow: BoxShadow = {
  offsetX: 0,
  offsetY: 4,
  blur: 12,
  spread: 0,
  color: "#000000",
  opacity: 0.18,
};

export function Inspector({ notify }: { notify: (message: string) => void }) {
  const template = useDesigner((s) => s.template);
  const data = useDesigner((s) => s.data);
  const id = useDesigner((s) => s.selectedId);
  const selectedIds = useDesigner((s) => s.selectedIds);
  const patch = useDesigner((s) => s.patch);
  const beginEdit = useDesigner((s) => s.beginEdit);
  const endEdit = useDesigner((s) => s.endEdit);
  const upload = useRef<HTMLInputElement>(null);
  const svgUpload = useRef<HTMLInputElement>(null);
  const node = findNode(template.root, id);
  if (!node)
    return (
      <div className="inspector-empty">
        <Icon name="cursor-line" />
        <p>
          在画板中选择一个节点，
          <br />
          开始调整它的样子
        </p>
      </div>
    );
  const hierarchy: WidgetNode[] = [node];
  let ancestor = parentOf(template.root, node.id);
  while (ancestor) {
    hierarchy.unshift(ancestor);
    ancestor = parentOf(template.root, ancestor.id);
  }
  const repeatFrame = hierarchy.find((item) => item.repeat);
  const repeat = node.repeat;
  const items = repeatFrame?.repeat ? repeatItems(data, repeatFrame.repeat.source) : undefined;
  const bindingData = repeatFrame ? repeatBindingData(data, items?.[0]) : data;
  const nestedRepeat = (!repeat && !!repeatFrame) || !!node.children?.some(hasRepeat);
  const urlPreview =
    node.action?.type === "url" ? resolveActionUrl(node.action.url, bindingData) : undefined;
  const relativeHint = repeatFrame ? relativeFieldHint : undefined;
  const info = nodeInfo(node);
  const change = (key: keyof WidgetNode, value: unknown) => patch(node.id, { [key]: value });
  const number = (
    label: string,
    key: keyof WidgetNode,
    min = 0,
    max = 4000,
    compact?: { label: string; placeholder: string },
    hint?: string,
  ) => {
    const stored = node[key];
    const current =
      key === "lineHeight"
        ? roundInteger((node.lineHeight ?? 1.35) * 100)
        : typeof stored === "number"
          ? roundInteger(stored)
          : ["rotation", "borderWidth", "letterSpacing", "wordSpacing", "textIndent"].includes(key)
            ? 0
            : "";
    return (
      <Field
        label={compact?.label ?? label}
        inline={!!compact || ["x", "y", "width", "height"].includes(key)}
        hint={hint}
      >
        <DraftInput
          key={`${node.id}-${key}`}
          label={label}
          type="number"
          min={min}
          max={max}
          placeholder={compact?.placeholder ?? "自动"}
          value={String(current)}
          validate={(value) =>
            value === ""
              ? !["x", "y", "width", "height"].includes(key)
              : Number.isFinite(Number(value))
          }
          onCommit={(value) => {
            if (value === "") {
              change(key, undefined);
              return;
            }
            const integer = Number(value);
            change(key, key === "lineHeight" ? integer / 100 : integer);
          }}
        />
      </Field>
    );
  };
  const length = (
    label: string,
    key: "width" | "height" | "top" | "right" | "bottom" | "left",
    compactLabel = label,
  ) => (
    <Field label={compactLabel} inline>
      <DraftInput
        key={`${node.id}-${key}`}
        label={label}
        value={node[key] === undefined ? "" : String(integerLength(node[key]))}
        validate={(value) =>
          value === ""
            ? !["width", "height"].includes(key)
            : constantReference.test(value) ||
              (/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:%|px)?$/.test(value) &&
                Math.abs(roundInteger(parseFloat(value))) <= 4000 &&
                (!["width", "height"].includes(key) || roundInteger(parseFloat(value)) > 0))
        }
        normalize={(value) => {
          if (value === "" || constantReference.test(value)) return value;
          return /(?:px|%)$/.test(value)
            ? String(integerLength(value as Length))
            : String(roundInteger(Number(value)));
        }}
        onCommit={(value) =>
          change(
            key,
            value === ""
              ? undefined
              : /(?:px|%)$/.test(value) || constantReference.test(value)
                ? value
                : Number(value),
          )
        }
      />
    </Field>
  );
  const color = (label: string, key: keyof WidgetNode, fallback: string) => (
    <ColorField
      label={label}
      fallback={fallback}
      data={bindingData}
      value={String(node[key] ?? fallback)}
      onChange={(value) => change(key, value)}
    />
  );
  const changeShadow = (patch: Partial<BoxShadow>) =>
    change("boxShadow", { ...(node.boxShadow ?? defaultShadow), ...patch });
  const shadowNumber = (
    label: string,
    key: "offsetX" | "offsetY" | "blur" | "spread",
    min: number,
    max: number,
  ) => (
    <Field label={label}>
      <DraftInput
        key={`${node.id}-shadow-${key}`}
        label={label}
        type="number"
        min={min}
        max={max}
        value={String(roundInteger(node.boxShadow?.[key] ?? defaultShadow[key]))}
        validate={(value) => value !== "" && Number.isFinite(Number(value))}
        onCommit={(value) => changeShadow({ [key]: Number(value) })}
      />
    </Field>
  );
  const textNode = hasTextContent(node);
  const templateEnabled = textTemplateEnabled(node);
  return (
    <>
      <nav className="node-breadcrumb" aria-label="Node 层级">
        {hierarchy.map((item, index) => (
          <span key={item.id}>
            {index > 0 && <Icon name="arrow-right-s-line" />}
            <button
              title={item.name || nodeInfo(item).label}
              aria-current={item.id === id ? "location" : undefined}
              onClick={() => useDesigner.getState().select(item.id)}
            >
              {item.name || nodeInfo(item).label}
            </button>
          </span>
        ))}
      </nav>
      {selectedIds.length > 1 && (
        <p className="binding-help p-3">
          已选 {selectedIds.length} 个节点，以下显示首选节点配置；顶部可创建框架或对齐节点
        </p>
      )}
      {nodeFlags(template.root, node.id).locked && (
        <p className="binding-help p-3">节点已锁定，请在图层中解锁后编辑</p>
      )}
      <fieldset className="inspector-fields" disabled={nodeFlags(template.root, node.id).locked}>
        <section className="property-section">
          <h3>节点</h3>
          <Field label="名称">
            <input value={node.name} onChange={(e) => change("name", e.target.value)} />
          </Field>
        </section>
        {node.kind !== "Panel" && (
          <VisibilityEditor
            key={node.id}
            condition={node.visibilityCondition}
            relative={!!repeatFrame}
            onChange={(condition) => change("visibilityCondition", condition)}
          />
        )}
        {["Panel", "Frame"].includes(node.kind) && (
          <section className="property-section">
            <h3>画板与框架</h3>
            <Field
              label="溢出处理"
              hint="子节点不撑大容器。选择显示溢出时，内容可超出框架，但仍受画板边界限制。滚动模式下，Shift + 滚轮可横向滚动"
            >
              <select
                value={node.overflow ?? "hidden"}
                onChange={(event) => change("overflow", event.target.value)}
              >
                <option value="hidden">裁剪</option>
                <option value="visible">显示溢出，不滚动</option>
                <option value="auto">溢出时滚动</option>
                <option value="scroll">始终显示滚动条</option>
              </select>
            </Field>
            {node.kind === "Frame" && (
              <div className="mt-3">
                <InspectorSwitch
                  label="启用循环渲染"
                  checked={!!repeat}
                  disabled={nestedRepeat && !repeat}
                  onChange={(enabled) =>
                    change(
                      "repeat",
                      enabled ? { source: "", direction: "horizontal", gap: 0 } : undefined,
                    )
                  }
                />
                {nestedRepeat && !repeat && <p className="binding-help">循环框架不能嵌套</p>}
                {repeat && (
                  <div className="property-grid mt-3">
                    <Field label="数组字段" full>
                      <DraftInput
                        key={node.id}
                        label="数组字段"
                        value={repeat.source}
                        placeholder="例如 quote.list"
                        validate={(value) => !value.trim() || validFieldPath(value.trim())}
                        onCommit={(value) => change("repeat", { ...repeat, source: value.trim() })}
                      />
                    </Field>
                    <Field label="渲染方向">
                      <select
                        value={repeat.direction}
                        onChange={(event) =>
                          change("repeat", { ...repeat, direction: event.target.value })
                        }
                      >
                        <option value="horizontal">横向</option>
                        <option value="vertical">纵向</option>
                      </select>
                    </Field>
                    <Field label="项目间距" hint="定位以首项为准，间距单位为 px">
                      <DraftInput
                        key={node.id}
                        label="项目间距"
                        type="number"
                        min={0}
                        max={4000}
                        value={String(repeat.gap)}
                        validate={(value) => value !== "" && Number.isFinite(Number(value))}
                        onCommit={(value) => change("repeat", { ...repeat, gap: Number(value) })}
                      />
                    </Field>
                    {repeat.source && !items && (
                      <p className="binding-help col-span-2" role="status">
                        数组字段缺失或不是对象数组
                      </p>
                    )}
                    {items && items.length === 0 && (
                      <p className="binding-help col-span-2" role="status">
                        数组为空，预览中不显示项目
                      </p>
                    )}
                    {items && items.length > repeatLimit && (
                      <p className="binding-help col-span-2" role="status">
                        仅渲染前 {repeatLimit} 项
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
        <section className="property-section">
          <h3>布局</h3>
          <div className="property-grid">
            {node.kind !== "Panel" && (
              <div className="col-span-2">
                <IconRadioGroup
                  label="位置基准"
                  labelAside={
                    <FieldHint label="位置基准">
                      相对直接父框架或画板的内容区（扣除内边距），定位支持 px、% 或 $constName，Left
                      / Top 优先
                    </FieldHint>
                  }
                  value={node.positionMode ?? "coord"}
                  showLabels
                  onChange={(value) =>
                    patch(
                      node.id,
                      positionModePatch(template.root, node.id, value as "coord" | "position"),
                    )
                  }
                  options={[
                    { value: "coord", label: "坐标", icon: "drag-move-2-line" },
                    { value: "position", label: "定位", icon: "focus-3-line" },
                  ]}
                />
              </div>
            )}
            {node.kind !== "Panel" && node.positionMode !== "position" && (
              <>
                {number("X", "x", -4000)}
                {number("Y", "y", -4000)}
              </>
            )}
            {node.kind !== "Panel" && node.positionMode === "position" && (
              <div className="position-anchors col-span-2">
                <BoxModelCorners />
                <div className="anchor-top">{length("Top", "top", "T")}</div>
                <div className="anchor-right">{length("Right", "right", "R")}</div>
                <div className="anchor-bottom">{length("Bottom", "bottom", "B")}</div>
                <div className="anchor-left">{length("Left", "left", "L")}</div>
              </div>
            )}
            {node.kind === "Panel" ? (
              <>
                {(
                  [
                    ["columns", "列数"],
                    ["rows", "行数"],
                  ] as const
                ).map(([axis, label]) => (
                  <Field key={axis} label={label}>
                    <DraftInput
                      label={label}
                      type="number"
                      min={1}
                      max={12}
                      value={String(panelGrid(node)[axis])}
                      validate={(value) =>
                        Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 12
                      }
                      onCommit={(value) =>
                        patch(node.id, panelGridPatch(node, axis, Number(value)))
                      }
                    />
                  </Field>
                ))}
              </>
            ) : (
              <>
                {length("W", "width")}
                {length("H", "height")}
              </>
            )}
            {node.kind !== "Panel" && !canNudgeSelection(template.root, [node.id]) && (
              <p className="binding-help col-span-2">百分比定位不支持方向键微调</p>
            )}
            {node.kind !== "Panel" && number("旋转角度（°）", "rotation", -360, 360)}
            <div className="col-span-2">
              <div className="field">
                <span className="field-label-with-hint">
                  内边距（px）
                  <FieldHint label="内边距">方向留空时使用统一值</FieldHint>
                </span>
              </div>
              <div className="position-anchors" role="group" aria-label="内边距设置">
                <BoxModelCorners />
                {(
                  [
                    ["top", "上内边距", "paddingTop", "T"],
                    ["right", "右内边距", "paddingRight", "R"],
                    ["bottom", "下内边距", "paddingBottom", "B"],
                    ["left", "左内边距", "paddingLeft", "L"],
                    ["center", "内边距统一值", "padding", "U"],
                  ] as const
                ).map(([side, label, key, compactLabel]) => (
                  <div key={key} className={`anchor-${side}`}>
                    {number(label, key, 0, 100, {
                      label: compactLabel,
                      placeholder: String(key === "padding" ? 0 : roundInteger(node.padding ?? 0)),
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
        {textNode && (
          <>
            <section className="property-section">
              <h3>内容</h3>
              <div className="property-grid">
                {node.kind === "Text" ? (
                  <>
                    <div className="col-span-2">
                      <IconRadioGroup
                        label="文本模式"
                        value={textMode(node)}
                        showLabels
                        options={[
                          { value: "fixed", label: "固定文本" },
                          { value: "dynamic", label: "动态文本" },
                        ]}
                        onChange={(value) =>
                          patch(node.id, {
                            textMode: value as WidgetNode["textMode"],
                            textTemplate:
                              node.textTemplate ??
                              (node.parseTextTemplate && !node.binding ? node.content : undefined),
                            parseTextTemplate:
                              node.textMode === undefined && node.binding
                                ? undefined
                                : node.parseTextTemplate,
                          })
                        }
                      />
                    </div>
                    {textMode(node) === "fixed" ? (
                      <Field label="文本内容" full>
                        <textarea
                          value={node.content ?? ""}
                          onChange={(event) => change("content", event.target.value)}
                        />
                      </Field>
                    ) : (
                      <>
                        <div className="col-span-2">
                          <InspectorSwitch
                            label="启用模板解析"
                            checked={templateEnabled}
                            onChange={(enabled) =>
                              patch(node.id, {
                                textMode: "dynamic",
                                parseTextTemplate: enabled || undefined,
                                textTemplate: enabled
                                  ? (node.textTemplate ??
                                    (node.binding ? "${" + node.binding + "}" : node.content))
                                  : (node.textTemplate ?? node.content),
                              })
                            }
                          />
                        </div>
                        {templateEnabled ? (
                          <Field
                            label="文本内容"
                            full
                            hint={
                              repeatFrame
                                ? "相对字段用 ${name}，全局字段用 $root 开头，模板常量用 ${$CONSTS.$unit}"
                                : "查询字段用 ${quote.current}，模板常量用 ${$CONSTS.$unit}"
                            }
                          >
                            <textarea
                              value={node.textTemplate ?? node.content ?? ""}
                              onChange={(event) => change("textTemplate", event.target.value)}
                            />
                          </Field>
                        ) : (
                          <Field label="绑定字段" full hint={relativeHint}>
                            <input
                              placeholder={repeatFrame ? "例如 name" : "例如 quote.current"}
                              value={node.binding ?? ""}
                              onChange={(event) =>
                                patch(node.id, {
                                  textMode: "dynamic",
                                  binding: event.target.value || undefined,
                                  parseTextTemplate: undefined,
                                })
                              }
                            />
                          </Field>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <Field label="静态内容" full>
                      <textarea
                        value={node.content ?? ""}
                        onChange={(event) => change("content", event.target.value)}
                      />
                    </Field>
                    <Field
                      label="绑定字段"
                      full
                      hint={relativeHint ?? "输入字段路径即时预览，绑定值优先于静态内容"}
                    >
                      <input
                        placeholder={repeatFrame ? "例如 name" : "例如 quote.word"}
                        value={node.binding ?? ""}
                        onChange={(event) => change("binding", event.target.value || undefined)}
                      />
                    </Field>
                  </>
                )}
              </div>
            </section>
            <section className="property-section">
              <h3>文字样式</h3>
              <div className="property-grid">
                <div className="field full">
                  <span>推荐字体 · 按优先级排列</span>
                  <FontFamilySelect
                    key={node.id}
                    value={node.fontFamily ?? ["sans-serif"]}
                    onChange={(families) => change("fontFamily", families)}
                  />
                </div>
                {number("字号", "fontSize", 6, 150)}
                {color("文字颜色", "color", "#302d39")}
                {number("行高（%）", "lineHeight", 50, 500)}
                {number("字间距（px）", "letterSpacing", -20, 100)}
                {number("词间距（px）", "wordSpacing", -50, 200, undefined, "词间距作用于普通空格")}
                {number("首行缩进（px）", "textIndent", -500, 500, undefined, "缩进作用于每段首行")}
                <Field
                  label="空白处理"
                  full
                  hint="Tab 按 4 个空格预览。顶部自动换行开关可以覆盖所选模式的换行设置"
                >
                  <select
                    value={node.whiteSpace ?? "pre-wrap"}
                    onChange={(event) =>
                      patch(node.id, {
                        whiteSpace: event.target.value as WidgetNode["whiteSpace"],
                        textWrap: undefined,
                      })
                    }
                  >
                    <option value="normal">合并空白，自动换行</option>
                    <option value="nowrap">合并空白，不自动换行</option>
                    <option value="pre">保留空白，仅手动换行</option>
                    <option value="pre-wrap">保留空白，自动换行</option>
                    <option value="pre-line">保留换行，合并空格</option>
                  </select>
                </Field>
                <Field label="断词规则" full>
                  <select
                    value={node.wordBreak ?? "normal"}
                    onChange={(event) => change("wordBreak", event.target.value)}
                  >
                    <option value="normal">正常断行</option>
                    <option value="break-all">允许字符间断行</option>
                    <option value="keep-all">保持连续文字</option>
                  </select>
                </Field>
                {number("最大宽度", "maxWidth", 1)}
                {truncatesText(node) && (
                  <>
                    {number("最大高度", "maxHeight", 1)}
                    {number("最大行数", "maxLines", 1, 1000)}
                  </>
                )}
                <Field label="溢出处理" full>
                  <select
                    value={node.overflow ?? "truncate"}
                    onChange={(e) => change("overflow", e.target.value)}
                  >
                    <option value="truncate">截断</option>
                    <option value="none">不处理</option>
                  </select>
                </Field>
              </div>
            </section>
          </>
        )}
        {node.kind === "Text" && (
          <section className="property-section">
            <h3>日期时间格式</h3>
            <Field label="日期格式">
              <select
                value={node.dateDisplay?.format ?? "none"}
                onChange={(event) =>
                  change(
                    "dateDisplay",
                    event.target.value === "none"
                      ? undefined
                      : {
                          ...node.dateDisplay,
                          format: event.target.value,
                          input: node.dateDisplay?.input ?? "iso",
                        },
                  )
                }
              >
                <option value="none">不格式化</option>
                {dateFormats.map((format) => (
                  <option key={format}>{format}</option>
                ))}
              </select>
            </Field>
            {node.dateDisplay && (
              <div className="property-grid mt-3">
                <Field label="日期输入类型" full>
                  <select
                    value={node.dateDisplay.input}
                    onChange={(event) =>
                      change("dateDisplay", { ...node.dateDisplay, input: event.target.value })
                    }
                  >
                    <option value="iso">ISO 日期或带时区时间</option>
                    <option value="seconds">Unix 时间戳（秒）</option>
                    <option value="milliseconds">Unix 时间戳（毫秒）</option>
                  </select>
                </Field>
                <Field
                  label="日期时区"
                  full
                  hint="留空使用设备时区，可填 Asia/Shanghai 或 UTC，仅格式化静态内容或绑定值，不自动计时"
                >
                  <DraftInput
                    label="日期时区"
                    value={node.dateDisplay.timeZone ?? ""}
                    validate={validTimeZone}
                    onCommit={(value) =>
                      change("dateDisplay", { ...node.dateDisplay, timeZone: value || undefined })
                    }
                  />
                </Field>
              </div>
            )}
          </section>
        )}
        {node.kind === "Svg" && (
          <section className="property-section">
            <h3 className="field-label-with-hint">
              SVG 图标
              <FieldHint label="SVG 图标">
                支持 path、矩形、圆、椭圆、线、多边形和 SVG g
                元素变换，统一换色；不支持渐变、遮罩、文字、样式表或外部资源
              </FieldHint>
            </h3>
            {color("图标颜色", "color", "#7863b2")}
            <input
              ref={svgUpload}
              className="hidden-file"
              type="file"
              accept="image/svg+xml,.svg"
              aria-label="导入 SVG 图标"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                try {
                  if (file.size > 200000) throw new Error("SVG 文件请控制在 200 KB 内");
                  const svg = importSvg(await file.text());
                  patch(node.id, { svg, name: file.name.replace(/\.svg$/i, "") || "SVG" });
                  notify("SVG 图标已导入");
                } catch (error) {
                  notify(error instanceof Error ? error.message : "SVG 导入失败");
                }
              }}
            />
            <button
              className="button button-light mt-3 w-full"
              onClick={() => svgUpload.current?.click()}
            >
              <Icon name="upload-2-line" />
              导入 SVG
            </button>
          </section>
        )}
        {node.kind === "Img" && (
          <section className="property-section">
            <h3>图片资源</h3>
            <Field label="图片地址" hint="远程地址原样保存，设计器预览需要图片服务器允许跨域访问">
              <input
                value={node.src ?? ""}
                placeholder="https://… 或 /logo.png"
                onChange={(e) => change("src", e.target.value)}
              />
            </Field>
            <div className="mt-3">
              <Field label="绑定字段" hint={relativeHint}>
                <input
                  value={node.binding ?? ""}
                  placeholder={repeatFrame ? "例如 image" : "例如 weather.image"}
                  onChange={(e) => change("binding", e.target.value || undefined)}
                />
              </Field>
            </div>
            <div className="mt-3">
              <Field label="object-fit">
                <select
                  value={node.objectFit ?? "cover"}
                  onChange={(e) => change("objectFit", e.target.value)}
                >
                  <option value="cover">裁剪填满</option>
                  <option value="contain">完整显示</option>
                  <option value="fill">拉伸填满</option>
                  <option value="none">原始尺寸</option>
                  <option value="scale-down">仅缩小</option>
                </select>
              </Field>
            </div>
            <input
              ref={upload}
              className="hidden-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (
                  !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                  /\.gif$/i.test(file.name)
                ) {
                  notify("仅支持 PNG、JPEG、WebP 静态图片");
                  return;
                }
                if (file.size > 1500000) {
                  notify("图片请控制在 1.5 MB 内");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  change("src", String(reader.result));
                  notify("图片已加入模板");
                };
                reader.readAsDataURL(file);
              }}
            />
            <button
              className="button button-light mt-3 w-full !p-2"
              onClick={() => upload.current?.click()}
            >
              <Icon name="upload-2-line" />
              上传本地图片
            </button>
            <p className="binding-help">建议调整尺寸、压缩体积后上传，减少渲染开销</p>
            <a
              className="image-upload-link"
              href="https://tinypng.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              TinyPNG <Icon name="arrow-right-up-line" />
            </a>
          </section>
        )}
        {node.kind === "Shape" && (
          <section className="property-section">
            <h3 className="field-label-with-hint">
              基础形状
              <FieldHint label="基础形状">
                圆形使用等宽高的椭圆；直线沿节点水平中轴，可旋转，边框配置控制线条
              </FieldHint>
            </h3>
            <p className="binding-help">{info.label}</p>
          </section>
        )}
        {isProgressNode(node) && (
          <section className="property-section">
            <h3>进度</h3>
            <div className="property-grid">
              {number("当前值", "value", 0, 100000)}
              {number("最大值", "max", 1, 100000)}
              {color("进度颜色", "color", "#8c79b4")}
              <Field label="绑定数值" full hint={relativeHint}>
                <input
                  placeholder={repeatFrame ? "例如 progress" : "例如 task.progress"}
                  value={node.binding ?? ""}
                  onChange={(e) => change("binding", e.target.value || undefined)}
                />
              </Field>
            </div>
          </section>
        )}
        <section className="property-section">
          <h3>外观</h3>
          {color(
            isProgressNode(node) ? "轨道颜色" : "背景色",
            "backgroundColor",
            isProgressNode(node) ? "#e9e3f2" : node.kind === "Panel" ? "#faf8f3" : "#ffffff",
          )}
          <div className="mt-4">
            <Slider
              label="透明度"
              value={Math.round((node.opacity ?? 1) * 100)}
              onChange={(value) => change("opacity", value / 100)}
              onEditStart={beginEdit}
              onEditEnd={endEdit}
            />
          </div>
          <div className="corner-inputs">
            <label className="field corner-all">
              <span>圆角</span>
              <DraftInput
                label="圆角"
                type="number"
                min={0}
                max={4000}
                placeholder="混合"
                value={
                  radiusValues(node.borderRadius).every(
                    (value) =>
                      roundInteger(value) === roundInteger(radiusValues(node.borderRadius)[0]),
                  )
                    ? String(roundInteger(radiusValues(node.borderRadius)[0]))
                    : ""
                }
                validate={(value) => value !== "" && Number.isFinite(Number(value))}
                onCommit={(value) => {
                  const radius = Number(value);
                  change("borderRadius", [radius, radius, radius, radius]);
                }}
              />
            </label>
            {[
              { index: 0, label: "左上", className: "corner-tl" },
              { index: 1, label: "右上", className: "corner-tr" },
              { index: 3, label: "左下", className: "corner-bl" },
              { index: 2, label: "右下", className: "corner-br" },
            ].map((corner) => (
              <label className={`field ${corner.className}`} key={corner.index}>
                <span className="corner-mark" aria-hidden="true" />
                <DraftInput
                  label={`${corner.label}圆角`}
                  type="number"
                  min={0}
                  max={4000}
                  value={String(roundInteger(radiusValues(node.borderRadius)[corner.index]))}
                  validate={(value) => value !== "" && Number.isFinite(Number(value))}
                  onCommit={(value) => {
                    const values = radiusValues(node.borderRadius);
                    values[corner.index] = Number(value);
                    change("borderRadius", values);
                  }}
                />
              </label>
            ))}
          </div>
        </section>
        <section className="property-section" aria-label="边框">
          <div className="property-section-heading">
            <h3>边框</h3>
            <InspectorSwitch
              label="启用边框"
              checked={node.borderWidth !== undefined}
              hideLabel
              onChange={(enabled) =>
                change("borderWidth", enabled ? defaultBorderWidth : undefined)
              }
            />
          </div>
          {node.borderWidth !== undefined && (
            <div className="property-grid mt-3">
              {number("宽度", "borderWidth", 0, 100)}
              <Field label="样式">
                <select
                  value={node.borderStyle ?? "solid"}
                  onChange={(event) => change("borderStyle", event.target.value)}
                >
                  <option value="solid">实线</option>
                  <option value="dashed">虚线</option>
                  <option value="dotted">点线</option>
                </select>
              </Field>
              {color("颜色", "borderColor", "#8c79b4")}
            </div>
          )}
        </section>
        <section className="property-section">
          <div className="property-section-heading">
            <h3>阴影</h3>
            <InspectorSwitch
              label="启用阴影"
              checked={!!node.boxShadow}
              hideLabel
              onChange={(enabled) =>
                change("boxShadow", enabled ? { ...defaultShadow } : undefined)
              }
            />
          </div>
          {node.boxShadow && (
            <div className="property-grid mt-3">
              {shadowNumber("水平偏移", "offsetX", -200, 200)}
              {shadowNumber("垂直偏移", "offsetY", -200, 200)}
              {shadowNumber("模糊", "blur", 0, 100)}
              {shadowNumber("扩散", "spread", -100, 100)}
              <ColorField
                label="颜色"
                data={bindingData}
                value={node.boxShadow.color}
                onChange={(value) => changeShadow({ color: value })}
              />
              <div className="col-span-2 mt-1">
                <Slider
                  label="透明度"
                  value={Math.round(node.boxShadow.opacity * 100)}
                  onChange={(value) => changeShadow({ opacity: value / 100 })}
                  onEditStart={beginEdit}
                  onEditEnd={endEdit}
                />
              </div>
            </div>
          )}
        </section>
        <section className="property-section">
          <h3>交互动作</h3>
          <Field label="Action">
            <select
              value={node.action?.type ?? "none"}
              onChange={(e) =>
                change(
                  "action",
                  e.target.value === "none"
                    ? undefined
                    : e.target.value === "query"
                      ? { type: "query", queries: ["quote"] }
                      : e.target.value === "request"
                        ? {
                            type: "request",
                            url: "https://example.com/api",
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: {},
                          }
                        : e.target.value === "url"
                          ? { type: "url", url: "https://example.com" }
                          : { type: "refresh" },
                )
              }
            >
              <option value="none">无动作</option>
              <option value="query">执行多个查询</option>
              <option value="refresh">刷新</option>
              <option value="url">打开链接</option>
              <option value="request">调用接口</option>
            </select>
          </Field>
          {node.action?.type === "query" && (
            <div className="mt-3">
              <Field label="查询名称（逗号分隔）" hint="仅配置逻辑引用，预览不发起真实查询">
                <DraftInput
                  key={node.id}
                  label="查询名称（逗号分隔）"
                  value={node.action.queries.join(", ")}
                  onCommit={(value) =>
                    change("action", {
                      type: "query",
                      queries: value
                        .split(",")
                        .map((v) => v.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
            </div>
          )}
          {node.action?.type === "request" && (
            <RequestFields
              node={node}
              data={bindingData}
              onChange={(value) => change("action", value)}
            />
          )}
          {node.action?.type === "url" && (
            <div className="mt-3">
              <Field label="URL" hint={"支持 ${quote.key}，参数值会进行 URL 编码"}>
                <input
                  value={node.action.url}
                  onChange={(e) => change("action", { type: "url", url: e.target.value })}
                />
              </Field>
              <div className="action-url-preview">
                <span>当前预览</span>
                <output aria-label="当前链接预览">{urlPreview?.url || "尚未填写链接"}</output>
                {!!urlPreview?.unresolved.length && (
                  <p role="status">待提供有效字段：{urlPreview.unresolved.join("、")}</p>
                )}
              </div>
            </div>
          )}
        </section>
      </fieldset>
    </>
  );
}

function RequestFields({
  node,
  data,
  onChange,
}: {
  node: WidgetNode;
  data: Record<string, unknown>;
  onChange: (value: WidgetNode["action"]) => void;
}) {
  const constants = useDesigner((state) => state.template.root.constants);
  const [error, setError] = useState("");
  const action = node.action;
  if (action?.type !== "request") return null;
  let resolved;
  try {
    resolved = resolveRequest(action, data, constants);
  } catch {}
  const jsonField = (key: "headers" | "body", label: string, hint?: string) => (
    <Field label={label} full hint={hint}>
      <textarea
        key={`${node.id}-${key}-${JSON.stringify(action[key])}`}
        aria-label={label}
        defaultValue={JSON.stringify(action[key] ?? {}, null, 2)}
        onBlur={(event) => {
          try {
            const value = JSON.parse(event.target.value);
            if (
              key === "headers" &&
              (!value ||
                typeof value !== "object" ||
                Array.isArray(value) ||
                Object.values(value).some((item) => typeof item !== "string"))
            )
              throw new Error("Headers 必须是字符串值的 JSON 对象");
            onChange({ ...action, [key]: value });
            setError("");
          } catch {
            setError(
              `${label} 格式无效，请输入有效 JSON${key === "headers" ? " 对象，值为字符串" : ""}`,
            );
          }
        }}
      />
    </Field>
  );
  return (
    <div className="request-fields property-grid mt-3">
      <Field
        label="接口 URL"
        full
        hint={
          "使用 ${query.field} 注入数据，${$CONSTS.$constName} 注入常量。URL 参数自动编码，预览仅展示请求，不发送"
        }
      >
        <input
          value={action.url}
          onChange={(event) => onChange({ ...action, url: event.target.value })}
        />
      </Field>
      <Field label="请求方式" full>
        <select
          value={action.method}
          onChange={(event) =>
            onChange({ ...action, method: event.target.value as typeof action.method })
          }
        >
          {requestMethods.map((method) => (
            <option key={method}>{method}</option>
          ))}
        </select>
      </Field>
      {jsonField("headers", "Headers JSON")}
      {action.method !== "GET" && jsonField("body", "Body JSON", "完整占位符保留 JSON 类型")}
      {error && (
        <p role="alert" className="mock-error col-span-2">
          {error}
        </p>
      )}
      <pre className="request-preview col-span-2" aria-label="接口请求预览">
        {resolved ? JSON.stringify(resolved, null, 2) : "接口配置无效，请检查 URL 和 Headers"}
      </pre>
    </div>
  );
}
