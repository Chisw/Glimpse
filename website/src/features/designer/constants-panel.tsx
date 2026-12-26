"use client";
import { useState } from "react";
import { Icon } from "@/components/icon";
import {
  validConstant,
  constantName,
  constantReferences,
  type Constant,
} from "@/core/template/constants";
import { useDesigner } from "./state";

export function ConstantsPanel({ notify }: { notify: (message: string) => void }) {
  const root = useDesigner((state) => state.template.root);
  const constants = root.constants ?? {};
  const [name, setName] = useState("");
  const [type, setType] = useState<Constant["type"]>("size");
  const [value, setValue] = useState("");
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
        className="constant-form"
        onSubmit={(event) => {
          event.preventDefault();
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
          useDesigner.getState().patch(root.id, { constants: { ...constants, [name]: constant } });
          setName("");
          setValue("");
          setError("");
        }}
      >
        <label className="field">
          <span>常量名称</span>
          <input
            aria-label="常量名称"
            placeholder="例如 cardWidth"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          <span>常量类型</span>
          <select
            aria-label="常量类型"
            value={type}
            onChange={(e) => {
              setType(e.target.value as Constant["type"]);
              setValue("");
            }}
          >
            <option value="size">尺寸</option>
            <option value="color">色值</option>
            <option value="text">文本</option>
          </select>
        </label>
        <label className="field">
          <span>常量值</span>
          <input
            aria-label="常量值"
            placeholder={
              type === "size"
                ? "例如 120、16px、50%"
                : type === "color"
                  ? "#7863b2"
                  : "文本或图片地址"
            }
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {error && (
          <p className="mock-error" role="alert">
            {error}
          </p>
        )}
        <button className="button button-light" type="submit">
          <Icon name="add-line" />
          添加常量
        </button>
      </form>
      <div className="constant-list">
        {Object.entries(constants).map(([key, constant]) => (
          <div className="constant-row" key={key}>
            <div>
              <code>${key}</code>
              <small>{{ size: "尺寸", color: "色值", text: "文本" }[constant.type]}</small>
            </div>
            <input
              key={`${key}-${constant.value}`}
              aria-label={`常量 ${key} 的值`}
              defaultValue={constant.value}
              onBlur={(event) => {
                const changed = { ...constant, value: event.target.value };
                if (!validConstant(changed)) {
                  event.target.value = constant.value;
                  setError("常量值无效，已保留原值");
                  return;
                }
                setError("");
                if (changed.value !== constant.value)
                  useDesigner
                    .getState()
                    .patch(root.id, { constants: { ...constants, [key]: changed } });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <button
              className="tool-button"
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
        ))}
      </div>
      {!Object.keys(constants).length && (
        <p className="panel-helper">创建可复用的尺寸、主题颜色或公共文案</p>
      )}
      <p className="panel-helper">
        常量值修改后按 Enter 或移出输入框应用；缺失或类型不匹配时，尺寸回退为
        1、颜色为黑色、文本为空
      </p>
    </section>
  );
}
