import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { WidgetPreview } from "@/components/widget-preview";
import { Icon } from "@/components/icon";
import { catalog } from "@/core/template/samples";
export function generateStaticParams() {
  return catalog.map((item) => ({ id: item.id }));
}
export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = catalog.find((t) => t.id === id);
  if (!item) notFound();
  return (
    <>
      <SiteHeader active="templates" />
      <main className="site-container detail-page">
        <Link href="/templates" className="text-link">
          <Icon name="arrow-left-line" /> 返回模板列表
        </Link>
        <div className="detail-grid">
          <div className="detail-preview" style={{ background: item.color }}>
            <WidgetPreview template={item.template} />
          </div>
          <div className="detail-copy">
            <span className="category-tag">{item.category} / GLIMPSE ORIGINAL</span>
            <h1>{item.name}</h1>
            <p>{item.description}</p>
            <div className="detail-facts">
              <span>
                画板 <b>360 × 270</b>
              </span>
              <span>
                布局 <b>4 列 × 3 行</b>
              </span>
              <span>
                内容 <b>支持字段绑定</b>
              </span>
            </div>
            <Link
              href={`/designer?template=${id}`}
              className="button button-dark"
              target="_blank"
              rel="noopener noreferrer"
            >
              在设计器中打开 <Icon name="arrow-right-up-line" />
            </Link>
            <a
              href={`/templates-data/${id}.json`}
              download={`${id}.json`}
              className="button button-light"
            >
              <Icon name="download-2-line" /> 下载模板 JSON
            </a>
            <p className="detail-note">
              这是 Web 设计器示例模板；当前 Android demo 尚未接入模板导入引擎
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
