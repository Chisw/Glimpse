"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Icon } from "@/components/icon";
import {
  genericFonts,
  genericFontLabels,
  normalizeFontFamily,
  type GenericFont,
} from "@/core/template/fonts";

type Props = {
  value: string[];
  onChange: (families: string[]) => void;
};

function SortableFontTag({
  family,
  index,
  onRemove,
}: {
  family: string;
  index: number;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: family.toLowerCase() });
  return (
    <li
      ref={setNodeRef}
      className={`font-family-tag ${isDragging ? "is-dragging" : ""}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="font-family-drag-handle"
        {...attributes}
        {...listeners}
        aria-label={`拖拽排序字体 ${family}`}
        title="拖拽调整优先级"
      >
        <Icon name="draggable" />
      </button>
      <span className="font-family-priority">{index + 1}</span>
      <span className="font-family-name" title={family}>
        {family}
      </span>
      <div className="font-family-tag-actions">
        <button type="button" aria-label={`移除字体 ${family}`} title="移除字体" onClick={onRemove}>
          <Icon name="close-line" />
        </button>
      </div>
    </li>
  );
}

export function FontFamilySelect({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [activeOption, setActiveOption] = useState(-1);
  const [notice, setNotice] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLDivElement>(null);
  const dropdown = useRef<HTMLDivElement>(null);
  const [menuTop, setMenuTop] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hintId = useId();
  const selected = value.map((family) => family.toLowerCase());
  const dragContextId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useLayoutEffect(() => {
    if (!open || !control.current || !dropdown.current || !root.current) return;
    const inputBounds = control.current.getBoundingClientRect();
    const panelBounds = root.current.closest(".designer-right")?.getBoundingClientRect();
    const menuHeight = dropdown.current.offsetHeight;
    const availableBelow = (panelBounds?.bottom ?? window.innerHeight) - inputBounds.bottom;
    const availableAbove = inputBounds.top - (panelBounds?.top ?? 0);
    const openAbove = availableBelow < menuHeight + 8 && availableAbove > menuHeight + 8;
    setMenuTop(
      openAbove
        ? control.current.offsetTop - menuHeight - 5
        : control.current.offsetTop + control.current.offsetHeight + 5,
    );
  }, [open, draft, value.length]);

  function addFamily(family: string) {
    const name = family.trim();
    if (!name) return;
    if (selected.includes(name.toLowerCase())) {
      setNotice("该字体已在推荐列表中");
    } else {
      onChange(normalizeFontFamily([...value, name]));
      setNotice(`已添加 ${name}`);
    }
    setDraft("");
    setActiveOption(-1);
    input.current?.focus();
  }

  function selectFamily(family: GenericFont) {
    if (selected.includes(family)) return;
    onChange([...value, family]);
    setNotice(`已添加 ${family}`);
    setActiveOption(-1);
    input.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (open && activeOption >= 0) selectFamily(genericFonts[activeOption]);
      else if (draft.trim()) addFamily(draft);
      else setOpen(!open);
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActiveOption((current) => {
        let next = current < 0 ? (direction > 0 ? -1 : 0) : current;
        for (let attempt = 0; attempt < genericFonts.length; attempt++) {
          next = (next + direction + genericFonts.length) % genericFonts.length;
          if (!selected.includes(genericFonts[next])) return next;
        }
        return -1;
      });
    }
    if (event.key === "Escape") {
      setOpen(false);
      setActiveOption(-1);
    }
  }

  return (
    <div
      className="font-family-select"
      data-no-node-nudge
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      {value.length > 0 && (
        <DndContext
          id={dragContextId}
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={() => {
            setOpen(false);
            setActiveOption(-1);
          }}
          onDragEnd={({ active, over }) => {
            if (!over || active.id === over.id) return;
            const oldIndex = value.findIndex((family) => family.toLowerCase() === active.id);
            const newIndex = value.findIndex((family) => family.toLowerCase() === over.id);
            if (oldIndex < 0 || newIndex < 0) return;
            onChange(arrayMove(value, oldIndex, newIndex));
            setNotice("字体优先级已更新");
          }}
        >
          <SortableContext items={selected} strategy={verticalListSortingStrategy}>
            <ol className="font-family-tags" aria-label="字体降级顺序">
              {value.map((family, index) => (
                <SortableFontTag
                  key={family.toLowerCase()}
                  family={family}
                  index={index}
                  onRemove={() => onChange(value.filter((_, position) => position !== index))}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <div ref={control} className={`font-family-input ${open ? "is-open" : ""}`}>
        <input
          ref={input}
          role="combobox"
          aria-label="添加推荐字体"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeOption >= 0 ? `${listId}-${activeOption}` : undefined
          }
          aria-describedby={hintId}
          placeholder="选择或输入字体，回车添加"
          value={draft}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setDraft(event.target.value);
            setActiveOption(-1);
            setNotice("");
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          aria-label={open ? "收起字体选项" : "展开字体选项"}
          onClick={() => {
            setOpen(!open);
            setActiveOption(-1);
          }}
        >
          <Icon name={open ? "arrow-up-s-line" : "arrow-down-s-line"} />
        </button>
      </div>
      {open && (
        <div ref={dropdown} className="font-family-dropdown" style={{ top: menuTop }}>
          <div className="font-family-dropdown-title">默认字体族 · 可多选</div>
          <div id={listId} role="listbox" aria-label="默认字体选项" aria-multiselectable="true">
            {genericFonts.map((family, index) => (
              <button
                key={family}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={selected.includes(family)}
                aria-disabled={selected.includes(family)}
                disabled={selected.includes(family)}
                className={`font-family-option ${activeOption === index ? "is-active" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectFamily(family)}
              >
                <span>
                  <b>{family}</b>
                  <small>{genericFontLabels[family]}</small>
                </span>
                <Icon
                  name={
                    selected.includes(family)
                      ? "checkbox-circle-fill"
                      : "checkbox-blank-circle-line"
                  }
                />
              </button>
            ))}
          </div>
          {draft.trim() && !selected.includes(draft.trim().toLowerCase()) && (
            <button
              type="button"
              className="font-family-create"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addFamily(draft)}
            >
              <Icon name="add-line" />
              <span>添加 “{draft.trim()}”</span>
              <kbd>↵</kbd>
            </button>
          )}
        </div>
      )}
      <p className="font-family-help" id={hintId}>
        拖拽标签调整优先级；未选择时使用 sans-serif
      </p>
      <p className="font-family-warning">
        <Icon name="information-line" />
        <span>自定义字体需要客户端持有对应字体文件；模板不包含字体文件</span>
      </p>
      <span className="sr-only" aria-live="polite">
        {notice}
      </span>
    </div>
  );
}
