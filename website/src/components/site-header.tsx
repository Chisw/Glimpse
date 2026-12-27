import Link from "next/link";
import { Icon } from "./icon";
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="brand" aria-label="Glimpse 首页">
      <img src="/logo.png" alt="" width="34" height="34" />
      <span>Glimpse</span>
      {!compact && <span className="brand-label">A LITTLE DISCOVERY</span>}
    </Link>
  );
}
export function SiteHeader({ active = "" }: { active?: string }) {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Brand />
        <nav aria-label="主导航">
          <Link className={active === "home" ? "active" : ""} href="/">
            认识 Glimpse
          </Link>
          <Link className={active === "templates" ? "active" : ""} href="/templates">
            模板灵感
          </Link>
          <Link
            className={active === "sample-data" ? "active" : ""}
            aria-current={active === "sample-data" ? "page" : undefined}
            href="/sample-data"
          >
            样例数据
          </Link>
          <Link className={active === "download" ? "active" : ""} href="/download">
            客户端下载
          </Link>
        </nav>
        <Link
          href="/designer"
          target="_blank"
          rel="noopener noreferrer"
          className="button button-dark button-small"
        >
          打开设计器 <Icon name="arrow-right-up-line" />
        </Link>
      </div>
    </header>
  );
}
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <Brand compact />
      <p>一点灵感，恰好在眼前</p>
      <span>LOCAL FIRST · YOURS ALWAYS</span>
      <Link href="/designer" target="_blank" rel="noopener noreferrer">
        开始创造 <Icon name="arrow-right-up-line" />
      </Link>
    </footer>
  );
}
