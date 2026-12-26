import { releaseUrl } from "@/features/downloads/config";
import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Icon } from "@/components/icon";
export const metadata = { title: "客户端下载" };
export default function Download() {
  return (
    <>
      <SiteHeader active="download" />
      <main className="site-container download-page">
        <div className="center-heading">
          <div className="eyebrow">TAKE A LITTLE DISCOVERY WITH YOU</div>
          <h1>
            喜欢的内容，<span className="serif-accent">就在桌面</span>
          </h1>
          <p>在 Web 上设计，在客户端相遇；先体验第一张 Glimpse 卡片</p>
        </div>
        <div className="download-grid">
          <article className="download-card android-card">
            <div className="download-card-head">
              <Icon name="android-fill" />
              <span className="release-badge">
                <span className="status-dot" /> DEMO 可体验
              </span>
            </div>
            <h2>Glimpse for Android</h2>
            <p>从一个好词开始，体验桌面上的小小发现</p>
            <div className="download-facts">
              <span>
                版本 <b>0.1.0 · 开发签名</b>
              </span>
              <span>
                系统 <b>Android 6.0 及以上</b>
              </span>
              <span>
                数据 <b>5 个离线示例词条</b>
              </span>
            </div>
            <a href={releaseUrl} target="_blank" rel="noreferrer" className="button button-dark">
              <Icon name="github-fill" /> 前往 GitHub Releases <Icon name="arrow-right-up-line" />
            </a>
            <p className="download-note">
              在 GitHub Releases 中查看可用版本与发布说明；当前 Android demo 尚不支持导入 Web
              设计器模板
            </p>
          </article>
          <article className="download-card ios-card">
            <div className="download-card-head">
              <Icon name="apple-fill" />
              <span className="subtle-badge">正在计划中</span>
            </div>
            <h2>Glimpse for iOS</h2>
            <p>同一份灵感，也会来到你的 iPhone 桌面</p>
            <div className="ios-visual">
              ✦<span>Good things take a little time</span>
            </div>
            <button className="button button-light" disabled>
              敬请期待
            </button>
            <p className="download-note">iOS 客户端暂未发布；你可以先在 Web 端探索模板与设计器</p>
          </article>
        </div>
        <section className="install-guide">
          <div>
            <div className="eyebrow">YOUR FIRST GLIMPSE</div>
            <h2>三步，把卡片带到桌面</h2>
          </div>
          {[
            {
              n: "01",
              title: "安装客户端",
              text: "前往 GitHub Releases 选择 Android APK，下载后按系统提示安装",
            },
            {
              n: "02",
              title: "找到小组件",
              text: "长按桌面空白处，进入小组件列表，找到 Glimpse",
            },
            {
              n: "03",
              title: "拖到喜欢的位置",
              text: "长按卡片拖到桌面，轻触切词，长按调整大小",
            },
          ].map((step) => (
            <div key={step.n}>
              <span>{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
          ))}
        </section>
        <div className="download-bottom">
          还没有灵感？
          <Link href="/templates">
            从模板列表开始 <Icon name="arrow-right-line" />
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
