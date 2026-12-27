"use client";
import { useEffect, useRef, useState } from "react";

const hueStops = Array.from({ length: 12 }, (_, index) => index * 30);

function hslHex(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
function rgbHue(hex: string) {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    delta = max - min;
  if (!delta) return 0;
  return (
    ((max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4) * 60 +
      360) %
    360
  );
}
export function ColorInputGroup({
  label,
  value,
  color,
  error,
  onChange,
  onEditStart,
  onEditEnd,
  validate,
}: {
  label: string;
  value: string;
  color: string;
  error?: string;
  onChange: (value: string) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  validate: (value: string) => boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [hue, setHue] = useState(() => rgbHue(color));
  const ref = useRef<HTMLDivElement>(null);
  const draggingHue = useRef(false);
  const mode = value.startsWith("${") ? "binding" : value.startsWith("$") ? "constant" : "fixed";
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      if (draggingHue.current) {
        draggingHue.current = false;
        onEditEnd();
      }
    };
  }, [open, onEditEnd]);
  const withAlpha = (hex: string) => (color.length === 9 ? hex + color.slice(7) : hex);
  function chooseHue(next: number) {
    setHue(next);
    const nextColor = withAlpha(hslHex(next, 1, 0.5));
    if (nextColor !== value) onChange(nextColor);
  }
  function chooseHueAt(target: HTMLDivElement, clientX: number) {
    const { left, width } = target.getBoundingClientRect();
    const degrees = Math.floor(((clientX - left) / width) * 360);
    chooseHue(Math.max(0, Math.min(359, degrees)));
  }
  const commit = () => {
    if (validate(draft)) {
      if (draft !== value) onChange(draft);
    } else setDraft(value);
  };
  return (
    <div className="field full color-field" ref={ref}>
      <span>{label}</span>
      <div className="color-input-group" role="group" aria-label={`${label} InputGroup`}>
        <select
          aria-label={`${label}模式`}
          value={mode}
          onChange={(event) => {
            setOpen(false);
            onChange(
              event.target.value === "fixed"
                ? color
                : event.target.value === "binding"
                  ? "${theme.primary}"
                  : "$primary",
            );
          }}
        >
          <option value="fixed">固定颜色</option>
          <option value="binding">绑定字段</option>
          <option value="constant">常量引用</option>
        </select>
        <button
          type="button"
          className="color-swatch"
          aria-label={`${label}色板`}
          aria-expanded={open}
          title={mode === "fixed" ? "选择颜色" : "查看解析颜色，编辑绑定或常量请使用右侧输入框"}
          onClick={() => {
            setHue(rgbHue(color));
            setOpen(!open);
          }}
        >
          <span style={{ background: color }} />
        </button>
        <input
          aria-label={label}
          value={draft}
          placeholder={
            mode === "fixed" ? "#RRGGBB" : mode === "binding" ? "${query.field}" : "$constName"
          }
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </div>
      {open && (
        <div className="color-picker" role="dialog" aria-label={`${label}颜色选择器`}>
          {mode === "fixed" ? (
            <>
              <div
                className="color-plane"
                role="slider"
                aria-label={`${label}饱和度和明度`}
                tabIndex={0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((parseInt(color.slice(1, 3), 16) / 255) * 100)}
                style={{ backgroundColor: `hsl(${hue} 100% 50%)` }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const saturation = Math.max(
                    0,
                    Math.min(1, (event.clientX - bounds.left) / bounds.width),
                  );
                  const brightness =
                    1 - Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
                  const lightness = brightness * (1 - saturation / 2);
                  onChange(
                    withAlpha(
                      hslHex(
                        hue,
                        lightness === 0 || lightness === 1
                          ? 0
                          : (brightness - lightness) / Math.min(lightness, 1 - lightness),
                        lightness,
                      ),
                    ),
                  );
                }}
                onPointerMove={(event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const saturation = Math.max(
                    0,
                    Math.min(1, (event.clientX - bounds.left) / bounds.width),
                  );
                  const brightness =
                    1 - Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
                  const lightness = brightness * (1 - saturation / 2);
                  onChange(
                    withAlpha(
                      hslHex(
                        hue,
                        lightness === 0 || lightness === 1
                          ? 0
                          : (brightness - lightness) / Math.min(lightness, 1 - lightness),
                        lightness,
                      ),
                    ),
                  );
                }}
              />
              <div
                className="color-spectrum"
                role="group"
                aria-label={`${label}色相`}
                onPointerDown={(event) => {
                  if (event.button !== 0 || draggingHue.current) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  draggingHue.current = true;
                  onEditStart();
                  chooseHueAt(event.currentTarget, event.clientX);
                }}
                onPointerMove={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId))
                    chooseHueAt(event.currentTarget, event.clientX);
                }}
                onLostPointerCapture={() => {
                  if (!draggingHue.current) return;
                  draggingHue.current = false;
                  onEditEnd();
                }}
              >
                {hueStops.map((start) => (
                  <button
                    key={start}
                    type="button"
                    aria-label={`色相 ${start}°`}
                    onClick={(event) => {
                      if (event.detail === 0) chooseHue(start);
                    }}
                  />
                ))}
                <span
                  className="color-spectrum-marker"
                  aria-hidden="true"
                  style={{ left: `${(hue / 360) * 100}%` }}
                />
              </div>
              <label className="color-alpha">
                透明度
                <input
                  aria-label={`${label}颜色透明度`}
                  type="range"
                  min={0}
                  max={255}
                  value={color.length === 9 ? parseInt(color.slice(7), 16) : 255}
                  onChange={(event) =>
                    onChange(
                      color.slice(0, 7) + Number(event.target.value).toString(16).padStart(2, "0"),
                    )
                  }
                />
              </label>
              <label className="color-hex">
                HEX
                <input
                  aria-label={`${label}HEX`}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={commit}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                />
              </label>
            </>
          ) : (
            <p className="binding-help">当前解析值 {color}；修改右侧绑定表达式或常量值更新颜色</p>
          )}
        </div>
      )}
      {mode !== "fixed" && (
        <output aria-label={`${label}当前预览`} className="binding-help">
          {error ?? color}
        </output>
      )}
    </div>
  );
}
