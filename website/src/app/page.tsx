import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Icon } from "@/components/icon";
import { WidgetPreview } from "@/components/widget-preview";
import { catalog } from "@/core/template/samples";
export default function Home() {
  return (
    <>
      <SiteHeader active="home" />
      <main>
        <section className="hero site-container">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="status-dot" />
              为桌面，留一点喜欢的东西
            </div>
            <h1>
              一点灵感，
              <br />
              恰好在<span className="serif-accent">眼前</span>
              <svg viewBox="0 0 220 14" aria-hidden="true">
                <path
                  d="M3 10 Q95 -3 217 7"
                  fill="none"
                  stroke="#b8a1d0"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </h1>
            <p>
              一个好词、此刻天气、一句喜欢的话
              <br />
              把在意的信息，变成属于你的桌面小组件
            </p>
            <div className="hero-actions">
              <Link
                href="/designer"
                className="button button-dark"
                target="_blank"
                rel="noopener noreferrer"
              >
                设计我的小组件 <Icon name="arrow-right-up-line" />
              </Link>
              <Link href="/templates" className="text-link">
                先找一点灵感 <Icon name="arrow-right-line" />
              </Link>
            </div>
            <div className="hero-footnotes">
              <span>
                <Icon name="wifi-off-line" /> 本地优先
              </span>
              <span>
                <Icon name="user-unfollow-line" /> 无需注册
              </span>
              <span>
                <Icon name="palette-line" /> 自由设计
              </span>
            </div>
          </div>
          <div className="hero-art">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <span className="art-spark">✦</span>
            <div className="floating-caption">
              <span className="status-dot" /> YOUR DESKTOP, YOUR WAY
            </div>
            <div className="hero-card hero-weather">
              <WidgetPreview template={catalog[1].template} />
            </div>
            <div className="hero-card hero-word">
              <WidgetPreview template={catalog[0].template} />
            </div>
            <div className="hero-mini">
              <Icon name="sparkling-2-line" />
              <div>
                小小一瞥，也有新发现<span>A little discovery, every day</span>
              </div>
            </div>
            <span className="art-note">made for your everyday ↗</span>
          </div>
        </section>
        <div className="principle-strip">
          <span>给信息一点设计，给日常一点惊喜</span>
          <div>
            CREATE ON WEB <Icon name="arrow-right-line" /> ENJOY ON YOUR DESKTOP
          </div>
        </div>
        <section className="site-container home-templates">
          <div className="section-heading">
            <div>
              <div className="eyebrow">A LITTLE INSPIRATION</div>
              <h2>你的桌面，可以有很多种样子</h2>
            </div>
            <Link href="/templates" className="text-link">
              浏览全部模板 <Icon name="arrow-right-line" />
            </Link>
          </div>
          <div className="home-template-grid">
            {catalog.slice(0, 3).map((item) => (
              <Link key={item.id} href={`/templates/${item.id}`} className="home-template">
                <div className="template-stage" style={{ background: item.color }}>
                  <WidgetPreview template={item.template} />
                </div>
                <div className="template-caption">
                  <h3>{item.name}</h3>
                  <span>
                    {item.category} <Icon name="arrow-right-up-line" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
        <section className="site-container feature-section">
          <div>
            <div className="eyebrow">THOUGHTFULLY SIMPLE</div>
            <h2>
              为你的内容，
              <br />
              找到合适的<span className="serif-accent">表达</span>
            </h2>
            <p>
              数据属于你，设计由你决定
              <br />
              从第一次拖拽，到桌面上的每次发现
            </p>
          </div>
          <div className="feature-grid">
            {[
              {
                icon: "drag-drop-line",
                title: "像搭积木一样设计",
                text: "拖入节点，调整样式；让一个想法，在画板上慢慢成形",
              },
              {
                icon: "database-2-line",
                title: "让数据说你的语言",
                text: "本地 SQLite 或 HTTP 查询，多种信息在一张卡片相遇",
              },
              {
                icon: "lock-2-line",
                title: "你的文件，你来保管",
                text: "客户端数据存放在用户可见的目录，随时管理和备份",
              },
              {
                icon: "window-line",
                title: "一份模板，多种可能",
                text: "在 Web 上创作，导出模板，再带到客户端的桌面上",
              },
            ].map((f) => (
              <div key={f.title}>
                <Icon name={f.icon} />
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="site-container">
          <div className="home-cta">
            <span>✦</span>
            <h2>下一张喜欢的卡片，由你创造</h2>
            <p>从一个模板开始，或者，从一张白纸开始</p>
            <Link
              href="/designer?template=blank"
              className="button button-dark"
              target="_blank"
              rel="noopener noreferrer"
            >
              打开设计器 <Icon name="arrow-right-up-line" />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
