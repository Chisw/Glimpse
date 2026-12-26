import {
  copyNodes,
  pasteNodes,
  reorderLayer,
  nodeFlags,
  type NodeClipboard,
} from "@/core/template/editor-operations";
import { create } from "zustand";
import {
  findNode,
  parseTemplate,
  removeNode,
  updateNode,
  type Data,
  type Template,
  type WidgetNode,
} from "@/core/template/model";
import {
  boxPatch,
  layoutEntries,
  movePatch,
  parentOf,
  topSelection,
  type Box,
  type Point,
} from "@/core/template/layout";
import { createPresetNode, type NodePresetId } from "@/core/template/node-presets";
import { alignNodes, frameNodes, unframeNodes, type Alignment } from "@/core/template/selection";
import { defaultData, getTemplate } from "@/core/template/samples";

type HistoryFrame = { template: Template; selectedIds: string[] };
type State = {
  template: Template;
  selectedId: string;
  selectedIds: string[];
  scrollOffsets: Record<string, Point>;
  mockText: string;
  data: Data;
  mockError: string;
  past: HistoryFrame[];
  future: HistoryFrame[];
  editStart: HistoryFrame | null;
  zoom: number;
  toolMode: "select" | "hand";
  viewPan: Point;
  preview: boolean;
  clipboard: NodeClipboard | undefined;
  pasteCount: number;
  lastPasteIds: string[];
  copySelected: () => boolean;
  pasteSelected: () => boolean;
  toggleNodeFlag: (id: string, key: "locked" | "hidden") => void;
  reorderLayer: (id: string, targetId: string, after?: boolean) => void;
  beginEdit: () => void;
  endEdit: () => void;
  load: (template: Template, mockText?: string, data?: Data) => void;
  commit: (template: Template) => void;
  patch: (id: string, patch: Partial<WidgetNode>) => void;
  add: (preset: NodePresetId, x?: number, y?: number) => void;
  deleteSelected: () => void;
  deleteNode: (id: string) => void;
  select: (id: string, additive?: boolean) => void;
  selectMany: (ids: string[], additive?: boolean) => void;
  setBox: (id: string, box: Box, rotation?: number) => void;
  moveSelected: (delta: Point) => void;
  frameSelected: () => void;
  unframeSelected: () => void;
  alignSelected: (direction: Alignment) => void;
  setScroll: (id: string, point: Point) => void;
  undo: () => void;
  redo: () => void;
};
const frame = (state: State): HistoryFrame => ({
  template: state.template,
  selectedIds: state.selectedIds,
});
export const useDesigner = create<State>((set, get) => ({
  template: getTemplate("daily-word"),
  selectedId: "word",
  selectedIds: ["word"],
  scrollOffsets: {},
  mockText: JSON.stringify(defaultData, null, 2),
  data: structuredClone(defaultData),
  mockError: "",
  past: [],
  future: [],
  editStart: null,
  zoom: 1.15,
  toolMode: "select",
  viewPan: { x: 0, y: 0 },
  preview: false,
  clipboard: undefined,
  pasteCount: 0,
  lastPasteIds: [],
  beginEdit: () => set((state) => (state.editStart ? state : { editStart: frame(state) })),
  endEdit: () =>
    set((state) => {
      if (!state.editStart) return state;
      const changed = state.template !== state.editStart.template;
      return {
        editStart: null,
        ...(changed ? { past: [...state.past.slice(-49), state.editStart], future: [] } : {}),
      };
    }),
  load: (template, mockText, data) =>
    set({
      template,
      viewPan: { x: 0, y: 0 },
      toolMode: "select",
      selectedId: template.root.id,
      selectedIds: [template.root.id],
      scrollOffsets: {},
      past: [],
      future: [],
      editStart: null,
      lastPasteIds: [],
      mockText: mockText ?? JSON.stringify(template.mockData ?? defaultData, null, 2),
      data: data ?? structuredClone(template.mockData ?? defaultData),
      mockError: "",
    }),
  commit: (template) =>
    set((state) =>
      state.editStart
        ? { template, future: [] }
        : { template, past: [...state.past.slice(-49), frame(state)], future: [] },
    ),
  patch: (id, patch) => {
    const state = get();
    if (nodeFlags(state.template.root, id).locked) return;
    state.commit({
      ...state.template,
      root: updateNode(state.template.root, id, patch) as Template["root"],
    });
  },
  copySelected: () => {
    const state = get();
    if (state.preview) return false;
    const clipboard = copyNodes(state.template.root, state.selectedIds, state.scrollOffsets);
    if (!clipboard) return false;
    set({ clipboard, pasteCount: 0, lastPasteIds: [] });
    return true;
  },
  pasteSelected: () => {
    const state = get();
    if (state.preview || !state.clipboard) return false;
    const result = pasteNodes(
      state.template.root,
      state.clipboard,
      state.lastPasteIds.includes(state.selectedId)
        ? (parentOf(state.template.root, state.selectedId)?.id ?? state.template.root.id)
        : state.selectedId,
      16 * (state.pasteCount + 1),
      state.scrollOffsets,
    );
    if (!result) return false;
    let template: Template;
    try {
      template = parseTemplate({ ...state.template, root: result.root });
    } catch {
      return false;
    }
    state.commit(template);
    set({
      selectedId: result.ids[0],
      selectedIds: result.ids,
      pasteCount: state.pasteCount + 1,
      lastPasteIds: result.ids,
    });
    return true;
  },
  toggleNodeFlag: (id, key) => {
    const state = get(),
      node = findNode(state.template.root, id);
    if (state.preview || !node || id === state.template.root.id) return;
    const parent = layoutEntries(state.template.root).find((entry) => entry.node.id === id)?.parent;
    if (parent && nodeFlags(state.template.root, parent.id).locked) return;
    state.commit({
      ...state.template,
      root: updateNode(state.template.root, id, { [key]: !node[key] }) as Template["root"],
    });
  },
  reorderLayer: (id, targetId, after = false) => {
    const state = get();
    if (state.preview) return;
    const root = reorderLayer(state.template.root, id, targetId, after);
    if (root !== state.template.root)
      state.commit({ ...state.template, root: root as Template["root"] });
  },
  add: (preset, x, y) => {
    const state = get();
    const selected = findNode(state.template.root, state.selectedId);
    const parent =
      selected && ["Panel", "Frame"].includes(selected.kind) ? selected : state.template.root;
    if (state.preview || nodeFlags(state.template.root, parent.id).locked) return;
    const node = createPresetNode(preset, x ?? 24, y ?? 24);
    state.patch(parent.id, { children: [...(parent.children ?? []), node] });
    set({ selectedId: node.id, selectedIds: [node.id] });
  },
  deleteSelected: () => {
    const state = get(),
      ids = topSelection(state.template.root, state.selectedIds).filter(
        (id) => !nodeFlags(state.template.root, id).locked,
      );
    if (state.preview) return;
    if (!ids.length) return;
    let root = state.template.root;
    for (const id of ids) root = removeNode(root, id) as typeof root;
    state.commit({ ...state.template, root });
    set({ selectedId: root.id, selectedIds: [root.id] });
  },
  deleteNode: (id) => {
    const state = get();
    if (
      state.preview ||
      nodeFlags(state.template.root, id).locked ||
      id === state.template.root.id ||
      !findNode(state.template.root, id)
    )
      return;
    const root = removeNode(state.template.root, id) as Template["root"];
    const remaining = state.selectedIds.filter((selected) => !!findNode(root, selected));
    state.commit({ ...state.template, root });
    const selection = remaining.length ? remaining : [root.id];
    set({ selectedId: selection[0], selectedIds: selection });
  },
  select: (id, additive = false) => {
    const state = get();
    set({ lastPasteIds: [] });
    if (!additive || id === state.template.root.id) {
      set({ selectedId: id, selectedIds: [id] });
      return;
    }
    state.selectMany(
      state.selectedIds.includes(id)
        ? state.selectedIds.filter((value) => value !== id)
        : [...state.selectedIds, id],
    );
  },
  selectMany: (ids, additive = false) => {
    const state = get(),
      selected = topSelection(state.template.root, additive ? [...state.selectedIds, ...ids] : ids);
    const values = selected.length ? selected : [state.template.root.id];
    set({ selectedId: values[0], selectedIds: values });
  },
  setBox: (id, box, rotation) => {
    const state = get(),
      raw = findNode(state.template.root, id);
    const entry = layoutEntries(state.template.root).find((item) => item.node.id === id);
    if (state.preview || nodeFlags(state.template.root, id).locked || !raw || !entry?.parent)
      return;
    state.patch(id, {
      ...boxPatch(raw, entry.parent, box, state.template.root.constants),
      ...(rotation !== undefined ? { rotation } : {}),
    });
  },
  moveSelected: (delta) => {
    const state = get();
    let root = state.template.root;
    if (state.preview) return;
    const ids = topSelection(root, state.selectedIds).filter((id) => !nodeFlags(root, id).locked);
    if (!ids.length) return;
    for (const id of ids) {
      root = updateNode(
        root,
        id,
        movePatch(state.template.root, id, delta, state.scrollOffsets),
      ) as typeof root;
    }
    state.commit({ ...state.template, root });
  },
  frameSelected: () => {
    const state = get();
    if (state.preview || state.selectedIds.some((id) => nodeFlags(state.template.root, id).locked))
      return;
    const result = frameNodes(state.template.root, state.selectedIds, state.scrollOffsets);
    if (!result) return;
    state.commit({ ...state.template, root: result.root as Template["root"] });
    set({ selectedId: result.frame.id, selectedIds: [result.frame.id] });
  },
  unframeSelected: () => {
    const state = get();
    if (state.preview || state.selectedIds.some((id) => nodeFlags(state.template.root, id).locked))
      return;
    const result = unframeNodes(state.template.root, state.selectedIds, state.scrollOffsets);
    if (!result) return;
    state.commit({ ...state.template, root: result.root as Template["root"] });
    const selectedIds = result.selectedIds.length ? result.selectedIds : [result.root.id];
    set({ selectedId: selectedIds[0], selectedIds });
  },
  alignSelected: (direction) => {
    const state = get();
    if (state.preview || state.selectedIds.some((id) => nodeFlags(state.template.root, id).locked))
      return;
    const root = alignNodes(state.template.root, state.selectedIds, direction, state.scrollOffsets);
    if (root !== state.template.root)
      state.commit({ ...state.template, root: root as Template["root"] });
  },
  setScroll: (id, point) =>
    set((state) => ({ scrollOffsets: { ...state.scrollOffsets, [id]: point } })),
  undo: () =>
    set((state) => {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        template: previous.template,
        selectedIds: previous.selectedIds,
        selectedId: previous.selectedIds[0],
        past: state.past.slice(0, -1),
        future: [frame(state), ...state.future],
      };
    }),
  redo: () =>
    set((state) => {
      const next = state.future[0];
      if (!next) return state;
      return {
        template: next.template,
        selectedIds: next.selectedIds,
        selectedId: next.selectedIds[0],
        future: state.future.slice(1),
        past: [...state.past, frame(state)],
      };
    }),
}));
