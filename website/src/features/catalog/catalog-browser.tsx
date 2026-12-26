"use client";
import { useState } from "react";
import Link from "next/link";
import { catalog } from "@/core/template/samples";
import { WidgetPreview } from "@/components/widget-preview";
import { Icon } from "@/components/icon";
export function CatalogBrowser() {
  const [category, setCategory] = useState("全部");
  const [search, setSearch] = useState("");
  const items = catalog.filter(
    (item) =>
      (category === "全部" || item.category === category) &&
      `${item.name}${item.description}`.includes(search),
  );
  return (
    <>
      <div className="catalog-tools">
        <div className="filter-tabs">
          {["全部", "灵感", "生活", "效率", "基础"].map((value) => (
            <button
              key={value}
              className={category === value ? "selected" : ""}
              onClick={() => setCategory(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Icon name="search-line" />
          <input
            aria-label="搜索模板"
            placeholder="寻找一点灵感…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button aria-label="清空搜索" onClick={() => setSearch("")}>
              <Icon name="close-line" />
            </button>
          )}
        </label>
      </div>
      <p className="catalog-count">
        {items.length} 个精选模板 <span>DESIGNED FOR EVERYDAY</span>
      </p>
      <div className="catalog-grid">
        {items.map((item) => (
          <article key={item.id} className="catalog-card">
            <Link
              href={`/templates/${item.id}`}
              className="template-stage"
              style={{ background: item.color }}
            >
              <WidgetPreview template={item.template} />
              {item.id === "blank" && <span className="blank-plus">+</span>}
            </Link>
            <div className="catalog-card-copy">
              <div>
                <span className="category-tag">{item.category}</span>
                <h2>
                  <Link href={`/templates/${item.id}`}>{item.name}</Link>
                </h2>
                <p>{item.description}</p>
              </div>
              <Link
                aria-label={`编辑${item.name}`}
                href={`/designer?template=${item.id}`}
                className="round-button"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="arrow-right-up-line" />
              </Link>
            </div>
          </article>
        ))}
      </div>
      {!items.length && (
        <div className="empty-state">
          <Icon name="search-eye-line" />
          <h3>还没有找到这样的模板</h3>
          <p>试试其他关键词，或者亲手设计一张</p>
          <Link
            className="button button-light"
            href="/designer?template=blank"
            target="_blank"
            rel="noopener noreferrer"
          >
            开始设计
          </Link>
        </div>
      )}
    </>
  );
}
