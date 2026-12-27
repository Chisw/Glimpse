"use client";
import { useState } from "react";
import { Icon } from "@/components/icon";
import {
  validConstant,
  constantName,
  constantReferences,
  type Constant,
} from "@/core/template/constants";
import { integerLength } from "@/core/template/numeric";
import type { Length } from "@/core/template/model";
import { useDesigner } from "./state";

function integerConstant(constant: Constant): Constant {
  if (constant.type !== "size" || !validConstant(constant)) return constant;
  return {
    ...constant,
    value: /(?:px|%)$/.test(constant.value)
      ? String(integerLength(constant.value as Length))
      : String(integerLength(Number(constant.value))),
  };
}

export function ConstantsPanel({ notify }: { notify: (message: string) => void }) {
  const root = useDesigner((state) => state.template.root);
  const constants = root.constants ?? {};
  const [name, setName] = useState("");
  const [type, setType] = useState<Constant["type"]>("size");
  const [value, setValue] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="constants-panel">
      <div className="panel-heading">
        <h2>常量</h2>
        <span>{Object.keys(constants).length} CONSTANTS</span>
      </div>
      <p className="panel-helper">
        在节点属性中输入 $constName 引用常量
        <br />
        尺寸用于宽高和四侧定位，色值用于外观，文本用于内容和图片地址
      </p>
      <form
        className="designer-table-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!adding) return;
          const constant = { type, value };
          if (
            !constantName.test(name) ||
            ["__proto__", "constructor", "prototype"].includes(name)
          ) {
            setError("名称以字母或下划线开头，仅支持字母、数字和下划线");
            return;
          }
          if (Object.hasOwn(constants, name)) {
            setError("常量名已存在");
            return;
          }
          if (Object.keys(constants).length >= 100) {
            setError("最多支持 100 个常量");
            return;
          }
          if (!validConstant(constant)) {
            setError("尺寸请输入 0–4000 的数值、px 或 %；色值使用 #RRGGBB 或 #RRGGBBAA");
            return;
          }
          useDesigner
            .getState()
            .patch(root.id, { constants: { ...constants, [name]: integerConstant(constant) } });
          setAdding(false);
          setName("");
          setValue("");
          setError("");
        }}
      >
        <table className="designer-table" aria-label="常量表">
          <thead>
            <tr>
              <th scope="col">名称</th>
              <th scope="col">值</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(constants).map(([key, constant]) => (
              <tr key={key}>
                <td>
                  <div className="designer-table-cell">
                    <Icon
                      name={
                        { size: "ruler-line", color: "palette-line", text: "text" }[constant.type]
                      }
                    />
                    <code title={`$${key}`}>${key}</code>
                  </div>
                </td>
                <td>
                  <div className="designer-table-cell">
                    {constant.type === "color" && (
                      <span
                        className="designer-table-swatch"
                        style={{ backgroundColor: constant.value }}
                      />
                    )}
                    <input
                      key={`${key}-${constant.value}`}
                      aria-label={`常量 ${key} 的值`}
                      defaultValue={constant.value}
                      onBlur={(event) => {
                        const changed = integerConstant({ ...constant, value: event.target.value });
                        if (!validConstant(changed)) {
                          event.target.value = constant.value;
                          setError("常量值无效，已保留原值");
                          return;
                        }
                        setError("");
                        event.target.value = changed.value;
                        if (changed.value !== constant.value)
                          useDesigner
                            .getState()
                            .patch(root.id, { constants: { ...constants, [key]: changed } });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="tool-button designer-table-delete"
                      aria-label={`删除常量 ${key}`}
                      title="删除常量"
                      onClick={() => {
                        const references = constantReferences(root, key);
                        if (references.length) {
                          const message = `常量 $${key} 正被以下节点引用：${references.map((node) => `${node.name}（${node.id}）`).join("、")}`;
                          setError(message);
                          notify(message);
                          return;
                        }
                        setError("");
                        const next = { ...constants };
                        delete next[key];
                        useDesigner.getState().patch(root.id, { constants: next });
                      }}
                    >
                      <Icon name="delete-bin-6-line" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {adding && (
              <tr>
                <td>
                  <div className="designer-table-cell">
                    <select
                      aria-label="常量类型"
                      value={type}
                      onChange={(event) => {
                        setType(event.target.value as Constant["type"]);
                        setValue("");
                      }}
                    >
                      <option value="size">尺寸</option>
                      <option value="color">色值</option>
                      <option value="text">文本</option>
                    </select>
                    <input
                      autoFocus
                      aria-label="常量名称"
                      placeholder="名称"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                </td>
                <td>
                  <div className="designer-table-cell">
                    <input
                      aria-label="常量值"
                      placeholder={{ size: "120 或 50%", color: "#7863b2", text: "文本" }[type]}
                      value={value}
                      onChange={(event) => setValue(event.target.value)}
                    />
                    <button
                      type="submit"
                      className="tool-button"
                      aria-label="保存常量"
                      title="保存常量"
                    >
                      <Icon name="check-line" />
                    </button>
                    <button
                      type="button"
                      className="tool-button"
                      aria-label="取消添加常量"
                      title="取消"
                      onClick={() => {
                        setAdding(false);
                        setName("");
                        setValue("");
                        setError("");
                      }}
                    >
                      <Icon name="close-line" />
                    </button>
                  </div>
                </td>
              </tr>
            )}
            {!adding && (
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
                    <Icon name="add-line" /> 添加常量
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
      <p className="panel-helper">
        常量值修改后按 Enter 或移出输入框应用；缺失或类型不匹配时，尺寸回退为
        1、颜色为黑色、文本为空
      </p>
    </section>
  );
}
