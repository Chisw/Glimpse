# Glimpse Android demo

原生 Android MVP，Android 6.0+（API 23）。无需账号、网络或第三方运行时。

## 构建

需要 Python 3、Node.js、已安装依赖的 `website/`、JDK 17+、Android SDK Build Tools 36.0.0，以及 Android 37.0 平台
默认使用 macOS Android Studio 自带 JDK 和 `~/Library/Android/sdk`。

```sh
cd app-android
python3 scripts/build.py
```

环境不同时设置 `JAVA_HOME`、`ANDROID_HOME`、`ANDROID_PLATFORM`（例如 `android-37.0`）、`BUILD_TOOLS_VERSION`。
构建脚本依次运行 aapt2、javac、d8、zipalign、apksigner，并校验 APK 签名与对齐；没有 Gradle 或在线下载依赖。

输出：`build/glimpse-demo-debug.apk`。这是开发签名包，可直接安装，不用于商店发布。
签名文件位于 `build/debug.keystore`，仅供开发；保留它可覆盖安装，删除后重建可能需要先卸载旧包。

## 安装与体验

```sh
adb install -r build/glimpse-demo-debug.apk
```

也可以将 APK 传到手机，允许对应文件管理器安装应用后打开。

1. 从 Web 设计器导出 `.glimpse` 模板包，在 Android 的「模板」页导入并保存
2. 在「数据 → 查询」新建 SQLite 或 HTTP 查询
3. 在「小组件」页点击「创建小组件」，依次选择模板、选择查询、映射字段、执行预览并保存
4. 从已保存的小组件菜单选择「添加到桌面」，并在 Launcher 确认

固定到桌面需要 Android 8.0+ 且 Launcher 支持；也可从 Launcher 的小组件列表添加「Glimpse · 自定义模板」并直接配置。模板预览需要较新的 Android System WebView

## 本地数据源

在「数据源」Tab 选择 JSON、SQLite 或兼容的 SQLite SQL 文件，填写名称并确认每列为字符串、数字或布尔值，缺失数据允许为 `null`。导入时可自动检测，点击数据源直接进入表格，横纵滑动查看记录，表头和行号列固定，底部分页可选 100、200、500 条；更多操作提供选表导出、重命名及删除，导出默认全选并保存为 SQLite 文件


## 本地字体

打开底部「设置」，选择装有 TTF、OTF、TTC 或 OTC 字体的目录。应用读取目录及子目录中的字体名，模板预览和桌面快照按 `fontFamily` 顺序匹配；重新选择目录会更新已添加的自定义模板


## 小组件查询与刷新

在「数据 → 查询」 新建 SQLite 或 HTTP 查询。SQLite 查询可选数据源、编辑 SQL 并预览带类型的结果字段，字段随查询记录保存。随后在实例配置的「选择查询与字段映射」中，按模板逻辑查询名选择查询并从字段列表中配置映射和刷新频率。点击「执行查询并预览」后应用到桌面
