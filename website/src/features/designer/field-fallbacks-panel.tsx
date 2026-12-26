import { useState, type FormEvent } from "react";
import { isFieldValue, validFieldPath } from "@/core/template/field-rules";
import { useDesigner } from "./state";

export function FieldFallbacksPanel() {
  const template = useDesigner((state) => state.template);
  const commit = useDesigner((state) => state.commit);
  const [path, setPath] = useState("");
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState<string>();
  const [error, setError] = useState("");
  const fallbacks = template.fieldFallbacks ?? {};

  function reset() {
    setPath("");
    setValue("");
    setEditing(undefined);
    setError("");
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const field = path.trim();
    if (!validFieldPath(field)) {
      setError("请输入有效的查询字段路径");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      setError("请输入 JSON 值，文本需加双引号");
      return;
    }
    if (!isFieldValue(parsed)) {
      setError("兜底值支持文本、数字和布尔值");
      return;
    }
    if (field !== editing && Object.hasOwn(fallbacks, field)) {
      setError("此字段已有兜底值");
      return;
    }
    const next = { ...fallbacks };
    if (editing !== undefined) delete next[editing];
    next[field] = parsed;
    commit({ ...template, fieldFallbacks: next });
    reset();
  }

  return (
    <section className="property-section">
      <h3>字段兜底值</h3>
      <p className="binding-help">查询字段缺失或为 null 时用于展示</p>
      {Object.entries(fallbacks).map(([field, fallback]) => (
        <div key={field} className="flex items-center gap-2 py-1">
          <span className="min-w-0 flex-1 truncate" title={field}>
            {field} = {JSON.stringify(fallback)}
          </span>
          <button
            type="button"
            aria-label={`编辑兜底值 ${field}`}
            onClick={() => {
              setEditing(field);
              setPath(field);
              setValue(JSON.stringify(fallback));
              setError("");
            }}
          >
            编辑
          </button>
          <button
            type="button"
            aria-label={`删除兜底值 ${field}`}
            onClick={() => {
              const next = { ...fallbacks };
              delete next[field];
              commit({ ...template, fieldFallbacks: Object.keys(next).length ? next : undefined });
              if (editing === field) reset();
            }}
          >
            删除
          </button>
        </div>
      ))}
      <form onSubmit={save} className="property-grid mt-3">
        <label className="field full">
          <span>兜底字段路径</span>
          <input
            value={path}
            placeholder="例如 quote.all"
            onChange={(event) => setPath(event.target.value)}
          />
        </label>
        <label className="field full">
          <span>兜底值（JSON）</span>
          <input
            value={value}
            placeholder={'例如 64 或 "未知"'}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        {error && (
          <p className="mock-error col-span-2" role="alert">
            {error}
          </p>
        )}
        <div className="mock-foot col-span-2">
          {editing !== undefined && (
            <button type="button" onClick={reset}>
              取消
            </button>
          )}
          <button type="submit">{editing === undefined ? "添加兜底值" : "更新兜底值"}</button>
        </div>
      </form>
    </section>
  );
}
