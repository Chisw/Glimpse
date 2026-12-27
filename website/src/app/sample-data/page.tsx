import { statSync } from "node:fs";
import { join } from "node:path";
import { Icon } from "@/components/icon";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { sampleDatasets } from "./catalog";
import styles from "./sample-data.module.css";

export const metadata = { title: "样例数据" };

const sizeFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

export default function SampleDataPage() {
  return (
    <>
      <SiteHeader active="sample-data" />
      <main className={`site-container ${styles.page}`}>
        <div className="page-heading">
          <div>
            <h1>样例数据</h1>
            <p>下载 SQLite 数据库，在客户端的「数据源」中导入</p>
          </div>
        </div>
        <ul className={styles.list}>
          {sampleDatasets.map(({ name, file, entries, tables }) => {
            const bytes = statSync(join(process.cwd(), "public", "sample-data", file)).size;
            const size = bytes < 1024 ? `${bytes} B` : `${sizeFormat.format(bytes / 1024)} KiB`;
            const fieldCount = tables.reduce((count, table) => count + table.fields.length, 0);

            return (
              <li className={styles.row} key={file}>
                <div className={styles.dataset}>
                  <Icon name="database-2-line" />
                  <span>
                    <strong>{name}</strong>
                    <span className={styles.meta}>
                      {entries} 条记录 · {size}
                    </span>
                  </span>
                </div>
                <a
                  className={styles.download}
                  href={`/sample-data/${file}`}
                  download={file}
                  aria-label={`下载 ${name}`}
                >
                  <Icon name="download-2-line" /> 下载
                </a>
                <details className={styles.details}>
                  <summary>{fieldCount} 个字段</summary>
                  <div className={styles.fields}>
                    {tables.map((table) => (
                      <section key={table.name}>
                        <h2>
                          <code>{table.name}</code> 表
                        </h2>
                        <dl>
                          {table.fields.map(([field, label]) => (
                            <div key={field}>
                              <dt>
                                <code>{field}</code>
                              </dt>
                              <dd>{label}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    ))}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
