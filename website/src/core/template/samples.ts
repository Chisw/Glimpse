import type { Template, WidgetNode, Data } from "./model";
import { defaultNodeName } from "./node-types";
const text = (
  id: string,
  x: number,
  y: number,
  content: string,
  fontSize: number,
  color: string,
  extra: Partial<WidgetNode> = {},
): WidgetNode => ({
  id,
  kind: "Text",
  name: defaultNodeName({ kind: "Text" }),
  x,
  y,
  width: 312,
  height: fontSize * 1.6,
  content,
  fontSize,
  color,
  ...extra,
});
const root = (backgroundColor: string, children: WidgetNode[]): Template["root"] => ({
  id: "panel",
  kind: "Panel",
  name: defaultNodeName({ kind: "Panel" }),
  x: 0,
  y: 0,
  width: 360,
  height: 270,
  borderRadius: 24,
  backgroundColor,
  children,
});
export type CatalogItem = {
  id: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  color: string;
  template: Template;
};
export const defaultData: Data = {
  quote: {
    word: "Serendipity",
    pronunciation: "/ˌser.ənˈdɪp.ə.ti/",
    partOfSpeech: "noun",
    meaning: "不期而遇的美好",
    description: "Finding something beautiful when you weren’t looking for it",
  },
  weather: { temperature: 26, city: "Hangzhou", condition: "晴，有微风" },
};
export const catalog: CatalogItem[] = [
  {
    id: "daily-word",
    name: "每日一词",
    category: "灵感",
    description: "让一个好词，成为今天的小小发现",
    icon: "book-open-line",
    color: "#efebf5",
    template: {
      schemaVersion: 1,
      fields: defaultData,
      id: "daily-word",
      name: "每日一词",
      root: root("#29263d", [
        text("eyebrow", 24, 23, "GLIMPSE / 每日一词", 10, "#cbbce9"),
        text("word", 24, 66, "Serendipity", 35, "#fff9ef", {
          binding: "quote.word",
          fontFamily: ["Georgia", "serif"],
          height: 52,
        }),
        text("pronunciation", 24, 120, "", 11, "#bdb5cc", {
          textMode: "dynamic",
          parseTextTemplate: true,
          textTemplate: "${quote.pronunciation} · ${quote.partOfSpeech}",
        }),
        text("meaning", 24, 154, "", 18, "#f1c88a", { binding: "quote.meaning" }),
        text("example", 24, 190, "", 11, "#d5cfe0", { binding: "quote.description", height: 34 }),
        text("next", 24, 239, "轻触发现下一个  →", 10, "#cbbce9", {
          action: { type: "query", queries: ["quote"] },
        }),
      ]),
    },
  },
  {
    id: "soft-weather",
    name: "此刻天气",
    category: "生活",
    description: "天气、城市与心情，一眼就知道",
    icon: "sun-line",
    color: "#f7e9d7",
    template: {
      schemaVersion: 1,
      fields: defaultData,
      id: "soft-weather",
      name: "此刻天气",
      root: root("#f5e8d5", [
        text("location", 25, 24, "", 13, "#857255", { binding: "weather.city" }),
        text("sun", 260, 30, "☀", 55, "#bc8d45", { width: 70, height: 70 }),
        text("temperature", 24, 74, "26", 78, "#514939", {
          binding: "weather.temperature",
          width: 220,
          height: 105,
          fontFamily: ["Georgia", "serif"],
        }),
        text("degree", 139, 83, "°", 38, "#514939", { width: 40 }),
        text("condition", 27, 195, "", 16, "#857255", { binding: "weather.condition" }),
        text("weather-footer", 27, 237, "今天也有值得期待的事", 10, "#a58f71"),
      ]),
    },
  },
  {
    id: "little-quote",
    name: "一句喜欢的话",
    category: "灵感",
    description: "把让你停留的一句话，留在桌面",
    icon: "double-quotes-l",
    color: "#f3e7e7",
    template: {
      schemaVersion: 1,
      fields: defaultData,
      id: "little-quote",
      name: "一句喜欢的话",
      root: root("#f1e4e5", [
        text("quote-mark", 24, 15, "“", 68, "#b58c96", {
          fontFamily: ["Georgia", "serif"],
          width: 70,
          height: 75,
        }),
        text("quote-main", 27, 91, "万物皆有裂痕，\n那是光照进来的地方", 24, "#735560", {
          height: 90,
        }),
        text("author", 27, 224, "— LEONARD COHEN", 10, "#aa838e"),
      ]),
    },
  },
  {
    id: "weekend",
    name: "周末计划",
    category: "效率",
    description: "让平常的日子，多一点盼头",
    icon: "calendar-event-line",
    color: "#e5e7f0",
    template: {
      schemaVersion: 1,
      fields: defaultData,
      id: "weekend",
      name: "周末计划",
      root: root("#e5e7f0", [
        text("weekend-title", 25, 25, "SOMETHING TO LOOK FORWARD TO", 9, "#7a819c"),
        text("weekend-number", 25, 66, "02", 82, "#555e7e", {
          fontFamily: ["Georgia", "serif"],
          height: 109,
          width: 140,
        }),
        text("days", 151, 135, "天后，就是周末", 14, "#7a819c", { width: 180 }),
        {
          id: "weekend-circle",
          kind: "Control",
          type: "progress",
          name: defaultNodeName({ kind: "Control", type: "progress", shape: "circle" }),
          x: 268,
          y: 75,
          width: 59,
          height: 59,
          shape: "circle",
          value: 72,
          max: 100,
          color: "#8994bc",
          backgroundColor: "#cbd0e3",
        },
        text("weekend-note", 25, 227, "把期待放在触手可及的地方", 12, "#7a819c"),
      ]),
    },
  },
  {
    id: "blank",
    name: "从一张白纸开始",
    category: "基础",
    description: "留白，也是创造的起点",
    icon: "add-line",
    color: "#f0eee8",
    template: {
      schemaVersion: 1,
      fields: defaultData,
      id: "blank",
      name: "未命名模板",
      root: root("#faf8f3", []),
    },
  },
];
export function getTemplate(id: string): Template {
  return structuredClone((catalog.find((item) => item.id === id) ?? catalog[0]).template);
}
