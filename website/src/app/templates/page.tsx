import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Icon } from "@/components/icon";
import { CatalogBrowser } from "@/features/catalog/catalog-browser";
export const metadata = { title: "模板灵感" };
export default function Templates() {
  return (
    <>
      <SiteHeader active="templates" />
      <main className="site-container catalog-page">
        <div className="page-heading">
          <div>
            <div className="eyebrow">THE GLIMPSE COLLECTION</div>
            <h1>
              找到你的<span className="serif-accent">桌面灵感</span>
            </h1>
            <p>从一张喜欢的卡片出发，创造自己的日常</p>
          </div>
          <Link
            href="/designer?template=blank"
            className="button button-dark"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="add-line" /> 创建空白模板
          </Link>
        </div>
        <CatalogBrowser />
      </main>
      <SiteFooter />
    </>
  );
}
