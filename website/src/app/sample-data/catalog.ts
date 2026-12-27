export const sampleDatasets = [
  {
    name: "成语 50 条",
    file: "cheng-yu-50-items.db",
    entries: 50,
    tables: [
      {
        name: "main",
        fields: [
          ["id", "编号"],
          ["word", "成语"],
          ["pinyin", "拼音"],
          ["explanation", "释义"],
          ["origin", "出处"],
          ["example", "例句"],
          ["synonym", "近义词"],
          ["antonym", "反义词"],
          ["grammar", "语法"],
          ["xiehouyu", "歇后语"],
          ["story", "故事"],
          ["english", "英语"],
          ["japanese", "日语"],
          ["french", "法语"],
          ["german", "德语"],
          ["russian", "俄语"],
        ],
      },
    ],
  },
];
