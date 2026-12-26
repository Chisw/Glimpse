import type { Metadata } from "next";
import "remixicon/fonts/remixicon.css";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "Glimpse — 一点灵感，恰好在眼前", template: "%s · Glimpse" },
  description: "本地优先的桌面小组件平台；在 Web 上设计，把喜欢的信息带到桌面",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
