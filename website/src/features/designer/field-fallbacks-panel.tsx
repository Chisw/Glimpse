import { useState, type FormEvent } from "react";
import { Icon } from "@/components/icon";
import { isFieldValue, validFieldPath } from "@/core/template/field-rules";
import { roundInteger } from "@/core/template/numeric";
import { useDesigner } from "./state";

export function FieldFallbacksPanel() {
  const template = useDesigner((state) => state.template);
  const commit = useDesigner((state) => state.commit);
  const [adding, setAdding] = useState(false);
  const [path, setPath] = useState("");
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState<string>();
  const [error, setError] = useState("");
  const fallbacks = template.fieldFallbacks ?? {};

  function reset() {
    setAdding(false);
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
    next[field] = typeof parsed === "number" ? roundInteger(parsed) : parsed;
    commit({ ...template, fieldFallbacks: next });
    reset();
  }

  function editRow() {
    return (
      <tr key={editing === undefined ? "draft" : `field:${editing}`}>
        <td>
          <input
            autoFocus
            aria-label="兜底字段路径"
            value={path}
            placeholder="quote.all"
            onChange={(event) => setPath(event.target.value)}
          />
        </td>
        <td>
          <div className="designer-table-cell">
            <input
              aria-label="兜底值（JSON）"
              value={value}
              placeholder={'64 或 "未知"'}
              onChange={(event) => setValue(event.target.value)}
            />
            <button
              type="submit"
              className="tool-button"
              aria-label="保存兜底值"
              title="保存兜底值"
            >
              <Icon name="check-line" />
            </button>
            <button
              type="button"
              className="tool-button"
              aria-label="取消编辑兜底值"
              title="取消"
              onClick={reset}
            >
              <Icon name="close-line" />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <section className="property-section">
      <h3>字段兜底值</h3>
      <p className="binding-help">查询字段缺失或为 null 时用于展示，文本值用双引号包裹</p>
      <form className="designer-table-form" onSubmit={save}>
        <table className="designer-table" aria-label="字段兜底值表">
          <thead>
            <tr>
              <th scope="col">字段路径</th>
              <th scope="col">值</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(fallbacks).map(([field, fallback]) => {
              if (editing === field) return editRow();
              const startEditing = () => {
                setAdding(false);
                setEditing(field);
                setPath(field);
                setValue(JSON.stringify(fallback));
                setError("");
              };
              return (
                <tr key={`field:${field}`}>
                  <td>
                    <button
                      type="button"
                      className="designer-table-edit"
                      title={field}
                      aria-label={`编辑兜底字段 ${field}`}
                      onClick={startEditing}
                    >
                      {field}
                    </button>
                  </td>
                  <td>
                    <div className="designer-table-cell">
                      <button
                        type="button"
                        className="designer-table-edit"
                        title={JSON.stringify(fallback)}
                        aria-label={`编辑兜底值 ${field}`}
                        onClick={startEditing}
                      >
                        {JSON.stringify(fallback)}
                      </button>
                      <button
                        type="button"
                        className="tool-button designer-table-delete"
                        aria-label={`删除兜底值 ${field}`}
                        title="删除兜底值"
                        onClick={() => {
                          const next = { ...fallbacks };
                          delete next[field];
                          commit({
                            ...template,
                            fieldFallbacks: Object.keys(next).length ? next : undefined,
                          });
                        }}
                      >
                        <Icon name="delete-bin-6-line" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {adding && editRow()}
            {!adding && editing === undefined && (
              <tr>
                <td colSpan={2}>
                  <button
                    type="button"
                    className="designer-table-add"
                    onClick={() => {
                      setError("");
                      setAdding(true);
                    }}
                  >
                    <Icon name="add-line" /> 添加兜底值
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {error && (
          <p className="mock-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
